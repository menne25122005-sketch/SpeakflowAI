using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Orders;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/orders")]
public class AdminOrdersController : ControllerBase
{
    private readonly IOrderService _orderService;

    public AdminOrdersController(IOrderService orderService)
    {
        _orderService = orderService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminOrderListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetOrders(
        [FromQuery] string? status,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var response = await _orderService.GetOrdersForAdminAsync(status, search, cancellationToken);
        return Ok(response);
    }

    [HttpPost("{orderId:int}/confirm")]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ConfirmOrder(
        int orderId,
        [FromBody] AdminConfirmOrderRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _orderService.ConfirmOrderManuallyByAdminAsync(
            orderId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status switch
            {
                QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
                QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
                _ => StatusCodes.Status400BadRequest
            };

            return Problem(
                title: "Không thể xác nhận thanh toán đơn hàng",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return Ok(result.Data);
    }
}
