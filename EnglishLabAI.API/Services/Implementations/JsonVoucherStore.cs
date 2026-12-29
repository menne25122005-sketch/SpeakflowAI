using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using EnglishLabAI.DTOs.Vouchers;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed partial class JsonVoucherStore : IVoucherStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonVoucherStore> _logger;

    public JsonVoucherStore(
        IHostEnvironment environment,
        ILogger<JsonVoucherStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "vouchers.json");
        _logger = logger;
    }

    public async Task<(List<VoucherRecord> Vouchers, List<VoucherUsageRecord> Usages)> GetSnapshotAsync(
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return (
                doc.Vouchers.Select(CloneVoucher).ToList(),
                doc.Usages.Select(CloneUsage).ToList());
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<VoucherUsageRecord?> GetActiveUsageByOrderIdAsync(
        int orderId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var usage = doc.Usages
                .Where(u => u.OrderId == orderId && u.Status != VoucherUsageStatuses.Released)
                .OrderByDescending(u => u.CreatedAt)
                .FirstOrDefault();
            return usage is null ? null : CloneUsage(usage);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, VoucherUsageRecord>> GetActiveUsagesByOrderIdsAsync(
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
            return doc.Usages
                .Where(u => idSet.Contains(u.OrderId) && u.Status != VoucherUsageStatuses.Released)
                .GroupBy(u => u.OrderId)
                .ToDictionary(
                    g => g.Key,
                    g => CloneUsage(g.OrderByDescending(x => x.CreatedAt).First()));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> CreateAsync(
        VoucherRecord record,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var normalizedCode = NormalizeCode(record.Code);
            if (!IsValidCodeFormat(normalizedCode))
            {
                return (
                    false,
                    "Mã voucher chỉ được gồm chữ in hoa không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_), dài 3–40 ký tự.",
                    StatusCodes.Status400BadRequest,
                    null);
            }

            if (doc.Vouchers.Any(v => string.Equals(v.Code, normalizedCode, StringComparison.OrdinalIgnoreCase)))
            {
                return (false, $"Mã voucher '{normalizedCode}' đã tồn tại.", StatusCodes.Status409Conflict, null);
            }

            var stored = CloneVoucher(record);
            stored.VoucherId = $"vch_{Guid.NewGuid():N}"[..16];
            stored.Code = normalizedCode;
            stored.CreatedAt = DateTime.UtcNow;
            stored.UpdatedAt = null;

            doc.Vouchers.Add(stored);
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status201Created, CloneVoucher(stored));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> UpdateAsync(
        string voucherId,
        VoucherRecord updated,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Vouchers.FirstOrDefault(v =>
                string.Equals(v.VoucherId, voucherId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy voucher cần cập nhật.", StatusCodes.Status404NotFound, null);
            }

            var normalizedCode = NormalizeCode(updated.Code);
            if (!IsValidCodeFormat(normalizedCode))
            {
                return (
                    false,
                    "Mã voucher chỉ được gồm chữ in hoa không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_), dài 3–40 ký tự.",
                    StatusCodes.Status400BadRequest,
                    null);
            }

            if (doc.Vouchers.Any(v =>
                    !string.Equals(v.VoucherId, existing.VoucherId, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(v.Code, normalizedCode, StringComparison.OrdinalIgnoreCase)))
            {
                return (false, $"Mã voucher '{normalizedCode}' đã được sử dụng bởi chương trình khác.", StatusCodes.Status409Conflict, null);
            }

            var activeUseCount = doc.Usages.Count(u =>
                string.Equals(u.VoucherId, existing.VoucherId, StringComparison.OrdinalIgnoreCase) &&
                u.Status != VoucherUsageStatuses.Released);

            if (activeUseCount > 0)
            {
                var coreChanged =
                    !string.Equals(existing.Code, normalizedCode, StringComparison.OrdinalIgnoreCase) ||
                    !string.Equals(existing.DiscountType, updated.DiscountType, StringComparison.OrdinalIgnoreCase) ||
                    existing.DiscountValue != updated.DiscountValue ||
                    existing.MaxDiscountAmount != updated.MaxDiscountAmount;

                if (coreChanged)
                {
                    return (
                        false,
                        "Voucher này đã có đơn hàng sử dụng nên không thể đổi mã code hoặc mức giảm giá. Bạn vẫn có thể sửa tên, gia hạn ngày kết thúc, tăng lượt dùng hoặc tạm tắt.",
                        StatusCodes.Status409Conflict,
                        null);
                }

                if (updated.MaxTotalUses > 0 && updated.MaxTotalUses < activeUseCount)
                {
                    return (
                        false,
                        $"Tổng số lượt tối đa không thể nhỏ hơn số lượt đã sử dụng/giữ chỗ hiện tại ({activeUseCount}).",
                        StatusCodes.Status400BadRequest,
                        null);
                }
            }

            existing.Code = normalizedCode;
            existing.Name = updated.Name.Trim();
            existing.Description = string.IsNullOrWhiteSpace(updated.Description) ? null : updated.Description.Trim();
            existing.DiscountType = updated.DiscountType;
            existing.DiscountValue = updated.DiscountValue;
            existing.MaxDiscountAmount = updated.MaxDiscountAmount;
            existing.MinOrderAmount = updated.MinOrderAmount;
            existing.ApplyToAllCourses = updated.ApplyToAllCourses;
            existing.ApplicableCourseIds = updated.ApplyToAllCourses
                ? []
                : updated.ApplicableCourseIds.Distinct().ToList();
            existing.StartAt = updated.StartAt;
            existing.EndAt = updated.EndAt;
            existing.MaxTotalUses = updated.MaxTotalUses;
            existing.MaxUsesPerUser = updated.MaxUsesPerUser;
            existing.IsActive = updated.IsActive;
            existing.IsPublic = updated.IsPublic;
            existing.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, CloneVoucher(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, VoucherRecord? Record)> ToggleActiveAsync(
        string voucherId,
        bool isActive,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Vouchers.FirstOrDefault(v =>
                string.Equals(v.VoucherId, voucherId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy voucher.", StatusCodes.Status404NotFound, null);
            }

            existing.IsActive = isActive;
            existing.UpdatedAt = DateTime.UtcNow;

            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK, CloneVoucher(existing));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteAsync(
        string voucherId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var existing = doc.Vouchers.FirstOrDefault(v =>
                string.Equals(v.VoucherId, voucherId, StringComparison.OrdinalIgnoreCase));

            if (existing is null)
            {
                return (false, "Không tìm thấy voucher cần xóa.", StatusCodes.Status404NotFound);
            }

            var hasAnyUsage = doc.Usages.Any(u =>
                string.Equals(u.VoucherId, existing.VoucherId, StringComparison.OrdinalIgnoreCase) &&
                u.Status != VoucherUsageStatuses.Released);

            if (hasAnyUsage)
            {
                return (
                    false,
                    "Voucher đã phát sinh lượt sử dụng nên không thể xóa để bảo toàn đối soát đơn hàng. Hãy tắt trạng thái hoạt động thay vì xóa.",
                    StatusCodes.Status409Conflict);
            }

            doc.Vouchers.Remove(existing);
            await SaveUnlockedAsync(doc, cancellationToken);
            return (true, null, StatusCodes.Status200OK);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<ValidateVoucherResponse> ValidateOnlyAsync(
        string code,
        int courseId,
        decimal coursePrice,
        int userId,
        int? excludeOrderId = null,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            return EvaluateVoucherUnlocked(doc, code, courseId, coursePrice, userId, excludeOrderId, DateTime.UtcNow).Response;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<VoucherReservationResult> ReserveForOrderAsync(
        string code,
        int orderId,
        string orderCode,
        int userId,
        string studentName,
        string studentEmail,
        int courseId,
        string courseTitle,
        decimal coursePrice,
        bool markRedeemedImmediately = false,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var utcNow = DateTime.UtcNow;

            var eval = EvaluateVoucherUnlocked(doc, code, courseId, coursePrice, userId, excludeOrderId: orderId, utcNow);
            if (!eval.Response.IsValid || eval.Voucher is null)
            {
                return new VoucherReservationResult(
                    false,
                    eval.Response.Message,
                    StatusCodes.Status400BadRequest,
                    null);
            }

            // Giải phóng bất kỳ voucher giữ chỗ cũ nào của chính đơn hàng này (1 đơn tối đa 1 voucher)
            foreach (var oldUsage in doc.Usages.Where(u => u.OrderId == orderId && u.Status == VoucherUsageStatuses.Reserved))
            {
                oldUsage.Status = VoucherUsageStatuses.Released;
                oldUsage.ReleasedAt = utcNow;
            }

            var usage = new VoucherUsageRecord
            {
                UsageId = $"vus_{Guid.NewGuid():N}"[..16],
                VoucherId = eval.Voucher.VoucherId,
                VoucherCode = eval.Voucher.Code,
                OrderId = orderId,
                OrderCode = orderCode,
                UserId = userId,
                StudentName = studentName,
                StudentEmail = studentEmail,
                CourseId = courseId,
                CourseTitle = courseTitle,
                OriginalAmount = eval.Response.OriginalAmount,
                DiscountAmount = eval.Response.DiscountAmount,
                FinalAmount = eval.Response.FinalAmount,
                Status = markRedeemedImmediately ? VoucherUsageStatuses.Redeemed : VoucherUsageStatuses.Reserved,
                CreatedAt = utcNow,
                RedeemedAt = markRedeemedImmediately ? utcNow : null
            };

            doc.Usages.Add(usage);
            await SaveUnlockedAsync(doc, cancellationToken);
            return new VoucherReservationResult(true, null, StatusCodes.Status200OK, CloneUsage(usage));
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task MarkRedeemedByOrderIdAsync(
        int orderId,
        DateTime utcNow,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var changed = false;
            foreach (var usage in doc.Usages.Where(u => u.OrderId == orderId && u.Status == VoucherUsageStatuses.Reserved))
            {
                usage.Status = VoucherUsageStatuses.Redeemed;
                usage.RedeemedAt = utcNow;
                changed = true;
            }

            if (changed)
            {
                await SaveUnlockedAsync(doc, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task ReleaseByOrderIdAsync(
        int orderId,
        DateTime utcNow,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var changed = false;
            foreach (var usage in doc.Usages.Where(u => u.OrderId == orderId && u.Status == VoucherUsageStatuses.Reserved))
            {
                usage.Status = VoucherUsageStatuses.Released;
                usage.ReleasedAt = utcNow;
                changed = true;
            }

            if (changed)
            {
                await SaveUnlockedAsync(doc, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    public static decimal CalculateDiscountAmount(VoucherRecord voucher, decimal originalAmount)
    {
        if (originalAmount <= 0m) return 0m;

        decimal rawDiscount;
        if (string.Equals(voucher.DiscountType, VoucherDiscountTypes.Percentage, StringComparison.OrdinalIgnoreCase))
        {
            rawDiscount = Math.Round(originalAmount * (voucher.DiscountValue / 100m), 0, MidpointRounding.AwayFromZero);
            if (voucher.MaxDiscountAmount.HasValue && voucher.MaxDiscountAmount.Value > 0m)
            {
                rawDiscount = Math.Min(rawDiscount, voucher.MaxDiscountAmount.Value);
            }
        }
        else
        {
            rawDiscount = voucher.DiscountValue;
        }

        return Math.Clamp(rawDiscount, 0m, originalAmount);
    }

    public static string ComputeLifecycleState(VoucherRecord voucher, int activeUseCount, DateTime utcNow)
    {
        if (!voucher.IsActive) return VoucherLifecycleStates.Disabled;
        if (voucher.StartAt.HasValue && utcNow < voucher.StartAt.Value) return VoucherLifecycleStates.Scheduled;
        if (voucher.EndAt.HasValue && utcNow > voucher.EndAt.Value) return VoucherLifecycleStates.Expired;
        if (voucher.MaxTotalUses > 0 && activeUseCount >= voucher.MaxTotalUses) return VoucherLifecycleStates.Exhausted;
        return VoucherLifecycleStates.Active;
    }

    private static (ValidateVoucherResponse Response, VoucherRecord? Voucher) EvaluateVoucherUnlocked(
        VoucherDocument doc,
        string code,
        int courseId,
        decimal coursePrice,
        int userId,
        int? excludeOrderId,
        DateTime utcNow)
    {
        var normalized = NormalizeCode(code);
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return (Invalid(normalized, coursePrice, "Vui lòng nhập mã voucher."), null);
        }

        if (coursePrice <= 0m)
        {
            return (Invalid(normalized, 0m, "Khóa học này đang miễn phí nên không cần áp dụng mã giảm giá."), null);
        }

        var voucher = doc.Vouchers.FirstOrDefault(v =>
            string.Equals(v.Code, normalized, StringComparison.OrdinalIgnoreCase));

        if (voucher is null)
        {
            return (Invalid(normalized, coursePrice, $"Mã voucher '{normalized}' không tồn tại."), null);
        }

        if (!voucher.IsActive)
        {
            return (Invalid(normalized, coursePrice, "Mã voucher này hiện đang tạm ngừng phát hành."), null);
        }

        if (voucher.StartAt.HasValue && utcNow < voucher.StartAt.Value)
        {
            return (Invalid(normalized, coursePrice, "Mã voucher này chưa đến thời gian áp dụng."), null);
        }

        if (voucher.EndAt.HasValue && utcNow > voucher.EndAt.Value)
        {
            return (Invalid(normalized, coursePrice, "Mã voucher này đã hết hạn sử dụng."), null);
        }

        if (!voucher.ApplyToAllCourses && !voucher.ApplicableCourseIds.Contains(courseId))
        {
            return (Invalid(normalized, coursePrice, "Mã voucher này không áp dụng cho khóa học bạn đang chọn."), null);
        }

        if (coursePrice < voucher.MinOrderAmount)
        {
            return (
                Invalid(
                    normalized,
                    coursePrice,
                    $"Mã voucher yêu cầu học phí tối thiểu {voucher.MinOrderAmount:N0} ₫."),
                null);
        }

        var activeUsages = doc.Usages
            .Where(u =>
                string.Equals(u.VoucherId, voucher.VoucherId, StringComparison.OrdinalIgnoreCase) &&
                u.Status != VoucherUsageStatuses.Released &&
                (!excludeOrderId.HasValue || u.OrderId != excludeOrderId.Value))
            .ToList();

        if (voucher.MaxTotalUses > 0 && activeUsages.Count >= voucher.MaxTotalUses)
        {
            return (Invalid(normalized, coursePrice, "Mã voucher này đã hết lượt sử dụng."), null);
        }

        if (userId > 0 && voucher.MaxUsesPerUser > 0)
        {
            var userUseCount = activeUsages.Count(u => u.UserId == userId);
            if (userUseCount >= voucher.MaxUsesPerUser)
            {
                return (
                    Invalid(
                        normalized,
                        coursePrice,
                        $"Bạn đã sử dụng hết giới hạn ({voucher.MaxUsesPerUser} lượt) cho mã voucher này."),
                    null);
            }
        }

        var discountAmount = CalculateDiscountAmount(voucher, coursePrice);
        var finalAmount = Math.Max(0m, coursePrice - discountAmount);

        return (
            new ValidateVoucherResponse
            {
                IsValid = true,
                Message = $"Áp dụng mã {voucher.Code} thành công — giảm {discountAmount:N0} ₫.",
                VoucherId = voucher.VoucherId,
                Code = voucher.Code,
                Name = voucher.Name,
                DiscountType = voucher.DiscountType,
                DiscountValue = voucher.DiscountValue,
                MaxDiscountAmount = voucher.MaxDiscountAmount,
                OriginalAmount = coursePrice,
                DiscountAmount = discountAmount,
                FinalAmount = finalAmount
            },
            voucher);
    }

    private static ValidateVoucherResponse Invalid(string code, decimal originalAmount, string message) => new()
    {
        IsValid = false,
        Code = code,
        Message = message,
        OriginalAmount = originalAmount,
        DiscountAmount = 0m,
        FinalAmount = originalAmount
    };

    private static string NormalizeCode(string? raw)
    {
        return string.IsNullOrWhiteSpace(raw) ? string.Empty : raw.Trim().ToUpperInvariant();
    }

    private static bool IsValidCodeFormat(string code)
    {
        return code.Length is >= 3 and <= 40 && ValidCodeRegex().IsMatch(code);
    }

    [GeneratedRegex("^[A-Z0-9_-]+$")]
    private static partial Regex ValidCodeRegex();

    private async Task<VoucherDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = CreateSeededDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<VoucherDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = CreateSeededDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.Vouchers ??= [];
            parsed.Usages ??= [];
            foreach (var v in parsed.Vouchers)
            {
                v.ApplicableCourseIds ??= [];
            }

            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khởi tạo lại dữ liệu voucher.", _filePath);
            var fallback = CreateSeededDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private static VoucherDocument CreateSeededDocument()
    {
        var now = DateTime.UtcNow;
        return new VoucherDocument
        {
            Seeded = true,
            Vouchers =
            [
                new VoucherRecord
                {
                    VoucherId = "vch_welcome15",
                    Code = "WELCOME15",
                    Name = "Ưu đãi học viên mới — Giảm 15%",
                    Description = "Giảm 15% học phí (tối đa 250.000 ₫) cho tất cả khóa học trả phí trên English Lab AI.",
                    DiscountType = VoucherDiscountTypes.Percentage,
                    DiscountValue = 15m,
                    MaxDiscountAmount = 250000m,
                    MinOrderAmount = 0m,
                    ApplyToAllCourses = true,
                    ApplicableCourseIds = [],
                    StartAt = now.AddDays(-7),
                    EndAt = now.AddDays(90),
                    MaxTotalUses = 200,
                    MaxUsesPerUser = 1,
                    IsActive = true,
                    IsPublic = true,
                    CreatedAt = now.AddDays(-7)
                },
                new VoucherRecord
                {
                    VoucherId = "vch_el100k",
                    Code = "ENGLISH100K",
                    Name = "Trợ giá học phí 100.000 ₫",
                    Description = "Giảm thẳng 100.000 ₫ cho các khóa học có học phí từ 500.000 ₫ trở lên.",
                    DiscountType = VoucherDiscountTypes.FixedAmount,
                    DiscountValue = 100000m,
                    MaxDiscountAmount = null,
                    MinOrderAmount = 500000m,
                    ApplyToAllCourses = true,
                    ApplicableCourseIds = [],
                    StartAt = now.AddDays(-3),
                    EndAt = now.AddDays(60),
                    MaxTotalUses = 100,
                    MaxUsesPerUser = 1,
                    IsActive = true,
                    IsPublic = true,
                    CreatedAt = now.AddDays(-3)
                },
                new VoucherRecord
                {
                    VoucherId = "vch_vip30",
                    Code = "VIP30",
                    Name = "Mã tri ân riêng tư — Giảm 30%",
                    Description = "Mã ưu đãi nội bộ gửi trực tiếp cho học viên thân thiết (giảm 30%, tối đa 500.000 ₫).",
                    DiscountType = VoucherDiscountTypes.Percentage,
                    DiscountValue = 30m,
                    MaxDiscountAmount = 500000m,
                    MinOrderAmount = 0m,
                    ApplyToAllCourses = true,
                    ApplicableCourseIds = [],
                    StartAt = now.AddDays(-1),
                    EndAt = now.AddDays(45),
                    MaxTotalUses = 30,
                    MaxUsesPerUser = 1,
                    IsActive = true,
                    IsPublic = false,
                    CreatedAt = now.AddDays(-1)
                }
            ],
            Usages = []
        };
    }

    private async Task SaveUnlockedAsync(VoucherDocument document, CancellationToken ct)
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

    private static VoucherRecord CloneVoucher(VoucherRecord s) => new()
    {
        VoucherId = s.VoucherId,
        Code = s.Code,
        Name = s.Name,
        Description = s.Description,
        DiscountType = s.DiscountType,
        DiscountValue = s.DiscountValue,
        MaxDiscountAmount = s.MaxDiscountAmount,
        MinOrderAmount = s.MinOrderAmount,
        ApplyToAllCourses = s.ApplyToAllCourses,
        ApplicableCourseIds = s.ApplicableCourseIds.ToList(),
        StartAt = s.StartAt,
        EndAt = s.EndAt,
        MaxTotalUses = s.MaxTotalUses,
        MaxUsesPerUser = s.MaxUsesPerUser,
        IsActive = s.IsActive,
        IsPublic = s.IsPublic,
        CreatedAt = s.CreatedAt,
        UpdatedAt = s.UpdatedAt
    };

    private static VoucherUsageRecord CloneUsage(VoucherUsageRecord s) => new()
    {
        UsageId = s.UsageId,
        VoucherId = s.VoucherId,
        VoucherCode = s.VoucherCode,
        OrderId = s.OrderId,
        OrderCode = s.OrderCode,
        UserId = s.UserId,
        StudentName = s.StudentName,
        StudentEmail = s.StudentEmail,
        CourseId = s.CourseId,
        CourseTitle = s.CourseTitle,
        OriginalAmount = s.OriginalAmount,
        DiscountAmount = s.DiscountAmount,
        FinalAmount = s.FinalAmount,
        Status = s.Status,
        CreatedAt = s.CreatedAt,
        RedeemedAt = s.RedeemedAt,
        ReleasedAt = s.ReleasedAt
    };

    private sealed class VoucherDocument
    {
        public bool Seeded { get; set; }
        public List<VoucherRecord> Vouchers { get; set; } = [];
        public List<VoucherUsageRecord> Usages { get; set; } = [];
    }
}
