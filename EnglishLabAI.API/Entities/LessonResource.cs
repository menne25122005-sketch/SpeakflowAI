using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class LessonResource
{
    public int ResourceId { get; set; }

    public int LessonId { get; set; }

    [MaxLength(255)]
    public string FileName { get; set; } = string.Empty;

    [MaxLength(500)]
    public string FileUrl { get; set; } = string.Empty;

    [MaxLength(30)]
    public string ResourceType { get; set; } = string.Empty;

    public long? FileSizeBytes { get; set; }

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public Lesson Lesson { get; set; } = null!;
}
