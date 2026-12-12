using System.Security.Cryptography;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Certificates;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class CertificateService : ICertificateService
{
    private const string PlatformBrandName = "SpeakFlow AI";

    private readonly ApplicationDbContext _dbContext;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;
    private readonly ILogger<CertificateService> _logger;

    public CertificateService(
        ApplicationDbContext dbContext,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService,
        ILogger<CertificateService> logger)
    {
        _dbContext = dbContext;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
        _logger = logger;
    }

    public async Task<List<CertificateItemResponse>> GetMyCertificatesAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var items = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.IssuedAt)
            .ThenByDescending(c => c.CertificateId)
            .ToListAsync(cancellationToken);

        return items.Select(c => MapCertificate(c, includeEmail: true)).ToList();
    }

    public async Task<CertificateItemResponse?> GetCertificateByCodeAsync(
        string certificateCode,
        bool includeEmail,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(certificateCode))
        {
            return null;
        }

        var normalizedCode = certificateCode.Trim();
        var entity = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.CertificateCode == normalizedCode, cancellationToken);

        return entity is null ? null : MapCertificate(entity, includeEmail);
    }

    public async Task<QuizServiceResult<ClaimCertificateResponse>> EvaluateAndClaimCertificateAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!courseExists)
        {
            return QuizServiceResult<ClaimCertificateResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var utcNow = DateTime.UtcNow;
        var enrollment = await _dbContext.Enrollments
            .AsNoTracking()
            .FirstOrDefaultAsync(
                e => e.UserId == userId &&
                     e.CourseId == courseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);

        if (enrollment is null)
        {
            return QuizServiceResult<ClaimCertificateResponse>.Forbidden(
                "Bạn chưa đăng ký khóa học này nên chưa thể nhận chứng chỉ.");
        }

        // Tính tiến độ bài học bắt buộc
        var (completedLessons, totalLessons) = await ComputeLessonProgressAsync(userId, courseId, cancellationToken);

        // Tính điều kiện bài kiểm tra bắt buộc
        var (passedQuizzes, totalRequiredQuizzes) = await ComputeRequiredQuizProgressAsync(
            userId,
            courseId,
            enrollment.RequiredQuizIdsSnapshot,
            cancellationToken);

        // Nếu đã có chứng chỉ -> trả về ngay (idempotent)
        var existingCert = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.UserId == userId && c.CourseId == courseId, cancellationToken);

        if (existingCert is not null)
        {
            return QuizServiceResult<ClaimCertificateResponse>.Ok(new ClaimCertificateResponse
            {
                Issued = true,
                AlreadyIssued = true,
                Message = "Chứng chỉ hoàn thành khóa học này đã được cấp trước đó.",
                CompletedRequiredLessons = completedLessons,
                TotalRequiredLessons = totalLessons,
                PassedRequiredQuizzes = passedQuizzes,
                TotalRequiredQuizzes = totalRequiredQuizzes,
                Certificate = MapCertificate(existingCert, includeEmail: true)
            });
        }

        var lessonsDone = totalLessons > 0 && completedLessons >= totalLessons;
        var quizzesDone = passedQuizzes >= totalRequiredQuizzes;

        if (!lessonsDone || !quizzesDone)
        {
            var reasons = new List<string>();
            if (totalLessons == 0)
            {
                reasons.Add("khóa học hiện chưa có bài học tính tiến độ");
            }
            else if (!lessonsDone)
            {
                reasons.Add($"bạn mới hoàn thành {completedLessons}/{totalLessons} bài học bắt buộc");
            }

            if (!quizzesDone)
            {
                reasons.Add($"bạn mới đạt {passedQuizzes}/{totalRequiredQuizzes} bài kiểm tra bắt buộc");
            }

            return QuizServiceResult<ClaimCertificateResponse>.Ok(new ClaimCertificateResponse
            {
                Issued = false,
                AlreadyIssued = false,
                Message = $"Chưa đủ điều kiện cấp chứng chỉ vì {string.Join(" và ", reasons)}.",
                CompletedRequiredLessons = completedLessons,
                TotalRequiredLessons = totalLessons,
                PassedRequiredQuizzes = passedQuizzes,
                TotalRequiredQuizzes = totalRequiredQuizzes,
                Certificate = null
            });
        }

        // Cấp chứng chỉ trong Transaction + RowLock (Bậc 3: Course) để chống cấp trùng
        var (certId, alreadyExisted) = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var existingInTx = await _dbContext.Certificates
                .AsNoTracking()
                .Where(c => c.UserId == userId && c.CourseId == courseId)
                .Select(c => (int?)c.CertificateId)
                .FirstOrDefaultAsync(ct);

            if (existingInTx.HasValue)
            {
                return (existingInTx.Value, true);
            }

            var certificate = new Certificate
            {
                UserId = userId,
                CourseId = courseId,
                CertificateCode = GenerateCertificateCode(),
                IssuedAt = DateTime.UtcNow,
                Status = "Valid"
            };

            _dbContext.Certificates.Add(certificate);
            await _dbContext.SaveChangesAsync(ct);

            return (certificate.CertificateId, false);
        }, cancellationToken: cancellationToken);

        var loaded = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstAsync(c => c.CertificateId == certId, cancellationToken);

        return QuizServiceResult<ClaimCertificateResponse>.Ok(new ClaimCertificateResponse
        {
            Issued = true,
            AlreadyIssued = alreadyExisted,
            Message = alreadyExisted
                ? "Chứng chỉ hoàn thành khóa học này đã được cấp trước đó."
                : "Chúc mừng! Bạn đã hoàn thành khóa học và được cấp chứng chỉ SpeakFlow AI.",
            CompletedRequiredLessons = completedLessons,
            TotalRequiredLessons = totalLessons,
            PassedRequiredQuizzes = passedQuizzes,
            TotalRequiredQuizzes = totalRequiredQuizzes,
            Certificate = MapCertificate(loaded, includeEmail: true)
        });
    }

    public async Task<CertificateItemResponse?> TryAutoIssueCertificateAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var result = await EvaluateAndClaimCertificateAsync(userId, courseId, cancellationToken);
            if (result.Succeeded && result.Data?.Issued == true)
            {
                return result.Data.Certificate;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi không nghiêm trọng khi kiểm tra cấp chứng chỉ tự động UserId={UserId}, CourseId={CourseId}", userId, courseId);
        }

        return null;
    }

    public async Task<AdminCertificateListResponse> GetCertificatesForAdminAsync(
        string? search,
        string? status,
        CancellationToken cancellationToken = default)
    {
        var allStatuses = await _dbContext.Certificates
            .AsNoTracking()
            .Select(c => c.Status)
            .ToListAsync(cancellationToken);

        var query = _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            query = query.Where(c => c.Status == s);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(c =>
                EF.Functions.ILike(c.CertificateCode, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.User.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.User.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.Course.Title, pattern, PostgreSqlSearchHelper.EscapeChar));
        }

        var rows = await query
            .OrderByDescending(c => c.IssuedAt)
            .ThenByDescending(c => c.CertificateId)
            .ToListAsync(cancellationToken);

        return new AdminCertificateListResponse
        {
            TotalCertificates = allStatuses.Count,
            ValidCertificates = allStatuses.Count(s => s == "Valid"),
            Certificates = rows.Select(c => MapCertificate(c, includeEmail: true)).ToList()
        };
    }

    public async Task<QuizServiceResult<CertificateItemResponse>> ChangeCertificateStatusAsync(
        int certificateId,
        string newStatus,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var normalized = newStatus?.Trim();
        if (!string.Equals(normalized, "Valid", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(normalized, "Revoked", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<CertificateItemResponse>.BadRequest(
                "Trạng thái chứng chỉ không hợp lệ. Chỉ chấp nhận Valid hoặc Revoked.");
        }

        var canonicalStatus = string.Equals(normalized, "Valid", StringComparison.OrdinalIgnoreCase)
            ? "Valid"
            : "Revoked";

        var cert = await _dbContext.Certificates
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.CertificateId == certificateId, cancellationToken);

        if (cert is null)
        {
            return QuizServiceResult<CertificateItemResponse>.NotFound("Không tìm thấy chứng chỉ.");
        }

        var oldStatus = cert.Status;
        cert.Status = canonicalStatus;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "ChangeCertificateStatus",
            "Certificate",
            cert.CertificateId,
            new
            {
                cert.CertificateCode,
                cert.CourseId,
                cert.UserId,
                OldStatus = oldStatus,
                NewStatus = canonicalStatus
            },
            cancellationToken);

        return QuizServiceResult<CertificateItemResponse>.Ok(MapCertificate(cert, includeEmail: true));
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private async Task<(int Completed, int Total)> ComputeLessonProgressAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken)
    {
        var snapshotStatuses = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId &&
                         lp.Lesson.Section.CourseId == courseId &&
                         lp.Lesson.IsCountedForProgress)
            .Select(lp => lp.Status)
            .ToListAsync(cancellationToken);

        if (snapshotStatuses.Count > 0)
        {
            return (snapshotStatuses.Count(s => s == "Completed"), snapshotStatuses.Count);
        }

        // Fallback nếu enrollment cũ chưa có snapshot LearningProgresses
        var activeLessonIds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.IsCountedForProgress && l.Section.IsActive && l.Section.CourseId == courseId)
            .Select(l => l.LessonId)
            .ToListAsync(cancellationToken);

        if (activeLessonIds.Count == 0)
        {
            return (0, 0);
        }

        var completedCount = await _dbContext.LearningProgresses
            .AsNoTracking()
            .CountAsync(
                lp => lp.UserId == userId &&
                      activeLessonIds.Contains(lp.LessonId) &&
                      lp.Status == "Completed",
                cancellationToken);

        return (completedCount, activeLessonIds.Count);
    }

    private async Task<(int Passed, int TotalRequired)> ComputeRequiredQuizProgressAsync(
        int userId,
        int courseId,
        string? requiredQuizIdsSnapshotJson,
        CancellationToken cancellationToken)
    {
        var snapshotIds = ParseQuizIdArray(requiredQuizIdsSnapshotJson);

        List<int> effectiveRequiredQuizIds;
        if (snapshotIds.Count > 0)
        {
            // Bỏ qua các quiz đã Archived nếu có
            effectiveRequiredQuizIds = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => snapshotIds.Contains(q.QuizId) && q.Status != "Archived")
                .Select(q => q.QuizId)
                .ToListAsync(cancellationToken);
        }
        else
        {
            // Kiểm tra bài kiểm tra bắt buộc đang Published của khóa học
            effectiveRequiredQuizIds = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => q.CourseId == courseId && q.Status == "Published" && q.IsRequiredForCertificate)
                .Select(q => q.QuizId)
                .ToListAsync(cancellationToken);
        }

        if (effectiveRequiredQuizIds.Count == 0)
        {
            return (0, 0);
        }

        var passedQuizIds = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Where(a => a.UserId == userId &&
                        effectiveRequiredQuizIds.Contains(a.QuizId) &&
                        a.Status == "Submitted" &&
                        a.ResultStatus == "Passed")
            .Select(a => a.QuizId)
            .Distinct()
            .ToListAsync(cancellationToken);

        return (passedQuizIds.Count, effectiveRequiredQuizIds.Count);
    }

    private static List<int> ParseQuizIdArray(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return new List<int>();
        }

        try
        {
            return JsonSerializer.Deserialize<List<int>>(json) ?? new List<int>();
        }
        catch
        {
            return new List<int>();
        }
    }

    private static string GenerateCertificateCode()
    {
        var datePart = DateTime.UtcNow.ToString("yyyyMMdd");
        var randomHex = Convert.ToHexString(RandomNumberGenerator.GetBytes(4));
        return $"SF-CERT-{datePart}-{randomHex}";
    }

    private static CertificateItemResponse MapCertificate(Certificate c, bool includeEmail)
    {
        return new CertificateItemResponse
        {
            CertificateId = c.CertificateId,
            CertificateCode = c.CertificateCode,
            UserId = c.UserId,
            StudentName = c.User.FullName,
            StudentEmail = includeEmail ? c.User.Email : null,
            CourseId = c.CourseId,
            CourseTitle = c.Course.Title,
            CourseSlug = c.Course.Slug,
            CourseLevel = c.Course.Level,
            IssuedAt = c.IssuedAt,
            Status = c.Status,
            PlatformName = PlatformBrandName
        };
    }
}
