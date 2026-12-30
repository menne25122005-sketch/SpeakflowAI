using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/notifications")]
public class AdminNotificationsController : ControllerBase
{
    private readonly IAdminNotificationService _notificationService;

    public AdminNotificationsController(IAdminNotificationService notificationService)
    {
        _notificationService = notificationService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminNotificationListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] int limit = 20,
        [FromQuery] int? courseId = null,
        [FromQuery] string? type = null,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var data = await _notificationService.GetNotificationsAsync(
            adminId,
            limit,
            courseId,
            type,
            cancellationToken);

        return Ok(data);
    }

    [HttpPost("mark-read")]
    [ProducesResponseType(typeof(MarkAdminNotificationsReadResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> MarkRead(
        [FromBody] MarkAdminNotificationsReadRequest? request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _notificationService.MarkReadAsync(
            adminId,
            request?.UpToUtc,
            request?.NotificationId,
            cancellationToken);

        return Ok(result);
    }
}
