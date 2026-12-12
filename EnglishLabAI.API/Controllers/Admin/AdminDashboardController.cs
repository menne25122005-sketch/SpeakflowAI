using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Dashboard;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/dashboard")]
public class AdminDashboardController : ControllerBase
{
    private readonly ApplicationDbContext _dbContext;

    public AdminDashboardController(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminDashboardResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetSummary(CancellationToken cancellationToken)
    {
        var utcNow = DateTime.UtcNow;

        var activeEnrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .Select(e => new { e.UserId, e.CourseId })
            .ToListAsync(cancellationToken);

        var validCertificatePairs = (await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.Status == "Valid")
            .Select(c => new { c.UserId, c.CourseId })
            .ToListAsync(cancellationToken))
            .Select(c => (c.UserId, c.CourseId))
            .ToHashSet();

        var requiredProgressByPair = (await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.Lesson.IsCountedForProgress)
            .GroupBy(lp => new { lp.UserId, lp.Lesson.Section.CourseId })
            .Select(g => new
            {
                g.Key.UserId,
                g.Key.CourseId,
                Total = g.Count(),
                Completed = g.Count(x => x.Status == "Completed")
            })
            .ToListAsync(cancellationToken))
            .ToDictionary(x => (x.UserId, x.CourseId), x => (x.Total, x.Completed));

        var completedCount = 0;
        foreach (var enrollment in activeEnrollments)
        {
            var key = (enrollment.UserId, enrollment.CourseId);
            if (validCertificatePairs.Contains(key))
            {
                completedCount++;
                continue;
            }

            if (requiredProgressByPair.TryGetValue(key, out var prog) &&
                prog.Total > 0 &&
                prog.Completed >= prog.Total)
            {
                completedCount++;
            }
        }

        var enrolledCount = activeEnrollments.Count;
        var inProgressCount = Math.Max(0, enrolledCount - completedCount);

        var response = new AdminDashboardResponse
        {
            TotalStudents = await _dbContext.Users
                .AsNoTracking()
                .CountAsync(u => u.Role == "Student", cancellationToken),

            ActiveStudents = await _dbContext.Users
                .AsNoTracking()
                .CountAsync(u => u.Role == "Student" && u.Status == "Active", cancellationToken),

            LockedStudents = await _dbContext.Users
                .AsNoTracking()
                .CountAsync(u => u.Role == "Student" && u.Status == "Locked", cancellationToken),

            TotalCourses = await _dbContext.Courses
                .AsNoTracking()
                .CountAsync(cancellationToken),

            PublishedCourses = await _dbContext.Courses
                .AsNoTracking()
                .CountAsync(c => c.Status == "Published", cancellationToken),

            TotalOrders = await _dbContext.Orders
                .AsNoTracking()
                .CountAsync(cancellationToken),

            PaidOrders = await _dbContext.Orders
                .AsNoTracking()
                .CountAsync(o => o.Status == "Paid", cancellationToken),

            TotalRevenue = await _dbContext.Orders
                .AsNoTracking()
                .Where(o => o.Status == "Paid")
                .SumAsync(o => (decimal?)o.TotalAmount, cancellationToken) ?? 0m,

            EnrolledCount = enrolledCount,
            InProgressCount = inProgressCount,
            CompletedCount = completedCount,

            PendingAiDrafts = await _dbContext.AIQuestionDrafts
                .AsNoTracking()
                .CountAsync(d => d.ReviewStatus == "Pending", cancellationToken),

            TotalCertificates = await _dbContext.Certificates
                .AsNoTracking()
                .CountAsync(c => c.Status == "Valid", cancellationToken),

            RecentAuditLogs = await _dbContext.AuditLogs
                .AsNoTracking()
                .OrderByDescending(l => l.CreatedAt)
                .Take(8)
                .Select(l => new RecentAuditLogItemDto
                {
                    LogId = l.LogId,
                    AdminName = l.Admin.FullName,
                    Action = l.Action,
                    ObjectType = l.ObjectType,
                    ObjectId = l.ObjectId,
                    CreatedAt = l.CreatedAt
                })
                .ToListAsync(cancellationToken)
        };

        return Ok(response);
    }

    [HttpGet("reports")]
    [ProducesResponseType(typeof(AdminReportsResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetReports(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] int? courseId,
        CancellationToken cancellationToken)
    {
        var utcNow = DateTime.UtcNow;
        DateTime? fromUtc = fromDate.HasValue
            ? DateTime.SpecifyKind(fromDate.Value.Date, DateTimeKind.Utc)
            : null;
        DateTime? toExclusiveUtc = toDate.HasValue
            ? DateTime.SpecifyKind(toDate.Value.Date.AddDays(1), DateTimeKind.Utc)
            : null;

        var coursesQuery = _dbContext.Courses.AsNoTracking().AsQueryable();
        if (courseId.HasValue)
        {
            coursesQuery = coursesQuery.Where(c => c.CourseId == courseId.Value);
        }

        var courses = await coursesQuery
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new { c.CourseId, c.Title, c.Level, c.Status, c.Price })
            .ToListAsync(cancellationToken);

        var courseIds = courses.Select(c => c.CourseId).ToList();

        // 1. Orders trong phạm vi lọc
        var ordersQuery = _dbContext.Orders
            .AsNoTracking()
            .Where(o => courseIds.Contains(o.CourseId));

        if (fromUtc.HasValue)
        {
            ordersQuery = ordersQuery.Where(o => o.CreatedAt >= fromUtc.Value);
        }
        if (toExclusiveUtc.HasValue)
        {
            ordersQuery = ordersQuery.Where(o => o.CreatedAt < toExclusiveUtc.Value);
        }

        var orders = await ordersQuery
            .Select(o => new { o.OrderId, o.CourseId, o.TotalAmount, o.Status, o.CreatedAt, o.PaidAt })
            .ToListAsync(cancellationToken);

        var paidOrdersList = orders.Where(o => o.Status == "Paid").ToList();

        // Quyết định nhóm theo ngày hay theo tháng (> 90 ngày -> tháng)
        var groupByMonth = false;
        if (fromUtc.HasValue && toExclusiveUtc.HasValue && (toExclusiveUtc.Value - fromUtc.Value).TotalDays > 90)
        {
            groupByMonth = true;
        }
        else if (!fromUtc.HasValue && paidOrdersList.Count > 1)
        {
            var minDt = paidOrdersList.Min(o => o.PaidAt ?? o.CreatedAt);
            var maxDt = paidOrdersList.Max(o => o.PaidAt ?? o.CreatedAt);
            if ((maxDt - minDt).TotalDays > 90)
            {
                groupByMonth = true;
            }
        }

        var revenueByPeriod = paidOrdersList
            .GroupBy(o =>
            {
                var dt = o.PaidAt ?? o.CreatedAt;
                return groupByMonth ? dt.ToString("yyyy-MM") : dt.ToString("yyyy-MM-dd");
            })
            .OrderBy(g => g.Key)
            .Select(g => new RevenueByPeriodDto
            {
                PeriodKey = g.Key,
                PeriodLabel = groupByMonth
                    ? $"{g.Key[5..7]}/{g.Key[..4]}"
                    : $"{g.Key[8..10]}/{g.Key[5..7]}/{g.Key[..4]}",
                PaidOrderCount = g.Count(),
                Revenue = g.Sum(x => x.TotalAmount)
            })
            .ToList();

        var totalOrdersCount = orders.Count;
        var statusList = new[] { "Paid", "Pending", "Failed", "Cancelled" };
        var orderStatusBreakdown = statusList.Select(st =>
        {
            var matched = orders.Where(o => o.Status == st).ToList();
            return new OrderStatusBreakdownDto
            {
                Status = st,
                Count = matched.Count,
                TotalAmount = matched.Sum(x => x.TotalAmount),
                Percentage = totalOrdersCount > 0
                    ? Math.Round(matched.Count * 100m / totalOrdersCount, 1)
                    : 0m
            };
        }).ToList();

        // 2. Enrollments & Completion trong phạm vi lọc
        var enrollmentsQuery = _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => courseIds.Contains(e.CourseId) &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow));

        if (fromUtc.HasValue)
        {
            enrollmentsQuery = enrollmentsQuery.Where(e => (e.ActivatedAt ?? e.CreatedAt) >= fromUtc.Value);
        }
        if (toExclusiveUtc.HasValue)
        {
            enrollmentsQuery = enrollmentsQuery.Where(e => (e.ActivatedAt ?? e.CreatedAt) < toExclusiveUtc.Value);
        }

        var enrollments = await enrollmentsQuery
            .Select(e => new { e.UserId, e.CourseId })
            .ToListAsync(cancellationToken);

        var validCertPairs = (await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => courseIds.Contains(c.CourseId) && c.Status == "Valid")
            .Select(c => new { c.CourseId, c.UserId })
            .ToListAsync(cancellationToken))
            .Select(c => (c.CourseId, c.UserId))
            .ToHashSet();

        var progressByPair = (await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => courseIds.Contains(lp.Lesson.Section.CourseId) && lp.Lesson.IsCountedForProgress)
            .GroupBy(lp => new { lp.Lesson.Section.CourseId, lp.UserId })
            .Select(g => new
            {
                g.Key.CourseId,
                g.Key.UserId,
                Total = g.Count(),
                Completed = g.Count(x => x.Status == "Completed")
            })
            .ToListAsync(cancellationToken))
            .ToDictionary(x => (x.CourseId, x.UserId), x => (x.Total, x.Completed));

        // 3. Quiz Attempts trong phạm vi lọc
        var attemptsQuery = _dbContext.QuizAttempts
            .AsNoTracking()
            .Where(a => courseIds.Contains(a.Quiz.CourseId) && a.Status == "Submitted");

        if (fromUtc.HasValue)
        {
            attemptsQuery = attemptsQuery.Where(a => (a.SubmittedAt ?? a.StartedAt) >= fromUtc.Value);
        }
        if (toExclusiveUtc.HasValue)
        {
            attemptsQuery = attemptsQuery.Where(a => (a.SubmittedAt ?? a.StartedAt) < toExclusiveUtc.Value);
        }

        var attempts = await attemptsQuery
            .Select(a => new { a.Quiz.CourseId, a.ScorePercent, a.ResultStatus })
            .ToListAsync(cancellationToken);

        // 4. Tổng hợp theo từng khóa học
        var courseReports = courses.Select(course =>
        {
            var cPaidOrders = paidOrdersList.Where(o => o.CourseId == course.CourseId).ToList();
            var cEnrollments = enrollments.Where(e => e.CourseId == course.CourseId).ToList();

            var cCompleted = 0;
            foreach (var en in cEnrollments)
            {
                var key = (en.CourseId, en.UserId);
                if (validCertPairs.Contains(key))
                {
                    cCompleted++;
                    continue;
                }

                if (progressByPair.TryGetValue(key, out var prog) && prog.Total > 0 && prog.Completed >= prog.Total)
                {
                    cCompleted++;
                }
            }

            var cEnrolled = cEnrollments.Count;
            var cInProgress = Math.Max(0, cEnrolled - cCompleted);
            var cAttempts = attempts.Where(a => a.CourseId == course.CourseId).ToList();
            var cPassedAttempts = cAttempts.Count(a => a.ResultStatus == "Passed");

            return new CourseReportItemDto
            {
                CourseId = course.CourseId,
                CourseTitle = course.Title,
                Level = course.Level,
                Status = course.Status,
                Price = course.Price,
                PaidOrders = cPaidOrders.Count,
                Revenue = cPaidOrders.Sum(o => o.TotalAmount),
                EnrolledCount = cEnrolled,
                InProgressCount = cInProgress,
                CompletedCount = cCompleted,
                CompletionRatePercent = cEnrolled > 0 ? Math.Round(cCompleted * 100m / cEnrolled, 1) : 0m,
                QuizAttemptCount = cAttempts.Count,
                AverageQuizScorePercent = cAttempts.Count > 0
                    ? Math.Round(cAttempts.Average(a => a.ScorePercent), 1)
                    : 0m,
                QuizPassRatePercent = cAttempts.Count > 0
                    ? Math.Round(cPassedAttempts * 100m / cAttempts.Count, 1)
                    : 0m
            };
        }).ToList();

        var totalEnrolled = courseReports.Sum(c => c.EnrolledCount);
        var totalCompleted = courseReports.Sum(c => c.CompletedCount);
        var totalInProgress = Math.Max(0, totalEnrolled - totalCompleted);
        var totalQuizAttempts = attempts.Count;
        var totalPassedAttempts = attempts.Count(a => a.ResultStatus == "Passed");

        return Ok(new AdminReportsResponse
        {
            FromDate = fromDate?.Date,
            ToDate = toDate?.Date,
            CourseId = courseId,
            GroupBy = groupByMonth ? "month" : "day",
            TotalPaidRevenue = paidOrdersList.Sum(o => o.TotalAmount),
            TotalOrders = totalOrdersCount,
            PaidOrders = paidOrdersList.Count,
            PendingOrders = orders.Count(o => o.Status == "Pending"),
            FailedOrders = orders.Count(o => o.Status == "Failed"),
            CancelledOrders = orders.Count(o => o.Status == "Cancelled"),
            TotalEnrolled = totalEnrolled,
            TotalInProgress = totalInProgress,
            TotalCompleted = totalCompleted,
            OverallCompletionRatePercent = totalEnrolled > 0
                ? Math.Round(totalCompleted * 100m / totalEnrolled, 1)
                : 0m,
            TotalQuizAttempts = totalQuizAttempts,
            AverageQuizScorePercent = totalQuizAttempts > 0
                ? Math.Round(attempts.Average(a => a.ScorePercent), 1)
                : 0m,
            QuizPassRatePercent = totalQuizAttempts > 0
                ? Math.Round(totalPassedAttempts * 100m / totalQuizAttempts, 1)
                : 0m,
            RevenueByPeriod = revenueByPeriod,
            OrderStatusBreakdown = orderStatusBreakdown,
            CourseReports = courseReports
        });
    }
}
