using System.Text.RegularExpressions;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Categories;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public partial class CategoryService : ICategoryService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IAuditLogService _auditLogService;

    public CategoryService(ApplicationDbContext dbContext, IAuditLogService auditLogService)
    {
        _dbContext = dbContext;
        _auditLogService = auditLogService;
    }

    public async Task<AdminCategoryListResponse> GetCategoriesAsync(
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default)
    {
        var totalCategories = await _dbContext.Categories.AsNoTracking().CountAsync(cancellationToken);
        var activeCategories = await _dbContext.Categories.AsNoTracking().CountAsync(c => c.IsActive, cancellationToken);
        var totalDetails = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(cancellationToken);
        var activeDetails = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(d => d.IsActive, cancellationToken);

        var query = _dbContext.Categories.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim()}%";
            query = query.Where(c =>
                EF.Functions.ILike(c.Code, pattern) ||
                EF.Functions.ILike(c.Name, pattern) ||
                (c.Description != null && EF.Functions.ILike(c.Description, pattern)));
        }

        if (isActive.HasValue)
        {
            query = query.Where(c => c.IsActive == isActive.Value);
        }

        var items = await query
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.CategoryId)
            .Select(c => new CategoryItemResponse
            {
                CategoryId = c.CategoryId,
                Code = c.Code,
                Name = c.Name,
                Description = c.Description,
                SortOrder = c.SortOrder,
                IsActive = c.IsActive,
                DetailCount = c.Details.Count,
                ActiveDetailCount = c.Details.Count(d => d.IsActive),
                CreatedAt = c.CreatedAt,
                UpdatedAt = c.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        return new AdminCategoryListResponse
        {
            TotalCategories = totalCategories,
            ActiveCategories = activeCategories,
            TotalDetails = totalDetails,
            ActiveDetails = activeDetails,
            Items = items
        };
    }

    public async Task<CategoryServiceResult<CategoryWithDetailsResponse>> GetCategoryByIdAsync(
        int categoryId,
        CancellationToken cancellationToken = default)
    {
        var category = await _dbContext.Categories
            .AsNoTracking()
            .Include(c => c.Details)
            .FirstOrDefaultAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (category is null)
        {
            return CategoryServiceResult<CategoryWithDetailsResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục #{categoryId}.");
        }

        var orderedDetails = category.Details
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.CategoryDetailId)
            .Select(MapDetail)
            .ToList();

        return CategoryServiceResult<CategoryWithDetailsResponse>.Success(new CategoryWithDetailsResponse
        {
            CategoryId = category.CategoryId,
            Code = category.Code,
            Name = category.Name,
            Description = category.Description,
            SortOrder = category.SortOrder,
            IsActive = category.IsActive,
            DetailCount = orderedDetails.Count,
            ActiveDetailCount = orderedDetails.Count(d => d.IsActive),
            CreatedAt = category.CreatedAt,
            UpdatedAt = category.UpdatedAt,
            Details = orderedDetails
        });
    }

    public async Task<CategoryServiceResult<CategoryItemResponse>> CreateCategoryAsync(
        SaveCategoryRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var normalizedCode = NormalizeCode(request.Code);
        if (!IsValidCode(normalizedCode))
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Mã danh mục chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc gạch nối (-), độ dài 2–50 ký tự.");
        }

        var trimmedName = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Tên danh mục không được để trống.");
        }

        var codeExists = await _dbContext.Categories
            .AsNoTracking()
            .AnyAsync(c => c.Code == normalizedCode, cancellationToken);

        if (codeExists)
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.Conflict,
                $"Mã danh mục '{normalizedCode}' đã tồn tại trong hệ thống.");
        }

        var entity = new Category
        {
            Code = normalizedCode,
            Name = trimmedName,
            Description = NormalizeNullable(request.Description),
            SortOrder = request.SortOrder,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Categories.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "Category.Create",
            "Category",
            entity.CategoryId,
            new { entity.Code, entity.Name, entity.SortOrder, entity.IsActive },
            cancellationToken);

        return CategoryServiceResult<CategoryItemResponse>.Success(MapCategory(entity, 0, 0));
    }

    public async Task<CategoryServiceResult<CategoryItemResponse>> UpdateCategoryAsync(
        int categoryId,
        SaveCategoryRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Categories
            .FirstOrDefaultAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục #{categoryId}.");
        }

        var normalizedCode = NormalizeCode(request.Code);
        if (!IsValidCode(normalizedCode))
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Mã danh mục chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc gạch nối (-), độ dài 2–50 ký tự.");
        }

        var trimmedName = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Tên danh mục không được để trống.");
        }

        var codeExists = await _dbContext.Categories
            .AsNoTracking()
            .AnyAsync(c => c.CategoryId != categoryId && c.Code == normalizedCode, cancellationToken);

        if (codeExists)
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.Conflict,
                $"Mã danh mục '{normalizedCode}' đã được sử dụng bởi danh mục khác.");
        }

        entity.Code = normalizedCode;
        entity.Name = trimmedName;
        entity.Description = NormalizeNullable(request.Description);
        entity.SortOrder = request.SortOrder;
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "Category.Update",
            "Category",
            entity.CategoryId,
            new { entity.Code, entity.Name, entity.SortOrder, entity.IsActive },
            cancellationToken);

        var detailCount = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(d => d.CategoryId == categoryId, cancellationToken);
        var activeDetailCount = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(d => d.CategoryId == categoryId && d.IsActive, cancellationToken);

        return CategoryServiceResult<CategoryItemResponse>.Success(MapCategory(entity, detailCount, activeDetailCount));
    }

    public async Task<CategoryServiceResult<CategoryItemResponse>> ToggleCategoryStatusAsync(
        int categoryId,
        bool? isActive,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Categories
            .FirstOrDefaultAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<CategoryItemResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục #{categoryId}.");
        }

        entity.IsActive = isActive ?? !entity.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "Category.ToggleStatus",
            "Category",
            entity.CategoryId,
            new { entity.Code, entity.IsActive },
            cancellationToken);

        var detailCount = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(d => d.CategoryId == categoryId, cancellationToken);
        var activeDetailCount = await _dbContext.CategoryDetails.AsNoTracking().CountAsync(d => d.CategoryId == categoryId && d.IsActive, cancellationToken);

        return CategoryServiceResult<CategoryItemResponse>.Success(MapCategory(entity, detailCount, activeDetailCount));
    }

    public async Task<CategoryServiceResult<bool>> DeleteCategoryAsync(
        int categoryId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Categories
            .FirstOrDefaultAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<bool>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục #{categoryId}.");
        }

        var detailCount = await _dbContext.CategoryDetails
            .AsNoTracking()
            .CountAsync(d => d.CategoryId == categoryId, cancellationToken);

        if (detailCount > 0)
        {
            return CategoryServiceResult<bool>.Fail(
                CategoryServiceStatus.Conflict,
                $"Danh mục '{entity.Name}' đang có {detailCount} danh mục chi tiết. Vui lòng xóa toàn bộ mục chi tiết trước khi xóa danh mục cha.");
        }

        var deletedCode = entity.Code;
        var deletedName = entity.Name;

        _dbContext.Categories.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "Category.Delete",
            "Category",
            categoryId,
            new { Code = deletedCode, Name = deletedName },
            cancellationToken);

        return CategoryServiceResult<bool>.Success(true);
    }

    public async Task<CategoryServiceResult<AdminCategoryDetailListResponse>> GetCategoryDetailsAsync(
        int categoryId,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default)
    {
        var category = await _dbContext.Categories
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (category is null)
        {
            return CategoryServiceResult<AdminCategoryDetailListResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục #{categoryId}.");
        }

        var totalDetailCount = await _dbContext.CategoryDetails
            .AsNoTracking()
            .CountAsync(d => d.CategoryId == categoryId, cancellationToken);
        var activeDetailCount = await _dbContext.CategoryDetails
            .AsNoTracking()
            .CountAsync(d => d.CategoryId == categoryId && d.IsActive, cancellationToken);

        var query = _dbContext.CategoryDetails
            .AsNoTracking()
            .Where(d => d.CategoryId == categoryId);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim()}%";
            query = query.Where(d =>
                EF.Functions.ILike(d.Code, pattern) ||
                EF.Functions.ILike(d.Name, pattern) ||
                (d.Value != null && EF.Functions.ILike(d.Value, pattern)) ||
                (d.Description != null && EF.Functions.ILike(d.Description, pattern)));
        }

        if (isActive.HasValue)
        {
            query = query.Where(d => d.IsActive == isActive.Value);
        }

        var items = await query
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.CategoryDetailId)
            .Select(d => new CategoryDetailItemResponse
            {
                CategoryDetailId = d.CategoryDetailId,
                CategoryId = d.CategoryId,
                Code = d.Code,
                Name = d.Name,
                Value = d.Value,
                Description = d.Description,
                SortOrder = d.SortOrder,
                IsActive = d.IsActive,
                CreatedAt = d.CreatedAt,
                UpdatedAt = d.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        return CategoryServiceResult<AdminCategoryDetailListResponse>.Success(new AdminCategoryDetailListResponse
        {
            Category = MapCategory(category, totalDetailCount, activeDetailCount),
            TotalItems = items.Count,
            Items = items
        });
    }

    public async Task<CategoryServiceResult<CategoryDetailItemResponse>> CreateCategoryDetailAsync(
        int categoryId,
        SaveCategoryDetailRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var categoryExists = await _dbContext.Categories
            .AsNoTracking()
            .AnyAsync(c => c.CategoryId == categoryId, cancellationToken);

        if (!categoryExists)
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục cha #{categoryId}.");
        }

        var normalizedCode = NormalizeCode(request.Code);
        if (!IsValidCode(normalizedCode))
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Mã danh mục chi tiết chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc gạch nối (-), độ dài 2–50 ký tự.");
        }

        var trimmedName = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Tên danh mục chi tiết không được để trống.");
        }

        var codeExists = await _dbContext.CategoryDetails
            .AsNoTracking()
            .AnyAsync(d => d.CategoryId == categoryId && d.Code == normalizedCode, cancellationToken);

        if (codeExists)
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.Conflict,
                $"Mã chi tiết '{normalizedCode}' đã tồn tại trong danh mục này.");
        }

        var entity = new CategoryDetail
        {
            CategoryId = categoryId,
            Code = normalizedCode,
            Name = trimmedName,
            Value = NormalizeNullable(request.Value),
            Description = NormalizeNullable(request.Description),
            SortOrder = request.SortOrder,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.CategoryDetails.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CategoryDetail.Create",
            "CategoryDetail",
            entity.CategoryDetailId,
            new { entity.CategoryId, entity.Code, entity.Name, entity.Value, entity.SortOrder, entity.IsActive },
            cancellationToken);

        return CategoryServiceResult<CategoryDetailItemResponse>.Success(MapDetail(entity));
    }

    public async Task<CategoryServiceResult<CategoryDetailItemResponse>> UpdateCategoryDetailAsync(
        int categoryId,
        int detailId,
        SaveCategoryDetailRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.CategoryDetails
            .FirstOrDefaultAsync(d => d.CategoryId == categoryId && d.CategoryDetailId == detailId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục chi tiết #{detailId} thuộc danh mục #{categoryId}.");
        }

        var normalizedCode = NormalizeCode(request.Code);
        if (!IsValidCode(normalizedCode))
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Mã danh mục chi tiết chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc gạch nối (-), độ dài 2–50 ký tự.");
        }

        var trimmedName = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.BadRequest,
                "Tên danh mục chi tiết không được để trống.");
        }

        var codeExists = await _dbContext.CategoryDetails
            .AsNoTracking()
            .AnyAsync(d => d.CategoryId == categoryId && d.CategoryDetailId != detailId && d.Code == normalizedCode, cancellationToken);

        if (codeExists)
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.Conflict,
                $"Mã chi tiết '{normalizedCode}' đã được sử dụng trong danh mục này.");
        }

        entity.Code = normalizedCode;
        entity.Name = trimmedName;
        entity.Value = NormalizeNullable(request.Value);
        entity.Description = NormalizeNullable(request.Description);
        entity.SortOrder = request.SortOrder;
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CategoryDetail.Update",
            "CategoryDetail",
            entity.CategoryDetailId,
            new { entity.CategoryId, entity.Code, entity.Name, entity.Value, entity.SortOrder, entity.IsActive },
            cancellationToken);

        return CategoryServiceResult<CategoryDetailItemResponse>.Success(MapDetail(entity));
    }

    public async Task<CategoryServiceResult<CategoryDetailItemResponse>> ToggleCategoryDetailStatusAsync(
        int categoryId,
        int detailId,
        bool? isActive,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.CategoryDetails
            .FirstOrDefaultAsync(d => d.CategoryId == categoryId && d.CategoryDetailId == detailId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<CategoryDetailItemResponse>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục chi tiết #{detailId} thuộc danh mục #{categoryId}.");
        }

        entity.IsActive = isActive ?? !entity.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CategoryDetail.ToggleStatus",
            "CategoryDetail",
            entity.CategoryDetailId,
            new { entity.CategoryId, entity.Code, entity.IsActive },
            cancellationToken);

        return CategoryServiceResult<CategoryDetailItemResponse>.Success(MapDetail(entity));
    }

    public async Task<CategoryServiceResult<bool>> DeleteCategoryDetailAsync(
        int categoryId,
        int detailId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.CategoryDetails
            .FirstOrDefaultAsync(d => d.CategoryId == categoryId && d.CategoryDetailId == detailId, cancellationToken);

        if (entity is null)
        {
            return CategoryServiceResult<bool>.Fail(
                CategoryServiceStatus.NotFound,
                $"Không tìm thấy danh mục chi tiết #{detailId} thuộc danh mục #{categoryId}.");
        }

        var deletedCode = entity.Code;
        var deletedName = entity.Name;

        _dbContext.CategoryDetails.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CategoryDetail.Delete",
            "CategoryDetail",
            detailId,
            new { CategoryId = categoryId, Code = deletedCode, Name = deletedName },
            cancellationToken);

        return CategoryServiceResult<bool>.Success(true);
    }

    private static string NormalizeCode(string code)
    {
        return WhitespaceRegex().Replace(code.Trim(), "_").ToUpperInvariant();
    }

    private static bool IsValidCode(string code)
    {
        return code.Length is >= 2 and <= 50 && ValidCodeRegex().IsMatch(code);
    }

    private static string? NormalizeNullable(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrWhiteSpace(trimmed) ? null : trimmed;
    }

    private static CategoryItemResponse MapCategory(Category c, int detailCount, int activeDetailCount) => new()
    {
        CategoryId = c.CategoryId,
        Code = c.Code,
        Name = c.Name,
        Description = c.Description,
        SortOrder = c.SortOrder,
        IsActive = c.IsActive,
        DetailCount = detailCount,
        ActiveDetailCount = activeDetailCount,
        CreatedAt = c.CreatedAt,
        UpdatedAt = c.UpdatedAt
    };

    private static CategoryDetailItemResponse MapDetail(CategoryDetail d) => new()
    {
        CategoryDetailId = d.CategoryDetailId,
        CategoryId = d.CategoryId,
        Code = d.Code,
        Name = d.Name,
        Value = d.Value,
        Description = d.Description,
        SortOrder = d.SortOrder,
        IsActive = d.IsActive,
        CreatedAt = d.CreatedAt,
        UpdatedAt = d.UpdatedAt
    };

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhitespaceRegex();

    [GeneratedRegex(@"^[A-Z0-9_-]{2,50}$")]
    private static partial Regex ValidCodeRegex();
}
