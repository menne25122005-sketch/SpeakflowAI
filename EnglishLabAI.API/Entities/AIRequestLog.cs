using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class AIRequestLog
{
    public int RequestId { get; set; }

    [MaxLength(30)]
    public string RequestType { get; set; } = string.Empty;

    public int? RelatedId { get; set; }

    public int? RequestedByUserId { get; set; }

    [MaxLength(100)]
    public string? ModelName { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = string.Empty;

    public int? HttpStatusCode { get; set; }

    public int? LatencyMs { get; set; }

    [MaxLength(1000)]
    public string? ErrorMessage { get; set; }

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public User? RequestedByUser { get; set; }
}
