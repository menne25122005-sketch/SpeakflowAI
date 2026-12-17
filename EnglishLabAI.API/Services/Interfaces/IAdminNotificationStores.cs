using EnglishLabAI.DTOs.Courses;

namespace EnglishLabAI.Services.Interfaces;

public interface IAdminNotificationReadStore
{
    Task<DateTime?> GetLastReadAtUtcAsync(int adminUserId, CancellationToken cancellationToken = default);
    Task<DateTime> MarkReadAsync(int adminUserId, DateTime? upToUtc = null, CancellationToken cancellationToken = default);
}

public interface ICourseAnnouncementStore
{
    Task<List<AdminCourseAnnouncementItemResponse>> GetByCourseIdAsync(int courseId, CancellationToken cancellationToken = default);
    Task<AdminCourseAnnouncementItemResponse> AddAsync(AdminCourseAnnouncementItemResponse record, CancellationToken cancellationToken = default);
}
