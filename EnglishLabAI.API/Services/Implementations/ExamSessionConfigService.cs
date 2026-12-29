using System.Text;
using System.Text.Json;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class ExamSessionConfigService : IExamSessionConfigService
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<ExamSessionConfigService> _logger;

    public ExamSessionConfigService(
        IHostEnvironment environment,
        ILogger<ExamSessionConfigService> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "exam-sessions-config.json");
        _logger = logger;
    }

    public async Task<ExamSessionConfig> GetAsync(
        int quizId,
        bool defaultIsRequiredForCertificate = true,
        bool defaultShowAnswersAfterSubmit = true,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (doc.Sessions.TryGetValue(quizId.ToString(), out var stored) && stored is not null)
            {
                return Normalize(stored, defaultIsRequiredForCertificate, defaultShowAnswersAfterSubmit);
            }

            return ExamSessionConfig.CreateDefault(defaultIsRequiredForCertificate, defaultShowAnswersAfterSubmit);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, ExamSessionConfig>> GetManyAsync(
        IEnumerable<(int QuizId, bool IsRequiredForCertificate, bool ShowAnswersAfterSubmit)> quizzes,
        CancellationToken cancellationToken = default)
    {
        var list = quizzes.GroupBy(x => x.QuizId).Select(g => g.First()).ToList();
        var result = new Dictionary<int, ExamSessionConfig>(list.Count);
        if (list.Count == 0)
        {
            return result;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            foreach (var item in list)
            {
                if (doc.Sessions.TryGetValue(item.QuizId.ToString(), out var stored) && stored is not null)
                {
                    result[item.QuizId] = Normalize(stored, item.IsRequiredForCertificate, item.ShowAnswersAfterSubmit);
                }
                else
                {
                    result[item.QuizId] = ExamSessionConfig.CreateDefault(
                        item.IsRequiredForCertificate,
                        item.ShowAnswersAfterSubmit);
                }
            }

            return result;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<ExamSessionConfig> SaveAsync(
        int quizId,
        ExamSessionConfig config,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var normalized = Normalize(
                config,
                config.IsRequiredForCertificate,
                !string.Equals(config.ResultDisplayPolicy, ExamResultDisplayPolicies.ScoreOnly, StringComparison.OrdinalIgnoreCase));
            doc.Sessions[quizId.ToString()] = normalized;
            await SaveUnlockedAsync(doc, cancellationToken);
            return Clone(normalized);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task RemoveAsync(int quizId, CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (doc.Sessions.Remove(quizId.ToString()))
            {
                await SaveUnlockedAsync(doc, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    public string ComputeSessionState(
        string quizStatus,
        ExamSessionConfig config,
        DateTime? utcNow = null)
    {
        if (string.Equals(quizStatus, "Draft", StringComparison.OrdinalIgnoreCase))
        {
            return ExamSessionStates.Draft;
        }

        if (string.Equals(quizStatus, "Archived", StringComparison.OrdinalIgnoreCase))
        {
            return ExamSessionStates.Closed;
        }

        var now = utcNow ?? DateTime.UtcNow;

        if (config.CloseAt.HasValue && now > NormalizeUtc(config.CloseAt.Value))
        {
            return ExamSessionStates.Closed;
        }

        if (config.OpenAt.HasValue && now < NormalizeUtc(config.OpenAt.Value))
        {
            return ExamSessionStates.Upcoming;
        }

        return ExamSessionStates.Open;
    }

    private async Task<ExamSessionConfigDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var fresh = new ExamSessionConfigDocument();
            await SaveUnlockedAsync(fresh, ct);
            return fresh;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            if (string.IsNullOrWhiteSpace(json))
            {
                var fresh = new ExamSessionConfigDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            var parsed = JsonSerializer.Deserialize<ExamSessionConfigDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fresh = new ExamSessionConfigDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            parsed.Sessions ??= new Dictionary<string, ExamSessionConfig>(StringComparer.OrdinalIgnoreCase);
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc {Path}, sử dụng cấu hình mặc định rỗng.", _filePath);
            return new ExamSessionConfigDocument();
        }
    }

    private async Task SaveUnlockedAsync(ExamSessionConfigDocument document, CancellationToken ct)
    {
        var dir = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static ExamSessionConfig Normalize(
        ExamSessionConfig source,
        bool fallbackRequired,
        bool fallbackShowAnswers)
    {
        var normalizedPolicy = ExamResultDisplayPolicies.IsValid(source.ResultDisplayPolicy)
            ? ExamResultDisplayPolicies.Normalize(source.ResultDisplayPolicy)
            : (fallbackShowAnswers ? ExamResultDisplayPolicies.FullWithAI : ExamResultDisplayPolicies.ScoreOnly);

        return new ExamSessionConfig
        {
            SectionId = source.SectionId.HasValue && source.SectionId.Value > 0 ? source.SectionId.Value : null,
            SourceSectionIds = (source.SourceSectionIds ?? []).Where(id => id > 0).Distinct().ToList(),
            AssessmentType = ExamAssessmentTypes.Normalize(source.AssessmentType),
            OpenAt = source.OpenAt.HasValue ? NormalizeUtc(source.OpenAt.Value) : null,
            CloseAt = source.CloseAt.HasValue ? NormalizeUtc(source.CloseAt.Value) : null,
            MaxAttempts = Math.Clamp(source.MaxAttempts, 0, 100),
            ShuffleQuestions = source.ShuffleQuestions,
            IsRequiredForCertificate = source.IsRequiredForCertificate,
            ResultDisplayPolicy = normalizedPolicy
        };
    }

    private static ExamSessionConfig Clone(ExamSessionConfig source) => new()
    {
        SectionId = source.SectionId,
        SourceSectionIds = (source.SourceSectionIds ?? []).ToList(),
        AssessmentType = source.AssessmentType,
        OpenAt = source.OpenAt,
        CloseAt = source.CloseAt,
        MaxAttempts = source.MaxAttempts,
        ShuffleQuestions = source.ShuffleQuestions,
        IsRequiredForCertificate = source.IsRequiredForCertificate,
        ResultDisplayPolicy = source.ResultDisplayPolicy
    };

    private static DateTime NormalizeUtc(DateTime value)
    {
        return value.Kind switch
        {
            DateTimeKind.Utc => value,
            DateTimeKind.Local => value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
        };
    }

    private sealed class ExamSessionConfigDocument
    {
        public Dictionary<string, ExamSessionConfig> Sessions { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    }
}
