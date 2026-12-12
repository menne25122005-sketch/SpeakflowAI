using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Admin.Categories;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/categories")]
public class AdminCategoriesController : ControllerBase
{
    private readonly ICategoryService _categoryService;

    public AdminCategoriesController(ICategoryService categoryService)
    {
        _categoryService = categoryService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminCategoryListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCategories(
        [FromQuery] string? search,
        [FromQuery] bool? isActive,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.GetCategoriesAsync(search, isActive, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{categoryId:int}")]
    [ProducesResponseType(typeof(CategoryWithDetailsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCategoryById(int categoryId, CancellationToken cancellationToken)
    {
        var result = await _categoryService.GetCategoryByIdAsync(categoryId, cancellationToken);
        return ToActionResult(result, "Không tìm thấy danh mục");
    }

    [HttpPost]
    [ProducesResponseType(typeof(CategoryItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateCategory(
        [FromBody] SaveCategoryRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.CreateCategoryAsync(request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return ToErrorResult(result, "Không thể tạo danh mục");
        }

        return CreatedAtAction(nameof(GetCategoryById), new { categoryId = result.Data.CategoryId }, result.Data);
    }

    [HttpPut("{categoryId:int}")]
    [ProducesResponseType(typeof(CategoryItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateCategory(
        int categoryId,
        [FromBody] SaveCategoryRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.UpdateCategoryAsync(
            categoryId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        return ToActionResult(result, "Không thể cập nhật danh mục");
    }

    [HttpPatch("{categoryId:int}/toggle-status")]
    [ProducesResponseType(typeof(CategoryItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ToggleCategoryStatus(
        int categoryId,
        [FromBody] ToggleCategoryStatusRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.ToggleCategoryStatusAsync(
            categoryId,
            request?.IsActive,
            User.GetRequiredUserId(),
            cancellationToken);

        return ToActionResult(result, "Không thể đổi trạng thái danh mục");
    }

    [HttpDelete("{categoryId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteCategory(int categoryId, CancellationToken cancellationToken)
    {
        var result = await _categoryService.DeleteCategoryAsync(categoryId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return ToErrorResult(result, "Không thể xóa danh mục");
        }

        return NoContent();
    }

    [HttpGet("{categoryId:int}/details")]
    [ProducesResponseType(typeof(AdminCategoryDetailListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCategoryDetails(
        int categoryId,
        [FromQuery] string? search,
        [FromQuery] bool? isActive,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.GetCategoryDetailsAsync(categoryId, search, isActive, cancellationToken);
        return ToActionResult(result, "Không thể tải danh mục chi tiết");
    }

    [HttpPost("{categoryId:int}/details")]
    [ProducesResponseType(typeof(CategoryDetailItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateCategoryDetail(
        int categoryId,
        [FromBody] SaveCategoryDetailRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.CreateCategoryDetailAsync(
            categoryId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return ToErrorResult(result, "Không thể tạo danh mục chi tiết");
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPut("{categoryId:int}/details/{detailId:int}")]
    [ProducesResponseType(typeof(CategoryDetailItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateCategoryDetail(
        int categoryId,
        int detailId,
        [FromBody] SaveCategoryDetailRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.UpdateCategoryDetailAsync(
            categoryId,
            detailId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        return ToActionResult(result, "Không thể cập nhật danh mục chi tiết");
    }

    [HttpPatch("{categoryId:int}/details/{detailId:int}/toggle-status")]
    [ProducesResponseType(typeof(CategoryDetailItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ToggleCategoryDetailStatus(
        int categoryId,
        int detailId,
        [FromBody] ToggleCategoryStatusRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.ToggleCategoryDetailStatusAsync(
            categoryId,
            detailId,
            request?.IsActive,
            User.GetRequiredUserId(),
            cancellationToken);

        return ToActionResult(result, "Không thể đổi trạng thái danh mục chi tiết");
    }

    [HttpDelete("{categoryId:int}/details/{detailId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteCategoryDetail(
        int categoryId,
        int detailId,
        CancellationToken cancellationToken)
    {
        var result = await _categoryService.DeleteCategoryDetailAsync(
            categoryId,
            detailId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded)
        {
            return ToErrorResult(result, "Không thể xóa danh mục chi tiết");
        }

        return NoContent();
    }

    private IActionResult ToActionResult<T>(CategoryServiceResult<T> result, string errorTitle)
    {
        if (!result.Succeeded || result.Data is null)
        {
            return ToErrorResult(result, errorTitle);
        }

        return Ok(result.Data);
    }

    private IActionResult ToErrorResult<T>(CategoryServiceResult<T> result, string errorTitle)
    {
        var statusCode = result.Status switch
        {
            CategoryServiceStatus.NotFound => StatusCodes.Status404NotFound,
            CategoryServiceStatus.Conflict => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(
            title: errorTitle,
            detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
            statusCode: statusCode);
    }
}
