using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.Hubs;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.SignalR;

namespace EnglishLabAI.Services.Implementations;

public sealed class SignalRNotificationService : IRealtimeNotificationService
{
    private readonly IHubContext<NotificationHub> _hubContext;
    private readonly ILogger<SignalRNotificationService> _logger;

    public SignalRNotificationService(
        IHubContext<NotificationHub> hubContext,
        ILogger<SignalRNotificationService> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public async Task NotifyAdminsAsync(
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await _hubContext.Clients
                .Group(NotificationHub.AdminGroupName)
                .SendAsync(NotificationHub.ReceiveAdminNotificationEvent, payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi SignalR khi đẩy thông báo {Type} tới nhóm admins.", payload.Type);
        }
    }

    public async Task NotifyUserAsync(
        int userId,
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default)
    {
        if (userId <= 0)
        {
            return;
        }

        try
        {
            await _hubContext.Clients
                .Group(NotificationHub.GetUserGroupName(userId))
                .SendAsync(NotificationHub.ReceiveUserNotificationEvent, payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi SignalR khi đẩy thông báo {Type} tới user_{UserId}.", payload.Type, userId);
        }
    }

    public async Task NotifyUsersAsync(
        IEnumerable<int> userIds,
        RealtimeNotificationDto payload,
        CancellationToken cancellationToken = default)
    {
        var distinctGroups = userIds
            .Where(id => id > 0)
            .Distinct()
            .Select(NotificationHub.GetUserGroupName)
            .ToList();

        if (distinctGroups.Count == 0)
        {
            return;
        }

        try
        {
            await _hubContext.Clients
                .Groups(distinctGroups)
                .SendAsync(NotificationHub.ReceiveUserNotificationEvent, payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Bỏ qua lỗi SignalR khi đẩy thông báo {Type} tới {Count} học viên.",
                payload.Type,
                distinctGroups.Count);
        }
    }
}
