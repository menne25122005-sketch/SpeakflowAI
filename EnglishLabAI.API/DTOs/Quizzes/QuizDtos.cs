using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Quizzes;

public class AdminQuizListItemResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public int? SectionId { get; set; }
    public string? SectionTitle { get; set; }
    public List<int> SourceSectionIds { get; set; } = [];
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
    public int ParticipatedStudentCount { get; set; }
    public int PassedStudentCount { get; set; }
    public decimal PassRatePercent { get; set; }
    public decimal? AverageScorePercent { get; set; }

    // Cấu hình quy chế Đợt đánh giá (App_Data/exam-sessions-config.json)
    public string AssessmentType { get; set; } = "Practice";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public int MaxAttempts { get; set; } = 0;
    public bool ShuffleQuestions { get; set; } = false;
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public string SessionState { get; set; } = "Draft";

    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class AdminExamSessionsKpiResponse
{
    public int TotalSessions { get; set; }
    public int OpenCount { get; set; }
    public int UpcomingCount { get; set; }
    public int ClosedCount { get; set; }
    public int DraftCount { get; set; }
    public int TotalAttempts { get; set; }
}

public class AdminExamSessionsListResponse
{
    public AdminExamSessionsKpiResponse Kpi { get; set; } = new();
    public List<AdminQuizListItemResponse> Items { get; set; } = new();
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

    public int? SectionId { get; set; }

    public List<int>? SourceSectionIds { get; set; }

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

    // Cấu hình quy chế Đợt đánh giá
    [MaxLength(30)]
    public string? AssessmentType { get; set; }

    public DateTime? OpenAt { get; set; }

    public DateTime? CloseAt { get; set; }

    [Range(0, 100, ErrorMessage = "Giới hạn lượt làm bài phải từ 0 (không giới hạn) đến 100.")]
    public int MaxAttempts { get; set; } = 0;

    public bool ShuffleQuestions { get; set; } = false;

    [MaxLength(30)]
    public string? ResultDisplayPolicy { get; set; }
}

public class AdminAutoPickQuestionsRequest
{
    public int? CourseId { get; set; }
    public int? SectionId { get; set; }
    public List<int>? SectionIds { get; set; }

    [Range(0, 100, ErrorMessage = "Số câu Từ vựng không hợp lệ.")]
    public int VocabularyCount { get; set; } = 0;

    [Range(0, 100, ErrorMessage = "Số câu Ngữ pháp không hợp lệ.")]
    public int GrammarCount { get; set; } = 0;

    [Range(0, 100, ErrorMessage = "Số câu Đọc hiểu không hợp lệ.")]
    public int ReadingCount { get; set; } = 0;

    public bool ReplaceExisting { get; set; } = true;
}

public class AdminCloneQuizRequest
{
    [MaxLength(200)]
    public string? Title { get; set; }

    public DateTime? OpenAt { get; set; }

    public DateTime? CloseAt { get; set; }
}

public class AdminExamSessionAttemptItem
{
    public int AttemptId { get; set; }
    public int AttemptNumber { get; set; }
    public decimal Score { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
}

public class AdminExamSessionParticipantItem
{
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public int AttemptsUsed { get; set; }
    public decimal BestScorePercent { get; set; }
    public int LatestAttemptId { get; set; }
    public DateTime? LatestSubmittedAt { get; set; }
    public bool IsPassed { get; set; }
    public List<AdminExamSessionAttemptItem> Attempts { get; set; } = new();
}

public class AdminExamSessionNonParticipantItem
{
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public DateTime EnrolledAt { get; set; }
}

public class AdminExamSessionHardestQuestionItem
{
    public int QuestionId { get; set; }
    public string Content { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public int TotalAnswered { get; set; }
    public int WrongCount { get; set; }
    public decimal WrongRatePercent { get; set; }
}

public class AdminExamSessionResultsResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string AssessmentType { get; set; } = "Practice";
    public string SessionState { get; set; } = "Draft";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public int MaxAttempts { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";

    // KPI của đợt đánh giá
    public int ParticipatedCount { get; set; }
    public int EnrolledCount { get; set; }
    public int NotParticipatedCount { get; set; }
    public int TotalAttempts { get; set; }
    public int PassedStudentCount { get; set; }
    public decimal PassRatePercent { get; set; }
    public decimal AverageScorePercent { get; set; }
    public decimal? HighestScorePercent { get; set; }
    public decimal? LowestScorePercent { get; set; }

    public List<AdminExamSessionParticipantItem> Participants { get; set; } = new();
    public List<AdminExamSessionNonParticipantItem> NonParticipants { get; set; } = new();
    public List<AdminExamSessionHardestQuestionItem> HardestQuestions { get; set; } = new();
}

public class AdminRemindStudentsRequest
{
    public List<int>? UserIds { get; set; }

    [MaxLength(1000)]
    public string? CustomMessage { get; set; }
}

public class AdminRemindStudentsResponse
{
    public int TargetCount { get; set; }
    public int EmailSentCount { get; set; }
    public int RealtimeSentCount { get; set; }
    public string Message { get; set; } = string.Empty;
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
    public int? SectionId { get; set; }
    public string? SectionTitle { get; set; }
    public List<int> SourceSectionIds { get; set; } = [];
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

    // Quy chế đợt đánh giá đồng bộ từ Admin
    public string AssessmentType { get; set; } = "Practice";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public string SessionState { get; set; } = "Open";
    public int MaxAttempts { get; set; } = 0;
    public int AttemptsUsed { get; set; } = 0;
    public int? RemainingAttempts { get; set; }
    public bool ShuffleQuestions { get; set; } = false;
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public bool CanStart { get; set; } = true;
    public string? BlockReason { get; set; }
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
    public string Topic { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string? SelectedAnswer { get; set; }
}

public class StartQuizAttemptResponse
{
    public int AttemptId { get; set; }
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public int? LessonId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string QuizTitle { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public int TotalQuestions { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public List<StartQuizQuestionItemResponse> Questions { get; set; } = new();
}

public class StudentQuizAttemptSummaryItemResponse
{
    public int AttemptId { get; set; }
    public int AttemptNumber { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public decimal Score { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public string ResultStatus { get; set; } = "Failed";
    public int CorrectCount { get; set; }
    public int TotalQuestions { get; set; }
    public int WrongCount { get; set; }
    public bool HasMissingAiExplanations { get; set; }
}

public class StudentQuizAttemptsOverviewResponse
{
    public int QuizId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public int? SectionId { get; set; }
    public string? SectionTitle { get; set; }
    public List<int> SourceSectionIds { get; set; } = [];
    public int? LessonId { get; set; }
    public string? LessonTitle { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public int TotalQuestions { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public decimal? BestScorePercent { get; set; }
    public bool HasPassed { get; set; }
    public string? CourseCertificateCode { get; set; }

    // Quy chế đợt đánh giá
    public string AssessmentType { get; set; } = "Practice";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public string SessionState { get; set; } = "Open";
    public int MaxAttempts { get; set; } = 0;
    public int AttemptsUsed { get; set; } = 0;
    public int? RemainingAttempts { get; set; }
    public bool ShuffleQuestions { get; set; } = false;
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public bool CanStart { get; set; } = true;
    public string? BlockReason { get; set; }

    public List<StudentQuizAttemptSummaryItemResponse> Attempts { get; set; } = new();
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
    public int? LessonId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string QuizTitle { get; set; } = string.Empty;
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public bool ShowAnswersAfterSubmit { get; set; }
    public string ResultDisplayPolicy { get; set; } = "FullWithAI";
    public string Status { get; set; } = string.Empty;
    public DateTime StartedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public decimal TotalScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal ScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public string ResultStatus { get; set; } = string.Empty;
    public int CorrectCount { get; set; }
    public int WrongCount { get; set; }
    public int UnansweredCount { get; set; }
    public int TotalQuestions { get; set; }
    public string AIExplanationSummaryStatus { get; set; } = "NotRequired";
    public bool HasMissingAiExplanations { get; set; }
    public string? AINotice { get; set; }
    public string? CourseCertificateCode { get; set; }
    public string? NewlyIssuedCertificateCode { get; set; }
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
