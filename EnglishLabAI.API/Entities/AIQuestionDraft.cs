using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class AIQuestionDraft
{
    public int DraftId { get; set; }

    public Guid BatchId { get; set; }

    public int? SourceLessonId { get; set; }

    [MaxLength(30)]
    public string Topic { get; set; } = string.Empty;

    public string? SourceText { get; set; }

    public string? PromptConfigJson { get; set; }

    public string GeneratedContent { get; set; } = string.Empty;

    public string OptionsJson { get; set; } = string.Empty;

    [MaxLength(10)]
    public string SuggestedAnswer { get; set; } = string.Empty;

    public string? SuggestedExplanation { get; set; }

    [MaxLength(20)]
    public string ReviewStatus { get; set; } = "Pending";

    [MaxLength(500)]
    public string? ValidationWarning { get; set; }

    public int? ReviewerId { get; set; }

    public DateTime? ReviewedAt { get; set; }

    public int CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    // Navigation properties
    public Lesson? SourceLesson { get; set; }
    public User? Reviewer { get; set; }
    public User Creator { get; set; } = null!;
    public Question? ApprovedQuestion { get; set; }
}
