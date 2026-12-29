using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Refunds;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/refunds")]
public class AdminRefundsController : ControllerBase
{
    private readonly IRefundService _refundService;

    public AdminRefundsController(IRefundService refundService)
    {
        _refundService = refundService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminRefundListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetRefunds(
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _refundService.GetAdminRefundsAsync(status, search, cancellationToken);
        return Ok(data);
    }

    [HttpPost("{refundId}/approve")]
    [ProducesResponseType(typeof(RefundRequestItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ApproveRefund(
        string refundId,
        [FromBody] ApproveRefundRequest? request,
        CancellationToken cancellationToken = default)
    {
        var result = await _refundService.ApproveRefundAsync(
            refundId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể duyệt hoàn tiền",
                detail: result.ErrorMessage ?? "Không thể duyệt yêu cầu hoàn tiền.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpPost("{refundId}/reject")]
    [ProducesResponseType(typeof(RefundRequestItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> RejectRefund(
        string refundId,
        [FromBody] RejectRefundRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _refundService.RejectRefundAsync(
            refundId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể từ chối hoàn tiền",
                detail: result.ErrorMessage ?? "Không thể từ chối yêu cầu hoàn tiền.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }
}
