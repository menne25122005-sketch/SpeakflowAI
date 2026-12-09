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
}
