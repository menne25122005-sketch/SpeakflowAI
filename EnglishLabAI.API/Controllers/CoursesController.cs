using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/courses")]
public class CoursesController : ControllerBase
{
    private readonly ILearningProgressService _learningService;

    public CoursesController(ILearningProgressService learningService)
    {
        _learningService = learningService;
    }

    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType(typeof(CourseCatalogResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCatalog(
        [FromQuery] string? search,
        [FromQuery] string? level,
        [FromQuery] int? programDetailId,
        CancellationToken cancellationToken)
    {
        var catalog = await _learningService.GetPublishedCatalogAsync(
            search,
            level,
            programDetailId,
            User.TryGetUserId(),
            cancellationToken);

        return Ok(catalog);
    }

    [AllowAnonymous]
    [HttpGet("{slugOrId}")]
    [ProducesResponseType(typeof(PublicCourseDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetDetail(
        string slugOrId,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(slugOrId))
        {
            return Problem(
                title: "Không tìm thấy khóa học",
                detail: "Đường dẫn hoặc mã khóa học không hợp lệ.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var detail = await _learningService.GetPublicCourseDetailAsync(
            slugOrId,
            User.TryGetUserId(),
            cancellationToken);

        if (detail is null)
        {
            return Problem(
                title: "Không tìm thấy khóa học",
                detail: "Khóa học không tồn tại hoặc hiện không khả dụng.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(detail);
    }
}
