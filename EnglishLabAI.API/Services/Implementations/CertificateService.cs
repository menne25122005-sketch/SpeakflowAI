using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Certificates;
using EnglishLabAI.DTOs.Evaluation;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.Entities;
using EnglishLabAI.Options;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace EnglishLabAI.Services.Implementations;

public class CertificateService : ICertificateService
{
    private const string PlatformBrandName = "English Lab AI";
    private const string CodeRandomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly ApplicationDbContext _dbContext;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;
    private readonly ICertificateTemplateStore _certificateTemplateStore;
    private readonly ICertificateNumberStore _certificateNumberStore;
    private readonly IEmailService _emailService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly IAcademicEvaluationService _academicEvaluationService;
    private readonly ICourseGradingConfigStore _gradingConfigStore;
    private readonly EmailSettings _emailSettings;
    private readonly ILogger<CertificateService> _logger;

    public CertificateService(
        ApplicationDbContext dbContext,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService,
        ICertificateTemplateStore certificateTemplateStore,
        ICertificateNumberStore certificateNumberStore,
        IEmailService emailService,
        IRealtimeNotificationService realtimeNotificationService,
        IAcademicEvaluationService academicEvaluationService,
        ICourseGradingConfigStore gradingConfigStore,
        IOptions<EmailSettings> emailSettings,
        ILogger<CertificateService> logger)
    {
        _dbContext = dbContext;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
        _certificateTemplateStore = certificateTemplateStore;
        _certificateNumberStore = certificateNumberStore;
        _emailService = emailService;
        _realtimeNotificationService = realtimeNotificationService;
        _academicEvaluationService = academicEvaluationService;
        _gradingConfigStore = gradingConfigStore;
        _emailSettings = emailSettings.Value;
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
                .ThenInclude(course => course.ProgramDetail)
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.IssuedAt)
            .ThenByDescending(c => c.CertificateId)
            .ToListAsync(cancellationToken);

        var durationsByCourse = await GetTotalDurationByCourseIdsAsync(
            items.Select(i => i.CourseId),
            cancellationToken);
        var templatesByCourse = await _certificateTemplateStore.GetForCoursesAsync(
            items.Select(i => i.CourseId),
            cancellationToken);
        var numbersByCertId = await ResolveCertificateNumbersAsync(
            items.Select(i => i.CertificateId),
            cancellationToken);
        var evaluationsByPair = await _academicEvaluationService.EvaluateForPairsAsync(
            items.Select(i => (i.UserId, i.CourseId)),
            cancellationToken);

        return items
            .Select(c => MapCertificate(
                c,
                includeEmail: true,
                durationsByCourse.GetValueOrDefault(c.CourseId),
                templatesByCourse.GetValueOrDefault(c.CourseId),
                numbersByCertId.GetValueOrDefault(c.CertificateId),
                evaluationsByPair.GetValueOrDefault((c.UserId, c.CourseId))))
            .ToList();
    }

    public async Task<MyCertificatesDashboardResponse> GetMyCertificatesDashboardAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var certificates = await GetMyCertificatesAsync(userId, cancellationToken);
        var certifiedCourseIds = certificates.Select(c => c.CourseId).ToHashSet();

        var utcNow = DateTime.UtcNow;
        var activeEnrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.Course)
            .Where(e => e.UserId == userId &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow) &&
                        !certifiedCourseIds.Contains(e.CourseId))
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        var enrolledProgress = new List<StudentEnrolledCertificateProgressItem>(activeEnrollments.Count);

        if (activeEnrollments.Count > 0)
        {
            var courseIds = activeEnrollments.Select(e => e.CourseId).Distinct().ToList();
            var evaluationsByCourse = await _academicEvaluationService.EvaluateForStudentCoursesAsync(
                userId,
                courseIds,
                cancellationToken);

            var progresses = await _dbContext.LearningProgresses
                .AsNoTracking()
                .Where(lp => lp.UserId == userId &&
                             courseIds.Contains(lp.Lesson.Section.CourseId) &&
                             lp.Lesson.IsCountedForProgress)
                .Select(lp => new { CourseId = lp.Lesson.Section.CourseId, lp.Status })
                .ToListAsync(cancellationToken);

            var progressByCourse = progresses
                .GroupBy(p => p.CourseId)
                .ToDictionary(g => g.Key, g => g.ToList());

            var activeLessons = await _dbContext.Lessons
                .AsNoTracking()
                .Where(l => l.IsActive &&
                            l.IsCountedForProgress &&
                            l.Section.IsActive &&
                            courseIds.Contains(l.Section.CourseId))
                .Select(l => new { CourseId = l.Section.CourseId, l.LessonId })
                .ToListAsync(cancellationToken);

            var activeLessonCountByCourse = activeLessons
                .GroupBy(l => l.CourseId)
                .ToDictionary(g => g.Key, g => g.Count());

            var publishedQuizzes = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => courseIds.Contains(q.CourseId) && q.Status == "Published")
                .Select(q => new { q.CourseId, q.QuizId, q.Title, q.PassScore, q.IsRequiredForCertificate })
                .ToListAsync(cancellationToken);

            var quizzesByCourse = publishedQuizzes
                .GroupBy(q => q.CourseId)
                .ToDictionary(g => g.Key, g => g.ToList());

            var allQuizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
            var attempts = allQuizIds.Count == 0
                ? []
                : await _dbContext.QuizAttempts
                    .AsNoTracking()
                    .Where(a => a.UserId == userId &&
                                allQuizIds.Contains(a.QuizId) &&
                                a.Status == "Submitted")
                    .Select(a => new { a.QuizId, a.ResultStatus, a.ScorePercent })
                    .ToListAsync(cancellationToken);

            var attemptsByQuiz = attempts
                .GroupBy(a => a.QuizId)
                .ToDictionary(g => g.Key, g => g.ToList());

            foreach (var enrollment in activeEnrollments)
            {
                var course = enrollment.Course;
                var minPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);

                int completedLessons;
                int totalLessons;
                if (progressByCourse.TryGetValue(course.CourseId, out var lpList) && lpList.Count > 0)
                {
                    totalLessons = lpList.Count;
                    completedLessons = lpList.Count(x => x.Status == "Completed");
                }
                else
                {
                    totalLessons = activeLessonCountByCourse.GetValueOrDefault(course.CourseId);
                    completedLessons = 0;
                }

                var lessonProgressPercent = ComputeCompletionPercent(completedLessons, totalLessons);
                var isLessonsCompleted = totalLessons > 0 && completedLessons * 100 >= totalLessons * minPercent;

                var courseQuizzes = quizzesByCourse.TryGetValue(course.CourseId, out var qList) ? qList : [];
                var (quizItems, passedQuizzes, totalRequiredQuizzes, isAllQuizzesPassed) = EvaluateRequiredQuizzesInMemory(
                    course.RequireFinalQuizPass,
                    enrollment.RequiredQuizIdsSnapshot,
                    courseQuizzes.Select(q => (q.QuizId, q.Title, q.PassScore, q.IsRequiredForCertificate)).ToList(),
                    attemptsByQuiz.ToDictionary(
                        kv => kv.Key,
                        kv => kv.Value.Select(a => (a.ResultStatus, a.ScorePercent)).ToList()));

                var missing = BuildMissingRequirements(
                    course.CertificateEnabled,
                    completedLessons,
                    totalLessons,
                    lessonProgressPercent,
                    minPercent,
                    isLessonsCompleted,
                    quizItems,
                    passedQuizzes,
                    totalRequiredQuizzes,
                    isAllQuizzesPassed);

                enrolledProgress.Add(new StudentEnrolledCertificateProgressItem
                {
                    CourseId = course.CourseId,
                    CourseTitle = course.Title,
                    CourseSlug = course.Slug,
                    CourseThumbnail = course.ThumbnailUrl,
                    CourseLevel = course.Level,
                    IsCertificateEnabled = course.CertificateEnabled,
                    CompletedLessons = completedLessons,
                    TotalLessons = totalLessons,
                    LessonProgressPercent = lessonProgressPercent,
                    MinCompletionPercent = minPercent,
                    PassedQuizzes = passedQuizzes,
                    TotalRequiredQuizzes = totalRequiredQuizzes,
                    IsEligible = course.CertificateEnabled && isLessonsCompleted && isAllQuizzesPassed,
                    MissingRequirements = missing,
                    Evaluation = evaluationsByCourse.GetValueOrDefault(course.CourseId)
                });
            }
        }

        // Ưu tiên hiển thị khóa đã đủ điều kiện lên trước
        var orderedProgress = enrolledProgress
            .OrderByDescending(p => p.IsEligible)
            .ThenByDescending(p => p.LessonProgressPercent)
            .ThenBy(p => p.CourseTitle)
            .ToList();

        return new MyCertificatesDashboardResponse
        {
            ValidCertificateCount = certificates.Count(c => string.Equals(c.Status, "Valid", StringComparison.OrdinalIgnoreCase)),
            EligibleCourseCount = orderedProgress.Count(p => p.IsEligible),
            InProgressCourseCount = orderedProgress.Count(p => !p.IsEligible),
            Certificates = certificates,
            EnrolledProgress = orderedProgress
        };
    }

    public async Task<QuizServiceResult<StudentCourseCertificateEligibilityResponse>> GetCourseEligibilityForStudentAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<StudentCourseCertificateEligibilityResponse>.NotFound("Không tìm thấy khóa học.");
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
            return QuizServiceResult<StudentCourseCertificateEligibilityResponse>.Forbidden(
                "Bạn chưa đăng ký khóa học này nên chưa thể kiểm tra điều kiện cấp chứng chỉ.");
        }

        var minPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);
        var (completedLessons, totalLessons) = await ComputeLessonProgressAsync(userId, courseId, cancellationToken);
        var lessonProgressPercent = ComputeCompletionPercent(completedLessons, totalLessons);
        var isLessonsCompleted = totalLessons > 0 && completedLessons * 100 >= totalLessons * minPercent;

        var publishedQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => q.CourseId == courseId && q.Status == "Published")
            .OrderBy(q => q.QuizId)
            .Select(q => new { q.QuizId, q.Title, q.PassScore, q.IsRequiredForCertificate })
            .ToListAsync(cancellationToken);

        var quizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
        var submittedAttempts = quizIds.Count == 0
            ? []
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => a.UserId == userId &&
                            quizIds.Contains(a.QuizId) &&
                            a.Status == "Submitted")
                .Select(a => new { a.QuizId, a.ResultStatus, a.ScorePercent })
                .ToListAsync(cancellationToken);

        var attemptsByQuiz = submittedAttempts
            .GroupBy(a => a.QuizId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(a => (a.ResultStatus, a.ScorePercent)).ToList());

        var (requiredQuizzes, passedQuizzes, totalRequiredQuizzes, isAllQuizzesPassed) = EvaluateRequiredQuizzesInMemory(
            course.RequireFinalQuizPass,
            enrollment.RequiredQuizIdsSnapshot,
            publishedQuizzes.Select(q => (q.QuizId, q.Title, q.PassScore, q.IsRequiredForCertificate)).ToList(),
            attemptsByQuiz);

        var existingCert = await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.UserId == userId && c.CourseId == courseId)
            .Select(c => new { c.CertificateCode, c.Status })
            .FirstOrDefaultAsync(cancellationToken);

        var orderedLessons = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.Section.IsActive && l.Section.CourseId == courseId)
            .OrderBy(l => l.Section.SortOrder)
            .ThenBy(l => l.SortOrder)
            .Select(l => new { l.LessonId, l.IsCountedForProgress })
            .ToListAsync(cancellationToken);

        var completedLessonIds = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId &&
                         lp.Lesson.Section.CourseId == courseId &&
                         lp.Status == "Completed")
            .Select(lp => lp.LessonId)
            .ToListAsync(cancellationToken);
        var completedSet = completedLessonIds.ToHashSet();

        var continueLessonId = orderedLessons
            .FirstOrDefault(l => l.IsCountedForProgress && !completedSet.Contains(l.LessonId))?.LessonId
            ?? orderedLessons.FirstOrDefault()?.LessonId;

        var missing = BuildMissingRequirements(
            course.CertificateEnabled,
            completedLessons,
            totalLessons,
            lessonProgressPercent,
            minPercent,
            isLessonsCompleted,
            requiredQuizzes,
            passedQuizzes,
            totalRequiredQuizzes,
            isAllQuizzesPassed);

        var evaluation = await _academicEvaluationService.EvaluateSingleAsync(userId, courseId, cancellationToken);

        return QuizServiceResult<StudentCourseCertificateEligibilityResponse>.Ok(new StudentCourseCertificateEligibilityResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseSlug = course.Slug,
            CourseLevel = course.Level,
            IsCertificateEnabled = course.CertificateEnabled,
            CompletedLessons = completedLessons,
            TotalLessons = totalLessons,
            LessonProgressPercent = lessonProgressPercent,
            MinCompletionPercent = minPercent,
            IsLessonsCompleted = isLessonsCompleted,
            RequiredQuizzes = requiredQuizzes,
            PassedQuizzes = passedQuizzes,
            TotalRequiredQuizzes = totalRequiredQuizzes,
            IsAllQuizzesPassed = isAllQuizzesPassed,
            IsEligible = course.CertificateEnabled && isLessonsCompleted && isAllQuizzesPassed,
            MissingRequirements = missing,
            ExistingCertificateCode = existingCert?.CertificateCode,
            ExistingCertificateStatus = existingCert?.Status,
            ContinueLessonId = continueLessonId,
            Evaluation = evaluation
        });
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

        if (entity is null)
        {
            return null;
        }

        var durations = await GetTotalDurationByCourseIdsAsync([entity.CourseId], cancellationToken);
        var template = await _certificateTemplateStore.GetForCourseAsync(entity.CourseId, cancellationToken);
        var numberRecord = await ResolveSingleCertificateNumberAsync(entity.CertificateId, cancellationToken);
        var evaluation = await _academicEvaluationService.EvaluateSingleAsync(entity.UserId, entity.CourseId, cancellationToken);
        return MapCertificate(entity, includeEmail, durations.GetValueOrDefault(entity.CourseId), template, numberRecord, evaluation);
    }

    public async Task<QuizServiceResult<ClaimCertificateResponse>> EvaluateAndClaimCertificateAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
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

        var minPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);
        var (completedLessons, totalLessons) = await ComputeLessonProgressAsync(userId, courseId, cancellationToken);
        var completionPercent = ComputeCompletionPercent(completedLessons, totalLessons);

        var (passedQuizzes, totalRequiredQuizzes, quizPassed) = await ComputeQuizEligibilityAsync(
            userId,
            courseId,
            course.RequireFinalQuizPass,
            enrollment.RequiredQuizIdsSnapshot,
            cancellationToken);

        // Nếu đã có chứng chỉ đang hiệu lực -> trả về ngay (idempotent)
        var existingCert = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.UserId == userId && c.CourseId == courseId, cancellationToken);

        if (existingCert is not null && existingCert.Status == "Valid")
        {
            var durations = await GetTotalDurationByCourseIdsAsync([courseId], cancellationToken);
            var existingTemplate = await _certificateTemplateStore.GetForCourseAsync(courseId, cancellationToken);
            var existingNumber = await ResolveSingleCertificateNumberAsync(existingCert.CertificateId, cancellationToken);
            var existingEval = await _academicEvaluationService.EvaluateSingleAsync(existingCert.UserId, existingCert.CourseId, cancellationToken);
            return QuizServiceResult<ClaimCertificateResponse>.Ok(new ClaimCertificateResponse
            {
                Issued = true,
                AlreadyIssued = true,
                Message = "Chứng chỉ hoàn thành khóa học này đã được cấp trước đó.",
                CompletedRequiredLessons = completedLessons,
                TotalRequiredLessons = totalLessons,
                CompletionPercent = completionPercent,
                MinCompletionPercent = minPercent,
                PassedRequiredQuizzes = passedQuizzes,
                TotalRequiredQuizzes = totalRequiredQuizzes,
                Certificate = MapCertificate(existingCert, includeEmail: true, durations.GetValueOrDefault(courseId), existingTemplate, existingNumber, existingEval)
            });
        }

        if (existingCert is not null && existingCert.Status == "Revoked")
        {
            var reasonMsg = string.IsNullOrWhiteSpace(existingCert.RevokeReason)
                ? "Chứng chỉ của bạn cho khóa học này đã bị quản trị viên thu hồi hiệu lực."
                : $"Chứng chỉ của bạn cho khóa học này đã bị quản trị viên thu hồi hiệu lực ({existingCert.RevokeReason}).";

            return QuizServiceResult<ClaimCertificateResponse>.BadRequest(reasonMsg);
        }

        if (!course.CertificateEnabled)
        {
            return QuizServiceResult<ClaimCertificateResponse>.BadRequest(
                "Khóa học này hiện chưa bật chế độ cấp chứng chỉ hoàn thành.");
        }

        var lessonsDone = totalLessons > 0 && completedLessons * 100 >= totalLessons * minPercent;

        if (!lessonsDone || !quizPassed)
        {
            var reasons = new List<string>();
            if (totalLessons == 0)
            {
                reasons.Add("khóa học hiện chưa có bài học tính tiến độ");
            }
            else if (!lessonsDone)
            {
                reasons.Add($"bạn mới hoàn thành {completionPercent}% ({completedLessons}/{totalLessons} bài học, yêu cầu tối thiểu {minPercent}%)");
            }

            if (!quizPassed)
            {
                reasons.Add($"bạn chưa đạt bài kiểm tra yêu cầu ({passedQuizzes}/{totalRequiredQuizzes} bài đạt)");
            }

            return QuizServiceResult<ClaimCertificateResponse>.BadRequest(
                $"Chưa đủ điều kiện cấp chứng chỉ: {string.Join("; ", reasons)}.");
        }

        await EnsureCertificateNumbersSyncedAsync(cancellationToken);

        // Cấp chứng chỉ trong Transaction + RowLock (Bậc 3: Course) để chống cấp trùng
        var (certId, alreadyExisted) = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var existingInTx = await _dbContext.Certificates
                .AsNoTracking()
                .Where(c => c.UserId == userId && c.CourseId == courseId)
                .Select(c => new { c.CertificateId, c.Status })
                .FirstOrDefaultAsync(ct);

            if (existingInTx is not null)
            {
                return (existingInTx.CertificateId, true);
            }

            var code = await GenerateUniqueCertificateCodeAsync(course, ct);
            var certificate = new Certificate
            {
                UserId = userId,
                CourseId = courseId,
                CertificateCode = code,
                IssuedAt = DateTime.UtcNow,
                Status = "Valid",
                RevokeReason = null
            };

            _dbContext.Certificates.Add(certificate);
            await _dbContext.SaveChangesAsync(ct);

            return (certificate.CertificateId, false);
        }, cancellationToken: cancellationToken);

        var assignedNumber = await _certificateNumberStore.AssignNextAsync(
            certId,
            courseId,
            forceNew: false,
            cancellationToken);

        var loaded = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstAsync(c => c.CertificateId == certId, cancellationToken);

        var courseDurations = await GetTotalDurationByCourseIdsAsync([courseId], cancellationToken);
        var courseTemplate = await _certificateTemplateStore.GetForCourseAsync(courseId, cancellationToken);
        var courseEval = await _academicEvaluationService.EvaluateSingleAsync(loaded.UserId, loaded.CourseId, cancellationToken);
        var mappedCert = MapCertificate(loaded, includeEmail: true, courseDurations.GetValueOrDefault(courseId), courseTemplate, assignedNumber, courseEval);

        if (!alreadyExisted && loaded.Status == "Valid")
        {
            await TrySendCertificateIssuedEmailAsync(loaded, mappedCert.CertificateTitle, mappedCert.CertificateNumber, cancellationToken);
            await TryPublishCertificateIssuedRealtimeAsync(loaded, mappedCert.CertificateTitle, mappedCert.CertificateNumber, cancellationToken);
        }

        return QuizServiceResult<ClaimCertificateResponse>.Ok(new ClaimCertificateResponse
        {
            Issued = loaded.Status == "Valid",
            AlreadyIssued = alreadyExisted,
            Message = alreadyExisted
                ? "Chứng chỉ hoàn thành khóa học này đã được cấp trước đó."
                : "Chúc mừng! Bạn đã hoàn thành khóa học và được cấp chứng chỉ English Lab AI.",
            CompletedRequiredLessons = completedLessons,
            TotalRequiredLessons = totalLessons,
            CompletionPercent = completionPercent,
            MinCompletionPercent = minPercent,
            PassedRequiredQuizzes = passedQuizzes,
            TotalRequiredQuizzes = totalRequiredQuizzes,
            Certificate = mappedCert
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
        int? programDetailId,
        int? courseId,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        string? search,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        await EnsureCertificateNumbersSyncedAsync(cancellationToken);

        // Global KPIs
        var allSummary = await _dbContext.Certificates
            .AsNoTracking()
            .Select(c => new { c.Status, c.CourseId, CourseTitle = c.Course.Title })
            .ToListAsync(cancellationToken);

        var totalIssued = allSummary.Count;
        var validCount = allSummary.Count(x => x.Status == "Valid");
        var revokedCount = allSummary.Count(x => x.Status == "Revoked");

        var topCourseGroup = allSummary
            .GroupBy(x => new { x.CourseId, x.CourseTitle })
            .Select(g => new { g.Key.CourseTitle, Count = g.Count() })
            .OrderByDescending(g => g.Count)
            .ThenBy(g => g.CourseTitle)
            .FirstOrDefault();

        // Filtered query
        var query = _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
                .ThenInclude(course => course.ProgramDetail)
            .AsQueryable();

        if (programDetailId.HasValue)
        {
            if (programDetailId.Value == 0)
            {
                query = query.Where(c => c.Course.ProgramDetailId == null);
            }
            else if (programDetailId.Value > 0)
            {
                query = query.Where(c => c.Course.ProgramDetailId == programDetailId.Value);
            }
        }

        if (courseId.HasValue && courseId.Value > 0)
        {
            query = query.Where(c => c.CourseId == courseId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            query = query.Where(c => c.Status == s);
        }

        if (fromDate.HasValue)
        {
            var fromUtc = DateTime.SpecifyKind(fromDate.Value.Date, DateTimeKind.Utc);
            query = query.Where(c => c.IssuedAt >= fromUtc);
        }

        if (toDate.HasValue)
        {
            var toExclusiveUtc = DateTime.SpecifyKind(toDate.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(c => c.IssuedAt < toExclusiveUtc);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var trimmedSearch = search.Trim();
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(trimmedSearch);
            var matchedNumberCertIds = await _certificateNumberStore.FindCertificateIdsMatchingAsync(
                trimmedSearch,
                cancellationToken);

            query = query.Where(c =>
                matchedNumberCertIds.Contains(c.CertificateId) ||
                EF.Functions.ILike(c.CertificateCode, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.User.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.User.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.Course.Title, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (c.Course.ProgramDetail != null && EF.Functions.ILike(c.Course.ProgramDetail.Name, pattern, PostgreSqlSearchHelper.EscapeChar)));
        }

        // Thống kê nhóm theo Chương trình học -> Khóa học trên toàn bộ tập đã lọc
        var filteredSummaries = await query
            .Select(c => new
            {
                c.CertificateId,
                c.CourseId,
                CourseTitle = c.Course.Title,
                CourseLevel = c.Course.Level,
                c.Course.ProgramDetailId,
                ProgramCode = c.Course.ProgramDetail != null ? c.Course.ProgramDetail.Code : null,
                ProgramName = c.Course.ProgramDetail != null ? c.Course.ProgramDetail.Name : null,
                c.Status,
                c.IssuedAt
            })
            .ToListAsync(cancellationToken);

        var totalFiltered = filteredSummaries.Count;
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalFiltered / (double)safePageSize));
        if (safePage > totalPages)
        {
            safePage = totalPages;
        }

        var rows = await query
            .OrderByDescending(c => c.IssuedAt)
            .ThenByDescending(c => c.CertificateId)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .ToListAsync(cancellationToken);

        var summaryCourseIds = filteredSummaries.Select(x => x.CourseId).Distinct().ToList();
        var gradingConfigsByCourse = await _gradingConfigStore.GetForCoursesAsync(summaryCourseIds, cancellationToken);
        var latestCertIdByCourse = filteredSummaries
            .GroupBy(x => x.CourseId)
            .ToDictionary(
                g => g.Key,
                g => g.OrderByDescending(x => x.IssuedAt).ThenByDescending(x => x.CertificateId).First().CertificateId);
        var allNeededCertIds = rows.Select(r => r.CertificateId)
            .Union(latestCertIdByCourse.Values)
            .Distinct()
            .ToList();

        var durationsByCourse = await GetTotalDurationByCourseIdsAsync(
            rows.Select(r => r.CourseId),
            cancellationToken);
        var templatesByCourse = await _certificateTemplateStore.GetForCoursesAsync(
            rows.Select(r => r.CourseId),
            cancellationToken);
        var numbersByCertId = await _certificateNumberStore.GetByCertificateIdsAsync(
            allNeededCertIds,
            cancellationToken);
        var evaluationsByPair = await _academicEvaluationService.EvaluateForPairsAsync(
            rows.Select(r => (r.UserId, r.CourseId)),
            cancellationToken);
        var nextNumberPreview = await _certificateNumberStore.GetNextPreviewAsync(cancellationToken);

        var programGroups = filteredSummaries
            .GroupBy(x => new
            {
                x.ProgramDetailId,
                x.ProgramCode,
                ProgramName = string.IsNullOrWhiteSpace(x.ProgramName) ? "Chưa phân chương trình học" : x.ProgramName
            })
            .Select(pg =>
            {
                var courseGroups = pg
                    .GroupBy(x => new { x.CourseId, x.CourseTitle, x.CourseLevel })
                    .Select(cg =>
                    {
                        var latest = cg.OrderByDescending(x => x.IssuedAt).ThenByDescending(x => x.CertificateId).First();
                        var gCfg = gradingConfigsByCourse.GetValueOrDefault(cg.Key.CourseId);
                        var gScale = GradingScales.Normalize(gCfg?.GradingScale);
                        numbersByCertId.TryGetValue(latest.CertificateId, out var latestNumRec);

                        return new AdminCertificateCourseGroupSummary
                        {
                            CourseId = cg.Key.CourseId,
                            CourseTitle = cg.Key.CourseTitle,
                            CourseLevel = cg.Key.CourseLevel,
                            GradingScale = gScale,
                            GradingScaleLabel = GradingScales.GetLabel(gScale),
                            TotalCount = cg.Count(),
                            ValidCount = cg.Count(x => x.Status == "Valid"),
                            RevokedCount = cg.Count(x => x.Status == "Revoked"),
                            LatestIssuedAt = latest.IssuedAt,
                            LatestCertificateNumber = latestNumRec?.CertificateNumber
                        };
                    })
                    .OrderByDescending(c => c.TotalCount)
                    .ThenBy(c => c.CourseTitle)
                    .ToList();

                return new AdminCertificateProgramGroupSummary
                {
                    ProgramDetailId = pg.Key.ProgramDetailId,
                    ProgramCode = pg.Key.ProgramCode,
                    ProgramName = pg.Key.ProgramName,
                    CourseCount = courseGroups.Count,
                    TotalCount = pg.Count(),
                    ValidCount = pg.Count(x => x.Status == "Valid"),
                    RevokedCount = pg.Count(x => x.Status == "Revoked"),
                    Courses = courseGroups
                };
            })
            .OrderByDescending(p => p.ProgramDetailId.HasValue)
            .ThenByDescending(p => p.TotalCount)
            .ThenBy(p => p.ProgramName)
            .ToList();

        return new AdminCertificateListResponse
        {
            TotalCertificates = totalIssued,
            ValidCertificates = validCount,
            TotalIssued = totalIssued,
            ValidCount = validCount,
            RevokedCount = revokedCount,
            TopCourseTitle = topCourseGroup?.CourseTitle,
            TopCourseCount = topCourseGroup?.Count ?? 0,
            NextCertificateSequenceNumber = nextNumberPreview.NextSequenceNumber,
            NextCertificateNumber = nextNumberPreview.NextCertificateNumber,
            Page = safePage,
            PageSize = safePageSize,
            TotalFilteredCount = totalFiltered,
            TotalPages = totalPages,
            ProgramGroups = programGroups,
            Certificates = rows
                .Select(c => MapCertificate(
                    c,
                    includeEmail: true,
                    durationsByCourse.GetValueOrDefault(c.CourseId),
                    templatesByCourse.GetValueOrDefault(c.CourseId),
                    numbersByCertId.GetValueOrDefault(c.CertificateId),
                    evaluationsByPair.GetValueOrDefault((c.UserId, c.CourseId))))
                .ToList()
        };
    }

    public async Task<QuizServiceResult<AdminCourseCertificateEligibilityResponse>> GetCourseEligibilityForAdminAsync(
        int? courseId,
        int? programDetailId,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var singleCourseMode = courseId.HasValue && courseId.Value > 0;

        var coursesQuery = _dbContext.Courses.AsNoTracking().AsQueryable();
        if (singleCourseMode)
        {
            coursesQuery = coursesQuery.Where(c => c.CourseId == courseId!.Value);
        }
        else if (programDetailId.HasValue)
        {
            if (programDetailId.Value == 0)
            {
                coursesQuery = coursesQuery.Where(c => c.ProgramDetailId == null);
            }
            else if (programDetailId.Value > 0)
            {
                coursesQuery = coursesQuery.Where(c => c.ProgramDetailId == programDetailId.Value);
            }
        }

        var targetCourses = await coursesQuery.ToListAsync(cancellationToken);

        if (singleCourseMode && targetCourses.Count == 0)
        {
            return QuizServiceResult<AdminCourseCertificateEligibilityResponse>.NotFound("Không tìm thấy khóa học.");
        }

        await EnsureCertificateNumbersSyncedAsync(cancellationToken);
        var nextNumberPreview = await _certificateNumberStore.GetNextPreviewAsync(cancellationToken);

        var courseById = targetCourses.ToDictionary(c => c.CourseId);
        var courseIds = targetCourses.Select(c => c.CourseId).ToList();

        if (courseIds.Count == 0)
        {
            return QuizServiceResult<AdminCourseCertificateEligibilityResponse>.Ok(new AdminCourseCertificateEligibilityResponse
            {
                CourseId = null,
                CourseTitle = "Tất cả khóa học",
                CourseLevel = string.Empty,
                CertificateEnabled = true,
                MinCompletionPercent = 100,
                RequireFinalQuizPass = false,
                HasActiveQuizzes = false,
                TotalCountedLessons = 0,
                NextCertificateSequenceNumber = nextNumberPreview.NextSequenceNumber,
                NextCertificateNumber = nextNumberPreview.NextCertificateNumber,
                Students = []
            });
        }

        var activeLessonCountsByCourse = (await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.IsCountedForProgress && l.Section.IsActive && courseIds.Contains(l.Section.CourseId))
            .Select(l => new { l.Section.CourseId, l.LessonId })
            .ToListAsync(cancellationToken))
            .GroupBy(x => x.CourseId)
            .ToDictionary(g => g.Key, g => g.Count());

        var publishedQuizzesByCourse = (await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => courseIds.Contains(q.CourseId) && q.Status == "Published")
            .Select(q => new { q.CourseId, q.QuizId, q.IsRequiredForCertificate })
            .ToListAsync(cancellationToken))
            .GroupBy(x => x.CourseId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var enrollQuery = _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.User)
            .Where(e => courseIds.Contains(e.CourseId) && e.Status == "Active");

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            enrollQuery = enrollQuery.Where(e =>
                EF.Functions.ILike(e.User.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(e.User.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(e.Course.Title, pattern, PostgreSqlSearchHelper.EscapeChar));
        }

        var enrollments = await enrollQuery
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        var userIds = enrollments.Select(e => e.UserId).Distinct().ToList();
        var enrolledCourseIds = enrollments.Select(e => e.CourseId).Distinct().ToList();

        // Batch-load learning progress for these users across the enrolled courses
        var progresses = userIds.Count == 0
            ? []
            : await _dbContext.LearningProgresses
                .AsNoTracking()
                .Where(lp => userIds.Contains(lp.UserId) &&
                             enrolledCourseIds.Contains(lp.Lesson.Section.CourseId) &&
                             lp.Lesson.IsCountedForProgress)
                .Select(lp => new { lp.UserId, lp.Lesson.Section.CourseId, lp.LessonId, lp.Status })
                .ToListAsync(cancellationToken);

        var progressByKey = progresses
            .GroupBy(p => (p.CourseId, p.UserId))
            .ToDictionary(g => g.Key, g => g.ToList());

        // Batch-load submitted quiz attempts across enrolled courses
        var attempts = userIds.Count == 0
            ? []
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => userIds.Contains(a.UserId) &&
                            enrolledCourseIds.Contains(a.Quiz.CourseId) &&
                            a.Status == "Submitted")
                .Select(a => new { a.UserId, a.Quiz.CourseId, a.QuizId, a.ResultStatus, a.ScorePercent })
                .ToListAsync(cancellationToken);

        var attemptsByKey = attempts
            .GroupBy(a => (a.CourseId, a.UserId))
            .ToDictionary(g => g.Key, g => g.ToList());

        var certificates = userIds.Count == 0
            ? []
            : await _dbContext.Certificates
                .AsNoTracking()
                .Where(c => enrolledCourseIds.Contains(c.CourseId) && userIds.Contains(c.UserId))
                .ToListAsync(cancellationToken);

        var certByKey = certificates.ToDictionary(c => (c.CourseId, c.UserId));
        var certNumbersById = await _certificateNumberStore.GetByCertificateIdsAsync(
            certificates.Select(c => c.CertificateId),
            cancellationToken);

        var studentItems = new List<AdminCourseStudentEligibilityItem>(enrollments.Count);
        foreach (var e in enrollments)
        {
            if (!courseById.TryGetValue(e.CourseId, out var course)) continue;

            var minPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);
            var activeLessonCount = activeLessonCountsByCourse.GetValueOrDefault(course.CourseId, 0);
            var courseQuizzes = publishedQuizzesByCourse.GetValueOrDefault(course.CourseId);
            var allPublishedQuizIds = courseQuizzes?.Select(q => q.QuizId).ToList() ?? [];
            var requiredQuizIdsDefault = courseQuizzes?
                .Where(q => q.IsRequiredForCertificate)
                .Select(q => q.QuizId)
                .ToList() ?? [];
            var hasActiveQuizzes = allPublishedQuizIds.Count > 0;

            int completedLessons;
            int totalLessons;
            if (progressByKey.TryGetValue((e.CourseId, e.UserId), out var userProgress) && userProgress.Count > 0)
            {
                totalLessons = userProgress.Count;
                completedLessons = userProgress.Count(p => p.Status == "Completed");
            }
            else
            {
                totalLessons = activeLessonCount;
                completedLessons = 0;
            }

            var completionPercent = ComputeCompletionPercent(completedLessons, totalLessons);
            var lessonsDone = totalLessons > 0 && completedLessons * 100 >= totalLessons * minPercent;

            // Quiz evaluation
            var userAttempts = attemptsByKey.TryGetValue((e.CourseId, e.UserId), out var ua) ? ua : [];
            decimal? bestQuizScore = userAttempts.Count > 0 ? userAttempts.Max(a => a.ScorePercent) : null;

            bool quizRequired;
            bool quizPassed;
            int passedQuizzes;
            int totalReqQuizzes;

            if (!course.RequireFinalQuizPass || !hasActiveQuizzes)
            {
                quizRequired = false;
                quizPassed = true;
                passedQuizzes = 0;
                totalReqQuizzes = 0;
            }
            else
            {
                quizRequired = true;
                var snapshotIds = ParseQuizIdArray(e.RequiredQuizIdsSnapshot)
                    .Where(id => allPublishedQuizIds.Contains(id))
                    .Distinct()
                    .ToList();

                var targetQuizIds = snapshotIds.Count > 0
                    ? snapshotIds
                    : (requiredQuizIdsDefault.Count > 0 ? requiredQuizIdsDefault : allPublishedQuizIds);

                var passedSet = userAttempts
                    .Where(a => a.ResultStatus == "Passed" && targetQuizIds.Contains(a.QuizId))
                    .Select(a => a.QuizId)
                    .Distinct()
                    .ToList();

                if (snapshotIds.Count > 0 || requiredQuizIdsDefault.Count > 0)
                {
                    totalReqQuizzes = targetQuizIds.Count;
                    passedQuizzes = passedSet.Count;
                    quizPassed = passedQuizzes >= totalReqQuizzes;
                }
                else
                {
                    totalReqQuizzes = 1;
                    passedQuizzes = passedSet.Count > 0 ? 1 : 0;
                    quizPassed = passedSet.Count > 0;
                }
            }

            certByKey.TryGetValue((e.CourseId, e.UserId), out var existingCert);
            var existingCertNum = existingCert is not null
                ? certNumbersById.GetValueOrDefault(existingCert.CertificateId)
                : null;

            studentItems.Add(new AdminCourseStudentEligibilityItem
            {
                CourseId = course.CourseId,
                CourseTitle = course.Title,
                CourseLevel = course.Level,
                MinCompletionPercent = minPercent,
                CertificateEnabled = course.CertificateEnabled,
                UserId = e.UserId,
                StudentName = e.User.FullName,
                StudentEmail = e.User.Email,
                EnrolledAt = e.ActivatedAt ?? e.CreatedAt,
                CompletedLessons = completedLessons,
                TotalLessons = totalLessons,
                CompletionPercent = completionPercent,
                QuizRequired = quizRequired,
                QuizPassed = quizPassed,
                BestQuizScore = bestQuizScore,
                PassedQuizzes = passedQuizzes,
                TotalRequiredQuizzes = totalReqQuizzes,
                IsEligible = course.CertificateEnabled && lessonsDone && quizPassed,
                CertificateId = existingCert?.CertificateId,
                CertificateSequenceNumber = existingCertNum?.SequenceNumber,
                CertificateNumber = existingCertNum?.CertificateNumber,
                CertificateCode = existingCert?.CertificateCode,
                CertificateStatus = existingCert?.Status,
                IssuedAt = existingCert?.IssuedAt
            });
        }

        if (singleCourseMode)
        {
            var singleCourse = targetCourses[0];
            var singleMin = Math.Clamp(singleCourse.MinCompletionPercent, 1, 100);
            var singleQuizzes = publishedQuizzesByCourse.GetValueOrDefault(singleCourse.CourseId);
            return QuizServiceResult<AdminCourseCertificateEligibilityResponse>.Ok(new AdminCourseCertificateEligibilityResponse
            {
                CourseId = singleCourse.CourseId,
                CourseTitle = singleCourse.Title,
                CourseLevel = singleCourse.Level,
                CertificateEnabled = singleCourse.CertificateEnabled,
                MinCompletionPercent = singleMin,
                RequireFinalQuizPass = singleCourse.RequireFinalQuizPass,
                HasActiveQuizzes = singleQuizzes is { Count: > 0 },
                TotalCountedLessons = activeLessonCountsByCourse.GetValueOrDefault(singleCourse.CourseId, 0),
                NextCertificateSequenceNumber = nextNumberPreview.NextSequenceNumber,
                NextCertificateNumber = nextNumberPreview.NextCertificateNumber,
                Students = studentItems
            });
        }

        return QuizServiceResult<AdminCourseCertificateEligibilityResponse>.Ok(new AdminCourseCertificateEligibilityResponse
        {
            CourseId = null,
            CourseTitle = "Tất cả khóa học",
            CourseLevel = string.Empty,
            CertificateEnabled = true,
            MinCompletionPercent = 100,
            RequireFinalQuizPass = false,
            HasActiveQuizzes = false,
            TotalCountedLessons = 0,
            NextCertificateSequenceNumber = nextNumberPreview.NextSequenceNumber,
            NextCertificateNumber = nextNumberPreview.NextCertificateNumber,
            Students = studentItems
        });
    }

    public async Task<QuizServiceResult<CertificateItemResponse>> IssueCertificateByAdminAsync(
        AdminIssueCertificateRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == request.CourseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<CertificateItemResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var user = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == request.UserId, cancellationToken);

        if (user is null)
        {
            return QuizServiceResult<CertificateItemResponse>.NotFound("Không tìm thấy tài khoản học viên.");
        }

        if (!request.OverrideEligibility)
        {
            if (!course.CertificateEnabled)
            {
                return QuizServiceResult<CertificateItemResponse>.BadRequest(
                    "Khóa học này đang tắt chế độ cấp chứng chỉ. Hãy bật chế độ cấp chứng chỉ hoặc chọn cấp ngoại lệ.");
            }

            var enrollment = await _dbContext.Enrollments
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    e => e.UserId == request.UserId && e.CourseId == request.CourseId && e.Status == "Active",
                    cancellationToken);

            if (enrollment is null)
            {
                return QuizServiceResult<CertificateItemResponse>.BadRequest(
                    "Học viên chưa có quyền học (Enrollment) đang hiệu lực cho khóa học này.");
            }

            var minPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);
            var (completedLessons, totalLessons) = await ComputeLessonProgressAsync(request.UserId, request.CourseId, cancellationToken);
            var completionPercent = ComputeCompletionPercent(completedLessons, totalLessons);
            var lessonsDone = totalLessons > 0 && completedLessons * 100 >= totalLessons * minPercent;

            var (_, _, quizPassed) = await ComputeQuizEligibilityAsync(
                request.UserId,
                request.CourseId,
                course.RequireFinalQuizPass,
                enrollment.RequiredQuizIdsSnapshot,
                cancellationToken);

            if (!lessonsDone || !quizPassed)
            {
                return QuizServiceResult<CertificateItemResponse>.BadRequest(
                    $"Học viên chưa đủ điều kiện cấp chứng chỉ (tiến độ hiện tại: {completionPercent}% / yêu cầu {minPercent}%, bài kiểm tra: {(quizPassed ? "Đạt" : "Chưa đạt")}). Bạn có thể chọn tùy chọn cấp ngoại lệ nếu cần.");
            }
        }

        await EnsureCertificateNumbersSyncedAsync(cancellationToken);

        var txResult = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, request.CourseId, ct);

            var existing = await _dbContext.Certificates
                .FirstOrDefaultAsync(c => c.UserId == request.UserId && c.CourseId == request.CourseId, ct);

            if (existing is not null && existing.Status == "Valid")
            {
                return QuizServiceResult<(int CertificateId, bool ReissuedFromRevoked)>.Conflict(
                    $"Học viên đã có chứng chỉ đang hiệu lực ({existing.CertificateCode}) cho khóa học này.");
            }

            Certificate targetCert;
            bool reissuedFromRevoked = false;

            if (existing is not null)
            {
                // Khóa học và học viên có unique index (UserId, CourseId) -> cấp lại trên bản ghi đã thu hồi
                existing.CertificateCode = await GenerateUniqueCertificateCodeAsync(course, ct);
                existing.IssuedAt = DateTime.UtcNow;
                existing.Status = "Valid";
                existing.RevokeReason = null;
                targetCert = existing;
                reissuedFromRevoked = true;
            }
            else
            {
                targetCert = new Certificate
                {
                    UserId = request.UserId,
                    CourseId = request.CourseId,
                    CertificateCode = await GenerateUniqueCertificateCodeAsync(course, ct),
                    IssuedAt = DateTime.UtcNow,
                    Status = "Valid",
                    RevokeReason = null
                };
                _dbContext.Certificates.Add(targetCert);
            }

            await _dbContext.SaveChangesAsync(ct);

            return QuizServiceResult<(int CertificateId, bool ReissuedFromRevoked)>.Ok(
                (targetCert.CertificateId, reissuedFromRevoked));
        }, cancellationToken: cancellationToken);

        if (!txResult.Succeeded)
        {
            return txResult.Status == QuizServiceStatus.Conflict
                ? QuizServiceResult<CertificateItemResponse>.Conflict(txResult.ErrorMessage ?? "Học viên đã có chứng chỉ đang hiệu lực.")
                : QuizServiceResult<CertificateItemResponse>.BadRequest(txResult.ErrorMessage ?? "Không thể cấp chứng chỉ.");
        }

        var (issuedCertId, wasReissued) = txResult.Data;
        var assignedNumber = await _certificateNumberStore.AssignNextAsync(
            issuedCertId,
            request.CourseId,
            forceNew: wasReissued,
            cancellationToken);

        var loaded = await _dbContext.Certificates
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Course)
            .FirstAsync(c => c.CertificateId == issuedCertId, cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "IssueCertificate",
            "Certificate",
            loaded.CertificateId,
            new
            {
                assignedNumber.SequenceNumber,
                assignedNumber.CertificateNumber,
                loaded.CertificateCode,
                loaded.UserId,
                loaded.CourseId,
                request.OverrideEligibility,
                ReissuedFromRevoked = wasReissued
            },
            cancellationToken);

        var durations = await GetTotalDurationByCourseIdsAsync([loaded.CourseId], cancellationToken);
        var template = await _certificateTemplateStore.GetForCourseAsync(loaded.CourseId, cancellationToken);
        var adminIssuedEval = await _academicEvaluationService.EvaluateSingleAsync(loaded.UserId, loaded.CourseId, cancellationToken);
        var mapped = MapCertificate(loaded, includeEmail: true, durations.GetValueOrDefault(loaded.CourseId), template, assignedNumber, adminIssuedEval);

        if (loaded.Status == "Valid")
        {
            await TrySendCertificateIssuedEmailAsync(loaded, mapped.CertificateTitle, mapped.CertificateNumber, cancellationToken);
            await TryPublishCertificateIssuedRealtimeAsync(loaded, mapped.CertificateTitle, mapped.CertificateNumber, cancellationToken);
        }

        return QuizServiceResult<CertificateItemResponse>.Ok(mapped);
    }

    public async Task<QuizServiceResult<CertificateItemResponse>> ChangeCertificateStatusAsync(
        int certificateId,
        string newStatus,
        string? revokeReason,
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
        cert.RevokeReason = canonicalStatus == "Revoked"
            ? (string.IsNullOrWhiteSpace(revokeReason) ? null : revokeReason.Trim())
            : null;

        await _dbContext.SaveChangesAsync(cancellationToken);

        var auditAction = canonicalStatus == "Revoked" ? "RevokeCertificate" : "RestoreCertificate";
        await _auditLogService.LogAsync(
            adminId,
            auditAction,
            "Certificate",
            cert.CertificateId,
            new
            {
                cert.CertificateCode,
                cert.CourseId,
                cert.UserId,
                OldStatus = oldStatus,
                NewStatus = canonicalStatus,
                cert.RevokeReason
            },
            cancellationToken);

        var durations = await GetTotalDurationByCourseIdsAsync([cert.CourseId], cancellationToken);
        var template = await _certificateTemplateStore.GetForCourseAsync(cert.CourseId, cancellationToken);
        var numberRecord = await ResolveSingleCertificateNumberAsync(cert.CertificateId, cancellationToken);
        var statusEval = await _academicEvaluationService.EvaluateSingleAsync(cert.UserId, cert.CourseId, cancellationToken);
        return QuizServiceResult<CertificateItemResponse>.Ok(
            MapCertificate(cert, includeEmail: true, durations.GetValueOrDefault(cert.CourseId), template, numberRecord, statusEval));
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private static int ComputeCompletionPercent(int completedLessons, int totalLessons)
    {
        if (totalLessons <= 0 || completedLessons <= 0)
        {
            return 0;
        }

        if (completedLessons >= totalLessons)
        {
            return 100;
        }

        return (int)Math.Floor((double)completedLessons * 100d / totalLessons);
    }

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

    private async Task<(int Passed, int TotalRequired, bool QuizPassed)> ComputeQuizEligibilityAsync(
        int userId,
        int courseId,
        bool requireFinalQuizPass,
        string? requiredQuizIdsSnapshotJson,
        CancellationToken cancellationToken)
    {
        if (!requireFinalQuizPass)
        {
            return (0, 0, true);
        }

        var publishedQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => q.CourseId == courseId && q.Status == "Published")
            .Select(q => new { q.QuizId, q.IsRequiredForCertificate })
            .ToListAsync(cancellationToken);

        if (publishedQuizzes.Count == 0)
        {
            return (0, 0, true);
        }

        var publishedIds = publishedQuizzes.Select(q => q.QuizId).ToHashSet();
        var snapshotIds = ParseQuizIdArray(requiredQuizIdsSnapshotJson)
            .Where(id => publishedIds.Contains(id))
            .Distinct()
            .ToList();

        var requiredFlaggedIds = publishedQuizzes
            .Where(q => q.IsRequiredForCertificate)
            .Select(q => q.QuizId)
            .ToList();

        var targetQuizIds = snapshotIds.Count > 0
            ? snapshotIds
            : (requiredFlaggedIds.Count > 0 ? requiredFlaggedIds : publishedIds.ToList());

        var passedQuizIds = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Where(a => a.UserId == userId &&
                        targetQuizIds.Contains(a.QuizId) &&
                        a.Status == "Submitted" &&
                        a.ResultStatus == "Passed")
            .Select(a => a.QuizId)
            .Distinct()
            .ToListAsync(cancellationToken);

        if (snapshotIds.Count > 0 || requiredFlaggedIds.Count > 0)
        {
            return (passedQuizIds.Count, targetQuizIds.Count, passedQuizIds.Count >= targetQuizIds.Count);
        }

        // Khóa có quiz đang hoạt động nhưng không gắn cờ bắt buộc riêng -> yêu cầu ít nhất 1 lượt thi đạt
        var passedAny = passedQuizIds.Count > 0;
        return (passedAny ? 1 : 0, 1, passedAny);
    }

    private async Task<Dictionary<int, int>> GetTotalDurationByCourseIdsAsync(
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken)
    {
        var ids = courseIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<int, int>();
        }

        return await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.Section.IsActive && ids.Contains(l.Section.CourseId))
            .GroupBy(l => l.Section.CourseId)
            .Select(g => new { CourseId = g.Key, TotalSeconds = g.Sum(l => l.DurationSeconds) })
            .ToDictionaryAsync(x => x.CourseId, x => x.TotalSeconds, cancellationToken);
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

    private async Task<string> GenerateUniqueCertificateCodeAsync(Course course, CancellationToken ct)
    {
        var courseAbbrev = BuildCourseCodePrefix(course);
        var yearMonth = DateTime.UtcNow.ToString("yyyyMM", CultureInfo.InvariantCulture);

        for (var attempt = 0; attempt < 15; attempt++)
        {
            var suffix = GenerateRandomCodeSuffix(4);
            var candidate = $"EL-{courseAbbrev}-{yearMonth}-{suffix}";

            var exists = await _dbContext.Certificates
                .AsNoTracking()
                .AnyAsync(c => c.CertificateCode == candidate, ct);

            if (!exists)
            {
                return candidate;
            }
        }

        return $"EL-{courseAbbrev}-{yearMonth}-{GenerateRandomCodeSuffix(6)}";
    }

    private static string BuildCourseCodePrefix(Course course)
    {
        // Ưu tiên lấy mã dễ nhận diện từ Level (IELTS, TOEIC...) hoặc từ đầu tiên của Slug/Title
        var candidates = new[] { course.Level, course.Slug, course.Title };
        foreach (var raw in candidates)
        {
            var cleaned = ExtractAsciiAlphanumericUpper(raw);
            if (cleaned.Length >= 3)
            {
                return cleaned.Length <= 6 ? cleaned : cleaned[..6];
            }
        }

        return $"C{course.CourseId}";
    }

    private static string ExtractAsciiAlphanumericUpper(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return string.Empty;
        }

        var normalized = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            var mapped = ch switch
            {
                'đ' or 'Đ' => 'D',
                _ => char.ToUpperInvariant(ch)
            };

            if ((mapped >= 'A' && mapped <= 'Z') || (mapped >= '0' && mapped <= '9'))
            {
                sb.Append(mapped);
            }
            else if (sb.Length >= 3)
            {
                // Dừng ở từ đầu tiên nếu đã đủ ngắn gọn (VD: "IELTS 6.5" -> "IELTS", "TOEIC 650+" -> "TOEIC")
                break;
            }
        }

        return sb.ToString();
    }

    private static string GenerateRandomCodeSuffix(int length)
    {
        var chars = new char[length];
        var bytes = RandomNumberGenerator.GetBytes(length);
        for (var i = 0; i < length; i++)
        {
            chars[i] = CodeRandomAlphabet[bytes[i] % CodeRandomAlphabet.Length];
        }

        return new string(chars);
    }

    private async Task TrySendCertificateIssuedEmailAsync(
        Certificate cert,
        string resolvedCertificateTitle,
        string certificateNumber,
        CancellationToken cancellationToken)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(cert.User?.Email))
            {
                return;
            }

            await _emailService.SendCertificateIssuedEmailAsync(
                new CertificateIssuedEmailData(
                    StudentEmail: cert.User.Email,
                    StudentName: cert.User.FullName,
                    CourseTitle: cert.Course.Title,
                    CertificateTitle: resolvedCertificateTitle,
                    CertificateCode: cert.CertificateCode,
                    IssuedAtUtc: cert.IssuedAt,
                    CertificateNumber: certificateNumber),
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Bỏ qua lỗi không nghiêm trọng khi gửi email thông báo cấp chứng chỉ {Code}.",
                cert.CertificateCode);
        }
    }

    private static (
        List<RequiredQuizEligibilityItemResponse> Items,
        int PassedCount,
        int TotalRequiredCount,
        bool IsAllPassed) EvaluateRequiredQuizzesInMemory(
        bool requireFinalQuizPass,
        string? requiredQuizIdsSnapshotJson,
        List<(int QuizId, string Title, decimal PassScore, bool IsRequiredForCertificate)> publishedQuizzes,
        Dictionary<int, List<(string? ResultStatus, decimal ScorePercent)>> attemptsByQuiz)
    {
        if (!requireFinalQuizPass || publishedQuizzes.Count == 0)
        {
            return ([], 0, 0, true);
        }

        var publishedById = publishedQuizzes.ToDictionary(q => q.QuizId);
        var snapshotIds = ParseQuizIdArray(requiredQuizIdsSnapshotJson)
            .Where(publishedById.ContainsKey)
            .Distinct()
            .ToList();

        var requiredFlaggedIds = publishedQuizzes
            .Where(q => q.IsRequiredForCertificate)
            .Select(q => q.QuizId)
            .ToList();

        var strictTargets = snapshotIds.Count > 0
            ? snapshotIds
            : (requiredFlaggedIds.Count > 0 ? requiredFlaggedIds : publishedQuizzes.Select(q => q.QuizId).ToList());

        var items = strictTargets
            .Select(id =>
            {
                var q = publishedById[id];
                var qAttempts = attemptsByQuiz.GetValueOrDefault(id) ?? [];
                decimal? bestScore = qAttempts.Count > 0 ? qAttempts.Max(a => a.ScorePercent) : null;
                var passed = qAttempts.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase));

                return new RequiredQuizEligibilityItemResponse
                {
                    QuizId = q.QuizId,
                    QuizTitle = q.Title,
                    PassScore = q.PassScore,
                    BestScorePercent = bestScore,
                    IsPassed = passed
                };
            })
            .ToList();

        if (snapshotIds.Count > 0 || requiredFlaggedIds.Count > 0)
        {
            var passedCount = items.Count(i => i.IsPassed);
            return (items, passedCount, items.Count, passedCount >= items.Count);
        }

        // Khóa có quiz đang hoạt động nhưng không gắn cờ bắt buộc riêng -> yêu cầu đạt tối thiểu 1 bài
        var passedAny = items.Any(i => i.IsPassed);
        return (items, passedAny ? 1 : 0, 1, passedAny);
    }

    private static List<string> BuildMissingRequirements(
        bool certificateEnabled,
        int completedLessons,
        int totalLessons,
        int lessonProgressPercent,
        int minCompletionPercent,
        bool isLessonsCompleted,
        List<RequiredQuizEligibilityItemResponse> requiredQuizzes,
        int passedQuizzes,
        int totalRequiredQuizzes,
        bool isAllQuizzesPassed)
    {
        var missing = new List<string>();
        if (!certificateEnabled)
        {
            missing.Add("Khóa học hiện chưa bật chế độ cấp chứng chỉ hoàn thành.");
            return missing;
        }

        if (totalLessons == 0)
        {
            missing.Add("Khóa học hiện chưa có bài học tính tiến độ.");
        }
        else if (!isLessonsCompleted)
        {
            missing.Add(
                $"Hoàn thành bài học: mới đạt {completedLessons}/{totalLessons} bài ({lessonProgressPercent}%, yêu cầu tối thiểu {minCompletionPercent}%).");
        }

        if (!isAllQuizzesPassed)
        {
            var unpassedTitles = requiredQuizzes
                .Where(q => !q.IsPassed)
                .Select(q => q.QuizTitle)
                .Take(2)
                .ToList();

            if (unpassedTitles.Count > 0)
            {
                var suffix = requiredQuizzes.Count(q => !q.IsPassed) > 2 ? " và các bài khác" : "";
                missing.Add($"Chưa đạt bài kiểm tra bắt buộc ({passedQuizzes}/{totalRequiredQuizzes}): {string.Join(", ", unpassedTitles)}{suffix}.");
            }
            else
            {
                missing.Add($"Chưa đạt bài kiểm tra yêu cầu ({passedQuizzes}/{totalRequiredQuizzes} bài đạt).");
            }
        }

        return missing;
    }

    private string BuildVerifyUrl(string certificateCode)
    {
        var baseUrl = string.IsNullOrWhiteSpace(_emailSettings.FrontendBaseUrl)
            ? "http://localhost:3000"
            : _emailSettings.FrontendBaseUrl.Trim().TrimEnd('/');

        return $"{baseUrl}/certificates/{Uri.EscapeDataString(certificateCode)}";
    }

    private async Task EnsureCertificateNumbersSyncedAsync(CancellationToken cancellationToken)
    {
        var existing = await _dbContext.Certificates
            .AsNoTracking()
            .OrderBy(c => c.IssuedAt)
            .ThenBy(c => c.CertificateId)
            .Select(c => new CertificateSeedEntry(c.CertificateId, c.CourseId, c.IssuedAt))
            .ToListAsync(cancellationToken);

        await _certificateNumberStore.EnsureBackfillAsync(existing, cancellationToken);
    }

    private async Task<Dictionary<int, CertificateNumberRecord>> ResolveCertificateNumbersAsync(
        IEnumerable<int> certificateIds,
        CancellationToken cancellationToken)
    {
        var ids = certificateIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<int, CertificateNumberRecord>();
        }

        var map = await _certificateNumberStore.GetByCertificateIdsAsync(ids, cancellationToken);
        if (map.Count < ids.Count)
        {
            await EnsureCertificateNumbersSyncedAsync(cancellationToken);
            map = await _certificateNumberStore.GetByCertificateIdsAsync(ids, cancellationToken);
        }

        return map;
    }

    private async Task<CertificateNumberRecord?> ResolveSingleCertificateNumberAsync(
        int certificateId,
        CancellationToken cancellationToken)
    {
        var existing = await _certificateNumberStore.GetByCertificateIdAsync(certificateId, cancellationToken);
        if (existing is not null)
        {
            return existing;
        }

        await EnsureCertificateNumbersSyncedAsync(cancellationToken);
        return await _certificateNumberStore.GetByCertificateIdAsync(certificateId, cancellationToken);
    }

    private CertificateItemResponse MapCertificate(
        Certificate c,
        bool includeEmail,
        int totalDurationSeconds,
        (CertificateTemplateTextConfig Config, bool HasCourseOverride) templateEntry,
        CertificateNumberRecord? numberRecord = null,
        AcademicEvaluationSummaryDto? evaluation = null)
    {
        var template = templateEntry.Config ?? CertificateTemplateTextConfig.CreateDefault();
        var resolvedTitle = string.IsNullOrWhiteSpace(c.Course.CertificateTitle)
            ? c.Course.Title
            : c.Course.CertificateTitle.Trim();

        string resolvedSigner;
        if (templateEntry.HasCourseOverride && !string.IsNullOrWhiteSpace(template.SignerName))
        {
            resolvedSigner = template.SignerName.Trim();
        }
        else if (!string.IsNullOrWhiteSpace(c.Course.CertificateSignerName) &&
                 !string.Equals(c.Course.CertificateSignerName.Trim(), "Giám đốc Đào tạo English Lab AI", StringComparison.OrdinalIgnoreCase) &&
                 !string.Equals(c.Course.CertificateSignerName.Trim(), "Giám đốc Đào tạo SpeakFlow AI", StringComparison.OrdinalIgnoreCase))
        {
            resolvedSigner = c.Course.CertificateSignerName.Trim();
        }
        else
        {
            resolvedSigner = string.IsNullOrWhiteSpace(template.SignerName)
                ? CertificateTemplateTextConfig.DefaultSignerName
                : template.SignerName.Trim();
        }

        var seqNumber = numberRecord is not null && numberRecord.SequenceNumber > 0
            ? numberRecord.SequenceNumber
            : c.CertificateId;
        var certNumber = numberRecord is not null && !string.IsNullOrWhiteSpace(numberRecord.CertificateNumber)
            ? numberRecord.CertificateNumber
            : _certificateNumberStore.FormatNumber(seqNumber);

        return new CertificateItemResponse
        {
            CertificateId = c.CertificateId,
            CertificateSequenceNumber = seqNumber,
            CertificateNumber = certNumber,
            CertificateCode = c.CertificateCode,
            UserId = c.UserId,
            StudentName = c.User.FullName,
            StudentEmail = includeEmail ? c.User.Email : null,
            CourseId = c.CourseId,
            CourseTitle = c.Course.Title,
            CertificateTitle = resolvedTitle,
            CourseSlug = c.Course.Slug,
            CourseLevel = c.Course.Level,
            ProgramDetailId = c.Course.ProgramDetailId,
            ProgramCode = c.Course.ProgramDetail?.Code,
            ProgramName = c.Course.ProgramDetail?.Name,
            TotalDurationSeconds = totalDurationSeconds,
            IssuedAt = c.IssuedAt,
            Status = c.Status,
            RevokeReason = c.RevokeReason,
            CertificateTemplateUrl = c.Course.CertificateTemplateUrl,
            CertificateSignerName = resolvedSigner,
            VerifyUrl = BuildVerifyUrl(c.CertificateCode),
            PlatformName = PlatformBrandName,
            HeadingEn = template.HeadingEn,
            HeadingVi = template.HeadingVi,
            IntroText = template.IntroText,
            CompletionText = template.CompletionText,
            SignerName = resolvedSigner,
            SignerTitle = template.SignerTitle,
            ShowQrCode = template.ShowQrCode,
            GradingScale = evaluation?.GradingScale,
            GradingScaleLabel = evaluation?.GradingScaleLabel,
            FinalScore = evaluation?.FinalScore,
            ScaledFinalScore = evaluation?.ScaledFinalScore,
            ScaleMaxScore = evaluation?.ScaleMaxScore,
            FormattedFinalScore = evaluation?.FormattedFinalScore,
            GradeLetter = evaluation?.GradeLetter,
            GradeLabel = evaluation?.GradeLabel,
            GradeDisplay = evaluation?.GradeDisplay,
            ShowGradeOnCertificate = evaluation?.ShowGradeOnCertificate ?? true
        };
    }

    private async Task TryPublishCertificateIssuedRealtimeAsync(
        Certificate certificate,
        string certificateTitle,
        string certificateNumber,
        CancellationToken cancellationToken)
    {
        try
        {
            var issuedUtc = DateTime.SpecifyKind(certificate.IssuedAt, DateTimeKind.Utc);
            var verifyUrl = $"/certificates/{Uri.EscapeDataString(certificate.CertificateCode)}";
            var displayTitle = string.IsNullOrWhiteSpace(certificateTitle)
                ? certificate.Course.Title
                : certificateTitle;
            var numberSuffix = string.IsNullOrWhiteSpace(certificateNumber)
                ? certificate.CertificateCode
                : $"Số {certificateNumber} · {certificate.CertificateCode}";

            await _realtimeNotificationService.NotifyAdminsAsync(
                new RealtimeNotificationDto
                {
                    Id = $"cert-{certificate.CertificateId}",
                    Type = AdminNotificationTypes.CertificateIssued,
                    Title = $"{certificate.User.FullName} vừa nhận chứng chỉ mới",
                    Description = $"Chứng chỉ ({numberSuffix}) cho khóa học {certificate.Course.Title}.",
                    CourseId = certificate.CourseId,
                    CourseTitle = certificate.Course.Title,
                    StudentName = certificate.User.FullName,
                    StudentEmail = certificate.User.Email,
                    CreatedAt = issuedUtc,
                    TargetUrl = verifyUrl
                },
                cancellationToken);

            await _realtimeNotificationService.NotifyUserAsync(
                certificate.UserId,
                new RealtimeNotificationDto
                {
                    Id = $"usr-cert-{certificate.CertificateId}",
                    Type = AdminNotificationTypes.CertificateIssued,
                    Title = "Chúc mừng! Bạn vừa nhận chứng chỉ mới",
                    Description = $"Chứng chỉ \"{displayTitle}\" ({numberSuffix}) đã sẵn sàng để xem và tải về.",
                    CourseId = certificate.CourseId,
                    CourseTitle = certificate.Course.Title,
                    StudentName = certificate.User.FullName,
                    StudentEmail = certificate.User.Email,
                    CreatedAt = issuedUtc,
                    TargetUrl = verifyUrl
                },
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Bỏ qua lỗi không nghiêm trọng khi phát thông báo SignalR cấp chứng chỉ {Code}.",
                certificate.CertificateCode);
        }
    }
}
