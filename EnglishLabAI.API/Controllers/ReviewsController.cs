using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Reviews;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/reviews")]
public class ReviewsController : ControllerBase
{
    private readonly ICourseReviewService _reviewService;

    public ReviewsController(ICourseReviewService reviewService)
    {
        _reviewService = reviewService;
    }

    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType(typeof(PublicCourseReviewListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPublicReviews(
        [FromQuery] int? courseId,
        [FromQuery] int? rating,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var currentUserId = User.Identity?.IsAuthenticated == true ? User.TryGetUserId() : null;
        var res = await _reviewService.GetPublicReviewsAsync(
            courseId,
            rating,
            search,
            currentUserId,
            page,
            pageSize,
            cancellationToken);
        return Ok(res);
    }

    [Authorize]
    [HttpPost]
    [ProducesResponseType(typeof(CourseReviewItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateReview(
        [FromBody] CreateCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _reviewService.CreateReviewAsync(
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể gửi đánh giá", result);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [Authorize]
    [HttpPut("{reviewId}")]
    [ProducesResponseType(typeof(CourseReviewItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateReviewOnce(
        string reviewId,
        [FromBody] UpdateCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _reviewService.UpdateReviewOnceAsync(
            reviewId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể chỉnh sửa đánh giá", result);
        }

        return Ok(result.Data);
    }

    private IActionResult MapError<T>(string title, QuizServiceResult<T> result)
    {
        var statusCode = result.Status switch
        {
            QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
            QuizServiceStatus.Forbidden => StatusCodes.Status403Forbidden,
            QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(
            title: title,
            detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
            statusCode: statusCode);
    }
}
