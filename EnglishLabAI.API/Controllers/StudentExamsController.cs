using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Authorize]
public class StudentExamsController : ControllerBase
{
    private readonly IStudentExamService _studentExamService;

    public StudentExamsController(IStudentExamService studentExamService)
    {
        _studentExamService = studentExamService;
    }

    [HttpGet("/api/v1/student/exams/courses")]
    [ProducesResponseType(typeof(List<StudentExamCourseItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetEnrolledExamCourses(CancellationToken cancellationToken)
    {
        var items = await _studentExamService.GetEnrolledExamCoursesAsync(
            User.GetRequiredUserId(),
            cancellationToken);
        return Ok(items);
    }

    [HttpGet("/api/v1/student/exams/courses/{courseId:int}/hub")]
    [ProducesResponseType(typeof(StudentCourseExamHubResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseExamHub(
        int courseId,
        CancellationToken cancellationToken)
    {
        var result = await _studentExamService.GetCourseExamHubAsync(
            courseId,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tải trung tâm thi của khóa học", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("/api/v1/student/exams/courses/{courseId:int}/attempts")]
    [ProducesResponseType(typeof(List<StudentCourseAttemptHistoryItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseAttemptsHistory(
        int courseId,
        [FromQuery] int? quizId,
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        var result = await _studentExamService.GetCourseAttemptsHistoryAsync(
            courseId,
            quizId,
            status,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tải lịch sử lượt thi", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("/api/v1/student/practice/courses/{courseId:int}/generate")]
    [ProducesResponseType(typeof(GeneratePracticeResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GeneratePractice(
        int courseId,
        [FromBody] GeneratePracticeRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _studentExamService.GeneratePracticeAsync(
            courseId,
            request,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo phiên ôn luyện", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("/api/v1/student/practice/courses/{courseId:int}/submit")]
    [ProducesResponseType(typeof(SubmitPracticeResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SubmitPractice(
        int courseId,
        [FromBody] SubmitPracticeRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _studentExamService.SubmitPracticeAsync(
            courseId,
            request,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể chấm điểm phiên ôn luyện", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("/api/v1/student/practice/courses/{courseId:int}/explain-wrong")]
    [ProducesResponseType(typeof(ExplainPracticeWrongResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ExplainPracticeWrong(
        int courseId,
        [FromBody] ExplainPracticeWrongRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _studentExamService.ExplainPracticeWrongAsync(
            courseId,
            request,
            User.GetRequiredUserId(),
            User.IsInRole("Admin"),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo giải thích AI cho câu ôn luyện", result);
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
