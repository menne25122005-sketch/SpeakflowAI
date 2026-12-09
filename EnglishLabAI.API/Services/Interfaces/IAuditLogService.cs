namespace EnglishLabAI.Services.Interfaces;

public interface IAuditLogService
{
    Task LogAsync(
        int adminId,
        string action,
        string objectType,
        int? objectId = null,
        object? detail = null,
        CancellationToken cancellationToken = default);
}
