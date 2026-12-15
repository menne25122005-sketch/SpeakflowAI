using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Quizzes;

public class AdminQuizListItemResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public int? LessonId { get; set; }
    public string? LessonTitle { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public bool ShowAnswersAfterSubmit { get; set; }
    public string Status { get; set; } = "Draft";
    public int QuestionCount { get; set; }
    public decimal TotalScore { get; set; }
    public int AttemptCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class AdminQuizQuestionItemResponse
{
    public int QuestionId { get; set; }
    public string Topic { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string CorrectAnswer { get; set; } = string.Empty;
    public string? Explanation { get; set; }
    public string SourceType { get; set; } = "Manual";
    public string QuestionStatus { get; set; } = "Active";
    public decimal Score { get; set; }
    public int SortOrder { get; set; }
}

public class AdminQuizDetailResponse : AdminQuizListItemResponse
{
    public List<AdminQuizQuestionItemResponse> Questions { get; set; } = new();
}

public class AdminUpsertQuizRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn khóa học.")]
    public int CourseId { get; set; }

    public int? LessonId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập tên bài kiểm tra.")]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    [Range(1, 300, ErrorMessage = "Thời lượng làm bài từ 1 đến 300 phút.")]
    public int? DurationMinutes { get; set; }

    [Range(0, 100, ErrorMessage = "Điểm đạt phải nằm trong khoảng 0 đến 100%.")]
    public decimal PassScore { get; set; } = 70m;

    public bool IsRequiredForCertificate { get; set; } = true;

    public bool ShowAnswersAfterSubmit { get; set; } = true;

    [MaxLength(20)]
    public string Status { get; set; } = "Draft";
}

public class AdminChangeQuizStatusRequest
{
    [Required(ErrorMessage = "Vui lòng chọn trạng thái.")]
    [MaxLength(20)]
    public string Status { get; set; } = "Published";
}

public class AdminQuizQuestionAssignmentItem
{
    [Range(1, int.MaxValue)]
    public int QuestionId { get; set; }

    [Range(0.25, 100, ErrorMessage = "Điểm mỗi câu phải lớn hơn 0.")]
    public decimal Score { get; set; } = 1.00m;

    [Range(1, 1000)]
    public int SortOrder { get; set; } = 1;
}

public class AdminSyncQuizQuestionsRequest
{
    [Required]
    public List<AdminQuizQuestionAssignmentItem> Questions { get; set; } = new();
}

// =========================================================================
// STUDENT QUIZ & ATTEMPT DTOs
// =========================================================================

public class StudentCourseQuizItemResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public int? LessonId { get; set; }
    public string? LessonTitle { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public int QuestionCount { get; set; }
    public int AttemptCount { get; set; }
    public decimal? BestScorePercent { get; set; }
    public bool HasPassed { get; set; }
    public int? LatestAttemptId { get; set; }
    public DateTime? LatestSubmittedAt { get; set; }
    public int? InProgressAttemptId { get; set; }
}

/// <summary>
/// Câu hỏi gửi cho học viên khi đang làm bài.
/// TUYỆT ĐỐI KHÔNG chứa CorrectAnswer hay Explanation.
/// </summary>
public class StartQuizQuestionItemResponse
{
    public int QuestionId { get; set; }
    public int SortOrder { get; set; }
    public decimal Score { get; set; }
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string? SelectedAnswer { get; set; }
}

public class StartQuizAttemptResponse
{
    public int AttemptId { get; set; }
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string QuizTitle { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public List<StartQuizQuestionItemResponse> Questions { get; set; } = new();
}

public class SubmitQuizAnswerItemRequest
{
    public int QuestionId { get; set; }

    [MaxLength(10)]
    public string? SelectedAnswer { get; set; }
}

public class SubmitQuizAttemptRequest
{
    public int? AttemptId { get; set; }

    public List<SubmitQuizAnswerItemRequest> Answers { get; set; } = new();
}

public class AttemptAnswerDetailResponse
{
    public int AnswerId { get; set; }
    public int QuestionId { get; set; }
    public int SortOrder { get; set; }
    public decimal QuestionScore { get; set; }
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string? SelectedAnswer { get; set; }
    public bool IsCorrect { get; set; }
    public decimal AwardedScore { get; set; }
    public string? CorrectAnswer { get; set; }
    public string? ReferenceExplanation { get; set; }
    public string? AIExplanation { get; set; }
    public string AIExplanationStatus { get; set; } = "NotRequired";
}

public class QuizAttemptDetailResponse
{
    public int AttemptId { get; set; }
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string QuizTitle { get; set; } = string.Empty;
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public bool ShowAnswersAfterSubmit { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime StartedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public decimal TotalScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public string ResultStatus { get; set; } = string.Empty;
    public int CorrectCount { get; set; }
    public int WrongCount { get; set; }
    public int TotalQuestions { get; set; }
    public string AIExplanationSummaryStatus { get; set; } = "NotRequired";
    public string? AINotice { get; set; }
    public List<AttemptAnswerDetailResponse> Answers { get; set; } = new();
}

// =========================================================================
// ADMIN QUIZ OVERVIEW (Chiều sâu theo khóa học & Bài đã nộp gần nhất)
// =========================================================================

public class AdminQuizLessonSummaryItem
{
    public int LessonId { get; set; }
    public string LessonTitle { get; set; } = string.Empty;
    public string SectionTitle { get; set; } = string.Empty;
    public int SectionSortOrder { get; set; }
    public int LessonSortOrder { get; set; }
    public int ApprovedQuestionCount { get; set; }
    public int PendingDraftQuestionCount { get; set; }
    public int PublishedQuizCount { get; set; }
    public int DraftQuizCount { get; set; }
    public int TotalQuizCount { get; set; }
    public int SubmittedAttemptCount { get; set; }
    public int PassedAttemptCount { get; set; }
    public decimal? AverageScorePercent { get; set; }
}

public class AdminQuizCourseSummaryItem
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public string CourseStatus { get; set; } = string.Empty;
    public int LessonCount { get; set; }
    public int ApprovedQuestionCount { get; set; }
    public int PendingDraftQuestionCount { get; set; }
    public int PublishedQuizCount { get; set; }
    public int DraftQuizCount { get; set; }
    public int TotalQuizCount { get; set; }
    public int SubmittedAttemptCount { get; set; }
    public int PassedAttemptCount { get; set; }
    public decimal? AverageScorePercent { get; set; }
    public List<AdminQuizLessonSummaryItem> Lessons { get; set; } = new();
}

public class AdminRecentQuizAttemptItem
{
    public int AttemptId { get; set; }
    public int QuizId { get; set; }
    public string QuizTitle { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? ResultStatus { get; set; }
    public decimal TotalScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public decimal PassScore { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
}

public class AdminQuizOverviewResponse
{
    public int ApprovedQuestionCount { get; set; }
    public int PendingDraftQuestionCount { get; set; }
    public int PublishedQuizCount { get; set; }
    public int DraftQuizCount { get; set; }
    public int TotalQuizCount { get; set; }
    public int SubmittedAttemptCount { get; set; }
    public int InProgressAttemptCount { get; set; }
    public int PassedAttemptCount { get; set; }
    public decimal AverageScorePercent { get; set; }
    public List<AdminQuizCourseSummaryItem> Courses { get; set; } = new();
    public List<AdminRecentQuizAttemptItem> RecentSubmissions { get; set; } = new();
}
