using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Quiz
{
    public int QuizId { get; set; }

    public int CourseId { get; set; }

    public int? LessonId { get; set; }

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public int? DurationMinutes { get; set; }

    public decimal PassScore { get; set; } = 70.00m;

    public bool IsRequiredForCertificate { get; set; } = true;

    public bool ShowAnswersAfterSubmit { get; set; } = true;

    [MaxLength(20)]
    public string Status { get; set; } = "Published";

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    // Navigation properties
    public Course Course { get; set; } = null!;
    public Lesson? Lesson { get; set; }
    public ICollection<QuizQuestion> QuizQuestions { get; set; } = new List<QuizQuestion>();
    public ICollection<QuizAttempt> QuizAttempts { get; set; } = new List<QuizAttempt>();
}
