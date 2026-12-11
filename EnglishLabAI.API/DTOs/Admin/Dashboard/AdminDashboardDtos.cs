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

public class RevenueByPeriodDto
{
    public string PeriodKey { get; set; } = string.Empty;
    public string PeriodLabel { get; set; } = string.Empty;
    public int PaidOrderCount { get; set; }
    public decimal Revenue { get; set; }
}

public class OrderStatusBreakdownDto
{
    public string Status { get; set; } = string.Empty;
    public int Count { get; set; }
    public decimal TotalAmount { get; set; }
    public decimal Percentage { get; set; }
}

public class CourseReportItemDto
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string Level { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public int PaidOrders { get; set; }
    public decimal Revenue { get; set; }
    public int EnrolledCount { get; set; }
    public int InProgressCount { get; set; }
    public int CompletedCount { get; set; }
    public decimal CompletionRatePercent { get; set; }
    public int QuizAttemptCount { get; set; }
    public decimal AverageQuizScorePercent { get; set; }
    public decimal QuizPassRatePercent { get; set; }
}

public class AdminReportsResponse
{
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public int? CourseId { get; set; }
    public string GroupBy { get; set; } = "day";
    public decimal TotalPaidRevenue { get; set; }
    public int TotalOrders { get; set; }
    public int PaidOrders { get; set; }
    public int PendingOrders { get; set; }
    public int FailedOrders { get; set; }
    public int CancelledOrders { get; set; }
    public int TotalEnrolled { get; set; }
    public int TotalInProgress { get; set; }
    public int TotalCompleted { get; set; }
    public decimal OverallCompletionRatePercent { get; set; }
    public int TotalQuizAttempts { get; set; }
    public decimal AverageQuizScorePercent { get; set; }
    public decimal QuizPassRatePercent { get; set; }
    public List<RevenueByPeriodDto> RevenueByPeriod { get; set; } = new();
    public List<OrderStatusBreakdownDto> OrderStatusBreakdown { get; set; } = new();
    public List<CourseReportItemDto> CourseReports { get; set; } = new();
}
