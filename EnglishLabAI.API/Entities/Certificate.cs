using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Certificate
{
    public int CertificateId { get; set; }

    public int UserId { get; set; }

    public int CourseId { get; set; }

    [MaxLength(50)]
    public string CertificateCode { get; set; } = string.Empty;

    public DateTime IssuedAt { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = "Valid";

    [MaxLength(500)]
    public string? RevokeReason { get; set; }

    // Navigation properties
    public User User { get; set; } = null!;
    public Course Course { get; set; } = null!;
}
