using EnglishLabAI.DTOs.Discussions;

namespace EnglishLabAI.Services.Interfaces;

public sealed class DiscussionReplyRecord
{
    public string ReplyId { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string AuthorRole { get; set; } = "Student";
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public sealed class DiscussionThreadRecord
{
    public string ThreadId { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string ScopeType { get; set; } = DiscussionScopeTypes.Lesson;
    public int? LessonId { get; set; }
    public int? QuizId { get; set; }
    public int? QuestionNumber { get; set; }
    public int UserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string AuthorRole { get; set; } = "Student";
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public List<DiscussionReplyRecord> Replies { get; set; } = [];
}

public interface ICourseDiscussionStore
{
    Task<List<DiscussionThreadRecord>> GetByLessonAsync(
        int lessonId,
        CancellationToken cancellationToken = default);

    Task<List<DiscussionThreadRecord>> GetByQuizAsync(
        int quizId,
        CancellationToken cancellationToken = default);

    Task<DiscussionThreadRecord?> GetByIdAsync(
        string threadId,
        CancellationToken cancellationToken = default);

    Task<DiscussionThreadRecord> CreateThreadAsync(
        DiscussionThreadRecord record,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadRecord? Record)> UpdateThreadIfUnrepliedAsync(
        string threadId,
        int actorUserId,
        string content,
        int? questionNumber,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteThreadIfUnrepliedAsync(
        string threadId,
        int actorUserId,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadRecord? Thread, DiscussionReplyRecord? Reply)> AddReplyAsync(
        string threadId,
        DiscussionReplyRecord reply,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyRecord? Reply)> UpdateReplyIfLatestAsync(
        string threadId,
        string replyId,
        int actorUserId,
        string content,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteReplyIfLatestAsync(
        string threadId,
        string replyId,
        int actorUserId,
        CancellationToken cancellationToken = default);
}

public interface ICourseDiscussionService
{
    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionBoardResponse? Data)> GetLessonDiscussionAsync(
        int lessonId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionBoardResponse? Data)> GetQuizDiscussionAsync(
        int quizId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadItemResponse? Data)> CreateThreadAsync(
        CreateDiscussionThreadRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadItemResponse? Data)> UpdateThreadAsync(
        string threadId,
        UpdateDiscussionThreadRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteThreadAsync(
        string threadId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyItemResponse? Data)> CreateReplyAsync(
        string threadId,
        CreateDiscussionReplyRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyItemResponse? Data)> UpdateReplyAsync(
        string threadId,
        string replyId,
        UpdateDiscussionReplyRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);

    Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteReplyAsync(
        string threadId,
        string replyId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default);
}
