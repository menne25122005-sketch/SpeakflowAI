using EnglishLabAI.Common;
using EnglishLabAI.Data;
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
    private readonly ILogger<QuizService> _logger;

    public QuizService(
        ApplicationDbContext dbContext,
        IGeminiAIService geminiAIService,
        ICertificateService certificateService,
        IAuditLogService auditLogService,
        ITransactionExecutor transactionExecutor,
        ILogger<QuizService> logger)
    {
        _dbContext = dbContext;
        _geminiAIService = geminiAIService;
        _certificateService = certificateService;
        _auditLogService = auditLogService;
        _transactionExecutor = transactionExecutor;
        _logger = logger;
    }

    // =========================================================================
    // ADMIN - QUIZ MANAGEMENT
    // =========================================================================

    public async Task<List<AdminQuizListItemResponse>> GetQuizzesForAdminAsync(
        int? courseId,
        int? lessonId,
        string? status,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Course)
            .Include(q => q.Lesson)
            .Include(q => q.QuizQuestions)
            .Include(q => q.QuizAttempts)
            .AsQueryable();

        if (courseId.HasValue)
        {
            query = query.Where(q => q.CourseId == courseId.Value);
        }

        if (lessonId.HasValue)
        {
            query = query.Where(q => q.LessonId == lessonId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim();
            query = query.Where(q => q.Status == normalizedStatus);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(q =>
                EF.Functions.ILike(q.Title, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (q.Description != null && EF.Functions.ILike(q.Description, pattern, PostgreSqlSearchHelper.EscapeChar)) ||
                EF.Functions.ILike(q.Course.Title, pattern, PostgreSqlSearchHelper.EscapeChar));
        }

        var entities = await query
            .OrderByDescending(q => q.CreatedAt)
            .ThenByDescending(q => q.QuizId)
            .ToListAsync(cancellationToken);

        return entities.Select(MapQuizListItem).ToList();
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
            .Include(q => q.QuizAttempts)
            .Include(q => q.QuizQuestions)
                .ThenInclude(qq => qq.Question)
            .FirstOrDefaultAsync(q => q.QuizId == quizId, cancellationToken);

        if (quiz is null)
        {
            return null;
        }

        return MapQuizDetail(quiz);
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

        var quiz = new Quiz
        {
            CourseId = request.CourseId,
            LessonId = request.LessonId,
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            DurationMinutes = request.DurationMinutes,
            PassScore = Math.Round(request.PassScore, 2),
            IsRequiredForCertificate = request.IsRequiredForCertificate,
            ShowAnswersAfterSubmit = request.ShowAnswersAfterSubmit,
            Status = normalizedStatus,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Quizzes.Add(quiz);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CreateQuiz",
            "Quiz",
            quiz.QuizId,
            new { quiz.CourseId, quiz.LessonId, quiz.Title, quiz.Status },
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
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy bài kiểm tra.");
        }

        var validationError = await ValidateQuizUpsertAsync(request, cancellationToken);
        if (validationError is not null)
        {
            return QuizServiceResult<AdminQuizDetailResponse>.BadRequest(validationError);
        }

        var normalizedStatus = NormalizeQuizStatus(request.Status)!;

        quiz.CourseId = request.CourseId;
        quiz.LessonId = request.LessonId;
        quiz.Title = request.Title.Trim();
        quiz.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        quiz.DurationMinutes = request.DurationMinutes;
        quiz.PassScore = Math.Round(request.PassScore, 2);
        quiz.IsRequiredForCertificate = request.IsRequiredForCertificate;
        quiz.ShowAnswersAfterSubmit = request.ShowAnswersAfterSubmit;
        quiz.Status = normalizedStatus;
        quiz.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "UpdateQuiz",
            "Quiz",
            quiz.QuizId,
            new { quiz.CourseId, quiz.LessonId, quiz.Title, quiz.Status },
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

        var hasAttempts = await _dbContext.QuizAttempts
            .AsNoTracking()
            .AnyAsync(a => a.QuizId == quizId, cancellationToken);

        if (hasAttempts)
        {
            quiz.Status = "Archived";
            quiz.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);

            await _auditLogService.LogAsync(
                adminId,
                "ArchiveQuiz",
                "Quiz",
                quizId,
                new { Reason = "HasAttempts" },
                cancellationToken);

            return QuizServiceResult<string>.Ok("Bài kiểm tra đã có lượt làm bài của học viên nên được chuyển sang trạng thái Lưu trữ (Archived).");
        }

        _dbContext.Quizzes.Remove(quiz);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "DeleteQuiz",
            "Quiz",
            quizId,
            null,
            cancellationToken);

        return QuizServiceResult<string>.Ok("Đã xóa vĩnh viễn bài kiểm tra.");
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
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy bài kiểm tra.");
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
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Không tìm thấy bài kiểm tra.");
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
            return QuizServiceResult<AdminQuizDetailResponse>.NotFound("Câu hỏi không nằm trong bài kiểm tra này.");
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

            return new StudentCourseQuizItemResponse
            {
                QuizId = q.QuizId,
                CourseId = q.CourseId,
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
                InProgressAttemptId = inProgress?.AttemptId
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

        if (quiz is null || (!isAdmin && quiz.Status != "Published"))
        {
            return QuizServiceResult<StartQuizAttemptResponse>.NotFound("Không tìm thấy bài kiểm tra khả dụng.");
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

        var utcNow = DateTime.UtcNow;

        // Kiểm tra xem có lượt đang làm dở (InProgress) còn hiệu lực không
        var existingInProgress = await _dbContext.QuizAttempts
            .Include(a => a.AttemptAnswers)
            .Where(a => a.UserId == userId && a.QuizId == quizId && a.Status == "InProgress")
            .OrderByDescending(a => a.StartedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (existingInProgress is not null)
        {
            var isExpired = existingInProgress.DurationMinutesSnapshot.HasValue &&
                            existingInProgress.StartedAt.AddMinutes(existingInProgress.DurationMinutesSnapshot.Value) <= utcNow;

            if (!isExpired && existingInProgress.AttemptAnswers.Count > 0)
            {
                return QuizServiceResult<StartQuizAttemptResponse>.Ok(
                    MapStartAttemptResponse(existingInProgress, quiz.CourseId, quiz.Course.Title, quiz.Description));
            }

            // Nếu phiên cũ đã quá thời gian làm bài -> tự chốt Submitted để tạo phiên mới sạch
            if (isExpired)
            {
                GradeAttemptInMemory(existingInProgress, new Dictionary<int, string?>(), utcNow);
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
        }

        var createdAttempt = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var attempt = new QuizAttempt
            {
                UserId = userId,
                QuizId = quiz.QuizId,
                QuizTitleSnapshot = quiz.Title,
                DurationMinutesSnapshot = quiz.DurationMinutes,
                PassScoreSnapshot = quiz.PassScore,
                ShowAnswersAfterSubmitSnapshot = quiz.ShowAnswersAfterSubmit,
                Status = "InProgress",
                StartedAt = utcNow,
                TotalScore = 0m,
                MaxScore = orderedQuestions.Sum(qq => qq.Score),
                ScorePercent = 0m
            };

            _dbContext.QuizAttempts.Add(attempt);
            await _dbContext.SaveChangesAsync(ct);

            var sortIdx = 1;
            foreach (var qq in orderedQuestions)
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
            MapStartAttemptResponse(createdAttempt, quiz.CourseId, quiz.Course.Title, quiz.Description));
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

        var selectedByQuestion = new Dictionary<int, string?>();
        if (request.Answers is not null)
        {
            foreach (var item in request.Answers)
            {
                selectedByQuestion[item.QuestionId] = QuestionOptionsHelper.NormalizeAnswerKey(item.SelectedAnswer);
            }
        }

        var utcNow = DateTime.UtcNow;

        // 1. Chấm điểm trên Server và lưu ngay vào SQL Server (đảm bảo bài nộp KHÔNG BAO GIỜ mất dù AI lỗi)
        GradeAttemptInMemory(attempt, selectedByQuestion, utcNow);
        await _dbContext.SaveChangesAsync(cancellationToken);

        // Tự động xét cấp chứng chỉ nếu học viên đạt bài kiểm tra (M6.2)
        if (string.Equals(attempt.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase))
        {
            await _certificateService.TryAutoIssueCertificateAsync(userId, quiz.CourseId, cancellationToken);
        }

        // 2. Gọi Google Gemini AI giải thích các câu làm sai (bắt buộc try/catch fallback)
        var wrongAnswers = attempt.AttemptAnswers
            .Where(a => !a.IsCorrect)
            .OrderBy(a => a.SortOrderSnapshot)
            .ToList();

        string aiSummaryStatus = "NotRequired";
        string? aiNotice = null;

        if (wrongAnswers.Count > 0)
        {
            try
            {
                var aiInput = new GeminiExplainWrongAnswersInput
                {
                    AttemptId = attempt.AttemptId,
                    StudentUserId = userId,
                    WrongAnswers = wrongAnswers.Select(w => new WrongAnswerForAIInput
                    {
                        QuestionId = w.QuestionId,
                        QuestionContent = w.QuestionContentSnapshot,
                        Options = QuestionOptionsHelper.ParseOptions(w.OptionsJsonSnapshot),
                        SelectedAnswer = w.SelectedAnswer,
                        CorrectAnswer = w.CorrectAnswerSnapshot,
                        ReferenceExplanation = w.ExplanationSnapshot
                    }).ToList()
                };

                var aiResult = await _geminiAIService.ExplainWrongAnswersAsync(aiInput, cancellationToken);
                aiSummaryStatus = aiResult.Status;
                aiNotice = aiResult.Notice;

                if (aiResult.Succeeded && aiResult.ExplanationsByQuestionId.Count > 0)
                {
                    foreach (var wrong in wrongAnswers)
                    {
                        if (aiResult.ExplanationsByQuestionId.TryGetValue(wrong.QuestionId, out var aiText) &&
                            !string.IsNullOrWhiteSpace(aiText))
                        {
                            wrong.AIExplanation = aiText.Trim();
                            wrong.AIExplanationStatus = "Success";
                        }
                        else
                        {
                            wrong.AIExplanationStatus = "Unavailable";
                        }
                    }
                }
                else
                {
                    var fallbackStatus = string.IsNullOrWhiteSpace(aiResult.Status) ? "Unavailable" : aiResult.Status;
                    foreach (var wrong in wrongAnswers)
                    {
                        wrong.AIExplanationStatus = fallbackStatus;
                    }
                }

                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Fallback an toàn khi gọi Gemini giải thích lỗi sai cho AttemptId={AttemptId}", attempt.AttemptId);
                aiSummaryStatus = "Unavailable";
                aiNotice = "Giải thích lỗi sai từ English Lab AI tạm thời chưa khả dụng. Điểm số và đáp án của bạn đã được lưu thành công.";
                foreach (var wrong in wrongAnswers)
                {
                    wrong.AIExplanationStatus = "Unavailable";
                }

                try
                {
                    await _dbContext.SaveChangesAsync(CancellationToken.None);
                }
                catch
                {
                    // Không làm lỗi response nộp bài
                }
            }
        }

        var response = MapAttemptDetailResponse(attempt, quiz.CourseId, quiz.Course.Title, isAdmin, aiSummaryStatus, aiNotice);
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

        if (!string.Equals(attempt.Status, "Submitted", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<QuizAttemptDetailResponse>.BadRequest(
                "Lượt làm bài này chưa được nộp nên chưa có bảng kết quả chi tiết.");
        }

        var wrongAnswers = attempt.AttemptAnswers.Where(a => !a.IsCorrect).ToList();
        string aiSummaryStatus;
        string? aiNotice = null;
        if (wrongAnswers.Count == 0)
        {
            aiSummaryStatus = "NotRequired";
        }
        else if (wrongAnswers.Any(w => w.AIExplanationStatus == "Success"))
        {
            aiSummaryStatus = "Success";
        }
        else
        {
            aiSummaryStatus = wrongAnswers.First().AIExplanationStatus;
            aiNotice = "Giải thích lỗi sai từ English Lab AI chưa khả dụng cho lượt làm bài này.";
        }

        var detail = MapAttemptDetailResponse(
            attempt,
            attempt.Quiz.CourseId,
            attempt.Quiz.Course.Title,
            isAdmin,
            aiSummaryStatus,
            aiNotice);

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

        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == request.CourseId, cancellationToken);
        if (!courseExists)
        {
            return "Khóa học được chọn không tồn tại.";
        }

        if (request.LessonId.HasValue)
        {
            var lessonMatchesCourse = await _dbContext.Lessons
                .AsNoTracking()
                .AnyAsync(
                    l => l.LessonId == request.LessonId.Value && l.Section.CourseId == request.CourseId,
                    cancellationToken);

            if (!lessonMatchesCourse)
            {
                return "Bài học được chọn không thuộc khóa học này.";
            }
        }

        return null;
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

    private static AdminQuizListItemResponse MapQuizListItem(Quiz q)
    {
        return new AdminQuizListItemResponse
        {
            QuizId = q.QuizId,
            CourseId = q.CourseId,
            CourseTitle = q.Course?.Title ?? string.Empty,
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
            AttemptCount = q.QuizAttempts.Count(a => a.Status == "Submitted"),
            CreatedAt = q.CreatedAt,
            UpdatedAt = q.UpdatedAt
        };
    }

    private static AdminQuizDetailResponse MapQuizDetail(Quiz q)
    {
        return new AdminQuizDetailResponse
        {
            QuizId = q.QuizId,
            CourseId = q.CourseId,
            CourseTitle = q.Course?.Title ?? string.Empty,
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
            AttemptCount = q.QuizAttempts.Count(a => a.Status == "Submitted"),
            CreatedAt = q.CreatedAt,
            UpdatedAt = q.UpdatedAt,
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

    private static StartQuizAttemptResponse MapStartAttemptResponse(
        QuizAttempt attempt,
        int courseId,
        string courseTitle,
        string? description)
    {
        return new StartQuizAttemptResponse
        {
            AttemptId = attempt.AttemptId,
            QuizId = attempt.QuizId,
            CourseId = courseId,
            CourseTitle = courseTitle,
            QuizTitle = attempt.QuizTitleSnapshot,
            Description = description,
            DurationMinutes = attempt.DurationMinutesSnapshot,
            PassScore = attempt.PassScoreSnapshot,
            StartedAt = attempt.StartedAt,
            ExpiresAt = attempt.DurationMinutesSnapshot.HasValue
                ? attempt.StartedAt.AddMinutes(attempt.DurationMinutesSnapshot.Value)
                : null,
            // TUYỆT ĐỐI KHÔNG gửi CorrectAnswerSnapshot hoặc ExplanationSnapshot về Client
            Questions = attempt.AttemptAnswers
                .OrderBy(a => a.SortOrderSnapshot)
                .ThenBy(a => a.AnswerId)
                .Select(a => new StartQuizQuestionItemResponse
                {
                    QuestionId = a.QuestionId,
                    SortOrder = a.SortOrderSnapshot,
                    Score = a.QuestionScoreSnapshot,
                    Content = a.QuestionContentSnapshot,
                    Options = QuestionOptionsHelper.ParseOptions(a.OptionsJsonSnapshot),
                    SelectedAnswer = a.SelectedAnswer
                })
                .ToList()
        };
    }

    private static QuizAttemptDetailResponse MapAttemptDetailResponse(
        QuizAttempt attempt,
        int courseId,
        string courseTitle,
        bool isAdmin,
        string aiSummaryStatus,
        string? aiNotice)
    {
        var revealAnswers = attempt.ShowAnswersAfterSubmitSnapshot || isAdmin;
        var orderedAnswers = attempt.AttemptAnswers
            .OrderBy(a => a.SortOrderSnapshot)
            .ThenBy(a => a.AnswerId)
            .ToList();

        return new QuizAttemptDetailResponse
        {
            AttemptId = attempt.AttemptId,
            QuizId = attempt.QuizId,
            CourseId = courseId,
            CourseTitle = courseTitle,
            QuizTitle = attempt.QuizTitleSnapshot,
            DurationMinutes = attempt.DurationMinutesSnapshot,
            PassScore = attempt.PassScoreSnapshot,
            ShowAnswersAfterSubmit = attempt.ShowAnswersAfterSubmitSnapshot,
            Status = attempt.Status,
            StartedAt = attempt.StartedAt,
            SubmittedAt = attempt.SubmittedAt,
            TotalScore = attempt.TotalScore,
            MaxScore = attempt.MaxScore,
            ScorePercent = attempt.ScorePercent,
            ResultStatus = attempt.ResultStatus ?? "Failed",
            CorrectCount = orderedAnswers.Count(a => a.IsCorrect),
            WrongCount = orderedAnswers.Count(a => !a.IsCorrect),
            TotalQuestions = orderedAnswers.Count,
            AIExplanationSummaryStatus = aiSummaryStatus,
            AINotice = aiNotice,
            Answers = orderedAnswers.Select(a => new AttemptAnswerDetailResponse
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
                CorrectAnswer = revealAnswers ? a.CorrectAnswerSnapshot : null,
                ReferenceExplanation = revealAnswers ? a.ExplanationSnapshot : null,
                AIExplanation = revealAnswers ? a.AIExplanation : null,
                AIExplanationStatus = a.AIExplanationStatus
            }).ToList()
        };
    }
}
