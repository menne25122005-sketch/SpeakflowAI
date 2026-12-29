using EnglishLabAI.DTOs.Quizzes;

namespace EnglishLabAI.Services.Interfaces;

public interface IQuizService
{
    // Admin - Quiz Management
    Task<AdminQuizOverviewResponse> GetQuizOverviewForAdminAsync(
        CancellationToken cancellationToken = default);

    Task<AdminExamSessionsListResponse> GetQuizzesForAdminAsync(
        int? courseId,
        int? sectionId,
        int? lessonId,
        string? status,
        string? assessmentType,
        string? sessionState,
        string? search,
        CancellationToken cancellationToken = default);

    Task<AdminQuizDetailResponse?> GetQuizDetailForAdminAsync(
        int quizId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> CreateQuizAsync(
        AdminUpsertQuizRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> UpdateQuizAsync(
        int quizId,
        AdminUpsertQuizRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> ChangeQuizStatusAsync(
        int quizId,
        string status,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<string>> DeleteOrArchiveQuizAsync(
        int quizId,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> SyncQuizQuestionsAsync(
        int quizId,
        AdminSyncQuizQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> AddQuestionsToQuizAsync(
        int quizId,
        AdminSyncQuizQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> RemoveQuestionFromQuizAsync(
        int quizId,
        int questionId,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> AutoPickQuestionsAsync(
        int quizId,
        AdminAutoPickQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminQuizDetailResponse>> CloneQuizAsync(
        int quizId,
        AdminCloneQuizRequest? request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminExamSessionResultsResponse>> GetExamSessionResultsAsync(
        int quizId,
        string? status,
        string? search,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<(byte[] Content, string FileName)>> ExportExamSessionResultsCsvAsync(
        int quizId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminRemindStudentsResponse>> RemindStudentsAsync(
        int quizId,
        AdminRemindStudentsRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    // Student - Quiz Taking & Review
    Task<QuizServiceResult<List<StudentCourseQuizItemResponse>>> GetCourseQuizzesForStudentAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<StartQuizAttemptResponse>> StartQuizAttemptAsync(
        int quizId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<QuizAttemptDetailResponse>> SubmitQuizAttemptAsync(
        int quizId,
        SubmitQuizAttemptRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<QuizAttemptDetailResponse>> GetAttemptDetailAsync(
        int attemptId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<StudentQuizAttemptsOverviewResponse>> GetMyQuizAttemptsAsync(
        int quizId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<QuizAttemptDetailResponse>> RetryAttemptAiExplanationAsync(
        int attemptId,
        int userId,
        bool isAdmin,
        bool forceRegenerate = false,
        CancellationToken cancellationToken = default);
}
