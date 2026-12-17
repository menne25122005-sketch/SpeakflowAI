using EnglishLabAI.DTOs.Quizzes;

namespace EnglishLabAI.Services.Interfaces;

public enum QuizServiceStatus
{
    Ok,
    BadRequest,
    NotFound,
    Forbidden,
    Conflict,
    ExternalServiceError
}

public record QuizServiceResult<T>(
    QuizServiceStatus Status,
    T? Data = default,
    string? ErrorMessage = null)
{
    public bool Succeeded => Status == QuizServiceStatus.Ok;

    public static QuizServiceResult<T> Ok(T data) => new(QuizServiceStatus.Ok, data);
    public static QuizServiceResult<T> BadRequest(string message) => new(QuizServiceStatus.BadRequest, default, message);
    public static QuizServiceResult<T> NotFound(string message) => new(QuizServiceStatus.NotFound, default, message);
    public static QuizServiceResult<T> Forbidden(string message) => new(QuizServiceStatus.Forbidden, default, message);
    public static QuizServiceResult<T> Conflict(string message) => new(QuizServiceStatus.Conflict, default, message);
    public static QuizServiceResult<T> ExternalError(string message) => new(QuizServiceStatus.ExternalServiceError, default, message);
}

public interface IQuestionBankService
{
    Task<List<QuestionItemResponse>> GetQuestionsAsync(
        int? courseId,
        int? sectionId,
        int? lessonId,
        bool unassignedOnly,
        string? topic,
        string? status,
        string? sourceType,
        string? search,
        CancellationToken cancellationToken = default);

    Task<AdminQuestionAllocationResponse> GetAllocationOverviewAsync(
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminBulkAssignQuestionsResponse>> BulkAssignQuestionsAsync(
        AdminBulkAssignQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuestionItemResponse?> GetQuestionByIdAsync(
        int questionId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<QuestionItemResponse>> CreateManualQuestionAsync(
        AdminUpsertQuestionRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<QuestionItemResponse>> UpdateQuestionAsync(
        int questionId,
        AdminUpsertQuestionRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<string>> DeleteOrArchiveQuestionAsync(
        int questionId,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<List<AIQuestionDraftItemResponse>> GetDraftsAsync(
        string? reviewStatus,
        int? courseId,
        int? sectionId,
        int? lessonId,
        bool unassignedOnly,
        string? topic,
        string? search,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminGenerateAIQuestionsResponse>> GenerateAIDraftsAsync(
        AdminGenerateAIQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminApproveDraftResponse>> ApproveDraftAsync(
        int draftId,
        AdminApproveDraftRequest? request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AIQuestionDraftItemResponse>> RejectDraftAsync(
        int draftId,
        int adminId,
        CancellationToken cancellationToken = default);
}
