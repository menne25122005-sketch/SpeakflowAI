using System.ComponentModel.DataAnnotations;
using EnglishLabAI.DTOs.Evaluation;

namespace EnglishLabAI.DTOs.Quizzes;

public class StudentExamCourseItemResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public int OpenExamCount { get; set; }
    public int UpcomingExamCount { get; set; }
    public int RequiredPassedCount { get; set; }
    public int RequiredTotalCount { get; set; }
    public int PracticeQuizCount { get; set; }
    public int UnresolvedWrongQuestionCount { get; set; }
}

public class StudentExamHubSummaryResponse
{
    public int OpenSessionsCount { get; set; }
    public int RequiredPassedCount { get; set; }
    public int RequiredTotalCount { get; set; }
    public decimal? AverageBestScorePercent { get; set; }
    public int TotalSubmittedAttempts { get; set; }
    public int UnresolvedWrongQuestionCount { get; set; }
}

public class StudentExamSessionItemResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public int? SectionId { get; set; }
    public string? SectionTitle { get; set; }
    public List<int> SourceSectionIds { get; set; } = [];
    public int? LessonId { get; set; }
    public string? LessonTitle { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string AssessmentType { get; set; } = "Practice";
    public string SessionState { get; set; } = "Open";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public int? DurationMinutes { get; set; }
    public int QuestionCount { get; set; }
    public decimal PassScore { get; set; }
    public int MaxAttempts { get; set; }
    public int AttemptsUsed { get; set; }
    public int? RemainingAttempts { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public decimal? BestScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public int? LatestAttemptId { get; set; }
    public DateTime? LatestSubmittedAt { get; set; }
    public bool CanStart { get; set; }
    public string? BlockReason { get; set; }
}

public class StudentExamTopicAvailabilityResponse
{
    public int AllCount { get; set; }
    public int VocabularyCount { get; set; }
    public int GrammarCount { get; set; }
    public int ReadingCount { get; set; }
}

public class StudentCourseExamHubResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public StudentExamHubSummaryResponse Summary { get; set; } = new();
    public List<StudentExamSessionItemResponse> OfficialSessions { get; set; } = new();
    public List<StudentExamSessionItemResponse> PracticeQuizzes { get; set; } = new();
    public StudentExamTopicAvailabilityResponse TopicAvailability { get; set; } = new();
    public AcademicEvaluationSummaryDto? Evaluation { get; set; }
}

public class StudentCourseAttemptHistoryItemResponse
{
    public int AttemptId { get; set; }
    public int QuizId { get; set; }
    public string QuizTitle { get; set; } = string.Empty;
    public string AssessmentType { get; set; } = "Practice";
    public decimal Score { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public int CorrectCount { get; set; }
    public int TotalQuestions { get; set; }
    public int WrongCount { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public bool HasMissingAiExplanations { get; set; }
}

// =========================================================================
// STATELESS PRACTICE SESSION DTOs (Không ghi đè QuizAttempts)
// =========================================================================

public class GeneratePracticeRequest
{
    [Required]
    [MaxLength(30)]
    public string Mode { get; set; } = "Topic"; // "Topic" | "WrongQuestions"

    [MaxLength(30)]
    public string? Topic { get; set; } = "All"; // "All" | "Vocabulary" | "Grammar" | "Reading"

    [Range(1, 30, ErrorMessage = "Số lượng câu ôn luyện từ 1 đến 30.")]
    public int Count { get; set; } = 10;
}

/// <summary>
/// Câu hỏi gửi cho học viên khi đang ôn luyện.
/// TUYỆT ĐỐI KHÔNG chứa CorrectAnswer hoặc Explanation (BR-09).
/// </summary>
public class PracticeQuestionItemResponse
{
    public int QuestionId { get; set; }
    public int SortOrder { get; set; }
    public string Content { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
}

public class GeneratePracticeResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string Mode { get; set; } = "Topic";
    public string Topic { get; set; } = "All";
    public int RequestedCount { get; set; }
    public int TotalQuestions { get; set; }
    public List<PracticeQuestionItemResponse> Questions { get; set; } = new();
}

public class PracticeAnswerSubmitItem
{
    [Range(1, int.MaxValue)]
    public int QuestionId { get; set; }

    [MaxLength(10)]
    public string? SelectedAnswer { get; set; }
}

public class SubmitPracticeRequest
{
    [MaxLength(30)]
    public string Mode { get; set; } = "Topic";

    [MaxLength(30)]
    public string? Topic { get; set; } = "All";

    [Required]
    public List<PracticeAnswerSubmitItem> Answers { get; set; } = new();

    public bool RequestAiExplanation { get; set; } = false;
}

public class PracticeResultItemResponse
{
    public int QuestionId { get; set; }
    public int SortOrder { get; set; }
    public string Content { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string? SelectedAnswer { get; set; }
    public string CorrectAnswer { get; set; } = string.Empty;
    public bool IsCorrect { get; set; }
    public string? OfficialExplanation { get; set; }
    public string? AiExplanation { get; set; }
    public string AiExplanationStatus { get; set; } = "NotRequired";
}

public class SubmitPracticeResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string Mode { get; set; } = "Topic";
    public string Topic { get; set; } = "All";
    public int TotalQuestions { get; set; }
    public int CorrectCount { get; set; }
    public int WrongCount { get; set; }
    public int UnansweredCount { get; set; }
    public decimal ScorePercent { get; set; }
    public string AiExplanationStatus { get; set; } = "NotRequired";
    public string? AiNotice { get; set; }
    public List<PracticeResultItemResponse> Items { get; set; } = new();
}

public class ExplainPracticeWrongRequest
{
    [Required]
    public List<PracticeAnswerSubmitItem> WrongAnswers { get; set; } = new();
}

public class ExplainPracticeWrongResponse
{
    public string AiExplanationStatus { get; set; } = "NotRequired";
    public string? AiNotice { get; set; }
    public Dictionary<int, string> ExplanationsByQuestionId { get; set; } = new();
}
