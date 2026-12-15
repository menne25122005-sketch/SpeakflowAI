using System.Security.Cryptography;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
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

    public OrderService(
        ApplicationDbContext dbContext,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService)
    {
        _dbContext = dbContext;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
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
            var freeOrderId = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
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
                        return existingPaid.Value;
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

                await EnsureActiveEnrollmentWithSnapshotsAsync(userId, course.CourseId, freeOrder.OrderId, utcNow, ct);
                await _dbContext.SaveChangesAsync(ct);

                return freeOrder.OrderId;
            }, cancellationToken: cancellationToken);

            var detail = await LoadOrderDetailAsync(freeOrderId, cancellationToken);
            return QuizServiceResult<OrderDetailResponse>.Ok(detail!);
        }

        // Khóa học trả phí: nếu đang có đơn Pending cùng giá của chính học viên -> tái sử dụng để tránh tạo rác
        var existingPending = await _dbContext.Orders
            .AsNoTracking()
            .Where(o => o.UserId == userId &&
                        o.CourseId == course.CourseId &&
                        o.Status == "Pending" &&
                        o.TotalAmount == course.Price)
            .OrderByDescending(o => o.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (existingPending is not null)
        {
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
            TotalAmount = course.Price,
            Status = "Pending",
            PaymentMethod = paymentMethod,
            Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim(),
            CreatedAt = utcNow,
            PaidAt = null
        };

        _dbContext.Orders.Add(order);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var createdDetail = await LoadOrderDetailAsync(order.OrderId, cancellationToken);
        return QuizServiceResult<OrderDetailResponse>.Ok(createdDetail!);
    }

    public async Task<List<OrderListItemResponse>> GetMyOrdersAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var utcNow = DateTime.UtcNow;

        var activeCourseIds = (await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.UserId == userId && e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .Select(e => e.CourseId)
            .ToListAsync(cancellationToken)).ToHashSet();

        var orders = await _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.Course)
            .Where(o => o.UserId == userId)
            .OrderByDescending(o => o.CreatedAt)
            .ThenByDescending(o => o.OrderId)
            .ToListAsync(cancellationToken);

        return orders.Select(o => new OrderListItemResponse
        {
            OrderId = o.OrderId,
            OrderCode = o.OrderCode,
            CourseId = o.CourseId,
            CourseTitle = o.Course.Title,
            CourseSlug = o.Course.Slug,
            CourseThumbnailUrl = o.Course.ThumbnailUrl,
            TotalAmount = o.TotalAmount,
            Status = o.Status,
            PaymentMethod = o.PaymentMethod,
            Note = o.Note,
            CreatedAt = o.CreatedAt,
            PaidAt = o.PaidAt,
            IsEnrolled = activeCourseIds.Contains(o.CourseId)
        }).ToList();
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

        return new AdminOrderListResponse
        {
            TotalOrders = allStats.Count,
            PendingOrders = allStats.Count(x => x.Status == "Pending"),
            PaidOrders = allStats.Count(x => x.Status == "Paid"),
            FailedOrders = allStats.Count(x => x.Status is "Failed" or "Cancelled"),
            TotalPaidRevenue = allStats.Where(x => x.Status == "Paid").Sum(x => x.TotalAmount),
            Orders = rows.Select(o => new AdminOrderListItemResponse
            {
                OrderId = o.OrderId,
                OrderCode = o.OrderCode,
                UserId = o.UserId,
                StudentName = o.User.FullName,
                StudentEmail = o.User.Email,
                CourseId = o.CourseId,
                CourseTitle = o.Course.Title,
                TotalAmount = o.TotalAmount,
                Status = o.Status,
                PaymentMethod = o.PaymentMethod,
                Note = o.Note,
                CreatedAt = o.CreatedAt,
                PaidAt = o.PaidAt,
                HasActiveEnrollment = o.Enrollment is not null && o.Enrollment.Status == "Active"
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
                return (Status: QuizServiceStatus.NotFound, AlreadyActivated: false, Message: "Không tìm thấy đơn hàng.");
            }

            // Bậc 3: Khóa dòng Courses để đảm bảo snapshot RequiredQuizIds & LearningProgresses nhất quán
            await RowLockHelper.LockCourseAsync(_dbContext, order.CourseId, ct);

            var utcNow = DateTime.UtcNow;

            // Idempotent check: nếu đơn hàng đã Paid trước đó -> đảm bảo Enrollment tồn tại rồi trả về thành công mà KHÔNG chèn trùng PaymentTransaction
            if (string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                await EnsureActiveEnrollmentWithSnapshotsAsync(order.UserId, order.CourseId, order.OrderId, utcNow, ct);
                await _dbContext.SaveChangesAsync(ct);
                return (Status: QuizServiceStatus.Ok, AlreadyActivated: true, Message: string.Empty);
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
            await EnsureActiveEnrollmentWithSnapshotsAsync(order.UserId, order.CourseId, order.OrderId, utcNow, ct);
            await _dbContext.SaveChangesAsync(ct);

            return (Status: QuizServiceStatus.Ok, AlreadyActivated: false, Message: string.Empty);
        }, cancellationToken: cancellationToken);

        if (txOutcome.Status != QuizServiceStatus.Ok)
        {
            return new QuizServiceResult<OrderDetailResponse>(txOutcome.Status, null, txOutcome.Message);
        }

        var detail = await LoadOrderDetailAsync(orderId, cancellationToken);
        if (detail is not null)
        {
            detail.AlreadyActivated = txOutcome.AlreadyActivated;
        }

        return QuizServiceResult<OrderDetailResponse>.Ok(detail!);
    }

    private async Task EnsureActiveEnrollmentWithSnapshotsAsync(
        int userId,
        int courseId,
        int orderId,
        DateTime utcNow,
        CancellationToken ct)
    {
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
        }
        else if (existingEnrollment.Status != "Active")
        {
            existingEnrollment.Status = "Active";
            existingEnrollment.ActivatedAt ??= utcNow;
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
            TotalAmount = order.TotalAmount,
            Status = order.Status,
            PaymentMethod = order.PaymentMethod,
            Note = order.Note,
            CreatedAt = order.CreatedAt,
            PaidAt = order.PaidAt,
            IsEnrolled = isEnrolled,
            PaymentInstruction = order.TotalAmount > 0m
                ? new SandboxPaymentInstructionResponse
                {
                    TransferContent = order.OrderCode,
                    Amount = order.TotalAmount,
                    QrPayload = $"ENGLISHLABAI-SANDBOX|ORDER={order.OrderCode}|AMOUNT={order.TotalAmount:0}|COURSE={order.CourseId}"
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
}
