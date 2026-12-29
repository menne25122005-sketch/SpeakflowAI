using System.Text;
using System.Text.Json;
using EnglishLabAI.DTOs.Discussions;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonCourseDiscussionStore : ICourseDiscussionStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCourseDiscussionStore> _logger;

    public JsonCourseDiscussionStore(
        IHostEnvironment environment,
        ILogger<JsonCourseDiscussionStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "course-discussions.json");
        _logger = logger;
    }

    public async Task<List<DiscussionThreadRecord>> GetByLessonAsync(
        int lessonId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Threads
                .Where(t => string.Equals(t.ScopeType, DiscussionScopeTypes.Lesson, StringComparison.OrdinalIgnoreCase)
                            && t.LessonId == lessonId)
                .OrderByDescending(t => t.CreatedAt)
                .Select(CloneThread)
                .ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<List<DiscussionThreadRecord>> GetByQuizAsync(
        int quizId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Threads
                .Where(t => string.Equals(t.ScopeType, DiscussionScopeTypes.Quiz, StringComparison.OrdinalIgnoreCase)
                            && t.QuizId == quizId)
                .OrderByDescending(t => t.CreatedAt)
                .Select(CloneThread)
                .ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<DiscussionThreadRecord?> GetByIdAsync(
        string threadId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var match = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));
            return match is null ? null : CloneThread(match);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<DiscussionThreadRecord> CreateThreadAsync(
        DiscussionThreadRecord record,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var stored = CloneThread(record);
            if (string.IsNullOrWhiteSpace(stored.ThreadId))
            {
                stored.ThreadId = $"thr_{Guid.NewGuid():N}"[..16];
            }

            stored.CreatedAt = DateTime.UtcNow;
            stored.UpdatedAt = null;
            stored.Replies = [];

            doc.Threads.Add(stored);
            await SaveUnlockedAsync(doc, cancellationToken);
            return CloneThread(stored);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadRecord? Record)> UpdateThreadIfUnrepliedAsync(
        string threadId,
        int actorUserId,
        string content,
        int? questionNumber,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound, null);
            }

            if (existing.UserId != actorUserId)
            {
                return (false, "Bạn chỉ có thể chỉnh sửa câu hỏi do chính mình đăng.", StatusCodes.Status403Forbidden, null);
            }

            if (existing.Replies.Count > 0)
            {
                return (
                    false,
                    "Không thể chỉnh sửa câu hỏi sau khi đã có người trả lời.",
                    StatusCodes.Status409Conflict,
                    null);
            }

            existing.Content = content.Trim();
            if (string.Equals(existing.ScopeType, DiscussionScopeTypes.Quiz, StringComparison.OrdinalIgnoreCase))
            {
                existing.QuestionNumber = questionNumber;
            }
            existing.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, CloneThread(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteThreadIfUnrepliedAsync(
        string threadId,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound);
            }

            if (existing.UserId != actorUserId)
            {
                return (false, "Bạn chỉ có thể xóa câu hỏi do chính mình đăng.", StatusCodes.Status403Forbidden);
            }

            if (existing.Replies.Count > 0)
            {
                return (
                    false,
                    "Không thể xóa câu hỏi sau khi đã có người trả lời.",
                    StatusCodes.Status409Conflict);
            }

            doc.Threads.Remove(existing);
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadRecord? Thread, DiscussionReplyRecord? Reply)> AddReplyAsync(
        string threadId,
        DiscussionReplyRecord reply,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy chủ đề thảo luận.", StatusCodes.Status404NotFound, null, null);
            }

            var storedReply = CloneReply(reply);
            if (string.IsNullOrWhiteSpace(storedReply.ReplyId))
            {
                storedReply.ReplyId = $"rep_{Guid.NewGuid():N}"[..16];
            }

            storedReply.CreatedAt = DateTime.UtcNow;
            storedReply.UpdatedAt = null;
            existing.Replies.Add(storedReply);

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status201Created, CloneThread(existing), CloneReply(storedReply));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyRecord? Reply)> UpdateReplyIfLatestAsync(
        string threadId,
        string replyId,
        int actorUserId,
        string content,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy chủ đề thảo luận.", StatusCodes.Status404NotFound, null);
            }

            var index = existing.Replies.FindIndex(r =>
                string.Equals(r.ReplyId, replyId, StringComparison.OrdinalIgnoreCase));
            if (index < 0)
            {
                return (false, "Không tìm thấy bình luận cần chỉnh sửa.", StatusCodes.Status404NotFound, null);
            }

            var target = existing.Replies[index];
            if (target.UserId != actorUserId)
            {
                return (false, "Bạn chỉ có thể chỉnh sửa bình luận do chính mình đăng.", StatusCodes.Status403Forbidden, null);
            }

            if (index < existing.Replies.Count - 1)
            {
                return (
                    false,
                    "Không thể chỉnh sửa bình luận sau khi đã có người phản hồi tiếp theo.",
                    StatusCodes.Status409Conflict,
                    null);
            }

            target.Content = content.Trim();
            target.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, CloneReply(target));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteReplyIfLatestAsync(
        string threadId,
        string replyId,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Threads.FirstOrDefault(t =>
                string.Equals(t.ThreadId, threadId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy chủ đề thảo luận.", StatusCodes.Status404NotFound);
            }

            var index = existing.Replies.FindIndex(r =>
                string.Equals(r.ReplyId, replyId, StringComparison.OrdinalIgnoreCase));
            if (index < 0)
            {
                return (false, "Không tìm thấy bình luận cần xóa.", StatusCodes.Status404NotFound);
            }

            var target = existing.Replies[index];
            if (target.UserId != actorUserId)
            {
                return (false, "Bạn chỉ có thể xóa bình luận do chính mình đăng.", StatusCodes.Status403Forbidden);
            }

            if (index < existing.Replies.Count - 1)
            {
                return (
                    false,
                    "Không thể xóa bình luận sau khi đã có người phản hồi tiếp theo.",
                    StatusCodes.Status409Conflict);
            }

            existing.Replies.RemoveAt(index);
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK);
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<DiscussionDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = new DiscussionDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<DiscussionDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = new DiscussionDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.Threads ??= [];
            foreach (var thread in parsed.Threads)
            {
                thread.Replies ??= [];
            }

            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khởi tạo lại dữ liệu thảo luận.", _filePath);
            var fallback = new DiscussionDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(DiscussionDocument document, CancellationToken ct)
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

    private static DiscussionThreadRecord CloneThread(DiscussionThreadRecord source) => new()
    {
        ThreadId = source.ThreadId,
        CourseId = source.CourseId,
        ScopeType = source.ScopeType,
        LessonId = source.LessonId,
        QuizId = source.QuizId,
        QuestionNumber = source.QuestionNumber,
        UserId = source.UserId,
        AuthorName = source.AuthorName,
        AuthorRole = source.AuthorRole,
        Content = source.Content,
        CreatedAt = source.CreatedAt,
        UpdatedAt = source.UpdatedAt,
        Replies = source.Replies.Select(CloneReply).ToList()
    };

    private static DiscussionReplyRecord CloneReply(DiscussionReplyRecord source) => new()
    {
        ReplyId = source.ReplyId,
        UserId = source.UserId,
        AuthorName = source.AuthorName,
        AuthorRole = source.AuthorRole,
        Content = source.Content,
        CreatedAt = source.CreatedAt,
        UpdatedAt = source.UpdatedAt
    };

    private sealed class DiscussionDocument
    {
        public List<DiscussionThreadRecord> Threads { get; set; } = [];
    }
}
