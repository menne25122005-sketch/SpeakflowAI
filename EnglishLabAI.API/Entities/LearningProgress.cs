using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class LearningProgress
{
    public int ProgressId { get; set; }

    public int UserId { get; set; }

    public int LessonId { get; set; }

    public decimal ProgressPercent { get; set; } = 0m;

    [MaxLength(20)]
    public string Status { get; set; } = "NotStarted";

    public int LastPositionSeconds { get; set; } = 0;

    public DateTime? FirstAccessedAt { get; set; }

    public DateTime? CompletedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    // Navigation properties
    public User User { get; set; } = null!;
    public Lesson Lesson { get; set; } = null!;
}
