using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Orders;

public class CreateOrderRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn khóa học hợp lệ.")]
    public int CourseId { get; set; }

    [MaxLength(30)]
    public string? PaymentMethod { get; set; }

    [MaxLength(500)]
    public string? Note { get; set; }

    [MaxLength(40)]
    public string? VoucherCode { get; set; }
}

public class SimulatePaymentRequest
{
    /// <summary>
    /// "Success" | "Failed" (mặc định "Success")
    /// </summary>
    [MaxLength(20)]
    public string Outcome { get; set; } = "Success";
}

public class CancelOrderRequest
{
    [MaxLength(500)]
    public string? Reason { get; set; }
}

public class AdminConfirmOrderRequest
{
    [MaxLength(500)]
    public string? Note { get; set; }

    [MaxLength(40)]
    public string? VoucherCode { get; set; }
}

public class PaymentTransactionItemResponse
{
    public int TransactionId { get; set; }
    public string Provider { get; set; } = string.Empty;
    public string ProviderReference { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? PaidAt { get; set; }
}

public class SandboxPaymentInstructionResponse
{
    public string BankName { get; set; } = "MB Bank — Ngân hàng Quân Đội (VietQR Sandbox)";
    public string BankCode { get; set; } = "MB";
    public string AccountNumber { get; set; } = "0988886666";
    public string AccountName { get; set; } = "ENGLISH LAB AI EDUCATION";
    public string TransferContent { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string QrPayload { get; set; } = string.Empty;
}

public class OrderListItemResponse
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string? CourseThumbnailUrl { get; set; }
    public string CourseLevel { get; set; } = string.Empty;
    public decimal TotalAmount { get; set; }
    public decimal OriginalAmount { get; set; }
    public string? VoucherCode { get; set; }
    public decimal DiscountAmount { get; set; }
    public string Status { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = string.Empty;
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? PaidAt { get; set; }
    public bool IsEnrolled { get; set; }
    public string? RefundStatus { get; set; }
    public string? RefundId { get; set; }
}

public class MyOrderListResponse
{
    public int TotalOrders { get; set; }
    public int PaidCount { get; set; }
    public int PendingCount { get; set; }
    public int FailedCount { get; set; }
    public int CancelledCount { get; set; }
    public int RefundedCount { get; set; }
    public decimal TotalSpent { get; set; }
    public List<OrderListItemResponse> Orders { get; set; } = new();
}

public class OrderDetailResponse : OrderListItemResponse
{
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public bool AlreadyActivated { get; set; }
    public SandboxPaymentInstructionResponse? PaymentInstruction { get; set; }
    public List<PaymentTransactionItemResponse> Transactions { get; set; } = new();
}

public class AdminOrderListItemResponse
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public decimal TotalAmount { get; set; }
    public decimal OriginalAmount { get; set; }
    public string? VoucherCode { get; set; }
    public decimal DiscountAmount { get; set; }
    public string Status { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = string.Empty;
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? PaidAt { get; set; }
    public bool HasActiveEnrollment { get; set; }
}

public class AdminOrderListResponse
{
    public int TotalOrders { get; set; }
    public int PendingOrders { get; set; }
    public int PaidOrders { get; set; }
    public int FailedOrders { get; set; }
    public int RefundedOrders { get; set; }
    public decimal TotalPaidRevenue { get; set; }
    public List<AdminOrderListItemResponse> Orders { get; set; } = new();
}
