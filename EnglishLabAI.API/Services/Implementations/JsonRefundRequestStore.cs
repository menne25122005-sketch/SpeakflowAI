using System.Text;
using System.Text.Json;
using EnglishLabAI.DTOs.Refunds;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonRefundRequestStore : IRefundRequestStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonRefundRequestStore> _logger;

    public JsonRefundRequestStore(
        IHostEnvironment environment,
        ILogger<JsonRefundRequestStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "refund-requests.json");
        _logger = logger;
    }

    public async Task<List<RefundRequestRecord>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Requests
                .OrderByDescending(r => r.CreatedAt)
                .Select(Clone)
                .ToList();
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<RefundRequestRecord?> GetByIdAsync(
        string refundId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var match = doc.Requests.FirstOrDefault(r =>
                string.Equals(r.RefundId, refundId, StringComparison.OrdinalIgnoreCase));
            return match is null ? null : Clone(match);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<RefundRequestRecord?> GetLatestByOrderIdAsync(
        int orderId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var match = doc.Requests
                .Where(r => r.OrderId == orderId)
                .OrderByDescending(r => r.CreatedAt)
                .FirstOrDefault();
            return match is null ? null : Clone(match);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, RefundRequestRecord>> GetLatestByOrderIdsAsync(
        IEnumerable<int> orderIds,
        CancellationToken cancellationToken = default)
    {
        var idSet = orderIds.ToHashSet();
        if (idSet.Count == 0)
        {
            return [];
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return doc.Requests
                .Where(r => idSet.Contains(r.OrderId))
                .GroupBy(r => r.OrderId)
                .ToDictionary(
                    g => g.Key,
                    g => Clone(g.OrderByDescending(x => x.CreatedAt).First()));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> CreateAsync(
        RefundRequestRecord record,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);

            var activeExisting = doc.Requests.FirstOrDefault(r =>
                r.OrderId == record.OrderId &&
                (r.Status == RefundRequestStatuses.Pending || r.Status == RefundRequestStatuses.Approved));

            if (activeExisting is not null)
            {
                var msg = activeExisting.Status == RefundRequestStatuses.Approved
                    ? "Đơn hàng này đã được duyệt hoàn tiền trước đó."
                    : "Đơn hàng này đang có một yêu cầu hoàn tiền chờ quản trị viên xét duyệt.";
                return (false, msg, StatusCodes.Status409Conflict, null);
            }

            var stored = Clone(record);
            stored.RefundId = $"rfd_{Guid.NewGuid():N}"[..16];
            stored.Status = RefundRequestStatuses.Pending;
            stored.CreatedAt = DateTime.UtcNow;
            stored.ReviewedAt = null;
            stored.AdminNote = null;
            stored.TransferReference = null;
            stored.ReviewedByUserId = null;
            stored.ReviewedByName = null;

            doc.Requests.Add(stored);
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status201Created, Clone(stored));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> WithdrawByStudentAsync(
        string refundId,
        int studentUserId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Requests.FirstOrDefault(r =>
                string.Equals(r.RefundId, refundId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy yêu cầu hoàn tiền.", StatusCodes.Status404NotFound, null);
            }

            if (existing.UserId != studentUserId)
            {
                return (false, "Bạn không có quyền thao tác trên yêu cầu hoàn tiền này.", StatusCodes.Status403Forbidden, null);
            }

            if (existing.Status != RefundRequestStatuses.Pending)
            {
                return (false, "Chỉ có thể rút yêu cầu hoàn tiền khi đang ở trạng thái chờ duyệt.", StatusCodes.Status409Conflict, null);
            }

            existing.Status = RefundRequestStatuses.Withdrawn;
            existing.ReviewedAt = DateTime.UtcNow;
            existing.AdminNote = "Học viên chủ động rút yêu cầu hoàn tiền.";

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, Clone(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> MarkApprovedAsync(
        string refundId,
        int adminUserId,
        string adminName,
        string? transferReference,
        string? adminNote,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Requests.FirstOrDefault(r =>
                string.Equals(r.RefundId, refundId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy yêu cầu hoàn tiền.", StatusCodes.Status404NotFound, null);
            }

            if (existing.Status != RefundRequestStatuses.Pending)
            {
                return (false, "Yêu cầu hoàn tiền này đã được xử lý trước đó.", StatusCodes.Status409Conflict, null);
            }

            existing.Status = RefundRequestStatuses.Approved;
            existing.ReviewedByUserId = adminUserId;
            existing.ReviewedByName = string.IsNullOrWhiteSpace(adminName) ? "Quản trị viên English Lab AI" : adminName.Trim();
            existing.TransferReference = string.IsNullOrWhiteSpace(transferReference) ? null : transferReference.Trim();
            existing.AdminNote = string.IsNullOrWhiteSpace(adminNote)
                ? "Đã duyệt hoàn tiền và thu hồi quyền truy cập khóa học."
                : adminNote.Trim();
            existing.ReviewedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, Clone(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, RefundRequestRecord? Record)> MarkRejectedAsync(
        string refundId,
        int adminUserId,
        string adminName,
        string adminNote,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Requests.FirstOrDefault(r =>
                string.Equals(r.RefundId, refundId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy yêu cầu hoàn tiền.", StatusCodes.Status404NotFound, null);
            }

            if (existing.Status != RefundRequestStatuses.Pending)
            {
                return (false, "Yêu cầu hoàn tiền này đã được xử lý trước đó.", StatusCodes.Status409Conflict, null);
            }

            existing.Status = RefundRequestStatuses.Rejected;
            existing.ReviewedByUserId = adminUserId;
            existing.ReviewedByName = string.IsNullOrWhiteSpace(adminName) ? "Quản trị viên English Lab AI" : adminName.Trim();
            existing.AdminNote = adminNote.Trim();
            existing.ReviewedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, Clone(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<RefundDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = new RefundDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<RefundDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = new RefundDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.Requests ??= [];
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khởi tạo lại dữ liệu hoàn tiền.", _filePath);
            var fallback = new RefundDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(RefundDocument document, CancellationToken ct)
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

    private static RefundRequestRecord Clone(RefundRequestRecord s) => new()
    {
        RefundId = s.RefundId,
        OrderId = s.OrderId,
        OrderCode = s.OrderCode,
        CourseId = s.CourseId,
        CourseTitle = s.CourseTitle,
        CourseSlug = s.CourseSlug,
        UserId = s.UserId,
        StudentName = s.StudentName,
        StudentEmail = s.StudentEmail,
        RefundAmount = s.RefundAmount,
        OriginalAmount = s.OriginalAmount,
        VoucherCode = s.VoucherCode,
        DiscountAmount = s.DiscountAmount,
        CourseProgressAtRequest = s.CourseProgressAtRequest,
        ReasonCode = s.ReasonCode,
        ReasonDetail = s.ReasonDetail,
        BankName = s.BankName,
        BankAccountNumber = s.BankAccountNumber,
        BankAccountHolder = s.BankAccountHolder,
        Status = s.Status,
        AdminNote = s.AdminNote,
        TransferReference = s.TransferReference,
        ReviewedByUserId = s.ReviewedByUserId,
        ReviewedByName = s.ReviewedByName,
        CreatedAt = s.CreatedAt,
        ReviewedAt = s.ReviewedAt
    };

    private sealed class RefundDocument
    {
        public List<RefundRequestRecord> Requests { get; set; } = [];
    }
}
