using System.Data;
using EnglishLabAI.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace EnglishLabAI.Services.Transactions;

public class TransactionExecutor : ITransactionExecutor
{
    private const int MaxRetries = 3;
    private static readonly int[] BaseBackoffMs = [50, 150, 350];

    private readonly ApplicationDbContext _dbContext;
    private readonly ILogger<TransactionExecutor> _logger;

    public TransactionExecutor(ApplicationDbContext dbContext, ILogger<TransactionExecutor> logger)
    {
        _dbContext = dbContext;
        _logger = logger;
    }

    public async Task<T> ExecuteInTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        IsolationLevel isolationLevel = IsolationLevel.ReadCommitted,
        CancellationToken cancellationToken = default)
    {
        for (var attempt = 0; ; attempt++)
        {
            // Đảm bảo ChangeTracker sạch trước mỗi lần thử (đọc lại dữ liệu mới nhất từ DB)
            if (attempt > 0)
            {
                _dbContext.ChangeTracker.Clear();
            }

            await using var transaction = await _dbContext.Database.BeginTransactionAsync(isolationLevel, cancellationToken);
            try
            {
                var result = await operation(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return result;
            }
            catch (Exception ex) when (IsRetryable(ex) && attempt < MaxRetries)
            {
                await SafeRollbackAsync(transaction);
                _dbContext.ChangeTracker.Clear();

                var delayMs = BaseBackoffMs[Math.Min(attempt, BaseBackoffMs.Length - 1)]
                              + Random.Shared.Next(0, 31);

                _logger.LogWarning(
                    ex,
                    "Giao dịch gặp xung đột đồng thời ({Reason}). Rollback, làm sạch ChangeTracker và thử lại lần {Retry}/{MaxRetries} sau {DelayMs}ms.",
                    ex is StaleLockRetryException ? "StaleLock" : "PostgresConcurrencyConflict",
                    attempt + 1,
                    MaxRetries,
                    delayMs);

                await Task.Delay(delayMs, cancellationToken);
            }
            catch
            {
                await SafeRollbackAsync(transaction);
                _dbContext.ChangeTracker.Clear();
                throw;
            }
        }
    }

    public Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        IsolationLevel isolationLevel = IsolationLevel.ReadCommitted,
        CancellationToken cancellationToken = default)
    {
        return ExecuteInTransactionAsync<bool>(async ct =>
        {
            await operation(ct);
            return true;
        }, isolationLevel, cancellationToken);
    }

    private static bool IsRetryable(Exception ex)
    {
        if (ex is StaleLockRetryException)
        {
            return true;
        }

        return ContainsRetryablePostgresError(ex);
    }

    private static bool ContainsRetryablePostgresError(Exception? ex)
    {
        while (ex is not null)
        {
            if (ex is PostgresException pgEx &&
                (pgEx.SqlState == PostgresErrorCodes.DeadlockDetected ||
                 pgEx.SqlState == PostgresErrorCodes.SerializationFailure))
            {
                return true;
            }

            if (ex is AggregateException aggEx)
            {
                foreach (var inner in aggEx.InnerExceptions)
                {
                    if (ContainsRetryablePostgresError(inner))
                    {
                        return true;
                    }
                }
            }

            ex = ex.InnerException;
        }

        return false;
    }

    private async Task SafeRollbackAsync(Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction transaction)
    {
        try
        {
            await transaction.RollbackAsync(CancellationToken.None);
        }
        catch (Exception rollbackEx)
        {
            _logger.LogDebug(rollbackEx, "Rollback bỏ qua vì giao dịch PostgreSQL đã tự hủy do lỗi trước đó.");
        }
    }
}
