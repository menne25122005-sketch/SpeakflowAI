using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Support;

public static class SupportTicketCategories
{
    public const string Payment = "Payment";
    public const string CourseVideo = "CourseVideo";
    public const string ExamCertificate = "ExamCertificate";
    public const string Account = "Account";
    public const string Other = "Other";

    public static readonly string[] All =
    [
        Payment,
        CourseVideo,
        ExamCertificate,
        Account,
        Other
    ];

    public static string Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return Other;
        var trimmed = raw.Trim();
        return All.FirstOrDefault(c => string.Equals(c, trimmed, StringComparison.OrdinalIgnoreCase)) ?? Other;
    }

    public static string GetLabel(string category) => Normalize(category) switch
    {
        Payment => "Thanh toán & Đơn hàng",
        CourseVideo => "Video & Bài học",
        ExamCertificate => "Bài thi & Chứng chỉ",
        Account => "Tài khoản & Đăng nhập",
        _ => "Hỗ trợ khác"
    };
}

public static class SupportTicketStatuses
{
    public const string Open = "Open";
    public const string InProgress = "InProgress";
    public const string Resolved = "Resolved";
    public const string Closed = "Closed";

    public static readonly string[] All =
    [
        Open,
        InProgress,
        Resolved,
        Closed
    ];

    public static bool IsValid(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        return All.Any(s => string.Equals(s, raw.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    public static string Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return Open;
        var trimmed = raw.Trim();
        return All.FirstOrDefault(s => string.Equals(s, trimmed, StringComparison.OrdinalIgnoreCase)) ?? Open;
    }

    public static string GetLabel(string status) => Normalize(status) switch
    {
        Open => "Chờ tiếp nhận",
        InProgress => "Đang xử lý",
        Resolved => "Đã giải quyết",
        Closed => "Đã đóng",
        _ => "Chờ tiếp nhận"
    };
}

public class SupportChatHistoryItem
{
    [MaxLength(20)]
    public string Role { get; set; } = "user";

    [MaxLength(1000)]
    public string Content { get; set; } = string.Empty;
}

public class SupportAiChatRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung câu hỏi.")]
    [MaxLength(500, ErrorMessage = "Câu hỏi tối đa 500 ký tự.")]
    public string Message { get; set; } = string.Empty;

    public List<SupportChatHistoryItem>? History { get; set; }
}

public class SuggestedCourseDto
{
    public int Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Level { get; set; } = string.Empty;
    public decimal Price { get; set; }
}

public class SupportAiChatResponse
{
    public string Reply { get; set; } = string.Empty;
    public List<SuggestedCourseDto> SuggestedCourses { get; set; } = [];
    public bool ShouldEscalateToTicket { get; set; }
    public bool IsFallback { get; set; }
}

public class SupportFaqItemDto
{
    public string Id { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string CategoryLabel { get; set; } = string.Empty;
    public string Question { get; set; } = string.Empty;
    public string Answer { get; set; } = string.Empty;
}

public class SupportFaqGroupDto
{
    public string Category { get; set; } = string.Empty;
    public string CategoryLabel { get; set; } = string.Empty;
    public List<SupportFaqItemDto> Items { get; set; } = [];
}

public class SupportFaqResponse
{
    public List<SupportFaqGroupDto> Groups { get; set; } = [];
}

public class SupportTicketMessageDto
{
    public string Id { get; set; } = string.Empty;
    /// <summary>
    /// Student | Admin
    /// </summary>
    public string SenderRole { get; set; } = "Student";
    public string SenderName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class SupportTicketDto
{
    public string Id { get; set; } = string.Empty;
    public string TicketCode { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public string Category { get; set; } = SupportTicketCategories.Other;
    public string Subject { get; set; } = string.Empty;
    public int? CourseId { get; set; }
    public string? CourseTitle { get; set; }
    public string? OrderCode { get; set; }
    public string Status { get; set; } = SupportTicketStatuses.Open;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public List<SupportTicketMessageDto> Messages { get; set; } = [];
}

public class CreateSupportTicketRequest
{
    [Required(ErrorMessage = "Vui lòng chọn chủ đề hỗ trợ.")]
    [MaxLength(40)]
    public string Category { get; set; } = SupportTicketCategories.Other;

    [Required(ErrorMessage = "Vui lòng nhập tiêu đề yêu cầu.")]
    [MaxLength(200, ErrorMessage = "Tiêu đề tối đa 200 ký tự.")]
    public string Subject { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập nội dung chi tiết.")]
    [MaxLength(3000, ErrorMessage = "Nội dung chi tiết tối đa 3000 ký tự.")]
    public string Content { get; set; } = string.Empty;

    public int? CourseId { get; set; }

    [MaxLength(60)]
    public string? OrderCode { get; set; }
}

public class ReplySupportTicketRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung phản hồi.")]
    [MaxLength(3000, ErrorMessage = "Nội dung phản hồi tối đa 3000 ký tự.")]
    public string Content { get; set; } = string.Empty;
}

public class AdminReplySupportTicketRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung trả lời.")]
    [MaxLength(3000, ErrorMessage = "Nội dung trả lời tối đa 3000 ký tự.")]
    public string Content { get; set; } = string.Empty;

    [MaxLength(20)]
    public string? Status { get; set; }
}

public class UpdateSupportTicketStatusRequest
{
    [Required(ErrorMessage = "Vui lòng chọn trạng thái phiếu.")]
    [MaxLength(20)]
    public string Status { get; set; } = SupportTicketStatuses.InProgress;
}

public class AdminSupportTicketKpiDto
{
    public int TotalCount { get; set; }
    public int OpenCount { get; set; }
    public int InProgressCount { get; set; }
    public int ResolvedCount { get; set; }
}

public class AdminSupportTicketListResponse
{
    public AdminSupportTicketKpiDto Kpi { get; set; } = new();
    public List<SupportTicketDto> Items { get; set; } = [];
}

public class StudentSupportTicketListResponse
{
    public int TotalCount { get; set; }
    public int OpenCount { get; set; }
    public List<SupportTicketDto> Items { get; set; } = [];
}
