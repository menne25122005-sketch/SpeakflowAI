using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Orders;
using EnglishLabAI.DTOs.Vouchers;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/orders")]
public class OrdersController : ControllerBase
{
    private readonly IOrderService _orderService;

    public OrdersController(IOrderService orderService)
    {
        _orderService = orderService;
    }

    [HttpPost]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateOrder(
        [FromBody] CreateOrderRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _orderService.CreateOrderAsync(
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo đơn hàng", result);
        }

        return CreatedAtAction(nameof(GetOrderDetail), new { orderId = result.Data.OrderId }, result.Data);
    }

    [HttpGet("my")]
    [ProducesResponseType(typeof(MyOrderListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyOrders(
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var orders = await _orderService.GetMyOrdersAsync(
            User.GetRequiredUserId(),
            status,
            search,
            cancellationToken);

        return Ok(orders);
    }

    [HttpGet("{orderId:int}")]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetOrderDetail(
        int orderId,
        CancellationToken cancellationToken)
    {
        var result = await _orderService.GetOrderDetailAsync(
            orderId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể xem chi tiết đơn hàng", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{orderId:int}/simulate-payment")]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> SimulatePayment(
        int orderId,
        [FromBody] SimulatePaymentRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _orderService.SimulatePaymentAsync(
            orderId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            request ?? new SimulatePaymentRequest(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể xử lý thanh toán thử nghiệm", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{orderId:int}/cancel")]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CancelOrder(
        int orderId,
        [FromBody] CancelOrderRequest? request,
        CancellationToken cancellationToken = default)
    {
        var result = await _orderService.CancelOrderAsync(
            orderId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể hủy đơn hàng", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{orderId:int}/voucher")]
    [ProducesResponseType(typeof(OrderDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ApplyOrRemoveVoucher(
        int orderId,
        [FromBody] ApplyOrderVoucherRequest? request,
        CancellationToken cancellationToken = default)
    {
        var result = await _orderService.ApplyOrderVoucherAsync(
            orderId,
            User.GetRequiredUserId(),
            request?.Code,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể áp dụng mã voucher cho đơn hàng", result);
        }

        return Ok(result.Data);
    }

    private IActionResult MapError<T>(string title, QuizServiceResult<T> result)
    {
        var statusCode = result.Status switch
        {
            QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
            QuizServiceStatus.Forbidden => StatusCodes.Status403Forbidden,
            QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(
            title: title,
            detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
            statusCode: statusCode);
    }
}
