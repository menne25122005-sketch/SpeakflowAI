using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Learning;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/learning")]
public class LearningController : ControllerBase
{
    private readonly ILearningProgressService _learningService;

    public LearningController(ILearningProgressService learningService)
    {
        _learningService = learningService;
    }

    [Authorize]
    [HttpGet("my-courses")]
    [ProducesResponseType(typeof(List<MyCourseItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetMyCourses(CancellationToken cancellationToken)
    {
        var courses = await _learningService.GetMyCoursesAsync(
            User.GetRequiredUserId(),
            cancellationToken);

        return Ok(courses);
    }

    [AllowAnonymous]
    [HttpGet("lessons/{lessonId:int}")]
    [ProducesResponseType(typeof(LearnLessonResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public Task<IActionResult> WatchLesson(
        int lessonId,
        CancellationToken cancellationToken)
    {
        return WatchLessonInternalAsync(null, lessonId, cancellationToken);
    }

    [AllowAnonymous]
    [HttpGet("courses/{courseId:int}/lessons/{lessonId:int}")]
    [ProducesResponseType(typeof(LearnLessonResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public Task<IActionResult> WatchCourseLesson(
        int courseId,
        int lessonId,
        CancellationToken cancellationToken)
    {
        return WatchLessonInternalAsync(courseId, lessonId, cancellationToken);
    }

    [Authorize]
    [HttpPost("progress")]
    [ProducesResponseType(typeof(UpdateProgressResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateProgress(
        [FromBody] UpdateProgressRequest request,
        CancellationToken cancellationToken)
    {
        var response = await _learningService.UpdateVideoProgressAsync(
            User.GetRequiredUserId(),
            request,
            cancellationToken);

        if (!response.Succeeded)
        {
            var detail = response.ErrorMessage ?? "Không thể cập nhật tiến độ học tập.";
            var statusCode = detail.StartsWith("Không tìm thấy", StringComparison.OrdinalIgnoreCase)
                ? StatusCodes.Status404NotFound
                : StatusCodes.Status403Forbidden;

            return Problem(
                title: statusCode == StatusCodes.Status404NotFound
                    ? "Không tìm thấy bài học"
                    : "Không có quyền cập nhật tiến độ",
                detail: detail,
                statusCode: statusCode);
        }

        return Ok(response);
    }

    [Authorize]
    [HttpGet("history")]
    [ProducesResponseType(typeof(LearningHistoryPageResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetHistory(
        [FromQuery] int? courseId = null,
        [FromQuery] string? status = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var history = await _learningService.GetLearningHistoryAsync(
            User.GetRequiredUserId(),
            courseId,
            status,
            page,
            pageSize,
            cancellationToken);

        return Ok(history);
    }

    private async Task<IActionResult> WatchLessonInternalAsync(
        int? expectedCourseId,
        int lessonId,
        CancellationToken cancellationToken)
    {
        var result = await _learningService.GetLessonForLearningAsync(
            lessonId,
            User.TryGetUserId(),
            User.IsInRole("Admin"),
            expectedCourseId,
            cancellationToken);

        if (result.Status == LessonAccessStatus.NotFound)
        {
            return Problem(
                title: "Không tìm thấy bài học",
                detail: result.ErrorMessage ?? "Bài học không tồn tại.",
                statusCode: StatusCodes.Status404NotFound);
        }

        if (result.Status == LessonAccessStatus.Forbidden)
        {
            return Problem(
                title: "Không có quyền truy cập bài học",
                detail: result.ErrorMessage ?? "Bạn cần đăng ký khóa học để xem bài học này.",
                statusCode: StatusCodes.Status403Forbidden);
        }

        return Ok(result.Lesson);
    }
}
