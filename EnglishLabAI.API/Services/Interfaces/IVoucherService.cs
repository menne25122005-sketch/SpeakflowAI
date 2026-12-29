using EnglishLabAI.DTOs.Vouchers;

namespace EnglishLabAI.Services.Interfaces;

public sealed class VoucherRecord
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
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int MaxTotalUses { get; set; }
    public int MaxUsesPerUser { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public bool IsPublic { get; set; } = true;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public sealed class VoucherUsageRecord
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
    public DateTime? ReleasedAt { get; set; }
}

public sealed record VoucherReservationResult(
    bool Succeeded,
    string? ErrorMessage,
    int StatusCode,
    VoucherUsageRecord? Usage);

public interface IVoucherStore
{
    Task<(List<VoucherRecord> Vouchers, List<VoucherUsageRecord> Usages)> GetSnapshotAsync(
        CancellationToken cancellationToken = default);

    Task<VoucherUsageRecord?> GetActiveUsageByOrderIdAsync(
        int orderId,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, VoucherUsageRecord>> GetActiveUsagesByOrderIdsAsync(
        IEnumerable<int> orderIds,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> CreateAsync(
        VoucherRecord record,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> UpdateAsync(
        string voucherId,
        VoucherRecord updated,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> ToggleActiveAsync(
        string voucherId,
        bool isActive,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteAsync(
        string voucherId,
        CancellationToken cancellationToken = default);

    Task<ValidateVoucherResponse> ValidateOnlyAsync(
        string code,
        int courseId,
        decimal coursePrice,
        int userId,
        int? excludeOrderId = null,
        CancellationToken cancellationToken = default);

    Task<VoucherReservationResult> ReserveForOrderAsync(
        string code,
        int orderId,
        string orderCode,
        int userId,
        string studentName,
        string studentEmail,
        int courseId,
        string courseTitle,
        decimal coursePrice,
        bool markRedeemedImmediately = false,
        CancellationToken cancellationToken = default);

    Task MarkRedeemedByOrderIdAsync(
        int orderId,
        DateTime utcNow,
        CancellationToken cancellationToken = default);

    Task ReleaseByOrderIdAsync(
        int orderId,
        DateTime utcNow,
        CancellationToken cancellationToken = default);
}

public interface IVoucherService
{
    Task<List<PublicCourseVoucherItemResponse>> GetPublicVouchersForCourseAsync(
        int courseId,
        int? currentUserId,
        CancellationToken cancellationToken = default);

    Task<ValidateVoucherResponse> ValidateVoucherForCourseAsync(
        int courseId,
        string code,
        int currentUserId,
        CancellationToken cancellationToken = default);

    Task<AdminVoucherListResponse> GetAdminVouchersAsync(
        string? status,
        int? courseId,
        string? search,
        CancellationToken cancellationToken = default);

    Task<AdminVoucherDetailResponse?> GetAdminVoucherDetailAsync(
        string voucherId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> CreateAdminVoucherAsync(
        UpsertVoucherRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> UpdateAdminVoucherAsync(
        string voucherId,
        UpsertVoucherRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> ToggleAdminVoucherStatusAsync(
        string voucherId,
        bool isActive,
        int adminUserId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteAdminVoucherAsync(
        string voucherId,
        int adminUserId,
        CancellationToken cancellationToken = default);
}
