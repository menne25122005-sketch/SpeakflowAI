namespace EnglishLabAI.Services.Interfaces;

public interface IGeminiAIService
{
    Task<GeminiGenerateQuestionsResult> GenerateQuestionsAsync(
        GeminiGenerateQuestionsInput input,
        CancellationToken cancellationToken = default);

    Task<GeminiExplainWrongAnswersResult> ExplainWrongAnswersAsync(
        GeminiExplainWrongAnswersInput input,
        CancellationToken cancellationToken = default);
}

public class GeminiGenerateQuestionsInput
{
    public string SourceText { get; set; } = string.Empty;
    public string? LessonTitle { get; set; }
    public string Topic { get; set; } = "Vocabulary";
    public int QuestionCount { get; set; } = 5;
    public string Difficulty { get; set; } = "Medium";
    public int? RelatedLessonId { get; set; }
    public int? RequestedByUserId { get; set; }
}

public class GeminiGeneratedQuestionItem
{
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string CorrectAnswer { get; set; } = string.Empty;
    public string? Explanation { get; set; }
    public string? ValidationWarning { get; set; }
}

public class GeminiGenerateQuestionsResult
{
    public bool Succeeded { get; set; }
    public string? ErrorMessage { get; set; }
    public string? ModelName { get; set; }
    public int? LatencyMs { get; set; }
    public List<GeminiGeneratedQuestionItem> Questions { get; set; } = new();
}

public class WrongAnswerForAIInput
{
    public int QuestionId { get; set; }
    public string QuestionContent { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string? SelectedAnswer { get; set; }
    public string CorrectAnswer { get; set; } = string.Empty;
    public string? ReferenceExplanation { get; set; }
}

public class GeminiExplainWrongAnswersInput
{
    public int AttemptId { get; set; }
    public int StudentUserId { get; set; }
    public List<WrongAnswerForAIInput> WrongAnswers { get; set; } = new();
}

public class GeminiExplainWrongAnswersResult
{
    public bool Succeeded { get; set; }
    /// <summary>
    /// Success | Unavailable | Failed | Timeout | NotRequired
    /// </summary>
    public string Status { get; set; } = "Unavailable";
    public string? Notice { get; set; }
    public Dictionary<int, string> ExplanationsByQuestionId { get; set; } = new();
}
