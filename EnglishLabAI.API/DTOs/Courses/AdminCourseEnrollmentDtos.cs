using System.ComponentModel.DataAnnotations;
using EnglishLabAI.DTOs.Evaluation;

namespace EnglishLabAI.DTOs.Courses;

public static class CourseAnnouncementAudiences
{
    public const string AllActive = "ALL_ACTIVE";
    public const string Under50Percent = "UNDER_50_PERCENT";
    public const string Completed = "COMPLETED";
}

public class AdminCourseEnrollmentKpiResponse
{
    public int TotalEnrolled { get; set; }
    public int ActiveCount { get; set; }
    public int CompletedCount { get; set; }
    public int RevokedOrInactiveCount { get; set; }
    public decimal AverageProgressPercent { get; set; }
    public int Under50ActiveCount { get; set; }
    public int GraduatedCount { get; set; }
    public int GradeACount { get; set; }
    public int GradeBCount { get; set; }
    public int GradeCCount { get; set; }
    public int GradeDCount { get; set; }
    public int NotPassedCount { get; set; }
    public decimal AverageFinalScore { get; set; }
    public string GradingScale { get; set; } = GradingScales.Scale100;
    public string GradingScaleLabel { get; set; } = GradingScales.GetLabel(GradingScales.Scale100);
    public string FormattedAverageFinalScore { get; set; } = "0/100";
}

public class AdminCourseEnrollmentItemResponse
{
    public int EnrollmentId { get; set; }
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public string? OrderCode { get; set; }
    public string? OrderStatus { get; set; }
    public string EnrollmentStatus { get; set; } = string.Empty;
    public DateTime? ActivatedAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public decimal ProgressPercent { get; set; }
    public DateTime? LastAccessedAt { get; set; }
    public AcademicEvaluationSummaryDto? Evaluation { get; set; }
}

public class AdminCourseEnrollmentListResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public AdminCourseEnrollmentKpiResponse Kpi { get; set; } = new();
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalFilteredCount { get; set; }
    public int TotalPages { get; set; }
    public List<AdminCourseEnrollmentItemResponse> Items { get; set; } = [];
}

public class AdminUpdateEnrollmentStatusRequest
{
    [Required(ErrorMessage = "Trạng thái quyền học không được để trống.")]
    [MaxLength(30)]
    public string Status { get; set; } = string.Empty;

    [MaxLength(500, ErrorMessage = "Lý do không được vượt quá 500 ký tự.")]
    public string? Reason { get; set; }
}

public class AdminUpdateEnrollmentStatusResponse
{
    public int EnrollmentId { get; set; }
    public string EnrollmentStatus { get; set; } = string.Empty;
    public DateTime? ActivatedAt { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class AdminResendEnrollmentEmailResponse
{
    public bool Succeeded { get; set; }
    public bool UsedDevFallback { get; set; }
    public string RecipientEmail { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public class AdminCourseAnnouncementItemResponse
{
    public string Id { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Audience { get; set; } = CourseAnnouncementAudiences.AllActive;
    public int RecipientCount { get; set; }
    public int SentSuccessCount { get; set; }
    public string SentBy { get; set; } = string.Empty;
    public DateTime SentAt { get; set; }
}

public class AdminCreateCourseAnnouncementRequest
{
    [Required(ErrorMessage = "Tiêu đề thông báo không được để trống.")]
    [MaxLength(200, ErrorMessage = "Tiêu đề thông báo tối đa 200 ký tự.")]
    public string Title { get; set; } = string.Empty;

    [Required(ErrorMessage = "Nội dung thông báo không được để trống.")]
    [MaxLength(4000, ErrorMessage = "Nội dung thông báo tối đa 4000 ký tự.")]
    public string Message { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng chọn đối tượng nhận thông báo.")]
    [MaxLength(40)]
    public string Audience { get; set; } = CourseAnnouncementAudiences.AllActive;
}

public class AdminSendCourseAnnouncementResponse
{
    public AdminCourseAnnouncementItemResponse Announcement { get; set; } = new();
    public int FailedCount { get; set; }
    public string Message { get; set; } = string.Empty;
}
