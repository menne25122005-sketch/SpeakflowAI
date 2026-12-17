using EnglishLabAI.DTOs.Courses;

namespace EnglishLabAI.Services.Interfaces;

public record CourseMutationResult(bool Succeeded, int? EntityId = null, string? ErrorMessage = null)
{
    public static CourseMutationResult Ok(int? entityId = null) => new(true, entityId);
    public static CourseMutationResult Fail(string message) => new(false, null, message);
}

public interface ICourseService
{
    // Admin - Courses
    Task<List<AdminCourseListItemResponse>> GetCoursesForAdminAsync(
        string? search,
        string? statusFilter,
        string? levelFilter,
        int? programDetailId = null,
        CancellationToken cancellationToken = default);

    Task<AdminCourseDetailResponse?> GetCourseDetailForAdminAsync(int courseId, CancellationToken cancellationToken = default);
    Task<CourseMutationResult> CreateCourseAsync(AdminUpsertCourseRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<CourseMutationResult> UpdateCourseAsync(int courseId, AdminUpsertCourseRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> ChangeCourseStatusAsync(int courseId, string newStatus, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> DeleteCourseAsync(int courseId, int adminId, CancellationToken cancellationToken = default);
    Task<QuizServiceResult<AdminCloneCourseResponse>> CloneCourseAsync(int courseId, int adminId, CancellationToken cancellationToken = default);

    // Admin - Course Certificate Settings
    Task<AdminCourseCertificateConfigResponse?> GetCourseCertificateConfigAsync(int courseId, CancellationToken cancellationToken = default);
    Task<QuizServiceResult<AdminCourseCertificateConfigResponse>> UpdateCourseCertificateConfigAsync(
        int courseId,
        AdminUpdateCourseCertificateConfigRequest request,
        int adminId,
        CancellationToken cancellationToken = default);
    Task<QuizServiceResult<AdminUploadCertificateTemplateResponse>> UploadCourseCertificateTemplateAsync(
        int courseId,
        IFormFile file,
        int adminId,
        CancellationToken cancellationToken = default);
    Task<QuizServiceResult<AdminCourseCertificateConfigResponse>> ResetCourseCertificateTemplateTextAsync(
        int courseId,
        int adminId,
        CancellationToken cancellationToken = default);

    // Admin - Course Content (Sections, Lessons, Resources)
    Task<AdminCourseContentResponse?> GetCourseContentAsync(int courseId, CancellationToken cancellationToken = default);

    Task<AdminSectionDetailResponse?> GetSectionForAdminAsync(int sectionId, CancellationToken cancellationToken = default);
    Task<CourseMutationResult> CreateSectionAsync(int courseId, AdminUpsertSectionRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> UpdateSectionAsync(int sectionId, AdminUpsertSectionRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> DeleteSectionAsync(int sectionId, int adminId, CancellationToken cancellationToken = default);

    Task<AdminLessonDetailResponse?> GetLessonForAdminAsync(int lessonId, CancellationToken cancellationToken = default);
    Task<CourseMutationResult> CreateLessonAsync(AdminUpsertLessonRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> UpdateLessonAsync(int lessonId, AdminUpsertLessonRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> DeleteLessonAsync(int lessonId, int adminId, CancellationToken cancellationToken = default);

    Task<CourseMutationResult> AddLessonResourceAsync(int lessonId, AdminCreateResourceRequest request, int adminId, CancellationToken cancellationToken = default);
    Task<ServiceResult> DeleteLessonResourceAsync(int resourceId, int adminId, CancellationToken cancellationToken = default);
}
