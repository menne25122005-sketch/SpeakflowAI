using System.Text;
using System.Text.Json;
using EnglishLabAI.DTOs.Evaluation;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonCourseGradingConfigStore : ICourseGradingConfigStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCourseGradingConfigStore> _logger;

    public JsonCourseGradingConfigStore(
        IHostEnvironment environment,
        ILogger<JsonCourseGradingConfigStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "course-grading-config.json");
        _logger = logger;
    }

    public CourseGradingConfigDto GetDefaultConfig() => CourseGradingConfigDto.CreateDefault();

    public async Task<(CourseGradingConfigDto Config, bool HasCourseOverride)> GetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (document.Courses.TryGetValue(courseId.ToString(), out var overrideCfg) && overrideCfg is not null)
            {
                return (Normalize(overrideCfg, document.DefaultConfig), true);
            }

            return (Clone(document.DefaultConfig), false);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, CourseGradingConfigDto>> GetForCoursesAsync(
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default)
    {
        var distinctIds = courseIds.Distinct().ToList();
        var result = new Dictionary<int, CourseGradingConfigDto>(distinctIds.Count);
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
                if (document.Courses.TryGetValue(courseId.ToString(), out var overrideCfg) && overrideCfg is not null)
                {
                    result[courseId] = Normalize(overrideCfg, document.DefaultConfig);
                }
                else
                {
                    result[courseId] = Clone(document.DefaultConfig);
                }
            }

            return result;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CourseGradingConfigDto> SaveForCourseAsync(
        int courseId,
        CourseGradingConfigDto config,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var normalized = Normalize(config, document.DefaultConfig);
            document.Courses[courseId.ToString()] = normalized;
            await SaveUnlockedAsync(document, cancellationToken);
            return Clone(normalized);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CourseGradingConfigDto> ResetForCourseAsync(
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

            return Clone(document.DefaultConfig);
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
            if (document.Courses.TryGetValue(sourceCourseId.ToString(), out var sourceCfg) && sourceCfg is not null)
            {
                document.Courses[targetCourseId.ToString()] = Clone(sourceCfg);
                await SaveUnlockedAsync(document, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<GradingConfigDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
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
            var parsed = JsonSerializer.Deserialize<GradingConfigDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = CreateDefaultDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.DefaultConfig = Normalize(parsed.DefaultConfig, CourseGradingConfigDto.CreateDefault());
            parsed.Courses ??= new Dictionary<string, CourseGradingConfigDto>(StringComparer.Ordinal);
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khôi phục cấu hình đánh giá mặc định.", _filePath);
            var fallback = CreateDefaultDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(GradingConfigDocument document, CancellationToken ct)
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

    private static GradingConfigDocument CreateDefaultDocument() => new()
    {
        DefaultConfig = CourseGradingConfigDto.CreateDefault(),
        Courses = new Dictionary<string, CourseGradingConfigDto>(StringComparer.Ordinal)
    };

    private static CourseGradingConfigDto Normalize(CourseGradingConfigDto? source, CourseGradingConfigDto fallback)
    {
        if (source is null)
        {
            return Clone(fallback);
        }

        var scale = GradingScales.Normalize(source.GradingScale);
        var scaleMax = GradingScales.GetMaxScore(scale);
        var (defA, defB, defC, defD) = GradingScales.GetDefaultThresholds(scale);

        var wProgress = Math.Clamp(source.ProgressWeightPercent, 0, 100);
        var wProcess = Math.Clamp(source.ProcessExamWeightPercent, 0, 100);
        var wFinal = Math.Clamp(source.FinalExamWeightPercent, 0, 100);
        if (wProgress + wProcess + wFinal != 100)
        {
            wProgress = fallback.ProgressWeightPercent;
            wProcess = fallback.ProcessExamWeightPercent;
            wFinal = fallback.FinalExamWeightPercent;
        }

        var a = source.GradeAMinScore;
        var b = source.GradeBMinScore;
        var c = source.GradeCMinScore;
        var d = source.GradeDMinScore;

        if (string.Equals(scale, GradingScales.PassFail, StringComparison.OrdinalIgnoreCase))
        {
            if (d <= 0m || d > 100m)
            {
                d = defD;
            }

            a = defA;
            b = defB;
            c = defC;
        }
        else if (!(a <= scaleMax && a > b && b > c && c > d && d > 0m))
        {
            a = defA;
            b = defB;
            c = defC;
            d = defD;
        }

        return new CourseGradingConfigDto
        {
            GradingScale = scale,
            ProgressWeightPercent = wProgress,
            ProcessExamWeightPercent = wProcess,
            FinalExamWeightPercent = wFinal,
            GradeAMinScore = a,
            GradeBMinScore = b,
            GradeCMinScore = c,
            GradeDMinScore = d,
            ShowGradeOnCertificate = source.ShowGradeOnCertificate
        };
    }

    private static CourseGradingConfigDto Clone(CourseGradingConfigDto source) => new()
    {
        GradingScale = GradingScales.Normalize(source.GradingScale),
        ProgressWeightPercent = source.ProgressWeightPercent,
        ProcessExamWeightPercent = source.ProcessExamWeightPercent,
        FinalExamWeightPercent = source.FinalExamWeightPercent,
        GradeAMinScore = source.GradeAMinScore,
        GradeBMinScore = source.GradeBMinScore,
        GradeCMinScore = source.GradeCMinScore,
        GradeDMinScore = source.GradeDMinScore,
        ShowGradeOnCertificate = source.ShowGradeOnCertificate
    };

    private sealed class GradingConfigDocument
    {
        public CourseGradingConfigDto DefaultConfig { get; set; } = CourseGradingConfigDto.CreateDefault();
        public Dictionary<string, CourseGradingConfigDto> Courses { get; set; } = new(StringComparer.Ordinal);
    }
}
