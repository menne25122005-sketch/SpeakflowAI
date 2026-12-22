using System.Text;
using System.Text.Json;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonSupportTicketStore : ISupportTicketStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonSupportTicketStore> _logger;

    public JsonSupportTicketStore(
        IHostEnvironment environment,
        ILogger<JsonSupportTicketStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "support-tickets.json");
        _logger = logger;
    }

    public async Task<List<SupportTicketDto>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Tickets.Select(Clone).ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<SupportTicketDto?> GetByIdAsync(string ticketId, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(ticketId))
        {
            return null;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var found = doc.Tickets.FirstOrDefault(t => string.Equals(t.Id, ticketId.Trim(), StringComparison.OrdinalIgnoreCase));
            return found is null ? null : Clone(found);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<SupportTicketDto> CreateAsync(SupportTicketDto ticket, CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var copy = Clone(ticket);
            doc.Tickets.Add(copy);
            await SaveUnlockedAsync(doc, cancellationToken);
            return Clone(copy);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<SupportTicketDto?> UpdateAsync(
        string ticketId,
        Action<SupportTicketDto> mutator,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(ticketId))
        {
            return null;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var target = doc.Tickets.FirstOrDefault(t => string.Equals(t.Id, ticketId.Trim(), StringComparison.OrdinalIgnoreCase));
            if (target is null)
            {
                return null;
            }

            mutator(target);
            await SaveUnlockedAsync(doc, cancellationToken);
            return Clone(target);
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<SupportTicketsDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var fresh = new SupportTicketsDocument();
            await SaveUnlockedAsync(fresh, ct);
            return fresh;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            if (string.IsNullOrWhiteSpace(json))
            {
                var fresh = new SupportTicketsDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            var parsed = JsonSerializer.Deserialize<SupportTicketsDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fresh = new SupportTicketsDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            parsed.Tickets ??= [];
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc {Path}, khởi tạo danh sách phiếu hỗ trợ rỗng.", _filePath);
            return new SupportTicketsDocument();
        }
    }

    private async Task SaveUnlockedAsync(SupportTicketsDocument document, CancellationToken ct)
    {
        var dir = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static SupportTicketDto Clone(SupportTicketDto src) => new()
    {
        Id = src.Id,
        TicketCode = src.TicketCode,
        UserId = src.UserId,
        StudentName = src.StudentName,
        StudentEmail = src.StudentEmail,
        Category = src.Category,
        Subject = src.Subject,
        CourseId = src.CourseId,
        CourseTitle = src.CourseTitle,
        OrderCode = src.OrderCode,
        Status = src.Status,
        CreatedAt = src.CreatedAt,
        UpdatedAt = src.UpdatedAt,
        Messages = (src.Messages ?? []).Select(m => new SupportTicketMessageDto
        {
            Id = m.Id,
            SenderRole = m.SenderRole,
            SenderName = m.SenderName,
            Content = m.Content,
            CreatedAt = m.CreatedAt
        }).ToList()
    };

    private sealed class SupportTicketsDocument
    {
        public List<SupportTicketDto> Tickets { get; set; } = [];
    }
}
