using System.Globalization;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class StudentExamService : IStudentExamService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IExamSessionConfigService _examSessionConfigService;
    private readonly IGeminiAIService _geminiAIService;
    private readonly IAcademicEvaluationService _academicEvaluationService;
    private readonly ILogger<StudentExamService> _logger;

    public StudentExamService(
        ApplicationDbContext dbContext,
        IExamSessionConfigService examSessionConfigService,
        IGeminiAIService geminiAIService,
        IAcademicEvaluationService academicEvaluationService,
        ILogger<StudentExamService> logger)
    {
        _dbContext = dbContext;
        _examSessionConfigService = examSessionConfigService;
        _geminiAIService = geminiAIService;
        _academicEvaluationService = academicEvaluationService;
        _logger = logger;
    }

    public async Task<List<StudentExamCourseItemResponse>> GetEnrolledExamCoursesAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var utcNow = DateTime.UtcNow;
        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.Course)
            .Where(e => e.UserId == userId &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        var courses = enrollments
            .GroupBy(e => e.CourseId)
            .Select(g => g.First().Course)
            .ToList();

        if (courses.Count == 0)
        {
            return new List<StudentExamCourseItemResponse>();
        }

        var courseIds = courses.Select(c => c.CourseId).ToList();

        var publishedQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => courseIds.Contains(q.CourseId) && q.Status == "Published")
            .Select(q => new
            {
                q.QuizId,
                q.CourseId,
                q.Status,
                q.IsRequiredForCertificate,
                q.ShowAnswersAfterSubmit
            })
            .ToListAsync(cancellationToken);

        var quizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
        var configs = await _examSessionConfigService.GetManyAsync(
            publishedQuizzes.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
            cancellationToken);

        var submittedAttempts = quizIds.Count == 0
            ? []
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => a.UserId == userId && quizIds.Contains(a.QuizId) && a.Status == "Submitted")
                .Select(a => new { a.QuizId, a.ResultStatus })
                .ToListAsync(cancellationToken);

        var passedQuizIds = submittedAttempts
            .Where(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase))
            .Select(a => a.QuizId)
            .ToHashSet();

        var unresolvedWrongByCourse = await GetUnresolvedWrongCountByCoursesAsync(
            userId,
            courseIds,
            cancellationToken);

        var quizzesByCourse = publishedQuizzes
            .GroupBy(q => q.CourseId)
            .ToDictionary(g => g.Key, g => g.ToList());

        return courses.Select(c =>
        {
            var cQuizzes = quizzesByCourse.GetValueOrDefault(c.CourseId) ?? [];
            var openOfficial = 0;
            var upcomingOfficial = 0;
            var practiceCount = 0;
            var reqTotal = 0;
            var reqPassed = 0;

            foreach (var q in cQuizzes)
            {
                var cfg = configs.TryGetValue(q.QuizId, out var found)
                    ? found
                    : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);
                var state = _examSessionConfigService.ComputeSessionState(q.Status, cfg, utcNow);

                if (string.Equals(cfg.AssessmentType, ExamAssessmentTypes.Practice, StringComparison.OrdinalIgnoreCase))
                {
                    practiceCount++;
                }
                else
                {
                    if (state == ExamSessionStates.Open) openOfficial++;
                    else if (state == ExamSessionStates.Upcoming) upcomingOfficial++;
                }

                if (q.IsRequiredForCertificate)
                {
                    reqTotal++;
                    if (passedQuizIds.Contains(q.QuizId))
                    {
                        reqPassed++;
                    }
                }
            }

            return new StudentExamCourseItemResponse
            {
                CourseId = c.CourseId,
                CourseTitle = c.Title,
                CourseSlug = c.Slug,
                CourseLevel = c.Level,
                OpenExamCount = openOfficial,
                UpcomingExamCount = upcomingOfficial,
                RequiredPassedCount = reqPassed,
                RequiredTotalCount = reqTotal,
                PracticeQuizCount = practiceCount,
                UnresolvedWrongQuestionCount = unresolvedWrongByCourse.GetValueOrDefault(c.CourseId, 0)
            };
        }).ToList();
    }

    public async Task<QuizServiceResult<StudentCourseExamHubResponse>> GetCourseExamHubAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<StudentCourseExamHubResponse>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasActiveCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<StudentCourseExamHubResponse>.Forbidden(
                "Bạn chưa đăng ký khóa học này hoặc quyền truy cập đã bị thu hồi.");
        }

        var utcNow = DateTime.UtcNow;

        var publishedQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Include(q => q.Lesson)
                .ThenInclude(l => l!.Section)
            .Include(q => q.QuizQuestions)
            .Where(q => q.CourseId == courseId && q.Status == "Published")
            .OrderBy(q => q.QuizId)
            .ToListAsync(cancellationToken);

        var courseSectionTitleMap = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.CourseId == courseId)
            .ToDictionaryAsync(s => s.SectionId, s => s.Title, cancellationToken);

        var quizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
        var configs = await _examSessionConfigService.GetManyAsync(
            publishedQuizzes.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
            cancellationToken);

        var userAttempts = quizIds.Count == 0
            ? []
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => a.UserId == userId && quizIds.Contains(a.QuizId))
                .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
                .ThenByDescending(a => a.AttemptId)
                .ToListAsync(cancellationToken);

        var attemptsByQuiz = userAttempts
            .GroupBy(a => a.QuizId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var officialSessions = new List<StudentExamSessionItemResponse>();
        var practiceQuizzes = new List<StudentExamSessionItemResponse>();

        foreach (var q in publishedQuizzes)
        {
            var cfg = configs.TryGetValue(q.QuizId, out var c)
                ? c
                : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);

            var isPractice = string.Equals(cfg.AssessmentType, ExamAssessmentTypes.Practice, StringComparison.OrdinalIgnoreCase);
            // Tôn trọng đúng cấu hình MaxAttempts của Admin cho mọi loại bài (0 = Không giới hạn, > 0 = Giới hạn N lượt)
            var effectiveMaxAttempts = Math.Max(0, cfg.MaxAttempts);
            var state = _examSessionConfigService.ComputeSessionState(q.Status, cfg, utcNow);

            var qAttempts = attemptsByQuiz.GetValueOrDefault(q.QuizId) ?? [];
            var submitted = qAttempts.Where(a => a.Status == "Submitted").ToList();
            var hasInProgress = qAttempts.Any(a => a.Status == "InProgress");
            var latestSubmitted = submitted.FirstOrDefault();

            var (canStart, blockReason, remaining) = EvaluateStartRule(
                q.Status,
                q.QuizQuestions.Count,
                cfg,
                effectiveMaxAttempts,
                state,
                submitted.Count,
                hasInProgress,
                isAdmin,
                utcNow);

            var resolvedSectionId = cfg.SectionId ?? q.Lesson?.SectionId;
            string? resolvedSectionTitle = q.Lesson?.Section?.Title;
            if (resolvedSectionId.HasValue &&
                string.IsNullOrWhiteSpace(resolvedSectionTitle) &&
                courseSectionTitleMap.TryGetValue(resolvedSectionId.Value, out var secTitle))
            {
                resolvedSectionTitle = secTitle;
            }

            var item = new StudentExamSessionItemResponse
            {
                QuizId = q.QuizId,
                CourseId = q.CourseId,
                SectionId = resolvedSectionId,
                SectionTitle = resolvedSectionTitle,
                SourceSectionIds = cfg.SourceSectionIds?.ToList() ?? [],
                LessonId = q.LessonId,
                LessonTitle = q.Lesson?.Title,
                Title = q.Title,
                Description = q.Description,
                AssessmentType = cfg.AssessmentType,
                SessionState = state,
                OpenAt = cfg.OpenAt,
                CloseAt = cfg.CloseAt,
                DurationMinutes = q.DurationMinutes,
                QuestionCount = q.QuizQuestions.Count,
                PassScore = q.PassScore,
                MaxAttempts = effectiveMaxAttempts,
                AttemptsUsed = submitted.Count,
                RemainingAttempts = remaining,
                IsRequiredForCertificate = q.IsRequiredForCertificate,
                ResultDisplayPolicy = cfg.ResultDisplayPolicy,
                BestScorePercent = submitted.Count > 0 ? submitted.Max(a => a.ScorePercent) : null,
                IsPassed = submitted.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase)),
                LatestAttemptId = latestSubmitted?.AttemptId,
                LatestSubmittedAt = latestSubmitted?.SubmittedAt,
                CanStart = canStart,
                BlockReason = blockReason
            };

            if (isPractice)
            {
                practiceQuizzes.Add(item);
            }
            else
            {
                officialSessions.Add(item);
            }
        }

        // Sắp xếp official: Open (ưu tiên còn lượt) -> Upcoming (gần mở nhất) -> Closed
        officialSessions = officialSessions
            .OrderBy(s => s.SessionState switch
            {
                ExamSessionStates.Open when s.CanStart => 0,
                ExamSessionStates.Upcoming => 1,
                ExamSessionStates.Open => 2,
                _ => 3
            })
            .ThenBy(s => s.OpenAt ?? DateTime.MaxValue)
            .ThenBy(s => s.QuizId)
            .ToList();

        // Thống kê câu hỏi đã duyệt (Active/Approved) thuộc khóa học theo chủ đề
        var courseApprovedQuestions = await QueryApprovedQuestionsForCourse(courseId)
            .Select(q => new { q.QuestionId, q.Topic })
            .ToListAsync(cancellationToken);

        var topicAvailability = new StudentExamTopicAvailabilityResponse
        {
            AllCount = courseApprovedQuestions.Count,
            VocabularyCount = courseApprovedQuestions.Count(q =>
                string.Equals(q.Topic?.Trim(), "Vocabulary", StringComparison.OrdinalIgnoreCase)),
            GrammarCount = courseApprovedQuestions.Count(q =>
                string.Equals(q.Topic?.Trim(), "Grammar", StringComparison.OrdinalIgnoreCase)),
            ReadingCount = courseApprovedQuestions.Count(q =>
                string.Equals(q.Topic?.Trim(), "Reading", StringComparison.OrdinalIgnoreCase))
        };

        var unresolvedWrongIds = await GetUnresolvedWrongQuestionIdsForCourseAsync(
            userId,
            courseId,
            cancellationToken);

        var allPublishedItems = officialSessions.Concat(practiceQuizzes).ToList();
        var requiredItems = allPublishedItems.Where(i => i.IsRequiredForCertificate).ToList();
        var scoredSessions = allPublishedItems.Where(i => i.BestScorePercent.HasValue).ToList();

        var summary = new StudentExamHubSummaryResponse
        {
            OpenSessionsCount = officialSessions.Count(s => s.SessionState == ExamSessionStates.Open && s.CanStart),
            RequiredPassedCount = requiredItems.Count(s => s.IsPassed),
            RequiredTotalCount = requiredItems.Count,
            AverageBestScorePercent = scoredSessions.Count > 0
                ? Math.Round(scoredSessions.Average(s => s.BestScorePercent!.Value), 1)
                : null,
            TotalSubmittedAttempts = userAttempts.Count(a => a.Status == "Submitted"),
            UnresolvedWrongQuestionCount = unresolvedWrongIds.Count
        };

        var evaluation = await _academicEvaluationService.EvaluateSingleAsync(
            userId,
            courseId,
            cancellationToken);

        return QuizServiceResult<StudentCourseExamHubResponse>.Ok(new StudentCourseExamHubResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseSlug = course.Slug,
            CourseLevel = course.Level,
            Summary = summary,
            OfficialSessions = officialSessions,
            PracticeQuizzes = practiceQuizzes,
            TopicAvailability = topicAvailability,
            Evaluation = evaluation
        });
    }

    public async Task<QuizServiceResult<List<StudentCourseAttemptHistoryItemResponse>>> GetCourseAttemptsHistoryAsync(
        int courseId,
        int? quizId,
        string? status,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!courseExists)
        {
            return QuizServiceResult<List<StudentCourseAttemptHistoryItemResponse>>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasActiveCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<List<StudentCourseAttemptHistoryItemResponse>>.Forbidden(
                "Bạn chưa đăng ký khóa học này hoặc quyền truy cập đã bị thu hồi.");
        }

        var query = _dbContext.QuizAttempts
            .AsNoTracking()
            .Include(a => a.Quiz)
            .Include(a => a.AttemptAnswers)
            .Where(a => a.UserId == userId &&
                        a.Quiz.CourseId == courseId &&
                        a.Status == "Submitted");

        if (quizId.HasValue && quizId.Value > 0)
        {
            query = query.Where(a => a.QuizId == quizId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (string.Equals(status.Trim(), "Passed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(a => a.ResultStatus == "Passed");
            }
            else if (string.Equals(status.Trim(), "Failed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(a => a.ResultStatus != "Passed");
            }
        }

        var attempts = await query
            .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
            .ThenByDescending(a => a.AttemptId)
            .ToListAsync(cancellationToken);

        var configs = await _examSessionConfigService.GetManyAsync(
            attempts.Select(a => (a.QuizId, a.Quiz.IsRequiredForCertificate, a.Quiz.ShowAnswersAfterSubmit)),
            cancellationToken);

        var items = attempts.Select(a =>
        {
            var cfg = configs.TryGetValue(a.QuizId, out var c)
                ? c
                : ExamSessionConfig.CreateDefault(a.Quiz.IsRequiredForCertificate, a.Quiz.ShowAnswersAfterSubmit);

            var isPassed = string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase);
            var correctCount = a.AttemptAnswers.Count(x => x.IsCorrect);
            var wrongCount = a.AttemptAnswers.Count(x => !x.IsCorrect);
            var isFullAi = string.Equals(cfg.ResultDisplayPolicy, ExamResultDisplayPolicies.FullWithAI, StringComparison.OrdinalIgnoreCase);

            return new StudentCourseAttemptHistoryItemResponse
            {
                AttemptId = a.AttemptId,
                QuizId = a.QuizId,
                QuizTitle = !string.IsNullOrWhiteSpace(a.QuizTitleSnapshot) ? a.QuizTitleSnapshot : a.Quiz.Title,
                AssessmentType = cfg.AssessmentType,
                Score = a.TotalScore,
                MaxScore = a.MaxScore,
                ScorePercent = a.ScorePercent,
                IsPassed = isPassed,
                CorrectCount = correctCount,
                TotalQuestions = a.AttemptAnswers.Count,
                WrongCount = wrongCount,
                SubmittedAt = a.SubmittedAt,
                ResultDisplayPolicy = cfg.ResultDisplayPolicy,
                HasMissingAiExplanations = isFullAi &&
                    a.AttemptAnswers.Any(x => !x.IsCorrect && string.IsNullOrWhiteSpace(x.AIExplanation))
            };
        }).ToList();

        return QuizServiceResult<List<StudentCourseAttemptHistoryItemResponse>>.Ok(items);
    }

    public async Task<QuizServiceResult<GeneratePracticeResponse>> GeneratePracticeAsync(
        int courseId,
        GeneratePracticeRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<GeneratePracticeResponse>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasActiveCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<GeneratePracticeResponse>.Forbidden(
                "Bạn cần đăng ký khóa học để tạo phiên ôn luyện cho khóa học này.");
        }

        var mode = string.Equals(request.Mode?.Trim(), "WrongQuestions", StringComparison.OrdinalIgnoreCase)
            ? "WrongQuestions"
            : "Topic";
        var normalizedTopic = NormalizePracticeTopic(request.Topic);
        var count = Math.Clamp(request.Count, 1, 30);

        List<Question> selectedQuestions;

        if (mode == "WrongQuestions")
        {
            var unresolvedWrongIds = await GetUnresolvedWrongQuestionIdsForCourseAsync(
                userId,
                courseId,
                cancellationToken);

            if (unresolvedWrongIds.Count == 0)
            {
                return QuizServiceResult<GeneratePracticeResponse>.BadRequest(
                    "Tuyệt vời! Bạn hiện không có câu sai tồn đọng nào cần ôn lại trong khóa học này.");
            }

            var targetIds = unresolvedWrongIds.Take(count).ToList();
            var loaded = await _dbContext.Questions
                .AsNoTracking()
                .Where(q => targetIds.Contains(q.QuestionId) &&
                            (q.Status == "Active" || q.Status == "Approved"))
                .ToListAsync(cancellationToken);

            var byId = loaded.ToDictionary(q => q.QuestionId);
            selectedQuestions = targetIds
                .Where(byId.ContainsKey)
                .Select(id => byId[id])
                .ToList();
        }
        else
        {
            var poolQuery = QueryApprovedQuestionsForCourse(courseId);
            if (!string.Equals(normalizedTopic, "All", StringComparison.OrdinalIgnoreCase))
            {
                var tLower = normalizedTopic.ToLowerInvariant();
                poolQuery = poolQuery.Where(q => q.Topic.ToLower() == tLower);
            }

            var pool = await poolQuery.ToListAsync(cancellationToken);
            if (pool.Count == 0)
            {
                return QuizServiceResult<GeneratePracticeResponse>.BadRequest(
                    normalizedTopic == "All"
                        ? "Khóa học này hiện chưa có câu hỏi đã duyệt nào trong ngân hàng để ôn luyện."
                        : $"Khóa học này hiện chưa có câu hỏi đã duyệt nào thuộc chủ đề {normalizedTopic}.");
            }

            // Shuffle Fisher-Yates ngẫu nhiên
            for (var i = pool.Count - 1; i > 0; i--)
            {
                var j = Random.Shared.Next(i + 1);
                (pool[i], pool[j]) = (pool[j], pool[i]);
            }

            selectedQuestions = pool.Take(count).ToList();
        }

        // TUYỆT ĐỐI KHÔNG trả CorrectAnswer hay Explanation xuống client trước khi nộp (BR-09)
        var items = selectedQuestions
            .Select((q, idx) => new PracticeQuestionItemResponse
            {
                QuestionId = q.QuestionId,
                SortOrder = idx + 1,
                Content = q.Content,
                Topic = q.Topic,
                Options = QuestionOptionsHelper.ParseOptions(q.OptionsJson)
            })
            .ToList();

        return QuizServiceResult<GeneratePracticeResponse>.Ok(new GeneratePracticeResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            Mode = mode,
            Topic = normalizedTopic,
            RequestedCount = count,
            TotalQuestions = items.Count,
            Questions = items
        });
    }

    public async Task<QuizServiceResult<SubmitPracticeResponse>> SubmitPracticeAsync(
        int courseId,
        SubmitPracticeRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<SubmitPracticeResponse>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasActiveCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<SubmitPracticeResponse>.Forbidden(
                "Bạn cần đăng ký khóa học để chấm điểm phiên ôn luyện này.");
        }

        if (request.Answers is null || request.Answers.Count == 0)
        {
            return QuizServiceResult<SubmitPracticeResponse>.BadRequest(
                "Danh sách câu trả lời ôn luyện không được để trống.");
        }

        var distinctAnswers = request.Answers
            .GroupBy(a => a.QuestionId)
            .Select(g => g.First())
            .ToList();

        var requestedIds = distinctAnswers.Select(a => a.QuestionId).ToList();

        var courseMeta = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId)
            .Select(c => new { c.Title, c.Level })
            .FirstOrDefaultAsync(cancellationToken);

        // Xác minh toàn bộ QuestionId đều thuộc courseId và có trạng thái Active/Approved (BR-08, BR-10, NFR-02)
        var validQuestions = await QueryApprovedQuestionsForCourse(courseId)
            .Include(q => q.SourceLesson)
            .Where(q => requestedIds.Contains(q.QuestionId))
            .ToListAsync(cancellationToken);

        var questionById = validQuestions.ToDictionary(q => q.QuestionId);
        var invalidIds = requestedIds.Where(id => !questionById.ContainsKey(id)).ToList();
        if (invalidIds.Count > 0)
        {
            return QuizServiceResult<SubmitPracticeResponse>.BadRequest(
                "Một số câu hỏi không thuộc khóa học này hoặc không còn ở trạng thái đã duyệt.");
        }

        var resultItems = new List<PracticeResultItemResponse>(distinctAnswers.Count);
        var wrongForAi = new List<WrongAnswerForAIInput>();

        var sortIdx = 1;
        foreach (var ans in distinctAnswers)
        {
            var q = questionById[ans.QuestionId];
            var normalizedSelected = QuestionOptionsHelper.NormalizeAnswerKey(ans.SelectedAnswer);
            var normalizedCorrect = QuestionOptionsHelper.NormalizeAnswerKey(q.CorrectAnswer) ?? q.CorrectAnswer;
            var isCorrect = normalizedSelected is not null &&
                            string.Equals(normalizedSelected, normalizedCorrect, StringComparison.OrdinalIgnoreCase);
            var options = QuestionOptionsHelper.ParseOptions(q.OptionsJson);

            resultItems.Add(new PracticeResultItemResponse
            {
                QuestionId = q.QuestionId,
                SortOrder = sortIdx++,
                Content = q.Content,
                Topic = q.Topic,
                Options = options,
                SelectedAnswer = normalizedSelected,
                CorrectAnswer = normalizedCorrect,
                IsCorrect = isCorrect,
                OfficialExplanation = q.Explanation,
                AiExplanation = null,
                AiExplanationStatus = isCorrect ? "NotRequired" : "Pending"
            });

            if (!isCorrect)
            {
                wrongForAi.Add(new WrongAnswerForAIInput
                {
                    QuestionId = q.QuestionId,
                    Topic = q.Topic,
                    CourseTitle = courseMeta?.Title,
                    CourseLevel = courseMeta?.Level,
                    LessonTitle = q.SourceLesson?.Title,
                    LessonObjectives = q.SourceLesson?.Objectives,
                    QuestionContent = q.Content,
                    Options = options,
                    SelectedAnswer = normalizedSelected,
                    CorrectAnswer = normalizedCorrect,
                    ReferenceExplanation = q.Explanation
                });
            }
        }

        var total = resultItems.Count;
        var correctCount = resultItems.Count(i => i.IsCorrect);
        var wrongCount = total - correctCount;
        var unansweredCount = resultItems.Count(i => string.IsNullOrWhiteSpace(i.SelectedAnswer));
        var scorePercent = total > 0 ? Math.Round((decimal)correctCount * 100m / total, 1) : 0m;

        var aiStatus = wrongCount == 0 ? "NotRequired" : "Pending";
        string? aiNotice = null;

        if (request.RequestAiExplanation && wrongForAi.Count > 0)
        {
            var (status, notice, explanations) = await CallGeminiPracticeExplainFailSafeAsync(
                courseId,
                userId,
                wrongForAi,
                cancellationToken);
            aiStatus = status;
            aiNotice = notice;

            foreach (var item in resultItems.Where(i => !i.IsCorrect))
            {
                if (explanations.TryGetValue(item.QuestionId, out var text) && !string.IsNullOrWhiteSpace(text))
                {
                    item.AiExplanation = text.Trim();
                    item.AiExplanationStatus = "Success";
                }
                else
                {
                    item.AiExplanationStatus = "Unavailable";
                }
            }
        }

        return QuizServiceResult<SubmitPracticeResponse>.Ok(new SubmitPracticeResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            Mode = string.Equals(request.Mode?.Trim(), "WrongQuestions", StringComparison.OrdinalIgnoreCase)
                ? "WrongQuestions"
                : "Topic",
            Topic = NormalizePracticeTopic(request.Topic),
            TotalQuestions = total,
            CorrectCount = correctCount,
            WrongCount = wrongCount,
            UnansweredCount = unansweredCount,
            ScorePercent = scorePercent,
            AiExplanationStatus = aiStatus,
            AiNotice = aiNotice,
            Items = resultItems
        });
    }

    public async Task<QuizServiceResult<ExplainPracticeWrongResponse>> ExplainPracticeWrongAsync(
        int courseId,
        ExplainPracticeWrongRequest request,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!courseExists)
        {
            return QuizServiceResult<ExplainPracticeWrongResponse>.NotFound("Không tìm thấy khóa học.");
        }

        if (!await HasActiveCourseAccessAsync(courseId, userId, isAdmin, cancellationToken))
        {
            return QuizServiceResult<ExplainPracticeWrongResponse>.Forbidden(
                "Bạn cần đăng ký khóa học để sử dụng tính năng giải thích câu sai bằng AI.");
        }

        if (request.WrongAnswers is null || request.WrongAnswers.Count == 0)
        {
            return QuizServiceResult<ExplainPracticeWrongResponse>.Ok(new ExplainPracticeWrongResponse
            {
                AiExplanationStatus = "NotRequired",
                AiNotice = null,
                ExplanationsByQuestionId = new Dictionary<int, string>()
            });
        }

        var distinctItems = request.WrongAnswers
            .GroupBy(x => x.QuestionId)
            .Select(g => g.First())
            .Take(20)
            .ToList();

        var courseMeta = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == courseId)
            .Select(c => new { c.Title, c.Level })
            .FirstOrDefaultAsync(cancellationToken);

        var ids = distinctItems.Select(x => x.QuestionId).ToList();
        var validQuestions = await QueryApprovedQuestionsForCourse(courseId)
            .Include(q => q.SourceLesson)
            .Where(q => ids.Contains(q.QuestionId))
            .ToListAsync(cancellationToken);

        var questionById = validQuestions.ToDictionary(q => q.QuestionId);
        var aiInputs = new List<WrongAnswerForAIInput>();

        foreach (var item in distinctItems)
        {
            if (!questionById.TryGetValue(item.QuestionId, out var q)) continue;
            aiInputs.Add(new WrongAnswerForAIInput
            {
                QuestionId = q.QuestionId,
                Topic = q.Topic,
                CourseTitle = courseMeta?.Title,
                CourseLevel = courseMeta?.Level,
                LessonTitle = q.SourceLesson?.Title,
                QuestionContent = q.Content,
                Options = QuestionOptionsHelper.ParseOptions(q.OptionsJson),
                SelectedAnswer = QuestionOptionsHelper.NormalizeAnswerKey(item.SelectedAnswer),
                CorrectAnswer = QuestionOptionsHelper.NormalizeAnswerKey(q.CorrectAnswer) ?? q.CorrectAnswer,
                ReferenceExplanation = q.Explanation
            });
        }

        if (aiInputs.Count == 0)
        {
            return QuizServiceResult<ExplainPracticeWrongResponse>.BadRequest(
                "Không tìm thấy câu hỏi hợp lệ thuộc khóa học này để giải thích.");
        }

        var (status, notice, explanations) = await CallGeminiPracticeExplainFailSafeAsync(
            courseId,
            userId,
            aiInputs,
            cancellationToken);

        return QuizServiceResult<ExplainPracticeWrongResponse>.Ok(new ExplainPracticeWrongResponse
        {
            AiExplanationStatus = status,
            AiNotice = notice,
            ExplanationsByQuestionId = explanations
        });
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private async Task<bool> HasActiveCourseAccessAsync(
        int courseId,
        int userId,
        bool isAdmin,
        CancellationToken cancellationToken)
    {
        if (isAdmin) return true;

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

    private IQueryable<Question> QueryApprovedQuestionsForCourse(int courseId)
    {
        return _dbContext.Questions
            .AsNoTracking()
            .Where(q =>
                (q.Status == "Active" || q.Status == "Approved") &&
                ((q.SourceLesson != null && q.SourceLesson.Section.CourseId == courseId) ||
                 q.QuizQuestions.Any(qq => qq.Quiz.CourseId == courseId)));
    }

    private async Task<List<int>> GetUnresolvedWrongQuestionIdsForCourseAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken)
    {
        var rawHistory = await _dbContext.AttemptAnswers
            .AsNoTracking()
            .Where(aa => aa.Attempt.UserId == userId &&
                         aa.Attempt.Status == "Submitted" &&
                         aa.Attempt.Quiz.CourseId == courseId &&
                         (aa.Question.Status == "Active" || aa.Question.Status == "Approved"))
            .Select(aa => new
            {
                aa.QuestionId,
                aa.IsCorrect,
                Timestamp = aa.Attempt.SubmittedAt ?? aa.Attempt.StartedAt,
                aa.AnswerId
            })
            .ToListAsync(cancellationToken);

        return rawHistory
            .GroupBy(x => x.QuestionId)
            .Select(g =>
            {
                var latest = g
                    .OrderByDescending(x => x.Timestamp)
                    .ThenByDescending(x => x.AnswerId)
                    .First();
                return new { QuestionId = g.Key, LatestIsCorrect = latest.IsCorrect, latest.Timestamp };
            })
            .Where(x => !x.LatestIsCorrect)
            .OrderByDescending(x => x.Timestamp)
            .Select(x => x.QuestionId)
            .ToList();
    }

    private async Task<Dictionary<int, int>> GetUnresolvedWrongCountByCoursesAsync(
        int userId,
        List<int> courseIds,
        CancellationToken cancellationToken)
    {
        if (courseIds.Count == 0) return new Dictionary<int, int>();

        var rawHistory = await _dbContext.AttemptAnswers
            .AsNoTracking()
            .Where(aa => aa.Attempt.UserId == userId &&
                         aa.Attempt.Status == "Submitted" &&
                         courseIds.Contains(aa.Attempt.Quiz.CourseId) &&
                         (aa.Question.Status == "Active" || aa.Question.Status == "Approved"))
            .Select(aa => new
            {
                aa.Attempt.Quiz.CourseId,
                aa.QuestionId,
                aa.IsCorrect,
                Timestamp = aa.Attempt.SubmittedAt ?? aa.Attempt.StartedAt,
                aa.AnswerId
            })
            .ToListAsync(cancellationToken);

        return rawHistory
            .GroupBy(x => new { x.CourseId, x.QuestionId })
            .Select(g =>
            {
                var latest = g
                    .OrderByDescending(x => x.Timestamp)
                    .ThenByDescending(x => x.AnswerId)
                    .First();
                return new { g.Key.CourseId, LatestIsCorrect = latest.IsCorrect };
            })
            .Where(x => !x.LatestIsCorrect)
            .GroupBy(x => x.CourseId)
            .ToDictionary(g => g.Key, g => g.Count());
    }

    private async Task<(string Status, string? Notice, Dictionary<int, string> Explanations)> CallGeminiPracticeExplainFailSafeAsync(
        int courseId,
        int userId,
        List<WrongAnswerForAIInput> wrongInputs,
        CancellationToken cancellationToken)
    {
        try
        {
            var aiResult = await _geminiAIService.ExplainWrongAnswersAsync(
                new GeminiExplainWrongAnswersInput
                {
                    AttemptId = courseId,
                    StudentUserId = userId,
                    WrongAnswers = wrongInputs
                },
                cancellationToken);

            if (aiResult.Succeeded && aiResult.ExplanationsByQuestionId.Count > 0)
            {
                var allExplained = wrongInputs.All(w =>
                    aiResult.ExplanationsByQuestionId.TryGetValue(w.QuestionId, out var t) &&
                    !string.IsNullOrWhiteSpace(t));

                return (
                    allExplained ? "Success" : "Unavailable",
                    allExplained ? null : (aiResult.Notice ?? "Một số câu sai chưa nhận được giải thích từ English Lab AI."),
                    aiResult.ExplanationsByQuestionId);
            }

            return (
                "Unavailable",
                string.IsNullOrWhiteSpace(aiResult.Notice)
                    ? "Phần giải thích từ English Lab AI tạm thời chưa khả dụng. Đáp án đúng và giải thích tham khảo đã được hiển thị đầy đủ."
                    : aiResult.Notice,
                new Dictionary<int, string>());
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallback an toàn khi gọi Gemini giải thích câu ôn luyện CourseId={CourseId}, UserId={UserId}", courseId, userId);
            return (
                "Unavailable",
                "Phần giải thích từ English Lab AI tạm thời chưa khả dụng. Đáp án đúng và giải thích tham khảo đã được hiển thị đầy đủ.",
                new Dictionary<int, string>());
        }
    }

    private static string NormalizePracticeTopic(string? topic)
    {
        if (string.IsNullOrWhiteSpace(topic) || string.Equals(topic.Trim(), "All", StringComparison.OrdinalIgnoreCase))
        {
            return "All";
        }

        var trimmed = topic.Trim();
        if (string.Equals(trimmed, "Vocabulary", StringComparison.OrdinalIgnoreCase)) return "Vocabulary";
        if (string.Equals(trimmed, "Grammar", StringComparison.OrdinalIgnoreCase)) return "Grammar";
        if (string.Equals(trimmed, "Reading", StringComparison.OrdinalIgnoreCase)) return "Reading";
        return "All";
    }

    private static (bool CanStart, string? BlockReason, int? RemainingAttempts) EvaluateStartRule(
        string quizStatus,
        int questionCount,
        ExamSessionConfig config,
        int effectiveMaxAttempts,
        string sessionState,
        int attemptsUsed,
        bool hasInProgress,
        bool isAdmin,
        DateTime utcNow)
    {
        int? remaining = effectiveMaxAttempts > 0
            ? Math.Max(0, effectiveMaxAttempts - attemptsUsed)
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
            return (false, "Đợt đánh giá đang ở trạng thái Bản nháp.", remaining);
        }

        if (string.Equals(quizStatus, "Archived", StringComparison.OrdinalIgnoreCase) ||
            sessionState == ExamSessionStates.Closed)
        {
            var closeText = config.CloseAt.HasValue
                ? $" (đóng lúc {DateTime.SpecifyKind(config.CloseAt.Value, DateTimeKind.Utc).AddHours(7):dd/MM/yyyy HH:mm})"
                : string.Empty;
            return (false, $"Đợt đánh giá đã kết thúc{closeText}.", remaining);
        }

        if (sessionState == ExamSessionStates.Upcoming ||
            (config.OpenAt.HasValue && utcNow < config.OpenAt.Value))
        {
            var openText = config.OpenAt.HasValue
                ? DateTime.SpecifyKind(config.OpenAt.Value, DateTimeKind.Utc).AddHours(7).ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)
                : "";
            return (false, $"Chưa tới thời gian mở thi (mở lúc {openText}).", remaining);
        }

        if (!hasInProgress && effectiveMaxAttempts > 0 && attemptsUsed >= effectiveMaxAttempts)
        {
            return (false, $"Bạn đã sử dụng hết {attemptsUsed}/{effectiveMaxAttempts} lượt dự thi.", 0);
        }

        return (true, null, remaining);
    }
}
