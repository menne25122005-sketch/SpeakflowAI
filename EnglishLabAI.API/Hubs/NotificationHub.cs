using System.Security.Claims;
using EnglishLabAI.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EnglishLabAI.Hubs;

[Authorize]
public sealed class NotificationHub : Hub
{
    public const string HubRoute = "/hubs/notifications";
    public const string AdminGroupName = "admins";
    public const string ReceiveAdminNotificationEvent = "ReceiveAdminNotification";
    public const string ReceiveUserNotificationEvent = "ReceiveUserNotification";

    public static string GetUserGroupName(int userId) => $"user_{userId}";

    public override async Task OnConnectedAsync()
    {
        var userId = Context.User.TryGetUserId();
        if (userId.HasValue)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, GetUserGroupName(userId.Value));
        }

        var role = Context.User?.FindFirstValue(ClaimTypes.Role);
        if (string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase) ||
            Context.User?.IsInRole("Admin") == true)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, AdminGroupName);
        }

        await base.OnConnectedAsync();
    }
}
