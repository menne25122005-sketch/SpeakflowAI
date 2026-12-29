using EnglishLabAI.DTOs.Orders;

namespace EnglishLabAI.Services.Interfaces;

public interface IOrderService
{
    Task<QuizServiceResult<OrderDetailResponse>> CreateOrderAsync(
        int userId,
        CreateOrderRequest request,
        CancellationToken cancellationToken = default);

    Task<MyOrderListResponse> GetMyOrdersAsync(
        int userId,
        string? status = null,
        string? search = null,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<OrderDetailResponse>> GetOrderDetailAsync(
        int orderId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<OrderDetailResponse>> SimulatePaymentAsync(
        int orderId,
        int userId,
        bool isAdmin,
        SimulatePaymentRequest request,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<OrderDetailResponse>> CancelOrderAsync(
        int orderId,
        int userId,
        CancelOrderRequest? request,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<OrderDetailResponse>> ApplyOrderVoucherAsync(
        int orderId,
        int userId,
        string? voucherCode,
        CancellationToken cancellationToken = default);

    Task<AdminOrderListResponse> GetOrdersForAdminAsync(
        string? status,
        string? search,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<OrderDetailResponse>> ConfirmOrderManuallyByAdminAsync(
        int orderId,
        int adminId,
        AdminConfirmOrderRequest? request,
        CancellationToken cancellationToken = default);
}
