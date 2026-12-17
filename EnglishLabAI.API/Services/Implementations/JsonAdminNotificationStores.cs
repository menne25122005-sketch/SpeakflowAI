using System.Text.Json;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonAdminNotificationReadStore : IAdminNotificationReadStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonAdminNotificationReadStore> _logger;

    public JsonAdminNotificationReadStore(
        IHostEnvironment environment,
        ILogger<JsonAdminNotificationReadStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "admin-notification-reads.json");
        _logger = logger;
    }

    public async Task<DateTime?> GetLastReadAtUtcAsync(int adminUserId, CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (document.LastReadByAdminId.TryGetValue(adminUserId.ToString(), out var timestamp))
            {
                return DateTime.SpecifyKind(timestamp, DateTimeKind.Utc);
            }

            return null;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<DateTime> MarkReadAsync(
        int adminUserId,
        DateTime? upToUtc = null,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var key = adminUserId.ToString();
            var candidate = upToUtc.HasValue
                ? DateTime.SpecifyKind(upToUtc.Value.ToUniversalTime(), DateTimeKind.Utc)
                : DateTime.UtcNow;

            if (document.LastReadByAdminId.TryGetValue(key, out var existing))
            {
                var existingUtc = DateTime.SpecifyKind(existing, DateTimeKind.Utc);
                if (existingUtc > candidate)
                {
                    candidate = existingUtc;
                }
            }

            document.LastReadByAdminId[key] = candidate;
            document.UpdatedAt = DateTime.UtcNow;
            await SaveUnlockedAsync(document, cancellationToken);
            return candidate;
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<AdminNotificationReadDocument> LoadOrInitializeUnlockedAsync(CancellationToken cancellationToken)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        if (!File.Exists(_filePath))
        {
            var initial = new AdminNotificationReadDocument { UpdatedAt = DateTime.UtcNow };
            await SaveUnlockedAsync(initial, cancellationToken);
            return initial;
        }

        try
        {
            var raw = await File.ReadAllTextAsync(_filePath, cancellationToken);
            var doc = JsonSerializer.Deserialize<AdminNotificationReadDocument>(raw, SerializerOptions);
            if (doc is not null)
            {
                doc.LastReadByAdminId ??= new Dictionary<string, DateTime>(StringComparer.Ordinal);
                return doc;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc file App_Data/admin-notification-reads.json, khởi tạo lại mặc định.");
        }

        var fallback = new AdminNotificationReadDocument { UpdatedAt = DateTime.UtcNow };
        await SaveUnlockedAsync(fallback, cancellationToken);
        return fallback;
    }

    private async Task SaveUnlockedAsync(AdminNotificationReadDocument document, CancellationToken cancellationToken)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = _filePath + ".tmp";
        await File.WriteAllTextAsync(tempPath, json, cancellationToken);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private sealed class AdminNotificationReadDocument
    {
        public Dictionary<string, DateTime> LastReadByAdminId { get; set; } = new(StringComparer.Ordinal);
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}

public sealed class JsonCourseAnnouncementStore : ICourseAnnouncementStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCourseAnnouncementStore> _logger;

    public JsonCourseAnnouncementStore(
        IHostEnvironment environment,
        ILogger<JsonCourseAnnouncementStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "course-announcements.json");
        _logger = logger;
    }

    public async Task<List<AdminCourseAnnouncementItemResponse>> GetByCourseIdAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return document.Items
                .Where(x => x.CourseId == courseId)
                .OrderByDescending(x => x.SentAt)
                .Select(CloneItem)
                .ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<AdminCourseAnnouncementItemResponse> AddAsync(
        AdminCourseAnnouncementItemResponse record,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var clone = CloneItem(record);
            if (string.IsNullOrWhiteSpace(clone.Id))
            {
                clone.Id = $"ann-{Guid.NewGuid():N}";
            }

            document.Items.Add(clone);
            document.UpdatedAt = DateTime.UtcNow;
            await SaveUnlockedAsync(document, cancellationToken);
            return CloneItem(clone);
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<CourseAnnouncementDocument> LoadOrInitializeUnlockedAsync(CancellationToken cancellationToken)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        if (!File.Exists(_filePath))
        {
            var initial = new CourseAnnouncementDocument { UpdatedAt = DateTime.UtcNow };
            await SaveUnlockedAsync(initial, cancellationToken);
            return initial;
        }

        try
        {
            var raw = await File.ReadAllTextAsync(_filePath, cancellationToken);
            var doc = JsonSerializer.Deserialize<CourseAnnouncementDocument>(raw, SerializerOptions);
            if (doc is not null)
            {
                doc.Items ??= [];
                return doc;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc file App_Data/course-announcements.json, khởi tạo lại mặc định.");
        }

        var fallback = new CourseAnnouncementDocument { UpdatedAt = DateTime.UtcNow };
        await SaveUnlockedAsync(fallback, cancellationToken);
        return fallback;
    }

    private async Task SaveUnlockedAsync(CourseAnnouncementDocument document, CancellationToken cancellationToken)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = _filePath + ".tmp";
        await File.WriteAllTextAsync(tempPath, json, cancellationToken);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static AdminCourseAnnouncementItemResponse CloneItem(AdminCourseAnnouncementItemResponse item)
    {
        return new AdminCourseAnnouncementItemResponse
        {
            Id = item.Id,
            CourseId = item.CourseId,
            Title = item.Title,
            Message = item.Message,
            Audience = item.Audience,
            RecipientCount = item.RecipientCount,
            SentSuccessCount = item.SentSuccessCount,
            SentBy = item.SentBy,
            SentAt = item.SentAt
        };
    }

    private sealed class CourseAnnouncementDocument
    {
        public List<AdminCourseAnnouncementItemResponse> Items { get; set; } = [];
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
