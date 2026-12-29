using System.ComponentModel.DataAnnotations;
using EnglishLabAI.DTOs.Evaluation;

namespace EnglishLabAI.DTOs.Learning;

public class MyCourseItemResponse
{
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Level { get; set; } = string.Empty;
    public int? ProgramDetailId { get; set; }
    public string? ProgramName { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string CourseStatus { get; set; } = string.Empty;
    public string EnrollmentStatus { get; set; } = "Active";
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public int TotalRequiredLessons { get; set; }
    public decimal ProgressPercent { get; set; }
    public int? NextLessonId { get; set; }
    public int? LastLessonId { get; set; }
    public string? LastLessonTitle { get; set; }
    public int LastPositionSeconds { get; set; }
    public DateTime? LastAccessedAt { get; set; }
    public DateTime? ActivatedAt { get; set; }
    public string? CertificateCode { get; set; }
    public AcademicEvaluationSummaryDto? Evaluation { get; set; }
}

public class LearnCourseQuizSummaryResponse
{
    public int QuizId { get; set; }
    public int? LessonId { get; set; }
    public string Title { get; set; } = string.Empty;
    public int QuestionCount { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal PassScore { get; set; }
    public bool IsRequiredForCertificate { get; set; }
    public int AttemptCount { get; set; }
    public decimal? BestScorePercent { get; set; }
    public bool HasPassed { get; set; }
    public int? LatestAttemptId { get; set; }
    public string AssessmentType { get; set; } = "Practice";
    public DateTime? OpenAt { get; set; }
    public DateTime? CloseAt { get; set; }
    public string SessionState { get; set; } = "Open";
    public int MaxAttempts { get; set; } = 0;
    public int AttemptsUsed { get; set; } = 0;
    public int? RemainingAttempts { get; set; }
    public bool CanStart { get; set; } = true;
    public string? BlockReason { get; set; }
}

public class LearnLessonResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public bool IsEnrolled { get; set; }
    public bool IsPreviewMode { get; set; }
    public string? CertificateCode { get; set; }

    public int CurrentLessonId { get; set; }
    public int SectionId { get; set; }
    public string SectionTitle { get; set; } = string.Empty;
    public string LessonTitle { get; set; } = string.Empty;
    public string? LessonDescription { get; set; }
    public string? LessonObjectives { get; set; }
    public string VideoSourceType { get; set; } = string.Empty;
    public string? VideoUrl { get; set; }
    public string? YouTubeVideoId { get; set; }
    public int DurationSeconds { get; set; }

    public decimal LessonProgressPercent { get; set; }
    public string LessonProgressStatus { get; set; } = "NotStarted";
    public int LastPositionSeconds { get; set; }

    public int CompletedRequiredLessons { get; set; }
    public int TotalRequiredLessons { get; set; }
    public decimal CourseProgressPercent { get; set; }

    public int? PreviousLessonId { get; set; }
    public int? NextLessonId { get; set; }

    public List<LearnResourceResponse> Resources { get; set; } = new();
    public List<LearnLessonQuestionResponse> LessonQuestions { get; set; } = new();
    public List<LearnCourseQuizSummaryResponse> Quizzes { get; set; } = new();
    public List<LearnSidebarSectionResponse> Sections { get; set; } = new();
}

public class LearnLessonQuestionResponse
{
    public int QuestionId { get; set; }
    public string Topic { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public Dictionary<string, string> Options { get; set; } = new();
    public string CorrectAnswer { get; set; } = string.Empty;
    public string? Explanation { get; set; }
}

public class LearnResourceResponse
{
    public int ResourceId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string FileUrl { get; set; } = string.Empty;
    public string ResourceType { get; set; } = string.Empty;
    public long? FileSizeBytes { get; set; }
}

public class LearnSidebarSectionResponse
{
    public int SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public List<LearnSidebarLessonResponse> Lessons { get; set; } = new();
}

public class LearnSidebarLessonResponse
{
    public int LessonId { get; set; }
    public string Title { get; set; } = string.Empty;
    public int DurationSeconds { get; set; }
    public bool IsPreview { get; set; }
    public bool IsCountedForProgress { get; set; }
    public bool CanAccess { get; set; }
    public string ProgressStatus { get; set; } = "NotStarted";
    public decimal ProgressPercent { get; set; }
    public int LastPositionSeconds { get; set; }
}

public class UpdateProgressRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Mã bài học không hợp lệ.")]
    public int LessonId { get; set; }

    [Range(0, int.MaxValue, ErrorMessage = "Vị trí xem video không hợp lệ.")]
    public int LastPositionSeconds { get; set; }

    [Range(0, 100, ErrorMessage = "Phần trăm tiến độ phải từ 0 đến 100.")]
    public decimal ProgressPercent { get; set; }

    [Range(0, 100, ErrorMessage = "Tỷ lệ đã xem phải từ 0 đến 100.")]
    public decimal? WatchedPercent { get; set; }

    public bool MarkCompleted { get; set; }
}

public class UpdateProgressResponse
{
    public bool Succeeded { get; set; }
    public string? ErrorMessage { get; set; }
    public string LessonStatus { get; set; } = "NotStarted";
    public decimal LessonProgressPercent { get; set; }
    public int LastPositionSeconds { get; set; }
    public int CompletedRequiredLessons { get; set; }
    public int TotalRequiredLessons { get; set; }
    public decimal CourseProgressPercent { get; set; }
    public string? CertificateCode { get; set; }
    public string? NewlyIssuedCertificateCode { get; set; }
}

public class LearningHistoryItemResponse
{
    public int LessonId { get; set; }
    public string LessonTitle { get; set; } = string.Empty;
    public string SectionTitle { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string? CourseThumbnailUrl { get; set; }
    public string Status { get; set; } = string.Empty;
    public decimal ProgressPercent { get; set; }
    public int LastPositionSeconds { get; set; }
    public int DurationSeconds { get; set; }
    public DateTime FirstAccessedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
}

public class LearningHistoryPageResponse
{
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
    public List<LearningHistoryItemResponse> Items { get; set; } = new();
}
