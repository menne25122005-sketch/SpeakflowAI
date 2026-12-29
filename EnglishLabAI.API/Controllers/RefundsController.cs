using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Refunds;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/refunds")]
public class RefundsController : ControllerBase
{
    private readonly IRefundService _refundService;

    public RefundsController(IRefundService refundService)
    {
        _refundService = refundService;
    }

    [HttpGet("eligibility/{orderId:int}")]
    [ProducesResponseType(typeof(RefundEligibilityResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetEligibility(
        int orderId,
        CancellationToken cancellationToken)
    {
        var result = await _refundService.GetEligibilityAsync(
            orderId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể kiểm tra điều kiện hoàn tiền",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpGet("my")]
    [ProducesResponseType(typeof(List<RefundRequestItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyRefunds(CancellationToken cancellationToken)
    {
        var items = await _refundService.GetMyRefundRequestsAsync(
            User.GetRequiredUserId(),
            cancellationToken);
        return Ok(items);
    }

    [HttpPost]
    [ProducesResponseType(typeof(RefundRequestItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateRefundRequest(
        [FromBody] CreateRefundRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _refundService.CreateRefundRequestAsync(
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể gửi yêu cầu hoàn tiền",
                detail: result.ErrorMessage ?? "Đơn hàng không đủ điều kiện hoàn tiền.",
                statusCode: result.StatusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPost("{refundId}/withdraw")]
    [ProducesResponseType(typeof(RefundRequestItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> WithdrawRefundRequest(
        string refundId,
        CancellationToken cancellationToken)
    {
        var result = await _refundService.WithdrawRefundRequestAsync(
            refundId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể rút yêu cầu hoàn tiền",
                detail: result.ErrorMessage ?? "Không thể rút yêu cầu hoàn tiền.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }
}
