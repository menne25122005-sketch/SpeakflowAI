namespace EnglishLabAI.Services.Transactions;

/// <summary>
/// Ngoại lệ nghiệp vụ nội bộ được ném khi xác minh sau khóa (Post-Lock Verification)
/// phát hiện dữ liệu liên kết đã thay đổi (ví dụ Quiz.CourseId hoặc tập QuestionIds thay đổi
/// trước khi khóa) để ITransactionExecutor tự động Rollback, xóa ChangeTracker và thử lại.
/// </summary>
public class StaleLockRetryException : Exception
{
    public StaleLockRetryException(string message) : base(message)
    {
    }
}
