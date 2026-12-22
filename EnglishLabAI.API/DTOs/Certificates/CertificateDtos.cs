using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Certificates;

public class AdminChangeCertificateStatusRequest
{
    [Required(ErrorMessage = "Vui lòng chọn trạng thái chứng chỉ.")]
    [RegularExpression("^(Valid|Revoked)$", ErrorMessage = "Trạng thái chứng chỉ chỉ chấp nhận Valid hoặc Revoked.")]
    public string Status { get; set; } = string.Empty;

    [StringLength(500, ErrorMessage = "Lý do thu hồi không được vượt quá 500 ký tự.")]
    public string? RevokeReason { get; set; }
}

public class AdminIssueCertificateRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Học viên không hợp lệ.")]
    public int UserId { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Khóa học không hợp lệ.")]
    public int CourseId { get; set; }

    public bool OverrideEligibility { get; set; } = false;
}

public class CertificateItemResponse
{
    public int CertificateId { get; set; }
    public string CertificateCode { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string? StudentEmail { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CertificateTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public int TotalDurationSeconds { get; set; }
    public DateTime IssuedAt { get; set; }
    public string Status { get; set; } = "Valid";
    public string? RevokeReason { get; set; }
    public string? CertificateTemplateUrl { get; set; }
    public string CertificateSignerName { get; set; } = "TS. Lê Quang Huy";
    public string VerifyUrl { get; set; } = string.Empty;
    public string PlatformName { get; set; } = "English Lab AI";

    // Cấu hình câu chữ động của phôi chứng chỉ (từ App_Data/certificate-templates.json)
    public string HeadingEn { get; set; } = "CERTIFICATE OF COMPLETION";
    public string HeadingVi { get; set; } = "CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC";
    public string IntroText { get; set; } = "Trân trọng chứng nhận học viên";
    public string CompletionText { get; set; } = "Đã hoàn thành xuất sắc chương trình đào tạo trực tuyến của khóa học";
    public string SignerName { get; set; } = "TS. Lê Quang Huy";
    public string SignerTitle { get; set; } = "GIÁM ĐỐC ĐÀO TẠO · ENGLISH LAB AI";
    public bool ShowQrCode { get; set; } = true;
}

public class ClaimCertificateResponse
{
    public bool Issued { get; set; }
    public bool AlreadyIssued { get; set; }
    public string Message { get; set; } = string.Empty;
    public int CompletedRequiredLessons { get; set; }
    public int TotalRequiredLessons { get; set; }
    public int CompletionPercent { get; set; }
    public int MinCompletionPercent { get; set; } = 100;
    public int PassedRequiredQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public List<string> MissingRequirements { get; set; } = new();
    public CertificateItemResponse? Certificate { get; set; }
}

public class RequiredQuizEligibilityItemResponse
{
    public int QuizId { get; set; }
    public string QuizTitle { get; set; } = string.Empty;
    public decimal PassScore { get; set; }
    public decimal? BestScorePercent { get; set; }
    public bool IsPassed { get; set; }
}

public class StudentCourseCertificateEligibilityResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public bool IsCertificateEnabled { get; set; }
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public int LessonProgressPercent { get; set; }
    public int MinCompletionPercent { get; set; } = 100;
    public bool IsLessonsCompleted { get; set; }
    public List<RequiredQuizEligibilityItemResponse> RequiredQuizzes { get; set; } = new();
    public int PassedQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public bool IsAllQuizzesPassed { get; set; }
    public bool IsEligible { get; set; }
    public List<string> MissingRequirements { get; set; } = new();
    public string? ExistingCertificateCode { get; set; }
    public string? ExistingCertificateStatus { get; set; }
    public int? ContinueLessonId { get; set; }
}

public class StudentEnrolledCertificateProgressItem
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string? CourseThumbnail { get; set; }
    public string CourseLevel { get; set; } = string.Empty;
    public bool IsCertificateEnabled { get; set; }
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public int LessonProgressPercent { get; set; }
    public int MinCompletionPercent { get; set; } = 100;
    public int PassedQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public bool IsEligible { get; set; }
    public List<string> MissingRequirements { get; set; } = new();
}

public class MyCertificatesDashboardResponse
{
    public int ValidCertificateCount { get; set; }
    public int EligibleCourseCount { get; set; }
    public int InProgressCourseCount { get; set; }
    public List<CertificateItemResponse> Certificates { get; set; } = new();
    public List<StudentEnrolledCertificateProgressItem> EnrolledProgress { get; set; } = new();
}

public class AdminCertificateListResponse
{
    // Backward-compatible summary fields
    public int TotalCertificates { get; set; }
    public int ValidCertificates { get; set; }

    // Mức 2 KPI fields
    public int TotalIssued { get; set; }
    public int ValidCount { get; set; }
    public int RevokedCount { get; set; }
    public string? TopCourseTitle { get; set; }
    public int TopCourseCount { get; set; }

    // Pagination metadata
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public int TotalFilteredCount { get; set; }
    public int TotalPages { get; set; } = 1;

    public List<CertificateItemResponse> Certificates { get; set; } = new();
}

public class AdminCourseStudentEligibilityItem
{
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public DateTime EnrolledAt { get; set; }
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public int CompletionPercent { get; set; }
    public bool QuizRequired { get; set; }
    public bool QuizPassed { get; set; }
    public decimal? BestQuizScore { get; set; }
    public int PassedQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public bool IsEligible { get; set; }
    public int? CertificateId { get; set; }
    public string? CertificateCode { get; set; }
    public string? CertificateStatus { get; set; }
    public DateTime? IssuedAt { get; set; }
}

public class AdminCourseCertificateEligibilityResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public bool CertificateEnabled { get; set; }
    public int MinCompletionPercent { get; set; }
    public bool RequireFinalQuizPass { get; set; }
    public bool HasActiveQuizzes { get; set; }
    public int TotalCountedLessons { get; set; }
    public List<AdminCourseStudentEligibilityItem> Students { get; set; } = new();
}
