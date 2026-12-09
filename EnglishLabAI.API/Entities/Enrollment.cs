using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Enrollment
{
    public int EnrollmentId { get; set; }

    public int UserId { get; set; }

    public int CourseId { get; set; }

    public int? OrderId { get; set; }

    public string RequiredQuizIdsSnapshot { get; set; } = "[]";

    [MaxLength(20)]
    public string Status { get; set; } = "Active";

    public DateTime? ActivatedAt { get; set; }

    public DateTime? ExpiresAt { get; set; }

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public User User { get; set; } = null!;
    public Course Course { get; set; } = null!;
    public Order? Order { get; set; }
}
