using System.Globalization;
using System.Net;
using EnglishLabAI.DTOs.EmailTemplates;
using EnglishLabAI.Options;
using EnglishLabAI.Services.Interfaces;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace EnglishLabAI.Services.Implementations;

public sealed class MailKitEmailService : IEmailService
{
    private const string PlatformName = "English Lab AI";

    private readonly EmailSettings _settings;
    private readonly EmailOptions _legacyOptions;
    private readonly IEmailTemplateStore _templateStore;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<MailKitEmailService> _logger;

    public MailKitEmailService(
        IOptions<EmailSettings> settings,
        IOptions<EmailOptions> legacyOptions,
        IEmailTemplateStore templateStore,
        IHostEnvironment environment,
        ILogger<MailKitEmailService> logger)
    {
        _settings = settings.Value;
        _legacyOptions = legacyOptions.Value;
        _templateStore = templateStore;
        _environment = environment;
        _logger = logger;
    }

    public string GetFrontendBaseUrl()
    {
        return string.IsNullOrWhiteSpace(_settings.FrontendBaseUrl)
            ? "http://localhost:3000"
            : _settings.FrontendBaseUrl.Trim().TrimEnd('/');
    }

    public async Task<EmailSendResult> SendRegistrationOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default)
    {
        var smtp = ResolveSmtpConfig();
        if (string.IsNullOrWhiteSpace(smtp.AuthUsername) || string.IsNullOrWhiteSpace(smtp.AppPassword))
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning(
                    "[DEV EMAIL OTP] Chưa cấu hình EmailSettings:SenderEmail / AppPassword (hoặc Email:Username / Password). " +
                    "Mã xác nhận đăng ký cho {Email} là: {OtpCode} (hiệu lực {Minutes} phút).",
                    toEmail,
                    otpCode,
                    expiryMinutes);
                return new EmailSendResult(Succeeded: true, UsedDevFallback: true);
            }

            _logger.LogError("Thiếu cấu hình SMTP (EmailSettings / Email) ở môi trường Production.");
            return new EmailSendResult(
                Succeeded: false,
                ErrorMessage: "Hệ thống gửi email xác nhận chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
        }

        var safeRecipient = string.IsNullOrWhiteSpace(recipientName) ? "bạn" : WebUtility.HtmlEncode(recipientName.Trim());
        var safeBrand = WebUtility.HtmlEncode(smtp.SenderName);
        var safeCode = WebUtility.HtmlEncode(otpCode);

        var htmlBody = $"""
            <!DOCTYPE html>
            <html lang="vi">
            <head>
              <meta charset="UTF-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            </head>
            <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
              <div style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                <div style="padding:20px 24px;border-bottom:1px solid #E2E8F0;background-color:#1D4ED8;color:#FFFFFF;">
                  <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{safeBrand}</div>
                  <div style="font-size:12px;opacity:0.9;margin-top:4px;">Xác nhận địa chỉ email đăng ký tài khoản</div>
                </div>
                <div style="padding:24px;">
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Xin chào <strong>{safeRecipient}</strong>,</p>
                  <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
                    Vui lòng sử dụng mã xác nhận 6 chữ số dưới đây để hoàn tất đăng ký tài khoản học viên trên <strong>{safeBrand}</strong>:
                  </p>
                  <div style="margin:20px 0;padding:16px;text-align:center;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;">
                    <span style="font-family:Consolas,Monaco,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#1D4ED8;">{safeCode}</span>
                  </div>
                  <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#334155;">
                    Mã có hiệu lực trong <strong>{expiryMinutes} phút</strong> và chỉ dùng được một lần.
                  </p>
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
                    Nếu bạn không thực hiện yêu cầu đăng ký này, vui lòng bỏ qua email này và không chia sẻ mã cho bất kỳ ai.
                  </p>
                </div>
                <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
                  © {DateTime.UtcNow.Year} {safeBrand} · Email tự động, vui lòng không trả lời.
                </div>
              </div>
            </body>
            </html>
            """;

        var subject = $"[{smtp.SenderName}] Mã xác nhận đăng ký: {otpCode}";
        return await SendMimeEmailAsync(
            smtp,
            toEmail,
            recipientName,
            subject,
            htmlBody,
            cancellationToken);
    }

    public async Task<EmailSendResult> SendPasswordResetOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default)
    {
        var smtp = ResolveSmtpConfig();
        if (string.IsNullOrWhiteSpace(smtp.AuthUsername) || string.IsNullOrWhiteSpace(smtp.AppPassword))
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning(
                    "[DEV RESET PASSWORD OTP] Chưa cấu hình EmailSettings / Email SMTP. " +
                    "Mã đặt lại mật khẩu cho {Email} là: {OtpCode} (hiệu lực {Minutes} phút).",
                    toEmail,
                    otpCode,
                    expiryMinutes);
                return new EmailSendResult(Succeeded: true, UsedDevFallback: true);
            }

            _logger.LogError("Thiếu cấu hình SMTP (EmailSettings / Email) ở môi trường Production.");
            return new EmailSendResult(
                Succeeded: false,
                ErrorMessage: "Hệ thống gửi email khôi phục mật khẩu chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
        }

        var safeRecipient = string.IsNullOrWhiteSpace(recipientName) ? "bạn" : WebUtility.HtmlEncode(recipientName.Trim());
        var safeBrand = WebUtility.HtmlEncode(smtp.SenderName);
        var safeCode = WebUtility.HtmlEncode(otpCode);

        var htmlBody = $"""
            <!DOCTYPE html>
            <html lang="vi">
            <head>
              <meta charset="UTF-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            </head>
            <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
              <div style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                <div style="padding:20px 24px;border-bottom:1px solid #E2E8F0;background-color:#1D4ED8;color:#FFFFFF;">
                  <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{safeBrand}</div>
                  <div style="font-size:12px;opacity:0.9;margin-top:4px;">Yêu cầu đặt lại mật khẩu đăng nhập</div>
                </div>
                <div style="padding:24px;">
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Xin chào <strong>{safeRecipient}</strong>,</p>
                  <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
                    Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản <strong>{safeBrand}</strong> của bạn. Hãy nhập mã xác nhận 6 chữ số bên dưới để tạo mật khẩu mới:
                  </p>
                  <div style="margin:20px 0;padding:16px;text-align:center;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;">
                    <span style="font-family:Consolas,Monaco,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#1D4ED8;">{safeCode}</span>
                  </div>
                  <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#334155;">
                    Mã có hiệu lực trong <strong>{expiryMinutes} phút</strong> và chỉ dùng được một lần.
                  </p>
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
                    Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này và tuyệt đối không chia sẻ mã cho bất kỳ ai.
                  </p>
                </div>
                <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
                  © {DateTime.UtcNow.Year} {safeBrand} · Email tự động, vui lòng không trả lời.
                </div>
              </div>
            </body>
            </html>
            """;

        var subject = $"[{smtp.SenderName}] Mã đặt lại mật khẩu: {otpCode}";
        return await SendMimeEmailAsync(
            smtp,
            toEmail,
            recipientName,
            subject,
            htmlBody,
            cancellationToken);
    }

    public async Task<EmailSendResult> SendCourseEnrolledEmailAsync(
        CourseEnrolledEmailData data,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (!_settings.Enabled)
            {
                _logger.LogInformation("EmailSettings.Enabled=false, bỏ qua gửi email COURSE_ENROLLED cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Hệ thống gửi email tự động đang tắt.");
            }

            var template = await _templateStore.GetByCodeAsync(EmailTemplateCodes.CourseEnrolled, cancellationToken);
            if (template is null || !template.IsEnabled)
            {
                _logger.LogInformation("Biểu mẫu email COURSE_ENROLLED đang tắt, bỏ qua gửi cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Biểu mẫu email đang tắt.");
            }

            var baseUrl = GetFrontendBaseUrl();
            var courseUrl = data.CourseId > 0
                ? $"{baseUrl}/learn/{data.CourseId}"
                : $"{baseUrl}/my-courses";

            var formattedAmount = data.Amount <= 0m
                ? "Miễn phí"
                : string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", data.Amount);

            var activatedVn = DateTime.SpecifyKind(data.ActivatedAtUtc, DateTimeKind.Utc)
                .AddHours(7)
                .ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);

            var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["StudentName"] = data.StudentName,
                ["StudentEmail"] = data.StudentEmail,
                ["CourseTitle"] = data.CourseTitle,
                ["OrderCode"] = data.OrderCode,
                ["Amount"] = formattedAmount,
                ["ActivatedAt"] = activatedVn,
                ["CourseUrl"] = courseUrl,
                ["PlatformName"] = PlatformName
            };

            var subject = _templateStore.ReplacePlaceholders(template.Subject, values, encodeHtml: false);
            var bodyHtml = _templateStore.ReplacePlaceholders(
                template.BodyHtml,
                values,
                encodeHtml: true,
                rawUrlKeys: _templateStore.GetRawUrlKeys(EmailTemplateCodes.CourseEnrolled));

            return await SendWithResolvedSmtpFailSafeAsync(
                data.StudentEmail,
                data.StudentName,
                subject,
                bodyHtml,
                EmailTemplateCodes.CourseEnrolled,
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi không nghiêm trọng khi gửi email COURSE_ENROLLED cho {Email}.", data.StudentEmail);
            return new EmailSendResult(Succeeded: false, ErrorMessage: ex.Message);
        }
    }

    public async Task<EmailSendResult> SendCertificateIssuedEmailAsync(
        CertificateIssuedEmailData data,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (!_settings.Enabled)
            {
                _logger.LogInformation("EmailSettings.Enabled=false, bỏ qua gửi email CERTIFICATE_ISSUED cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Hệ thống gửi email tự động đang tắt.");
            }

            var template = await _templateStore.GetByCodeAsync(EmailTemplateCodes.CertificateIssued, cancellationToken);
            if (template is null || !template.IsEnabled)
            {
                _logger.LogInformation("Biểu mẫu email CERTIFICATE_ISSUED đang tắt, bỏ qua gửi cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Biểu mẫu email đang tắt.");
            }

            var baseUrl = GetFrontendBaseUrl();
            var verifyUrl = $"{baseUrl}/certificates/{Uri.EscapeDataString(data.CertificateCode.Trim())}";
            var issuedVn = DateTime.SpecifyKind(data.IssuedAtUtc, DateTimeKind.Utc)
                .AddHours(7)
                .ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);

            var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["StudentName"] = data.StudentName,
                ["CourseTitle"] = data.CourseTitle,
                ["CertificateTitle"] = string.IsNullOrWhiteSpace(data.CertificateTitle) ? data.CourseTitle : data.CertificateTitle,
                ["CertificateNumber"] = string.IsNullOrWhiteSpace(data.CertificateNumber) ? "—" : data.CertificateNumber,
                ["CertificateCode"] = data.CertificateCode,
                ["IssuedAt"] = issuedVn,
                ["VerifyUrl"] = verifyUrl,
                ["PlatformName"] = PlatformName
            };

            var subject = _templateStore.ReplacePlaceholders(template.Subject, values, encodeHtml: false);
            var bodyHtml = _templateStore.ReplacePlaceholders(
                template.BodyHtml,
                values,
                encodeHtml: true,
                rawUrlKeys: _templateStore.GetRawUrlKeys(EmailTemplateCodes.CertificateIssued));

            return await SendWithResolvedSmtpFailSafeAsync(
                data.StudentEmail,
                data.StudentName,
                subject,
                bodyHtml,
                EmailTemplateCodes.CertificateIssued,
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi không nghiêm trọng khi gửi email CERTIFICATE_ISSUED cho {Email}.", data.StudentEmail);
            return new EmailSendResult(Succeeded: false, ErrorMessage: ex.Message);
        }
    }

    public async Task<EmailSendResult> SendCourseAnnouncementEmailAsync(
        CourseAnnouncementEmailData data,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (!_settings.Enabled)
            {
                _logger.LogInformation("EmailSettings.Enabled=false, bỏ qua gửi thông báo khóa học cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Hệ thống gửi email tự động đang tắt.");
            }

            var baseUrl = GetFrontendBaseUrl();
            var courseUrl = data.CourseId > 0
                ? $"{baseUrl}/learn/{data.CourseId}"
                : $"{baseUrl}/my-courses";

            var safeBrand = WebUtility.HtmlEncode(PlatformName);
            var safeStudent = string.IsNullOrWhiteSpace(data.StudentName)
                ? "Học viên"
                : WebUtility.HtmlEncode(data.StudentName.Trim());
            var safeCourseTitle = WebUtility.HtmlEncode(data.CourseTitle.Trim());
            var safeAnnouncementTitle = WebUtility.HtmlEncode(data.AnnouncementTitle.Trim());
            var safeSender = string.IsNullOrWhiteSpace(data.SenderName)
                ? "Ban Quản trị English Lab AI"
                : WebUtility.HtmlEncode(data.SenderName.Trim());

            var safeMessageHtml = WebUtility.HtmlEncode(data.AnnouncementMessage.Trim())
                .Replace("\r\n", "<br />")
                .Replace("\n", "<br />");

            var htmlBody = $"""
                <!DOCTYPE html>
                <html lang="vi">
                <head>
                  <meta charset="UTF-8" />
                  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                </head>
                <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
                  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                    <div style="padding:20px 24px;border-bottom:1px solid #E2E8F0;background-color:#1D4ED8;color:#FFFFFF;">
                      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{safeBrand}</div>
                      <div style="font-size:12px;opacity:0.9;margin-top:4px;">Thông báo từ khóa học: {safeCourseTitle}</div>
                    </div>
                    <div style="padding:24px;">
                      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Xin chào <strong>{safeStudent}</strong>,</p>
                      <h2 style="margin:0 0 14px;font-size:17px;font-weight:700;line-height:1.4;color:#0F172A;">{safeAnnouncementTitle}</h2>
                      <div style="margin:0 0 20px;padding:16px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;font-size:14px;line-height:1.65;color:#334155;">
                        {safeMessageHtml}
                      </div>
                      <div style="margin:20px 0 16px;">
                        <a href="{courseUrl}" style="display:inline-block;padding:10px 20px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">
                          Tiếp tục học khóa học
                        </a>
                      </div>
                      <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
                        Người gửi: <strong>{safeSender}</strong> · Khóa học <strong>{safeCourseTitle}</strong>
                      </p>
                    </div>
                    <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
                      © {DateTime.UtcNow.Year} {safeBrand} · Email thông báo học tập tự động.
                    </div>
                  </div>
                </body>
                </html>
                """;

            var subject = $"[{PlatformName}] {data.AnnouncementTitle.Trim()} — {data.CourseTitle.Trim()}";

            return await SendWithResolvedSmtpFailSafeAsync(
                data.StudentEmail,
                data.StudentName,
                subject,
                htmlBody,
                "COURSE_ANNOUNCEMENT",
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi khi gửi thông báo khóa học cho {Email}.", data.StudentEmail);
            return new EmailSendResult(Succeeded: false, ErrorMessage: ex.Message);
        }
    }

    public async Task<EmailSendResult> SendSupportTicketReplyEmailAsync(
        SupportTicketReplyEmailData data,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (!_settings.Enabled)
            {
                _logger.LogInformation("EmailSettings.Enabled=false, bỏ qua gửi email phản hồi phiếu hỗ trợ cho {Email}.", data.StudentEmail);
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Hệ thống gửi email tự động đang tắt.");
            }

            var baseUrl = GetFrontendBaseUrl();
            var ticketUrl = $"{baseUrl}/support?tab=tickets&ticketId={Uri.EscapeDataString(data.TicketId)}";

            var safeBrand = WebUtility.HtmlEncode(PlatformName);
            var safeStudent = string.IsNullOrWhiteSpace(data.StudentName)
                ? "Học viên"
                : WebUtility.HtmlEncode(data.StudentName.Trim());
            var safeCode = WebUtility.HtmlEncode(data.TicketCode.Trim());
            var safeSubject = WebUtility.HtmlEncode(data.TicketSubject.Trim());
            var safeStatus = WebUtility.HtmlEncode(data.TicketStatusLabel.Trim());
            var safeAdmin = string.IsNullOrWhiteSpace(data.AdminName)
                ? "Đội ngũ Hỗ trợ English Lab AI"
                : WebUtility.HtmlEncode(data.AdminName.Trim());
            var safeReplyHtml = WebUtility.HtmlEncode(data.ReplyContent.Trim())
                .Replace("\r\n", "<br />")
                .Replace("\n", "<br />");

            var htmlBody = $"""
                <!DOCTYPE html>
                <html lang="vi">
                <head>
                  <meta charset="UTF-8" />
                  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                </head>
                <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
                  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                    <div style="padding:20px 24px;border-bottom:1px solid #E2E8F0;background-color:#1D4ED8;color:#FFFFFF;">
                      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{safeBrand}</div>
                      <div style="font-size:12px;opacity:0.9;margin-top:4px;">Phản hồi yêu cầu hỗ trợ · Mã phiếu {safeCode}</div>
                    </div>
                    <div style="padding:24px;">
                      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Xin chào <strong>{safeStudent}</strong>,</p>
                      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
                        Quản trị viên <strong>{safeAdmin}</strong> vừa phản hồi phiếu hỗ trợ <strong>{safeCode}</strong> — <em>{safeSubject}</em> (Trạng thái: <strong>{safeStatus}</strong>):
                      </p>
                      <div style="margin:0 0 20px;padding:16px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-left:4px solid #1D4ED8;border-radius:6px;font-size:14px;line-height:1.65;color:#0F172A;">
                        {safeReplyHtml}
                      </div>
                      <div style="margin:20px 0 16px;">
                        <a href="{ticketUrl}" style="display:inline-block;padding:10px 20px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">
                          Xem chi tiết &amp; Trả lời phiếu hỗ trợ
                        </a>
                      </div>
                    </div>
                    <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
                      © {DateTime.UtcNow.Year} {safeBrand} · Trung tâm Hỗ trợ Học viên.
                    </div>
                  </div>
                </body>
                </html>
                """;

            var subject = $"[{PlatformName}] Phản hồi phiếu hỗ trợ {data.TicketCode}: {data.TicketSubject}";

            return await SendWithResolvedSmtpFailSafeAsync(
                data.StudentEmail,
                data.StudentName,
                subject,
                htmlBody,
                "SUPPORT_TICKET_REPLY",
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi khi gửi email phản hồi phiếu hỗ trợ cho {Email}.", data.StudentEmail);
            return new EmailSendResult(Succeeded: false, ErrorMessage: ex.Message);
        }
    }

    public async Task<EmailSendResult> SendRefundDecisionEmailAsync(
        RefundDecisionEmailData data,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (!_settings.Enabled)
            {
                return new EmailSendResult(Succeeded: false, ErrorMessage: "Hệ thống gửi email tự động đang tắt.");
            }

            var baseUrl = GetFrontendBaseUrl();
            var orderUrl = $"{baseUrl}/orders/{data.OrderId}";
            var safeBrand = WebUtility.HtmlEncode(PlatformName);
            var safeStudent = string.IsNullOrWhiteSpace(data.StudentName)
                ? "Học viên"
                : WebUtility.HtmlEncode(data.StudentName.Trim());
            var safeOrderCode = WebUtility.HtmlEncode(data.OrderCode);
            var safeCourse = WebUtility.HtmlEncode(data.CourseTitle);
            var safeNote = WebUtility.HtmlEncode(data.AdminNote.Trim())
                .Replace("\r\n", "<br />")
                .Replace("\n", "<br />");
            var amountText = string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", data.RefundAmount);
            var statusLabel = data.IsApproved ? "Đã duyệt hoàn tiền" : "Từ chối yêu cầu hoàn tiền";
            var headerBg = data.IsApproved ? "#10B981" : "#1D4ED8";
            var refLine = !string.IsNullOrWhiteSpace(data.TransferReference)
                ? $"<p style=\"margin:0 0 12px;font-size:13px;color:#334155;\">Mã tham chiếu chuyển hoàn: <strong>{WebUtility.HtmlEncode(data.TransferReference.Trim())}</strong></p>"
                : string.Empty;

            var htmlBody = $"""
                <!DOCTYPE html>
                <html lang="vi">
                <head><meta charset="UTF-8" /></head>
                <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
                  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                    <div style="padding:20px 24px;background-color:{headerBg};color:#FFFFFF;">
                      <div style="font-size:18px;font-weight:700;">{safeBrand}</div>
                      <div style="font-size:12px;opacity:0.95;margin-top:4px;">{statusLabel} · Đơn hàng {safeOrderCode}</div>
                    </div>
                    <div style="padding:24px;">
                      <p style="margin:0 0 12px;font-size:14px;">Xin chào <strong>{safeStudent}</strong>,</p>
                      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
                        Yêu cầu hoàn tiền cho đơn hàng <strong>{safeOrderCode}</strong> — khóa học <strong>{safeCourse}</strong> (số tiền hoàn: <strong>{amountText}</strong>) đã có kết quả: <strong>{statusLabel}</strong>.
                      </p>
                      {refLine}
                      <div style="margin:0 0 20px;padding:14px 16px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-left:4px solid {headerBg};border-radius:6px;font-size:14px;line-height:1.6;">
                        {safeNote}
                      </div>
                      <a href="{orderUrl}" style="display:inline-block;padding:10px 20px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">
                        Xem chi tiết đơn hàng
                      </a>
                    </div>
                  </div>
                </body>
                </html>
                """;

            var subject = $"[{PlatformName}] {statusLabel} cho đơn hàng {data.OrderCode}";
            return await SendWithResolvedSmtpFailSafeAsync(
                data.StudentEmail,
                data.StudentName,
                subject,
                htmlBody,
                data.IsApproved ? "REFUND_APPROVED" : "REFUND_REJECTED",
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi khi gửi email kết quả hoàn tiền cho {Email}.", data.StudentEmail);
            return new EmailSendResult(Succeeded: false, ErrorMessage: ex.Message);
        }
    }

    public async Task<AdminTestSendEmailResponse> SendTestTemplateEmailAsync(
        string templateCode,
        string recipientEmail,
        CancellationToken cancellationToken = default)
    {
        var template = await _templateStore.GetByCodeAsync(templateCode, cancellationToken);
        if (template is null)
        {
            return new AdminTestSendEmailResponse
            {
                Succeeded = false,
                RecipientEmail = recipientEmail,
                Message = "Không tìm thấy biểu mẫu email cần gửi thử."
            };
        }

        var sampleValues = _templateStore.BuildSampleValues(template.Code, GetFrontendBaseUrl());
        var renderedSubject = "[TEST] " + _templateStore.ReplacePlaceholders(template.Subject, sampleValues, encodeHtml: false);
        var renderedBody = _templateStore.ReplacePlaceholders(
            template.BodyHtml,
            sampleValues,
            encodeHtml: true,
            rawUrlKeys: _templateStore.GetRawUrlKeys(template.Code));

        if (!_settings.Enabled)
        {
            return new AdminTestSendEmailResponse
            {
                Succeeded = false,
                RecipientEmail = recipientEmail,
                RenderedSubject = renderedSubject,
                Message = "Cấu hình EmailSettings:Enabled đang tắt (false). Hãy bật lại để gửi thử qua SMTP."
            };
        }

        var smtp = ResolveSmtpConfig();
        if (string.IsNullOrWhiteSpace(smtp.AuthUsername) || string.IsNullOrWhiteSpace(smtp.AppPassword))
        {
            return new AdminTestSendEmailResponse
            {
                Succeeded = false,
                RecipientEmail = recipientEmail,
                RenderedSubject = renderedSubject,
                Message = "Chưa cấu hình EmailSettings:SenderEmail / AppPassword (hoặc Email:Username / Password trong User Secrets / .env)."
            };
        }

        var sendResult = await SendMimeEmailAsync(
            smtp,
            recipientEmail.Trim(),
            "Quản trị viên English Lab AI",
            renderedSubject,
            renderedBody,
            cancellationToken);

        return new AdminTestSendEmailResponse
        {
            Succeeded = sendResult.Succeeded,
            UsedDevFallback = sendResult.UsedDevFallback,
            RecipientEmail = recipientEmail.Trim(),
            RenderedSubject = renderedSubject,
            Message = sendResult.Succeeded
                ? $"Đã gửi email thử nghiệm ({template.Name}) tới {recipientEmail.Trim()} thành công qua MailKit SMTP."
                : (sendResult.ErrorMessage ?? "Gửi email thử nghiệm thất bại. Vui lòng kiểm tra cấu hình SMTP / App Password.")
        };
    }

    private async Task<EmailSendResult> SendWithResolvedSmtpFailSafeAsync(
        string toEmail,
        string? recipientName,
        string subject,
        string htmlBody,
        string templateCode,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(toEmail))
        {
            return new EmailSendResult(Succeeded: false, ErrorMessage: "Thiếu email người nhận.");
        }

        var smtp = ResolveSmtpConfig();
        if (string.IsNullOrWhiteSpace(smtp.AuthUsername) || string.IsNullOrWhiteSpace(smtp.AppPassword))
        {
            _logger.LogInformation(
                "[EMAIL {TemplateCode}] Chưa cấu hình SMTP AppPassword — bỏ qua gửi thực tế cho {Email} (Subject: {Subject}).",
                templateCode,
                toEmail,
                subject);
            return new EmailSendResult(Succeeded: false, UsedDevFallback: _environment.IsDevelopment(), ErrorMessage: "Chưa cấu hình SMTP.");
        }

        return await SendMimeEmailAsync(smtp, toEmail.Trim(), recipientName, subject, htmlBody, cancellationToken);
    }

    private async Task<EmailSendResult> SendMimeEmailAsync(
        ResolvedSmtpConfig smtp,
        string toEmail,
        string? recipientName,
        string subject,
        string htmlBody,
        CancellationToken cancellationToken)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(smtp.SenderName, smtp.SenderEmail));
            message.To.Add(new MailboxAddress(string.IsNullOrWhiteSpace(recipientName) ? toEmail : recipientName.Trim(), toEmail));
            message.Subject = subject;

            var builder = new BodyBuilder
            {
                HtmlBody = htmlBody
            };
            message.Body = builder.ToMessageBody();

            using var client = new SmtpClient
            {
                Timeout = 15000
            };

            var secureOption = smtp.SmtpPort switch
            {
                465 => SecureSocketOptions.SslOnConnect,
                587 => SecureSocketOptions.StartTls,
                _ => SecureSocketOptions.Auto
            };

            await client.ConnectAsync(smtp.SmtpHost, smtp.SmtpPort, secureOption, cancellationToken);
            await client.AuthenticateAsync(smtp.AuthUsername, smtp.AppPassword, cancellationToken);
            await client.SendAsync(message, cancellationToken);
            await client.DisconnectAsync(quit: true, cancellationToken);

            _logger.LogInformation("Đã gửi email qua MailKit tới {Email} ({Host}:{Port}) - Subject: {Subject}", toEmail, smtp.SmtpHost, smtp.SmtpPort, subject);
            return new EmailSendResult(Succeeded: true, UsedDevFallback: false);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Gửi email qua MailKit SMTP ({Host}:{Port}) thất bại cho {Email}.", smtp.SmtpHost, smtp.SmtpPort, toEmail);
            return new EmailSendResult(
                Succeeded: false,
                ErrorMessage: $"Gửi email qua SMTP thất bại: {ex.Message}");
        }
    }

    private ResolvedSmtpConfig ResolveSmtpConfig()
    {
        var host = !string.IsNullOrWhiteSpace(_settings.SmtpHost)
            ? _settings.SmtpHost.Trim()
            : (!string.IsNullOrWhiteSpace(_legacyOptions.SmtpHost) ? _legacyOptions.SmtpHost.Trim() : "smtp.gmail.com");

        var port = _settings.SmtpPort > 0
            ? _settings.SmtpPort
            : (_legacyOptions.SmtpPort > 0 ? _legacyOptions.SmtpPort : 587);

        var senderName = !string.IsNullOrWhiteSpace(_settings.SenderName)
            ? _settings.SenderName.Trim()
            : (!string.IsNullOrWhiteSpace(_legacyOptions.FromName) ? _legacyOptions.FromName.Trim() : PlatformName);

        var authUsername = !string.IsNullOrWhiteSpace(_settings.SenderEmail)
            ? _settings.SenderEmail.Trim()
            : (_legacyOptions.Username?.Trim() ?? string.Empty);

        var senderEmail = !string.IsNullOrWhiteSpace(_settings.SenderEmail)
            ? _settings.SenderEmail.Trim()
            : (!string.IsNullOrWhiteSpace(_legacyOptions.FromEmail) ? _legacyOptions.FromEmail.Trim() : authUsername);

        var rawPassword = !string.IsNullOrWhiteSpace(_settings.AppPassword)
            ? _settings.AppPassword
            : (_legacyOptions.Password ?? string.Empty);

        var normalizedPassword = rawPassword.Replace(" ", string.Empty).Trim();

        return new ResolvedSmtpConfig(host, port, senderName, senderEmail, authUsername, normalizedPassword);
    }

    private sealed record ResolvedSmtpConfig(
        string SmtpHost,
        int SmtpPort,
        string SenderName,
        string SenderEmail,
        string AuthUsername,
        string AppPassword);
}
