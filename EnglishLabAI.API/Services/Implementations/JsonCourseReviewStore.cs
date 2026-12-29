using System.Text;
using System.Text.Json;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonCourseReviewStore : ICourseReviewStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCourseReviewStore> _logger;

    public JsonCourseReviewStore(
        IHostEnvironment environment,
        ILogger<JsonCourseReviewStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "student-reviews.json");
        _logger = logger;
    }

    public async Task<List<CourseReviewRecord>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Reviews.Select(Clone).ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<bool> SeedIfEmptyAsync(
        IReadOnlyList<CourseReviewRecord> seedRecords,
        CancellationToken cancellationToken = default)
    {
        if (seedRecords.Count == 0)
        {
            return false;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            if (doc.Seeded || doc.Reviews.Count > 0)
            {
                return false;
            }

            doc.Reviews.AddRange(seedRecords.Select(Clone));
            doc.Seeded = true;
            await SaveUnlockedAsync(doc, cancellationToken);
            return true;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, CourseReviewRecord? Record)> CreateAsync(
        CourseReviewRecord newRecord,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);

            var duplicate = doc.Reviews.Any(r =>
                r.UserId == newRecord.UserId && r.CourseId == newRecord.CourseId);
            if (duplicate)
            {
                return (false, "Bạn đã gửi đánh giá cho khóa học này trước đó.", null);
            }

            var stored = Clone(newRecord);
            if (string.IsNullOrWhiteSpace(stored.ReviewId))
            {
                stored.ReviewId = $"rev_{Guid.NewGuid():N}"[..16];
            }
            stored.EditCount = 0;
            stored.AdminReply = null;
            stored.AdminRepliedByUserId = null;
            stored.AdminRepliedByName = null;
            stored.AdminRepliedAt = null;
            stored.CreatedAt = DateTime.UtcNow;
            stored.UpdatedAt = null;

            doc.Reviews.Add(stored);
            doc.Seeded = true;
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, Clone(stored));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, CourseReviewRecord? Record)> UpdateByStudentOnceAsync(
        string reviewId,
        int studentUserId,
        int rating,
        string comment,
        int progressPercent,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Reviews.FirstOrDefault(r =>
                string.Equals(r.ReviewId, reviewId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy đánh giá cần chỉnh sửa.", StatusCodes.Status404NotFound, null);
            }

            if (existing.UserId != studentUserId)
            {
                return (false, "Bạn không có quyền chỉnh sửa đánh giá của học viên khác.", StatusCodes.Status403Forbidden, null);
            }

            if (existing.EditCount >= 1)
            {
                return (false, "Bạn đã sử dụng hết 1 lần chỉnh sửa cho đánh giá này.", StatusCodes.Status409Conflict, null);
            }

            existing.Rating = Math.Clamp(rating, 1, 5);
            existing.Comment = comment.Trim();
            existing.ProgressPercentAtReview = Math.Clamp(progressPercent, 0, 100);
            existing.EditCount = 1;
            existing.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, Clone(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, CourseReviewRecord? Record)> ReplyByAdminOnceAsync(
        string reviewId,
        int adminUserId,
        string adminName,
        string replyContent,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Reviews.FirstOrDefault(r =>
                string.Equals(r.ReviewId, reviewId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy đánh giá cần phản hồi.", StatusCodes.Status404NotFound, null);
            }

            if (!string.IsNullOrWhiteSpace(existing.AdminReply))
            {
                return (
                    false,
                    "Đánh giá này đã được quản trị viên phản hồi trước đó. Mỗi đánh giá chỉ được trả lời tối đa 1 lần.",
                    StatusCodes.Status409Conflict,
                    null);
            }

            existing.AdminReply = replyContent.Trim();
            existing.AdminRepliedByUserId = adminUserId;
            existing.AdminRepliedByName = string.IsNullOrWhiteSpace(adminName)
                ? "Ban Đào tạo English Lab AI"
                : adminName.Trim();
            existing.AdminRepliedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, Clone(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<CourseReviewDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = new CourseReviewDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<CourseReviewDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = new CourseReviewDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.Reviews ??= [];
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khởi tạo lại dữ liệu đánh giá học viên.", _filePath);
            var fallback = new CourseReviewDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(CourseReviewDocument document, CancellationToken ct)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static CourseReviewRecord Clone(CourseReviewRecord source) => new()
    {
        ReviewId = source.ReviewId,
        CourseId = source.CourseId,
        UserId = source.UserId,
        StudentName = source.StudentName,
        StudentEmail = source.StudentEmail,
        Rating = source.Rating,
        Comment = source.Comment,
        ProgressPercentAtReview = source.ProgressPercentAtReview,
        EditCount = source.EditCount,
        CreatedAt = source.CreatedAt,
        UpdatedAt = source.UpdatedAt,
        AdminReply = source.AdminReply,
        AdminRepliedByUserId = source.AdminRepliedByUserId,
        AdminRepliedByName = source.AdminRepliedByName,
        AdminRepliedAt = source.AdminRepliedAt
    };

    private sealed class CourseReviewDocument
    {
        public bool Seeded { get; set; }
        public List<CourseReviewRecord> Reviews { get; set; } = [];
    }
}
