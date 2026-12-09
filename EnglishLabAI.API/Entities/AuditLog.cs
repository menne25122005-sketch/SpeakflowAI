using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class AuditLog
{
    public int LogId { get; set; }

    public int AdminId { get; set; }

    [MaxLength(100)]
    public string Action { get; set; } = string.Empty;

    [MaxLength(50)]
    public string ObjectType { get; set; } = string.Empty;

    public int? ObjectId { get; set; }

    public string? DetailJson { get; set; }

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public User Admin { get; set; } = null!;
}
