using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class CourseSection
{
    public int SectionId { get; set; }

    public int CourseId { get; set; }

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    public int SortOrder { get; set; } = 1;

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public Course Course { get; set; } = null!;
    public ICollection<Lesson> Lessons { get; set; } = new List<Lesson>();
}
