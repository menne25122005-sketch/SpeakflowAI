using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Categories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/v1/categories")]
public class CategoriesController : ControllerBase
{
    private readonly ApplicationDbContext _dbContext;

    public CategoriesController(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    /// <summary>
    /// Trả về danh sách các mục chi tiết đang hoạt động theo mã danh mục (VD: COURSE_PROGRAM, COURSE_LEVEL).
    /// </summary>
    [HttpGet("{code}/details")]
    [ProducesResponseType(typeof(List<CategoryDetailItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetActiveDetailsByCode(string code, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(code))
        {
            return Ok(new List<CategoryDetailItemResponse>());
        }

        var normalizedCode = code.Trim().ToUpperInvariant();

        var items = await _dbContext.CategoryDetails
            .AsNoTracking()
            .Where(d => d.IsActive && d.Category.IsActive && d.Category.Code == normalizedCode)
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

        return Ok(items);
    }
}
