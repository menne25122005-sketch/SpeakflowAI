using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Notifications;

namespace EnglishLabAI.Services.Interfaces;

public interface IAdminNotificationService
{
    Task<AdminNotificationListResponse> GetNotificationsAsync(
        int adminUserId,
        int limit,
        int? courseId,
        string? type,
        CancellationToken cancellationToken = default);

    Task<MarkAdminNotificationsReadResponse> MarkReadAsync(
        int adminUserId,
        DateTime? upToUtc,
        string? notificationId = null,
        CancellationToken cancellationToken = default);
}

public interface IAdminCourseEnrollmentService
{
    Task<QuizServiceResult<AdminCourseEnrollmentListResponse>> GetCourseEnrollmentsAsync(
        int courseId,
        string? status,
        string? progressFilter,
        string? gradeFilter,
        string? search,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminUpdateEnrollmentStatusResponse>> UpdateEnrollmentStatusAsync(
        int enrollmentId,
        AdminUpdateEnrollmentStatusRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminResendEnrollmentEmailResponse>> ResendEnrollmentEmailAsync(
        int enrollmentId,
        int adminUserId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<List<AdminCourseAnnouncementItemResponse>>> GetCourseAnnouncementsAsync(
        int courseId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminSendCourseAnnouncementResponse>> SendCourseAnnouncementAsync(
        int courseId,
        AdminCreateCourseAnnouncementRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default);
}
