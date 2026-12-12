using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Quizzes;

public class QuestionItemResponse
{
    public int QuestionId { get; set; }
    public string Topic { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string CorrectAnswer { get; set; } = string.Empty;
    public string? Explanation { get; set; }
    public int? SourceLessonId { get; set; }
    public string? SourceLessonTitle { get; set; }
    public int? SourceCourseId { get; set; }
    public string? SourceCourseTitle { get; set; }
    public string SourceType { get; set; } = "Manual";
    public int? ApprovedFromDraftId { get; set; }
    public string Status { get; set; } = "Active";
    public int QuizUsageCount { get; set; }
    public string CreatedByName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class AdminUpsertQuestionRequest
{
    [Required(ErrorMessage = "Vui lòng chọn chủ đề câu hỏi.")]
    [MaxLength(30)]
    public string Topic { get; set; } = "Vocabulary";

    [Required(ErrorMessage = "Vui lòng nhập nội dung câu hỏi.")]
    public string Content { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập 4 phương án A, B, C, D.")]
    public Dictionary<string, string> Options { get; set; } = new();

    [Required(ErrorMessage = "Vui lòng chọn đáp án đúng (A, B, C hoặc D).")]
    [MaxLength(10)]
    public string CorrectAnswer { get; set; } = "A";

    public string? Explanation { get; set; }

    public int? SourceLessonId { get; set; }

    [MaxLength(20)]
    public string? Status { get; set; }
}

public class AIQuestionDraftItemResponse
{
    public int DraftId { get; set; }
    public Guid BatchId { get; set; }
    public int? SourceLessonId { get; set; }
    public string? SourceLessonTitle { get; set; }
    public int? SourceCourseId { get; set; }
    public string? SourceCourseTitle { get; set; }
    public string Topic { get; set; } = string.Empty;
    public string? SourceText { get; set; }
    public string GeneratedContent { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string SuggestedAnswer { get; set; } = string.Empty;
    public string? SuggestedExplanation { get; set; }
    public string ReviewStatus { get; set; } = "Pending";
    public string? ValidationWarning { get; set; }
    public int? ApprovedQuestionId { get; set; }
    public string? ReviewerName { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string CreatedByName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class AdminGenerateAIQuestionsRequest
{
    public int? SourceLessonId { get; set; }

    public string? SourceText { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn chủ đề câu hỏi.")]
    [MaxLength(30)]
    public string Topic { get; set; } = "Vocabulary";

    [Range(1, 20, ErrorMessage = "Số lượng câu hỏi mỗi lần sinh từ 1 đến 20.")]
    public int QuestionCount { get; set; } = 5;

    [MaxLength(20)]
    public string Difficulty { get; set; } = "Medium";
}

public class AdminGenerateAIQuestionsResponse
{
    public Guid BatchId { get; set; }
    public string ModelName { get; set; } = string.Empty;
    public int? LatencyMs { get; set; }
    public int GeneratedCount { get; set; }
    public List<AIQuestionDraftItemResponse> Drafts { get; set; } = new();
}

public class AdminApproveDraftRequest
{
    [MaxLength(30)]
    public string? Topic { get; set; }

    public string? Content { get; set; }

    public Dictionary<string, string>? Options { get; set; }

    [MaxLength(10)]
    public string? CorrectAnswer { get; set; }

    public string? Explanation { get; set; }

    public int? SourceLessonId { get; set; }
}

public class AdminApproveDraftResponse
{
    public int DraftId { get; set; }
    public int ApprovedQuestionId { get; set; }
    public QuestionItemResponse Question { get; set; } = null!;
}

public class AdminGeminiConfigStatusResponse
{
    public bool ApiKeyConfigured { get; set; }
    public string MaskedApiKey { get; set; } = string.Empty;
    public string ModelName { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = string.Empty;
    public int TimeoutSeconds { get; set; }
}

public class AdminGeminiConnectionTestResponse : AdminGeminiConfigStatusResponse
{
    public bool Connected { get; set; }
    public int? HttpStatusCode { get; set; }
    public int? LatencyMs { get; set; }
    public string Message { get; set; } = string.Empty;
    public string? SampleReply { get; set; }
    public DateTime CheckedAtUtc { get; set; }
}
