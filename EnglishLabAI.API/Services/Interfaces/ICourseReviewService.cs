using EnglishLabAI.DTOs.Reviews;

namespace EnglishLabAI.Services.Interfaces;

public sealed class CourseReviewRecord
{
    public string ReviewId { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string? StudentEmail { get; set; }
    public int Rating { get; set; }
    public string Comment { get; set; } = string.Empty;
    public int ProgressPercentAtReview { get; set; }
    public int EditCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public string? AdminReply { get; set; }
    public int? AdminRepliedByUserId { get; set; }
    public string? AdminRepliedByName { get; set; }
    public DateTime? AdminRepliedAt { get; set; }
}

public interface ICourseReviewStore
{
    Task<List<CourseReviewRecord>> GetAllAsync(CancellationToken cancellationToken = default);

    Task<bool> SeedIfEmptyAsync(
        IReadOnlyList<CourseReviewRecord> seedRecords,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, CourseReviewRecord? Record)> CreateAsync(
        CourseReviewRecord newRecord,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, CourseReviewRecord? Record)> UpdateByStudentOnceAsync(
        string reviewId,
        int studentUserId,
        int rating,
        string comment,
        int progressPercent,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, CourseReviewRecord? Record)> ReplyByAdminOnceAsync(
        string reviewId,
        int adminUserId,
        string adminName,
        string replyContent,
        CancellationToken cancellationToken = default);
}

public interface ICourseReviewService
{
    Task<PublicCourseReviewListResponse> GetPublicReviewsAsync(
        int? courseId,
        int? rating,
        string? search,
        int? currentUserId,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CourseReviewItemResponse>> CreateReviewAsync(
        int userId,
        CreateCourseReviewRequest request,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CourseReviewItemResponse>> UpdateReviewOnceAsync(
        string reviewId,
        int userId,
        UpdateCourseReviewRequest request,
        CancellationToken cancellationToken = default);

    Task<AdminCourseReviewListResponse> GetAdminReviewsAsync(
        int? courseId,
        int? rating,
        string? replyStatus,
        string? search,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CourseReviewItemResponse>> ReplyReviewOnceAsync(
        string reviewId,
        int adminUserId,
        AdminReplyCourseReviewRequest request,
        CancellationToken cancellationToken = default);
}
