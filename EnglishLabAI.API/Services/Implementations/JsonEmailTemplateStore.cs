using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using EnglishLabAI.DTOs.EmailTemplates;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonEmailTemplateStore : IEmailTemplateStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private static readonly Regex PlaceholderRegex = new(
        @"\{\{\s*([A-Za-z0-9_]+)\s*\}\}",
        RegexOptions.Compiled);

    private static readonly HashSet<string> CourseEnrolledUrlKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "CourseUrl"
    };

    private static readonly HashSet<string> CertificateIssuedUrlKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "VerifyUrl"
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonEmailTemplateStore> _logger;

    public JsonEmailTemplateStore(
        IHostEnvironment environment,
        ILogger<JsonEmailTemplateStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "email-templates.json");
        _logger = logger;
    }

    public async Task<List<EmailTemplateResponse>> GetAllResponsesAsync(
        string frontendBaseUrl,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return document.Templates
                .Select(t => ToResponse(t, frontendBaseUrl))
                .ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<EmailTemplateRecord?> GetByCodeAsync(
        string code,
        CancellationToken cancellationToken = default)
    {
        var canonical = NormalizeCode(code);
        if (canonical is null)
        {
            return null;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var item = document.Templates.FirstOrDefault(t =>
                string.Equals(t.Code, canonical, StringComparison.OrdinalIgnoreCase));
            return item is null ? null : CloneRecord(item);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<EmailTemplateResponse?> UpdateAsync(
        string code,
        bool isEnabled,
        string subject,
        string bodyHtml,
        string frontendBaseUrl,
        CancellationToken cancellationToken = default)
    {
        var canonical = NormalizeCode(code);
        if (canonical is null)
        {
            return null;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var target = document.Templates.FirstOrDefault(t =>
                string.Equals(t.Code, canonical, StringComparison.OrdinalIgnoreCase));
            if (target is null)
            {
                return null;
            }

            target.IsEnabled = isEnabled;
            target.Subject = subject.Trim();
            target.BodyHtml = bodyHtml.Trim();
            target.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(document, cancellationToken);
            return ToResponse(target, frontendBaseUrl);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<EmailTemplateResponse?> ResetAsync(
        string code,
        string frontendBaseUrl,
        CancellationToken cancellationToken = default)
    {
        var canonical = NormalizeCode(code);
        if (canonical is null)
        {
            return null;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var idx = document.Templates.FindIndex(t =>
                string.Equals(t.Code, canonical, StringComparison.OrdinalIgnoreCase));
            if (idx < 0)
            {
                return null;
            }

            var freshDefault = CreateDefaultTemplate(canonical);
            document.Templates[idx] = freshDefault;

            await SaveUnlockedAsync(document, cancellationToken);
            return ToResponse(freshDefault, frontendBaseUrl);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public IReadOnlyDictionary<string, string> BuildSampleValues(string code, string frontendBaseUrl)
    {
        var baseUrl = NormalizeBaseUrl(frontendBaseUrl);
        var canonical = NormalizeCode(code);

        if (string.Equals(canonical, EmailTemplateCodes.CertificateIssued, StringComparison.OrdinalIgnoreCase))
        {
            return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["StudentName"] = "Nguyễn Minh Anh",
                ["CourseTitle"] = "IELTS Academic 6.5+ Toàn Diện 4 Kỹ Năng",
                ["CertificateTitle"] = "Chứng chỉ Hoàn thành IELTS Academic 6.5+",
                ["CertificateNumber"] = "000001",
                ["CertificateCode"] = "EL-IELTS-202612-YZCX",
                ["IssuedAt"] = "16/12/2026",
                ["VerifyUrl"] = $"{baseUrl}/certificates/EL-IELTS-202612-YZCX",
                ["PlatformName"] = "English Lab AI"
            };
        }

        return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["StudentName"] = "Nguyễn Minh Anh",
            ["StudentEmail"] = "minhanh.student@gmail.com",
            ["CourseTitle"] = "IELTS Academic 6.5+ Toàn Diện 4 Kỹ Năng",
            ["OrderCode"] = "EL-20261216-A8K9",
            ["Amount"] = "1.490.000 ₫",
            ["ActivatedAt"] = "16/12/2026 09:30",
            ["CourseUrl"] = $"{baseUrl}/my-courses",
            ["PlatformName"] = "English Lab AI"
        };
    }

    public IReadOnlySet<string> GetRawUrlKeys(string code)
    {
        var canonical = NormalizeCode(code);
        return string.Equals(canonical, EmailTemplateCodes.CertificateIssued, StringComparison.OrdinalIgnoreCase)
            ? CertificateIssuedUrlKeys
            : CourseEnrolledUrlKeys;
    }

    public string ReplacePlaceholders(
        string template,
        IReadOnlyDictionary<string, string> values,
        bool encodeHtml,
        IReadOnlySet<string>? rawUrlKeys = null)
    {
        if (string.IsNullOrEmpty(template))
        {
            return string.Empty;
        }

        var lookup = values is Dictionary<string, string> dict && dict.Comparer == StringComparer.OrdinalIgnoreCase
            ? dict
            : new Dictionary<string, string>(values, StringComparer.OrdinalIgnoreCase);

        var replaced = PlaceholderRegex.Replace(template, match =>
        {
            var keyName = match.Groups[1].Value;
            if (!lookup.TryGetValue(keyName, out var rawValue))
            {
                return match.Value;
            }

            var safeRaw = rawValue ?? string.Empty;
            if (!encodeHtml)
            {
                return safeRaw.Replace("\r", " ").Replace("\n", " ").Trim();
            }

            if (rawUrlKeys is not null && rawUrlKeys.Contains(keyName))
            {
                if (Uri.TryCreate(safeRaw.Trim(), UriKind.Absolute, out var uri) &&
                    (uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
                     uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)))
                {
                    return WebUtility.HtmlEncode(uri.AbsoluteUri);
                }

                return "#";
            }

            return WebUtility.HtmlEncode(safeRaw);
        });

        return encodeHtml ? replaced : replaced.Replace("\r", " ").Replace("\n", " ").Trim();
    }

    private EmailTemplateResponse ToResponse(EmailTemplateRecord record, string frontendBaseUrl)
    {
        var sampleData = BuildSampleValues(record.Code, frontendBaseUrl);
        var urlKeys = GetRawUrlKeys(record.Code);

        return new EmailTemplateResponse
        {
            Code = record.Code,
            Name = record.Name,
            Description = record.Description,
            IsEnabled = record.IsEnabled,
            Subject = record.Subject,
            BodyHtml = record.BodyHtml,
            UpdatedAt = record.UpdatedAt,
            AvailableKeys = BuildAvailableKeys(record.Code, sampleData),
            SampleData = new Dictionary<string, string>(sampleData, StringComparer.OrdinalIgnoreCase),
            PreviewSubject = ReplacePlaceholders(record.Subject, sampleData, encodeHtml: false),
            PreviewBodyHtml = ReplacePlaceholders(record.BodyHtml, sampleData, encodeHtml: true, rawUrlKeys: urlKeys)
        };
    }

    private static List<EmailTemplateKeyItem> BuildAvailableKeys(
        string code,
        IReadOnlyDictionary<string, string> sampleData)
    {
        if (string.Equals(code, EmailTemplateCodes.CertificateIssued, StringComparison.OrdinalIgnoreCase))
        {
            return
            [
                new() { Key = "{{StudentName}}", Label = "Họ tên học viên", SampleValue = sampleData["StudentName"] },
                new() { Key = "{{CourseTitle}}", Label = "Tên khóa học", SampleValue = sampleData["CourseTitle"] },
                new() { Key = "{{CertificateTitle}}", Label = "Tiêu đề chứng chỉ", SampleValue = sampleData["CertificateTitle"] },
                new() { Key = "{{CertificateNumber}}", Label = "Số chứng chỉ tăng dần", SampleValue = sampleData["CertificateNumber"] },
                new() { Key = "{{CertificateCode}}", Label = "Mã xác thực chứng chỉ", SampleValue = sampleData["CertificateCode"] },
                new() { Key = "{{IssuedAt}}", Label = "Ngày cấp", SampleValue = sampleData["IssuedAt"] },
                new() { Key = "{{VerifyUrl}}", Label = "Liên kết xác thực", SampleValue = sampleData["VerifyUrl"], IsUrl = true },
                new() { Key = "{{PlatformName}}", Label = "Tên nền tảng", SampleValue = sampleData["PlatformName"] }
            ];
        }

        return
        [
            new() { Key = "{{StudentName}}", Label = "Họ tên học viên", SampleValue = sampleData["StudentName"] },
            new() { Key = "{{StudentEmail}}", Label = "Email học viên", SampleValue = sampleData["StudentEmail"] },
            new() { Key = "{{CourseTitle}}", Label = "Tên khóa học", SampleValue = sampleData["CourseTitle"] },
            new() { Key = "{{OrderCode}}", Label = "Mã đơn hàng", SampleValue = sampleData["OrderCode"] },
            new() { Key = "{{Amount}}", Label = "Số tiền thanh toán", SampleValue = sampleData["Amount"] },
            new() { Key = "{{ActivatedAt}}", Label = "Thời điểm kích hoạt", SampleValue = sampleData["ActivatedAt"] },
            new() { Key = "{{CourseUrl}}", Label = "Liên kết vào học", SampleValue = sampleData["CourseUrl"], IsUrl = true },
            new() { Key = "{{PlatformName}}", Label = "Tên nền tảng", SampleValue = sampleData["PlatformName"] }
        ];
    }

    private async Task<EmailTemplatesDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = CreateDefaultDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<EmailTemplatesDocument>(json, SerializerOptions);
            if (parsed?.Templates is null || parsed.Templates.Count == 0)
            {
                var fallback = CreateDefaultDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            var changed = false;
            var requiredCodes = new[] { EmailTemplateCodes.CourseEnrolled, EmailTemplateCodes.CertificateIssued };
            foreach (var code in requiredCodes)
            {
                if (!parsed.Templates.Any(t => string.Equals(t.Code, code, StringComparison.OrdinalIgnoreCase)))
                {
                    parsed.Templates.Add(CreateDefaultTemplate(code));
                    changed = true;
                }
            }

            if (changed)
            {
                await SaveUnlockedAsync(parsed, ct);
            }

            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khôi phục biểu mẫu email mặc định.", _filePath);
            var fallback = CreateDefaultDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(EmailTemplatesDocument document, CancellationToken ct)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static EmailTemplatesDocument CreateDefaultDocument() => new()
    {
        Templates =
        [
            CreateDefaultTemplate(EmailTemplateCodes.CourseEnrolled),
            CreateDefaultTemplate(EmailTemplateCodes.CertificateIssued)
        ]
    };

    private static EmailTemplateRecord CreateDefaultTemplate(string code)
    {
        if (string.Equals(code, EmailTemplateCodes.CertificateIssued, StringComparison.OrdinalIgnoreCase))
        {
            return new EmailTemplateRecord
            {
                Code = EmailTemplateCodes.CertificateIssued,
                Name = "Cấp chứng chỉ hoàn thành",
                Description = "Tự động gửi tới học viên khi hệ thống hoặc quản trị viên cấp chứng chỉ hoàn thành khóa học.",
                IsEnabled = true,
                Subject = "[{{PlatformName}}] Chúc mừng {{StudentName}} nhận chứng chỉ {{CertificateTitle}}",
                BodyHtml = """
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
    <div style="padding:22px 28px;background-color:#1D4ED8;color:#FFFFFF;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{{PlatformName}}</div>
      <div style="font-size:12px;opacity:0.9;margin-top:4px;">Thông báo cấp chứng chỉ hoàn thành khóa học</div>
    </div>
    <div style="padding:28px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:4px;background-color:#FEF3C7;color:#92400E;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:14px;">
        CHỨNG CHỈ ĐÃ ĐƯỢC CẤP
      </div>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Xin chào <strong>{{StudentName}}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Chúc mừng bạn đã hoàn thành xuất sắc chương trình học <strong>{{CourseTitle}}</strong> tại <strong>{{PlatformName}}</strong>. Chứng chỉ điện tử của bạn đã sẵn sàng để tải xuống và chia sẻ.
      </p>
      <div style="margin:18px 0;padding:16px 18px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:6px 0;color:#64748B;width:40%;">Tiêu đề chứng chỉ</td>
            <td style="padding:6px 0;color:#0F172A;font-weight:600;text-align:right;">{{CertificateTitle}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Số chứng chỉ</td>
            <td style="padding:6px 0;color:#92400E;font-family:Consolas,Monaco,'Courier New',monospace;font-weight:700;text-align:right;border-top:1px solid #E2E8F0;">{{CertificateNumber}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Mã xác thực</td>
            <td style="padding:6px 0;color:#1D4ED8;font-family:Consolas,Monaco,'Courier New',monospace;font-weight:700;text-align:right;border-top:1px solid #E2E8F0;">{{CertificateCode}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Ngày cấp</td>
            <td style="padding:6px 0;color:#0F172A;font-weight:500;text-align:right;border-top:1px solid #E2E8F0;">{{IssuedAt}}</td>
          </tr>
        </table>
      </div>
      <div style="margin:24px 0 8px;text-align:center;">
        <a href="{{VerifyUrl}}" style="display:inline-block;padding:12px 24px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">
          Xem &amp; tải phôi chứng chỉ PDF
        </a>
      </div>
      <p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#64748B;text-align:center;">
        Hoặc mở trực tiếp liên kết xác thực: <a href="{{VerifyUrl}}" style="color:#1D4ED8;word-break:break-all;">{{VerifyUrl}}</a>
      </p>
    </div>
    <div style="padding:14px 28px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
      © {{PlatformName}} · Email tự động, vui lòng không trả lời trực tiếp thư này.
    </div>
  </div>
</body>
</html>
""",
                UpdatedAt = DateTime.UtcNow
            };
        }

        return new EmailTemplateRecord
        {
            Code = EmailTemplateCodes.CourseEnrolled,
            Name = "Đăng ký / Mở khóa học thành công",
            Description = "Tự động gửi tới học viên khi đơn hàng được thanh toán và quyền truy cập khóa học được kích hoạt lần đầu.",
            IsEnabled = true,
            Subject = "[{{PlatformName}}] Mở khóa học thành công: {{CourseTitle}}",
            BodyHtml = """
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
    <div style="padding:22px 28px;background-color:#1D4ED8;color:#FFFFFF;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{{PlatformName}}</div>
      <div style="font-size:12px;opacity:0.9;margin-top:4px;">Xác nhận kích hoạt khóa học thành công</div>
    </div>
    <div style="padding:28px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:4px;background-color:#ECFDF5;color:#047857;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:14px;">
        ĐÃ KÍCH HOẠT QUYỀN HỌC
      </div>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Xin chào <strong>{{StudentName}}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Đơn hàng của bạn đã được xác nhận và khóa học <strong>{{CourseTitle}}</strong> đã được mở trên tài khoản <strong>{{StudentEmail}}</strong>. Bạn có thể bắt đầu học ngay hôm nay.
      </p>
      <div style="margin:18px 0;padding:16px 18px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:6px 0;color:#64748B;width:40%;">Khóa học</td>
            <td style="padding:6px 0;color:#0F172A;font-weight:600;text-align:right;">{{CourseTitle}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Mã đơn hàng</td>
            <td style="padding:6px 0;color:#1D4ED8;font-family:Consolas,Monaco,'Courier New',monospace;font-weight:700;text-align:right;border-top:1px solid #E2E8F0;">{{OrderCode}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Số tiền thanh toán</td>
            <td style="padding:6px 0;color:#0F172A;font-weight:600;text-align:right;border-top:1px solid #E2E8F0;">{{Amount}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748B;border-top:1px solid #E2E8F0;">Thời điểm kích hoạt</td>
            <td style="padding:6px 0;color:#0F172A;font-weight:500;text-align:right;border-top:1px solid #E2E8F0;">{{ActivatedAt}}</td>
          </tr>
        </table>
      </div>
      <div style="margin:24px 0 8px;text-align:center;">
        <a href="{{CourseUrl}}" style="display:inline-block;padding:12px 24px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">
          Bắt đầu học ngay
        </a>
      </div>
      <p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#64748B;text-align:center;">
        Hoặc truy cập trực tiếp tại: <a href="{{CourseUrl}}" style="color:#1D4ED8;word-break:break-all;">{{CourseUrl}}</a>
      </p>
    </div>
    <div style="padding:14px 28px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
      © {{PlatformName}} · Email tự động, vui lòng không trả lời trực tiếp thư này.
    </div>
  </div>
</body>
</html>
""",
            UpdatedAt = DateTime.UtcNow
        };
    }

    private static string? NormalizeCode(string? code)
    {
        if (string.IsNullOrWhiteSpace(code))
        {
            return null;
        }

        var trimmed = code.Trim().ToUpperInvariant();
        return trimmed switch
        {
            EmailTemplateCodes.CourseEnrolled => EmailTemplateCodes.CourseEnrolled,
            EmailTemplateCodes.CertificateIssued => EmailTemplateCodes.CertificateIssued,
            _ => null
        };
    }

    private static string NormalizeBaseUrl(string? frontendBaseUrl)
    {
        if (string.IsNullOrWhiteSpace(frontendBaseUrl))
        {
            return "http://localhost:3000";
        }

        return frontendBaseUrl.Trim().TrimEnd('/');
    }

    private static EmailTemplateRecord CloneRecord(EmailTemplateRecord source) => new()
    {
        Code = source.Code,
        Name = source.Name,
        Description = source.Description,
        IsEnabled = source.IsEnabled,
        Subject = source.Subject,
        BodyHtml = source.BodyHtml,
        UpdatedAt = source.UpdatedAt
    };

    private sealed class EmailTemplatesDocument
    {
        public List<EmailTemplateRecord> Templates { get; set; } = new();
    }
}
