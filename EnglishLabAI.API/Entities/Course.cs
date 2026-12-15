using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Course
{
    public int CourseId { get; set; }

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(220)]
    public string Slug { get; set; } = string.Empty;

    public string? Description { get; set; }

    public string? Objectives { get; set; }

    [MaxLength(50)]
    public string Level { get; set; } = string.Empty;

    public int? ProgramDetailId { get; set; }

    public decimal Price { get; set; } = 0m;

    [MaxLength(500)]
    public string? ThumbnailUrl { get; set; }

    [MaxLength(500)]
    public string? PreviewVideoUrl { get; set; }

    [MaxLength(20)]
    public string? PreviewVideoType { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = "Draft";

    // Cấu hình chứng chỉ hoàn thành theo từng khóa học (Mức 2)
    public bool CertificateEnabled { get; set; } = true;

    public int MinCompletionPercent { get; set; } = 100;

    public bool RequireFinalQuizPass { get; set; } = true;

    [MaxLength(200)]
    public string? CertificateTitle { get; set; }

    [MaxLength(500)]
    public string? CertificateTemplateUrl { get; set; }

    [MaxLength(120)]
    public string? CertificateSignerName { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    // Navigation properties
    public CategoryDetail? ProgramDetail { get; set; }
    public ICollection<CourseSection> Sections { get; set; } = new List<CourseSection>();
    public ICollection<Order> Orders { get; set; } = new List<Order>();
    public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    public ICollection<Quiz> Quizzes { get; set; } = new List<Quiz>();
    public ICollection<Certificate> Certificates { get; set; } = new List<Certificate>();
}
