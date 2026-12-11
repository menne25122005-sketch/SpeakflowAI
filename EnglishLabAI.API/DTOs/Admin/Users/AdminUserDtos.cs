using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Admin.Users;

public class AdminUserListItemResponse
{
    public int UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public string Role { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public int EnrollmentCount { get; set; }
    public int OrderCount { get; set; }
}

public class AdminUserListResponse
{
    public string? Search { get; set; }
    public string? StatusFilter { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public int TotalCount { get; set; }
    public int TotalPages => PageSize > 0 ? (int)Math.Ceiling(TotalCount / (double)PageSize) : 0;
    public List<AdminUserListItemResponse> Items { get; set; } = new();
}

public class AdminUserEnrollmentItemDto
{
    public int EnrollmentId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public DateTime ActivatedAt { get; set; }
    public string AccessStatus { get; set; } = string.Empty;
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public decimal ProgressPercent { get; set; }
}

public class AdminUserOrderItemDto
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public decimal TotalAmount { get; set; }
    public string PaymentStatus { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = string.Empty;
    public DateTime TransactionDate { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? PaidAt { get; set; }
}

public class AdminUserQuizResultItemDto
{
    public int QuizId { get; set; }
    public string QuizTitle { get; set; } = string.Empty;
    public string CourseTitle { get; set; } = string.Empty;
    public int AttemptCount { get; set; }
    public decimal BestScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal BestScorePercent { get; set; }
    public decimal LatestScorePercent { get; set; }
    public decimal PassScorePercent { get; set; }
    public bool IsPassed { get; set; }
    public DateTime? LastSubmittedAt { get; set; }
}

public class AdminUserCertificateItemDto
{
    public int CertificateId { get; set; }
    public string CertificateCode { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public DateTime IssuedAt { get; set; }
    public string Status { get; set; } = string.Empty;
}

public class AdminUserDetailResponse
{
    public int UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public string? AvatarUrl { get; set; }
    public string Role { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public int ActiveEnrollmentsCount { get; set; }
    public int TotalOrdersCount { get; set; }
    public int CompletedAttemptsCount { get; set; }
    public int CertificatesCount { get; set; }
    public List<AdminUserEnrollmentItemDto> Enrollments { get; set; } = new();
    public List<AdminUserOrderItemDto> Orders { get; set; } = new();
    public List<AdminUserQuizResultItemDto> QuizResults { get; set; } = new();
    public List<AdminUserCertificateItemDto> Certificates { get; set; } = new();
}

public class AdminUpdateUserRequest
{
    [Required(ErrorMessage = "Vui lòng nhập họ và tên.")]
    [StringLength(150, MinimumLength = 2, ErrorMessage = "Họ và tên phải từ 2 đến 150 ký tự.")]
    public string FullName { get; set; } = string.Empty;

    [Phone(ErrorMessage = "Số điện thoại không hợp lệ.")]
    [StringLength(20, ErrorMessage = "Số điện thoại không được vượt quá 20 ký tự.")]
    public string? PhoneNumber { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn trạng thái.")]
    [RegularExpression("^(Active|Locked)$", ErrorMessage = "Trạng thái tài khoản chỉ chấp nhận Active hoặc Locked.")]
    public string Status { get; set; } = "Active";
}
