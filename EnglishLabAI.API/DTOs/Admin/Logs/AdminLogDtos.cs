namespace EnglishLabAI.DTOs.Admin.Logs;

public class AdminAuditLogItemResponse
{
    public long LogId { get; set; }
    public int AdminId { get; set; }
    public string AdminName { get; set; } = string.Empty;
    public string AdminEmail { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string ObjectType { get; set; } = string.Empty;
    public int? ObjectId { get; set; }
    public string? DetailJson { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class AdminAuditLogListResponse
{
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
    public List<string> AvailableActions { get; set; } = [];
    public List<string> AvailableObjectTypes { get; set; } = [];
    public List<AdminAuditLogItemResponse> Items { get; set; } = [];
}

public class AdminAIRequestLogItemResponse
{
    public long RequestId { get; set; }
    public string RequestType { get; set; } = string.Empty;
    public int? RelatedId { get; set; }
    public int? RequestedByUserId { get; set; }
    public string? RequestedByName { get; set; }
    public string? RequestedByEmail { get; set; }
    public string? ModelName { get; set; }
    public string Status { get; set; } = string.Empty;
    public int? HttpStatusCode { get; set; }
    public int? LatencyMs { get; set; }
    public string? ErrorMessage { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class AdminAIRequestLogListResponse
{
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
    public int SuccessCount { get; set; }
    public int FailedCount { get; set; }
    public List<AdminAIRequestLogItemResponse> Items { get; set; } = [];
}
