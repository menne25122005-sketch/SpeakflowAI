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
    [ProducesResponseType(typeof(AdminExamSessionsListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetQuizzes(
        [FromQuery] int? courseId,
        [FromQuery] int? sectionId,
        [FromQuery] int? lessonId,
        [FromQuery] string? status,
        [FromQuery] string? assessmentType,
        [FromQuery] string? sessionState,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var response = await _quizService.GetQuizzesForAdminAsync(
            courseId, sectionId, lessonId, status, assessmentType, sessionState, search, cancellationToken);
        return Ok(response);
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

    [HttpPost("{quizId:int}/auto-pick-questions")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> AutoPickQuestions(
        int quizId,
        [FromBody] AdminAutoPickQuestionsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.AutoPickQuestionsAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể bốc đề tự động", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{quizId:int}/clone")]
    [ProducesResponseType(typeof(AdminQuizDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CloneQuiz(
        int quizId,
        [FromBody] AdminCloneQuizRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.CloneQuizAsync(
            quizId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể nhân bản đợt đánh giá", result);
        }

        return CreatedAtAction(nameof(GetQuizDetail), new { quizId = result.Data.QuizId }, result.Data);
    }

    [HttpGet("{quizId:int}/results")]
    [ProducesResponseType(typeof(AdminExamSessionResultsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetExamSessionResults(
        int quizId,
        [FromQuery] string? status,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.GetExamSessionResultsAsync(
            quizId,
            status,
            search,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tải kết quả đợt đánh giá", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("attempts/{attemptId:int}")]
    [ProducesResponseType(typeof(QuizAttemptDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetAttemptDetailForAdmin(
        int attemptId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.GetAttemptDetailAsync(
            attemptId,
            User.GetRequiredUserId(),
            isAdmin: true,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể xem chi tiết lượt làm bài", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("{quizId:int}/results/export-csv")]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ExportResultsCsv(
        int quizId,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.ExportExamSessionResultsCsvAsync(quizId, cancellationToken);
        if (!result.Succeeded)
        {
            return MapError("Không thể xuất bảng điểm CSV", result);
        }

        return File(result.Data.Content, "text/csv; charset=utf-8", result.Data.FileName);
    }

    [HttpPost("{quizId:int}/remind-students")]
    [ProducesResponseType(typeof(AdminRemindStudentsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RemindStudents(
        int quizId,
        [FromBody] AdminRemindStudentsRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _quizService.RemindStudentsAsync(
            quizId,
            request ?? new AdminRemindStudentsRequest(),
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể gửi thông báo nhắc lịch thi", result);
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
