using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/quizzes")]
public class AdminQuizzesController : ControllerBase
{
    private readonly IQuizService _quizService;

    public AdminQuizzesController(IQuizService quizService)
    {
        _quizService = quizService;
    }

    [HttpGet("overview")]
    [ProducesResponseType(typeof(AdminQuizOverviewResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetOverview(CancellationToken cancellationToken)
    {
        var overview = await _quizService.GetQuizOverviewForAdminAsync(cancellationToken);
        return Ok(overview);
    }

    [HttpGet]
    [ProducesResponseType(typeof(List<AdminQuizListItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetQuizzes(
        [FromQuery] int? courseId,
        [FromQuery] int? lessonId,
        [FromQuery] string? status,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var items = await _quizService.GetQuizzesForAdminAsync(
            courseId, lessonId, status, search, cancellationToken);
        return Ok(items);
    }

    [HttpGet("{quizId:int}")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetQuizDetail(int quizId, CancellationToken cancellationToken)
    {
        var detail = await _quizService.GetQuizDetailForAdminAsync(quizId, cancellationToken);
        if (detail is null)
        {
            return Problem(
                title: "Không tìm thấy bài kiểm tra",
                detail: "Bài kiểm tra không tồn tại.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(detail);
    }

    [HttpPost]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> CreateQuiz(
        [FromBody] AdminUpsertQuizRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.CreateQuizAsync(
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo bài kiểm tra", result);
        }

        return CreatedAtAction(nameof(GetQuizDetail), new { quizId = result.Data.QuizId }, result.Data);
    }

    [HttpPut("{quizId:int}")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateQuiz(
        int quizId,
        [FromBody] AdminUpsertQuizRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.UpdateQuizAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể cập nhật bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpPatch("{quizId:int}/status")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangeStatus(
        int quizId,
        [FromBody] AdminChangeQuizStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.ChangeQuizStatusAsync(
            quizId,
            request.Status,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể thay đổi trạng thái bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpDelete("{quizId:int}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteQuiz(int quizId, CancellationToken cancellationToken)
    {
        var result = await _quizService.DeleteOrArchiveQuizAsync(
            quizId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded)
        {
            return MapError("Không thể xóa bài kiểm tra", result);
        }

        return Ok(new { message = result.Data });
    }

    [HttpPut("{quizId:int}/questions")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SyncQuizQuestions(
        int quizId,
        [FromBody] AdminSyncQuizQuestionsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.SyncQuizQuestionsAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể cập nhật danh sách câu hỏi cho bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{quizId:int}/questions")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> AddQuestions(
        int quizId,
        [FromBody] AdminSyncQuizQuestionsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.AddQuestionsToQuizAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể thêm câu hỏi vào bài kiểm tra", result);
        }

        return Ok(result.Data);
    }

    [HttpDelete("{quizId:int}/questions/{questionId:int}")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RemoveQuestion(
        int quizId,
        int questionId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.RemoveQuestionFromQuizAsync(
            quizId,
            questionId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể gỡ câu hỏi khỏi bài kiểm tra", result);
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
