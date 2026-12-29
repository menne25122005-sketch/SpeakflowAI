using EnglishLabAI.DTOs.Refunds;

namespace EnglishLabAI.Services.Interfaces;

public sealed class RefundRequestRecord
{
    public string RefundId { get; set; } = string.Empty;
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public decimal RefundAmount { get; set; }
    public decimal OriginalAmount { get; set; }
    public string? VoucherCode { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal CourseProgressAtRequest { get; set; }
    public string ReasonCode { get; set; } = RefundReasonCodes.Other;
    public string ReasonDetail { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string BankAccountNumber { get; set; } = string.Empty;
    public string BankAccountHolder { get; set; } = string.Empty;
    public string Status { get; set; } = RefundRequestStatuses.Pending;
    public string? AdminNote { get; set; }
    public string? TransferReference { get; set; }
    public int? ReviewedByUserId { get; set; }
    public string? ReviewedByName { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ReviewedAt { get; set; }
}

public interface IRefundRequestStore
{
    Task<List<RefundRequestRecord>> GetAllAsync(CancellationToken cancellationToken = default);

    Task<RefundRequestRecord?> GetByIdAsync(string refundId, CancellationToken cancellationToken = default);

    Task<RefundRequestRecord?> GetLatestByOrderIdAsync(int orderId, CancellationToken cancellationToken = default);

    Task<Dictionary<int, RefundRequestRecord>> GetLatestByOrderIdsAsync(
        IEnumerable<int> orderIds,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> CreateAsync(
        RefundRequestRecord record,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> WithdrawByStudentAsync(
        string refundId,
        int studentUserId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> MarkApprovedAsync(
        string refundId,
        int adminUserId,
        string adminName,
        string? transferReference,
        string? adminNote,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> MarkRejectedAsync(
        string refundId,
        int adminUserId,
        string adminName,
        string adminNote,
        CancellationToken cancellationToken = default);
}

public interface IRefundService
{
    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundEligibilityResponse? Data)> GetEligibilityAsync(
        int orderId,
        int userId,
        CancellationToken cancellationToken = default);

    Task<List<RefundRequestItemResponse>> GetMyRefundRequestsAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> CreateRefundRequestAsync(
        int userId,
        CreateRefundRequest request,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> WithdrawRefundRequestAsync(
        string refundId,
        int userId,
        CancellationToken cancellationToken = default);

    Task<AdminRefundListResponse> GetAdminRefundsAsync(
        string? status,
        string? search,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> ApproveRefundAsync(
        string refundId,
        int adminUserId,
        ApproveRefundRequest? request,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> RejectRefundAsync(
        string refundId,
        int adminUserId,
        RejectRefundRequest request,
        CancellationToken cancellationToken = default);
}
