using EnglishLabAI.DTOs.Quizzes;

namespace EnglishLabAI.Services.Interfaces;

public interface IStudentExamService
{
    Task<List<StudentExamCourseItemResponse>> GetEnrolledExamCoursesAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<StudentCourseExamHubResponse>> GetCourseExamHubAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<List<StudentCourseAttemptHistoryItemResponse>>> GetCourseAttemptsHistoryAsync(
        int courseId,
        int? quizId,
        string? status,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<GeneratePracticeResponse>> GeneratePracticeAsync(
        int courseId,
        GeneratePracticeRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<SubmitPracticeResponse>> SubmitPracticeAsync(
        int courseId,
        SubmitPracticeRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<ExplainPracticeWrongResponse>> ExplainPracticeWrongAsync(
        int courseId,
        ExplainPracticeWrongRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default);
}
