using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class User
{
    public int UserId { get; set; }

    [MaxLength(150)]
    public string FullName { get; set; } = string.Empty;

    [MaxLength(255)]
    public string Email { get; set; } = string.Empty;

    [MaxLength(500)]
    public string PasswordHash { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Role { get; set; } = "Student";

    [MaxLength(20)]
    public string Status { get; set; } = "Active";

    [MaxLength(20)]
    public string? PhoneNumber { get; set; }

    [MaxLength(500)]
    public string? AvatarUrl { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    // Navigation properties
    public ICollection<Order> Orders { get; set; } = new List<Order>();
    public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    public ICollection<LearningProgress> LearningProgresses { get; set; } = new List<LearningProgress>();
    public ICollection<QuizAttempt> QuizAttempts { get; set; } = new List<QuizAttempt>();
    public ICollection<Certificate> Certificates { get; set; } = new List<Certificate>();
    public ICollection<Question> CreatedQuestions { get; set; } = new List<Question>();
    public ICollection<AIQuestionDraft> CreatedAIQuestionDrafts { get; set; } = new List<AIQuestionDraft>();
    public ICollection<AIQuestionDraft> ReviewedAIQuestionDrafts { get; set; } = new List<AIQuestionDraft>();
    public ICollection<AIRequestLog> AIRequestLogs { get; set; } = new List<AIRequestLog>();
    public ICollection<AuditLog> AuditLogs { get; set; } = new List<AuditLog>();
}
