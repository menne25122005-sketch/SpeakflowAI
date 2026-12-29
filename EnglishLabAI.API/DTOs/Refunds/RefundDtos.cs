using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Refunds;

public static class RefundRequestStatuses
{
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Withdrawn = "Withdrawn";
}

public static class RefundReasonCodes
{
    public const string WrongCourse = "WRONG_COURSE";
    public const string ContentMismatch = "CONTENT_MISMATCH";
    public const string DuplicateOrder = "DUPLICATE_ORDER";
    public const string Other = "OTHER";

    public static string Normalize(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return Other;
        var upper = code.Trim().ToUpperInvariant();
        return upper switch
        {
            WrongCourse => WrongCourse,
            ContentMismatch => ContentMismatch,
            DuplicateOrder => DuplicateOrder,
            _ => Other
        };
    }

    public static string GetLabel(string? code) => Normalize(code) switch
    {
        WrongCourse => "Chọn nhầm khóa học / sai trình độ",
        ContentMismatch => "Nội dung chưa phù hợp với nhu cầu học",
        DuplicateOrder => "Thanh toán nhầm hoặc trùng đơn hàng",
        _ => "Lý do khác"
    };
}

public class RefundRequestItemResponse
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
    public string ReasonLabel { get; set; } = string.Empty;
    public string ReasonDetail { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string BankAccountNumber { get; set; } = string.Empty;
    public string BankAccountHolder { get; set; } = string.Empty;
    public string Status { get; set; } = RefundRequestStatuses.Pending;
    public string? AdminNote { get; set; }
    public string? TransferReference { get; set; }
    public string? ReviewedByName { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ReviewedAt { get; set; }
}

public class RefundEligibilityResponse
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public bool IsEligible { get; set; }
    public string? IneligibleReason { get; set; }
    public decimal RefundAmount { get; set; }
    public DateTime? PaidAt { get; set; }
    public int DaysSincePaid { get; set; }
    public int MaxRefundDays { get; set; } = 7;
    public decimal CourseProgressPercent { get; set; }
    public decimal MaxProgressPercent { get; set; } = 20m;
    public bool HasValidCertificate { get; set; }
    public RefundRequestItemResponse? ExistingRefund { get; set; }
}

public class AdminRefundListResponse
{
    public int TotalCount { get; set; }
    public int PendingCount { get; set; }
    public int ApprovedCount { get; set; }
    public int RejectedCount { get; set; }
    public decimal TotalRefundedAmount { get; set; }
    public List<RefundRequestItemResponse> Items { get; set; } = [];
}

public class CreateRefundRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Mã đơn hàng không hợp lệ.")]
    public int OrderId { get; set; }

    [Required]
    [MaxLength(40)]
    public string ReasonCode { get; set; } = RefundReasonCodes.WrongCourse;

    [Required(ErrorMessage = "Vui lòng mô tả rõ lý do yêu cầu hoàn tiền.")]
    [MinLength(10, ErrorMessage = "Lý do chi tiết cần tối thiểu 10 ký tự.")]
    [MaxLength(1000, ErrorMessage = "Lý do chi tiết tối đa 1000 ký tự.")]
    public string ReasonDetail { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập tên ngân hàng nhận tiền hoàn.")]
    [MinLength(2, ErrorMessage = "Tên ngân hàng không hợp lệ.")]
    [MaxLength(100, ErrorMessage = "Tên ngân hàng tối đa 100 ký tự.")]
    public string BankName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập số tài khoản nhận tiền hoàn.")]
    [MinLength(5, ErrorMessage = "Số tài khoản tối thiểu 5 ký tự.")]
    [MaxLength(40, ErrorMessage = "Số tài khoản tối đa 40 ký tự.")]
    public string BankAccountNumber { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập tên chủ tài khoản nhận tiền hoàn.")]
    [MinLength(2, ErrorMessage = "Tên chủ tài khoản không hợp lệ.")]
    [MaxLength(120, ErrorMessage = "Tên chủ tài khoản tối đa 120 ký tự.")]
    public string BankAccountHolder { get; set; } = string.Empty;
}

public class ApproveRefundRequest
{
    [MaxLength(100, ErrorMessage = "Mã giao dịch hoàn tiền tối đa 100 ký tự.")]
    public string? TransferReference { get; set; }

    [MaxLength(500, ErrorMessage = "Ghi chú tối đa 500 ký tự.")]
    public string? AdminNote { get; set; }
}

public class RejectRefundRequest
{
    [Required(ErrorMessage = "Vui lòng nhập lý do từ chối yêu cầu hoàn tiền.")]
    [MinLength(5, ErrorMessage = "Lý do từ chối cần tối thiểu 5 ký tự.")]
    [MaxLength(500, ErrorMessage = "Lý do từ chối tối đa 500 ký tự.")]
    public string AdminNote { get; set; } = string.Empty;
}
