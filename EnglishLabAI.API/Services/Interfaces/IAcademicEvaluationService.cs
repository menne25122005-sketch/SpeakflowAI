using EnglishLabAI.DTOs.Evaluation;

namespace EnglishLabAI.Services.Interfaces;

public interface ICourseGradingConfigStore
{
    CourseGradingConfigDto GetDefaultConfig();

    Task<(CourseGradingConfigDto Config, bool HasCourseOverride)> GetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, CourseGradingConfigDto>> GetForCoursesAsync(
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default);

    Task<CourseGradingConfigDto> SaveForCourseAsync(
        int courseId,
        CourseGradingConfigDto config,
        CancellationToken cancellationToken = default);

    Task<CourseGradingConfigDto> ResetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default);

    Task CloneCourseConfigAsync(
        int sourceCourseId,
        int targetCourseId,
        CancellationToken cancellationToken = default);
}

public interface IAcademicEvaluationService
{
    Task<AcademicEvaluationSummaryDto?> EvaluateSingleAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, AcademicEvaluationSummaryDto>> EvaluateForStudentCoursesAsync(
        int userId,
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, AcademicEvaluationSummaryDto>> EvaluateForCourseStudentsAsync(
        int courseId,
        IEnumerable<int> userIds,
        CancellationToken cancellationToken = default);

    Task<Dictionary<(int UserId, int CourseId), AcademicEvaluationSummaryDto>> EvaluateForPairsAsync(
        IEnumerable<(int UserId, int CourseId)> pairs,
        CancellationToken cancellationToken = default);
}
