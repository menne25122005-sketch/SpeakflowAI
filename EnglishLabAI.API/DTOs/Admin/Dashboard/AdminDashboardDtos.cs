namespace EnglishLabAI.DTOs.Admin.Dashboard;

public class AdminDashboardResponse
{
    public int TotalStudents { get; set; }
    public int ActiveStudents { get; set; }
    public int LockedStudents { get; set; }
    public int TotalCourses { get; set; }
    public int PublishedCourses { get; set; }
    public int TotalOrders { get; set; }
    public int PaidOrders { get; set; }
    public decimal TotalRevenue { get; set; }
    public int EnrolledCount { get; set; }
    public int InProgressCount { get; set; }
    public int CompletedCount { get; set; }
    public int PendingAiDrafts { get; set; }
    public int TotalCertificates { get; set; }
    public List<RecentAuditLogItemDto> RecentAuditLogs { get; set; } = new();
}

public class RecentAuditLogItemDto
{
    public int LogId { get; set; }
    public string AdminName { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string ObjectType { get; set; } = string.Empty;
    public int? ObjectId { get; set; }
    public DateTime CreatedAt { get; set; }
}
