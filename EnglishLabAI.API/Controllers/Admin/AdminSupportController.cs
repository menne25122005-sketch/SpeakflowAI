using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/support")]
public class AdminSupportController : ControllerBase
{
    private readonly ISupportTicketService _ticketService;

    public AdminSupportController(ISupportTicketService ticketService)
    {
        _ticketService = ticketService;
    }

    [HttpGet("tickets")]
    [ProducesResponseType(typeof(AdminSupportTicketListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetTickets(
        [FromQuery] string? status,
        [FromQuery] string? category,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var result = await _ticketService.GetAdminTicketsAsync(status, category, search, cancellationToken);
        return Ok(result);
    }

    [HttpPost("tickets/{ticketId}/reply")]
    [ProducesResponseType(typeof(SupportTicketDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ReplyTicket(
        string ticketId,
        [FromBody] AdminReplySupportTicketRequest request,
        CancellationToken cancellationToken)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _ticketService.ReplyAsAdminAsync(adminId, ticketId, request, cancellationToken);
        if (!result.Succeeded || result.Ticket is null)
        {
            return Problem(
                title: "Không thể gửi phản hồi",
                detail: result.ErrorMessage ?? "Không thể gửi phản hồi tới học viên.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Ticket);
    }

    [HttpPatch("tickets/{ticketId}/status")]
    [ProducesResponseType(typeof(SupportTicketDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateStatus(
        string ticketId,
        [FromBody] UpdateSupportTicketStatusRequest request,
        CancellationToken cancellationToken)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _ticketService.UpdateStatusAsAdminAsync(adminId, ticketId, request, cancellationToken);
        if (!result.Succeeded || result.Ticket is null)
        {
            return Problem(
                title: "Không thể cập nhật trạng thái phiếu",
                detail: result.ErrorMessage ?? "Không thể cập nhật trạng thái phiếu hỗ trợ.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Ticket);
    }
}
