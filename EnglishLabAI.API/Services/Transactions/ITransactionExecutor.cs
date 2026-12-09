using System.Data;

namespace EnglishLabAI.Services.Transactions;

/// <summary>
/// Thành phần duy nhất quản lý Database Transaction và cơ chế Retry an toàn
/// cho các giao dịch có khóa đồng thời (tuân thủ thiết kế v2.0 Final - C3).
/// Tuyệt đối không đặt lời gọi bên ngoài không idempotent (như Google Gemini API)
/// bên trong delegate truyền vào ExecuteInTransactionAsync.
/// </summary>
public interface ITransactionExecutor
{
    Task<T> ExecuteInTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        IsolationLevel isolationLevel = IsolationLevel.ReadCommitted,
        CancellationToken cancellationToken = default);

    Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        IsolationLevel isolationLevel = IsolationLevel.ReadCommitted,
        CancellationToken cancellationToken = default);
}
