using System.Security.Cryptography;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class SupportTicketService : ISupportTicketService
{
    private const string TicketCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly ApplicationDbContext _dbContext;
    private readonly ISupportTicketStore _store;
    private readonly IAuditLogService _auditLogService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly IEmailService _emailService;
    private readonly ILogger<SupportTicketService> _logger;

    public SupportTicketService(
        ApplicationDbContext dbContext,
        ISupportTicketStore store,
        IAuditLogService auditLogService,
        IRealtimeNotificationService realtimeNotificationService,
        IEmailService emailService,
        ILogger<SupportTicketService> logger)
    {
        _dbContext = dbContext;
        _store = store;
        _auditLogService = auditLogService;
        _realtimeNotificationService = realtimeNotificationService;
        _emailService = emailService;
        _logger = logger;
    }

    public SupportFaqResponse GetFaq()
    {
        return new SupportFaqResponse
        {
            Groups =
            [
                new SupportFaqGroupDto
                {
                    Category = "Payment",
                    CategoryLabel = "Đăng ký & Thanh toán",
                    Items =
                    [
                        new SupportFaqItemDto
                        {
                            Id = "faq-pay-1",
                            Category = "Payment",
                            CategoryLabel = "Đăng ký & Thanh toán",
                            Question = "Làm thế nào để mua khóa học và mở khóa ngay bằng mã QR Sandbox?",
                            Answer = "Tại trang chi tiết khóa học, bấm \"Mua khóa học ngay\" (hoặc \"Đăng ký học miễn phí ngay\" với khóa 0 đ). Trang thanh toán sẽ tạo mã QR cùng mã đơn hàng riêng. Bạn có thể bấm \"Giả lập thanh toán thành công\" ở chế độ Sandbox để hệ thống tự động kích hoạt quyền học ngay lập tức."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-pay-2",
                            Category = "Payment",
                            CategoryLabel = "Đăng ký & Thanh toán",
                            Question = "Tôi đã chuyển khoản/thanh toán nhưng khóa học chưa được mở thì xử lý thế nào?",
                            Answer = "Hãy kiểm tra trạng thái đơn hàng tại mục \"Đơn hàng của tôi\" (/my-orders). Nếu đơn vẫn ở trạng thái Chờ thanh toán quá 5 phút sau khi giao dịch, vui lòng tạo phiếu hỗ trợ thuộc chủ đề Thanh toán & Đơn hàng và đính kèm mã đơn hàng để Quản trị viên đối soát và kích hoạt thủ công."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-pay-3",
                            Category = "Payment",
                            CategoryLabel = "Đăng ký & Thanh toán",
                            Question = "Tôi có thể hủy đơn hàng đang chờ thanh toán hoặc thanh toán lại không?",
                            Answer = "Có. Với đơn hàng đang ở trạng thái Chờ thanh toán hoặc Thất bại, bạn có thể vào lại chi tiết đơn hàng để tiếp tục thanh toán hoặc bấm \"Hủy đơn hàng\". Các đơn đã thanh toán thành công sẽ không thể tự hủy."
                        }
                    ]
                },
                new SupportFaqGroupDto
                {
                    Category = "CourseVideo",
                    CategoryLabel = "Học video & Tiến độ",
                    Items =
                    [
                        new SupportFaqItemDto
                        {
                            Id = "faq-vid-1",
                            Category = "CourseVideo",
                            CategoryLabel = "Học video & Tiến độ",
                            Question = "Hệ thống lưu vị trí xem video và tính hoàn thành bài học như thế nào?",
                            Answer = "Trình phát video (cả MP4 và YouTube) tự động lưu vị trí đang xem (lastPosition) mỗi 10 giây, khi bạn tạm dừng hoặc chuyển bài. Khi lần sau quay lại, video sẽ tự tiếp tục đúng đoạn đang học. Bài học được tự động đánh dấu Hoàn thành khi bạn xem đạt từ 85% thời lượng trở lên hoặc chủ động bấm \"Đánh dấu đã hoàn thành\"."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-vid-2",
                            Category = "CourseVideo",
                            CategoryLabel = "Học video & Tiến độ",
                            Question = "Xem lại bài học đã hoàn thành có bị giảm phần trăm tiến độ khóa học không?",
                            Answer = "Không. Khi một bài học đã đạt trạng thái Hoàn thành (Completed), việc bạn tua lại hoặc xem lại nhiều lần sẽ không bao giờ hạ trạng thái ngược về Đang học hay làm giảm tiến độ chung của khóa."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-vid-3",
                            Category = "CourseVideo",
                            CategoryLabel = "Học video & Tiến độ",
                            Question = "Làm sao tải tài liệu đính kèm (PDF/DOCX) của từng bài giảng?",
                            Answer = "Bên dưới khung video trong phòng học, chuyển sang tab \"Tài liệu đính kèm\". Bạn có thể xem trực tiếp file PDF trong tab mới hoặc bấm nút Tải xuống cho từng tài liệu."
                        }
                    ]
                },
                new SupportFaqGroupDto
                {
                    Category = "ExamCertificate",
                    CategoryLabel = "Bài kiểm tra & AI",
                    Items =
                    [
                        new SupportFaqItemDto
                        {
                            Id = "faq-quiz-1",
                            Category = "ExamCertificate",
                            CategoryLabel = "Bài kiểm tra & AI",
                            Question = "Nếu đang làm bài kiểm tra tính giờ mà lỡ tải lại trang (F5) có bị mất đáp án không?",
                            Answer = "Không. English Lab AI tự động lưu tạm các phương án đã chọn, câu đánh dấu xem lại và mốc thời gian vào trình duyệt. Khi quay lại trang bài thi trong thời hạn làm bài, hệ thống sẽ cho phép bạn tiếp tục ngay phần bài đang làm dở."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-quiz-2",
                            Category = "ExamCertificate",
                            CategoryLabel = "Bài kiểm tra & AI",
                            Question = "Tính năng English Lab AI giải thích câu sai hoạt động ra sao?",
                            Answer = "Ngay sau khi nộp bài kiểm tra hoặc phiên ôn luyện, hệ thống chấm điểm phía máy chủ rồi gọi Google Gemini AI phân tích từng câu bạn làm sai theo 3 ý: (1) Vì sao đáp án đã chọn chưa đúng, (2) Vì sao đáp án đúng chính xác và (3) Mẹo ghi nhớ nhanh. Nếu AI tạm bận lúc nộp bài, điểm số vẫn được lưu an toàn và bạn có thể bấm \"Tạo lại giải thích AI\" bất cứ lúc nào."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-quiz-3",
                            Category = "ExamCertificate",
                            CategoryLabel = "Bài kiểm tra & AI",
                            Question = "Ôn luyện theo chủ đề / câu từng làm sai trong mục Thi & Ôn luyện có ảnh hưởng điểm đợt thi chính thức không?",
                            Answer = "Không. Các phiên ôn luyện tự tạo tại mục \"Thi & Ôn luyện\" hoàn toàn độc lập với các đợt thi/đánh giá chính thức (Placement, Midterm, Final) nên bạn có thể luyện tập thoải mái mà không làm ảnh hưởng số lượt thi hay bảng điểm chính thức."
                        }
                    ]
                },
                new SupportFaqGroupDto
                {
                    Category = "Certificate",
                    CategoryLabel = "Chứng chỉ hoàn thành",
                    Items =
                    [
                        new SupportFaqItemDto
                        {
                            Id = "faq-cer-1",
                            Category = "Certificate",
                            CategoryLabel = "Chứng chỉ hoàn thành",
                            Question = "Điều kiện để được cấp chứng chỉ PDF của khóa học là gì?",
                            Answer = "Bạn cần đáp ứng đủ 2 điều kiện: (1) Hoàn thành tỷ lệ phần trăm bài học video tối thiểu theo cấu hình khóa (mặc định 100%) và (2) Đạt tất cả bài kiểm tra bắt buộc của khóa học (nếu có). Bạn có thể xem checklist điều kiện chi tiết tại trang \"Chứng chỉ của tôi\" (/my-certificates)."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-cer-2",
                            Category = "Certificate",
                            CategoryLabel = "Chứng chỉ hoàn thành",
                            Question = "Làm thế nào để tải/in chứng chỉ A4 ngang và xác thực mã QR?",
                            Answer = "Sau khi được cấp chứng chỉ (mã dạng EL-...), bấm \"Xem & In PDF\" để mở trang phôi chứng chỉ công khai và bấm \"In / Tải PDF (A4 ngang)\". Mọi chứng chỉ đều có mã QR trỏ trực tiếp về đường dẫn xác thực công khai mà nhà tuyển dụng hoặc bất kỳ ai cũng có thể quét để kiểm tra tính hợp lệ."
                        },
                        new SupportFaqItemDto
                        {
                            Id = "faq-cer-3",
                            Category = "Certificate",
                            CategoryLabel = "Chứng chỉ hoàn thành",
                            Question = "Tôi đã hoàn thành 100% khóa học nhưng chưa thấy chứng chỉ hiển thị?",
                            Answer = "Hãy vào trang \"Chứng chỉ của tôi\" để kiểm tra xem khóa học có bài kiểm tra bắt buộc chưa đạt hay nút \"Yêu cầu cấp chứng chỉ ngay\" đang sẵn sàng. Nếu đã đủ toàn bộ điều kiện nhưng vẫn chưa nhận được, hãy gửi phiếu hỗ trợ chủ đề Bài thi & Chứng chỉ để Admin kiểm tra."
                        }
                    ]
                }
            ]
        };
    }

    public async Task<StudentSupportTicketListResponse> GetMyTicketsAsync(
        int userId,
        string? status,
        CancellationToken cancellationToken = default)
    {
        var allTickets = await _store.GetAllAsync(cancellationToken);
        var myTickets = allTickets
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.UpdatedAt)
            .ThenByDescending(t => t.CreatedAt)
            .ToList();

        var openCount = myTickets.Count(t =>
            string.Equals(t.Status, SupportTicketStatuses.Open, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(t.Status, SupportTicketStatuses.InProgress, StringComparison.OrdinalIgnoreCase));

        IEnumerable<SupportTicketDto> filtered = myTickets;
        if (!string.IsNullOrWhiteSpace(status) && SupportTicketStatuses.IsValid(status))
        {
            var normalizedStatus = SupportTicketStatuses.Normalize(status);
            filtered = filtered.Where(t => string.Equals(t.Status, normalizedStatus, StringComparison.OrdinalIgnoreCase));
        }

        return new StudentSupportTicketListResponse
        {
            TotalCount = myTickets.Count,
            OpenCount = openCount,
            Items = filtered.ToList()
        };
    }

    public async Task<SupportTicketOperationResult> GetMyTicketByIdAsync(
        int userId,
        string ticketId,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _store.GetByIdAsync(ticketId, cancellationToken);
        if (ticket is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy phiếu hỗ trợ.");
        }

        if (ticket.UserId != userId)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status403Forbidden, ErrorMessage: "Bạn không có quyền xem phiếu hỗ trợ của người dùng khác.");
        }

        return new SupportTicketOperationResult(true, StatusCodes.Status200OK, Ticket: ticket);
    }

    public async Task<SupportTicketOperationResult> CreateTicketAsync(
        int userId,
        CreateSupportTicketRequest request,
        CancellationToken cancellationToken = default)
    {
        var subject = (request.Subject ?? string.Empty).Trim();
        var content = (request.Content ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(subject))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Vui lòng nhập tiêu đề yêu cầu hỗ trợ.");
        }

        if (string.IsNullOrWhiteSpace(content))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Vui lòng nhập nội dung mô tả chi tiết.");
        }

        var user = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == userId)
            .Select(u => new { u.UserId, u.FullName, u.Email })
            .FirstOrDefaultAsync(cancellationToken);

        if (user is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy tài khoản học viên.");
        }

        int? resolvedCourseId = null;
        string? resolvedCourseTitle = null;
        string? resolvedOrderCode = null;

        if (!string.IsNullOrWhiteSpace(request.OrderCode))
        {
            var trimmedOrderCode = request.OrderCode.Trim();
            var matchedOrder = await _dbContext.Orders
                .AsNoTracking()
                .Where(o => o.UserId == userId && o.OrderCode == trimmedOrderCode)
                .Select(o => new { o.OrderCode, o.CourseId, CourseTitle = o.Course.Title })
                .FirstOrDefaultAsync(cancellationToken);

            if (matchedOrder is null)
            {
                return new SupportTicketOperationResult(
                    false,
                    StatusCodes.Status400BadRequest,
                    ErrorMessage: "Mã đơn hàng không thuộc tài khoản của bạn hoặc không tồn tại.");
            }

            resolvedOrderCode = matchedOrder.OrderCode;
            resolvedCourseId = matchedOrder.CourseId;
            resolvedCourseTitle = matchedOrder.CourseTitle;
        }

        if (request.CourseId.HasValue && request.CourseId.Value > 0)
        {
            var course = await _dbContext.Courses
                .AsNoTracking()
                .Where(c => c.CourseId == request.CourseId.Value)
                .Select(c => new { c.CourseId, c.Title })
                .FirstOrDefaultAsync(cancellationToken);

            if (course is null)
            {
                return new SupportTicketOperationResult(
                    false,
                    StatusCodes.Status400BadRequest,
                    ErrorMessage: "Khóa học đã chọn không tồn tại.");
            }

            resolvedCourseId = course.CourseId;
            resolvedCourseTitle = course.Title;
        }

        var now = DateTime.UtcNow;
        var existingCodes = (await _store.GetAllAsync(cancellationToken))
            .Select(t => t.TicketCode)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var ticketCode = GenerateUniqueTicketCode(now, existingCodes);
        var category = SupportTicketCategories.Normalize(request.Category);

        var newTicket = new SupportTicketDto
        {
            Id = Guid.NewGuid().ToString("N"),
            TicketCode = ticketCode,
            UserId = user.UserId,
            StudentName = user.FullName,
            StudentEmail = user.Email,
            Category = category,
            Subject = subject,
            CourseId = resolvedCourseId,
            CourseTitle = resolvedCourseTitle,
            OrderCode = resolvedOrderCode,
            Status = SupportTicketStatuses.Open,
            CreatedAt = now,
            UpdatedAt = now,
            Messages =
            [
                new SupportTicketMessageDto
                {
                    Id = Guid.NewGuid().ToString("N"),
                    SenderRole = "Student",
                    SenderName = user.FullName,
                    Content = content,
                    CreatedAt = now
                }
            ]
        };

        var saved = await _store.CreateAsync(newTicket, cancellationToken);

        // Fail-safe SignalR tới nhóm admins
        try
        {
            await _realtimeNotificationService.NotifyAdminsAsync(new RealtimeNotificationDto
            {
                Id = $"sup-new-{saved.Id}",
                Type = AdminNotificationTypes.SupportTicketCreated,
                Title = $"Phiếu hỗ trợ mới {saved.TicketCode}",
                Description = $"{saved.StudentName} ({SupportTicketCategories.GetLabel(saved.Category)}): {saved.Subject}",
                CourseId = saved.CourseId ?? 0,
                CourseTitle = saved.CourseTitle ?? SupportTicketCategories.GetLabel(saved.Category),
                StudentName = saved.StudentName,
                StudentEmail = saved.StudentEmail,
                OrderCode = saved.OrderCode,
                CreatedAt = saved.CreatedAt,
                TargetUrl = $"/admin/support?ticketId={saved.Id}"
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát thông báo SignalR SUPPORT_TICKET_CREATED cho {TicketCode}.", saved.TicketCode);
        }

        return new SupportTicketOperationResult(true, StatusCodes.Status201Created, Ticket: saved);
    }

    public async Task<SupportTicketOperationResult> ReplyAsStudentAsync(
        int userId,
        string ticketId,
        ReplySupportTicketRequest request,
        CancellationToken cancellationToken = default)
    {
        var content = (request.Content ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(content))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Vui lòng nhập nội dung phản hồi.");
        }

        var existing = await _store.GetByIdAsync(ticketId, cancellationToken);
        if (existing is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy phiếu hỗ trợ.");
        }

        if (existing.UserId != userId)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status403Forbidden, ErrorMessage: "Bạn không có quyền phản hồi phiếu hỗ trợ này.");
        }

        if (string.Equals(existing.Status, SupportTicketStatuses.Closed, StringComparison.OrdinalIgnoreCase))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Phiếu hỗ trợ đã đóng, không thể gửi thêm tin nhắn.");
        }

        var now = DateTime.UtcNow;
        var updated = await _store.UpdateAsync(ticketId, ticket =>
        {
            ticket.Messages.Add(new SupportTicketMessageDto
            {
                Id = Guid.NewGuid().ToString("N"),
                SenderRole = "Student",
                SenderName = ticket.StudentName,
                Content = content,
                CreatedAt = now
            });
            ticket.UpdatedAt = now;
            if (string.Equals(ticket.Status, SupportTicketStatuses.Resolved, StringComparison.OrdinalIgnoreCase))
            {
                ticket.Status = SupportTicketStatuses.InProgress;
            }
        }, cancellationToken);

        if (updated is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy phiếu hỗ trợ.");
        }

        try
        {
            await _realtimeNotificationService.NotifyAdminsAsync(new RealtimeNotificationDto
            {
                Id = $"sup-stu-reply-{updated.Id}-{now.Ticks}",
                Type = AdminNotificationTypes.SupportTicketReplied,
                Title = $"{updated.StudentName} phản hồi phiếu {updated.TicketCode}",
                Description = content.Length > 140 ? $"{content[..140]}..." : content,
                CourseId = updated.CourseId ?? 0,
                CourseTitle = updated.CourseTitle ?? SupportTicketCategories.GetLabel(updated.Category),
                StudentName = updated.StudentName,
                StudentEmail = updated.StudentEmail,
                OrderCode = updated.OrderCode,
                CreatedAt = now,
                TargetUrl = $"/admin/support?ticketId={updated.Id}"
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát thông báo SignalR phản hồi học viên cho {TicketCode}.", updated.TicketCode);
        }

        return new SupportTicketOperationResult(true, StatusCodes.Status200OK, Ticket: updated);
    }

    public async Task<AdminSupportTicketListResponse> GetAdminTicketsAsync(
        string? status,
        string? category,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var allTickets = await _store.GetAllAsync(cancellationToken);

        var kpi = new AdminSupportTicketKpiDto
        {
            TotalCount = allTickets.Count,
            OpenCount = allTickets.Count(t => string.Equals(t.Status, SupportTicketStatuses.Open, StringComparison.OrdinalIgnoreCase)),
            InProgressCount = allTickets.Count(t => string.Equals(t.Status, SupportTicketStatuses.InProgress, StringComparison.OrdinalIgnoreCase)),
            ResolvedCount = allTickets.Count(t => string.Equals(t.Status, SupportTicketStatuses.Resolved, StringComparison.OrdinalIgnoreCase))
        };

        IEnumerable<SupportTicketDto> query = allTickets;

        if (!string.IsNullOrWhiteSpace(status) && SupportTicketStatuses.IsValid(status))
        {
            var normalizedStatus = SupportTicketStatuses.Normalize(status);
            query = query.Where(t => string.Equals(t.Status, normalizedStatus, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(category))
        {
            var trimmedCategory = category.Trim();
            if (SupportTicketCategories.All.Any(c => string.Equals(c, trimmedCategory, StringComparison.OrdinalIgnoreCase)))
            {
                query = query.Where(t => string.Equals(t.Category, trimmedCategory, StringComparison.OrdinalIgnoreCase));
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            query = query.Where(t =>
                t.TicketCode.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                t.Subject.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                t.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                t.StudentEmail.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrWhiteSpace(t.CourseTitle) && t.CourseTitle.Contains(kw, StringComparison.OrdinalIgnoreCase)) ||
                (!string.IsNullOrWhiteSpace(t.OrderCode) && t.OrderCode.Contains(kw, StringComparison.OrdinalIgnoreCase)));
        }

        var items = query
            .OrderByDescending(t => t.UpdatedAt)
            .ThenByDescending(t => t.CreatedAt)
            .ToList();

        return new AdminSupportTicketListResponse
        {
            Kpi = kpi,
            Items = items
        };
    }

    public async Task<SupportTicketOperationResult> ReplyAsAdminAsync(
        int adminId,
        string ticketId,
        AdminReplySupportTicketRequest request,
        CancellationToken cancellationToken = default)
    {
        var content = (request.Content ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(content))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Vui lòng nhập nội dung trả lời.");
        }

        if (!string.IsNullOrWhiteSpace(request.Status) && !SupportTicketStatuses.IsValid(request.Status))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Trạng thái phiếu hỗ trợ không hợp lệ.");
        }

        var adminName = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == adminId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? "Quản trị viên English Lab AI";

        var now = DateTime.UtcNow;
        var updated = await _store.UpdateAsync(ticketId, ticket =>
        {
            ticket.Messages.Add(new SupportTicketMessageDto
            {
                Id = Guid.NewGuid().ToString("N"),
                SenderRole = "Admin",
                SenderName = adminName,
                Content = content,
                CreatedAt = now
            });
            ticket.UpdatedAt = now;

            if (!string.IsNullOrWhiteSpace(request.Status))
            {
                ticket.Status = SupportTicketStatuses.Normalize(request.Status);
            }
            else if (string.Equals(ticket.Status, SupportTicketStatuses.Open, StringComparison.OrdinalIgnoreCase))
            {
                ticket.Status = SupportTicketStatuses.InProgress;
            }
        }, cancellationToken);

        if (updated is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy phiếu hỗ trợ.");
        }

        await _auditLogService.LogAsync(
            adminId,
            action: "ReplySupportTicket",
            objectType: "SupportTicket",
            objectId: updated.CourseId,
            detail: new
            {
                updated.Id,
                updated.TicketCode,
                updated.UserId,
                updated.Status,
                replyLength = content.Length
            },
            cancellationToken: cancellationToken);

        // Fail-safe SignalR tới học viên
        try
        {
            await _realtimeNotificationService.NotifyUserAsync(updated.UserId, new RealtimeNotificationDto
            {
                Id = $"sup-adm-reply-{updated.Id}-{now.Ticks}",
                Type = AdminNotificationTypes.SupportTicketReplied,
                Title = $"Admin đã phản hồi phiếu {updated.TicketCode}",
                Description = content.Length > 140 ? $"{content[..140]}..." : content,
                CourseId = updated.CourseId ?? 0,
                CourseTitle = updated.CourseTitle ?? updated.Subject,
                StudentName = updated.StudentName,
                StudentEmail = updated.StudentEmail,
                OrderCode = updated.OrderCode,
                CreatedAt = now,
                TargetUrl = $"/support?tab=tickets&ticketId={updated.Id}"
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát thông báo SignalR SUPPORT_TICKET_REPLIED cho UserId={UserId}.", updated.UserId);
        }

        // Fail-safe gửi email thông báo phản hồi tới học viên
        try
        {
            await _emailService.SendSupportTicketReplyEmailAsync(
                new SupportTicketReplyEmailData(
                    StudentEmail: updated.StudentEmail,
                    StudentName: updated.StudentName,
                    TicketId: updated.Id,
                    TicketCode: updated.TicketCode,
                    TicketSubject: updated.Subject,
                    ReplyContent: content,
                    AdminName: adminName,
                    TicketStatusLabel: SupportTicketStatuses.GetLabel(updated.Status)),
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể gửi email phản hồi phiếu hỗ trợ {TicketCode} cho {Email}.", updated.TicketCode, updated.StudentEmail);
        }

        return new SupportTicketOperationResult(true, StatusCodes.Status200OK, Ticket: updated);
    }

    public async Task<SupportTicketOperationResult> UpdateStatusAsAdminAsync(
        int adminId,
        string ticketId,
        UpdateSupportTicketStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!SupportTicketStatuses.IsValid(request.Status))
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status400BadRequest, ErrorMessage: "Trạng thái phiếu hỗ trợ không hợp lệ.");
        }

        var nextStatus = SupportTicketStatuses.Normalize(request.Status);
        var now = DateTime.UtcNow;
        string? previousStatus = null;

        var updated = await _store.UpdateAsync(ticketId, ticket =>
        {
            previousStatus = ticket.Status;
            ticket.Status = nextStatus;
            ticket.UpdatedAt = now;
        }, cancellationToken);

        if (updated is null)
        {
            return new SupportTicketOperationResult(false, StatusCodes.Status404NotFound, ErrorMessage: "Không tìm thấy phiếu hỗ trợ.");
        }

        await _auditLogService.LogAsync(
            adminId,
            action: "UpdateSupportTicketStatus",
            objectType: "SupportTicket",
            objectId: updated.CourseId,
            detail: new
            {
                updated.Id,
                updated.TicketCode,
                updated.UserId,
                previousStatus,
                newStatus = updated.Status
            },
            cancellationToken: cancellationToken);

        try
        {
            var statusLabel = SupportTicketStatuses.GetLabel(updated.Status);
            await _realtimeNotificationService.NotifyUserAsync(updated.UserId, new RealtimeNotificationDto
            {
                Id = $"sup-status-{updated.Id}-{now.Ticks}",
                Type = AdminNotificationTypes.SupportTicketStatusUpdated,
                Title = $"Phiếu {updated.TicketCode} chuyển sang \"{statusLabel}\"",
                Description = $"Yêu cầu \"{updated.Subject}\" đã được cập nhật trạng thái sang {statusLabel}.",
                CourseId = updated.CourseId ?? 0,
                CourseTitle = updated.CourseTitle ?? updated.Subject,
                StudentName = updated.StudentName,
                StudentEmail = updated.StudentEmail,
                OrderCode = updated.OrderCode,
                CreatedAt = now,
                TargetUrl = $"/support?tab=tickets&ticketId={updated.Id}"
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát thông báo SignalR cập nhật trạng thái phiếu {TicketCode}.", updated.TicketCode);
        }

        return new SupportTicketOperationResult(true, StatusCodes.Status200OK, Ticket: updated);
    }

    private static string GenerateUniqueTicketCode(DateTime utcNow, HashSet<string> existingCodes)
    {
        var prefix = $"SUP-{utcNow:yyyyMM}-";
        for (var attempt = 0; attempt < 25; attempt++)
        {
            var suffixChars = new char[4];
            for (var i = 0; i < 4; i++)
            {
                suffixChars[i] = TicketCodeAlphabet[RandomNumberGenerator.GetInt32(TicketCodeAlphabet.Length)];
            }

            var candidate = prefix + new string(suffixChars);
            if (!existingCodes.Contains(candidate))
            {
                return candidate;
            }
        }

        return $"{prefix}{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
    }
}
