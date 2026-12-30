using EnglishLabAI.DTOs.Courses;

namespace EnglishLabAI.Services.Interfaces;

public sealed record AdminNotificationReadState(DateTime? LastReadAtUtc, HashSet<string> ReadIds);

public interface IAdminNotificationReadStore
{
    Task<DateTime?> GetLastReadAtUtcAsync(int adminUserId, CancellationToken cancellationToken = default);
    Task<AdminNotificationReadState> GetReadStateAsync(int adminUserId, CancellationToken cancellationToken = default);
    Task<DateTime> MarkReadAsync(int adminUserId, DateTime? upToUtc = null, CancellationToken cancellationToken = default);
    Task<DateTime> MarkItemReadAsync(int adminUserId, string notificationId, CancellationToken cancellationToken = default);
}

public interface ICourseAnnouncementStore
{
    Task<List<AdminCourseAnnouncementItemResponse>> GetByCourseIdAsync(int courseId, CancellationToken cancellationToken = default);
    Task<AdminCourseAnnouncementItemResponse> AddAsync(AdminCourseAnnouncementItemResponse record, CancellationToken cancellationToken = default);
}
