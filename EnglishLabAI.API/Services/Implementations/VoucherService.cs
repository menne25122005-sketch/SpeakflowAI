using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Vouchers;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class VoucherService : IVoucherService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IVoucherStore _store;
    private readonly IAuditLogService _auditLogService;

    public VoucherService(
        ApplicationDbContext dbContext,
        IVoucherStore store,
        IAuditLogService auditLogService)
    {
        _dbContext = dbContext;
        _store = store;
        _auditLogService = auditLogService;
    }

    public async Task<List<PublicCourseVoucherItemResponse>> GetPublicVouchersForCourseAsync(
        int courseId,
        int? currentUserId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId && c.Status == "Published")
            .Select(c => new { c.CourseId, c.Price })
            .FirstOrDefaultAsync(cancellationToken);

        if (course is null || course.Price <= 0m)
        {
            return [];
        }

        var (vouchers, usages) = await _store.GetSnapshotAsync(cancellationToken);
        var utcNow = DateTime.UtcNow;

        var activeUsagesByVoucher = usages
            .Where(u => u.Status != VoucherUsageStatuses.Released)
            .GroupBy(u => u.VoucherId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        var items = new List<PublicCourseVoucherItemResponse>();

        foreach (var v in vouchers)
        {
            if (!v.IsPublic || !v.IsActive) continue;
            if (v.StartAt.HasValue && utcNow < v.StartAt.Value) continue;
            if (v.EndAt.HasValue && utcNow > v.EndAt.Value) continue;
            if (!v.ApplyToAllCourses && !v.ApplicableCourseIds.Contains(courseId)) continue;
            if (course.Price < v.MinOrderAmount) continue;

            activeUsagesByVoucher.TryGetValue(v.VoucherId, out var vUsages);
            vUsages ??= [];

            if (v.MaxTotalUses > 0 && vUsages.Count >= v.MaxTotalUses) continue;

            if (currentUserId.HasValue && v.MaxUsesPerUser > 0)
            {
                var usedByUser = vUsages.Count(u => u.UserId == currentUserId.Value);
                if (usedByUser >= v.MaxUsesPerUser) continue;
            }

            var discount = JsonVoucherStore.CalculateDiscountAmount(v, course.Price);
            if (discount <= 0m) continue;

            items.Add(new PublicCourseVoucherItemResponse
            {
                VoucherId = v.VoucherId,
                Code = v.Code,
                Name = v.Name,
                Description = v.Description,
                DiscountType = v.DiscountType,
                DiscountValue = v.DiscountValue,
                MaxDiscountAmount = v.MaxDiscountAmount,
                MinOrderAmount = v.MinOrderAmount,
                EndAt = v.EndAt,
                RemainingUses = v.MaxTotalUses > 0 ? Math.Max(0, v.MaxTotalUses - vUsages.Count) : null,
                EstimatedDiscountAmount = discount,
                EstimatedFinalAmount = Math.Max(0m, course.Price - discount)
            });
        }

        return items
            .OrderByDescending(i => i.EstimatedDiscountAmount)
            .ThenBy(i => i.EndAt ?? DateTime.MaxValue)
            .ToList();
    }

    public async Task<ValidateVoucherResponse> ValidateVoucherForCourseAsync(
        int courseId,
        string code,
        int currentUserId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId && c.Status == "Published")
            .Select(c => new { c.CourseId, c.Price })
            .FirstOrDefaultAsync(cancellationToken);

        if (course is null)
        {
            return new ValidateVoucherResponse
            {
                IsValid = false,
                Code = code?.Trim().ToUpperInvariant() ?? string.Empty,
                Message = "Khóa học không tồn tại hoặc chưa được xuất bản."
            };
        }

        return await _store.ValidateOnlyAsync(
            code,
            course.CourseId,
            course.Price,
            currentUserId,
            excludeOrderId: null,
            cancellationToken);
    }

    public async Task<AdminVoucherListResponse> GetAdminVouchersAsync(
        string? status,
        int? courseId,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var (vouchers, usages) = await _store.GetSnapshotAsync(cancellationToken);
        var courseTitles = await _dbContext.Courses
            .AsNoTracking()
            .ToDictionaryAsync(c => c.CourseId, c => c.Title, cancellationToken);

        var utcNow = DateTime.UtcNow;
        var mappedAll = vouchers
            .OrderByDescending(v => v.CreatedAt)
            .Select(v => MapAdminItem(v, usages, courseTitles, utcNow))
            .ToList();

        var totalCount = mappedAll.Count;
        var activeCount = mappedAll.Count(v => v.LifecycleState == VoucherLifecycleStates.Active);
        var totalRedeemedUses = mappedAll.Sum(v => v.RedeemedCount);
        var totalDiscountGiven = mappedAll.Sum(v => v.TotalDiscountGiven);

        IEnumerable<AdminVoucherItemResponse> filtered = mappedAll;

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            filtered = filtered.Where(v => string.Equals(v.LifecycleState, s, StringComparison.OrdinalIgnoreCase));
        }

        if (courseId.HasValue && courseId.Value > 0)
        {
            filtered = filtered.Where(v =>
                v.ApplyToAllCourses || v.ApplicableCourseIds.Contains(courseId.Value));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filtered = filtered.Where(v =>
                v.Code.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                v.Name.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (v.Description?.Contains(kw, StringComparison.OrdinalIgnoreCase) ?? false));
        }

        return new AdminVoucherListResponse
        {
            TotalCount = totalCount,
            ActiveCount = activeCount,
            TotalRedeemedUses = totalRedeemedUses,
            TotalDiscountGiven = totalDiscountGiven,
            Vouchers = filtered.ToList()
        };
    }

    public async Task<AdminVoucherDetailResponse?> GetAdminVoucherDetailAsync(
        string voucherId,
        CancellationToken cancellationToken = default)
    {
        var (vouchers, usages) = await _store.GetSnapshotAsync(cancellationToken);
        var match = vouchers.FirstOrDefault(v =>
            string.Equals(v.VoucherId, voucherId, StringComparison.OrdinalIgnoreCase));
        if (match is null) return null;

        var courseTitles = await _dbContext.Courses
            .AsNoTracking()
            .ToDictionaryAsync(c => c.CourseId, c => c.Title, cancellationToken);

        var mapped = MapAdminItem(match, usages, courseTitles, DateTime.UtcNow);
        var voucherUsages = usages
            .Where(u => string.Equals(u.VoucherId, match.VoucherId, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(u => u.CreatedAt)
            .Select(u => new AdminVoucherUsageItemResponse
            {
                UsageId = u.UsageId,
                VoucherId = u.VoucherId,
                VoucherCode = u.VoucherCode,
                OrderId = u.OrderId,
                OrderCode = u.OrderCode,
                UserId = u.UserId,
                StudentName = u.StudentName,
                StudentEmail = u.StudentEmail,
                CourseId = u.CourseId,
                CourseTitle = u.CourseTitle,
                OriginalAmount = u.OriginalAmount,
                DiscountAmount = u.DiscountAmount,
                FinalAmount = u.FinalAmount,
                Status = u.Status,
                CreatedAt = u.CreatedAt,
                RedeemedAt = u.RedeemedAt
            })
            .ToList();

        return new AdminVoucherDetailResponse
        {
            Voucher = mapped,
            Usages = voucherUsages
        };
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> CreateAdminVoucherAsync(
        UpsertVoucherRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var validation = await ValidateAndBuildRecordAsync(request, cancellationToken);
        if (!validation.Succeeded || validation.Record is null)
        {
            return (false, validation.ErrorMessage, StatusCodes.Status400BadRequest, null);
        }

        var created = await _store.CreateAsync(validation.Record, cancellationToken);
        if (!created.Succeeded || created.Record is null)
        {
            return (false, created.ErrorMessage, created.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            adminUserId,
            "CreateVoucher",
            "Voucher",
            null,
            new
            {
                created.Record.VoucherId,
                created.Record.Code,
                created.Record.DiscountType,
                created.Record.DiscountValue,
                created.Record.ApplyToAllCourses,
                created.Record.ApplicableCourseIds
            },
            cancellationToken);

        var courseTitles = await _dbContext.Courses
            .AsNoTracking()
            .ToDictionaryAsync(c => c.CourseId, c => c.Title, cancellationToken);

        return (true, null, StatusCodes.Status201Created, MapAdminItem(created.Record, [], courseTitles, DateTime.UtcNow));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> UpdateAdminVoucherAsync(
        string voucherId,
        UpsertVoucherRequest request,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var validation = await ValidateAndBuildRecordAsync(request, cancellationToken);
        if (!validation.Succeeded || validation.Record is null)
        {
            return (false, validation.ErrorMessage, StatusCodes.Status400BadRequest, null);
        }

        var updated = await _store.UpdateAsync(voucherId, validation.Record, cancellationToken);
        if (!updated.Succeeded || updated.Record is null)
        {
            return (false, updated.ErrorMessage, updated.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            adminUserId,
            "UpdateVoucher",
            "Voucher",
            null,
            new
            {
                updated.Record.VoucherId,
                updated.Record.Code,
                updated.Record.IsActive,
                updated.Record.EndAt,
                updated.Record.MaxTotalUses
            },
            cancellationToken);

        var (_, usages) = await _store.GetSnapshotAsync(cancellationToken);
        var courseTitles = await _dbContext.Courses
            .AsNoTracking()
            .ToDictionaryAsync(c => c.CourseId, c => c.Title, cancellationToken);

        return (true, null, StatusCodes.Status200OK, MapAdminItem(updated.Record, usages, courseTitles, DateTime.UtcNow));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, AdminVoucherItemResponse? Data)> ToggleAdminVoucherStatusAsync(
        string voucherId,
        bool isActive,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var result = await _store.ToggleActiveAsync(voucherId, isActive, cancellationToken);
        if (!result.Succeeded || result.Record is null)
        {
            return (false, result.ErrorMessage, result.StatusCode, null);
        }

        await _auditLogService.LogAsync(
            adminUserId,
            isActive ? "EnableVoucher" : "DisableVoucher",
            "Voucher",
            null,
            new { result.Record.VoucherId, result.Record.Code, result.Record.IsActive },
            cancellationToken);

        var (_, usages) = await _store.GetSnapshotAsync(cancellationToken);
        var courseTitles = await _dbContext.Courses
            .AsNoTracking()
            .ToDictionaryAsync(c => c.CourseId, c => c.Title, cancellationToken);

        return (true, null, StatusCodes.Status200OK, MapAdminItem(result.Record, usages, courseTitles, DateTime.UtcNow));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteAdminVoucherAsync(
        string voucherId,
        int adminUserId,
        CancellationToken cancellationToken = default)
    {
        var result = await _store.DeleteAsync(voucherId, cancellationToken);
        if (result.Succeeded)
        {
            await _auditLogService.LogAsync(
                adminUserId,
                "DeleteVoucher",
                "Voucher",
                null,
                new { voucherId },
                cancellationToken);
        }

        return result;
    }

    private async Task<(bool Succeeded, string? ErrorMessage, VoucherRecord? Record)> ValidateAndBuildRecordAsync(
        UpsertVoucherRequest request,
        CancellationToken ct)
    {
        var discountType = VoucherDiscountTypes.Normalize(request.DiscountType);
        if (discountType is null)
        {
            return (false, "Loại giảm giá phải là 'Percentage' hoặc 'FixedAmount'.", null);
        }

        if (discountType == VoucherDiscountTypes.Percentage && (request.DiscountValue <= 0m || request.DiscountValue > 100m))
        {
            return (false, "Mức giảm theo phần trăm phải nằm trong khoảng 1% đến 100%.", null);
        }

        if (discountType == VoucherDiscountTypes.FixedAmount && request.DiscountValue < 1000m)
        {
            return (false, "Mức giảm tiền cố định phải tối thiểu 1.000 ₫.", null);
        }

        if (request.StartAt.HasValue && request.EndAt.HasValue && request.EndAt.Value <= request.StartAt.Value)
        {
            return (false, "Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu.", null);
        }

        var courseIds = (request.ApplicableCourseIds ?? []).Where(id => id > 0).Distinct().ToList();
        if (!request.ApplyToAllCourses)
        {
            if (courseIds.Count == 0)
            {
                return (false, "Vui lòng chọn ít nhất 1 khóa học áp dụng hoặc bật 'Áp dụng toàn bộ khóa học'.", null);
            }

            var existingCount = await _dbContext.Courses
                .AsNoTracking()
                .CountAsync(c => courseIds.Contains(c.CourseId), ct);
            if (existingCount != courseIds.Count)
            {
                return (false, "Danh sách khóa học áp dụng có khóa học không tồn tại.", null);
            }
        }

        return (true, null, new VoucherRecord
        {
            Code = request.Code.Trim().ToUpperInvariant(),
            Name = request.Name.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            DiscountType = discountType,
            DiscountValue = request.DiscountValue,
            MaxDiscountAmount = discountType == VoucherDiscountTypes.Percentage && request.MaxDiscountAmount is > 0m
                ? request.MaxDiscountAmount
                : null,
            MinOrderAmount = Math.Max(0m, request.MinOrderAmount),
            ApplyToAllCourses = request.ApplyToAllCourses,
            ApplicableCourseIds = request.ApplyToAllCourses ? [] : courseIds,
            StartAt = request.StartAt?.ToUniversalTime(),
            EndAt = request.EndAt?.ToUniversalTime(),
            MaxTotalUses = Math.Max(0, request.MaxTotalUses),
            MaxUsesPerUser = Math.Clamp(request.MaxUsesPerUser, 1, 100),
            IsActive = request.IsActive,
            IsPublic = request.IsPublic
        });
    }

    private static AdminVoucherItemResponse MapAdminItem(
        VoucherRecord v,
        IReadOnlyList<VoucherUsageRecord> allUsages,
        IReadOnlyDictionary<int, string> courseTitles,
        DateTime utcNow)
    {
        var vUsages = allUsages
            .Where(u => string.Equals(u.VoucherId, v.VoucherId, StringComparison.OrdinalIgnoreCase))
            .ToList();

        var redeemedCount = vUsages.Count(u => u.Status == VoucherUsageStatuses.Redeemed);
        var reservedCount = vUsages.Count(u => u.Status == VoucherUsageStatuses.Reserved);
        var totalDiscountGiven = vUsages
            .Where(u => u.Status == VoucherUsageStatuses.Redeemed)
            .Sum(u => u.DiscountAmount);

        var lifecycle = JsonVoucherStore.ComputeLifecycleState(v, redeemedCount + reservedCount, utcNow);

        var applicableTitles = v.ApplyToAllCourses
            ? []
            : v.ApplicableCourseIds
                .Select(id => courseTitles.TryGetValue(id, out var title) ? title : $"Khóa #{id}")
                .ToList();

        return new AdminVoucherItemResponse
        {
            VoucherId = v.VoucherId,
            Code = v.Code,
            Name = v.Name,
            Description = v.Description,
            DiscountType = v.DiscountType,
            DiscountValue = v.DiscountValue,
            MaxDiscountAmount = v.MaxDiscountAmount,
            MinOrderAmount = v.MinOrderAmount,
            ApplyToAllCourses = v.ApplyToAllCourses,
            ApplicableCourseIds = v.ApplicableCourseIds,
            ApplicableCourseTitles = applicableTitles,
            StartAt = v.StartAt,
            EndAt = v.EndAt,
            MaxTotalUses = v.MaxTotalUses,
            MaxUsesPerUser = v.MaxUsesPerUser,
            IsActive = v.IsActive,
            IsPublic = v.IsPublic,
            LifecycleState = lifecycle,
            RedeemedCount = redeemedCount,
            ReservedCount = reservedCount,
            TotalDiscountGiven = totalDiscountGiven,
            CreatedAt = v.CreatedAt,
            UpdatedAt = v.UpdatedAt
        };
    }
}
