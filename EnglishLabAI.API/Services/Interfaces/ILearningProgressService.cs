using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Learning;

namespace EnglishLabAI.Services.Interfaces;

public enum LessonAccessStatus
{
    Allowed,
    NotFound,
    Forbidden
}

public record LessonAccessResult(
    LessonAccessStatus Status,
    LearnLessonResponse? Lesson = null,
    string? ErrorMessage = null);

public interface ILearningProgressService
{
    Task<CourseCatalogResponse> GetPublishedCatalogAsync(
        string? search,
        string? levelFilter,
        int? programDetailId,
        int? currentUserId,
        CancellationToken cancellationToken = default);

    Task<PublicCourseDetailResponse?> GetPublicCourseDetailAsync(
        string slugOrId,
        int? currentUserId,
        CancellationToken cancellationToken = default);

    Task<List<MyCourseItemResponse>> GetMyCoursesAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<LessonAccessResult> GetLessonForLearningAsync(
        int lessonId,
        int? currentUserId,
        bool isAdmin,
        int? expectedCourseId = null,
        CancellationToken cancellationToken = default);

    Task<UpdateProgressResponse> UpdateVideoProgressAsync(
        int userId,
        UpdateProgressRequest request,
        CancellationToken cancellationToken = default);

    Task<LearningHistoryPageResponse> GetLearningHistoryAsync(
        int userId,
        int? courseId = null,
        string? status = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default);
}
