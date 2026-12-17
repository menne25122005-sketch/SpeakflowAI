using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/questions")]
public class AdminQuestionsController : ControllerBase
{
    private readonly IQuestionBankService _questionBankService;
    private readonly IGeminiAIService _geminiAIService;

    public AdminQuestionsController(
        IQuestionBankService questionBankService,
        IGeminiAIService geminiAIService)
    {
        _questionBankService = questionBankService;
        _geminiAIService = geminiAIService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(List<QuestionItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetQuestions(
        [FromQuery] int? courseId,
        [FromQuery] int? sectionId,
        [FromQuery] int? lessonId,
        [FromQuery] bool unassignedOnly = false,
        [FromQuery] string? topic = null,
        [FromQuery] string? status = null,
        [FromQuery] string? sourceType = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var items = await _questionBankService.GetQuestionsAsync(
            courseId, sectionId, lessonId, unassignedOnly, topic, status, sourceType, search, cancellationToken);
        return Ok(items);
    }

    [HttpGet("allocation")]
    [ProducesResponseType(typeof(AdminQuestionAllocationResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAllocationOverview(CancellationToken cancellationToken)
    {
        var overview = await _questionBankService.GetAllocationOverviewAsync(cancellationToken);
        return Ok(overview);
    }

    [HttpPost("bulk-assign")]
    [ProducesResponseType(typeof(AdminBulkAssignQuestionsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> BulkAssignQuestions(
        [FromBody] AdminBulkAssignQuestionsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _questionBankService.BulkAssignQuestionsAsync(
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể phân bổ câu hỏi", result);
        }

        return Ok(result.Data);
    }

    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(QuestionItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetQuestionDetail(int id, CancellationToken cancellationToken)
    {
        var item = await _questionBankService.GetQuestionByIdAsync(id, cancellationToken);
        if (item is null)
        {
            return Problem(
                title: "Không tìm thấy câu hỏi",
                detail: "Câu hỏi không tồn tại trong ngân hàng câu hỏi.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(item);
    }

    [HttpPost]
    [ProducesResponseType(typeof(QuestionItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> CreateQuestion(
        [FromBody] AdminUpsertQuestionRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _questionBankService.CreateManualQuestionAsync(
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể tạo câu hỏi", result);
        }

        return CreatedAtAction(nameof(GetQuestionDetail), new { id = result.Data.QuestionId }, result.Data);
    }

    [HttpPut("{id:int}")]
    [ProducesResponseType(typeof(QuestionItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateQuestion(
        int id,
        [FromBody] AdminUpsertQuestionRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _questionBankService.UpdateQuestionAsync(
            id,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể cập nhật câu hỏi", result);
        }

        return Ok(result.Data);
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteQuestion(int id, CancellationToken cancellationToken)
    {
        var result = await _questionBankService.DeleteOrArchiveQuestionAsync(
            id,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded)
        {
            return MapError("Không thể xóa câu hỏi", result);
        }

        return Ok(new { message = result.Data });
    }

    // =========================================================================
    // AI QUESTION DRAFTS & CONNECTION DIAGNOSTICS (GEMINI)
    // =========================================================================

    [HttpGet("ai-status")]
    [ProducesResponseType(typeof(AdminGeminiConfigStatusResponse), StatusCodes.Status200OK)]
    public IActionResult GetGeminiConfigStatus()
    {
        var status = _geminiAIService.GetConfigStatus();
        return Ok(new AdminGeminiConfigStatusResponse
        {
            ApiKeyConfigured = status.ApiKeyConfigured,
            MaskedApiKey = status.MaskedApiKey,
            ModelName = status.ModelName,
            BaseUrl = status.BaseUrl,
            TimeoutSeconds = status.TimeoutSeconds
        });
    }

    [HttpPost("ai-test")]
    [ProducesResponseType(typeof(AdminGeminiConnectionTestResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> TestGeminiConnection(CancellationToken cancellationToken)
    {
        var result = await _geminiAIService.TestConnectionAsync(
            User.GetRequiredUserId(),
            cancellationToken);

        return Ok(new AdminGeminiConnectionTestResponse
        {
            Connected = result.Connected,
            ApiKeyConfigured = result.ApiKeyConfigured,
            MaskedApiKey = result.MaskedApiKey,
            ModelName = result.ModelName,
            BaseUrl = result.BaseUrl,
            TimeoutSeconds = result.TimeoutSeconds,
            HttpStatusCode = result.HttpStatusCode,
            LatencyMs = result.LatencyMs,
            Message = result.Message,
            SampleReply = result.SampleReply,
            CheckedAtUtc = result.CheckedAtUtc
        });
    }

    [HttpGet("drafts")]
    [ProducesResponseType(typeof(List<AIQuestionDraftItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetDrafts(
        [FromQuery] string? reviewStatus,
        [FromQuery] int? courseId,
        [FromQuery] int? sectionId,
        [FromQuery] int? lessonId,
        [FromQuery] bool unassignedOnly = false,
        [FromQuery] string? topic = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var items = await _questionBankService.GetDraftsAsync(
            reviewStatus, courseId, sectionId, lessonId, unassignedOnly, topic, search, cancellationToken);
        return Ok(items);
    }

    [HttpPost("ai-generate")]
    [ProducesResponseType(typeof(AdminGenerateAIQuestionsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
    public async Task<IActionResult> GenerateAIQuestions(
        [FromBody] AdminGenerateAIQuestionsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _questionBankService.GenerateAIDraftsAsync(
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể sinh câu hỏi bằng Gemini AI", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{id:int}/approve")]
    [ProducesResponseType(typeof(AdminApproveDraftResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ApproveDraft(
        int id,
        [FromBody] AdminApproveDraftRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await _questionBankService.ApproveDraftAsync(
            id,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể duyệt câu hỏi AI", result);
        }

        return Ok(result.Data);
    }

    [HttpPost("{id:int}/reject")]
    [ProducesResponseType(typeof(AIQuestionDraftItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> RejectDraft(int id, CancellationToken cancellationToken)
    {
        var result = await _questionBankService.RejectDraftAsync(
            id,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapError("Không thể từ chối câu hỏi AI", result);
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
            QuizServiceStatus.ExternalServiceError => StatusCodes.Status502BadGateway,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(
            title: title,
            detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
            statusCode: statusCode);
    }
}
