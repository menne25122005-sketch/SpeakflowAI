using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Reviews;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/reviews")]
public class AdminReviewsController : ControllerBase
{
    private readonly ICourseReviewService _reviewService;

    public AdminReviewsController(ICourseReviewService reviewService)
    {
        _reviewService = reviewService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminCourseReviewListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAdminReviews(
        [FromQuery] int? courseId,
        [FromQuery] int? rating,
        [FromQuery] string? replyStatus,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var res = await _reviewService.GetAdminReviewsAsync(
            courseId,
            rating,
            replyStatus,
            search,
            page,
            pageSize,
            cancellationToken);
        return Ok(res);
    }

    /// <summary>
    /// Quản trị viên chỉ được phản hồi mỗi đánh giá tối đa 1 lần duy nhất và không có quyền ẩn/xóa đánh giá.
    /// </summary>
    [HttpPost("{reviewId}/reply")]
    [ProducesResponseType(typeof(CourseReviewItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ReplyOnce(
        string reviewId,
        [FromBody] AdminReplyCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _reviewService.ReplyReviewOnceAsync(
            reviewId,
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status switch
            {
                QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
                QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
                _ => StatusCodes.Status400BadRequest
            };

            return Problem(
                title: "Không thể gửi phản hồi đánh giá",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return Ok(result.Data);
    }
}
