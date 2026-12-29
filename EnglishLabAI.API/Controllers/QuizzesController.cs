using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/quizzes")]
public class QuizzesController : ControllerBase
{
    private readonly IQuizService _quizService;

    public QuizzesController(IQuizService quizService)
    {
        _quizService = quizService;
    }

    [HttpGet("course/{courseId:int}")]
    [ProducesResponseType(typeof(List<StudentCourseQuizItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseQuizzes(
        int courseId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.GetCourseQuizzesForStudentAsync(
            courseId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tải danh sách bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("{quizId:int}/start")]
    [ProducesResponseType(typeof(StartQuizAttemptResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> StartQuiz(
        int quizId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.StartQuizAttemptAsync(
            quizId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể bắt đầu bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{quizId:int}/submit")]
    [ProducesResponseType(typeof(QuizAttemptDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SubmitQuiz(
        int quizId,
        [FromBody] SubmitQuizAttemptRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.SubmitQuizAttemptAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể nộp bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("attempts/{attemptId:int}")]
    [ProducesResponseType(typeof(QuizAttemptDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetAttemptDetail(
        int attemptId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.GetAttemptDetailAsync(
            attemptId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể xem chi tiết lượt làm bài", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("{quizId:int}/my-attempts")]
    [ProducesResponseType(typeof(StudentQuizAttemptsOverviewResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetMyQuizAttempts(
        int quizId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.GetMyQuizAttemptsAsync(
            quizId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tải lịch sử lượt làm bài", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("attempts/{attemptId:int}/retry-ai-explanation")]
    [ProducesResponseType(typeof(QuizAttemptDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RetryAiExplanation(
        int attemptId,
        [FromQuery] bool force = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _quizService.RetryAttemptAiExplanationAsync(
            attemptId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            forceRegenerate: force,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo lại giải thích AI", result);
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
