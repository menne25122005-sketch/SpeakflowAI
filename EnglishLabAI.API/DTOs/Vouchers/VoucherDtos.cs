using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Vouchers;

public static class VoucherDiscountTypes
{
    public const string Percentage = "Percentage";
    public const string FixedAmount = "FixedAmount";

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (string.Equals(value.Trim(), Percentage, StringComparison.OrdinalIgnoreCase)) return Percentage;
        if (string.Equals(value.Trim(), FixedAmount, StringComparison.OrdinalIgnoreCase)) return FixedAmount;
        return null;
    }
}

public static class VoucherLifecycleStates
{
    public const string Active = "Active";
    public const string Scheduled = "Scheduled";
    public const string Expired = "Expired";
    public const string Exhausted = "Exhausted";
    public const string Disabled = "Disabled";
}

public static class VoucherUsageStatuses
{
    public const string Reserved = "Reserved";
    public const string Redeemed = "Redeemed";
    public const string Released = "Released";
}

public class PublicCourseVoucherItemResponse
{
    public string VoucherId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string DiscountType { get; set; } = VoucherDiscountTypes.Percentage;
    public decimal DiscountValue { get; set; }
    public decimal? MaxDiscountAmount { get; set; }
    public decimal MinOrderAmount { get; set; }
    public DateTime? EndAt { get; set; }
    public int? RemainingUses { get; set; }
    public decimal EstimatedDiscountAmount { get; set; }
    public decimal EstimatedFinalAmount { get; set; }
}

public class ValidateVoucherRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Mã khóa học không hợp lệ.")]
    public int CourseId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập mã voucher.")]
    [MaxLength(40, ErrorMessage = "Mã voucher tối đa 40 ký tự.")]
    public string Code { get; set; } = string.Empty;
}

public class ValidateVoucherResponse
{
    public bool IsValid { get; set; }
    public string Message { get; set; } = string.Empty;
    public string? VoucherId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? Name { get; set; }
    public string? DiscountType { get; set; }
    public decimal? DiscountValue { get; set; }
    public decimal? MaxDiscountAmount { get; set; }
    public decimal OriginalAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal FinalAmount { get; set; }
}

public class ApplyOrderVoucherRequest
{
    [MaxLength(40, ErrorMessage = "Mã voucher tối đa 40 ký tự.")]
    public string? Code { get; set; }
}

public class AdminVoucherItemResponse
{
    public string VoucherId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string DiscountType { get; set; } = VoucherDiscountTypes.Percentage;
    public decimal DiscountValue { get; set; }
    public decimal? MaxDiscountAmount { get; set; }
    public decimal MinOrderAmount { get; set; }
    public bool ApplyToAllCourses { get; set; } = true;
    public List<int> ApplicableCourseIds { get; set; } = [];
    public List<string> ApplicableCourseTitles { get; set; } = [];
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int MaxTotalUses { get; set; }
    public int MaxUsesPerUser { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public bool IsPublic { get; set; } = true;
    public string LifecycleState { get; set; } = VoucherLifecycleStates.Active;
    public int RedeemedCount { get; set; }
    public int ReservedCount { get; set; }
    public decimal TotalDiscountGiven { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class AdminVoucherListResponse
{
    public int TotalCount { get; set; }
    public int ActiveCount { get; set; }
    public int TotalRedeemedUses { get; set; }
    public decimal TotalDiscountGiven { get; set; }
    public List<AdminVoucherItemResponse> Vouchers { get; set; } = [];
}

public class AdminVoucherUsageItemResponse
{
    public string UsageId { get; set; } = string.Empty;
    public string VoucherId { get; set; } = string.Empty;
    public string VoucherCode { get; set; } = string.Empty;
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public decimal OriginalAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal FinalAmount { get; set; }
    public string Status { get; set; } = VoucherUsageStatuses.Reserved;
    public DateTime CreatedAt { get; set; }
    public DateTime? RedeemedAt { get; set; }
}

public class AdminVoucherDetailResponse
{
    public AdminVoucherItemResponse Voucher { get; set; } = new();
    public List<AdminVoucherUsageItemResponse> Usages { get; set; } = [];
}

public class UpsertVoucherRequest
{
    [Required(ErrorMessage = "Vui lòng nhập mã voucher.")]
    [MinLength(3, ErrorMessage = "Mã voucher cần ít nhất 3 ký tự.")]
    [MaxLength(40, ErrorMessage = "Mã voucher tối đa 40 ký tự.")]
    public string Code { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập tên chương trình ưu đãi.")]
    [MinLength(3, ErrorMessage = "Tên voucher cần ít nhất 3 ký tự.")]
    [MaxLength(160, ErrorMessage = "Tên voucher tối đa 160 ký tự.")]
    public string Name { get; set; } = string.Empty;

    [MaxLength(500, ErrorMessage = "Mô tả tối đa 500 ký tự.")]
    public string? Description { get; set; }

    [Required]
    public string DiscountType { get; set; } = VoucherDiscountTypes.Percentage;

    [Range(0.01, 100000000, ErrorMessage = "Giá trị giảm phải lớn hơn 0.")]
    public decimal DiscountValue { get; set; }

    [Range(0, 100000000, ErrorMessage = "Mức giảm tối đa không hợp lệ.")]
    public decimal? MaxDiscountAmount { get; set; }

    [Range(0, 100000000, ErrorMessage = "Giá trị đơn tối thiểu không hợp lệ.")]
    public decimal MinOrderAmount { get; set; } = 0m;

    public bool ApplyToAllCourses { get; set; } = true;

    public List<int> ApplicableCourseIds { get; set; } = [];

    public DateTime? StartAt { get; set; }

    public DateTime? EndAt { get; set; }

    [Range(0, 1000000, ErrorMessage = "Tổng số lượt tối đa không hợp lệ.")]
    public int MaxTotalUses { get; set; } = 0;

    [Range(1, 100, ErrorMessage = "Số lượt tối đa mỗi học viên phải từ 1 đến 100.")]
    public int MaxUsesPerUser { get; set; } = 1;

    public bool IsActive { get; set; } = true;

    public bool IsPublic { get; set; } = true;
}

public class ToggleVoucherStatusRequest
{
    public bool IsActive { get; set; }
}
