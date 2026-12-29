using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Orders;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class OrderService : IOrderService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;
    private readonly IEmailService _emailService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly IVoucherStore _voucherStore;
    private readonly IRefundRequestStore _refundStore;
    private readonly ILogger<OrderService> _logger;

    public OrderService(
        ApplicationDbContext dbContext,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService,
        IEmailService emailService,
        IRealtimeNotificationService realtimeNotificationService,
        IVoucherStore voucherStore,
        IRefundRequestStore refundStore,
        ILogger<OrderService> logger)
    {
        _dbContext = dbContext;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
        _emailService = emailService;
        _realtimeNotificationService = realtimeNotificationService;
        _voucherStore = voucherStore;
        _refundStore = refundStore;
        _logger = logger;
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> CreateOrderAsync(
        int userId,
        CreateOrderRequest request,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == request.CourseId, cancellationToken);

        if (course is null || course.Status != "Published")
        {
            return QuizServiceResult<OrderDetailResponse>.NotFound(
                "Khóa học không tồn tại hoặc chưa được xuất bản.");
        }

        var utcNow = DateTime.UtcNow;

        // Chặn tạo đơn trùng nếu học viên đã có quyền học Active
        var alreadyEnrolled = await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.UserId == userId &&
                     e.CourseId == course.CourseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);

        if (alreadyEnrolled)
        {
            return QuizServiceResult<OrderDetailResponse>.Conflict(
                "Bạn đã sở hữu và có quyền truy cập khóa học này rồi.");
        }

        // Nếu khóa học có giá 0đ (miễn phí): tự động tạo đơn Paid + kích hoạt Enrollment ngay lập tức trong Transaction + RowLock
        if (course.Price <= 0m)
        {
            var (freeOrderId, newlyEnrolled) = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                // Bậc 3: Khóa Course để đồng bộ snapshot bài học / quiz bắt buộc
                await RowLockHelper.LockCourseAsync(_dbContext, course.CourseId, ct);

                var activeNow = await _dbContext.Enrollments
                    .AnyAsync(
                        e => e.UserId == userId &&
                             e.CourseId == course.CourseId &&
                             e.Status == "Active" &&
                             (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                        ct);

                if (activeNow)
                {
                    var existingPaid = await _dbContext.Orders
                        .Where(o => o.UserId == userId && o.CourseId == course.CourseId && o.Status == "Paid")
                        .OrderByDescending(o => o.CreatedAt)
                        .Select(o => (int?)o.OrderId)
                        .FirstOrDefaultAsync(ct);

                    if (existingPaid.HasValue)
                    {
                        return (existingPaid.Value, false);
                    }
                }

                var orderCode = GenerateUniqueCode("SF");
                var freeOrder = new Order
                {
                    OrderCode = orderCode,
                    UserId = userId,
                    CourseId = course.CourseId,
                    TotalAmount = 0m,
                    Status = "Paid",
                    PaymentMethod = "Free",
                    Note = string.IsNullOrWhiteSpace(request.Note)
                        ? "Đăng ký khóa học miễn phí"
                        : request.Note.Trim(),
                    CreatedAt = utcNow,
                    PaidAt = utcNow
                };

                _dbContext.Orders.Add(freeOrder);
                await _dbContext.SaveChangesAsync(ct);

                var tx = new PaymentTransaction
                {
                    OrderId = freeOrder.OrderId,
                    Provider = "Free_Auto",
                    ProviderReference = $"FREE-{orderCode}-{GenerateRandomHex(6)}",
                    Amount = 0m,
                    Status = "Success",
                    RawPayload = JsonSerializer.Serialize(new { type = "FreeCourseAutoEnroll", courseId = course.CourseId }),
                    CreatedAt = utcNow,
                    PaidAt = utcNow
                };
                _dbContext.PaymentTransactions.Add(tx);

                var activated = await EnsureActiveEnrollmentWithSnapshotsAsync(userId, course.CourseId, freeOrder.OrderId, utcNow, ct);
                await _dbContext.SaveChangesAsync(ct);

                return (freeOrder.OrderId, activated);
            }, cancellationToken: cancellationToken);

            var detail = await LoadOrderDetailAsync(freeOrderId, cancellationToken);
            if (newlyEnrolled && detail is not null)
            {
                await TrySendCourseEnrolledEmailAsync(detail, utcNow, cancellationToken);
                await TryPublishEnrollmentActivatedRealtimeAsync(detail, utcNow, isOrderPaidEvent: false, cancellationToken);
            }

            return QuizServiceResult<OrderDetailResponse>.Ok(detail!);
        }

        // Khóa học trả phí: kiểm tra voucher trước (nếu học viên có nhập mã)
        var requestedVoucherCode = string.IsNullOrWhiteSpace(request.VoucherCode)
            ? null
            : request.VoucherCode.Trim().ToUpperInvariant();

        decimal finalOrderAmount = course.Price;
        string? validatedVoucherCode = null;
        if (!string.IsNullOrWhiteSpace(requestedVoucherCode))
        {
            var validation = await _voucherStore.ValidateOnlyAsync(
                requestedVoucherCode,
                course.CourseId,
                course.Price,
                userId,
                excludeOrderId: null,
                cancellationToken);

            if (!validation.IsValid)
            {
                return QuizServiceResult<OrderDetailResponse>.BadRequest(validation.Message);
            }

            validatedVoucherCode = validation.Code;
            finalOrderAmount = validation.FinalAmount;
        }

        var studentInfo = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == userId)
            .Select(u => new { u.FullName, u.Email })
            .FirstOrDefaultAsync(cancellationToken);

        var studentName = studentInfo?.FullName ?? "Học viên";
        var studentEmail = studentInfo?.Email ?? string.Empty;

        // Nếu voucher giảm 100% (thành tiền = 0 đ): kích hoạt ngay Paid + Enrollment + chốt voucher Redeemed
        if (!string.IsNullOrWhiteSpace(validatedVoucherCode) && finalOrderAmount <= 0m)
        {
            var (zeroOrderId, zeroOrderCode, newlyEnrolled) = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                await RowLockHelper.LockCourseAsync(_dbContext, course.CourseId, ct);

                var orderCode = GenerateUniqueCode("SF");
                var zeroOrder = new Order
                {
                    OrderCode = orderCode,
                    UserId = userId,
                    CourseId = course.CourseId,
                    TotalAmount = 0m,
                    Status = "Paid",
                    PaymentMethod = "Voucher_100",
                    Note = $"Áp dụng mã voucher {validatedVoucherCode} (giảm 100%)",
                    CreatedAt = utcNow,
                    PaidAt = utcNow
                };

                _dbContext.Orders.Add(zeroOrder);
                await _dbContext.SaveChangesAsync(ct);

                _dbContext.PaymentTransactions.Add(new PaymentTransaction
                {
                    OrderId = zeroOrder.OrderId,
                    Provider = "Voucher_100",
                    ProviderReference = $"VCH-{orderCode}-{GenerateRandomHex(6)}",
                    Amount = 0m,
                    Status = "Success",
                    RawPayload = JsonSerializer.Serialize(new { voucherCode = validatedVoucherCode, originalAmount = course.Price }),
                    CreatedAt = utcNow,
                    PaidAt = utcNow
                });

                var activated = await EnsureActiveEnrollmentWithSnapshotsAsync(userId, course.CourseId, zeroOrder.OrderId, utcNow, ct);
                await _dbContext.SaveChangesAsync(ct);

                return (zeroOrder.OrderId, orderCode, activated);
            }, cancellationToken: cancellationToken);

            await _voucherStore.ReserveForOrderAsync(
                validatedVoucherCode,
                zeroOrderId,
                zeroOrderCode,
                userId,
                studentName,
                studentEmail,
                course.CourseId,
                course.Title,
                course.Price,
                markRedeemedImmediately: true,
                cancellationToken);

            var zeroDetail = await LoadOrderDetailAsync(zeroOrderId, cancellationToken);
            if (newlyEnrolled && zeroDetail is not null)
            {
                await TrySendCourseEnrolledEmailAsync(zeroDetail, utcNow, cancellationToken);
                await TryPublishEnrollmentActivatedRealtimeAsync(zeroDetail, utcNow, isOrderPaidEvent: true, cancellationToken);
            }

            return QuizServiceResult<OrderDetailResponse>.Ok(zeroDetail!);
        }

        // Khóa học trả phí: nếu đang có đơn Pending cho cùng khóa học -> tái sử dụng (và cập nhật voucher nếu có truyền)
        var existingPending = await _dbContext.Orders
            .Where(o => o.UserId == userId &&
                        o.CourseId == course.CourseId &&
                        o.Status == "Pending")
            .OrderByDescending(o => o.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (existingPending is not null)
        {
            if (!string.IsNullOrWhiteSpace(validatedVoucherCode))
            {
                var applyExisting = await ApplyOrderVoucherAsync(
                    existingPending.OrderId,
                    userId,
                    validatedVoucherCode,
                    cancellationToken);
                return applyExisting;
            }

            var reusedDetail = await LoadOrderDetailAsync(existingPending.OrderId, cancellationToken);
            return QuizServiceResult<OrderDetailResponse>.Ok(reusedDetail!);
        }

        var paymentMethod = string.IsNullOrWhiteSpace(request.PaymentMethod)
            ? "QR_Sandbox"
            : request.PaymentMethod.Trim();
        if (paymentMethod.Length > 30)
        {
            paymentMethod = paymentMethod[..30];
        }

        var order = new Order
        {
            OrderCode = GenerateUniqueCode("SF"),
            UserId = userId,
            CourseId = course.CourseId,
            TotalAmount = finalOrderAmount,
            Status = "Pending",
            PaymentMethod = paymentMethod,
            Note = string.IsNullOrWhiteSpace(request.Note)
                ? (!string.IsNullOrWhiteSpace(validatedVoucherCode) ? $"Áp dụng mã voucher {validatedVoucherCode}" : null)
                : request.Note.Trim(),
            CreatedAt = utcNow,
            PaidAt = null
        };

        _dbContext.Orders.Add(order);
        await _dbContext.SaveChangesAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(validatedVoucherCode))
        {
            var reserve = await _voucherStore.ReserveForOrderAsync(
                validatedVoucherCode,
                order.OrderId,
                order.OrderCode,
                userId,
                studentName,
                studentEmail,
                course.CourseId,
                course.Title,
                course.Price,
                markRedeemedImmediately: false,
                cancellationToken);

            if (!reserve.Succeeded)
            {
                // Rollback giá về giá gốc nếu hết lượt đột ngột do cạnh tranh
                order.TotalAmount = course.Price;
                await _dbContext.SaveChangesAsync(cancellationToken);
                return QuizServiceResult<OrderDetailResponse>.BadRequest(
                    reserve.ErrorMessage ?? "Không thể giữ lượt cho mã voucher.");
            }
        }

        var createdDetail = await LoadOrderDetailAsync(order.OrderId, cancellationToken);
        if (createdDetail is not null)
        {
            await TryPublishOrderCreatedRealtimeAsync(createdDetail, cancellationToken);
        }

        return QuizServiceResult<OrderDetailResponse>.Ok(createdDetail!);
    }

    public async Task<MyOrderListResponse> GetMyOrdersAsync(
        int userId,
        string? status = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var utcNow = DateTime.UtcNow;

        var activeCourseIds = (await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.UserId == userId && e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .Select(e => e.CourseId)
            .ToListAsync(cancellationToken)).ToHashSet();

        var allOrders = await _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.Course)
            .Where(o => o.UserId == userId)
            .OrderByDescending(o => o.CreatedAt)
            .ThenByDescending(o => o.OrderId)
            .ToListAsync(cancellationToken);

        var totalOrders = allOrders.Count;
        var paidCount = allOrders.Count(o => string.Equals(o.Status, "Paid", StringComparison.OrdinalIgnoreCase));
        var pendingCount = allOrders.Count(o => string.Equals(o.Status, "Pending", StringComparison.OrdinalIgnoreCase));
        var failedCount = allOrders.Count(o => string.Equals(o.Status, "Failed", StringComparison.OrdinalIgnoreCase));
        var cancelledCount = allOrders.Count(o => string.Equals(o.Status, "Cancelled", StringComparison.OrdinalIgnoreCase));
        var refundedCount = allOrders.Count(o => string.Equals(o.Status, "Refunded", StringComparison.OrdinalIgnoreCase));
        var totalSpent = allOrders
            .Where(o => string.Equals(o.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            .Sum(o => o.TotalAmount);

        IEnumerable<Order> filtered = allOrders;

        if (!string.IsNullOrWhiteSpace(status))
        {
            var requestedStatuses = status
                .Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (requestedStatuses.Count > 0)
            {
                filtered = filtered.Where(o => requestedStatuses.Contains(o.Status));
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim();
            filtered = filtered.Where(o =>
                o.OrderCode.Contains(keyword, StringComparison.OrdinalIgnoreCase) ||
                o.Course.Title.Contains(keyword, StringComparison.OrdinalIgnoreCase));
        }

        var filteredList = filtered.ToList();
        var orderIds = filteredList.Select(o => o.OrderId).ToList();
        var usagesByOrderId = await _voucherStore.GetActiveUsagesByOrderIdsAsync(
            orderIds,
            cancellationToken);
        var refundsByOrderId = await _refundStore.GetLatestByOrderIdsAsync(
            orderIds,
            cancellationToken);

        return new MyOrderListResponse
        {
            TotalOrders = totalOrders,
            PaidCount = paidCount,
            PendingCount = pendingCount,
            FailedCount = failedCount,
            CancelledCount = cancelledCount,
            RefundedCount = refundedCount,
            TotalSpent = totalSpent,
            Orders = filteredList.Select(o =>
            {
                var createdUtc = DateTime.SpecifyKind(o.CreatedAt, DateTimeKind.Utc);
                usagesByOrderId.TryGetValue(o.OrderId, out var usage);
                refundsByOrderId.TryGetValue(o.OrderId, out var refund);
                return new OrderListItemResponse
                {
                    OrderId = o.OrderId,
                    OrderCode = o.OrderCode,
                    CourseId = o.CourseId,
                    CourseTitle = o.Course.Title,
                    CourseSlug = o.Course.Slug,
                    CourseThumbnailUrl = o.Course.ThumbnailUrl,
                    CourseLevel = o.Course.Level,
                    TotalAmount = o.TotalAmount,
                    OriginalAmount = usage?.OriginalAmount ?? Math.Max(o.TotalAmount, o.Course.Price),
                    VoucherCode = usage?.VoucherCode,
                    DiscountAmount = usage?.DiscountAmount ?? 0m,
                    Status = o.Status,
                    PaymentMethod = o.PaymentMethod,
                    Note = o.Note,
                    CreatedAt = createdUtc,
                    ExpiresAt = createdUtc.AddMinutes(15),
                    PaidAt = o.PaidAt,
                    IsEnrolled = activeCourseIds.Contains(o.CourseId),
                    RefundStatus = refund?.Status,
                    RefundId = refund?.RefundId
                };
            }).ToList()
        };
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> GetOrderDetailAsync(
        int orderId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var detail = await LoadOrderDetailAsync(orderId, cancellationToken);
        if (detail is null)
        {
            return QuizServiceResult<OrderDetailResponse>.NotFound("Không tìm thấy đơn hàng.");
        }

        if (!isAdmin && detail.UserId != userId)
        {
            return QuizServiceResult<OrderDetailResponse>.Forbidden("Bạn không có quyền xem đơn hàng này.");
        }

        return QuizServiceResult<OrderDetailResponse>.Ok(detail);
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> SimulatePaymentAsync(
        int orderId,
        int userId,
        bool isAdmin,
        SimulatePaymentRequest request,
        CancellationToken cancellationToken = default)
    {
        var outcomeNormalized = string.IsNullOrWhiteSpace(request.Outcome)
            ? "Success"
            : request.Outcome.Trim();

        var isSuccessOutcome = string.Equals(outcomeNormalized, "Success", StringComparison.OrdinalIgnoreCase);
        var isFailedOutcome = string.Equals(outcomeNormalized, "Failed", StringComparison.OrdinalIgnoreCase);

        if (!isSuccessOutcome && !isFailedOutcome)
        {
            return QuizServiceResult<OrderDetailResponse>.BadRequest(
                "Kết quả giả lập không hợp lệ. Chỉ chấp nhận 'Success' hoặc 'Failed'.");
        }

        var preCheck = await _dbContext.Orders
            .AsNoTracking()
            .Select(o => new { o.OrderId, o.UserId })
            .FirstOrDefaultAsync(o => o.OrderId == orderId, cancellationToken);

        if (preCheck is null)
        {
            return QuizServiceResult<OrderDetailResponse>.NotFound("Không tìm thấy đơn hàng.");
        }

        if (!isAdmin && preCheck.UserId != userId)
        {
            return QuizServiceResult<OrderDetailResponse>.Forbidden("Bạn không có quyền thanh toán đơn hàng của người khác.");
        }

        if (isFailedOutcome)
        {
            var failOutcome = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                // Bậc 1: Khóa dòng Orders trước khi thay đổi trạng thái
                await RowLockHelper.LockOrderAsync(_dbContext, orderId, ct);

                var order = await _dbContext.Orders.FirstOrDefaultAsync(o => o.OrderId == orderId, ct);
                if (order is null)
                {
                    return (Status: QuizServiceStatus.NotFound, Message: "Không tìm thấy đơn hàng.");
                }

                if (string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
                {
                    return (Status: QuizServiceStatus.Conflict, Message: "Đơn hàng này đã thanh toán thành công, không thể đánh dấu thất bại.");
                }

                if (string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
                {
                    return (Status: QuizServiceStatus.BadRequest, Message: "Đơn hàng đã bị hủy, vui lòng đặt lại đơn hàng mới.");
                }

                var utcNow = DateTime.UtcNow;
                order.Status = "Failed";

                _dbContext.PaymentTransactions.Add(new PaymentTransaction
                {
                    OrderId = order.OrderId,
                    Provider = "QR_Sandbox",
                    ProviderReference = $"SBX-FAIL-{order.OrderCode}-{GenerateRandomHex(6)}",
                    Amount = order.TotalAmount,
                    Status = "Failed",
                    RawPayload = JsonSerializer.Serialize(new { simulated = true, outcome = "Failed", triggeredBy = userId }),
                    CreatedAt = utcNow,
                    PaidAt = null
                });

                await _dbContext.SaveChangesAsync(ct);
                return (Status: QuizServiceStatus.Ok, Message: string.Empty);
            }, cancellationToken: cancellationToken);

            if (failOutcome.Status != QuizServiceStatus.Ok)
            {
                return new QuizServiceResult<OrderDetailResponse>(failOutcome.Status, null, failOutcome.Message);
            }

            var failedDetail = await LoadOrderDetailAsync(orderId, cancellationToken);
            return QuizServiceResult<OrderDetailResponse>.Ok(failedDetail!);
        }

        // Thanh toán thành công (Idempotent: Transaction + RowLock Bậc 1 Order -> Bậc 3 Course)
        var confirmResult = await ConfirmOrderPaidIdempotentAsync(
            orderId: orderId,
            provider: "QR_Sandbox",
            note: null,
            actorUserId: userId,
            isManualAdminConfirm: false,
            cancellationToken: cancellationToken);

        if (!confirmResult.Succeeded || confirmResult.Data is null)
        {
            return confirmResult;
        }

        return confirmResult;
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> CancelOrderAsync(
        int orderId,
        int userId,
        CancelOrderRequest? request,
        CancellationToken cancellationToken = default)
    {
        var preCheck = await _dbContext.Orders
            .AsNoTracking()
            .Select(o => new { o.OrderId, o.UserId })
            .FirstOrDefaultAsync(o => o.OrderId == orderId, cancellationToken);

        if (preCheck is null)
        {
            return QuizServiceResult<OrderDetailResponse>.NotFound("Không tìm thấy đơn hàng.");
        }

        if (preCheck.UserId != userId)
        {
            return QuizServiceResult<OrderDetailResponse>.Forbidden("Bạn không có quyền hủy đơn hàng của học viên khác.");
        }

        var reason = string.IsNullOrWhiteSpace(request?.Reason) ? null : request.Reason.Trim();

        var outcome = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockOrderAsync(_dbContext, orderId, ct);

            var order = await _dbContext.Orders.FirstOrDefaultAsync(o => o.OrderId == orderId, ct);
            if (order is null)
            {
                return (Status: QuizServiceStatus.NotFound, Message: "Không tìm thấy đơn hàng.", OrderCode: string.Empty, CourseId: 0);
            }

            if (string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                return (Status: QuizServiceStatus.BadRequest, Message: "Đơn hàng đã thanh toán thành công, không thể hủy.", OrderCode: order.OrderCode, CourseId: order.CourseId);
            }

            if (string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                return (Status: QuizServiceStatus.BadRequest, Message: "Đơn hàng này đã được hủy trước đó.", OrderCode: order.OrderCode, CourseId: order.CourseId);
            }

            if (!string.Equals(order.Status, "Pending", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(order.Status, "Failed", StringComparison.OrdinalIgnoreCase))
            {
                return (Status: QuizServiceStatus.BadRequest, Message: "Chỉ có thể hủy đơn hàng đang chờ thanh toán hoặc thanh toán thất bại.", OrderCode: order.OrderCode, CourseId: order.CourseId);
            }

            order.Status = "Cancelled";
            if (!string.IsNullOrWhiteSpace(reason))
            {
                order.Note = reason.Length > 500 ? reason[..500] : reason;
            }

            await _dbContext.SaveChangesAsync(ct);
            return (Status: QuizServiceStatus.Ok, Message: string.Empty, OrderCode: order.OrderCode, CourseId: order.CourseId);
        }, cancellationToken: cancellationToken);

        if (outcome.Status != QuizServiceStatus.Ok)
        {
            return new QuizServiceResult<OrderDetailResponse>(outcome.Status, null, outcome.Message);
        }

        // Tự động hoàn lại lượt voucher đã giữ chỗ cho đơn bị hủy
        try
        {
            await _voucherStore.ReleaseByOrderIdAsync(orderId, DateTime.UtcNow, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể giải phóng voucher khi hủy đơn hàng {OrderId}.", orderId);
        }

        await _auditLogService.LogAsync(
            userId,
            "CancelOrder",
            "Order",
            orderId,
            new
            {
                orderId,
                outcome.OrderCode,
                outcome.CourseId,
                reason
            },
            cancellationToken);

        var cancelledDetail = await LoadOrderDetailAsync(orderId, cancellationToken);
        return QuizServiceResult<OrderDetailResponse>.Ok(cancelledDetail!);
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> ApplyOrderVoucherAsync(
        int orderId,
        int userId,
        string? voucherCode,
        CancellationToken cancellationToken = default)
    {
        var orderInfo = await _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.User)
            .Include(o => o.Course)
            .FirstOrDefaultAsync(o => o.OrderId == orderId, cancellationToken);

        if (orderInfo is null)
        {
            return QuizServiceResult<OrderDetailResponse>.NotFound("Không tìm thấy đơn hàng.");
        }

        if (orderInfo.UserId != userId)
        {
            return QuizServiceResult<OrderDetailResponse>.Forbidden("Bạn không có quyền chỉnh sửa mã giảm giá của đơn hàng này.");
        }

        if (string.Equals(orderInfo.Status, "Paid", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<OrderDetailResponse>.BadRequest("Đơn hàng đã thanh toán thành công, không thể thay đổi mã voucher.");
        }

        if (string.Equals(orderInfo.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<OrderDetailResponse>.BadRequest("Đơn hàng đã bị hủy, không thể áp dụng mã voucher.");
        }

        var normalizedCode = string.IsNullOrWhiteSpace(voucherCode)
            ? null
            : voucherCode.Trim().ToUpperInvariant();

        // Gỡ voucher đang gắn -> hoàn lại lượt giữ chỗ và khôi phục giá gốc của khóa học
        if (string.IsNullOrWhiteSpace(normalizedCode))
        {
            await _voucherStore.ReleaseByOrderIdAsync(orderId, DateTime.UtcNow, cancellationToken);

            await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                await RowLockHelper.LockOrderAsync(_dbContext, orderId, ct);
                var tracked = await _dbContext.Orders.FirstOrDefaultAsync(o => o.OrderId == orderId, ct);
                if (tracked is not null && !string.Equals(tracked.Status, "Paid", StringComparison.OrdinalIgnoreCase))
                {
                    tracked.TotalAmount = orderInfo.Course.Price;
                    await _dbContext.SaveChangesAsync(ct);
                }
                return true;
            }, cancellationToken: cancellationToken);

            var removedDetail = await LoadOrderDetailAsync(orderId, cancellationToken);
            return QuizServiceResult<OrderDetailResponse>.Ok(removedDetail!);
        }

        // Áp dụng / đổi sang voucher mới (1 đơn tối đa 1 voucher)
        var reserve = await _voucherStore.ReserveForOrderAsync(
            normalizedCode,
            orderInfo.OrderId,
            orderInfo.OrderCode,
            orderInfo.UserId,
            orderInfo.User.FullName,
            orderInfo.User.Email,
            orderInfo.CourseId,
            orderInfo.Course.Title,
            orderInfo.Course.Price,
            markRedeemedImmediately: false,
            cancellationToken);

        if (!reserve.Succeeded || reserve.Usage is null)
        {
            return QuizServiceResult<OrderDetailResponse>.BadRequest(
                reserve.ErrorMessage ?? "Mã voucher không hợp lệ.");
        }

        var updatedAmount = reserve.Usage.FinalAmount;

        await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockOrderAsync(_dbContext, orderId, ct);
            var tracked = await _dbContext.Orders.FirstOrDefaultAsync(o => o.OrderId == orderId, ct);
            if (tracked is not null && !string.Equals(tracked.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                tracked.TotalAmount = updatedAmount;
                tracked.Note = $"Áp dụng mã voucher {reserve.Usage.VoucherCode}";
                await _dbContext.SaveChangesAsync(ct);
            }
            return true;
        }, cancellationToken: cancellationToken);

        // Nếu sau khi áp mã thành tiền = 0 đ -> kích hoạt đơn Paid & mở khóa học ngay
        if (updatedAmount <= 0m)
        {
            return await ConfirmOrderPaidIdempotentAsync(
                orderId: orderId,
                provider: "Voucher_100",
                note: $"Áp dụng mã voucher {reserve.Usage.VoucherCode} (giảm 100%)",
                actorUserId: userId,
                isManualAdminConfirm: false,
                cancellationToken: cancellationToken);
        }

        var updatedDetail = await LoadOrderDetailAsync(orderId, cancellationToken);
        return QuizServiceResult<OrderDetailResponse>.Ok(updatedDetail!);
    }

    public async Task<AdminOrderListResponse> GetOrdersForAdminAsync(
        string? status,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var allStats = await _dbContext.Orders
            .AsNoTracking()
            .Select(o => new { o.Status, o.TotalAmount })
            .ToListAsync(cancellationToken);

        var query = _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.User)
            .Include(o => o.Course)
            .Include(o => o.Enrollment)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            query = query.Where(o => o.Status == s);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(o =>
                EF.Functions.ILike(o.OrderCode, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(o.User.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(o.User.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(o.Course.Title, pattern, PostgreSqlSearchHelper.EscapeChar));
        }

        var rows = await query
            .OrderByDescending(o => o.CreatedAt)
            .ThenByDescending(o => o.OrderId)
            .ToListAsync(cancellationToken);

        var adminUsagesByOrderId = await _voucherStore.GetActiveUsagesByOrderIdsAsync(
            rows.Select(o => o.OrderId),
            cancellationToken);

        return new AdminOrderListResponse
        {
            TotalOrders = allStats.Count,
            PendingOrders = allStats.Count(x => x.Status == "Pending"),
            PaidOrders = allStats.Count(x => x.Status == "Paid"),
            FailedOrders = allStats.Count(x => x.Status is "Failed" or "Cancelled"),
            RefundedOrders = allStats.Count(x => x.Status == "Refunded"),
            TotalPaidRevenue = allStats.Where(x => x.Status == "Paid").Sum(x => x.TotalAmount),
            Orders = rows.Select(o =>
            {
                adminUsagesByOrderId.TryGetValue(o.OrderId, out var usage);
                return new AdminOrderListItemResponse
                {
                    OrderId = o.OrderId,
                    OrderCode = o.OrderCode,
                    UserId = o.UserId,
                    StudentName = o.User.FullName,
                    StudentEmail = o.User.Email,
                    CourseId = o.CourseId,
                    CourseTitle = o.Course.Title,
                    TotalAmount = o.TotalAmount,
                    OriginalAmount = usage?.OriginalAmount ?? Math.Max(o.TotalAmount, o.Course.Price),
                    VoucherCode = usage?.VoucherCode,
                    DiscountAmount = usage?.DiscountAmount ?? 0m,
                    Status = o.Status,
                    PaymentMethod = o.PaymentMethod,
                    Note = o.Note,
                    CreatedAt = o.CreatedAt,
                    PaidAt = o.PaidAt,
                    HasActiveEnrollment = o.Enrollment is not null && o.Enrollment.Status == "Active"
                };
            }).ToList()
        };
    }

    public async Task<QuizServiceResult<OrderDetailResponse>> ConfirmOrderManuallyByAdminAsync(
        int orderId,
        int adminId,
        AdminConfirmOrderRequest? request,
        CancellationToken cancellationToken = default)
    {
        var result = await ConfirmOrderPaidIdempotentAsync(
            orderId: orderId,
            provider: "Manual_Admin",
            note: request?.Note,
            actorUserId: adminId,
            isManualAdminConfirm: true,
            cancellationToken: cancellationToken);

        if (result.Succeeded && result.Data is not null && !result.Data.AlreadyActivated)
        {
            await _auditLogService.LogAsync(
                adminId,
                "ConfirmOrderPayment",
                "Order",
                orderId,
                new
                {
                    orderId,
                    result.Data.OrderCode,
                    result.Data.CourseId,
                    result.Data.TotalAmount,
                    note = request?.Note
                },
                cancellationToken);
        }

        return result;
    }

    // =========================================================================
    // CORE IDEMPOTENT PAYMENT & ENROLLMENT ACTIVATION (ROWLOCK + TRANSACTION)
    // =========================================================================

    private async Task<QuizServiceResult<OrderDetailResponse>> ConfirmOrderPaidIdempotentAsync(
        int orderId,
        string provider,
        string? note,
        int actorUserId,
        bool isManualAdminConfirm,
        CancellationToken cancellationToken)
    {
        var txOutcome = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            // Bậc 1: Khóa dòng Orders (SELECT ... FOR UPDATE) chống gọi lặp / race condition
            await RowLockHelper.LockOrderAsync(_dbContext, orderId, ct);

            var order = await _dbContext.Orders
                .FirstOrDefaultAsync(o => o.OrderId == orderId, ct);

            if (order is null)
            {
                return (Status: QuizServiceStatus.NotFound, AlreadyActivated: false, EnrollmentNewlyActivated: false, ActivatedAtUtc: DateTime.UtcNow, Message: "Không tìm thấy đơn hàng.");
            }

            // Bậc 3: Khóa dòng Courses để đảm bảo snapshot RequiredQuizIds & LearningProgresses nhất quán
            await RowLockHelper.LockCourseAsync(_dbContext, order.CourseId, ct);

            var utcNow = DateTime.UtcNow;

            if (string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                return (Status: QuizServiceStatus.BadRequest, AlreadyActivated: false, EnrollmentNewlyActivated: false, ActivatedAtUtc: utcNow, Message: "Đơn hàng đã bị hủy, không thể xác nhận thanh toán.");
            }

            if (string.Equals(order.Status, "Refunded", StringComparison.OrdinalIgnoreCase))
            {
                return (Status: QuizServiceStatus.BadRequest, AlreadyActivated: false, EnrollmentNewlyActivated: false, ActivatedAtUtc: utcNow, Message: "Đơn hàng đã được hoàn tiền, không thể xác nhận thanh toán lại.");
            }

            // Idempotent check: nếu đơn hàng đã Paid trước đó -> đảm bảo Enrollment tồn tại rồi trả về thành công mà KHÔNG chèn trùng PaymentTransaction
            if (string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                var newlyActivated = await EnsureActiveEnrollmentWithSnapshotsAsync(order.UserId, order.CourseId, order.OrderId, utcNow, ct);
                await _dbContext.SaveChangesAsync(ct);
                return (Status: QuizServiceStatus.Ok, AlreadyActivated: true, EnrollmentNewlyActivated: newlyActivated, ActivatedAtUtc: utcNow, Message: string.Empty);
            }

            // Kiểm tra giao dịch thành công đã tồn tại hay chưa (bảo vệ thêm bên cạnh Filtered Unique Index)
            var hasSuccessTx = await _dbContext.PaymentTransactions
                .AnyAsync(pt => pt.OrderId == order.OrderId && pt.Status == "Success", ct);

            if (!hasSuccessTx)
            {
                var prefix = isManualAdminConfirm ? "ADM" : "SBX";
                _dbContext.PaymentTransactions.Add(new PaymentTransaction
                {
                    OrderId = order.OrderId,
                    Provider = provider,
                    ProviderReference = $"{prefix}-{order.OrderCode}-{GenerateRandomHex(6)}",
                    Amount = order.TotalAmount,
                    Status = "Success",
                    RawPayload = JsonSerializer.Serialize(new
                    {
                        provider,
                        manualAdminConfirm = isManualAdminConfirm,
                        actorUserId,
                        note
                    }),
                    CreatedAt = utcNow,
                    PaidAt = utcNow
                });
            }

            order.Status = "Paid";
            order.PaidAt ??= utcNow;
            if (!string.IsNullOrWhiteSpace(note))
            {
                order.Note = note.Trim().Length > 500 ? note.Trim()[..500] : note.Trim();
            }

            // Cấp Enrollment đúng 1 lần duy nhất cho cặp (UserId, CourseId)
            var enrollmentNewlyActivated = await EnsureActiveEnrollmentWithSnapshotsAsync(order.UserId, order.CourseId, order.OrderId, utcNow, ct);
            await _dbContext.SaveChangesAsync(ct);

            return (Status: QuizServiceStatus.Ok, AlreadyActivated: false, EnrollmentNewlyActivated: enrollmentNewlyActivated, ActivatedAtUtc: utcNow, Message: string.Empty);
        }, cancellationToken: cancellationToken);

        if (txOutcome.Status != QuizServiceStatus.Ok)
        {
            return new QuizServiceResult<OrderDetailResponse>(txOutcome.Status, null, txOutcome.Message);
        }

        // Chốt trạng thái voucher đã sử dụng (Redeemed) khi đơn hàng Paid
        try
        {
            await _voucherStore.MarkRedeemedByOrderIdAsync(orderId, txOutcome.ActivatedAtUtc, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể chốt trạng thái Redeemed cho voucher của đơn {OrderId}.", orderId);
        }

        var detail = await LoadOrderDetailAsync(orderId, cancellationToken);
        if (detail is not null)
        {
            detail.AlreadyActivated = txOutcome.AlreadyActivated;
            if (txOutcome.EnrollmentNewlyActivated)
            {
                await TrySendCourseEnrolledEmailAsync(detail, txOutcome.ActivatedAtUtc, cancellationToken);
            }

            if (!txOutcome.AlreadyActivated || txOutcome.EnrollmentNewlyActivated)
            {
                await TryPublishEnrollmentActivatedRealtimeAsync(
                    detail,
                    txOutcome.ActivatedAtUtc,
                    isOrderPaidEvent: !txOutcome.AlreadyActivated,
                    cancellationToken);
            }
        }

        return QuizServiceResult<OrderDetailResponse>.Ok(detail!);
    }

    private async Task<bool> EnsureActiveEnrollmentWithSnapshotsAsync(
        int userId,
        int courseId,
        int orderId,
        DateTime utcNow,
        CancellationToken ct)
    {
        var enrollmentNewlyActivated = false;
        var existingEnrollment = await _dbContext.Enrollments
            .FirstOrDefaultAsync(e => e.UserId == userId && e.CourseId == courseId, ct);

        if (existingEnrollment is null)
        {
            var requiredQuizIds = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => q.CourseId == courseId && q.Status == "Published" && q.IsRequiredForCertificate)
                .OrderBy(q => q.QuizId)
                .Select(q => q.QuizId)
                .ToListAsync(ct);

            var requiredQuizJson = JsonSerializer.Serialize(requiredQuizIds);

            // Kiểm tra UX_Enrollments_OrderId trước khi gán OrderId
            var orderAlreadyLinked = await _dbContext.Enrollments
                .AnyAsync(e => e.OrderId == orderId, ct);

            var enrollment = new Enrollment
            {
                UserId = userId,
                CourseId = courseId,
                OrderId = orderAlreadyLinked ? null : orderId,
                RequiredQuizIdsSnapshot = requiredQuizJson,
                Status = "Active",
                ActivatedAt = utcNow,
                ExpiresAt = null,
                CreatedAt = utcNow
            };

            _dbContext.Enrollments.Add(enrollment);
            enrollmentNewlyActivated = true;
        }
        else if (existingEnrollment.Status != "Active")
        {
            existingEnrollment.Status = "Active";
            existingEnrollment.ActivatedAt ??= utcNow;
            enrollmentNewlyActivated = true;
        }

        // Khởi tạo snapshot LearningProgresses cho toàn bộ bài học đang hoạt động trong khóa học
        // (khớp chuẩn LearningProgressService.UpdateVideoProgressAsync)
        var activeLessonIds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.Section.IsActive && l.Section.CourseId == courseId)
            .Select(l => l.LessonId)
            .ToListAsync(ct);

        if (activeLessonIds.Count > 0)
        {
            var existingProgressLessonIds = (await _dbContext.LearningProgresses
                .AsNoTracking()
                .Where(lp => lp.UserId == userId && activeLessonIds.Contains(lp.LessonId))
                .Select(lp => lp.LessonId)
                .ToListAsync(ct)).ToHashSet();

            foreach (var lessonId in activeLessonIds)
            {
                if (!existingProgressLessonIds.Contains(lessonId))
                {
                    _dbContext.LearningProgresses.Add(new LearningProgress
                    {
                        UserId = userId,
                        LessonId = lessonId,
                        Status = "NotStarted",
                        ProgressPercent = 0m,
                        LastPositionSeconds = 0,
                        FirstAccessedAt = null,
                        UpdatedAt = utcNow,
                        CompletedAt = null
                    });
                }
            }
        }

        return enrollmentNewlyActivated;
    }

    private async Task TrySendCourseEnrolledEmailAsync(
        OrderDetailResponse detail,
        DateTime activatedAtUtc,
        CancellationToken cancellationToken)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(detail.StudentEmail))
            {
                return;
            }

            await _emailService.SendCourseEnrolledEmailAsync(
                new CourseEnrolledEmailData(
                    StudentEmail: detail.StudentEmail,
                    StudentName: detail.StudentName,
                    CourseId: detail.CourseId,
                    CourseTitle: detail.CourseTitle,
                    OrderCode: detail.OrderCode,
                    Amount: detail.TotalAmount,
                    ActivatedAtUtc: activatedAtUtc),
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Bỏ qua lỗi không nghiêm trọng khi gửi email COURSE_ENROLLED cho đơn hàng {OrderCode}.",
                detail.OrderCode);
        }
    }

    private async Task<OrderDetailResponse?> LoadOrderDetailAsync(
        int orderId,
        CancellationToken cancellationToken)
    {
        var order = await _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.User)
            .Include(o => o.Course)
            .Include(o => o.PaymentTransactions)
            .FirstOrDefaultAsync(o => o.OrderId == orderId, cancellationToken);

        if (order is null)
        {
            return null;
        }

        var utcNow = DateTime.UtcNow;
        var isEnrolled = await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.UserId == order.UserId &&
                     e.CourseId == order.CourseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);

        var createdUtc = DateTime.SpecifyKind(order.CreatedAt, DateTimeKind.Utc);
        var activeUsage = await _voucherStore.GetActiveUsageByOrderIdAsync(order.OrderId, cancellationToken);
        var latestRefund = await _refundStore.GetLatestByOrderIdAsync(order.OrderId, cancellationToken);

        return new OrderDetailResponse
        {
            OrderId = order.OrderId,
            OrderCode = order.OrderCode,
            UserId = order.UserId,
            StudentName = order.User.FullName,
            StudentEmail = order.User.Email,
            CourseId = order.CourseId,
            CourseTitle = order.Course.Title,
            CourseSlug = order.Course.Slug,
            CourseThumbnailUrl = order.Course.ThumbnailUrl,
            CourseLevel = order.Course.Level,
            TotalAmount = order.TotalAmount,
            OriginalAmount = activeUsage?.OriginalAmount ?? Math.Max(order.TotalAmount, order.Course.Price),
            VoucherCode = activeUsage?.VoucherCode,
            DiscountAmount = activeUsage?.DiscountAmount ?? 0m,
            Status = order.Status,
            PaymentMethod = order.PaymentMethod,
            Note = order.Note,
            CreatedAt = createdUtc,
            ExpiresAt = createdUtc.AddMinutes(15),
            PaidAt = order.PaidAt,
            IsEnrolled = isEnrolled,
            RefundStatus = latestRefund?.Status,
            RefundId = latestRefund?.RefundId,
            PaymentInstruction = order.TotalAmount > 0m
                ? new SandboxPaymentInstructionResponse
                {
                    TransferContent = order.OrderCode,
                    Amount = order.TotalAmount,
                    QrPayload = $"ENGLISHLABAI-QR|BANK=MB|ACC=0988886666|ORDER={order.OrderCode}|AMOUNT={order.TotalAmount:0}|COURSE={order.CourseId}"
                }
                : null,
            Transactions = order.PaymentTransactions
                .OrderByDescending(pt => pt.CreatedAt)
                .Select(pt => new PaymentTransactionItemResponse
                {
                    TransactionId = pt.TransactionId,
                    Provider = pt.Provider,
                    ProviderReference = pt.ProviderReference,
                    Amount = pt.Amount,
                    Status = pt.Status,
                    CreatedAt = pt.CreatedAt,
                    PaidAt = pt.PaidAt
                })
                .ToList()
        };
    }

    private static string GenerateUniqueCode(string prefix)
    {
        var stamp = DateTime.UtcNow.ToString("yyyyMMddHHmmss");
        return $"{prefix}-{stamp}-{GenerateRandomHex(4)}";
    }

    private static string GenerateRandomHex(int byteCount)
    {
        var bytes = RandomNumberGenerator.GetBytes(byteCount);
        return Convert.ToHexString(bytes);
    }

    private async Task TryPublishOrderCreatedRealtimeAsync(
        OrderDetailResponse detail,
        CancellationToken cancellationToken)
    {
        var amountText = detail.TotalAmount <= 0m
            ? "Miễn phí"
            : string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", detail.TotalAmount);

        await _realtimeNotificationService.NotifyAdminsAsync(
            new RealtimeNotificationDto
            {
                Id = $"ord-new-{detail.OrderId}",
                Type = AdminNotificationTypes.OrderCreated,
                Title = $"{detail.StudentName} vừa tạo đơn hàng mới",
                Description = $"Đơn hàng {detail.OrderCode} ({amountText}) đăng ký khóa {detail.CourseTitle} đang chờ thanh toán.",
                CourseId = detail.CourseId,
                CourseTitle = detail.CourseTitle,
                StudentName = detail.StudentName,
                StudentEmail = detail.StudentEmail,
                OrderCode = detail.OrderCode,
                Amount = detail.TotalAmount,
                CreatedAt = DateTime.SpecifyKind(detail.CreatedAt, DateTimeKind.Utc),
                TargetUrl = $"/admin/courses/{detail.CourseId}/content?tab=students"
            },
            cancellationToken);
    }

    private async Task TryPublishEnrollmentActivatedRealtimeAsync(
        OrderDetailResponse detail,
        DateTime activatedAtUtc,
        bool isOrderPaidEvent,
        CancellationToken cancellationToken)
    {
        var utcTime = DateTime.SpecifyKind(activatedAtUtc, DateTimeKind.Utc);
        var amountText = detail.TotalAmount <= 0m
            ? "Miễn phí"
            : string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", detail.TotalAmount);

        var adminPayload = isOrderPaidEvent
            ? new RealtimeNotificationDto
            {
                Id = $"ord-paid-{detail.OrderId}",
                Type = AdminNotificationTypes.OrderPaid,
                Title = $"{detail.StudentName} đã thanh toán đơn {detail.OrderCode}",
                Description = $"Đơn hàng {detail.OrderCode} ({amountText}) cho khóa {detail.CourseTitle} đã thanh toán thành công.",
                CourseId = detail.CourseId,
                CourseTitle = detail.CourseTitle,
                StudentName = detail.StudentName,
                StudentEmail = detail.StudentEmail,
                OrderCode = detail.OrderCode,
                Amount = detail.TotalAmount,
                CreatedAt = utcTime,
                TargetUrl = $"/admin/courses/{detail.CourseId}/content?tab=students"
            }
            : new RealtimeNotificationDto
            {
                Id = $"enr-ord-{detail.OrderId}",
                Type = AdminNotificationTypes.EnrollmentActivated,
                Title = $"{detail.StudentName} đã mở khóa học",
                Description = $"{detail.StudentName} vừa được kích hoạt quyền học khóa {detail.CourseTitle}.",
                CourseId = detail.CourseId,
                CourseTitle = detail.CourseTitle,
                StudentName = detail.StudentName,
                StudentEmail = detail.StudentEmail,
                OrderCode = detail.OrderCode,
                Amount = detail.TotalAmount,
                CreatedAt = utcTime,
                TargetUrl = $"/admin/courses/{detail.CourseId}/content?tab=students"
            };

        await _realtimeNotificationService.NotifyAdminsAsync(adminPayload, cancellationToken);

        await _realtimeNotificationService.NotifyUserAsync(
            detail.UserId,
            new RealtimeNotificationDto
            {
                Id = $"usr-enr-{detail.OrderId}-{detail.CourseId}",
                Type = AdminNotificationTypes.EnrollmentActivated,
                Title = "Khóa học đã được mở khóa",
                Description = $"Quyền truy cập khóa học \"{detail.CourseTitle}\" đã sẵn sàng. Bắt đầu học ngay!",
                CourseId = detail.CourseId,
                CourseTitle = detail.CourseTitle,
                StudentName = detail.StudentName,
                StudentEmail = detail.StudentEmail,
                OrderCode = detail.OrderCode,
                Amount = detail.TotalAmount,
                CreatedAt = utcTime,
                TargetUrl = $"/learn/{detail.CourseId}"
            },
            cancellationToken);
    }
}
