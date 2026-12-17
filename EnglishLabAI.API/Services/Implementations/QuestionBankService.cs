using System.Text.Encodings.Web;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Quizzes;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class QuestionBankService : IQuestionBankService
{
    private static readonly string[] ValidQuestionStatuses = ["Active", "Inactive", "Archived"];

    private static readonly JsonSerializerOptions PromptConfigJsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private readonly ApplicationDbContext _dbContext;
    private readonly IGeminiAIService _geminiAIService;
    private readonly IAuditLogService _auditLogService;
    private readonly ITransactionExecutor _transactionExecutor;

    public QuestionBankService(
        ApplicationDbContext dbContext,
        IGeminiAIService geminiAIService,
        IAuditLogService auditLogService,
        ITransactionExecutor transactionExecutor)
    {
        _dbContext = dbContext;
        _geminiAIService = geminiAIService;
        _auditLogService = auditLogService;
        _transactionExecutor = transactionExecutor;
    }

    public async Task<List<QuestionItemResponse>> GetQuestionsAsync(
        int? courseId,
        int? sectionId,
        int? lessonId,
        bool unassignedOnly,
        string? topic,
        string? status,
        string? sourceType,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Questions
            .AsNoTracking()
            .Include(q => q.Creator)
            .Include(q => q.SourceLesson)
                .ThenInclude(l => l!.Section)
                    .ThenInclude(s => s.Course)
            .Include(q => q.QuizQuestions)
            .AsQueryable();

        if (unassignedOnly)
        {
            query = query.Where(q => q.SourceLessonId == null);
        }
        else
        {
            if (courseId.HasValue)
            {
                query = query.Where(q => q.SourceLesson != null && q.SourceLesson.Section.CourseId == courseId.Value);
            }

            if (sectionId.HasValue)
            {
                query = query.Where(q => q.SourceLesson != null && q.SourceLesson.SectionId == sectionId.Value);
            }

            if (lessonId.HasValue)
            {
                query = query.Where(q => q.SourceLessonId == lessonId.Value);
            }
        }

        if (!string.IsNullOrWhiteSpace(topic))
        {
            var normalizedTopic = topic.Trim();
            query = query.Where(q => q.Topic == normalizedTopic);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim();
            if (string.Equals(normalizedStatus, "Hidden", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(normalizedStatus, "Inactive", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(q => q.Status == "Inactive" || q.Status == "Archived");
            }
            else
            {
                query = query.Where(q => q.Status == normalizedStatus);
            }
        }

        if (!string.IsNullOrWhiteSpace(sourceType))
        {
            var normalizedSource = sourceType.Trim();
            query = query.Where(q => q.SourceType == normalizedSource);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(q =>
                EF.Functions.ILike(q.Content, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (q.Explanation != null && EF.Functions.ILike(q.Explanation, pattern, PostgreSqlSearchHelper.EscapeChar)));
        }

        var entities = await query
            .OrderByDescending(q => q.CreatedAt)
            .ThenByDescending(q => q.QuestionId)
            .ToListAsync(cancellationToken);

        return entities.Select(MapQuestion).ToList();
    }

    public async Task<AdminQuestionAllocationResponse> GetAllocationOverviewAsync(
        CancellationToken cancellationToken = default)
    {
        var courses = await _dbContext.Courses
            .AsNoTracking()
            .OrderByDescending(c => c.CreatedAt)
            .ThenBy(c => c.CourseId)
            .Select(c => new
            {
                c.CourseId,
                c.Title,
                c.Level,
                c.Status,
                Sections = c.Sections
                    .OrderBy(s => s.SortOrder)
                    .ThenBy(s => s.SectionId)
                    .Select(s => new
                    {
                        s.SectionId,
                        s.Title,
                        s.SortOrder,
                        s.IsActive,
                        Lessons = s.Lessons
                            .OrderBy(l => l.SortOrder)
                            .ThenBy(l => l.LessonId)
                            .Select(l => new
                            {
                                l.LessonId,
                                l.Title,
                                l.SortOrder,
                                l.IsActive
                            })
                            .ToList()
                    })
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        var questionStats = await _dbContext.Questions
            .AsNoTracking()
            .GroupBy(q => q.SourceLessonId)
            .Select(g => new
            {
                SourceLessonId = g.Key,
                Total = g.Count(),
                Active = g.Count(x => x.Status == "Active"),
                Manual = g.Count(x => x.SourceType == "Manual"),
                Ai = g.Count(x => x.SourceType == "AI")
            })
            .ToListAsync(cancellationToken);

        var draftStats = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .Where(d => d.ReviewStatus == "Pending")
            .GroupBy(d => d.SourceLessonId)
            .Select(g => new
            {
                SourceLessonId = g.Key,
                Pending = g.Count()
            })
            .ToListAsync(cancellationToken);

        var qByLesson = questionStats
            .Where(x => x.SourceLessonId.HasValue)
            .ToDictionary(x => x.SourceLessonId!.Value);

        var dByLesson = draftStats
            .Where(x => x.SourceLessonId.HasValue)
            .ToDictionary(x => x.SourceLessonId!.Value, x => x.Pending);

        var totalQuestions = questionStats.Sum(x => x.Total);
        var unassignedQuestions = questionStats.FirstOrDefault(x => x.SourceLessonId == null)?.Total ?? 0;
        var assignedQuestions = Math.Max(0, totalQuestions - unassignedQuestions);
        var totalPendingDrafts = draftStats.Sum(x => x.Pending);

        var totalLessons = 0;
        var coveredLessons = 0;
        var courseItems = new List<AdminQuestionAllocationCourseItem>(courses.Count);

        foreach (var course in courses)
        {
            var sectionItems = new List<AdminQuestionAllocationSectionItem>(course.Sections.Count);
            var courseLessonCount = 0;
            var courseCoveredCount = 0;
            var courseTotalQ = 0;
            var courseActiveQ = 0;
            var coursePendingDrafts = 0;

            foreach (var section in course.Sections)
            {
                var lessonItems = new List<AdminQuestionAllocationLessonItem>(section.Lessons.Count);
                var secCovered = 0;
                var secTotalQ = 0;
                var secActiveQ = 0;
                var secPending = 0;

                foreach (var lesson in section.Lessons)
                {
                    qByLesson.TryGetValue(lesson.LessonId, out var qs);
                    var pending = dByLesson.GetValueOrDefault(lesson.LessonId, 0);

                    var lTotal = qs?.Total ?? 0;
                    var lActive = qs?.Active ?? 0;
                    var lManual = qs?.Manual ?? 0;
                    var lAi = qs?.Ai ?? 0;

                    if (lActive > 0)
                    {
                        secCovered++;
                    }

                    secTotalQ += lTotal;
                    secActiveQ += lActive;
                    secPending += pending;

                    lessonItems.Add(new AdminQuestionAllocationLessonItem
                    {
                        LessonId = lesson.LessonId,
                        Title = lesson.Title,
                        SortOrder = lesson.SortOrder,
                        IsActive = lesson.IsActive,
                        TotalQuestions = lTotal,
                        ActiveQuestions = lActive,
                        ManualQuestions = lManual,
                        AiQuestions = lAi,
                        PendingDrafts = pending
                    });
                }

                courseLessonCount += lessonItems.Count;
                courseCoveredCount += secCovered;
                courseTotalQ += secTotalQ;
                courseActiveQ += secActiveQ;
                coursePendingDrafts += secPending;

                sectionItems.Add(new AdminQuestionAllocationSectionItem
                {
                    SectionId = section.SectionId,
                    Title = section.Title,
                    SortOrder = section.SortOrder,
                    IsActive = section.IsActive,
                    LessonCount = lessonItems.Count,
                    CoveredLessonCount = secCovered,
                    TotalQuestions = secTotalQ,
                    ActiveQuestions = secActiveQ,
                    PendingDrafts = secPending,
                    Lessons = lessonItems
                });
            }

            totalLessons += courseLessonCount;
            coveredLessons += courseCoveredCount;

            courseItems.Add(new AdminQuestionAllocationCourseItem
            {
                CourseId = course.CourseId,
                Title = course.Title,
                Level = course.Level,
                Status = course.Status,
                SectionCount = sectionItems.Count,
                LessonCount = courseLessonCount,
                CoveredLessonCount = courseCoveredCount,
                TotalQuestions = courseTotalQ,
                ActiveQuestions = courseActiveQ,
                PendingDrafts = coursePendingDrafts,
                Sections = sectionItems
            });
        }

        return new AdminQuestionAllocationResponse
        {
            TotalQuestions = totalQuestions,
            AssignedQuestions = assignedQuestions,
            UnassignedQuestions = unassignedQuestions,
            TotalPendingDrafts = totalPendingDrafts,
            TotalLessons = totalLessons,
            CoveredLessons = coveredLessons,
            Courses = courseItems
        };
    }

    public async Task<QuizServiceResult<AdminBulkAssignQuestionsResponse>> BulkAssignQuestionsAsync(
        AdminBulkAssignQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var ids = (request.QuestionIds ?? [])
            .Where(id => id > 0)
            .Distinct()
            .ToList();

        if (ids.Count == 0)
        {
            return QuizServiceResult<AdminBulkAssignQuestionsResponse>.BadRequest(
                "Vui lòng chọn ít nhất 1 câu hỏi hợp lệ để phân bổ.");
        }

        if (ids.Count > 200)
        {
            return QuizServiceResult<AdminBulkAssignQuestionsResponse>.BadRequest(
                "Chỉ có thể phân bổ tối đa 200 câu hỏi trong một lần thao tác.");
        }

        Lesson? targetLesson = null;
        if (request.SourceLessonId.HasValue)
        {
            targetLesson = await _dbContext.Lessons
                .AsNoTracking()
                .Include(l => l.Section)
                    .ThenInclude(s => s.Course)
                .FirstOrDefaultAsync(l => l.LessonId == request.SourceLessonId.Value, cancellationToken);

            if (targetLesson is null)
            {
                return QuizServiceResult<AdminBulkAssignQuestionsResponse>.NotFound(
                    "Không tìm thấy bài học đích để phân bổ câu hỏi.");
            }
        }

        var questions = await _dbContext.Questions
            .Where(q => ids.Contains(q.QuestionId))
            .ToListAsync(cancellationToken);

        if (questions.Count == 0)
        {
            return QuizServiceResult<AdminBulkAssignQuestionsResponse>.NotFound(
                "Không tìm thấy câu hỏi nào khớp với danh sách đã chọn.");
        }

        var utcNow = DateTime.UtcNow;
        foreach (var q in questions)
        {
            q.SourceLessonId = targetLesson?.LessonId;
            q.UpdatedAt = utcNow;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "BulkAssignQuestions",
            "Question",
            targetLesson?.LessonId,
            new
            {
                QuestionIds = questions.Select(q => q.QuestionId).ToList(),
                UpdatedCount = questions.Count,
                TargetLessonId = targetLesson?.LessonId,
                TargetSectionId = targetLesson?.SectionId,
                TargetCourseId = targetLesson?.Section?.CourseId
            },
            cancellationToken);

        var message = targetLesson is not null
            ? $"Đã phân bổ {questions.Count} câu hỏi vào bài \"{targetLesson.Title}\" ({targetLesson.Section.Title} · {targetLesson.Section.Course.Title})."
            : $"Đã gỡ phân bổ bài học cho {questions.Count} câu hỏi.";

        return QuizServiceResult<AdminBulkAssignQuestionsResponse>.Ok(new AdminBulkAssignQuestionsResponse
        {
            UpdatedCount = questions.Count,
            SourceLessonId = targetLesson?.LessonId,
            SourceLessonTitle = targetLesson?.Title,
            SourceSectionId = targetLesson?.SectionId,
            SourceSectionTitle = targetLesson?.Section?.Title,
            SourceCourseId = targetLesson?.Section?.CourseId,
            SourceCourseTitle = targetLesson?.Section?.Course?.Title,
            Message = message
        });
    }

    public async Task<QuestionItemResponse?> GetQuestionByIdAsync(
        int questionId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Questions
            .AsNoTracking()
            .Include(q => q.Creator)
            .Include(q => q.SourceLesson)
                .ThenInclude(l => l!.Section)
                    .ThenInclude(s => s.Course)
            .Include(q => q.QuizQuestions)
            .FirstOrDefaultAsync(q => q.QuestionId == questionId, cancellationToken);

        return entity is null ? null : MapQuestion(entity);
    }

    public async Task<QuizServiceResult<QuestionItemResponse>> CreateManualQuestionAsync(
        AdminUpsertQuestionRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var validationError = QuestionOptionsHelper.ValidateQuestionFields(
            request.Topic,
            request.Content,
            request.Options,
            request.CorrectAnswer);

        if (validationError is not null)
        {
            return QuizServiceResult<QuestionItemResponse>.BadRequest(validationError);
        }

        if (request.SourceLessonId.HasValue)
        {
            var lessonExists = await _dbContext.Lessons
                .AsNoTracking()
                .AnyAsync(l => l.LessonId == request.SourceLessonId.Value, cancellationToken);
            if (!lessonExists)
            {
                return QuizServiceResult<QuestionItemResponse>.BadRequest("Bài học nguồn được chọn không tồn tại.");
            }
        }

        var normalizedStatus = string.IsNullOrWhiteSpace(request.Status)
            ? "Active"
            : ValidQuestionStatuses.FirstOrDefault(s => string.Equals(s, request.Status.Trim(), StringComparison.OrdinalIgnoreCase));
        if (normalizedStatus is null)
        {
            return QuizServiceResult<QuestionItemResponse>.BadRequest("Trạng thái câu hỏi không hợp lệ (Active, Inactive, Archived).");
        }

        var question = new Question
        {
            Topic = QuestionOptionsHelper.NormalizeTopic(request.Topic)!,
            Content = request.Content.Trim(),
            OptionsJson = QuestionOptionsHelper.SerializeOptions(request.Options),
            CorrectAnswer = QuestionOptionsHelper.NormalizeAnswerKey(request.CorrectAnswer)!,
            Explanation = string.IsNullOrWhiteSpace(request.Explanation) ? null : request.Explanation.Trim(),
            SourceLessonId = request.SourceLessonId,
            SourceType = "Manual",
            ApprovedFromDraftId = null,
            Status = normalizedStatus,
            CreatedBy = adminId,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Questions.Add(question);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "CreateQuestion",
            "Question",
            question.QuestionId,
            new { question.Topic, question.SourceLessonId, question.SourceType },
            cancellationToken);

        var created = await GetQuestionByIdAsync(question.QuestionId, cancellationToken);
        return QuizServiceResult<QuestionItemResponse>.Ok(created!);
    }

    public async Task<QuizServiceResult<QuestionItemResponse>> UpdateQuestionAsync(
        int questionId,
        AdminUpsertQuestionRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var question = await _dbContext.Questions
            .FirstOrDefaultAsync(q => q.QuestionId == questionId, cancellationToken);

        if (question is null)
        {
            return QuizServiceResult<QuestionItemResponse>.NotFound("Không tìm thấy câu hỏi cần cập nhật.");
        }

        var validationError = QuestionOptionsHelper.ValidateQuestionFields(
            request.Topic,
            request.Content,
            request.Options,
            request.CorrectAnswer);

        if (validationError is not null)
        {
            return QuizServiceResult<QuestionItemResponse>.BadRequest(validationError);
        }

        if (request.SourceLessonId.HasValue)
        {
            var lessonExists = await _dbContext.Lessons
                .AsNoTracking()
                .AnyAsync(l => l.LessonId == request.SourceLessonId.Value, cancellationToken);
            if (!lessonExists)
            {
                return QuizServiceResult<QuestionItemResponse>.BadRequest("Bài học nguồn được chọn không tồn tại.");
            }
        }

        var normalizedStatus = string.IsNullOrWhiteSpace(request.Status)
            ? question.Status
            : ValidQuestionStatuses.FirstOrDefault(s => string.Equals(s, request.Status.Trim(), StringComparison.OrdinalIgnoreCase));
        if (normalizedStatus is null)
        {
            return QuizServiceResult<QuestionItemResponse>.BadRequest("Trạng thái câu hỏi không hợp lệ (Active, Inactive, Archived).");
        }

        question.Topic = QuestionOptionsHelper.NormalizeTopic(request.Topic)!;
        question.Content = request.Content.Trim();
        question.OptionsJson = QuestionOptionsHelper.SerializeOptions(request.Options);
        question.CorrectAnswer = QuestionOptionsHelper.NormalizeAnswerKey(request.CorrectAnswer)!;
        question.Explanation = string.IsNullOrWhiteSpace(request.Explanation) ? null : request.Explanation.Trim();
        question.SourceLessonId = request.SourceLessonId;
        question.Status = normalizedStatus;
        question.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "UpdateQuestion",
            "Question",
            question.QuestionId,
            new { question.Topic, question.Status },
            cancellationToken);

        var updated = await GetQuestionByIdAsync(question.QuestionId, cancellationToken);
        return QuizServiceResult<QuestionItemResponse>.Ok(updated!);
    }

    public async Task<QuizServiceResult<string>> DeleteOrArchiveQuestionAsync(
        int questionId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var question = await _dbContext.Questions
            .FirstOrDefaultAsync(q => q.QuestionId == questionId, cancellationToken);

        if (question is null)
        {
            return QuizServiceResult<string>.NotFound("Không tìm thấy câu hỏi.");
        }

        var usedInQuiz = await _dbContext.QuizQuestions
            .AsNoTracking()
            .AnyAsync(qq => qq.QuestionId == questionId, cancellationToken);

        var usedInAttempt = await _dbContext.AttemptAnswers
            .AsNoTracking()
            .AnyAsync(aa => aa.QuestionId == questionId, cancellationToken);

        if (usedInQuiz || usedInAttempt)
        {
            question.Status = "Archived";
            question.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);

            await _auditLogService.LogAsync(
                adminId,
                "ArchiveQuestion",
                "Question",
                questionId,
                new { Reason = "InUse" },
                cancellationToken);

            return QuizServiceResult<string>.Ok("Câu hỏi đang được sử dụng trong đề thi hoặc bài làm nên đã được chuyển sang trạng thái Lưu trữ (Archived).");
        }

        _dbContext.Questions.Remove(question);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "DeleteQuestion",
            "Question",
            questionId,
            null,
            cancellationToken);

        return QuizServiceResult<string>.Ok("Đã xóa vĩnh viễn câu hỏi khỏi ngân hàng câu hỏi.");
    }

    public async Task<List<AIQuestionDraftItemResponse>> GetDraftsAsync(
        string? reviewStatus,
        int? courseId,
        int? sectionId,
        int? lessonId,
        bool unassignedOnly,
        string? topic,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .Include(d => d.Creator)
            .Include(d => d.Reviewer)
            .Include(d => d.ApprovedQuestion)
            .Include(d => d.SourceLesson)
                .ThenInclude(l => l!.Section)
                    .ThenInclude(s => s.Course)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(reviewStatus))
        {
            var normalized = reviewStatus.Trim();
            query = query.Where(d => d.ReviewStatus == normalized);
        }

        if (unassignedOnly)
        {
            query = query.Where(d => d.SourceLessonId == null);
        }
        else
        {
            if (courseId.HasValue)
            {
                query = query.Where(d => d.SourceLesson != null && d.SourceLesson.Section.CourseId == courseId.Value);
            }

            if (sectionId.HasValue)
            {
                query = query.Where(d => d.SourceLesson != null && d.SourceLesson.SectionId == sectionId.Value);
            }

            if (lessonId.HasValue)
            {
                query = query.Where(d => d.SourceLessonId == lessonId.Value);
            }
        }

        if (!string.IsNullOrWhiteSpace(topic))
        {
            var normalizedTopic = topic.Trim();
            query = query.Where(d => d.Topic == normalizedTopic);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(d =>
                EF.Functions.ILike(d.GeneratedContent, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (d.SuggestedExplanation != null && EF.Functions.ILike(d.SuggestedExplanation, pattern, PostgreSqlSearchHelper.EscapeChar)));
        }

        var entities = await query
            .OrderByDescending(d => d.CreatedAt)
            .ThenByDescending(d => d.DraftId)
            .ToListAsync(cancellationToken);

        return entities.Select(MapDraft).ToList();
    }

    public async Task<QuizServiceResult<AdminGenerateAIQuestionsResponse>> GenerateAIDraftsAsync(
        AdminGenerateAIQuestionsRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var normalizedTopic = QuestionOptionsHelper.NormalizeTopic(request.Topic);
        if (normalizedTopic is null)
        {
            return QuizServiceResult<AdminGenerateAIQuestionsResponse>.BadRequest(
                "Chủ đề không hợp lệ. Chỉ chấp nhận: Vocabulary, Grammar, Reading.");
        }

        var normalizedDifficulty = QuestionOptionsHelper.NormalizeDifficulty(request.Difficulty);
        var questionCount = Math.Clamp(request.QuestionCount, 1, 20);

        Lesson? sourceLesson = null;
        if (request.SourceLessonId.HasValue)
        {
            sourceLesson = await _dbContext.Lessons
                .AsNoTracking()
                .Include(l => l.Section)
                    .ThenInclude(s => s.Course)
                .FirstOrDefaultAsync(l => l.LessonId == request.SourceLessonId.Value, cancellationToken);

            if (sourceLesson is null)
            {
                return QuizServiceResult<AdminGenerateAIQuestionsResponse>.NotFound(
                    "Không tìm thấy bài học nguồn đã chọn.");
            }
        }

        string effectiveSourceText;
        if (!string.IsNullOrWhiteSpace(request.SourceText))
        {
            effectiveSourceText = request.SourceText.Trim();
        }
        else if (sourceLesson is not null && !string.IsNullOrWhiteSpace(sourceLesson.TranscriptText))
        {
            effectiveSourceText = sourceLesson.TranscriptText.Trim();
        }
        else if (sourceLesson is not null && !string.IsNullOrWhiteSpace(sourceLesson.Description))
        {
            effectiveSourceText = $"{sourceLesson.Title}\n{sourceLesson.Description}".Trim();
        }
        else
        {
            return QuizServiceResult<AdminGenerateAIQuestionsResponse>.BadRequest(
                "Bài học chưa có Transcript/Mô tả. Vui lòng nhập văn bản nguồn hoặc cập nhật Transcript cho bài học trước khi sinh câu hỏi AI.");
        }

        if (effectiveSourceText.Length < 20)
        {
            return QuizServiceResult<AdminGenerateAIQuestionsResponse>.BadRequest(
                "Nội dung nguồn quá ngắn (tối thiểu 20 ký tự) để Gemini AI sinh câu hỏi chất lượng.");
        }

        var geminiResult = await _geminiAIService.GenerateQuestionsAsync(
            new GeminiGenerateQuestionsInput
            {
                SourceText = effectiveSourceText,
                LessonTitle = sourceLesson?.Title,
                Topic = normalizedTopic,
                QuestionCount = questionCount,
                Difficulty = normalizedDifficulty,
                RelatedLessonId = sourceLesson?.LessonId,
                RequestedByUserId = adminId
            },
            cancellationToken);

        if (!geminiResult.Succeeded)
        {
            return QuizServiceResult<AdminGenerateAIQuestionsResponse>.ExternalError(
                geminiResult.ErrorMessage ?? "Không thể sinh câu hỏi từ Google Gemini AI.");
        }

        var batchId = Guid.NewGuid();
        var utcNow = DateTime.UtcNow;
        var promptConfigJson = JsonSerializer.Serialize(new
        {
            topic = normalizedTopic,
            difficulty = normalizedDifficulty,
            requestedCount = questionCount,
            model = geminiResult.ModelName
        }, PromptConfigJsonOptions);

        var drafts = geminiResult.Questions.Select(item => new AIQuestionDraft
        {
            BatchId = batchId,
            SourceLessonId = sourceLesson?.LessonId,
            Topic = normalizedTopic,
            SourceText = effectiveSourceText,
            PromptConfigJson = promptConfigJson,
            GeneratedContent = item.Content.Trim(),
            OptionsJson = QuestionOptionsHelper.SerializeOptions(item.Options),
            SuggestedAnswer = item.CorrectAnswer,
            SuggestedExplanation = string.IsNullOrWhiteSpace(item.Explanation) ? null : item.Explanation.Trim(),
            ReviewStatus = "Pending",
            ValidationWarning = item.ValidationWarning,
            CreatedBy = adminId,
            CreatedAt = utcNow
        }).ToList();

        _dbContext.AIQuestionDrafts.AddRange(drafts);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "GenerateAIQuestions",
            "AIQuestionDraft",
            sourceLesson?.LessonId,
            new { batchId, normalizedTopic, normalizedDifficulty, generatedCount = drafts.Count, geminiResult.ModelName },
            cancellationToken);

        var createdDraftIds = drafts.Select(d => d.DraftId).ToList();
        var loadedDrafts = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .Include(d => d.Creator)
            .Include(d => d.Reviewer)
            .Include(d => d.ApprovedQuestion)
            .Include(d => d.SourceLesson)
                .ThenInclude(l => l!.Section)
                    .ThenInclude(s => s.Course)
            .Where(d => createdDraftIds.Contains(d.DraftId))
            .OrderBy(d => d.DraftId)
            .ToListAsync(cancellationToken);

        return QuizServiceResult<AdminGenerateAIQuestionsResponse>.Ok(new AdminGenerateAIQuestionsResponse
        {
            BatchId = batchId,
            ModelName = geminiResult.ModelName ?? "gemini-3.5-flash-lite",
            LatencyMs = geminiResult.LatencyMs,
            GeneratedCount = loadedDrafts.Count,
            Drafts = loadedDrafts.Select(MapDraft).ToList()
        });
    }

    public async Task<QuizServiceResult<AdminApproveDraftResponse>> ApproveDraftAsync(
        int draftId,
        AdminApproveDraftRequest? request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var draft = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .FirstOrDefaultAsync(d => d.DraftId == draftId, cancellationToken);

        if (draft is null)
        {
            return QuizServiceResult<AdminApproveDraftResponse>.NotFound("Không tìm thấy bản nháp câu hỏi AI.");
        }

        if (!string.Equals(draft.ReviewStatus, "Pending", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<AdminApproveDraftResponse>.Conflict(
                $"Bản nháp này đã ở trạng thái '{draft.ReviewStatus}', không thể duyệt lại.");
        }

        var finalTopic = string.IsNullOrWhiteSpace(request?.Topic) ? draft.Topic : request.Topic.Trim();
        var finalContent = string.IsNullOrWhiteSpace(request?.Content) ? draft.GeneratedContent : request.Content.Trim();
        var finalOptions = request?.Options is not null && request.Options.Count > 0
            ? QuestionOptionsHelper.NormalizeOptions(request.Options)
            : QuestionOptionsHelper.ParseOptions(draft.OptionsJson);
        var finalCorrectAnswer = string.IsNullOrWhiteSpace(request?.CorrectAnswer)
            ? draft.SuggestedAnswer
            : request.CorrectAnswer.Trim();
        var finalExplanation = request?.Explanation is not null
            ? (string.IsNullOrWhiteSpace(request.Explanation) ? null : request.Explanation.Trim())
            : draft.SuggestedExplanation;
        var finalSourceLessonId = request?.SourceLessonId ?? draft.SourceLessonId;

        var validationError = QuestionOptionsHelper.ValidateQuestionFields(
            finalTopic,
            finalContent,
            finalOptions,
            finalCorrectAnswer);

        if (validationError is not null)
        {
            return QuizServiceResult<AdminApproveDraftResponse>.BadRequest(validationError);
        }

        if (finalSourceLessonId.HasValue)
        {
            var lessonExists = await _dbContext.Lessons
                .AsNoTracking()
                .AnyAsync(l => l.LessonId == finalSourceLessonId.Value, cancellationToken);
            if (!lessonExists)
            {
                return QuizServiceResult<AdminApproveDraftResponse>.BadRequest("Bài học nguồn không tồn tại.");
            }
        }

        var normalizedTopic = QuestionOptionsHelper.NormalizeTopic(finalTopic)!;
        var normalizedAnswer = QuestionOptionsHelper.NormalizeAnswerKey(finalCorrectAnswer)!;
        var serializedOptions = QuestionOptionsHelper.SerializeOptions(finalOptions);

        var approvedQuestionId = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var trackedDraft = await _dbContext.AIQuestionDrafts
                .FirstOrDefaultAsync(d => d.DraftId == draftId, ct);

            if (trackedDraft is null)
            {
                throw new KeyNotFoundException("Không tìm thấy bản nháp câu hỏi AI.");
            }

            if (!string.Equals(trackedDraft.ReviewStatus, "Pending", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Bản nháp này đã được xử lý trước đó.");
            }

            var utcNow = DateTime.UtcNow;

            trackedDraft.Topic = normalizedTopic;
            trackedDraft.GeneratedContent = finalContent;
            trackedDraft.OptionsJson = serializedOptions;
            trackedDraft.SuggestedAnswer = normalizedAnswer;
            trackedDraft.SuggestedExplanation = finalExplanation;
            trackedDraft.SourceLessonId = finalSourceLessonId;
            trackedDraft.ReviewStatus = "Approved";
            trackedDraft.ReviewerId = adminId;
            trackedDraft.ReviewedAt = utcNow;

            var question = new Question
            {
                Topic = normalizedTopic,
                Content = finalContent,
                OptionsJson = serializedOptions,
                CorrectAnswer = normalizedAnswer,
                Explanation = finalExplanation,
                SourceLessonId = finalSourceLessonId,
                SourceType = "AI",
                ApprovedFromDraftId = trackedDraft.DraftId,
                Status = "Active",
                CreatedBy = adminId,
                CreatedAt = utcNow
            };

            _dbContext.Questions.Add(question);
            await _dbContext.SaveChangesAsync(ct);

            return question.QuestionId;
        }, cancellationToken: cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "ApproveAIQuestionDraft",
            "AIQuestionDraft",
            draftId,
            new { draftId, approvedQuestionId },
            cancellationToken);

        var questionDto = await GetQuestionByIdAsync(approvedQuestionId, cancellationToken);
        return QuizServiceResult<AdminApproveDraftResponse>.Ok(new AdminApproveDraftResponse
        {
            DraftId = draftId,
            ApprovedQuestionId = approvedQuestionId,
            Question = questionDto!
        });
    }

    public async Task<QuizServiceResult<AIQuestionDraftItemResponse>> RejectDraftAsync(
        int draftId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var draft = await _dbContext.AIQuestionDrafts
            .FirstOrDefaultAsync(d => d.DraftId == draftId, cancellationToken);

        if (draft is null)
        {
            return QuizServiceResult<AIQuestionDraftItemResponse>.NotFound("Không tìm thấy bản nháp câu hỏi AI.");
        }

        if (!string.Equals(draft.ReviewStatus, "Pending", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<AIQuestionDraftItemResponse>.Conflict(
                $"Bản nháp này đã ở trạng thái '{draft.ReviewStatus}', không thể từ chối.");
        }

        draft.ReviewStatus = "Rejected";
        draft.ReviewerId = adminId;
        draft.ReviewedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminId,
            "RejectAIQuestionDraft",
            "AIQuestionDraft",
            draftId,
            null,
            cancellationToken);

        var loaded = await _dbContext.AIQuestionDrafts
            .AsNoTracking()
            .Include(d => d.Creator)
            .Include(d => d.Reviewer)
            .Include(d => d.ApprovedQuestion)
            .Include(d => d.SourceLesson)
                .ThenInclude(l => l!.Section)
                    .ThenInclude(s => s.Course)
            .FirstAsync(d => d.DraftId == draftId, cancellationToken);

        return QuizServiceResult<AIQuestionDraftItemResponse>.Ok(MapDraft(loaded));
    }

    private static QuestionItemResponse MapQuestion(Question q)
    {
        return new QuestionItemResponse
        {
            QuestionId = q.QuestionId,
            Topic = q.Topic,
            Content = q.Content,
            Options = QuestionOptionsHelper.ParseOptions(q.OptionsJson),
            CorrectAnswer = q.CorrectAnswer,
            Explanation = q.Explanation,
            SourceLessonId = q.SourceLessonId,
            SourceLessonTitle = q.SourceLesson?.Title,
            SourceSectionId = q.SourceLesson?.SectionId,
            SourceSectionTitle = q.SourceLesson?.Section?.Title,
            SourceCourseId = q.SourceLesson?.Section?.CourseId,
            SourceCourseTitle = q.SourceLesson?.Section?.Course?.Title,
            SourceType = q.SourceType,
            ApprovedFromDraftId = q.ApprovedFromDraftId,
            Status = q.Status,
            QuizUsageCount = q.QuizQuestions.Count,
            CreatedByName = q.Creator?.FullName ?? string.Empty,
            CreatedAt = q.CreatedAt,
            UpdatedAt = q.UpdatedAt
        };
    }

    private static AIQuestionDraftItemResponse MapDraft(AIQuestionDraft d)
    {
        return new AIQuestionDraftItemResponse
        {
            DraftId = d.DraftId,
            BatchId = d.BatchId,
            SourceLessonId = d.SourceLessonId,
            SourceLessonTitle = d.SourceLesson?.Title,
            SourceSectionId = d.SourceLesson?.SectionId,
            SourceSectionTitle = d.SourceLesson?.Section?.Title,
            SourceCourseId = d.SourceLesson?.Section?.CourseId,
            SourceCourseTitle = d.SourceLesson?.Section?.Course?.Title,
            Topic = d.Topic,
            SourceText = d.SourceText,
            GeneratedContent = d.GeneratedContent,
            Options = QuestionOptionsHelper.ParseOptions(d.OptionsJson),
            SuggestedAnswer = d.SuggestedAnswer,
            SuggestedExplanation = d.SuggestedExplanation,
            ReviewStatus = d.ReviewStatus,
            ValidationWarning = d.ValidationWarning,
            ApprovedQuestionId = d.ApprovedQuestion?.QuestionId,
            ReviewerName = d.Reviewer?.FullName,
            ReviewedAt = d.ReviewedAt,
            CreatedByName = d.Creator?.FullName ?? string.Empty,
            CreatedAt = d.CreatedAt
        };
    }
}
