using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Lesson
{
    public int LessonId { get; set; }

    public int SectionId { get; set; }

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public string? Objectives { get; set; }

    public string? TranscriptText { get; set; }

    [MaxLength(20)]
    public string VideoSourceType { get; set; } = "Upload";

    [MaxLength(500)]
    public string? VideoUrl { get; set; }

    public int DurationSeconds { get; set; } = 0;

    public int SortOrder { get; set; } = 1;

    public bool IsPreview { get; set; } = false;

    public bool IsCountedForProgress { get; set; } = true;

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    // Navigation properties
    public CourseSection Section { get; set; } = null!;
    public ICollection<LessonResource> Resources { get; set; } = new List<LessonResource>();
    public ICollection<LearningProgress> LearningProgresses { get; set; } = new List<LearningProgress>();
    public ICollection<Question> SourceQuestions { get; set; } = new List<Question>();
    public ICollection<AIQuestionDraft> SourceAIQuestionDrafts { get; set; } = new List<AIQuestionDraft>();
    public ICollection<Quiz> Quizzes { get; set; } = new List<Quiz>();
}
