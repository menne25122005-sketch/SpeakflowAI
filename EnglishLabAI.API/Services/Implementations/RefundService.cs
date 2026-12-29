using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Refunds;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class RefundService : IRefundService
{
    public const int MaxRefundDays = 7;
    public const decimal MaxRefundProgressPercent = 20m;

    private readonly ApplicationDbContext _dbContext;
    private readonly IRefundRequestStore _refundStore;
    private readonly IVoucherStore _voucherStore;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;
    private readonly IEmailService _emailService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly ILogger<RefundService> _logger;

    public RefundService(
        ApplicationDbContext dbContext,
        IRefundRequestStore refundStore,
        IVoucherStore voucherStore,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService,
        IEmailService emailService,
        IRealtimeNotificationService realtimeNotificationService,
        ILogger<RefundService> logger)
    {
        _dbContext = dbContext;
        _refundStore = refundStore;
        _voucherStore = voucherStore;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
        _emailService = emailService;
        _realtimeNotificationService = realtimeNotificationService;
        _logger = logger;
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundEligibilityResponse? Data)> GetEligibilityAsync(
        int orderId,
        int userId,
        CancellationToken cancellationToken = default)
    {
        var eval = await EvaluateOrderEligibilityInternalAsync(orderId, userId, cancellationToken);
        if (!eval.Found)
        {
            return (false, "Không tìm thấy đơn hàng.", StatusCodes.Status404NotFound, null);
        }

        if (!eval.IsOwner)
        {
            return (false, "Bạn không có quyền kiểm tra hoàn tiền cho đơn hàng của người khác.", StatusCodes.Status403Forbidden, null);
        }

        return (true, null, StatusCodes.Status200OK, eval.Eligibility);
    }

    public async Task<List<RefundRequestItemResponse>> GetMyRefundRequestsAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var all = await _refundStore.GetAllAsync(cancellationToken);
        return all
            .Where(r => r.UserId == userId)
            .Select(MapItem)
            .ToList();
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> CreateRefundRequestAsync(
        int userId,
        CreateRefundRequest request,
        CancellationToken cancellationToken = default)
    {
        var eval = await EvaluateOrderEligibilityInternalAsync(request.OrderId, userId, cancellationToken);
        if (!eval.Found || eval.Order is null || eval.Eligibility is null)
        {
            return (false, "Không tìm thấy đơn hàng.", StatusCodes.Status404NotFound, null);
        }

        if (!eval.IsOwner)
        {
            return (false, "Bạn không có quyền gửi yêu cầu hoàn tiền cho đơn hàng của người khác.", StatusCodes.Status403Forbidden, null);
        }

        if (!eval.Eligibility.IsEligible)
        {
            return (
                false,
                eval.Eligibility.IneligibleReason ?? "Đơn hàng này không đủ điều kiện hoàn tiền.",
                StatusCodes.Status400BadRequest,
                null);
        }

        var voucherUsage = await _voucherStore.GetActiveUsageByOrderIdAsync(eval.Order.OrderId, cancellationToken);
        var reasonCode = RefundReasonCodes.Normalize(request.ReasonCode);

        var created = await _refundStore.CreateAsync(new RefundRequestRecord
        {
            OrderId = eval.Order.OrderId,
            OrderCode = eval.Order.OrderCode,
            CourseId = eval.Order.CourseId,
            CourseTitle = eval.Order.Course.Title,
            CourseSlug = eval.Order.Course.Slug,
            UserId = eval.Order.UserId,
            StudentName = eval.Order.User.FullName,
            StudentEmail = eval.Order.User.Email,
            RefundAmount = eval.Order.TotalAmount,
            OriginalAmount = voucherUsage?.OriginalAmount ?? Math.Max(eval.Order.TotalAmount, eval.Order.Course.Price),
            VoucherCode = voucherUsage?.VoucherCode,
            DiscountAmount = voucherUsage?.DiscountAmount ?? 0m,
            CourseProgressAtRequest = eval.Eligibility.CourseProgressPercent,
            ReasonCode = reasonCode,
            ReasonDetail = request.ReasonDetail.Trim(),
            BankName = request.BankName.Trim(),
            BankAccountNumber = request.BankAccountNumber.Trim(),
            BankAccountHolder = request.BankAccountHolder.Trim().ToUpperInvariant()
        }, cancellationToken);

        if (!created.Succeeded || created.Record is null)
        {
            return (false, created.ErrorMessage, created.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            userId,
            "RequestOrderRefund",
            "Order",
            eval.Order.OrderId,
            new
            {
                created.Record.RefundId,
                created.Record.OrderCode,
                created.Record.RefundAmount,
                created.Record.CourseProgressAtRequest,
                created.Record.ReasonCode
            },
            cancellationToken);

        try
        {
            var amountText = string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", created.Record.RefundAmount);
            await _realtimeNotificationService.NotifyAdminsAsync(
                new RealtimeNotificationDto
                {
                    Id = $"rfd-new-{created.Record.RefundId}",
                    Type = AdminNotificationTypes.RefundRequested,
                    Title = $"{created.Record.StudentName} yêu cầu hoàn tiền đơn {created.Record.OrderCode}",
                    Description = $"Số tiền hoàn {amountText} · Khóa {created.Record.CourseTitle} · Tiến độ {created.Record.CourseProgressAtRequest}%.",
                    CourseId = created.Record.CourseId,
                    CourseTitle = created.Record.CourseTitle,
                    StudentName = created.Record.StudentName,
                    StudentEmail = created.Record.StudentEmail,
                    OrderCode = created.Record.OrderCode,
                    Amount = created.Record.RefundAmount,
                    CreatedAt = created.Record.CreatedAt,
                    TargetUrl = "/admin/orders?tab=refunds"
                },
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát SignalR cho yêu cầu hoàn tiền {RefundId}.", created.Record.RefundId);
        }

        return (true, null, StatusCodes.Status201Created, MapItem(created.Record));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> WithdrawRefundRequestAsync(
        string refundId,
        int userId,
        CancellationToken cancellationToken = default)
    {
        var result = await _refundStore.WithdrawByStudentAsync(refundId, userId, cancellationToken);
        if (!result.Succeeded || result.Record is null)
        {
            return (false, result.ErrorMessage, result.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            userId,
            "WithdrawOrderRefund",
            "Order",
            result.Record.OrderId,
            new { result.Record.RefundId, result.Record.OrderCode },
            cancellationToken);

        return (true, null, StatusCodes.Status200OK, MapItem(result.Record));
    }

    public async Task<AdminRefundListResponse> GetAdminRefundsAsync(
        string? status,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var all = await _refundStore.GetAllAsync(cancellationToken);

        var totalCount = all.Count;
        var pendingCount = all.Count(r => r.Status == RefundRequestStatuses.Pending);
        var approvedCount = all.Count(r => r.Status == RefundRequestStatuses.Approved);
        var rejectedCount = all.Count(r => r.Status == RefundRequestStatuses.Rejected);
        var totalRefundedAmount = all
            .Where(r => r.Status == RefundRequestStatuses.Approved)
            .Sum(r => r.RefundAmount);

        IEnumerable<RefundRequestRecord> filtered = all;

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            filtered = filtered.Where(r => string.Equals(r.Status, s, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filtered = filtered.Where(r =>
                r.OrderCode.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                r.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                r.StudentEmail.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                r.CourseTitle.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                r.BankAccountNumber.Contains(kw, StringComparison.OrdinalIgnoreCase));
        }

        return new AdminRefundListResponse
        {
            TotalCount = totalCount,
            PendingCount = pendingCount,
            ApprovedCount = approvedCount,
            RejectedCount = rejectedCount,
            TotalRefundedAmount = totalRefundedAmount,
            Items = filtered.Select(MapItem).ToList()
        };
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> ApproveRefundAsync(
        string refundId,
        int adminUserId,
        ApproveRefundRequest? request,
        CancellationToken cancellationToken = default)
    {
        var existing = await _refundStore.GetByIdAsync(refundId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy yêu cầu hoàn tiền.", StatusCodes.Status404NotFound, null);
        }

        if (existing.Status != RefundRequestStatuses.Pending)
        {
            return (false, "Yêu cầu hoàn tiền này đã được xử lý trước đó.", StatusCodes.Status409Conflict, null);
        }

        var adminName = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == adminUserId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? "Quản trị viên English Lab AI";

        var transferRef = string.IsNullOrWhiteSpace(request?.TransferReference)
            ? $"RFD-{existing.OrderCode}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(3))}"
            : request.TransferReference.Trim();

        var adminNote = string.IsNullOrWhiteSpace(request?.AdminNote)
            ? "Đã duyệt hoàn tiền và thu hồi quyền truy cập khóa học."
            : request.AdminNote.Trim();

        var dbOutcome = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockOrderAsync(_dbContext, existing.OrderId, ct);

            var order = await _dbContext.Orders.FirstOrDefaultAsync(o => o.OrderId == existing.OrderId, ct);
            if (order is null)
            {
                return (Succeeded: false, StatusCode: StatusCodes.Status404NotFound, Message: "Không tìm thấy đơn hàng tương ứng.");
            }

            if (!string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                return (Succeeded: false, StatusCode: StatusCodes.Status409Conflict, Message: "Chỉ có thể duyệt hoàn tiền cho đơn hàng đang ở trạng thái Đã thanh toán (Paid).");
            }

            var utcNow = DateTime.UtcNow;
            order.Status = "Refunded";
            var refundNoteText = $"Đã hoàn tiền ({transferRef}) — {adminNote}";
            order.Note = refundNoteText.Length > 500 ? refundNoteText[..500] : refundNoteText;

            // Tự động thu hồi quyền học (Enrollment -> Revoked)
            var enrollments = await _dbContext.Enrollments
                .Where(e => e.UserId == order.UserId && e.CourseId == order.CourseId && e.Status == "Active")
                .ToListAsync(ct);

            foreach (var enr in enrollments)
            {
                enr.Status = "Revoked";
            }

            // Ghi nhận giao dịch hoàn tiền vào lịch sử giao dịch đơn hàng
            _dbContext.PaymentTransactions.Add(new PaymentTransaction
            {
                OrderId = order.OrderId,
                Provider = "Refund_Manual",
                ProviderReference = transferRef.Length > 100 ? transferRef[..100] : transferRef,
                Amount = order.TotalAmount,
                Status = "Refunded",
                RawPayload = JsonSerializer.Serialize(new
                {
                    refundId = existing.RefundId,
                    approvedBy = adminUserId,
                    bankName = existing.BankName,
                    bankAccountNumber = existing.BankAccountNumber,
                    adminNote
                }),
                CreatedAt = utcNow,
                PaidAt = utcNow
            });

            await _dbContext.SaveChangesAsync(ct);
            return (Succeeded: true, StatusCode: StatusCodes.Status200OK, Message: string.Empty);
        }, cancellationToken: cancellationToken);

        if (!dbOutcome.Succeeded)
        {
            return (false, dbOutcome.Message, dbOutcome.StatusCode, null);
        }

        var updated = await _refundStore.MarkApprovedAsync(
            refundId,
            adminUserId,
            adminName,
            transferRef,
            adminNote,
            cancellationToken);

        if (!updated.Succeeded || updated.Record is null)
        {
            return (false, updated.ErrorMessage, updated.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            adminUserId,
            "ApproveOrderRefund",
            "Order",
            updated.Record.OrderId,
            new
            {
                updated.Record.RefundId,
                updated.Record.OrderCode,
                updated.Record.RefundAmount,
                transferReference = transferRef,
                adminNote
            },
            cancellationToken);

        await NotifyStudentRefundDecisionAsync(updated.Record, isApproved: true, cancellationToken);
        return (true, null, StatusCodes.Status200OK, MapItem(updated.Record));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestItemResponse? Data)> RejectRefundAsync(
        string refundId,
        int adminUserId,
        RejectRefundRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminNote = request.AdminNote?.Trim() ?? string.Empty;
        if (adminNote.Length < 5)
        {
            return (false, "Vui lòng nhập lý do từ chối tối thiểu 5 ký tự.", StatusCodes.Status400BadRequest, null);
        }

        var adminName = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == adminUserId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? "Quản trị viên English Lab AI";

        var updated = await _refundStore.MarkRejectedAsync(
            refundId,
            adminUserId,
            adminName,
            adminNote,
            cancellationToken);

        if (!updated.Succeeded || updated.Record is null)
        {
            return (false, updated.ErrorMessage, updated.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            adminUserId,
            "RejectOrderRefund",
            "Order",
            updated.Record.OrderId,
            new
            {
                updated.Record.RefundId,
                updated.Record.OrderCode,
                adminNote
            },
            cancellationToken);

        await NotifyStudentRefundDecisionAsync(updated.Record, isApproved: false, cancellationToken);
        return (true, null, StatusCodes.Status200OK, MapItem(updated.Record));
    }

    private async Task NotifyStudentRefundDecisionAsync(
        RefundRequestRecord record,
        bool isApproved,
        CancellationToken ct)
    {
        try
        {
            var amountText = string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", record.RefundAmount);
            await _realtimeNotificationService.NotifyUserAsync(
                record.UserId,
                new RealtimeNotificationDto
                {
                    Id = $"rfd-res-{record.RefundId}-{(isApproved ? "ok" : "no")}",
                    Type = isApproved ? AdminNotificationTypes.RefundApproved : AdminNotificationTypes.RefundRejected,
                    Title = isApproved
                        ? $"Đã duyệt hoàn tiền đơn {record.OrderCode}"
                        : $"Yêu cầu hoàn tiền đơn {record.OrderCode} bị từ chối",
                    Description = isApproved
                        ? $"Hoàn {amountText} cho khóa {record.CourseTitle}. Quyền truy cập khóa học đã được thu hồi."
                        : $"Lý do: {record.AdminNote}. Quyền học của bạn vẫn được giữ nguyên.",
                    CourseId = record.CourseId,
                    CourseTitle = record.CourseTitle,
                    StudentName = record.StudentName,
                    StudentEmail = record.StudentEmail,
                    OrderCode = record.OrderCode,
                    Amount = record.RefundAmount,
                    CreatedAt = DateTime.UtcNow,
                    TargetUrl = $"/orders/{record.OrderId}"
                },
                ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát SignalR kết quả hoàn tiền cho học viên {UserId}.", record.UserId);
        }

        try
        {
            await _emailService.SendRefundDecisionEmailAsync(
                new RefundDecisionEmailData(
                    StudentEmail: record.StudentEmail,
                    StudentName: record.StudentName,
                    OrderId: record.OrderId,
                    OrderCode: record.OrderCode,
                    CourseTitle: record.CourseTitle,
                    RefundAmount: record.RefundAmount,
                    IsApproved: isApproved,
                    AdminNote: record.AdminNote ?? string.Empty,
                    TransferReference: record.TransferReference),
                ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể gửi email kết quả hoàn tiền cho {Email}.", record.StudentEmail);
        }
    }

    private async Task<(bool Found, bool IsOwner, Order? Order, RefundEligibilityResponse? Eligibility)> EvaluateOrderEligibilityInternalAsync(
        int orderId,
        int userId,
        CancellationToken ct)
    {
        var order = await _dbContext.Orders
            .AsNoTracking()
            .Include(o => o.User)
            .Include(o => o.Course)
            .FirstOrDefaultAsync(o => o.OrderId == orderId, ct);

        if (order is null)
        {
            return (false, false, null, null);
        }

        if (order.UserId != userId)
        {
            return (true, false, order, null);
        }

        var utcNow = DateTime.UtcNow;
        var paidAt = order.PaidAt ?? order.CreatedAt;
        var daysSincePaid = Math.Max(0, (int)Math.Floor((utcNow - DateTime.SpecifyKind(paidAt, DateTimeKind.Utc)).TotalDays));

        var courseProgress = await ComputeCourseProgressPercentAsync(userId, order.CourseId, ct);

        var hasValidCert = await _dbContext.Certificates
            .AsNoTracking()
            .AnyAsync(c => c.UserId == userId && c.CourseId == order.CourseId && c.Status == "Valid", ct);

        var latestRefund = await _refundStore.GetLatestByOrderIdAsync(order.OrderId, ct);

        string? ineligibleReason = null;
        if (string.Equals(order.Status, "Refunded", StringComparison.OrdinalIgnoreCase))
        {
            ineligibleReason = "Đơn hàng này đã được hoàn tiền thành công.";
        }
        else if (!string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
        {
            ineligibleReason = "Chỉ áp dụng yêu cầu hoàn tiền cho đơn hàng đã thanh toán thành công.";
        }
        else if (order.TotalAmount <= 0m)
        {
            ineligibleReason = "Đơn hàng có giá trị 0 ₫ (miễn phí hoặc giảm 100%) nên không phát sinh hoàn tiền.";
        }
        else if (latestRefund is not null && latestRefund.Status == RefundRequestStatuses.Pending)
        {
            ineligibleReason = "Đơn hàng này đang có một yêu cầu hoàn tiền chờ quản trị viên xét duyệt.";
        }
        else if (latestRefund is not null && latestRefund.Status == RefundRequestStatuses.Approved)
        {
            ineligibleReason = "Yêu cầu hoàn tiền của đơn hàng này đã được duyệt.";
        }
        else if ((utcNow - DateTime.SpecifyKind(paidAt, DateTimeKind.Utc)).TotalDays > MaxRefundDays)
        {
            ineligibleReason = $"Đã quá thời hạn yêu cầu hoàn tiền ({MaxRefundDays} ngày kể từ thời điểm thanh toán).";
        }
        else if (hasValidCert)
        {
            ineligibleReason = "Bạn đã được cấp chứng chỉ hoàn thành cho khóa học này nên không thể yêu cầu hoàn tiền.";
        }
        else if (courseProgress >= MaxRefundProgressPercent)
        {
            ineligibleReason = $"Tiến độ học hiện tại đã đạt {courseProgress}% (vượt mức tối đa dưới {MaxRefundProgressPercent}% để yêu cầu hoàn tiền).";
        }

        var eligibility = new RefundEligibilityResponse
        {
            OrderId = order.OrderId,
            OrderCode = order.OrderCode,
            IsEligible = ineligibleReason is null,
            IneligibleReason = ineligibleReason,
            RefundAmount = order.TotalAmount,
            PaidAt = order.PaidAt,
            DaysSincePaid = daysSincePaid,
            MaxRefundDays = MaxRefundDays,
            CourseProgressPercent = courseProgress,
            MaxProgressPercent = MaxRefundProgressPercent,
            HasValidCertificate = hasValidCert,
            ExistingRefund = latestRefund is null ? null : MapItem(latestRefund)
        };

        return (true, true, order, eligibility);
    }

    private async Task<decimal> ComputeCourseProgressPercentAsync(int userId, int courseId, CancellationToken ct)
    {
        var activeCountedLessonIds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.IsCountedForProgress && l.Section.IsActive && l.Section.CourseId == courseId)
            .Select(l => l.LessonId)
            .ToListAsync(ct);

        var requiredRows = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId && lp.Lesson.Section.CourseId == courseId && lp.Lesson.IsCountedForProgress)
            .Select(lp => new { lp.LessonId, lp.Status })
            .ToListAsync(ct);

        var total = requiredRows.Count > 0
            ? requiredRows.Select(r => r.LessonId).Union(activeCountedLessonIds).Distinct().Count()
            : activeCountedLessonIds.Count;

        if (total <= 0) return 0m;

        var completed = requiredRows
            .Where(r => r.Status == "Completed")
            .Select(r => r.LessonId)
            .Distinct()
            .Count();

        return Math.Round((decimal)completed / total * 100m, 2);
    }

    private static RefundRequestItemResponse MapItem(RefundRequestRecord r) => new()
    {
        RefundId = r.RefundId,
        OrderId = r.OrderId,
        OrderCode = r.OrderCode,
        CourseId = r.CourseId,
        CourseTitle = r.CourseTitle,
        CourseSlug = r.CourseSlug,
        UserId = r.UserId,
        StudentName = r.StudentName,
        StudentEmail = r.StudentEmail,
        RefundAmount = r.RefundAmount,
        OriginalAmount = r.OriginalAmount,
        VoucherCode = r.VoucherCode,
        DiscountAmount = r.DiscountAmount,
        CourseProgressAtRequest = r.CourseProgressAtRequest,
        ReasonCode = r.ReasonCode,
        ReasonLabel = RefundReasonCodes.GetLabel(r.ReasonCode),
        ReasonDetail = r.ReasonDetail,
        BankName = r.BankName,
        BankAccountNumber = r.BankAccountNumber,
        BankAccountHolder = r.BankAccountHolder,
        Status = r.Status,
        AdminNote = r.AdminNote,
        TransferReference = r.TransferReference,
        ReviewedByName = r.ReviewedByName,
        CreatedAt = r.CreatedAt,
        ReviewedAt = r.ReviewedAt
    };
}
