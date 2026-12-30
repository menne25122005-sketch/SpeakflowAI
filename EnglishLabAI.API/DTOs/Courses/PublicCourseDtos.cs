namespace EnglishLabAI.DTOs.Courses;

public class PublicCourseCardResponse
{
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Level { get; set; } = string.Empty;
    public int? ProgramDetailId { get; set; }
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public decimal Price { get; set; }
    public string? ThumbnailUrl { get; set; }
    public int LessonCount { get; set; }
    public int TotalDurationSeconds { get; set; }
    public bool IsEnrolled { get; set; }
    public bool IsFeatured { get; set; }
    public double AverageRating { get; set; }
    public int ReviewCount { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CourseCatalogResponse
{
    public string? Search { get; set; }
    public string? LevelFilter { get; set; }
    public int? ProgramDetailId { get; set; }
    public List<PublicCourseCardResponse> Courses { get; set; } = new();
}

public class PublicCourseDetailResponse
{
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Objectives { get; set; }
    public string Level { get; set; } = string.Empty;
    public int? ProgramDetailId { get; set; }
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public decimal Price { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string? PreviewVideoUrl { get; set; }
    public string? PreviewVideoType { get; set; }
    public string? PreviewYouTubeVideoId { get; set; }
    public bool IsEnrolled { get; set; }
    public int? ContinueLessonId { get; set; }
    public decimal CourseProgressPercent { get; set; }
    public List<PublicSectionResponse> Sections { get; set; } = new();
}

public class PublicSectionResponse
{
    public int SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public List<PublicLessonSummaryResponse> Lessons { get; set; } = new();
}

public class PublicLessonSummaryResponse
{
    public int LessonId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Objectives { get; set; }
    public int QuestionCount { get; set; }
    public int DurationSeconds { get; set; }
    public bool IsPreview { get; set; }
    public bool CanAccess { get; set; }
    public string? ProgressStatus { get; set; }
}
