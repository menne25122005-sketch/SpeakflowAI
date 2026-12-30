using System.Globalization;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class AdminNotificationService : IAdminNotificationService
{
    private const int EventPoolLimit = 120;

    private readonly ApplicationDbContext _dbContext;
    private readonly IAdminNotificationReadStore _readStore;
    private readonly ISupportTicketStore _supportTicketStore;

    public AdminNotificationService(
        ApplicationDbContext dbContext,
        IAdminNotificationReadStore readStore,
        ISupportTicketStore supportTicketStore)
    {
        _dbContext = dbContext;
        _readStore = readStore;
        _supportTicketStore = supportTicketStore;
    }

    public async Task<AdminNotificationListResponse> GetNotificationsAsync(
        int adminUserId,
        int limit,
        int? courseId,
        string? type,
        CancellationToken cancellationToken = default)
    {
        var safeLimit = Math.Clamp(limit <= 0 ? 20 : limit, 1, 100);
        var normalizedType = NormalizeType(type);
        var readState = await _readStore.GetReadStateAsync(adminUserId, cancellationToken);
        var lastReadAtUtc = readState.LastReadAtUtc;
        var readIds = readState.ReadIds;

        bool IsItemRead(string id, DateTime eventUtc) =>
            (lastReadAtUtc.HasValue && eventUtc <= lastReadAtUtc.Value) || readIds.Contains(id);

        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.Status == "Active")
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .Take(EventPoolLimit)
            .Select(e => new
            {
                e.EnrollmentId,
                e.CourseId,
                CourseTitle = e.Course.Title,
                StudentName = e.User.FullName,
                StudentEmail = e.User.Email,
                OrderCode = e.Order != null ? e.Order.OrderCode : null,
                Amount = e.Order != null ? (decimal?)e.Order.TotalAmount : null,
                EventTime = e.ActivatedAt ?? e.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var orders = await _dbContext.Orders
            .AsNoTracking()
            .Where(o => o.Status == "Pending" || o.Status == "Paid")
            .OrderByDescending(o => o.PaidAt ?? o.CreatedAt)
            .Take(EventPoolLimit)
            .Select(o => new
            {
                o.OrderId,
                o.OrderCode,
                o.Status,
                Amount = o.TotalAmount,
                o.CourseId,
                CourseTitle = o.Course.Title,
                StudentName = o.User.FullName,
                StudentEmail = o.User.Email,
                o.CreatedAt,
                o.PaidAt
            })
            .ToListAsync(cancellationToken);

        var supportTickets = await _supportTicketStore.GetAllAsync(cancellationToken);
        var recentTickets = supportTickets
            .OrderByDescending(t => t.CreatedAt)
            .Take(40)
            .ToList();

        var allEvents = new List<AdminNotificationItemResponse>(enrollments.Count + orders.Count + recentTickets.Count);

        foreach (var ticket in recentTickets)
        {
            var createdAtUtc = EnsureUtc(ticket.CreatedAt);
            var id = $"sup-new-{ticket.Id}";
            allEvents.Add(new AdminNotificationItemResponse
            {
                Id = id,
                Type = AdminNotificationTypes.SupportTicketCreated,
                Title = $"Phiếu hỗ trợ mới {ticket.TicketCode}",
                Description = $"{ticket.StudentName} ({SupportTicketCategories.GetLabel(ticket.Category)}): {ticket.Subject}",
                CourseId = ticket.CourseId ?? 0,
                CourseTitle = ticket.CourseTitle ?? SupportTicketCategories.GetLabel(ticket.Category),
                StudentName = ticket.StudentName,
                StudentEmail = ticket.StudentEmail,
                OrderCode = ticket.OrderCode,
                Amount = null,
                CreatedAt = createdAtUtc,
                IsRead = IsItemRead(id, createdAtUtc),
                TargetUrl = $"/admin/support?ticketId={ticket.Id}"
            });
        }

        foreach (var item in enrollments)
        {
            var createdAtUtc = EnsureUtc(item.EventTime);
            var id = $"enr-{item.EnrollmentId}";
            allEvents.Add(new AdminNotificationItemResponse
            {
                Id = id,
                Type = AdminNotificationTypes.EnrollmentActivated,
                Title = $"{item.StudentName} đã mở khóa học",
                Description = $"{item.StudentName} vừa được kích hoạt quyền học khóa {item.CourseTitle}.",
                CourseId = item.CourseId,
                CourseTitle = item.CourseTitle,
                StudentName = item.StudentName,
                StudentEmail = item.StudentEmail,
                OrderCode = item.OrderCode,
                Amount = item.Amount,
                CreatedAt = createdAtUtc,
                IsRead = IsItemRead(id, createdAtUtc),
                TargetUrl = $"/admin/courses/{item.CourseId}/content?tab=students"
            });
        }

        foreach (var order in orders)
        {
            var amountText = order.Amount <= 0m
                ? "Miễn phí"
                : string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} ₫", order.Amount);

            if (string.Equals(order.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                var paidAtUtc = EnsureUtc(order.PaidAt ?? order.CreatedAt);
                var id = $"ord-paid-{order.OrderId}";
                allEvents.Add(new AdminNotificationItemResponse
                {
                    Id = id,
                    Type = AdminNotificationTypes.OrderPaid,
                    Title = $"{order.StudentName} đã thanh toán đơn {order.OrderCode}",
                    Description = $"Đơn hàng {order.OrderCode} ({amountText}) cho khóa {order.CourseTitle} đã thanh toán thành công.",
                    CourseId = order.CourseId,
                    CourseTitle = order.CourseTitle,
                    StudentName = order.StudentName,
                    StudentEmail = order.StudentEmail,
                    OrderCode = order.OrderCode,
                    Amount = order.Amount,
                    CreatedAt = paidAtUtc,
                    IsRead = IsItemRead(id, paidAtUtc),
                    TargetUrl = $"/admin/courses/{order.CourseId}/content?tab=students"
                });
            }
            else if (string.Equals(order.Status, "Pending", StringComparison.OrdinalIgnoreCase))
            {
                var createdAtUtc = EnsureUtc(order.CreatedAt);
                var id = $"ord-new-{order.OrderId}";
                allEvents.Add(new AdminNotificationItemResponse
                {
                    Id = id,
                    Type = AdminNotificationTypes.OrderCreated,
                    Title = $"{order.StudentName} vừa tạo đơn hàng mới",
                    Description = $"Đơn hàng {order.OrderCode} ({amountText}) đăng ký khóa {order.CourseTitle} đang chờ thanh toán.",
                    CourseId = order.CourseId,
                    CourseTitle = order.CourseTitle,
                    StudentName = order.StudentName,
                    StudentEmail = order.StudentEmail,
                    OrderCode = order.OrderCode,
                    Amount = order.Amount,
                    CreatedAt = createdAtUtc,
                    IsRead = IsItemRead(id, createdAtUtc),
                    TargetUrl = $"/admin/courses/{order.CourseId}/content?tab=students"
                });
            }
        }

        var sortedAll = allEvents
            .OrderByDescending(e => e.CreatedAt)
            .ThenByDescending(e => e.Id, StringComparer.Ordinal)
            .ToList();

        var unreadCount = sortedAll.Count(e => !e.IsRead);

        IEnumerable<AdminNotificationItemResponse> filtered = sortedAll;
        if (courseId.HasValue && courseId.Value > 0)
        {
            filtered = filtered.Where(e => e.CourseId == courseId.Value);
        }

        if (!string.IsNullOrWhiteSpace(normalizedType))
        {
            filtered = filtered.Where(e => string.Equals(e.Type, normalizedType, StringComparison.OrdinalIgnoreCase));
        }

        var filteredList = filtered.ToList();

        return new AdminNotificationListResponse
        {
            UnreadCount = unreadCount,
            TotalCount = filteredList.Count,
            LastReadAtUtc = lastReadAtUtc,
            Items = filteredList.Take(safeLimit).ToList()
        };
    }

    public async Task<MarkAdminNotificationsReadResponse> MarkReadAsync(
        int adminUserId,
        DateTime? upToUtc,
        string? notificationId = null,
        CancellationToken cancellationToken = default)
    {
        if (!string.IsNullOrWhiteSpace(notificationId))
        {
            var lastRead = await _readStore.MarkItemReadAsync(adminUserId, notificationId, cancellationToken);
            return new MarkAdminNotificationsReadResponse
            {
                LastReadAtUtc = lastRead,
                Message = "Đã đánh dấu thông báo là đã đọc."
            };
        }

        var saved = await _readStore.MarkReadAsync(adminUserId, upToUtc, cancellationToken);
        return new MarkAdminNotificationsReadResponse
        {
            LastReadAtUtc = saved,
            Message = "Đã đánh dấu tất cả thông báo là đã đọc."
        };
    }

    private static string? NormalizeType(string? rawType)
    {
        if (string.IsNullOrWhiteSpace(rawType))
        {
            return null;
        }

        var normalized = rawType.Trim().ToUpperInvariant();
        return normalized switch
        {
            AdminNotificationTypes.EnrollmentActivated => AdminNotificationTypes.EnrollmentActivated,
            AdminNotificationTypes.OrderCreated => AdminNotificationTypes.OrderCreated,
            AdminNotificationTypes.OrderPaid => AdminNotificationTypes.OrderPaid,
            AdminNotificationTypes.SupportTicketCreated => AdminNotificationTypes.SupportTicketCreated,
            AdminNotificationTypes.SupportTicketReplied => AdminNotificationTypes.SupportTicketReplied,
            _ => null
        };
    }

    private static DateTime EnsureUtc(DateTime dt)
    {
        return dt.Kind == DateTimeKind.Utc
            ? dt
            : DateTime.SpecifyKind(dt, DateTimeKind.Utc);
    }
}
