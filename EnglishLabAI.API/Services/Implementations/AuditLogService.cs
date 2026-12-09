using System.Text.Json;
using EnglishLabAI.Data;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public class AuditLogService : IAuditLogService
{
    private readonly ApplicationDbContext _dbContext;

    public AuditLogService(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task LogAsync(
        int adminId,
        string action,
        string objectType,
        int? objectId = null,
        object? detail = null,
        CancellationToken cancellationToken = default)
    {
        var log = new AuditLog
        {
            AdminId = adminId,
            Action = action,
            ObjectType = objectType,
            ObjectId = objectId,
            DetailJson = detail is null ? null : JsonSerializer.Serialize(detail),
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.AuditLogs.Add(log);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }
}
