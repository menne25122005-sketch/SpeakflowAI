using EnglishLabAI.DTOs.Notifications;

namespace EnglishLabAI.Services.Interfaces;

public interface IRealtimeNotificationService
{
    Task NotifyAdminsAsync(
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default);

    Task NotifyUserAsync(
        int userId,
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default);

    Task NotifyUsersAsync(
        IEnumerable<int> userIds,
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default);
}
