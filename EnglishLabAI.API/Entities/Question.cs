using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Question
{
    public int QuestionId { get; set; }

    [MaxLength(30)]
    public string Topic { get; set; } = string.Empty;

    public string Content { get; set; } = string.Empty;

    public string OptionsJson { get; set; } = string.Empty;

    [MaxLength(10)]
    public string CorrectAnswer { get; set; } = string.Empty;

    public string? Explanation { get; set; }

    public int? SourceLessonId { get; set; }

    [MaxLength(20)]
    public string SourceType { get; set; } = "Manual";

    public int? ApprovedFromDraftId { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = "Active";

    public int CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    // Navigation properties
    public Lesson? SourceLesson { get; set; }
    public AIQuestionDraft? ApprovedFromDraft { get; set; }
    public User Creator { get; set; } = null!;
    public ICollection<QuizQuestion> QuizQuestions { get; set; } = new List<QuizQuestion>();
    public ICollection<AttemptAnswer> AttemptAnswers { get; set; } = new List<AttemptAnswer>();
}
