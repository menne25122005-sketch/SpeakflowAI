using EnglishLabAI.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Transactions;

/// <summary>
/// Helper khóa dòng bằng WITH (UPDLOCK, HOLDLOCK) tuân thủ nghiêm ngặt
/// Thứ tự khóa toàn cục 5 bậc (thiết kế v2.0 Final):
/// Bậc 1: Orders (OrderId ASC)
/// Bậc 2: Questions (QuestionId ASC)
/// Bậc 3: Courses (CourseId ASC)
/// Bậc 4: Quizzes (QuizId ASC)
/// Bậc 5: QuizAttempts (AttemptId ASC)
/// (Độc lập: AIQuestionDrafts theo DraftId ASC)
///
/// Mọi thao tác đa dòng đều sắp xếp Distinct().OrderBy(id => id) và khóa tuần tự
/// từng dòng theo từng ID tăng dần (không dựa riêng vào ORDER BY trong câu IN).
/// </summary>
public static class RowLockHelper
{
    /// <summary>Bậc 1: Khóa tuần tự các dòng Orders theo OrderId ASC.</summary>
    public static async Task LockOrdersAsync(
        ApplicationDbContext dbContext,
        IEnumerable<int> orderIds,
        CancellationToken cancellationToken = default)
    {
        foreach (var id in orderIds.Distinct().OrderBy(x => x))
        {
            await dbContext.Database
                .SqlQuery<int>($"SELECT [OrderId] AS [Value] FROM [Orders] WITH (UPDLOCK, HOLDLOCK) WHERE [OrderId] = {id}")
                .ToListAsync(cancellationToken);
        }
    }

    public static Task LockOrderAsync(
        ApplicationDbContext dbContext,
        int orderId,
        CancellationToken cancellationToken = default)
        => LockOrdersAsync(dbContext, [orderId], cancellationToken);

    /// <summary>Bậc 2: Khóa tuần tự các dòng Questions theo QuestionId ASC.</summary>
    public static async Task LockQuestionsAsync(
        ApplicationDbContext dbContext,
        IEnumerable<int> questionIds,
        CancellationToken cancellationToken = default)
    {
        foreach (var id in questionIds.Distinct().OrderBy(x => x))
        {
            await dbContext.Database
                .SqlQuery<int>($"SELECT [QuestionId] AS [Value] FROM [Questions] WITH (UPDLOCK, HOLDLOCK) WHERE [QuestionId] = {id}")
                .ToListAsync(cancellationToken);
        }
    }

    public static Task LockQuestionAsync(
        ApplicationDbContext dbContext,
        int questionId,
        CancellationToken cancellationToken = default)
        => LockQuestionsAsync(dbContext, [questionId], cancellationToken);

    /// <summary>Bậc 3: Khóa tuần tự các dòng Courses theo CourseId ASC.</summary>
    public static async Task LockCoursesAsync(
        ApplicationDbContext dbContext,
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default)
    {
        foreach (var id in courseIds.Distinct().OrderBy(x => x))
        {
            await dbContext.Database
                .SqlQuery<int>($"SELECT [CourseId] AS [Value] FROM [Courses] WITH (UPDLOCK, HOLDLOCK) WHERE [CourseId] = {id}")
                .ToListAsync(cancellationToken);
        }
    }

    public static Task LockCourseAsync(
        ApplicationDbContext dbContext,
        int courseId,
        CancellationToken cancellationToken = default)
        => LockCoursesAsync(dbContext, [courseId], cancellationToken);

    /// <summary>Bậc 4: Khóa tuần tự các dòng Quizzes theo QuizId ASC.</summary>
    public static async Task LockQuizzesAsync(
        ApplicationDbContext dbContext,
        IEnumerable<int> quizIds,
        CancellationToken cancellationToken = default)
    {
        foreach (var id in quizIds.Distinct().OrderBy(x => x))
        {
            await dbContext.Database
                .SqlQuery<int>($"SELECT [QuizId] AS [Value] FROM [Quizzes] WITH (UPDLOCK, HOLDLOCK) WHERE [QuizId] = {id}")
                .ToListAsync(cancellationToken);
        }
    }

    public static Task LockQuizAsync(
        ApplicationDbContext dbContext,
        int quizId,
        CancellationToken cancellationToken = default)
        => LockQuizzesAsync(dbContext, [quizId], cancellationToken);

    /// <summary>Bậc 5: Khóa tuần tự các dòng QuizAttempts theo AttemptId ASC.</summary>
    public static async Task LockQuizAttemptsAsync(
        ApplicationDbContext dbContext,
        IEnumerable<int> attemptIds,
        CancellationToken cancellationToken = default)
    {
        foreach (var id in attemptIds.Distinct().OrderBy(x => x))
        {
            await dbContext.Database
                .SqlQuery<int>($"SELECT [AttemptId] AS [Value] FROM [QuizAttempts] WITH (UPDLOCK, HOLDLOCK) WHERE [AttemptId] = {id}")
                .ToListAsync(cancellationToken);
        }
    }

    public static Task LockQuizAttemptAsync(
        ApplicationDbContext dbContext,
        int attemptId,
        CancellationToken cancellationToken = default)
        => LockQuizAttemptsAsync(dbContext, [attemptId], cancellationToken);

    /// <summary>Khóa độc lập dòng AIQuestionDrafts khi Admin duyệt bản nháp.</summary>
    public static async Task LockAIQuestionDraftAsync(
        ApplicationDbContext dbContext,
        int draftId,
        CancellationToken cancellationToken = default)
    {
        await dbContext.Database
            .SqlQuery<int>($"SELECT [DraftId] AS [Value] FROM [AIQuestionDrafts] WITH (UPDLOCK, HOLDLOCK) WHERE [DraftId] = {draftId}")
            .ToListAsync(cancellationToken);
    }
}
