using System.Globalization;
using System.Text;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class QuizService : IQuizService
{
    private static readonly string[] ValidQuizStatuses = ["Draft", "Published", "Archived"];

    private readonly ApplicationDbContext _dbContext;
    private readonly IGeminiAIService _geminiAIService;
    private readonly ICertificateService _certificateService;
    private readonly IAuditLogService _auditLogService;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IExamSessionConfigService _examSessionConfigService;
    private readonly IEmailService _emailService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly ILogger<QuizService> _logger;

    public QuizService(
        ApplicationDbContext dbContext,
        IGeminiAIService geminiAIService,
        ICertificateService certificateService,
        IAuditLogService auditLogService,
        ITransactionExecutor transactionExecutor,
        IExamSessionConfigService examSessionConfigService,
        IEmailService emailService,
        IRealtimeNotificationService realtimeNotificationService,
        ILogger<QuizService> logger)
    {
        _dbContext = dbContext;
        _geminiAIService = geminiAIService;
        _certificateService = certificateService;
        _auditLogService = auditLogService;
        _transactionExecutor = transactionExecutor;
        _examSessionConfigService = examSessionConfigService;
        _emailService = emailService;
        _realtimeNotificationService = realtimeNotificationService;
        _logger = logger;
    }

    // =========================================================================
    // ADMIN - QUIZ MANAGEMENT (ĐỢT THI & ĐỢT ĐÁNH GIÁ)
    // =========================================================================

    public async Task<AdminExamSessionsListResponse> GetQuizzesForAdminAsync(
        int? courseId,
        int? sectionId,
        int? lessonId,
        string? status,
        string? assessmentType,
        string? sessionState,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var allEntities = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.Lesson)
                .ThenInclude(l => l!.Section)
            .Include(q => q.QuizQuestions)
            .Include(q => q.QuizAttempts)
            .OrderByDescending(q => q.CreatedAt)
            .ThenByDescending(q => q.QuizId)
            .ToListAsync(cancellationToken);

        var configs = await _examSessionConfigService.GetManyAsync(
            allEntities.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
            cancellationToken);

        var configSectionIds = configs.Values
            .Where(c => c.SectionId.HasValue && c.SectionId.Value > 0)
            .Select(c => c.SectionId!.Value)
            .Distinct()
            .ToList();

        var sectionTitleMap = configSectionIds.Count == 0
            ? new Dictionary<int, (int CourseId, string Title)>()
            : await _dbContext.CourseSections
                .AsNoTracking()
                .Where(s => configSectionIds.Contains(s.SectionId))
                .ToDictionaryAsync(s => s.SectionId, s => (s.CourseId, s.Title), cancellationToken);

        var utcNow = DateTime.UtcNow;
        var allMapped = allEntities.Select(q =>
        {
            var cfg = configs.TryGetValue(q.QuizId, out var c)
                ? c
                : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);
            var state = _examSessionConfigService.ComputeSessionState(q.Status, cfg, utcNow);
            var (resolvedSectionId, resolvedSectionTitle) = ResolveSectionInfo(q, cfg, sectionTitleMap);
            return MapQuizListItem(q, cfg, state, resolvedSectionId, resolvedSectionTitle);
        }).ToList();

        var kpi = new AdminExamSessionsKpiResponse
        {
            TotalSessions = allMapped.Count,
            OpenCount = allMapped.Count(x => x.SessionState == ExamSessionStates.Open),
            UpcomingCount = allMapped.Count(x => x.SessionState == ExamSessionStates.Upcoming),
            ClosedCount = allMapped.Count(x => x.SessionState == ExamSessionStates.Closed),
            DraftCount = allMapped.Count(x => x.SessionState == ExamSessionStates.Draft),
            TotalAttempts = allMapped.Sum(x => x.AttemptCount)
        };

        IEnumerable<AdminQuizListItemResponse> filtered = allMapped;

        if (courseId.HasValue)
        {
            filtered = filtered.Where(q => q.CourseId == courseId.Value);
        }

        if (sectionId.HasValue)
        {
            filtered = filtered.Where(q => q.SectionId == sectionId.Value);
        }

        if (lessonId.HasValue)
        {
            filtered = filtered.Where(q => q.LessonId == lessonId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            filtered = filtered.Where(q => string.Equals(q.Status, s, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(assessmentType))
        {
            var t = assessmentType.Trim();
            filtered = filtered.Where(q => string.Equals(q.AssessmentType, t, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(sessionState))
        {
            var st = sessionState.Trim();
            filtered = filtered.Where(q => string.Equals(q.SessionState, st, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filtered = filtered.Where(q =>
                q.Title.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (q.Description != null && q.Description.Contains(kw, StringComparison.OrdinalIgnoreCase)) ||
                q.CourseTitle.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (q.SectionTitle != null && q.SectionTitle.Contains(kw, StringComparison.OrdinalIgnoreCase)));
        }

        return new AdminExamSessionsListResponse
        {
            Kpi = kpi,
            Items = filtered.ToList()
        };
    }

    public async Task<AdminQuizOverviewResponse> GetQuizOverviewForAdminAsync(
        CancellationToken cancellationToken = default)
    {
        var courses = await _dbContext.Courses
            .AsNoTracking()
            .Select(c => new
            {
                c.CourseId,
                c.Title,
                c.Level,
                c.Status
            })
            .ToListAsync(cancellationToken);

        var approvedQuestionCount = await _dbContext.Questions
            .AsNoTracking()
            .CountAsync(q => q.Status == "Active", cancellationToken);

        var pendingDraftQuestionCount = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .CountAsync(d => d.ReviewStatus == "Pending", cancellationToken);

        // Danh sách bài học theo khóa học (sắp xếp theo Chương → Bài)
        var allLessons = await _dbContext.Lessons
            .AsNoTracking()
            .Select(l => new
            {
                l.LessonId,
                l.Title,
                l.SortOrder,
                SectionTitle = l.Section.Title,
                SectionSortOrder = l.Section.SortOrder,
                l.Section.CourseId
            })
            .ToListAsync(cancellationToken);

        // Câu hỏi chính thức gắn theo bài học thuộc khóa học
        var lessonQuestions = await _dbContext.Questions
            .AsNoTracking()
            .Where(q => q.Status == "Active" && q.SourceLessonId != null)
            .Select(q => new
            {
                q.QuestionId,
                LessonId = q.SourceLessonId!.Value,
                CourseId = q.SourceLesson!.Section.CourseId
            })
            .ToListAsync(cancellationToken);

        // Câu hỏi chính thức đã được gán trực tiếp vào bài kiểm tra của khóa học / bài học
        var quizAssignedQuestions = await _dbContext.QuizQuestions
            .AsNoTracking()
            .Where(qq => qq.Question.Status == "Active")
            .Select(qq => new
            {
                qq.QuestionId,
                qq.Quiz.CourseId,
                qq.Quiz.LessonId
            })
            .ToListAsync(cancellationToken);

        var courseQuestionIds = new Dictionary<int, HashSet<int>>();
        var lessonQuestionIds = new Dictionary<int, HashSet<int>>();
        foreach (var item in lessonQuestions)
        {
            if (!courseQuestionIds.TryGetValue(item.CourseId, out var cSet))
            {
                cSet = new HashSet<int>();
                courseQuestionIds[item.CourseId] = cSet;
            }
            cSet.Add(item.QuestionId);

            if (!lessonQuestionIds.TryGetValue(item.LessonId, out var lSet))
            {
                lSet = new HashSet<int>();
                lessonQuestionIds[item.LessonId] = lSet;
            }
            lSet.Add(item.QuestionId);
        }
        foreach (var item in quizAssignedQuestions)
        {
            if (!courseQuestionIds.TryGetValue(item.CourseId, out var cSet))
            {
                cSet = new HashSet<int>();
                courseQuestionIds[item.CourseId] = cSet;
            }
            cSet.Add(item.QuestionId);

            if (item.LessonId.HasValue)
            {
                if (!lessonQuestionIds.TryGetValue(item.LessonId.Value, out var lSet))
                {
                    lSet = new HashSet<int>();
                    lessonQuestionIds[item.LessonId.Value] = lSet;
                }
                lSet.Add(item.QuestionId);
            }
        }

        // Bản nháp AI chờ duyệt theo khóa học và theo bài học
        var pendingDraftRows = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .Where(d => d.ReviewStatus == "Pending" && d.SourceLessonId != null)
            .Select(d => new
            {
                LessonId = d.SourceLessonId!.Value,
                CourseId = d.SourceLesson!.Section.CourseId
            })
            .ToListAsync(cancellationToken);

        var pendingDraftsByCourse = pendingDraftRows
            .GroupBy(x => x.CourseId)
            .ToDictionary(g => g.Key, g => g.Count());
        var pendingDraftsByLesson = pendingDraftRows
            .GroupBy(x => x.LessonId)
            .ToDictionary(g => g.Key, g => g.Count());

        // Thống kê đề kiểm tra theo khóa học và theo bài học
        var quizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Select(q => new { q.QuizId, q.CourseId, q.LessonId, q.Status })
            .ToListAsync(cancellationToken);

        var publishedQuizCount = quizzes.Count(q => q.Status == "Published");
        var draftQuizCount = quizzes.Count(q => q.Status == "Draft");
        var quizByCourse = quizzes
            .GroupBy(q => q.CourseId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Total = g.Count(),
                    Published = g.Count(x => x.Status == "Published"),
                    Draft = g.Count(x => x.Status == "Draft")
                });
        var quizByLesson = quizzes
            .Where(q => q.LessonId.HasValue)
            .GroupBy(q => q.LessonId!.Value)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Total = g.Count(),
                    Published = g.Count(x => x.Status == "Published"),
                    Draft = g.Count(x => x.Status == "Draft")
                });

        // Thống kê lượt làm bài theo khóa học, bài học và toàn hệ thống
        var attemptStats = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Select(a => new
            {
                a.Quiz.CourseId,
                a.Quiz.LessonId,
                a.Status,
                a.ResultStatus,
                a.ScorePercent
            })
            .ToListAsync(cancellationToken);

        var submittedAttempts = attemptStats.Where(a => a.Status == "Submitted").ToList();
        var inProgressCount = attemptStats.Count(a => a.Status == "InProgress");
        var passedTotalCount = submittedAttempts.Count(a => a.ResultStatus == "Passed");
        var avgScoreGlobal = submittedAttempts.Count > 0
            ? Math.Round(submittedAttempts.Average(a => a.ScorePercent), 1)
            : 0m;

        var attemptsByCourse = submittedAttempts
            .GroupBy(a => a.CourseId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Submitted = g.Count(),
                    Passed = g.Count(x => x.ResultStatus == "Passed"),
                    AvgScore = Math.Round(g.Average(x => x.ScorePercent), 1)
                });
        var attemptsByLesson = submittedAttempts
            .Where(a => a.LessonId.HasValue)
            .GroupBy(a => a.LessonId!.Value)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Submitted = g.Count(),
                    Passed = g.Count(x => x.ResultStatus == "Passed"),
                    AvgScore = Math.Round(g.Average(x => x.ScorePercent), 1)
                });

        var lessonsByCourse = allLessons
            .GroupBy(l => l.CourseId)
            .ToDictionary(
                g => g.Key,
                g => g
                    .OrderBy(x => x.SectionSortOrder)
                    .ThenBy(x => x.SortOrder)
                    .ThenBy(x => x.LessonId)
                    .Select(l =>
                    {
                        var lqCount = lessonQuestionIds.TryGetValue(l.LessonId, out var lSet) ? lSet.Count : 0;
                        var lPending = pendingDraftsByLesson.TryGetValue(l.LessonId, out var lp) ? lp : 0;
                        quizByLesson.TryGetValue(l.LessonId, out var lqz);
                        attemptsByLesson.TryGetValue(l.LessonId, out var latt);

                        return new AdminQuizLessonSummaryItem
                        {
                            LessonId = l.LessonId,
                            LessonTitle = l.Title,
                            SectionTitle = l.SectionTitle,
                            SectionSortOrder = l.SectionSortOrder,
                            LessonSortOrder = l.SortOrder,
                            ApprovedQuestionCount = lqCount,
                            PendingDraftQuestionCount = lPending,
                            PublishedQuizCount = lqz?.Published ?? 0,
                            DraftQuizCount = lqz?.Draft ?? 0,
                            TotalQuizCount = lqz?.Total ?? 0,
                            SubmittedAttemptCount = latt?.Submitted ?? 0,
                            PassedAttemptCount = latt?.Passed ?? 0,
                            AverageScorePercent = latt is not null ? latt.AvgScore : null
                        };
                    })
                    .ToList());

        var courseSummaries = courses
            .Select(c =>
            {
                var qCount = courseQuestionIds.TryGetValue(c.CourseId, out var qSet) ? qSet.Count : 0;
                var pendingCount = pendingDraftsByCourse.TryGetValue(c.CourseId, out var p) ? p : 0;
                quizByCourse.TryGetValue(c.CourseId, out var qz);
                attemptsByCourse.TryGetValue(c.CourseId, out var att);
                var cLessons = lessonsByCourse.TryGetValue(c.CourseId, out var ls) ? ls : new List<AdminQuizLessonSummaryItem>();

                return new AdminQuizCourseSummaryItem
                {
                    CourseId = c.CourseId,
                    CourseTitle = c.Title,
                    CourseLevel = c.Level,
                    CourseStatus = c.Status,
                    LessonCount = cLessons.Count,
                    ApprovedQuestionCount = qCount,
                    PendingDraftQuestionCount = pendingCount,
                    PublishedQuizCount = qz?.Published ?? 0,
                    DraftQuizCount = qz?.Draft ?? 0,
                    TotalQuizCount = qz?.Total ?? 0,
                    SubmittedAttemptCount = att?.Submitted ?? 0,
                    PassedAttemptCount = att?.Passed ?? 0,
                    AverageScorePercent = att is not null ? att.AvgScore : null,
                    Lessons = cLessons
                };
            })
            .OrderByDescending(x => x.PendingDraftQuestionCount > 0 || x.DraftQuizCount > 0)
            .ThenByDescending(x => x.PendingDraftQuestionCount + x.DraftQuizCount)
            .ThenByDescending(x => x.SubmittedAttemptCount)
            .ThenByDescending(x => x.PublishedQuizCount)
            .ThenByDescending(x => x.ApprovedQuestionCount)
            .ThenByDescending(x => x.CourseId)
            .ToList();

        // 50 lượt làm bài gần nhất
        var recentSubmissions = await _dbContext.QuizAttempts
            .AsNoTracking()
            .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
            .ThenByDescending(a => a.AttemptId)
            .Take(50)
            .Select(a => new AdminRecentQuizAttemptItem
            {
                AttemptId = a.AttemptId,
                QuizId = a.QuizId,
                QuizTitle = !string.IsNullOrEmpty(a.QuizTitleSnapshot) ? a.QuizTitleSnapshot : a.Quiz.Title,
                CourseId = a.Quiz.CourseId,
                CourseTitle = a.Quiz.Course.Title,
                UserId = a.UserId,
                StudentName = a.User.FullName,
                StudentEmail = a.User.Email,
                Status = a.Status,
                ResultStatus = a.ResultStatus,
                TotalScore = a.TotalScore,
                MaxScore = a.MaxScore,
                ScorePercent = a.ScorePercent,
                PassScore = a.PassScoreSnapshot,
                StartedAt = a.StartedAt,
                SubmittedAt = a.SubmittedAt
            })
            .ToListAsync(cancellationToken);

        return new AdminQuizOverviewResponse
        {
            ApprovedQuestionCount = approvedQuestionCount,
            PendingDraftQuestionCount = pendingDraftQuestionCount,
            PublishedQuizCount = publishedQuizCount,
            DraftQuizCount = draftQuizCount,
            TotalQuizCount = quizzes.Count,
            SubmittedAttemptCount = submittedAttempts.Count,
            InProgressAttemptCount = inProgressCount,
            PassedAttemptCount = passedTotalCount,
            AverageScorePercent = avgScoreGlobal,
            Courses = courseSummaries,
            RecentSubmissions = recentSubmissions
        };
    }

    public async Task<AdminQuizDetailResponse?> GetQuizDetailForAdminAsync(
        int quizId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.Lesson)
                .ThenInclude(l => l!.Section)
            .Include(q => q.QuizAttempts)
            .Include(q => q.QuizQuestions)
                .ThenInclude(qq => qq.Question)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return null;
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);
        var state = _examSessionConfigService.ComputeSessionState(quiz.Status, config);
        var sectionTitleMap = new Dictionary<int, (int CourseId, string Title)>();
        if (config.SectionId.HasValue && config.SectionId.Value > 0)
        {
            var sec = await _dbContext.CourseSections
                .AsNoTracking()
                .Where(s => s.SectionId == config.SectionId.Value)
                .Select(s => new { s.SectionId, s.CourseId, s.Title })
                .FirstOrDefaultAsync(cancellationToken);
            if (sec is not null)
            {
                sectionTitleMap[sec.SectionId] = (sec.CourseId, sec.Title);
            }
        }

        var (resolvedSectionId, resolvedSectionTitle) = ResolveSectionInfo(quiz, config, sectionTitleMap);
        return MapQuizDetail(quiz, config, state, resolvedSectionId, resolvedSectionTitle);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> CreateQuizAsync(
        AdminUpsertQuizRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var validationError = await ValidateQuizUpsertAsync(request, cancellationToken);
        if (validationError is not null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(validationError);
        }

        var normalizedStatus = NormalizeQuizStatus(request.Status)!;
        var resolvedPolicy = ResolveDisplayPolicyFromRequest(request);
        var showAnswers = !string.Equals(resolvedPolicy, ExamResultDisplayPolicies.ScoreOnly, StringComparison.OrdinalIgnoreCase);

        var quiz = new Quiz
        {
            CourseId = request.CourseId,
            LessonId = request.LessonId,
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            DurationMinutes = request.DurationMinutes,
            PassScore = Math.Round(request.PassScore, 2),
            IsRequiredForCertificate = request.IsRequiredForCertificate,
            ShowAnswersAfterSubmit = showAnswers,
            Status = normalizedStatus,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Quizzes.Add(quiz);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var effectiveSectionId = await ResolveEffectiveSectionIdAsync(request.SectionId, request.LessonId, cancellationToken);
        var normalizedSourceSections = effectiveSectionId.HasValue
            ? [effectiveSectionId.Value]
            : (request.SourceSectionIds ?? []).Where(id => id > 0).Distinct().ToList();
        var config = new ExamSessionConfig
        {
            SectionId = effectiveSectionId,
            SourceSectionIds = normalizedSourceSections,
            AssessmentType = ExamAssessmentTypes.Normalize(request.AssessmentType),
            OpenAt = NormalizeUtcNullable(request.OpenAt),
            CloseAt = NormalizeUtcNullable(request.CloseAt),
            MaxAttempts = Math.Clamp(request.MaxAttempts, 0, 100),
            ShuffleQuestions = request.ShuffleQuestions,
            IsRequiredForCertificate = request.IsRequiredForCertificate,
            ResultDisplayPolicy = resolvedPolicy
        };
        await _examSessionConfigService.SaveAsync(quiz.QuizId, config, cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CreateExamSession",
            "Quiz",
            quiz.QuizId,
            new
            {
                quiz.CourseId,
                config.SectionId,
                quiz.LessonId,
                quiz.Title,
                quiz.Status,
                config.AssessmentType,
                config.OpenAt,
                config.CloseAt,
                config.MaxAttempts,
                config.ShuffleQuestions,
                config.ResultDisplayPolicy
            },
            cancellationToken);

        var created = await GetQuizDetailForAdminAsync(quiz.QuizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(created!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> UpdateQuizAsync(
        int quizId,
        AdminUpsertQuizRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        var validationError = await ValidateQuizUpsertAsync(request, cancellationToken);
        if (validationError is not null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(validationError);
        }

        var hasAttempts = await HasAnyAttemptsAsync(quizId, cancellationToken);
        var normalizedPassScore = Math.Round(request.PassScore, 2);

        if (hasAttempts && (quiz.CourseId != request.CourseId || quiz.PassScore != normalizedPassScore))
        {
            return QuizServiceResult<AdminQuizDetailResponse>.Conflict(
                "Đợt đánh giá đã có thí sinh dự thi nên không thể thay đổi khóa học hoặc thang điểm đạt. Vui lòng sử dụng chức năng Nhân bản sang đợt mới.");
        }

        var normalizedStatus = NormalizeQuizStatus(request.Status)!;
        var resolvedPolicy = ResolveDisplayPolicyFromRequest(request);
        var showAnswers = !string.Equals(resolvedPolicy, ExamResultDisplayPolicies.ScoreOnly, StringComparison.OrdinalIgnoreCase);

        quiz.CourseId = request.CourseId;
        quiz.LessonId = request.LessonId;
        quiz.Title = request.Title.Trim();
        quiz.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        quiz.DurationMinutes = request.DurationMinutes;
        quiz.PassScore = normalizedPassScore;
        quiz.IsRequiredForCertificate = request.IsRequiredForCertificate;
        quiz.ShowAnswersAfterSubmit = showAnswers;
        quiz.Status = normalizedStatus;
        quiz.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        var effectiveSectionId = await ResolveEffectiveSectionIdAsync(request.SectionId, request.LessonId, cancellationToken);
        var normalizedSourceSections = effectiveSectionId.HasValue
            ? [effectiveSectionId.Value]
            : (request.SourceSectionIds ?? []).Where(id => id > 0).Distinct().ToList();
        var config = new ExamSessionConfig
        {
            SectionId = effectiveSectionId,
            SourceSectionIds = normalizedSourceSections,
            AssessmentType = ExamAssessmentTypes.Normalize(request.AssessmentType),
            OpenAt = NormalizeUtcNullable(request.OpenAt),
            CloseAt = NormalizeUtcNullable(request.CloseAt),
            MaxAttempts = Math.Clamp(request.MaxAttempts, 0, 100),
            ShuffleQuestions = request.ShuffleQuestions,
            IsRequiredForCertificate = request.IsRequiredForCertificate,
            ResultDisplayPolicy = resolvedPolicy
        };
        await _examSessionConfigService.SaveAsync(quiz.QuizId, config, cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "UpdateExamSession",
            "Quiz",
            quiz.QuizId,
            new
            {
                quiz.CourseId,
                config.SectionId,
                quiz.LessonId,
                quiz.Title,
                quiz.Status,
                config.AssessmentType,
                config.OpenAt,
                config.CloseAt,
                config.MaxAttempts,
                config.ShuffleQuestions,
                config.ResultDisplayPolicy
            },
            cancellationToken);

        var updated = await GetQuizDetailForAdminAsync(quiz.QuizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> ChangeQuizStatusAsync(
        int quizId,
        string status,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var normalizedStatus = NormalizeQuizStatus(status);
        if (normalizedStatus is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                "Trạng thái bài kiểm tra không hợp lệ (Draft, Published, Archived).");
        }

        var quiz = await _dbContext.Quizzes
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy bài kiểm tra.");
        }

        if (normalizedStatus == "Published" && quiz.QuizQuestions.Count == 0)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                "Bài kiểm tra cần có ít nhất 1 câu hỏi đã duyệt trước khi xuất bản.");
        }

        quiz.Status = normalizedStatus;
        quiz.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "ChangeQuizStatus",
            "Quiz",
            quiz.QuizId,
            new { quiz.Status },
            cancellationToken);

        var updated = await GetQuizDetailForAdminAsync(quiz.QuizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<string>> DeleteOrArchiveQuizAsync(
        int quizId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<string>.NotFound("Không tìm thấy bài kiểm tra.");
        }

        var hasAttempts = await HasAnyAttemptsAsync(quizId, cancellationToken);

        if (hasAttempts)
        {
            return QuizServiceResult<string>.Conflict(
                "Đợt đánh giá đã có thí sinh dự thi nên không thể xóa cứng để bảo toàn lịch sử điểm số. Hãy dùng nút Đóng đợt (Lưu trữ) hoặc Nhân bản sang đợt mới.");
        }

        _dbContext.Quizzes.Remove(quiz);
        await _dbContext.SaveChangesAsync(cancellationToken);
        await _examSessionConfigService.RemoveAsync(quizId, cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "DeleteExamSession",
            "Quiz",
            quizId,
            null,
            cancellationToken);

        return QuizServiceResult<string>.Ok("Đã xóa vĩnh viễn đợt đánh giá.");
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> SyncQuizQuestionsAsync(
        int quizId,
        AdminSyncQuizQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quizExists = await _dbContext.Quizzes
            .AsNoTracking()
            .AnyAsync(q => q.QuizId == quizId, cancellationToken);

        if (!quizExists)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        if (await HasAnyAttemptsAsync(quizId, cancellationToken))
        {
            return QuizServiceResult<AdminQuizDetailResponse>.Conflict(
                "Đợt đánh giá đã có thí sinh nộp bài nên không thể thêm, xóa hoặc thay đổi câu hỏi và điểm số. Vui lòng dùng chức năng Nhân bản sang đợt mới.");
        }

        var distinctItems = request.Questions
            .GroupBy(i => i.QuestionId)
            .Select(g => g.First())
            .ToList();

        var requestedIds = distinctItems.Select(i => i.QuestionId).ToList();
        if (requestedIds.Count > 0)
        {
            var validActiveIds = await _dbContext.Questions
                .AsNoTracking()
                .Where(q => requestedIds.Contains(q.QuestionId) && q.Status == "Active")
                .Select(q => q.QuestionId)
                .ToListAsync(cancellationToken);

            var invalidIds = requestedIds.Except(validActiveIds).ToList();
            if (invalidIds.Count > 0)
            {
                return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                    $"Các câu hỏi ID [{string.Join(", ", invalidIds)}] không tồn tại hoặc chưa ở trạng thái hoạt động (Active) trong ngân hàng chính thức.");
            }
        }

        await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var existingLinks = await _dbContext.QuizQuestions
                .Where(qq => qq.QuizId == quizId)
                .ToListAsync(ct);

            if (existingLinks.Count > 0)
            {
                _dbContext.QuizQuestions.RemoveRange(existingLinks);
            }

            var sortIndex = 1;
            foreach (var item in distinctItems.OrderBy(i => i.SortOrder).ThenBy(i => i.QuestionId))
            {
                _dbContext.QuizQuestions.Add(new QuizQuestion
                {
                    QuizId = quizId,
                    QuestionId = item.QuestionId,
                    Score = item.Score > 0 ? Math.Round(item.Score, 2) : 1.00m,
                    SortOrder = sortIndex++
                });
            }

            var quiz = await _dbContext.Quizzes.FirstAsync(q => q.QuizId == quizId, ct);
            quiz.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync(ct);
        }, cancellationToken: cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "SyncQuizQuestions",
            "Quiz",
            quizId,
            new { QuestionCount = distinctItems.Count },
            cancellationToken);

        var updated = await GetQuizDetailForAdminAsync(quizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> AddQuestionsToQuizAsync(
        int quizId,
        AdminSyncQuizQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        if (await HasAnyAttemptsAsync(quizId, cancellationToken))
        {
            return QuizServiceResult<AdminQuizDetailResponse>.Conflict(
                "Đợt đánh giá đã có thí sinh dự thi nên không thể thêm câu hỏi. Vui lòng dùng chức năng Nhân bản sang đợt mới.");
        }

        if (request.Questions.Count == 0)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest("Vui lòng chọn ít nhất 1 câu hỏi để thêm vào bài kiểm tra.");
        }

        var existingIds = quiz.QuizQuestions.Select(qq => qq.QuestionId).ToHashSet();
        var toAdd = request.Questions
            .GroupBy(i => i.QuestionId)
            .Select(g => g.First())
            .Where(i => !existingIds.Contains(i.QuestionId))
            .ToList();

        if (toAdd.Count > 0)
        {
            var ids = toAdd.Select(i => i.QuestionId).ToList();
            var validActiveIds = await _dbContext.Questions
                .AsNoTracking()
                .Where(q => ids.Contains(q.QuestionId) && q.Status == "Active")
                .Select(q => q.QuestionId)
                .ToListAsync(cancellationToken);

            var invalidIds = ids.Except(validActiveIds).ToList();
            if (invalidIds.Count > 0)
            {
                return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                    $"Các câu hỏi ID [{string.Join(", ", invalidIds)}] không hợp lệ hoặc không ở trạng thái Active.");
            }

            var nextOrder = quiz.QuizQuestions.Count > 0
                ? quiz.QuizQuestions.Max(qq => qq.SortOrder) + 1
                : 1;

            foreach (var item in toAdd)
            {
                _dbContext.QuizQuestions.Add(new QuizQuestion
                {
                    QuizId = quizId,
                    QuestionId = item.QuestionId,
                    Score = item.Score > 0 ? Math.Round(item.Score, 2) : 1.00m,
                    SortOrder = nextOrder++
                });
            }

            quiz.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);

            await _auditLogService.LogAsync(
                adminId,
                "AddQuizQuestions",
                "Quiz",
                quizId,
                new { AddedQuestionIds = ids },
                cancellationToken);
        }

        var updated = await GetQuizDetailForAdminAsync(quizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> RemoveQuestionFromQuizAsync(
        int quizId,
        int questionId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var link = await _dbContext.QuizQuestions
            .FirstOrDefaultAsync(qq => qq.QuizId == quizId && qq.QuestionId == questionId, cancellationToken);

        if (link is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Câu hỏi không nằm trong đợt đánh giá này.");
        }

        if (await HasAnyAttemptsAsync(quizId, cancellationToken))
        {
            return QuizServiceResult<AdminQuizDetailResponse>.Conflict(
                "Đợt đánh giá đã có thí sinh dự thi nên không thể gỡ câu hỏi. Vui lòng dùng chức năng Nhân bản sang đợt mới.");
        }

        _dbContext.QuizQuestions.Remove(link);

        var quiz = await _dbContext.Quizzes.FirstAsync(q => q.QuizId == quizId, cancellationToken);
        quiz.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "RemoveQuizQuestion",
            "Quiz",
            quizId,
            new { questionId },
            cancellationToken);

        var updated = await GetQuizDetailForAdminAsync(quizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> AutoPickQuestionsAsync(
        int quizId,
        AdminAutoPickQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        if (await HasAnyAttemptsAsync(quizId, cancellationToken))
        {
            return QuizServiceResult<AdminQuizDetailResponse>.Conflict(
                "Đợt đánh giá đã có thí sinh dự thi nên không thể bốc đề lại. Vui lòng dùng chức năng Nhân bản sang đợt mới.");
        }

        var totalRequested = request.VocabularyCount + request.GrammarCount + request.ReadingCount;
        if (totalRequested <= 0)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                "Vui lòng nhập ít nhất 1 câu hỏi cho một trong các chủ đề (Từ vựng, Ngữ pháp hoặc Đọc hiểu).");
        }

        // Chỉ lọc câu hỏi đã duyệt chính thức (BR-10: loại bỏ Pending / Rejected / Inactive / Archived)
        var bankQuery = _dbContext.Questions
            .AsNoTracking()
            .Where(q => q.Status == "Active" || q.Status == "Approved");

        var selectedSectionIds = (request.SectionIds ?? [])
            .Where(id => id > 0)
            .Distinct()
            .ToList();

        if (selectedSectionIds.Count > 0)
        {
            bankQuery = bankQuery.Where(q =>
                q.SourceLesson != null && selectedSectionIds.Contains(q.SourceLesson.SectionId));
        }
        else if (request.SectionId.HasValue && request.SectionId.Value > 0)
        {
            var sid = request.SectionId.Value;
            bankQuery = bankQuery.Where(q =>
                q.SourceLesson != null && q.SourceLesson.SectionId == sid);
        }
        else if (request.CourseId.HasValue && request.CourseId.Value > 0)
        {
            var cid = request.CourseId.Value;
            bankQuery = bankQuery.Where(q =>
                q.SourceLesson != null && q.SourceLesson.Section.CourseId == cid);
        }

        var candidates = await bankQuery
            .Select(q => new { q.QuestionId, q.Topic })
            .ToListAsync(cancellationToken);

        var existingIds = request.ReplaceExisting
            ? new HashSet<int>()
            : quiz.QuizQuestions.Select(qq => qq.QuestionId).ToHashSet();

        var availableCandidates = candidates
            .Where(c => !existingIds.Contains(c.QuestionId))
            .ToList();

        var pickedIds = new List<int>(totalRequested);
        var matrix = new (string TopicKey, string Label, int Count)[]
        {
            ("Vocabulary", "Từ vựng (Vocabulary)", request.VocabularyCount),
            ("Grammar", "Ngữ pháp (Grammar)", request.GrammarCount),
            ("Reading", "Đọc hiểu (Reading)", request.ReadingCount)
        };

        var shortages = new List<string>();
        foreach (var (topicKey, label, count) in matrix)
        {
            if (count <= 0) continue;

            var pool = availableCandidates
                .Where(c => string.Equals(c.Topic?.Trim(), topicKey, StringComparison.OrdinalIgnoreCase))
                .Select(c => c.QuestionId)
                .ToList();

            if (pool.Count < count)
            {
                shortages.Add($"{label}: cần {count} câu nhưng kho đã duyệt chỉ còn {pool.Count} câu");
                continue;
            }

            for (var i = pool.Count - 1; i > 0; i--)
            {
                var j = Random.Shared.Next(i + 1);
                (pool[i], pool[j]) = (pool[j], pool[i]);
            }

            pickedIds.AddRange(pool.Take(count));
        }

        if (shortages.Count > 0)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                $"Kho câu hỏi đã duyệt chưa đủ số lượng yêu cầu — {string.Join("; ", shortages)}.");
        }

        await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var existingLinks = await _dbContext.QuizQuestions
                .Where(qq => qq.QuizId == quizId)
                .ToListAsync(ct);

            var nextSortOrder = 1;
            if (request.ReplaceExisting)
            {
                if (existingLinks.Count > 0)
                {
                    _dbContext.QuizQuestions.RemoveRange(existingLinks);
                }
            }
            else if (existingLinks.Count > 0)
            {
                nextSortOrder = existingLinks.Max(qq => qq.SortOrder) + 1;
            }

            foreach (var qId in pickedIds)
            {
                _dbContext.QuizQuestions.Add(new QuizQuestion
                {
                    QuizId = quizId,
                    QuestionId = qId,
                    Score = 1.00m,
                    SortOrder = nextSortOrder++
                });
            }

            var targetQuiz = await _dbContext.Quizzes.FirstAsync(q => q.QuizId == quizId, ct);
            targetQuiz.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(ct);
        }, cancellationToken: cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "AutoPickQuizQuestions",
            "Quiz",
            quizId,
            new
            {
                request.CourseId,
                request.VocabularyCount,
                request.GrammarCount,
                request.ReadingCount,
                request.ReplaceExisting,
                PickedCount = pickedIds.Count
            },
            cancellationToken);

        var updated = await GetQuizDetailForAdminAsync(quizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<AdminQuizDetailResponse>> CloneQuizAsync(
        int quizId,
        AdminCloneQuizRequest? request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var source = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (source is null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy đợt đánh giá nguồn để nhân bản.");
        }

        var newOpenAt = NormalizeUtcNullable(request?.OpenAt);
        var newCloseAt = NormalizeUtcNullable(request?.CloseAt);
        if (newOpenAt.HasValue && newCloseAt.HasValue && newCloseAt.Value <= newOpenAt.Value)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(
                "Thời điểm đóng đợt thi mới phải lớn hơn thời điểm mở đợt thi.");
        }

        var sourceConfig = await _examSessionConfigService.GetAsync(
            source.QuizId,
            source.IsRequiredForCertificate,
            source.ShowAnswersAfterSubmit,
            cancellationToken);

        var rawTitle = string.IsNullOrWhiteSpace(request?.Title)
            ? $"{source.Title} - Đợt mới"
            : request.Title.Trim();
        var clonedTitle = rawTitle.Length > 200 ? rawTitle[..200] : rawTitle;

        var newQuizId = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var cloned = new Quiz
            {
                CourseId = source.CourseId,
                LessonId = source.LessonId,
                Title = clonedTitle,
                Description = source.Description,
                DurationMinutes = source.DurationMinutes,
                PassScore = source.PassScore,
                IsRequiredForCertificate = source.IsRequiredForCertificate,
                ShowAnswersAfterSubmit = source.ShowAnswersAfterSubmit,
                Status = "Draft",
                CreatedAt = DateTime.UtcNow
            };

            _dbContext.Quizzes.Add(cloned);
            await _dbContext.SaveChangesAsync(ct);

            foreach (var qq in source.QuizQuestions.OrderBy(x => x.SortOrder).ThenBy(x => x.QuestionId))
            {
                _dbContext.QuizQuestions.Add(new QuizQuestion
                {
                    QuizId = cloned.QuizId,
                    QuestionId = qq.QuestionId,
                    Score = qq.Score,
                    SortOrder = qq.SortOrder
                });
            }

            await _dbContext.SaveChangesAsync(ct);
            return cloned.QuizId;
        }, cancellationToken: cancellationToken);

        var clonedConfig = new ExamSessionConfig
        {
            SectionId = sourceConfig.SectionId,
            AssessmentType = sourceConfig.AssessmentType,
            OpenAt = newOpenAt,
            CloseAt = newCloseAt,
            MaxAttempts = sourceConfig.MaxAttempts,
            ShuffleQuestions = sourceConfig.ShuffleQuestions,
            IsRequiredForCertificate = source.IsRequiredForCertificate,
            ResultDisplayPolicy = sourceConfig.ResultDisplayPolicy
        };
        await _examSessionConfigService.SaveAsync(newQuizId, clonedConfig, cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CloneExamSession",
            "Quiz",
            newQuizId,
            new { SourceQuizId = source.QuizId, ClonedTitle = clonedTitle, CopiedQuestionCount = source.QuizQuestions.Count },
            cancellationToken);

        var created = await GetQuizDetailForAdminAsync(newQuizId, cancellationToken);
        return QuizServiceResult<AdminQuizDetailResponse>.Ok(created!);
    }

    public async Task<QuizServiceResult<AdminExamSessionResultsResponse>> GetExamSessionResultsAsync(
        int quizId,
        string? status,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminExamSessionResultsResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);
        var sessionState = _examSessionConfigService.ComputeSessionState(quiz.Status, config);

        var utcNow = DateTime.UtcNow;
        var activeEnrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.User)
            .Where(e => e.CourseId == quiz.CourseId &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        var submittedAttempts = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Include(a => a.User)
            .Include(a => a.AttemptAnswers)
            .Where(a => a.QuizId == quizId && a.Status == "Submitted")
            .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
            .ThenByDescending(a => a.AttemptId)
            .ToListAsync(cancellationToken);

        var allParticipants = submittedAttempts
            .GroupBy(a => a.UserId)
            .Select(g =>
            {
                var orderedDesc = g
                    .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
                    .ThenByDescending(a => a.AttemptId)
                    .ToList();
                var totalCount = orderedDesc.Count;
                var latest = orderedDesc[0];
                var bestScore = orderedDesc.Max(a => a.ScorePercent);
                var isPassed = orderedDesc.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase));

                var attemptItems = orderedDesc
                    .Select((a, idx) => new AdminExamSessionAttemptItem
                    {
                        AttemptId = a.AttemptId,
                        AttemptNumber = totalCount - idx,
                        Score = a.TotalScore,
                        MaxScore = a.MaxScore,
                        ScorePercent = a.ScorePercent,
                        IsPassed = string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase),
                        StartedAt = a.StartedAt,
                        SubmittedAt = a.SubmittedAt
                    })
                    .ToList();

                return new AdminExamSessionParticipantItem
                {
                    UserId = g.Key,
                    StudentName = latest.User.FullName,
                    StudentEmail = latest.User.Email,
                    AttemptsUsed = totalCount,
                    BestScorePercent = bestScore,
                    LatestAttemptId = latest.AttemptId,
                    LatestSubmittedAt = latest.SubmittedAt,
                    IsPassed = isPassed,
                    Attempts = attemptItems
                };
            })
            .OrderByDescending(p => p.BestScorePercent)
            .ThenByDescending(p => p.LatestSubmittedAt)
            .ToList();

        var participatedUserIds = allParticipants.Select(p => p.UserId).ToHashSet();

        var allNonParticipants = activeEnrollments
            .Where(e => !participatedUserIds.Contains(e.UserId))
            .GroupBy(e => e.UserId)
            .Select(g =>
            {
                var e = g.First();
                return new AdminExamSessionNonParticipantItem
                {
                    UserId = e.UserId,
                    StudentName = e.User.FullName,
                    StudentEmail = e.User.Email,
                    EnrolledAt = e.ActivatedAt ?? e.CreatedAt
                };
            })
            .ToList();

        var allAnswers = submittedAttempts.SelectMany(a => a.AttemptAnswers).ToList();
        var answeredQuestionIds = allAnswers.Select(a => a.QuestionId).Distinct().ToList();
        var topicByQuestionId = answeredQuestionIds.Count == 0
            ? new Dictionary<int, string>()
            : await _dbContext.Questions
                .AsNoTracking()
                .Where(q => answeredQuestionIds.Contains(q.QuestionId))
                .ToDictionaryAsync(q => q.QuestionId, q => q.Topic, cancellationToken);

        var hardestQuestions = allAnswers
            .GroupBy(a => a.QuestionId)
            .Select(g =>
            {
                var total = g.Count();
                var wrong = g.Count(a => !a.IsCorrect);
                var wrongRate = total > 0 ? Math.Round((decimal)wrong * 100m / total, 1) : 0m;
                var first = g.First();
                return new AdminExamSessionHardestQuestionItem
                {
                    QuestionId = g.Key,
                    Content = first.QuestionContentSnapshot,
                    Topic = topicByQuestionId.GetValueOrDefault(g.Key, "Khác"),
                    TotalAnswered = total,
                    WrongCount = wrong,
                    WrongRatePercent = wrongRate
                };
            })
            .Where(x => x.WrongCount > 0)
            .OrderByDescending(x => x.WrongRatePercent)
            .ThenByDescending(x => x.WrongCount)
            .Take(5)
            .ToList();

        var participatedCount = allParticipants.Count;
        var enrolledCount = activeEnrollments.Select(e => e.UserId).Distinct().Count();
        var passedStudentCount = allParticipants.Count(p => p.IsPassed);
        var passRate = participatedCount > 0
            ? Math.Round((decimal)passedStudentCount * 100m / participatedCount, 1)
            : 0m;
        var avgScore = participatedCount > 0
            ? Math.Round(allParticipants.Average(p => p.BestScorePercent), 1)
            : 0m;
        decimal? highestScore = participatedCount > 0 ? allParticipants.Max(p => p.BestScorePercent) : null;
        decimal? lowestScore = participatedCount > 0 ? allParticipants.Min(p => p.BestScorePercent) : null;

        IEnumerable<AdminExamSessionParticipantItem> filteredParticipants = allParticipants;
        if (!string.IsNullOrWhiteSpace(status))
        {
            if (string.Equals(status.Trim(), "Passed", StringComparison.OrdinalIgnoreCase))
            {
                filteredParticipants = filteredParticipants.Where(p => p.IsPassed);
            }
            else if (string.Equals(status.Trim(), "Failed", StringComparison.OrdinalIgnoreCase))
            {
                filteredParticipants = filteredParticipants.Where(p => !p.IsPassed);
            }
        }

        IEnumerable<AdminExamSessionNonParticipantItem> filteredNonParticipants = allNonParticipants;
        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filteredParticipants = filteredParticipants.Where(p =>
                p.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                p.StudentEmail.Contains(kw, StringComparison.OrdinalIgnoreCase));
            filteredNonParticipants = filteredNonParticipants.Where(p =>
                p.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                p.StudentEmail.Contains(kw, StringComparison.OrdinalIgnoreCase));
        }

        return QuizServiceResult<AdminExamSessionResultsResponse>.Ok(new AdminExamSessionResultsResponse
        {
            QuizId = quiz.QuizId,
            CourseId = quiz.CourseId,
            CourseTitle = quiz.Course.Title,
            Title = quiz.Title,
            AssessmentType = config.AssessmentType,
            SessionState = sessionState,
            OpenAt = config.OpenAt,
            CloseAt = config.CloseAt,
            DurationMinutes = quiz.DurationMinutes,
            PassScore = quiz.PassScore,
            MaxAttempts = config.MaxAttempts,
            IsRequiredForCertificate = quiz.IsRequiredForCertificate,
            ResultDisplayPolicy = config.ResultDisplayPolicy,
            ParticipatedCount = participatedCount,
            EnrolledCount = enrolledCount,
            NotParticipatedCount = allNonParticipants.Count,
            TotalAttempts = submittedAttempts.Count,
            PassedStudentCount = passedStudentCount,
            PassRatePercent = passRate,
            AverageScorePercent = avgScore,
            HighestScorePercent = highestScore,
            LowestScorePercent = lowestScore,
            Participants = filteredParticipants.ToList(),
            NonParticipants = filteredNonParticipants.ToList(),
            HardestQuestions = hardestQuestions
        });
    }

    public async Task<QuizServiceResult<(byte[] Content, string FileName)>> ExportExamSessionResultsCsvAsync(
        int quizId,
        CancellationToken cancellationToken = default)
    {
        var resultsRes = await GetExamSessionResultsAsync(quizId, null, null, cancellationToken);
        if (!resultsRes.Succeeded || resultsRes.Data is null)
        {
            return QuizServiceResult<(byte[] Content, string FileName)>.NotFound(
                resultsRes.ErrorMessage ?? "Không tìm thấy đợt đánh giá.");
        }

        var data = resultsRes.Data;
        var attemptRuleLabel = data.MaxAttempts > 0
            ? $"Tối đa {data.MaxAttempts} lượt"
            : "Không giới hạn lượt";
        var sb = new StringBuilder();
        sb.AppendLine("STT,Họ tên,Email,Số lượt đã thi,Quy chế lượt thi,Điểm cao nhất (%),Trạng thái,Thời điểm nộp gần nhất");

        for (var i = 0; i < data.Participants.Count; i++)
        {
            var p = data.Participants[i];
            var submittedVn = p.LatestSubmittedAt.HasValue
                ? DateTime.SpecifyKind(p.LatestSubmittedAt.Value, DateTimeKind.Utc)
                    .AddHours(7)
                    .ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)
                : "";

            sb.AppendLine(string.Join(",",
                i + 1,
                EscapeCsvField(p.StudentName),
                EscapeCsvField(p.StudentEmail),
                p.AttemptsUsed,
                EscapeCsvField(attemptRuleLabel),
                p.BestScorePercent.ToString("0.##", CultureInfo.InvariantCulture),
                EscapeCsvField(p.IsPassed ? "Đạt" : "Chưa đạt"),
                EscapeCsvField(submittedVn)));
        }

        var preamble = Encoding.UTF8.GetPreamble();
        var bodyBytes = Encoding.UTF8.GetBytes(sb.ToString());
        var finalBytes = new byte[preamble.Length + bodyBytes.Length];
        Buffer.BlockCopy(preamble, 0, finalBytes, 0, preamble.Length);
        Buffer.BlockCopy(bodyBytes, 0, finalBytes, preamble.Length, bodyBytes.Length);

        var fileName = $"bang-diem-dot-thi-{quizId}-{DateTime.UtcNow.AddHours(7):yyyyMMdd-HHmm}.csv";
        return QuizServiceResult<(byte[] Content, string FileName)>.Ok((finalBytes, fileName));
    }

    public async Task<QuizServiceResult<AdminRemindStudentsResponse>> RemindStudentsAsync(
        int quizId,
        AdminRemindStudentsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<AdminRemindStudentsResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);

        var utcNow = DateTime.UtcNow;
        var participatedUserIds = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Where(a => a.QuizId == quizId && a.Status == "Submitted")
            .Select(a => a.UserId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var participatedSet = participatedUserIds.ToHashSet();

        var enrolledStudents = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.User)
            .Where(e => e.CourseId == quiz.CourseId &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .Select(e => e.User)
            .ToListAsync(cancellationToken);

        var targets = enrolledStudents
            .GroupBy(u => u.UserId)
            .Select(g => g.First())
            .Where(u => !participatedSet.Contains(u.UserId))
            .ToList();

        if (request.UserIds is { Count: > 0 })
        {
            var wanted = request.UserIds.ToHashSet();
            targets = targets.Where(u => wanted.Contains(u.UserId)).ToList();
        }

        if (targets.Count == 0)
        {
            return QuizServiceResult<AdminRemindStudentsResponse>.BadRequest(
                "Không có học viên nào trong danh sách chưa dự thi cần gửi nhắc lịch.");
        }

        var adminUser = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == adminId, cancellationToken);
        var senderName = adminUser?.FullName ?? "Ban Đào tạo English Lab AI";

        var closeText = config.CloseAt.HasValue
            ? $" Hạn chót hoàn thành: {DateTime.SpecifyKind(config.CloseAt.Value, DateTimeKind.Utc).AddHours(7):dd/MM/yyyy HH:mm} (GMT+7)."
            : string.Empty;

        var announcementTitle = $"Nhắc lịch thi: {quiz.Title}";
        var announcementMessage = string.IsNullOrWhiteSpace(request.CustomMessage)
            ? $"Bạn có đợt đánh giá \"{quiz.Title}\" thuộc khóa học \"{quiz.Course.Title}\" chưa hoàn thành.{closeText} Vui lòng đăng nhập vào English Lab AI để tham gia đúng hạn."
            : request.CustomMessage.Trim();

        var emailSentCount = 0;
        foreach (var student in targets)
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(student.Email))
                {
                    var emailRes = await _emailService.SendCourseAnnouncementEmailAsync(
                        new CourseAnnouncementEmailData(
                            StudentEmail: student.Email,
                            StudentName: student.FullName,
                            CourseId: quiz.CourseId,
                            CourseTitle: quiz.Course.Title,
                            AnnouncementTitle: announcementTitle,
                            AnnouncementMessage: announcementMessage,
                            SenderName: senderName),
                        cancellationToken);

                    if (emailRes.Succeeded)
                    {
                        emailSentCount++;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Bỏ qua lỗi gửi email nhắc lịch thi cho UserId={UserId}, QuizId={QuizId}", student.UserId, quizId);
            }
        }

        var realtimeSentCount = 0;
        try
        {
            await _realtimeNotificationService.NotifyUsersAsync(
                targets.Select(t => t.UserId),
                new RealtimeNotificationDto
                {
                    Id = $"exam-remind-{quizId}-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
                    Type = AdminNotificationTypes.ExamReminder,
                    Title = announcementTitle,
                    Description = announcementMessage,
                    CourseId = quiz.CourseId,
                    CourseTitle = quiz.Course.Title,
                    CreatedAt = DateTime.UtcNow,
                    TargetUrl = $"/learn/{quiz.CourseId}/quiz/{quiz.QuizId}"
                },
                cancellationToken);
            realtimeSentCount = targets.Count;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi phát SignalR nhắc lịch thi cho QuizId={QuizId}", quizId);
        }

        await _auditLogService.LogAsync(
            adminId,
            "RemindExamStudents",
            "Quiz",
            quizId,
            new { TargetCount = targets.Count, EmailSentCount = emailSentCount, RealtimeSentCount = realtimeSentCount },
            cancellationToken);

        return QuizServiceResult<AdminRemindStudentsResponse>.Ok(new AdminRemindStudentsResponse
        {
            TargetCount = targets.Count,
            EmailSentCount = emailSentCount,
            RealtimeSentCount = realtimeSentCount,
            Message = $"Đã gửi thông báo nhắc lịch thi tới {targets.Count} học viên (Real-time: {realtimeSentCount}, Email: {emailSentCount})."
        });
    }

    // =========================================================================
    // STUDENT - QUIZ TAKING & REVIEW
    // =========================================================================

    public async Task<QuizServiceResult<List<StudentCourseQuizItemResponse>>> GetCourseQuizzesForStudentAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!courseExists)
        {
            return QuizServiceResult<List<StudentCourseQuizItemResponse>>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<List<StudentCourseQuizItemResponse>>.Forbidden(
                "Bạn cần đăng ký khóa học để xem và làm các bài kiểm tra.");
        }

        var quizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Lesson)
                .ThenInclude(l => l!.Section)
            .Include(q => q.QuizQuestions)
            .Where(q => q.CourseId == courseId && q.Status == "Published")
            .OrderBy(q => q.LessonId.HasValue ? 0 : 1)
            .ThenBy(q => q.QuizId)
            .ToListAsync(cancellationToken);

        var quizIds = quizzes.Select(q => q.QuizId).ToList();
        var userAttempts = quizIds.Count == 0
            ? new List<QuizAttempt>()
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => a.UserId == userId && quizIds.Contains(a.QuizId))
                .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
                .ToListAsync(cancellationToken);

        var attemptsByQuiz = userAttempts
            .GroupBy(a => a.QuizId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var configs = await _examSessionConfigService.GetManyAsync(
            quizzes.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
            cancellationToken);
        var sectionTitleMap = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.CourseId == courseId)
            .ToDictionaryAsync(s => s.SectionId, s => (s.CourseId, s.Title), cancellationToken);
        var utcNow = DateTime.UtcNow;

        var items = quizzes.Select(q =>
        {
            attemptsByQuiz.TryGetValue(q.QuizId, out var qAttempts);
            qAttempts ??= new List<QuizAttempt>();

            var submitted = qAttempts.Where(a => a.Status == "Submitted").ToList();
            var latestSubmitted = submitted.OrderByDescending(a => a.SubmittedAt).FirstOrDefault();
            var inProgress = qAttempts
                .Where(a => a.Status == "InProgress")
                .OrderByDescending(a => a.StartedAt)
                .FirstOrDefault();

            var cfg = configs.TryGetValue(q.QuizId, out var c)
                ? c
                : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);
            var sessionState = _examSessionConfigService.ComputeSessionState(q.Status, cfg, utcNow);
            var (resolvedSectionId, resolvedSectionTitle) = ResolveSectionInfo(q, cfg, sectionTitleMap);
            var (canStart, blockReason, remainingAttempts) = EvaluateStudentStartEligibility(
                q.Status,
                q.QuizQuestions.Count,
                cfg,
                sessionState,
                submitted.Count,
                inProgress is not null,
                isAdmin,
                utcNow);

            return new StudentCourseQuizItemResponse
            {
                QuizId = q.QuizId,
                CourseId = q.CourseId,
                SectionId = resolvedSectionId,
                SectionTitle = resolvedSectionTitle,
                LessonId = q.LessonId,
                LessonTitle = q.Lesson?.Title,
                Title = q.Title,
                Description = q.Description,
                DurationMinutes = q.DurationMinutes,
                PassScore = q.PassScore,
                IsRequiredForCertificate = q.IsRequiredForCertificate,
                QuestionCount = q.QuizQuestions.Count,
                AttemptCount = submitted.Count,
                BestScorePercent = submitted.Count > 0 ? submitted.Max(a => a.ScorePercent) : null,
                HasPassed = submitted.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase)),
                LatestAttemptId = latestSubmitted?.AttemptId,
                LatestSubmittedAt = latestSubmitted?.SubmittedAt,
                InProgressAttemptId = inProgress?.AttemptId,
                AssessmentType = cfg.AssessmentType,
                OpenAt = cfg.OpenAt,
                CloseAt = cfg.CloseAt,
                SessionState = sessionState,
                MaxAttempts = cfg.MaxAttempts,
                AttemptsUsed = submitted.Count,
                RemainingAttempts = remainingAttempts,
                ShuffleQuestions = cfg.ShuffleQuestions,
                ResultDisplayPolicy = cfg.ResultDisplayPolicy,
                CanStart = canStart,
                BlockReason = blockReason
            };
        }).ToList();

        return QuizServiceResult<List<StudentCourseQuizItemResponse>>.Ok(items);
    }

    public async Task<QuizServiceResult<StartQuizAttemptResponse>> StartQuizAttemptAsync(
        int quizId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.QuizQuestions)
                .ThenInclude(qq => qq.Question)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<StartQuizAttemptResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        if (!isAdmin && quiz.Status != "Published")
        {
            return QuizServiceResult<StartQuizAttemptResponse>.BadRequest(
                quiz.Status == "Draft"
                    ? "Đợt đánh giá đang ở trạng thái Bản nháp và chưa được mở thi."
                    : "Đợt đánh giá này đã kết thúc và không còn nhận bài dự thi.");
        }

        if (!await HasCourseAccessAsync(quiz.CourseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<StartQuizAttemptResponse>.Forbidden(
                "Bạn không có quyền tham gia bài kiểm tra của khóa học này.");
        }

        var orderedQuestions = quiz.QuizQuestions
            .OrderBy(qq => qq.SortOrder)
            .ThenBy(qq => qq.QuestionId)
            .ToList();

        if (orderedQuestions.Count == 0)
        {
            return QuizServiceResult<StartQuizAttemptResponse>.BadRequest(
                "Bài kiểm tra này chưa có câu hỏi nào. Vui lòng liên hệ quản trị viên.");
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);
        var utcNow = DateTime.UtcNow;
        var sessionState = _examSessionConfigService.ComputeSessionState(quiz.Status, config, utcNow);

        var topicByQuestionId = quiz.QuizQuestions
            .ToDictionary(qq => qq.QuestionId, qq => qq.Question.Topic);

        // Kiểm tra phiên InProgress trước để học viên có thể tiếp tục phiên hợp lệ
        var existingInProgress = await _dbContext.QuizAttempts
            .Include(a => a.AttemptAnswers)
            .Where(a => a.UserId == userId && a.QuizId == quizId && a.Status == "InProgress")
            .OrderByDescending(a => a.StartedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (existingInProgress is not null)
        {
            var isExpired = existingInProgress.DurationMinutesSnapshot.HasValue &&
                            existingInProgress.StartedAt.AddMinutes(existingInProgress.DurationMinutesSnapshot.Value) <= utcNow;
            var isPastClose = config.CloseAt.HasValue && utcNow > config.CloseAt.Value;

            if (!isExpired && !isPastClose && existingInProgress.AttemptAnswers.Count > 0)
            {
                var missingTopicQuestionIds = existingInProgress.AttemptAnswers
                    .Select(a => a.QuestionId)
                    .Where(id => !topicByQuestionId.ContainsKey(id))
                    .Distinct()
                    .ToList();

                if (missingTopicQuestionIds.Count > 0)
                {
                    var extraTopics = await _dbContext.Questions
                        .AsNoTracking()
                        .Where(q => missingTopicQuestionIds.Contains(q.QuestionId))
                        .Select(q => new { q.QuestionId, q.Topic })
                        .ToListAsync(cancellationToken);

                    foreach (var item in extraTopics)
                    {
                        topicByQuestionId[item.QuestionId] = item.Topic;
                    }
                }

                return QuizServiceResult<StartQuizAttemptResponse>.Ok(
                    MapStartAttemptResponse(
                        existingInProgress,
                        quiz.CourseId,
                        quiz.LessonId,
                        quiz.Course.Title,
                        quiz.Description,
                        topicByQuestionId));
            }

            if (isExpired || isPastClose)
            {
                GradeAttemptInMemory(existingInProgress, new Dictionary<int, string?>(), utcNow);
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
        }

        // Kiểm tra quy chế mở/đóng và giới hạn số lượt thi (phía Server)
        var submittedCount = await _dbContext.QuizAttempts
            .AsNoTracking()
            .CountAsync(a => a.UserId == userId && a.QuizId == quizId && a.Status == "Submitted", cancellationToken);

        var (canStart, blockReason, _) = EvaluateStudentStartEligibility(
            quiz.Status,
            orderedQuestions.Count,
            config,
            sessionState,
            submittedCount,
            hasInProgress: false,
            isAdmin,
            utcNow);

        if (!canStart)
        {
            return QuizServiceResult<StartQuizAttemptResponse>.BadRequest(
                blockReason ?? "Bạn hiện không thể bắt đầu đợt đánh giá này.");
        }

        // Đảo thứ tự câu hỏi nếu bật ShuffleQuestions (BR-09 vẫn ẩn hoàn toàn đáp án & giải thích)
        var sessionQuestions = orderedQuestions.ToList();
        if (config.ShuffleQuestions && sessionQuestions.Count > 1)
        {
            for (var i = sessionQuestions.Count - 1; i > 0; i--)
            {
                var j = Random.Shared.Next(i + 1);
                (sessionQuestions[i], sessionQuestions[j]) = (sessionQuestions[j], sessionQuestions[i]);
            }
        }

        var showAnswersSnapshot = !string.Equals(
            config.ResultDisplayPolicy,
            ExamResultDisplayPolicies.ScoreOnly,
            StringComparison.OrdinalIgnoreCase);

        var createdAttempt = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var attempt = new QuizAttempt
            {
                UserId = userId,
                QuizId = quiz.QuizId,
                QuizTitleSnapshot = quiz.Title,
                DurationMinutesSnapshot = quiz.DurationMinutes,
                PassScoreSnapshot = quiz.PassScore,
                ShowAnswersAfterSubmitSnapshot = showAnswersSnapshot,
                Status = "InProgress",
                StartedAt = utcNow,
                TotalScore = 0m,
                MaxScore = sessionQuestions.Sum(qq => qq.Score),
                ScorePercent = 0m
            };

            _dbContext.QuizAttempts.Add(attempt);
            await _dbContext.SaveChangesAsync(ct);

            var sortIdx = 1;
            foreach (var qq in sessionQuestions)
            {
                var answerSnapshot = new AttemptAnswer
                {
                    AttemptId = attempt.AttemptId,
                    QuestionId = qq.QuestionId,
                    QuestionContentSnapshot = qq.Question.Content,
                    OptionsJsonSnapshot = qq.Question.OptionsJson,
                    CorrectAnswerSnapshot = qq.Question.CorrectAnswer,
                    ExplanationSnapshot = qq.Question.Explanation,
                    QuestionScoreSnapshot = qq.Score,
                    SortOrderSnapshot = sortIdx++,
                    SelectedAnswer = null,
                    IsCorrect = false,
                    AwardedScore = 0m,
                    AIExplanation = null,
                    AIExplanationStatus = "NotRequired"
                };

                attempt.AttemptAnswers.Add(answerSnapshot);
            }

            await _dbContext.SaveChangesAsync(ct);
            return attempt;
        }, cancellationToken: cancellationToken);

        return QuizServiceResult<StartQuizAttemptResponse>.Ok(
            MapStartAttemptResponse(
                createdAttempt,
                quiz.CourseId,
                quiz.LessonId,
                quiz.Course.Title,
                quiz.Description,
                topicByQuestionId));
    }

    public async Task<QuizServiceResult<QuizAttemptDetailResponse>> SubmitQuizAttemptAsync(
        int quizId,
        SubmitQuizAttemptRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.QuizQuestions)
                .ThenInclude(qq => qq.Question)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.NotFound("Không tìm thấy bài kiểm tra.");
        }

        if (!await HasCourseAccessAsync(quiz.CourseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden(
                "Bạn không có quyền nộp bài kiểm tra cho khóa học này.");
        }

        QuizAttempt? attempt = null;
        if (request.AttemptId.HasValue)
        {
            attempt = await _dbContext.QuizAttempts
                .Include(a => a.AttemptAnswers)
                .FirstOrDefaultAsync(a => a.AttemptId == request.AttemptId.Value && a.QuizId == quizId, cancellationToken);

            if (attempt is null)
            {
                return QuizServiceResult<QuizAttemptDetailResponse>.NotFound("Không tìm thấy lượt làm bài tương ứng.");
            }

            if (attempt.UserId != userId)
            {
                return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden("Bạn không có quyền nộp lượt làm bài của người khác.");
            }
        }
        else
        {
            attempt = await _dbContext.QuizAttempts
                .Include(a => a.AttemptAnswers)
                .Where(a => a.UserId == userId && a.QuizId == quizId && a.Status == "InProgress")
                .OrderByDescending(a => a.StartedAt)
                .FirstOrDefaultAsync(cancellationToken);

            if (attempt is null)
            {
                // Hỗ trợ nộp trực tiếp nếu client chưa gọi /start trước
                var startResult = await StartQuizAttemptAsync(quizId, userId, isAdmin, cancellationToken);
                if (!startResult.Succeeded || startResult.Data is null)
                {
                    return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                        startResult.ErrorMessage ?? "Không thể khởi tạo lượt làm bài để nộp.");
                }

                attempt = await _dbContext.QuizAttempts
                    .Include(a => a.AttemptAnswers)
                    .FirstAsync(a => a.AttemptId == startResult.Data.AttemptId, cancellationToken);
            }
        }

        if (string.Equals(attempt.Status, "Submitted", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest("Lượt làm bài này đã được nộp trước đó.");
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);

        var utcNow = DateTime.UtcNow;

        // Cho phép ân hạn 60 giây sau CloseAt nếu học viên đã bắt đầu hợp lệ trước khi đóng đợt
        if (!isAdmin && config.CloseAt.HasValue && utcNow > config.CloseAt.Value.AddSeconds(60))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                "Đợt đánh giá đã kết thúc quá thời gian ân hạn nộp bài (60 giây).");
        }

        var selectedByQuestion = new Dictionary<int, string?>();
        if (request.Answers is not null)
        {
            foreach (var item in request.Answers)
            {
                selectedByQuestion[item.QuestionId] = QuestionOptionsHelper.NormalizeAnswerKey(item.SelectedAnswer);
            }
        }

        // 1. Chấm điểm trên Server và lưu ngay vào CSDL (đảm bảo bài nộp KHÔNG BAO GIỜ mất dù AI lỗi)
        GradeAttemptInMemory(attempt, selectedByQuestion, utcNow);
        await _dbContext.SaveChangesAsync(cancellationToken);

        // 2. Tự động xét cấp chứng chỉ idempotent nếu học viên đạt bài kiểm tra (BR-12)
        var existingCertCode = await GetValidCertificateCodeAsync(userId, quiz.CourseId, cancellationToken);
        string? courseCertificateCode = existingCertCode;
        string? newlyIssuedCertificateCode = null;

        if (string.Equals(attempt.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                var issuedCert = await _certificateService.TryAutoIssueCertificateAsync(userId, quiz.CourseId, cancellationToken);
                if (issuedCert is not null && !string.IsNullOrWhiteSpace(issuedCert.CertificateCode))
                {
                    courseCertificateCode = issuedCert.CertificateCode;
                    if (string.IsNullOrWhiteSpace(existingCertCode))
                    {
                        newlyIssuedCertificateCode = issuedCert.CertificateCode;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(
                    ex,
                    "Không thể tự động xét cấp chứng chỉ sau khi nộp bài AttemptId={AttemptId}, CourseId={CourseId}",
                    attempt.AttemptId,
                    quiz.CourseId);
            }
        }

        // 3. Gọi Google Gemini AI giải thích các câu làm sai (chỉ chạy khi chính sách cho phép FullWithAI)
        var wrongAnswers = attempt.AttemptAnswers
            .Where(a => !a.IsCorrect)
            .OrderBy(a => a.SortOrderSnapshot)
            .ToList();

        var allowAiForPolicy = string.Equals(
            config.ResultDisplayPolicy,
            ExamResultDisplayPolicies.FullWithAI,
            StringComparison.OrdinalIgnoreCase);

        string aiSummaryStatus = "NotRequired";
        string? aiNotice = null;
        if (allowAiForPolicy && wrongAnswers.Count > 0)
        {
            (aiSummaryStatus, aiNotice) = await PopulateAiExplanationsAsync(
                attempt,
                wrongAnswers,
                userId,
                cancellationToken);
        }

        var response = MapAttemptDetailResponse(
            attempt,
            quiz.CourseId,
            quiz.LessonId,
            quiz.Course.Title,
            isAdmin,
            config.ResultDisplayPolicy,
            aiSummaryStatus,
            aiNotice,
            courseCertificateCode,
            newlyIssuedCertificateCode);

        return QuizServiceResult<QuizAttemptDetailResponse>.Ok(response);
    }

    public async Task<QuizServiceResult<QuizAttemptDetailResponse>> GetAttemptDetailAsync(
        int attemptId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var attempt = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Include(a => a.Quiz)
                .ThenInclude(q => q.Course)
            .Include(a => a.AttemptAnswers)
            .FirstOrDefaultAsync(a => a.AttemptId == attemptId, cancellationToken);

        if (attempt is null)
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.NotFound("Không tìm thấy lượt làm bài.");
        }

        if (!isAdmin && attempt.UserId != userId)
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden("Bạn không có quyền xem kết quả lượt làm bài này.");
        }

        if (!await HasCourseAccessAsync(attempt.Quiz.CourseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden(
                "Bạn không có quyền truy cập bài kiểm tra của khóa học này.");
        }

        if (!string.Equals(attempt.Status, "Submitted", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                "Lượt làm bài này chưa được nộp nên chưa có bảng kết quả chi tiết.");
        }

        var config = await _examSessionConfigService.GetAsync(
            attempt.QuizId,
            attempt.Quiz.IsRequiredForCertificate,
            attempt.Quiz.ShowAnswersAfterSubmit,
            cancellationToken);

        var (aiSummaryStatus, aiNotice) = EvaluateAiSummary(attempt.AttemptAnswers);
        var courseCertificateCode = await GetValidCertificateCodeAsync(attempt.UserId, attempt.Quiz.CourseId, cancellationToken);

        var detail = MapAttemptDetailResponse(
            attempt,
            attempt.Quiz.CourseId,
            attempt.Quiz.LessonId,
            attempt.Quiz.Course.Title,
            isAdmin,
            config.ResultDisplayPolicy,
            aiSummaryStatus,
            aiNotice,
            courseCertificateCode,
            newlyIssuedCertificateCode: null);

        return QuizServiceResult<QuizAttemptDetailResponse>.Ok(detail);
    }

    public async Task<QuizServiceResult<StudentQuizAttemptsOverviewResponse>> GetMyQuizAttemptsAsync(
        int quizId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.Lesson)
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return QuizServiceResult<StudentQuizAttemptsOverviewResponse>.NotFound("Không tìm thấy đợt đánh giá.");
        }

        if (!await HasCourseAccessAsync(quiz.CourseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<StudentQuizAttemptsOverviewResponse>.Forbidden(
                "Bạn cần đăng ký khóa học để xem thông tin và lịch sử đợt đánh giá này.");
        }

        var allUserAttempts = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Include(a => a.AttemptAnswers)
            .Where(a => a.UserId == userId && a.QuizId == quizId)
            .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
            .ToListAsync(cancellationToken);

        var submittedAttempts = allUserAttempts
            .Where(a => a.Status == "Submitted")
            .ToList();
        var hasInProgress = allUserAttempts.Any(a => a.Status == "InProgress");

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            cancellationToken);
        var utcNow = DateTime.UtcNow;
        var sessionState = _examSessionConfigService.ComputeSessionState(quiz.Status, config, utcNow);
        var (canStart, blockReason, remainingAttempts) = EvaluateStudentStartEligibility(
            quiz.Status,
            quiz.QuizQuestions.Count,
            config,
            sessionState,
            submittedAttempts.Count,
            hasInProgress,
            isAdmin,
            utcNow);

        var courseCertificateCode = await GetValidCertificateCodeAsync(userId, quiz.CourseId, cancellationToken);

        var totalSubmittedCount = submittedAttempts.Count;
        var attemptItems = submittedAttempts.Select((a, idx) =>
        {
            var answers = a.AttemptAnswers;
            var correctCount = answers.Count(x => x.IsCorrect);
            var wrongCount = answers.Count(x => !x.IsCorrect);
            var isPassed = string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase);

            return new StudentQuizAttemptSummaryItemResponse
            {
                AttemptId = a.AttemptId,
                AttemptNumber = totalSubmittedCount - idx,
                StartedAt = a.StartedAt,
                SubmittedAt = a.SubmittedAt,
                Score = a.TotalScore,
                MaxScore = a.MaxScore,
                ScorePercent = a.ScorePercent,
                IsPassed = isPassed,
                ResultStatus = a.ResultStatus ?? (isPassed ? "Passed" : "Failed"),
                CorrectCount = correctCount,
                TotalQuestions = answers.Count,
                WrongCount = wrongCount,
                HasMissingAiExplanations =
                    string.Equals(config.ResultDisplayPolicy, ExamResultDisplayPolicies.FullWithAI, StringComparison.OrdinalIgnoreCase) &&
                    answers.Any(x => !x.IsCorrect && string.IsNullOrWhiteSpace(x.AIExplanation))
            };
        }).ToList();

        var overview = new StudentQuizAttemptsOverviewResponse
        {
            QuizId = quiz.QuizId,
            CourseId = quiz.CourseId,
            CourseTitle = quiz.Course.Title,
            LessonId = quiz.LessonId,
            LessonTitle = quiz.Lesson?.Title,
            Title = quiz.Title,
            Description = quiz.Description,
            DurationMinutes = quiz.DurationMinutes,
            PassScore = quiz.PassScore,
            TotalQuestions = quiz.QuizQuestions.Count,
            IsRequiredForCertificate = quiz.IsRequiredForCertificate,
            BestScorePercent = attemptItems.Count > 0 ? attemptItems.Max(a => a.ScorePercent) : null,
            HasPassed = attemptItems.Any(a => a.IsPassed),
            CourseCertificateCode = courseCertificateCode,
            AssessmentType = config.AssessmentType,
            OpenAt = config.OpenAt,
            CloseAt = config.CloseAt,
            SessionState = sessionState,
            MaxAttempts = config.MaxAttempts,
            AttemptsUsed = submittedAttempts.Count,
            RemainingAttempts = remainingAttempts,
            ShuffleQuestions = config.ShuffleQuestions,
            ResultDisplayPolicy = config.ResultDisplayPolicy,
            CanStart = canStart,
            BlockReason = blockReason,
            Attempts = attemptItems
        };

        return QuizServiceResult<StudentQuizAttemptsOverviewResponse>.Ok(overview);
    }

    public async Task<QuizServiceResult<QuizAttemptDetailResponse>> RetryAttemptAiExplanationAsync(
        int attemptId,
        int userId,
        bool isAdmin,
        bool forceRegenerate = false,
        CancellationToken cancellationToken = default)
    {
        var attempt = await _dbContext.QuizAttempts
            .Include(a => a.Quiz)
                .ThenInclude(q => q.Course)
            .Include(a => a.AttemptAnswers)
            .FirstOrDefaultAsync(a => a.AttemptId == attemptId, cancellationToken);

        if (attempt is null)
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.NotFound("Không tìm thấy lượt làm bài.");
        }

        if (!isAdmin && attempt.UserId != userId)
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden(
                "Bạn không có quyền tạo lại giải thích AI cho lượt làm bài của người khác.");
        }

        if (!await HasCourseAccessAsync(attempt.Quiz.CourseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.Forbidden(
                "Bạn không có quyền truy cập bài kiểm tra của khóa học này.");
        }

        if (!string.Equals(attempt.Status, "Submitted", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                "Chỉ có thể tạo giải thích AI sau khi lượt làm bài đã được nộp.");
        }

        var config = await _examSessionConfigService.GetAsync(
            attempt.QuizId,
            attempt.Quiz.IsRequiredForCertificate,
            attempt.Quiz.ShowAnswersAfterSubmit,
            cancellationToken);

        if (!isAdmin && !string.Equals(config.ResultDisplayPolicy, ExamResultDisplayPolicies.FullWithAI, StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                "Đợt đánh giá này hiện không bật chế độ hiển thị giải thích AI sau khi nộp bài.");
        }

        var targetWrongAnswers = attempt.AttemptAnswers
            .Where(a => !a.IsCorrect && (forceRegenerate || string.IsNullOrWhiteSpace(a.AIExplanation)))
            .OrderBy(a => a.SortOrderSnapshot)
            .ToList();

        string? retryNotice = null;
        if (targetWrongAnswers.Count > 0)
        {
            var (_, notice) = await PopulateAiExplanationsAsync(
                attempt,
                targetWrongAnswers,
                userId,
                cancellationToken);
            retryNotice = notice;
        }

        var (aiSummaryStatus, defaultNotice) = EvaluateAiSummary(attempt.AttemptAnswers);
        var finalNotice = aiSummaryStatus == "Unavailable"
            ? (retryNotice ?? defaultNotice)
            : null;

        var courseCertificateCode = await GetValidCertificateCodeAsync(attempt.UserId, attempt.Quiz.CourseId, cancellationToken);

        var detail = MapAttemptDetailResponse(
            attempt,
            attempt.Quiz.CourseId,
            attempt.Quiz.LessonId,
            attempt.Quiz.Course.Title,
            isAdmin,
            config.ResultDisplayPolicy,
            aiSummaryStatus,
            finalNotice,
            courseCertificateCode,
            newlyIssuedCertificateCode: null);

        return QuizServiceResult<QuizAttemptDetailResponse>.Ok(detail);
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private async Task<string?> ValidateQuizUpsertAsync(
        AdminUpsertQuizRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Title))
        {
            return "Vui lòng nhập tên bài kiểm tra.";
        }

        if (NormalizeQuizStatus(request.Status) is null)
        {
            return "Trạng thái bài kiểm tra không hợp lệ (Draft, Published, Archived).";
        }

        if (!ExamAssessmentTypes.IsValid(request.AssessmentType))
        {
            return "Loại đợt đánh giá không hợp lệ (Placement, Midterm, Final, Practice).";
        }

        if (!ExamResultDisplayPolicies.IsValid(request.ResultDisplayPolicy))
        {
            return "Chính sách hiển thị kết quả không hợp lệ (FullWithAI, ScoreAndAnswers, ScoreOnly).";
        }

        var openAt = NormalizeUtcNullable(request.OpenAt);
        var closeAt = NormalizeUtcNullable(request.CloseAt);
        if (openAt.HasValue && closeAt.HasValue && closeAt.Value <= openAt.Value)
        {
            return "Thời điểm đóng đợt thi phải lớn hơn thời điểm mở đợt thi.";
        }

        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == request.CourseId, cancellationToken);
        if (!courseExists)
        {
            return "Khóa học được chọn không tồn tại.";
        }

        if (request.SectionId.HasValue)
        {
            var sectionMatchesCourse = await _dbContext.CourseSections
                .AsNoTracking()
                .AnyAsync(
                    s => s.SectionId == request.SectionId.Value && s.CourseId == request.CourseId,
                    cancellationToken);

            if (!sectionMatchesCourse)
            {
                return "Chương học được chọn không thuộc khóa học này.";
            }
        }

        if (request.LessonId.HasValue)
        {
            var lesson = await _dbContext.Lessons
                .AsNoTracking()
                .Where(l => l.LessonId == request.LessonId.Value)
                .Select(l => new { l.LessonId, l.SectionId, l.Section.CourseId })
                .FirstOrDefaultAsync(cancellationToken);

            if (lesson is null || lesson.CourseId != request.CourseId)
            {
                return "Bài học được chọn không thuộc khóa học này.";
            }

            if (request.SectionId.HasValue && lesson.SectionId != request.SectionId.Value)
            {
                return "Bài học được chọn không thuộc chương học đã chọn.";
            }
        }

        return null;
    }

    private async Task<int?> ResolveEffectiveSectionIdAsync(
        int? requestedSectionId,
        int? requestedLessonId,
        CancellationToken cancellationToken)
    {
        if (requestedLessonId.HasValue && requestedLessonId.Value > 0)
        {
            var lessonSectionId = await _dbContext.Lessons
                .AsNoTracking()
                .Where(l => l.LessonId == requestedLessonId.Value)
                .Select(l => (int?)l.SectionId)
                .FirstOrDefaultAsync(cancellationToken);

            if (lessonSectionId.HasValue)
            {
                return lessonSectionId.Value;
            }
        }

        return requestedSectionId.HasValue && requestedSectionId.Value > 0
            ? requestedSectionId.Value
            : null;
    }

    private static (int? SectionId, string? SectionTitle) ResolveSectionInfo(
        Quiz quiz,
        ExamSessionConfig config,
        IReadOnlyDictionary<int, (int CourseId, string Title)> sectionTitleMap)
    {
        if (config.SectionId.HasValue &&
            config.SectionId.Value > 0 &&
            sectionTitleMap.TryGetValue(config.SectionId.Value, out var configuredSec) &&
            configuredSec.CourseId == quiz.CourseId)
        {
            return (config.SectionId.Value, configuredSec.Title);
        }

        if (quiz.Lesson is not null)
        {
            return (quiz.Lesson.SectionId, quiz.Lesson.Section?.Title);
        }

        return (null, null);
    }

    private async Task<bool> HasCourseAccessAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken)
    {
        if (isAdmin)
        {
            return true;
        }

        var utcNow = DateTime.UtcNow;
        return await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.UserId == userId &&
                     e.CourseId == courseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);
    }

    private static void GradeAttemptInMemory(
        QuizAttempt attempt,
        IReadOnlyDictionary<int, string?> selectedByQuestion,
        DateTime submittedAt)
    {
        decimal totalScore = 0m;
        decimal maxScore = 0m;

        foreach (var ans in attempt.AttemptAnswers)
        {
            selectedByQuestion.TryGetValue(ans.QuestionId, out var selected);
            var normalizedSelected = QuestionOptionsHelper.NormalizeAnswerKey(selected);
            var normalizedCorrect = QuestionOptionsHelper.NormalizeAnswerKey(ans.CorrectAnswerSnapshot);

            ans.SelectedAnswer = normalizedSelected;
            ans.IsCorrect = normalizedSelected is not null &&
                            normalizedCorrect is not null &&
                            string.Equals(normalizedSelected, normalizedCorrect, StringComparison.OrdinalIgnoreCase);
            ans.AwardedScore = ans.IsCorrect ? ans.QuestionScoreSnapshot : 0m;
            ans.AIExplanationStatus = ans.IsCorrect ? "NotRequired" : "Pending";

            totalScore += ans.AwardedScore;
            maxScore += ans.QuestionScoreSnapshot;
        }

        var scorePercent = maxScore > 0m
            ? Math.Round((totalScore / maxScore) * 100m, 2)
            : 0m;

        attempt.TotalScore = Math.Round(totalScore, 2);
        attempt.MaxScore = Math.Round(maxScore, 2);
        attempt.ScorePercent = scorePercent;
        attempt.ResultStatus = scorePercent >= attempt.PassScoreSnapshot ? "Passed" : "Failed";
        attempt.Status = "Submitted";
        attempt.SubmittedAt = submittedAt;
    }

    private static string? NormalizeQuizStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
        {
            return null;
        }

        return ValidQuizStatuses.FirstOrDefault(s => string.Equals(s, status.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    private async Task<bool> HasAnyAttemptsAsync(int quizId, CancellationToken cancellationToken)
    {
        return await _dbContext.QuizAttempts
            .AsNoTracking()
            .AnyAsync(a => a.QuizId == quizId, cancellationToken);
    }

    private static DateTime? NormalizeUtcNullable(DateTime? value)
    {
        if (!value.HasValue) return null;
        return value.Value.Kind switch
        {
            DateTimeKind.Utc => value.Value,
            DateTimeKind.Local => value.Value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value.Value, DateTimeKind.Utc)
        };
    }

    private static string ResolveDisplayPolicyFromRequest(AdminUpsertQuizRequest request)
    {
        if (!string.IsNullOrWhiteSpace(request.ResultDisplayPolicy))
        {
            return ExamResultDisplayPolicies.Normalize(request.ResultDisplayPolicy);
        }

        return request.ShowAnswersAfterSubmit
            ? ExamResultDisplayPolicies.FullWithAI
            : ExamResultDisplayPolicies.ScoreOnly;
    }

    private static string EscapeCsvField(string? value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        var escaped = value.Replace("\"", "\"\"");
        return escaped.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? $"\"{escaped}\"" : escaped;
    }

    private static (bool CanStart, string? BlockReason, int? RemainingAttempts) EvaluateStudentStartEligibility(
        string quizStatus,
        int questionCount,
        ExamSessionConfig config,
        string sessionState,
        int attemptsUsed,
        bool hasInProgress,
        bool isAdmin,
        DateTime utcNow)
    {
        int? remaining = config.MaxAttempts > 0
            ? Math.Max(0, config.MaxAttempts - attemptsUsed)
            : null;

        if (questionCount <= 0)
        {
            return (false, "Đợt đánh giá này chưa có câu hỏi nào.", remaining);
        }

        if (isAdmin)
        {
            return (true, null, remaining);
        }

        if (string.Equals(quizStatus, "Draft", StringComparison.OrdinalIgnoreCase))
        {
            return (false, "Đợt đánh giá đang ở trạng thái Bản nháp và chưa được mở thi.", remaining);
        }

        if (string.Equals(quizStatus, "Archived", StringComparison.OrdinalIgnoreCase) ||
            sessionState == ExamSessionStates.Closed)
        {
            var closedNote = config.CloseAt.HasValue
                ? $" (đã đóng lúc {DateTime.SpecifyKind(config.CloseAt.Value, DateTimeKind.Utc).AddHours(7):dd/MM/yyyy HH:mm})"
                : string.Empty;
            return (false, $"Đợt đánh giá đã kết thúc{closedNote}. Bạn vẫn có thể xem lại các lượt đã nộp.", remaining);
        }

        if (sessionState == ExamSessionStates.Upcoming ||
            (config.OpenAt.HasValue && utcNow < config.OpenAt.Value))
        {
            var openText = config.OpenAt.HasValue
                ? DateTime.SpecifyKind(config.OpenAt.Value, DateTimeKind.Utc).AddHours(7).ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)
                : "";
            return (false, $"Đợt đánh giá chưa tới thời gian mở thi (mở lúc {openText}).", remaining);
        }

        if (!hasInProgress && config.MaxAttempts > 0 && attemptsUsed >= config.MaxAttempts)
        {
            return (false, $"Bạn đã sử dụng hết {attemptsUsed}/{config.MaxAttempts} lượt dự thi cho đợt đánh giá này.", 0);
        }

        return (true, null, remaining);
    }

    private static AdminQuizListItemResponse MapQuizListItem(
        Quiz q,
        ExamSessionConfig config,
        string sessionState,
        int? resolvedSectionId = null,
        string? resolvedSectionTitle = null)
    {
        var submitted = q.QuizAttempts.Where(a => a.Status == "Submitted").ToList();
        var groupedStudents = submitted.GroupBy(a => a.UserId).ToList();
        var participatedCount = groupedStudents.Count;
        var passedStudentCount = groupedStudents.Count(g =>
            g.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase)));
        var passRate = participatedCount > 0
            ? Math.Round((decimal)passedStudentCount * 100m / participatedCount, 1)
            : 0m;
        decimal? avgScore = participatedCount > 0
            ? Math.Round(groupedStudents.Average(g => g.Max(a => a.ScorePercent)), 1)
            : null;

        return new AdminQuizListItemResponse
        {
            QuizId = q.QuizId,
            CourseId = q.CourseId,
            CourseTitle = q.Course?.Title ?? string.Empty,
            SectionId = resolvedSectionId ?? q.Lesson?.SectionId ?? config.SectionId,
            SectionTitle = resolvedSectionTitle ?? q.Lesson?.Section?.Title,
            SourceSectionIds = config.SourceSectionIds?.ToList() ?? [],
            LessonId = q.LessonId,
            LessonTitle = q.Lesson?.Title,
            Title = q.Title,
            Description = q.Description,
            DurationMinutes = q.DurationMinutes,
            PassScore = q.PassScore,
            IsRequiredForCertificate = q.IsRequiredForCertificate,
            ShowAnswersAfterSubmit = q.ShowAnswersAfterSubmit,
            Status = q.Status,
            QuestionCount = q.QuizQuestions.Count,
            TotalScore = q.QuizQuestions.Sum(qq => qq.Score),
            AttemptCount = submitted.Count,
            ParticipatedStudentCount = participatedCount,
            PassedStudentCount = passedStudentCount,
            PassRatePercent = passRate,
            AverageScorePercent = avgScore,
            AssessmentType = config.AssessmentType,
            OpenAt = config.OpenAt,
            CloseAt = config.CloseAt,
            MaxAttempts = config.MaxAttempts,
            ShuffleQuestions = config.ShuffleQuestions,
            ResultDisplayPolicy = config.ResultDisplayPolicy,
            SessionState = sessionState,
            CreatedAt = q.CreatedAt,
            UpdatedAt = q.UpdatedAt
        };
    }

    private static AdminQuizDetailResponse MapQuizDetail(
        Quiz q,
        ExamSessionConfig config,
        string sessionState,
        int? resolvedSectionId = null,
        string? resolvedSectionTitle = null)
    {
        var summary = MapQuizListItem(q, config, sessionState, resolvedSectionId, resolvedSectionTitle);
        return new AdminQuizDetailResponse
        {
            QuizId = summary.QuizId,
            CourseId = summary.CourseId,
            CourseTitle = summary.CourseTitle,
            SectionId = summary.SectionId,
            SectionTitle = summary.SectionTitle,
            SourceSectionIds = summary.SourceSectionIds,
            LessonId = summary.LessonId,
            LessonTitle = summary.LessonTitle,
            Title = summary.Title,
            Description = summary.Description,
            DurationMinutes = summary.DurationMinutes,
            PassScore = summary.PassScore,
            IsRequiredForCertificate = summary.IsRequiredForCertificate,
            ShowAnswersAfterSubmit = summary.ShowAnswersAfterSubmit,
            Status = summary.Status,
            QuestionCount = summary.QuestionCount,
            TotalScore = summary.TotalScore,
            AttemptCount = summary.AttemptCount,
            ParticipatedStudentCount = summary.ParticipatedStudentCount,
            PassedStudentCount = summary.PassedStudentCount,
            PassRatePercent = summary.PassRatePercent,
            AverageScorePercent = summary.AverageScorePercent,
            AssessmentType = summary.AssessmentType,
            OpenAt = summary.OpenAt,
            CloseAt = summary.CloseAt,
            MaxAttempts = summary.MaxAttempts,
            ShuffleQuestions = summary.ShuffleQuestions,
            ResultDisplayPolicy = summary.ResultDisplayPolicy,
            SessionState = summary.SessionState,
            CreatedAt = summary.CreatedAt,
            UpdatedAt = summary.UpdatedAt,
            Questions = q.QuizQuestions
                .OrderBy(qq => qq.SortOrder)
                .ThenBy(qq => qq.QuestionId)
                .Select(qq => new AdminQuizQuestionItemResponse
                {
                    QuestionId = qq.QuestionId,
                    Topic = qq.Question.Topic,
                    Content = qq.Question.Content,
                    Options = QuestionOptionsHelper.ParseOptions(qq.Question.OptionsJson),
                    CorrectAnswer = qq.Question.CorrectAnswer,
                    Explanation = qq.Question.Explanation,
                    SourceType = qq.Question.SourceType,
                    QuestionStatus = qq.Question.Status,
                    Score = qq.Score,
                    SortOrder = qq.SortOrder
                })
                .ToList()
        };
    }

    private async Task<string?> GetValidCertificateCodeAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken)
    {
        return await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.UserId == userId && c.CourseId == courseId && c.Status == "Valid")
            .OrderByDescending(c => c.IssuedAt)
            .Select(c => c.CertificateCode)
            .FirstOrDefaultAsync(cancellationToken);
    }

    private async Task<(string SummaryStatus, string? Notice)> PopulateAiExplanationsAsync(
        QuizAttempt attempt,
        List<AttemptAnswer> targetWrongAnswers,
        int userId,
        CancellationToken cancellationToken)
    {
        if (targetWrongAnswers.Count == 0)
        {
            return ("NotRequired", null);
        }

        string aiSummaryStatus = "Unavailable";
        string? aiNotice = null;

        try
        {
            var questionIds = targetWrongAnswers.Select(w => w.QuestionId).Distinct().ToList();
            var questionMetaMap = await _dbContext.Questions
                .AsNoTracking()
                .Where(q => questionIds.Contains(q.QuestionId))
                .Select(q => new
                {
                    q.QuestionId,
                    q.Topic,
                    LessonTitle = q.SourceLesson != null ? q.SourceLesson.Title : null,
                    LessonObjectives = q.SourceLesson != null ? q.SourceLesson.Objectives : null
                })
                .ToDictionaryAsync(x => x.QuestionId, cancellationToken);

            var courseContext = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => q.QuizId == attempt.QuizId)
                .Select(q => new
                {
                    CourseTitle = q.Course.Title,
                    CourseLevel = q.Course.Level,
                    LessonTitle = q.Lesson != null ? q.Lesson.Title : null,
                    LessonObjectives = q.Lesson != null ? q.Lesson.Objectives : null
                })
                .FirstOrDefaultAsync(cancellationToken);

            var aiInput = new GeminiExplainWrongAnswersInput
            {
                AttemptId = attempt.AttemptId,
                StudentUserId = userId,
                WrongAnswers = targetWrongAnswers.Select(w =>
                {
                    questionMetaMap.TryGetValue(w.QuestionId, out var qMeta);
                    return new WrongAnswerForAIInput
                    {
                        QuestionId = w.QuestionId,
                        Topic = qMeta?.Topic,
                        CourseTitle = courseContext?.CourseTitle,
                        CourseLevel = courseContext?.CourseLevel,
                        LessonTitle = qMeta?.LessonTitle ?? courseContext?.LessonTitle,
                        LessonObjectives = qMeta?.LessonObjectives ?? courseContext?.LessonObjectives,
                        QuestionContent = w.QuestionContentSnapshot,
                        Options = QuestionOptionsHelper.ParseOptions(w.OptionsJsonSnapshot),
                        SelectedAnswer = w.SelectedAnswer,
                        CorrectAnswer = w.CorrectAnswerSnapshot,
                        ReferenceExplanation = w.ExplanationSnapshot
                    };
                }).ToList()
            };

            var aiResult = await _geminiAIService.ExplainWrongAnswersAsync(aiInput, cancellationToken);

            if (aiResult.Succeeded && aiResult.ExplanationsByQuestionId.Count > 0)
            {
                var explainedCount = 0;
                foreach (var wrong in targetWrongAnswers)
                {
                    if (aiResult.ExplanationsByQuestionId.TryGetValue(wrong.QuestionId, out var aiText) &&
                        !string.IsNullOrWhiteSpace(aiText))
                    {
                        wrong.AIExplanation = aiText.Trim();
                        wrong.AIExplanationStatus = "Success";
                        explainedCount++;
                    }
                    else
                    {
                        wrong.AIExplanationStatus = "Unavailable";
                    }
                }

                if (explainedCount == targetWrongAnswers.Count)
                {
                    aiSummaryStatus = "Success";
                    aiNotice = null;
                }
                else
                {
                    aiSummaryStatus = "Unavailable";
                    aiNotice = aiResult.Notice ?? "Một số câu làm sai chưa nhận được lời giải thích từ English Lab AI. Bạn có thể bấm Tạo lại giải thích AI.";
                }
            }
            else
            {
                aiSummaryStatus = "Unavailable";
                aiNotice = string.IsNullOrWhiteSpace(aiResult.Notice)
                    ? "Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng."
                    : aiResult.Notice;

                foreach (var wrong in targetWrongAnswers)
                {
                    wrong.AIExplanationStatus = "Unavailable";
                }
            }

            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallback an toàn khi gọi Gemini giải thích lỗi sai cho AttemptId={AttemptId}", attempt.AttemptId);
            aiSummaryStatus = "Unavailable";
            aiNotice = "Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng.";

            foreach (var wrong in targetWrongAnswers)
            {
                wrong.AIExplanationStatus = "Unavailable";
            }

            try
            {
                await _dbContext.SaveChangesAsync(CancellationToken.None);
            }
            catch
            {
                // Không làm lỗi response chấm điểm/truy vấn
            }
        }

        return (aiSummaryStatus, aiNotice);
    }

    private static (string SummaryStatus, string? Notice) EvaluateAiSummary(
        IEnumerable<AttemptAnswer> answers)
    {
        var wrongAnswers = answers.Where(a => !a.IsCorrect).ToList();
        if (wrongAnswers.Count == 0)
        {
            return ("NotRequired", null);
        }

        var missingCount = wrongAnswers.Count(w => string.IsNullOrWhiteSpace(w.AIExplanation));
        if (missingCount == 0)
        {
            return ("Success", null);
        }

        return (
            "Unavailable",
            "Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng.");
    }

    private static StartQuizAttemptResponse MapStartAttemptResponse(
        QuizAttempt attempt,
        int courseId,
        int? lessonId,
        string courseTitle,
        string? description,
        IReadOnlyDictionary<int, string> topicByQuestionId)
    {
        var orderedQuestions = attempt.AttemptAnswers
            .OrderBy(a => a.SortOrderSnapshot)
            .ThenBy(a => a.AnswerId)
            .Select(a => new StartQuizQuestionItemResponse
            {
                QuestionId = a.QuestionId,
                SortOrder = a.SortOrderSnapshot,
                Score = a.QuestionScoreSnapshot,
                Topic = topicByQuestionId.TryGetValue(a.QuestionId, out var topic) ? topic : string.Empty,
                Content = a.QuestionContentSnapshot,
                Options = QuestionOptionsHelper.ParseOptions(a.OptionsJsonSnapshot),
                SelectedAnswer = a.SelectedAnswer
            })
            .ToList();

        return new StartQuizAttemptResponse
        {
            AttemptId = attempt.AttemptId,
            QuizId = attempt.QuizId,
            CourseId = courseId,
            LessonId = lessonId,
            CourseTitle = courseTitle,
            QuizTitle = attempt.QuizTitleSnapshot,
            Description = description,
            DurationMinutes = attempt.DurationMinutesSnapshot,
            PassScore = attempt.PassScoreSnapshot,
            TotalQuestions = orderedQuestions.Count,
            StartedAt = attempt.StartedAt,
            ExpiresAt = attempt.DurationMinutesSnapshot.HasValue
                ? attempt.StartedAt.AddMinutes(attempt.DurationMinutesSnapshot.Value)
                : null,
            // TUYỆT ĐỐI KHÔNG gửi CorrectAnswerSnapshot hoặc ExplanationSnapshot về Client
            Questions = orderedQuestions
        };
    }

    private static QuizAttemptDetailResponse MapAttemptDetailResponse(
        QuizAttempt attempt,
        int courseId,
        int? lessonId,
        string courseTitle,
        bool isAdmin,
        string resultDisplayPolicy,
        string aiSummaryStatus,
        string? aiNotice,
        string? courseCertificateCode,
        string? newlyIssuedCertificateCode)
    {
        var normalizedPolicy = ExamResultDisplayPolicies.Normalize(resultDisplayPolicy);
        var isScoreOnly = !isAdmin &&
                          (string.Equals(normalizedPolicy, ExamResultDisplayPolicies.ScoreOnly, StringComparison.OrdinalIgnoreCase) ||
                           !attempt.ShowAnswersAfterSubmitSnapshot);
        var includeAi = isAdmin ||
                        string.Equals(normalizedPolicy, ExamResultDisplayPolicies.FullWithAI, StringComparison.OrdinalIgnoreCase);

        var orderedAnswers = attempt.AttemptAnswers
            .OrderBy(a => a.SortOrderSnapshot)
            .ThenBy(a => a.AnswerId)
            .ToList();

        var isPassed = string.Equals(attempt.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase);
        var correctCount = orderedAnswers.Count(a => a.IsCorrect);
        var wrongCount = orderedAnswers.Count(a => !a.IsCorrect);
        var unansweredCount = orderedAnswers.Count(a => string.IsNullOrWhiteSpace(a.SelectedAnswer));
        var hasMissingAiExplanations = includeAi && orderedAnswers.Any(a => !a.IsCorrect && string.IsNullOrWhiteSpace(a.AIExplanation));

        var effectiveAiStatus = includeAi ? aiSummaryStatus : "NotRequired";
        var effectiveAiNotice = includeAi ? aiNotice : null;

        return new QuizAttemptDetailResponse
        {
            AttemptId = attempt.AttemptId,
            QuizId = attempt.QuizId,
            CourseId = courseId,
            LessonId = lessonId,
            CourseTitle = courseTitle,
            QuizTitle = attempt.QuizTitleSnapshot,
            DurationMinutes = attempt.DurationMinutesSnapshot,
            PassScore = attempt.PassScoreSnapshot,
            ShowAnswersAfterSubmit = !isScoreOnly,
            ResultDisplayPolicy = isAdmin ? ExamResultDisplayPolicies.FullWithAI : normalizedPolicy,
            Status = attempt.Status,
            StartedAt = attempt.StartedAt,
            SubmittedAt = attempt.SubmittedAt,
            TotalScore = attempt.TotalScore,
            MaxScore = attempt.MaxScore,
            ScorePercent = attempt.ScorePercent,
            IsPassed = isPassed,
            ResultStatus = attempt.ResultStatus ?? (isPassed ? "Passed" : "Failed"),
            CorrectCount = correctCount,
            WrongCount = wrongCount,
            UnansweredCount = unansweredCount,
            TotalQuestions = orderedAnswers.Count,
            AIExplanationSummaryStatus = effectiveAiStatus,
            HasMissingAiExplanations = hasMissingAiExplanations,
            AINotice = effectiveAiNotice,
            CourseCertificateCode = courseCertificateCode,
            NewlyIssuedCertificateCode = newlyIssuedCertificateCode,
            Answers = isScoreOnly
                ? new List<AttemptAnswerDetailResponse>()
                : orderedAnswers.Select(a => new AttemptAnswerDetailResponse
                {
                    AnswerId = a.AnswerId,
                    QuestionId = a.QuestionId,
                    SortOrder = a.SortOrderSnapshot,
                    QuestionScore = a.QuestionScoreSnapshot,
                    Content = a.QuestionContentSnapshot,
                    Options = QuestionOptionsHelper.ParseOptions(a.OptionsJsonSnapshot),
                    SelectedAnswer = a.SelectedAnswer,
                    IsCorrect = a.IsCorrect,
                    AwardedScore = a.AwardedScore,
                    CorrectAnswer = a.CorrectAnswerSnapshot,
                    ReferenceExplanation = a.ExplanationSnapshot,
                    AIExplanation = includeAi ? a.AIExplanation : null,
                    AIExplanationStatus = includeAi ? a.AIExplanationStatus : "NotRequired"
                }).ToList()
        };
    }
}
