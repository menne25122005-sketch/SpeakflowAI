namespace EnglishLabAI.DTOs.Notifications;

public static class AdminNotificationTypes
{
    public const string EnrollmentActivated = "ENROLLMENT_ACTIVATED";
    public const string OrderCreated = "ORDER_CREATED";
    public const string OrderPaid = "ORDER_PAID";
    public const string CertificateIssued = "CERTIFICATE_ISSUED";
    public const string CourseAnnouncement = "COURSE_ANNOUNCEMENT";
    public const string ExamReminder = "EXAM_REMINDER";
    public const string SupportTicketCreated = "SUPPORT_TICKET_CREATED";
    public const string SupportTicketReplied = "SUPPORT_TICKET_REPLIED";
    public const string SupportTicketStatusUpdated = "SUPPORT_TICKET_STATUS_UPDATED";
    public const string CourseReviewCreated = "COURSE_REVIEW_CREATED";
    public const string CourseReviewReplied = "COURSE_REVIEW_REPLIED";
    public const string DiscussionPosted = "DISCUSSION_POSTED";
    public const string DiscussionReplied = "DISCUSSION_REPLIED";
    public const string RefundRequested = "REFUND_REQUESTED";
    public const string RefundApproved = "REFUND_APPROVED";
    public const string RefundRejected = "REFUND_REJECTED";
}

public class RealtimeNotificationDto
{
    public string Id { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public string? OrderCode { get; set; }
    public decimal? Amount { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string TargetUrl { get; set; } = string.Empty;
}

public class AdminNotificationItemResponse
{
    public string Id { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string StudentName { get; set; } = string.Empty;
    public string StudentEmail { get; set; } = string.Empty;
    public string? OrderCode { get; set; }
    public decimal? Amount { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool IsRead { get; set; }
    public string TargetUrl { get; set; } = string.Empty;
}

public class AdminNotificationListResponse
{
    public int UnreadCount { get; set; }
    public int TotalCount { get; set; }
    public DateTime? LastReadAtUtc { get; set; }
    public List<AdminNotificationItemResponse> Items { get; set; } = [];
}

public class MarkAdminNotificationsReadRequest
{
    public DateTime? UpToUtc { get; set; }
    public string? NotificationId { get; set; }
}

public class MarkAdminNotificationsReadResponse
{
    public DateTime LastReadAtUtc { get; set; }
    public string Message { get; set; } = string.Empty;
}
