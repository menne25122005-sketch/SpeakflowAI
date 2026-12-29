using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Discussions;

public static class DiscussionScopeTypes
{
    public const string Lesson = "Lesson";
    public const string Quiz = "Quiz";

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (string.Equals(value.Trim(), Lesson, StringComparison.OrdinalIgnoreCase)) return Lesson;
        if (string.Equals(value.Trim(), Quiz, StringComparison.OrdinalIgnoreCase)) return Quiz;
        return null;
    }
}

public static class DiscussionLockCodes
{
    public const string ExamOpen = "EXAM_OPEN";
    public const string ScoreOnly = "SCORE_ONLY";
    public const string NotAttempted = "NOT_ATTEMPTED";
}

public class DiscussionReplyItemResponse
{
    public string ReplyId { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string AuthorRole { get; set; } = "Student";
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public bool CanEdit { get; set; }
    public bool CanDelete { get; set; }
}

public class DiscussionThreadItemResponse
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
    public bool CanEdit { get; set; }
    public bool CanDelete { get; set; }
    public int ReplyCount { get; set; }
    public List<DiscussionReplyItemResponse> Replies { get; set; } = [];
}

public class DiscussionBoardResponse
{
    public string ScopeType { get; set; } = DiscussionScopeTypes.Lesson;
    public int CourseId { get; set; }
    public int? LessonId { get; set; }
    public int? QuizId { get; set; }
    public string ScopeTitle { get; set; } = string.Empty;
    public bool IsLocked { get; set; }
    public string? LockCode { get; set; }
    public string? LockReason { get; set; }
    public string? ExamSessionState { get; set; }
    public DateTime? ExamCloseAt { get; set; }
    public bool HasSubmittedAttempt { get; set; }
    public bool CanPost { get; set; }
    public int? TotalQuestions { get; set; }
    public int TotalThreads { get; set; }
    public List<DiscussionThreadItemResponse> Threads { get; set; } = [];
}

public class CreateDiscussionThreadRequest
{
    [Required]
    public string ScopeType { get; set; } = DiscussionScopeTypes.Lesson;

    public int? LessonId { get; set; }

    public int? QuizId { get; set; }

    [Range(1, 500, ErrorMessage = "Số thứ tự câu hỏi không hợp lệ.")]
    public int? QuestionNumber { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập nội dung câu hỏi thảo luận.")]
    [MinLength(5, ErrorMessage = "Nội dung câu hỏi cần ít nhất 5 ký tự.")]
    [MaxLength(1500, ErrorMessage = "Nội dung câu hỏi tối đa 1500 ký tự.")]
    public string Content { get; set; } = string.Empty;
}

public class UpdateDiscussionThreadRequest
{
    [Range(1, 500, ErrorMessage = "Số thứ tự câu hỏi không hợp lệ.")]
    public int? QuestionNumber { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập nội dung câu hỏi.")]
    [MinLength(5, ErrorMessage = "Nội dung câu hỏi cần ít nhất 5 ký tự.")]
    [MaxLength(1500, ErrorMessage = "Nội dung câu hỏi tối đa 1500 ký tự.")]
    public string Content { get; set; } = string.Empty;
}

public class CreateDiscussionReplyRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung trả lời.")]
    [MinLength(2, ErrorMessage = "Nội dung trả lời cần ít nhất 2 ký tự.")]
    [MaxLength(1500, ErrorMessage = "Nội dung trả lời tối đa 1500 ký tự.")]
    public string Content { get; set; } = string.Empty;
}

public class UpdateDiscussionReplyRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung trả lời.")]
    [MinLength(2, ErrorMessage = "Nội dung trả lời cần ít nhất 2 ký tự.")]
    [MaxLength(1500, ErrorMessage = "Nội dung trả lời tối đa 1500 ký tự.")]
    public string Content { get; set; } = string.Empty;
}
