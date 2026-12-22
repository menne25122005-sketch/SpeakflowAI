using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/support")]
public class SupportController : ControllerBase
{
    private readonly ISupportAssistantService _assistantService;
    private readonly ISupportTicketService _ticketService;

    public SupportController(
        ISupportAssistantService assistantService,
        ISupportTicketService ticketService)
    {
        _assistantService = assistantService;
        _ticketService = ticketService;
    }

    [AllowAnonymous]
    [HttpPost("ai-chat")]
    [ProducesResponseType(typeof(SupportAiChatResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> AiChat(
        [FromBody] SupportAiChatRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
        {
            return Problem(
                title: "Thiếu nội dung câu hỏi",
                detail: "Vui lòng nhập nội dung câu hỏi cần tư vấn.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var userId = User.TryGetUserId();
        var response = await _assistantService.ChatAsync(request, userId, cancellationToken);
        return Ok(response);
    }

    [AllowAnonymous]
    [HttpGet("faq")]
    [ProducesResponseType(typeof(SupportFaqResponse), StatusCodes.Status200OK)]
    public IActionResult GetFaq()
    {
        return Ok(_ticketService.GetFaq());
    }

    [Authorize]
    [HttpGet("tickets/my")]
    [ProducesResponseType(typeof(StudentSupportTicketListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyTickets(
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _ticketService.GetMyTicketsAsync(userId, status, cancellationToken);
        return Ok(result);
    }

    [Authorize]
    [HttpGet("tickets/{ticketId}")]
    [ProducesResponseType(typeof(SupportTicketDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetMyTicketById(
        string ticketId,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _ticketService.GetMyTicketByIdAsync(userId, ticketId, cancellationToken);
        if (!result.Succeeded || result.Ticket is null)
        {
            return Problem(
                title: result.StatusCode == StatusCodes.Status403Forbidden
                    ? "Không có quyền truy cập"
                    : "Không tìm thấy phiếu hỗ trợ",
                detail: result.ErrorMessage ?? "Không thể tải chi tiết phiếu hỗ trợ.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Ticket);
    }

    [Authorize]
    [HttpPost("tickets")]
    [ProducesResponseType(typeof(SupportTicketDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> CreateTicket(
        [FromBody] CreateSupportTicketRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _ticketService.CreateTicketAsync(userId, request, cancellationToken);
        if (!result.Succeeded || result.Ticket is null)
        {
            return Problem(
                title: "Không thể tạo phiếu hỗ trợ",
                detail: result.ErrorMessage ?? "Dữ liệu phiếu hỗ trợ không hợp lệ.",
                statusCode: result.StatusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Ticket);
    }

    [Authorize]
    [HttpPost("tickets/{ticketId}/reply")]
    [ProducesResponseType(typeof(SupportTicketDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ReplyTicket(
        string ticketId,
        [FromBody] ReplySupportTicketRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _ticketService.ReplyAsStudentAsync(userId, ticketId, request, cancellationToken);
        if (!result.Succeeded || result.Ticket is null)
        {
            return Problem(
                title: "Không thể gửi phản hồi",
                detail: result.ErrorMessage ?? "Không thể gửi phản hồi cho phiếu hỗ trợ.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Ticket);
    }
}
