namespace EnglishLabAI.Services.Interfaces;

public static class ExamAssessmentTypes
{
    public const string Placement = "Placement";
    public const string Progress = "Progress";
    public const string Midterm = "Midterm";
    public const string Final = "Final";
    public const string Practice = "Practice";

    public static readonly string[] All = [Placement, Progress, Midterm, Final, Practice];

    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return Practice;
        return All.FirstOrDefault(v => string.Equals(v, value.Trim(), StringComparison.OrdinalIgnoreCase))
               ?? Practice;
    }

    public static bool IsValid(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        return All.Any(v => string.Equals(v, value.Trim(), StringComparison.OrdinalIgnoreCase));
    }
}

public static class ExamResultDisplayPolicies
{
    public const string FullWithAI = "FullWithAI";
    public const string ScoreAndAnswers = "ScoreAndAnswers";
    public const string ScoreOnly = "ScoreOnly";

    public static readonly string[] All = [FullWithAI, ScoreAndAnswers, ScoreOnly];

    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return FullWithAI;
        return All.FirstOrDefault(v => string.Equals(v, value.Trim(), StringComparison.OrdinalIgnoreCase))
               ?? FullWithAI;
    }

    public static bool IsValid(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        return All.Any(v => string.Equals(v, value.Trim(), StringComparison.OrdinalIgnoreCase));
    }
}

public static class ExamSessionStates
{
    public const string Draft = "Draft";
    public const string Upcoming = "Upcoming";
    public const string Open = "Open";
    public const string Closed = "Closed";
}

public sealed class ExamSessionConfig
{
    public int? SectionId { get; set; }
    public List<int> SourceSectionIds { get; set; } = [];
    public string AssessmentType { get; set; } = ExamAssessmentTypes.Practice;
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public int MaxAttempts { get; set; } = 0;
    public bool ShuffleQuestions { get; set; } = false;
    public bool IsRequiredForCertificate { get; set; } = true;
    public string ResultDisplayPolicy { get; set; } = ExamResultDisplayPolicies.FullWithAI;

    public static ExamSessionConfig CreateDefault(bool isRequiredForCertificate = true, bool showAnswersAfterSubmit = true)
    {
        return new ExamSessionConfig
        {
            SectionId = null,
            AssessmentType = ExamAssessmentTypes.Practice,
            OpenAt = null,
            CloseAt = null,
            MaxAttempts = 0,
            ShuffleQuestions = false,
            IsRequiredForCertificate = isRequiredForCertificate,
            ResultDisplayPolicy = showAnswersAfterSubmit
                ? ExamResultDisplayPolicies.FullWithAI
                : ExamResultDisplayPolicies.ScoreOnly
        };
    }
}

public interface IExamSessionConfigService
{
    Task<ExamSessionConfig> GetAsync(
        int quizId,
        bool defaultIsRequiredForCertificate = true,
        bool defaultShowAnswersAfterSubmit = true,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, ExamSessionConfig>> GetManyAsync(
        IEnumerable<(int QuizId, bool IsRequiredForCertificate, bool ShowAnswersAfterSubmit)> quizzes,
        CancellationToken cancellationToken = default);

    Task<ExamSessionConfig> SaveAsync(
        int quizId,
        ExamSessionConfig config,
        CancellationToken cancellationToken = default);

    Task RemoveAsync(
        int quizId,
        CancellationToken cancellationToken = default);

    string ComputeSessionState(
        string quizStatus,
        ExamSessionConfig config,
        DateTime? utcNow = null);
}
