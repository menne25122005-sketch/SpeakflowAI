using EnglishLabAI.DTOs.Admin.Categories;

namespace EnglishLabAI.Services.Interfaces;

public enum CategoryServiceStatus
{
    Ok,
    NotFound,
    BadRequest,
    Conflict
}

public sealed record CategoryServiceResult<T>(
    bool Succeeded,
    CategoryServiceStatus Status,
    T? Data = default,
    string? ErrorMessage = null)
{
    public static CategoryServiceResult<T> Success(T data) => new(true, CategoryServiceStatus.Ok, data);
    public static CategoryServiceResult<T> Fail(CategoryServiceStatus status, string errorMessage) =>
        new(false, status, default, errorMessage);
}

public interface ICategoryService
{
    Task<AdminCategoryListResponse> GetCategoriesAsync(
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryWithDetailsResponse>> GetCategoryByIdAsync(
        int categoryId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryItemResponse>> CreateCategoryAsync(
        SaveCategoryRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryItemResponse>> UpdateCategoryAsync(
        int categoryId,
        SaveCategoryRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryItemResponse>> ToggleCategoryStatusAsync(
        int categoryId,
        bool? isActive,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<bool>> DeleteCategoryAsync(
        int categoryId,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<AdminCategoryDetailListResponse>> GetCategoryDetailsAsync(
        int categoryId,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryDetailItemResponse>> CreateCategoryDetailAsync(
        int categoryId,
        SaveCategoryDetailRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryDetailItemResponse>> UpdateCategoryDetailAsync(
        int categoryId,
        int detailId,
        SaveCategoryDetailRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<CategoryDetailItemResponse>> ToggleCategoryDetailStatusAsync(
        int categoryId,
        int detailId,
        bool? isActive,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<CategoryServiceResult<bool>> DeleteCategoryDetailAsync(
        int categoryId,
        int detailId,
        int adminId,
        CancellationToken cancellationToken = default);
}
