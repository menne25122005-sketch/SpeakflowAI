using System.Text;
using System.Text.Json;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonCertificateTemplateStore : ICertificateTemplateStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCertificateTemplateStore> _logger;

    public JsonCertificateTemplateStore(
        IHostEnvironment environment,
        ILogger<JsonCertificateTemplateStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "certificate-templates.json");
        _logger = logger;
    }

    public CertificateTemplateTextConfig GetDefaultTemplate() => CertificateTemplateTextConfig.CreateDefault();

    public async Task<(CertificateTemplateTextConfig Config, bool HasCourseOverride)> GetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return ResolveForCourse(document, courseId);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, (CertificateTemplateTextConfig Config, bool HasCourseOverride)>> GetForCoursesAsync(
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default)
    {
        var distinctIds = courseIds.Distinct().ToList();
        var result = new Dictionary<int, (CertificateTemplateTextConfig, bool)>(distinctIds.Count);
        if (distinctIds.Count == 0)
        {
            return result;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            foreach (var courseId in distinctIds)
            {
                result[courseId] = ResolveForCourse(document, courseId);
            }

            return result;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CertificateTemplateTextConfig> SaveForCourseAsync(
        int courseId,
        CertificateTemplateTextConfig config,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var normalized = NormalizeConfig(config, document.DefaultTemplate);
            document.Courses[courseId.ToString()] = normalized;
            await SaveUnlockedAsync(document, cancellationToken);
            return CloneConfig(normalized);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CertificateTemplateTextConfig> ResetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (document.Courses.Remove(courseId.ToString()))
            {
                await SaveUnlockedAsync(document, cancellationToken);
            }

            return CloneConfig(document.DefaultTemplate);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task CloneCourseConfigAsync(
        int sourceCourseId,
        int targetCourseId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (document.Courses.TryGetValue(sourceCourseId.ToString(), out var sourceConfig))
            {
                document.Courses[targetCourseId.ToString()] = CloneConfig(sourceConfig);
                await SaveUnlockedAsync(document, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    private static (CertificateTemplateTextConfig Config, bool HasCourseOverride) ResolveForCourse(
        CertificateTemplatesDocument document,
        int courseId)
    {
        if (document.Courses.TryGetValue(courseId.ToString(), out var courseOverride) && courseOverride is not null)
        {
            return (NormalizeConfig(courseOverride, document.DefaultTemplate), true);
        }

        return (CloneConfig(document.DefaultTemplate), false);
    }

    private async Task<CertificateTemplatesDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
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
            var parsed = JsonSerializer.Deserialize<CertificateTemplatesDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = CreateDefaultDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.DefaultTemplate = NormalizeConfig(parsed.DefaultTemplate, CertificateTemplateTextConfig.CreateDefault());
            parsed.Courses ??= new Dictionary<string, CertificateTemplateTextConfig>(StringComparer.Ordinal);
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khôi phục cấu hình phôi chứng chỉ mặc định.", _filePath);
            var fallback = CreateDefaultDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(CertificateTemplatesDocument document, CancellationToken ct)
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

    private static CertificateTemplatesDocument CreateDefaultDocument() => new()
    {
        DefaultTemplate = CertificateTemplateTextConfig.CreateDefault(),
        Courses = new Dictionary<string, CertificateTemplateTextConfig>(StringComparer.Ordinal)
    };

    private static CertificateTemplateTextConfig NormalizeConfig(
        CertificateTemplateTextConfig? source,
        CertificateTemplateTextConfig fallback)
    {
        if (source is null)
        {
            return CloneConfig(fallback);
        }

        return new CertificateTemplateTextConfig
        {
            HeadingEn = string.IsNullOrWhiteSpace(source.HeadingEn) ? fallback.HeadingEn : source.HeadingEn.Trim(),
            HeadingVi = string.IsNullOrWhiteSpace(source.HeadingVi) ? fallback.HeadingVi : source.HeadingVi.Trim(),
            IntroText = string.IsNullOrWhiteSpace(source.IntroText) ? fallback.IntroText : source.IntroText.Trim(),
            CompletionText = string.IsNullOrWhiteSpace(source.CompletionText) ? fallback.CompletionText : source.CompletionText.Trim(),
            SignerName = string.IsNullOrWhiteSpace(source.SignerName) ? fallback.SignerName : source.SignerName.Trim(),
            SignerTitle = string.IsNullOrWhiteSpace(source.SignerTitle) ? fallback.SignerTitle : source.SignerTitle.Trim(),
            ShowQrCode = source.ShowQrCode
        };
    }

    private static CertificateTemplateTextConfig CloneConfig(CertificateTemplateTextConfig source) => new()
    {
        HeadingEn = source.HeadingEn,
        HeadingVi = source.HeadingVi,
        IntroText = source.IntroText,
        CompletionText = source.CompletionText,
        SignerName = source.SignerName,
        SignerTitle = source.SignerTitle,
        ShowQrCode = source.ShowQrCode
    };

    private sealed class CertificateTemplatesDocument
    {
        public CertificateTemplateTextConfig DefaultTemplate { get; set; } = CertificateTemplateTextConfig.CreateDefault();
        public Dictionary<string, CertificateTemplateTextConfig> Courses { get; set; } = new(StringComparer.Ordinal);
    }
}
