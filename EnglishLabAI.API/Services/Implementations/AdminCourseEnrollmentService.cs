using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Evaluation;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class AdminCourseEnrollmentService : IAdminCourseEnrollmentService
{
    private static readonly HashSet<string> AllowedStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Active",
        "Pending",
        "Revoked",
        "Expired"
    };

    private static readonly HashSet<string> AllowedAudiences = new(StringComparer.OrdinalIgnoreCase)
    {
        CourseAnnouncementAudiences.AllActive,
        CourseAnnouncementAudiences.Under50Percent,
        CourseAnnouncementAudiences.Completed
    };

    private readonly ApplicationDbContext _dbContext;
    private readonly IEmailService _emailService;
    private readonly ICourseAnnouncementStore _announcementStore;
    private readonly IAuditLogService _auditLogService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly IAcademicEvaluationService _academicEvaluationService;
    private readonly ICourseGradingConfigStore _gradingConfigStore;
    private readonly ILogger<AdminCourseEnrollmentService> _logger;

    public AdminCourseEnrollmentService(
        ApplicationDbContext dbContext,
        IEmailService emailService,
        ICourseAnnouncementStore announcementStore,
        IAuditLogService auditLogService,
        IRealtimeNotificationService realtimeNotificationService,
        IAcademicEvaluationService academicEvaluationService,
        ICourseGradingConfigStore gradingConfigStore,
        ILogger<AdminCourseEnrollmentService> logger)
    {
        _dbContext = dbContext;
        _emailService = emailService;
        _announcementStore = announcementStore;
        _auditLogService = auditLogService;
        _realtimeNotificationService = realtimeNotificationService;
        _academicEvaluationService = academicEvaluationService;
        _gradingConfigStore = gradingConfigStore;
        _logger = logger;
    }

    public async Task<QuizServiceResult<AdminCourseEnrollmentListResponse>> GetCourseEnrollmentsAsync(
        int courseId,
        string? status,
        string? progressFilter,
        string? gradeFilter,
        string? search,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId)
            .Select(c => new { c.CourseId, c.Title })
            .FirstOrDefaultAsync(cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<AdminCourseEnrollmentListResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize <= 0 ? 15 : pageSize, 1, 100);

        var allItems = await LoadAllEnrollmentSnapshotsAsync(courseId, cancellationToken);

        var totalEnrolled = allItems.Count;
        var activeItems = allItems
            .Where(x => string.Equals(x.EnrollmentStatus, "Active", StringComparison.OrdinalIgnoreCase))
            .ToList();
        var activeCount = activeItems.Count;
        var completedCount = activeItems.Count(x => x.ProgressPercent >= 100m);
        var under50ActiveCount = activeItems.Count(x => x.ProgressPercent < 50m);
        var revokedOrInactiveCount = totalEnrolled - activeCount;
        var avgProgress = activeCount > 0
            ? Math.Round(activeItems.Average(x => x.ProgressPercent), 1, MidpointRounding.AwayFromZero)
            : 0m;

        var graduatedCount = activeItems.Count(x => x.Evaluation?.IsGraduated == true);
        var gradeACount = activeItems.Count(x => x.Evaluation?.IsGraduated == true && x.Evaluation.GradeLetter == "A");
        var gradeBCount = activeItems.Count(x => x.Evaluation?.IsGraduated == true && x.Evaluation.GradeLetter == "B");
        var gradeCCount = activeItems.Count(x => x.Evaluation?.IsGraduated == true && x.Evaluation.GradeLetter == "C");
        var gradeDCount = activeItems.Count(x => x.Evaluation?.IsGraduated == true && x.Evaluation.GradeLetter == "D");
        var notPassedCount = activeItems.Count(x => x.Evaluation is not null && !x.Evaluation.IsGraduated);
        var activeEvaluated = activeItems.Where(x => x.Evaluation is not null).ToList();
        var averageFinalScore = activeEvaluated.Count > 0
            ? Math.Round(activeEvaluated.Average(x => x.Evaluation!.FinalScore), 1, MidpointRounding.AwayFromZero)
            : 0m;
        var (courseGradingCfg, _) = await _gradingConfigStore.GetForCourseAsync(courseId, cancellationToken);
        var courseScale = GradingScales.Normalize(courseGradingCfg.GradingScale);
        var scaledAverageScore = GradingScales.ConvertFromPercent(averageFinalScore, courseScale);
        var formattedAverageScore = GradingScales.FormatScaledScore(scaledAverageScore, courseScale);

        IEnumerable<AdminCourseEnrollmentItemResponse> filtered = allItems;

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim();
            filtered = filtered.Where(x => string.Equals(x.EnrollmentStatus, normalizedStatus, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(progressFilter))
        {
            var normalizedProgress = progressFilter.Trim().ToUpperInvariant();
            filtered = normalizedProgress switch
            {
                "NOT_STARTED" => filtered.Where(x => x.ProgressPercent <= 0m),
                "IN_PROGRESS" => filtered.Where(x => x.ProgressPercent > 0m && x.ProgressPercent < 100m),
                "COMPLETED" => filtered.Where(x => x.ProgressPercent >= 100m),
                _ => filtered
            };
        }

        if (!string.IsNullOrWhiteSpace(gradeFilter))
        {
            var normalizedGrade = gradeFilter.Trim().ToUpperInvariant();
            filtered = normalizedGrade switch
            {
                "A" or "B" or "C" or "D" => filtered.Where(x =>
                    x.Evaluation?.IsGraduated == true &&
                    string.Equals(x.Evaluation.GradeLetter, normalizedGrade, StringComparison.OrdinalIgnoreCase)),
                "F" or "NOT_PASSED" => filtered.Where(x =>
                    x.Evaluation is not null &&
                    string.Equals(x.Evaluation.GraduationStatus, GraduationStatuses.NotPassed, StringComparison.OrdinalIgnoreCase)),
                "GRADUATED" => filtered.Where(x => x.Evaluation?.IsGraduated == true),
                "IN_PROGRESS" => filtered.Where(x =>
                    x.Evaluation is not null &&
                    string.Equals(x.Evaluation.GraduationStatus, GraduationStatuses.InProgress, StringComparison.OrdinalIgnoreCase)),
                _ => filtered
            };
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim();
            filtered = filtered.Where(x =>
                x.StudentName.Contains(keyword, StringComparison.OrdinalIgnoreCase) ||
                x.StudentEmail.Contains(keyword, StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrWhiteSpace(x.OrderCode) && x.OrderCode.Contains(keyword, StringComparison.OrdinalIgnoreCase)));
        }

        var filteredList = filtered.ToList();
        var totalFiltered = filteredList.Count;
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalFiltered / (double)safePageSize));
        var clampedPage = Math.Min(safePage, totalPages);

        var pagedItems = filteredList
            .Skip((clampedPage - 1) * safePageSize)
            .Take(safePageSize)
            .ToList();

        return QuizServiceResult<AdminCourseEnrollmentListResponse>.Ok(new AdminCourseEnrollmentListResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            Kpi = new AdminCourseEnrollmentKpiResponse
            {
                TotalEnrolled = totalEnrolled,
                ActiveCount = activeCount,
                CompletedCount = completedCount,
                RevokedOrInactiveCount = revokedOrInactiveCount,
                AverageProgressPercent = avgProgress,
                Under50ActiveCount = under50ActiveCount,
                GraduatedCount = graduatedCount,
                GradeACount = gradeACount,
                GradeBCount = gradeBCount,
                GradeCCount = gradeCCount,
                GradeDCount = gradeDCount,
                NotPassedCount = notPassedCount,
                AverageFinalScore = averageFinalScore,
                GradingScale = courseScale,
                GradingScaleLabel = GradingScales.GetLabel(courseScale),
                FormattedAverageFinalScore = formattedAverageScore
            },
            Page = clampedPage,
            PageSize = safePageSize,
            TotalFilteredCount = totalFiltered,
            TotalPages = totalPages,
            Items = pagedItems
        });
    }

    public async Task<QuizServiceResult<AdminUpdateEnrollmentStatusResponse>> UpdateEnrollmentStatusAsync(
        int enrollmentId,
        AdminUpdateEnrollmentStatusRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var canonicalStatus = AllowedStatuses.FirstOrDefault(s =>
            string.Equals(s, request.Status?.Trim(), StringComparison.OrdinalIgnoreCase));

        if (canonicalStatus is null)
        {
            return QuizServiceResult<AdminUpdateEnrollmentStatusResponse>.BadRequest(
                "Trạng thái quyền học không hợp lệ. Chỉ chấp nhận: Active, Pending, Revoked, Expired.");
        }

        var enrollment = await _dbContext.Enrollments
            .Include(e => e.User)
            .Include(e => e.Course)
            .FirstOrDefaultAsync(e => e.EnrollmentId == enrollmentId, cancellationToken);

        if (enrollment is null)
        {
            return QuizServiceResult<AdminUpdateEnrollmentStatusResponse>.NotFound("Không tìm thấy bản ghi đăng ký khóa học.");
        }

        var previousStatus = enrollment.Status;
        var now = DateTime.UtcNow;

        enrollment.Status = canonicalStatus;
        if (string.Equals(canonicalStatus, "Active", StringComparison.OrdinalIgnoreCase) && !enrollment.ActivatedAt.HasValue)
        {
            enrollment.ActivatedAt = now;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminUserId,
            "UpdateEnrollmentStatus",
            "Enrollment",
            enrollment.EnrollmentId,
            new
            {
                enrollment.EnrollmentId,
                enrollment.CourseId,
                CourseTitle = enrollment.Course.Title,
                enrollment.UserId,
                StudentEmail = enrollment.User.Email,
                PreviousStatus = previousStatus,
                NewStatus = canonicalStatus,
                Reason = string.IsNullOrWhiteSpace(request.Reason) ? null : request.Reason.Trim()
            },
            cancellationToken);

        if (string.Equals(canonicalStatus, "Active", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(previousStatus, "Active", StringComparison.OrdinalIgnoreCase))
        {
            await _realtimeNotificationService.NotifyUserAsync(
                enrollment.UserId,
                new RealtimeNotificationDto
                {
                    Id = $"usr-enr-reactivate-{enrollment.EnrollmentId}-{now.Ticks}",
                    Type = AdminNotificationTypes.EnrollmentActivated,
                    Title = "Quyền học khóa học đã được kích hoạt",
                    Description = $"Bạn đã có quyền truy cập khóa học \"{enrollment.Course.Title}\".",
                    CourseId = enrollment.CourseId,
                    CourseTitle = enrollment.Course.Title,
                    StudentName = enrollment.User.FullName,
                    StudentEmail = enrollment.User.Email,
                    CreatedAt = now,
                    TargetUrl = $"/learn/{enrollment.CourseId}"
                },
                cancellationToken);
        }

        var statusLabel = canonicalStatus switch
        {
            "Active" => "Đã kích hoạt lại quyền học",
            "Revoked" => "Đã thu hồi quyền học",
            "Expired" => "Đã chuyển quyền học sang Hết hạn",
            _ => "Đã chuyển quyền học sang Chờ kích hoạt"
        };

        return QuizServiceResult<AdminUpdateEnrollmentStatusResponse>.Ok(new AdminUpdateEnrollmentStatusResponse
        {
            EnrollmentId = enrollment.EnrollmentId,
            EnrollmentStatus = enrollment.Status,
            ActivatedAt = enrollment.ActivatedAt,
            Message = $"{statusLabel} cho học viên {enrollment.User.FullName}."
        });
    }

    public async Task<QuizServiceResult<AdminResendEnrollmentEmailResponse>> ResendEnrollmentEmailAsync(
        int enrollmentId,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var enrollment = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.User)
            .Include(e => e.Course)
            .Include(e => e.Order)
            .FirstOrDefaultAsync(e => e.EnrollmentId == enrollmentId, cancellationToken);

        if (enrollment is null)
        {
            return QuizServiceResult<AdminResendEnrollmentEmailResponse>.NotFound("Không tìm thấy bản ghi đăng ký khóa học.");
        }

        var sendResult = await _emailService.SendCourseEnrolledEmailAsync(
            new CourseEnrolledEmailData(
                StudentEmail: enrollment.User.Email,
                StudentName: enrollment.User.FullName,
                CourseId: enrollment.CourseId,
                CourseTitle: enrollment.Course.Title,
                OrderCode: enrollment.Order?.OrderCode ?? $"ENR-{enrollment.EnrollmentId}",
                Amount: enrollment.Order?.TotalAmount ?? enrollment.Course.Price,
                ActivatedAtUtc: enrollment.ActivatedAt ?? enrollment.CreatedAt),
            cancellationToken);

        await _auditLogService.LogAsync(
            adminUserId,
            "ResendEnrollmentEmail",
            "Enrollment",
            enrollment.EnrollmentId,
            new
            {
                enrollment.EnrollmentId,
                enrollment.CourseId,
                enrollment.UserId,
                RecipientEmail = enrollment.User.Email,
                sendResult.Succeeded,
                sendResult.UsedDevFallback,
                sendResult.ErrorMessage
            },
            cancellationToken);

        var message = sendResult.Succeeded
            ? $"Đã gửi lại email xác nhận đăng ký khóa học tới {enrollment.User.Email}."
            : (sendResult.ErrorMessage ?? $"Không thể gửi lại email tới {enrollment.User.Email}. Vui lòng kiểm tra cấu hình SMTP.");

        return QuizServiceResult<AdminResendEnrollmentEmailResponse>.Ok(new AdminResendEnrollmentEmailResponse
        {
            Succeeded = sendResult.Succeeded,
            UsedDevFallback = sendResult.UsedDevFallback,
            RecipientEmail = enrollment.User.Email,
            Message = message
        });
    }

    public async Task<QuizServiceResult<List<AdminCourseAnnouncementItemResponse>>> GetCourseAnnouncementsAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var exists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!exists)
        {
            return QuizServiceResult<List<AdminCourseAnnouncementItemResponse>>.NotFound("Không tìm thấy khóa học.");
        }

        var items = await _announcementStore.GetByCourseIdAsync(courseId, cancellationToken);
        return QuizServiceResult<List<AdminCourseAnnouncementItemResponse>>.Ok(items);
    }

    public async Task<QuizServiceResult<AdminSendCourseAnnouncementResponse>> SendCourseAnnouncementAsync(
        int courseId,
        AdminCreateCourseAnnouncementRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId)
            .Select(c => new { c.CourseId, c.Title })
            .FirstOrDefaultAsync(cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<AdminSendCourseAnnouncementResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var title = request.Title?.Trim() ?? string.Empty;
        var messageBody = request.Message?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(messageBody))
        {
            return QuizServiceResult<AdminSendCourseAnnouncementResponse>.BadRequest(
                "Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.");
        }

        var canonicalAudience = AllowedAudiences.FirstOrDefault(a =>
            string.Equals(a, request.Audience?.Trim(), StringComparison.OrdinalIgnoreCase));

        if (canonicalAudience is null)
        {
            return QuizServiceResult<AdminSendCourseAnnouncementResponse>.BadRequest(
                "Nhóm đối tượng nhận thông báo không hợp lệ.");
        }

        var adminName = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == adminUserId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? "Quản trị viên English Lab AI";

        var allItems = await LoadAllEnrollmentSnapshotsAsync(courseId, cancellationToken);
        var activeStudents = allItems
            .Where(x => string.Equals(x.EnrollmentStatus, "Active", StringComparison.OrdinalIgnoreCase))
            .ToList();

        var recipients = canonicalAudience switch
        {
            CourseAnnouncementAudiences.Under50Percent => activeStudents.Where(x => x.ProgressPercent < 50m).ToList(),
            CourseAnnouncementAudiences.Completed => activeStudents.Where(x => x.ProgressPercent >= 100m).ToList(),
            _ => activeStudents
        };

        if (recipients.Count == 0)
        {
            return QuizServiceResult<AdminSendCourseAnnouncementResponse>.BadRequest(
                "Không có học viên nào khớp với đối tượng nhận đã chọn.");
        }

        var sentSuccessCount = 0;
        var failedCount = 0;

        foreach (var student in recipients)
        {
            try
            {
                var result = await _emailService.SendCourseAnnouncementEmailAsync(
                    new CourseAnnouncementEmailData(
                        StudentEmail: student.StudentEmail,
                        StudentName: student.StudentName,
                        CourseId: course.CourseId,
                        CourseTitle: course.Title,
                        AnnouncementTitle: title,
                        AnnouncementMessage: messageBody,
                        SenderName: adminName),
                    cancellationToken);

                if (result.Succeeded)
                {
                    sentSuccessCount++;
                }
                else
                {
                    failedCount++;
                }
            }
            catch (Exception ex)
            {
                failedCount++;
                _logger.LogWarning(
                    ex,
                    "Lỗi khi gửi thông báo khóa học #{CourseId} tới {Email}.",
                    courseId,
                    student.StudentEmail);
            }
        }

        var record = await _announcementStore.AddAsync(
            new AdminCourseAnnouncementItemResponse
            {
                Id = $"ann-{Guid.NewGuid():N}",
                CourseId = course.CourseId,
                Title = title,
                Message = messageBody,
                Audience = canonicalAudience,
                RecipientCount = recipients.Count,
                SentSuccessCount = sentSuccessCount,
                SentBy = adminName,
                SentAt = DateTime.UtcNow
            },
            cancellationToken);

        await _realtimeNotificationService.NotifyUsersAsync(
            recipients.Select(r => r.UserId),
            new RealtimeNotificationDto
            {
                Id = record.Id,
                Type = AdminNotificationTypes.CourseAnnouncement,
                Title = $"Thông báo từ khóa {course.Title}",
                Description = title,
                CourseId = course.CourseId,
                CourseTitle = course.Title,
                StudentName = adminName,
                StudentEmail = string.Empty,
                CreatedAt = DateTime.SpecifyKind(record.SentAt, DateTimeKind.Utc),
                TargetUrl = $"/learn/{course.CourseId}"
            },
            cancellationToken);

        await _auditLogService.LogAsync(
            adminUserId,
            "SendCourseAnnouncement",
            "Course",
            course.CourseId,
            new
            {
                AnnouncementId = record.Id,
                course.CourseId,
                CourseTitle = course.Title,
                record.Title,
                record.Audience,
                record.RecipientCount,
                record.SentSuccessCount,
                FailedCount = failedCount
            },
            cancellationToken);

        var summaryMessage = failedCount == 0
            ? $"Đã gửi thông báo thành công tới {sentSuccessCount}/{recipients.Count} học viên."
            : sentSuccessCount > 0
                ? $"Đã gửi thành công tới {sentSuccessCount}/{recipients.Count} học viên ({failedCount} email chưa gửi được)."
                : $"Đã lưu lịch sử thông báo cho {recipients.Count} học viên, nhưng chưa gửi được email thực tế (vui lòng kiểm tra cấu hình SMTP).";

        return QuizServiceResult<AdminSendCourseAnnouncementResponse>.Ok(new AdminSendCourseAnnouncementResponse
        {
            Announcement = record,
            FailedCount = failedCount,
            Message = summaryMessage
        });
    }

    private async Task<List<AdminCourseEnrollmentItemResponse>> LoadAllEnrollmentSnapshotsAsync(
        int courseId,
        CancellationToken cancellationToken)
    {
        var activeLessonIds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.IsCountedForProgress && l.Section.IsActive && l.Section.CourseId == courseId)
            .Select(l => l.LessonId)
            .ToListAsync(cancellationToken);

        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.CourseId == courseId)
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .Select(e => new
            {
                e.EnrollmentId,
                e.UserId,
                StudentName = e.User.FullName,
                StudentEmail = e.User.Email,
                OrderCode = e.Order != null ? e.Order.OrderCode : null,
                OrderStatus = e.Order != null ? e.Order.Status : null,
                EnrollmentStatus = e.Status,
                e.ActivatedAt,
                e.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var userIds = enrollments.Select(e => e.UserId).Distinct().ToList();

        var progresses = userIds.Count == 0
            ? []
            : await _dbContext.LearningProgresses
                .AsNoTracking()
                .Where(lp => userIds.Contains(lp.UserId) &&
                             lp.Lesson.Section.CourseId == courseId &&
                             lp.Lesson.IsCountedForProgress)
                .Select(lp => new
                {
                    lp.UserId,
                    lp.LessonId,
                    lp.Status,
                    lp.UpdatedAt,
                    lp.CompletedAt,
                    lp.FirstAccessedAt
                })
                .ToListAsync(cancellationToken);

        var progressByUser = progresses
            .GroupBy(p => p.UserId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var evaluationsByUser = userIds.Count == 0
            ? new Dictionary<int, AcademicEvaluationSummaryDto>()
            : await _academicEvaluationService.EvaluateForCourseStudentsAsync(courseId, userIds, cancellationToken);

        var result = new List<AdminCourseEnrollmentItemResponse>(enrollments.Count);

        foreach (var item in enrollments)
        {
            progressByUser.TryGetValue(item.UserId, out var userProgresses);
            userProgresses ??= [];

            int totalLessons;
            int completedLessons;
            if (userProgresses.Count > 0)
            {
                var trackedIds = userProgresses.Select(p => p.LessonId).Union(activeLessonIds).Distinct().ToHashSet();
                totalLessons = trackedIds.Count;
                completedLessons = userProgresses
                    .Where(p => trackedIds.Contains(p.LessonId) &&
                                string.Equals(p.Status, "Completed", StringComparison.OrdinalIgnoreCase))
                    .Select(p => p.LessonId)
                    .Distinct()
                    .Count();
            }
            else
            {
                totalLessons = activeLessonIds.Count;
                completedLessons = 0;
            }

            var progressPercent = totalLessons > 0
                ? Math.Round((decimal)completedLessons * 100m / totalLessons, 1, MidpointRounding.AwayFromZero)
                : 0m;

            DateTime? lastAccessedAt = null;
            foreach (var p in userProgresses)
            {
                var candidate = p.CompletedAt ?? p.UpdatedAt;
                if (p.UpdatedAt > candidate)
                {
                    candidate = p.UpdatedAt;
                }

                if (p.FirstAccessedAt.HasValue && p.FirstAccessedAt.Value > candidate)
                {
                    candidate = p.FirstAccessedAt.Value;
                }

                if (!lastAccessedAt.HasValue || candidate > lastAccessedAt.Value)
                {
                    lastAccessedAt = candidate;
                }
            }

            result.Add(new AdminCourseEnrollmentItemResponse
            {
                EnrollmentId = item.EnrollmentId,
                UserId = item.UserId,
                StudentName = item.StudentName,
                StudentEmail = item.StudentEmail,
                OrderCode = item.OrderCode,
                OrderStatus = item.OrderStatus,
                EnrollmentStatus = item.EnrollmentStatus,
                ActivatedAt = item.ActivatedAt,
                CreatedAt = item.CreatedAt,
                CompletedLessons = completedLessons,
                TotalLessons = totalLessons,
                ProgressPercent = progressPercent,
                LastAccessedAt = lastAccessedAt,
                Evaluation = evaluationsByUser.GetValueOrDefault(item.UserId)
            });
        }

        return result;
    }
}
