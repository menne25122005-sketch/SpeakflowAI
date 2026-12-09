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
