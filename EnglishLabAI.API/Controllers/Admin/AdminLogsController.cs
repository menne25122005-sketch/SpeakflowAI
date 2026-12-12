using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Logs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/logs")]
public class AdminLogsController : ControllerBase
{
    private readonly ApplicationDbContext _dbContext;

    public AdminLogsController(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet("audit")]
    [ProducesResponseType(typeof(AdminAuditLogListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] string? action,
        [FromQuery] string? objectType,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        var query = _dbContext.AuditLogs
            .AsNoTracking()
            .Include(l => l.Admin)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(action))
        {
            var normalizedAction = action.Trim();
            query = query.Where(l => l.Action == normalizedAction);
        }

        if (!string.IsNullOrWhiteSpace(objectType))
        {
            var normalizedObj = objectType.Trim();
            query = query.Where(l => l.ObjectType == normalizedObj);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(l =>
                EF.Functions.ILike(l.Action, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(l.ObjectType, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(l.Admin.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(l.Admin.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (l.DetailJson != null && EF.Functions.ILike(l.DetailJson, pattern, PostgreSqlSearchHelper.EscapeChar)));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)safePageSize));
        if (safePage > totalPages)
        {
            safePage = totalPages;
        }

        var items = await query
            .OrderByDescending(l => l.CreatedAt)
            .ThenByDescending(l => l.LogId)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(l => new AdminAuditLogItemResponse
            {
                LogId = l.LogId,
                AdminId = l.AdminId,
                AdminName = l.Admin.FullName,
                AdminEmail = l.Admin.Email,
                Action = l.Action,
                ObjectType = l.ObjectType,
                ObjectId = l.ObjectId,
                DetailJson = l.DetailJson,
                CreatedAt = l.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var availableActions = await _dbContext.AuditLogs
            .AsNoTracking()
            .Select(l => l.Action)
            .Distinct()
            .OrderBy(a => a)
            .ToListAsync(cancellationToken);

        var availableObjectTypes = await _dbContext.AuditLogs
            .AsNoTracking()
            .Select(l => l.ObjectType)
            .Distinct()
            .OrderBy(o => o)
            .ToListAsync(cancellationToken);

        return Ok(new AdminAuditLogListResponse
        {
            Page = safePage,
            PageSize = safePageSize,
            TotalCount = totalCount,
            TotalPages = totalPages,
            AvailableActions = availableActions,
            AvailableObjectTypes = availableObjectTypes,
            Items = items
        });
    }

    [HttpGet("ai")]
    [ProducesResponseType(typeof(AdminAIRequestLogListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAIRequestLogs(
        [FromQuery] string? status,
        [FromQuery] string? requestType,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        var allStatuses = await _dbContext.AIRequestLogs
            .AsNoTracking()
            .Select(l => l.Status)
            .ToListAsync(cancellationToken);

        var query = _dbContext.AIRequestLogs
            .AsNoTracking()
            .Include(l => l.RequestedByUser)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim();
            if (string.Equals(normalizedStatus, "Failed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(l => l.Status != "Success");
            }
            else
            {
                query = query.Where(l => l.Status == normalizedStatus);
            }
        }

        if (!string.IsNullOrWhiteSpace(requestType))
        {
            var normalizedType = requestType.Trim();
            query = query.Where(l => l.RequestType == normalizedType);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(l =>
                EF.Functions.ILike(l.RequestType, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (l.ModelName != null && EF.Functions.ILike(l.ModelName, pattern, PostgreSqlSearchHelper.EscapeChar)) ||
                (l.ErrorMessage != null && EF.Functions.ILike(l.ErrorMessage, pattern, PostgreSqlSearchHelper.EscapeChar)) ||
                (l.RequestedByUser != null &&
                 (EF.Functions.ILike(l.RequestedByUser.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                  EF.Functions.ILike(l.RequestedByUser.Email, pattern, PostgreSqlSearchHelper.EscapeChar))));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)safePageSize));
        if (safePage > totalPages)
        {
            safePage = totalPages;
        }

        var items = await query
            .OrderByDescending(l => l.CreatedAt)
            .ThenByDescending(l => l.RequestId)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(l => new AdminAIRequestLogItemResponse
            {
                RequestId = l.RequestId,
                RequestType = l.RequestType,
                RelatedId = l.RelatedId,
                RequestedByUserId = l.RequestedByUserId,
                RequestedByName = l.RequestedByUser != null ? l.RequestedByUser.FullName : null,
                RequestedByEmail = l.RequestedByUser != null ? l.RequestedByUser.Email : null,
                ModelName = l.ModelName,
                Status = l.Status,
                HttpStatusCode = l.HttpStatusCode,
                LatencyMs = l.LatencyMs,
                ErrorMessage = l.ErrorMessage,
                CreatedAt = l.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return Ok(new AdminAIRequestLogListResponse
        {
            Page = safePage,
            PageSize = safePageSize,
            TotalCount = totalCount,
            TotalPages = totalPages,
            SuccessCount = allStatuses.Count(s => s == "Success"),
            FailedCount = allStatuses.Count(s => s != "Success"),
            Items = items
        });
    }
}
