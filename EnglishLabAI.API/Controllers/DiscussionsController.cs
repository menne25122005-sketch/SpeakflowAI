using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Discussions;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/discussions")]
public class DiscussionsController : ControllerBase
{
    private readonly ICourseDiscussionService _discussionService;

    public DiscussionsController(ICourseDiscussionService discussionService)
    {
        _discussionService = discussionService;
    }

    [HttpGet("lessons/{lessonId:int}")]
    [ProducesResponseType(typeof(DiscussionBoardResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetLessonDiscussion(
        int lessonId,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.GetLessonDiscussionAsync(
            lessonId,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể tải thảo luận bài học",
                detail: result.ErrorMessage ?? "Không thể tải danh sách thảo luận.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpGet("quizzes/{quizId:int}")]
    [ProducesResponseType(typeof(DiscussionBoardResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetQuizDiscussion(
        int quizId,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.GetQuizDiscussionAsync(
            quizId,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể tải thảo luận bài kiểm tra",
                detail: result.ErrorMessage ?? "Không thể tải danh sách thảo luận.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpPost("threads")]
    [ProducesResponseType(typeof(DiscussionThreadItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateThread(
        [FromBody] CreateDiscussionThreadRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.CreateThreadAsync(
            request,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể đăng câu hỏi thảo luận",
                detail: result.ErrorMessage ?? "Không thể gửi câu hỏi.",
                statusCode: result.StatusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPut("threads/{threadId}")]
    [ProducesResponseType(typeof(DiscussionThreadItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateThread(
        string threadId,
        [FromBody] UpdateDiscussionThreadRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.UpdateThreadAsync(
            threadId,
            request,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể chỉnh sửa câu hỏi",
                detail: result.ErrorMessage ?? "Không thể cập nhật câu hỏi.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpDelete("threads/{threadId}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteThread(
        string threadId,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.DeleteThreadAsync(
            threadId,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded)
        {
            return Problem(
                title: "Không thể xóa câu hỏi",
                detail: result.ErrorMessage ?? "Không thể xóa câu hỏi.",
                statusCode: result.StatusCode);
        }

        return Ok(new { message = "Đã xóa câu hỏi thảo luận." });
    }

    [HttpPost("threads/{threadId}/replies")]
    [ProducesResponseType(typeof(DiscussionReplyItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateReply(
        string threadId,
        [FromBody] CreateDiscussionReplyRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.CreateReplyAsync(
            threadId,
            request,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể gửi phản hồi",
                detail: result.ErrorMessage ?? "Không thể gửi câu trả lời.",
                statusCode: result.StatusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPut("threads/{threadId}/replies/{replyId}")]
    [ProducesResponseType(typeof(DiscussionReplyItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateReply(
        string threadId,
        string replyId,
        [FromBody] UpdateDiscussionReplyRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.UpdateReplyAsync(
            threadId,
            replyId,
            request,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể chỉnh sửa bình luận",
                detail: result.ErrorMessage ?? "Không thể cập nhật bình luận.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpDelete("threads/{threadId}/replies/{replyId}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteReply(
        string threadId,
        string replyId,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var isAdmin = User.IsInRole("Admin");

        var result = await _discussionService.DeleteReplyAsync(
            threadId,
            replyId,
            userId,
            isAdmin,
            cancellationToken);

        if (!result.Succeeded)
        {
            return Problem(
                title: "Không thể xóa bình luận",
                detail: result.ErrorMessage ?? "Không thể xóa bình luận.",
                statusCode: result.StatusCode);
        }

        return Ok(new { message = "Đã xóa bình luận." });
    }
}
