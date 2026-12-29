using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Discussions;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class CourseDiscussionService : ICourseDiscussionService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly ICourseDiscussionStore _store;
    private readonly IExamSessionConfigService _examSessionConfigService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly ILogger<CourseDiscussionService> _logger;

    public CourseDiscussionService(
        ApplicationDbContext dbContext,
        ICourseDiscussionStore store,
        IExamSessionConfigService examSessionConfigService,
        IRealtimeNotificationService realtimeNotificationService,
        ILogger<CourseDiscussionService> logger)
    {
        _dbContext = dbContext;
        _store = store;
        _examSessionConfigService = examSessionConfigService;
        _realtimeNotificationService = realtimeNotificationService;
        _logger = logger;
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionBoardResponse? Data)> GetLessonDiscussionAsync(
        int lessonId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var lessonInfo = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.LessonId == lessonId)
            .Select(l => new
            {
                l.LessonId,
                l.Title,
                CourseId = l.Section.CourseId,
                CourseTitle = l.Section.Course.Title
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (lessonInfo is null)
        {
            return (false, "Không tìm thấy bài học.", StatusCodes.Status404NotFound, null);
        }

        if (!isAdmin)
        {
            var enrolled = await HasActiveEnrollmentAsync(currentUserId, lessonInfo.CourseId, cancellationToken);
            if (!enrolled)
            {
                return (
                    false,
                    "Bạn cần đăng ký khóa học để xem và tham gia thảo luận bài học này.",
                    StatusCodes.Status403Forbidden,
                    null);
            }
        }

        var records = await _store.GetByLessonAsync(lessonId, cancellationToken);
        var threads = records.Select(r => MapThread(r, currentUserId, canMutate: true)).ToList();

        return (true, null, StatusCodes.Status200OK, new DiscussionBoardResponse
        {
            ScopeType = DiscussionScopeTypes.Lesson,
            CourseId = lessonInfo.CourseId,
            LessonId = lessonInfo.LessonId,
            ScopeTitle = lessonInfo.Title,
            IsLocked = false,
            HasSubmittedAttempt = false,
            CanPost = true,
            TotalThreads = threads.Count,
            Threads = threads
        });
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionBoardResponse? Data)> GetQuizDiscussionAsync(
        int quizId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var access = await EvaluateQuizAccessAsync(quizId, currentUserId, isAdmin, cancellationToken);
        if (!access.Found)
        {
            return (false, "Không tìm thấy bài kiểm tra.", StatusCodes.Status404NotFound, null);
        }

        if (!access.HasEnrollmentAccess)
        {
            return (
                false,
                "Bạn cần đăng ký khóa học để truy cập khu vực bài kiểm tra này.",
                StatusCodes.Status403Forbidden,
                null);
        }

        if (access.IsLocked)
        {
            return (true, null, StatusCodes.Status200OK, new DiscussionBoardResponse
            {
                ScopeType = DiscussionScopeTypes.Quiz,
                CourseId = access.CourseId,
                QuizId = access.QuizId,
                ScopeTitle = access.QuizTitle,
                IsLocked = true,
                LockCode = access.LockCode,
                LockReason = access.LockReason,
                ExamSessionState = access.SessionState,
                ExamCloseAt = access.ExamCloseAt,
                HasSubmittedAttempt = access.HasSubmittedAttempt,
                CanPost = false,
                TotalQuestions = access.TotalQuestions,
                TotalThreads = 0,
                Threads = []
            });
        }

        var records = await _store.GetByQuizAsync(quizId, cancellationToken);
        var threads = records.Select(r => MapThread(r, currentUserId, canMutate: true)).ToList();

        return (true, null, StatusCodes.Status200OK, new DiscussionBoardResponse
        {
            ScopeType = DiscussionScopeTypes.Quiz,
            CourseId = access.CourseId,
            QuizId = access.QuizId,
            ScopeTitle = access.QuizTitle,
            IsLocked = false,
            ExamSessionState = access.SessionState,
            ExamCloseAt = access.ExamCloseAt,
            HasSubmittedAttempt = access.HasSubmittedAttempt,
            CanPost = true,
            TotalQuestions = access.TotalQuestions,
            TotalThreads = threads.Count,
            Threads = threads
        });
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadItemResponse? Data)> CreateThreadAsync(
        CreateDiscussionThreadRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var scopeType = DiscussionScopeTypes.Normalize(request.ScopeType);
        if (scopeType is null)
        {
            return (false, "Phạm vi thảo luận không hợp lệ (chỉ chấp nhận Lesson hoặc Quiz).", StatusCodes.Status400BadRequest, null);
        }

        var content = request.Content?.Trim() ?? string.Empty;
        if (content.Length < 5 || content.Length > 1500)
        {
            return (false, "Nội dung câu hỏi cần từ 5 đến 1500 ký tự.", StatusCodes.Status400BadRequest, null);
        }

        var author = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == currentUserId)
            .Select(u => new { u.FullName, u.Email, u.Role })
            .FirstOrDefaultAsync(cancellationToken);

        if (author is null)
        {
            return (false, "Không tìm thấy thông tin tài khoản.", StatusCodes.Status401Unauthorized, null);
        }

        var authorRole = isAdmin ? "Admin" : "Student";
        var authorName = string.IsNullOrWhiteSpace(author.FullName) ? author.Email : author.FullName.Trim();

        int courseId;
        string courseTitle;
        string scopeTitle;
        int? lessonId = null;
        int? quizId = null;
        int? questionNumber = null;

        if (scopeType == DiscussionScopeTypes.Lesson)
        {
            if (!request.LessonId.HasValue || request.LessonId.Value <= 0)
            {
                return (false, "Thiếu mã bài học để đăng thảo luận.", StatusCodes.Status400BadRequest, null);
            }

            var lessonInfo = await _dbContext.Lessons
                .AsNoTracking()
                .Where(l => l.LessonId == request.LessonId.Value)
                .Select(l => new
                {
                    l.LessonId,
                    l.Title,
                    CourseId = l.Section.CourseId,
                    CourseTitle = l.Section.Course.Title
                })
                .FirstOrDefaultAsync(cancellationToken);

            if (lessonInfo is null)
            {
                return (false, "Không tìm thấy bài học.", StatusCodes.Status404NotFound, null);
            }

            if (!isAdmin && !await HasActiveEnrollmentAsync(currentUserId, lessonInfo.CourseId, cancellationToken))
            {
                return (false, "Bạn cần đăng ký khóa học để đăng câu hỏi trong bài học này.", StatusCodes.Status403Forbidden, null);
            }

            courseId = lessonInfo.CourseId;
            courseTitle = lessonInfo.CourseTitle;
            scopeTitle = lessonInfo.Title;
            lessonId = lessonInfo.LessonId;
        }
        else
        {
            if (!request.QuizId.HasValue || request.QuizId.Value <= 0)
            {
                return (false, "Thiếu mã bài kiểm tra để đăng thảo luận.", StatusCodes.Status400BadRequest, null);
            }

            var access = await EvaluateQuizAccessAsync(request.QuizId.Value, currentUserId, isAdmin, cancellationToken);
            if (!access.Found)
            {
                return (false, "Không tìm thấy bài kiểm tra.", StatusCodes.Status404NotFound, null);
            }

            if (!access.HasEnrollmentAccess)
            {
                return (false, "Bạn cần đăng ký khóa học để tham gia thảo luận.", StatusCodes.Status403Forbidden, null);
            }

            if (access.IsLocked)
            {
                return (false, access.LockReason, access.LockStatusCode, null);
            }

            if (request.QuestionNumber.HasValue)
            {
                if (access.TotalQuestions > 0 && (request.QuestionNumber.Value < 1 || request.QuestionNumber.Value > access.TotalQuestions))
                {
                    return (
                        false,
                        $"Số câu hỏi gắn thẻ phải nằm trong khoảng 1 đến {access.TotalQuestions}.",
                        StatusCodes.Status400BadRequest,
                        null);
                }
                questionNumber = request.QuestionNumber.Value;
            }

            courseId = access.CourseId;
            courseTitle = access.CourseTitle;
            scopeTitle = access.QuizTitle;
            quizId = access.QuizId;
        }

        var created = await _store.CreateThreadAsync(new DiscussionThreadRecord
        {
            CourseId = courseId,
            ScopeType = scopeType,
            LessonId = lessonId,
            QuizId = quizId,
            QuestionNumber = questionNumber,
            UserId = currentUserId,
            AuthorName = authorName,
            AuthorRole = authorRole,
            Content = content
        }, cancellationToken);

        await BroadcastDiscussionEventAsync(
            eventType: AdminNotificationTypes.DiscussionPosted,
            courseId: courseId,
            courseTitle: courseTitle,
            scopeType: scopeType,
            lessonId: lessonId,
            quizId: quizId,
            scopeTitle: scopeTitle,
            actorUserId: currentUserId,
            actorName: authorName,
            actorEmail: author.Email,
            isAdminActor: isAdmin,
            snippet: content,
            cancellationToken: cancellationToken);

        return (true, null, StatusCodes.Status201Created, MapThread(created, currentUserId, canMutate: true));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionThreadItemResponse? Data)> UpdateThreadAsync(
        string threadId,
        UpdateDiscussionThreadRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var content = request.Content?.Trim() ?? string.Empty;
        if (content.Length < 5 || content.Length > 1500)
        {
            return (false, "Nội dung câu hỏi cần từ 5 đến 1500 ký tự.", StatusCodes.Status400BadRequest, null);
        }

        var existing = await _store.GetByIdAsync(threadId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound, null);
        }

        var scopeCheck = await VerifyThreadParticipationAccessAsync(existing, currentUserId, isAdmin, cancellationToken);
        if (!scopeCheck.Allowed)
        {
            return (false, scopeCheck.ErrorMessage, scopeCheck.StatusCode, null);
        }

        var result = await _store.UpdateThreadIfUnrepliedAsync(
            threadId,
            currentUserId,
            content,
            request.QuestionNumber,
            cancellationToken);

        if (!result.Succeeded || result.Record is null)
        {
            return (false, result.ErrorMessage, result.StatusCode, null);
        }

        return (true, null, StatusCodes.Status200OK, MapThread(result.Record, currentUserId, canMutate: true));
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteThreadAsync(
        string threadId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var existing = await _store.GetByIdAsync(threadId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound);
        }

        var scopeCheck = await VerifyThreadParticipationAccessAsync(existing, currentUserId, isAdmin, cancellationToken);
        if (!scopeCheck.Allowed)
        {
            return (false, scopeCheck.ErrorMessage, scopeCheck.StatusCode);
        }

        return await _store.DeleteThreadIfUnrepliedAsync(threadId, currentUserId, cancellationToken);
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyItemResponse? Data)> CreateReplyAsync(
        string threadId,
        CreateDiscussionReplyRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var content = request.Content?.Trim() ?? string.Empty;
        if (content.Length < 2 || content.Length > 1500)
        {
            return (false, "Nội dung trả lời cần từ 2 đến 1500 ký tự.", StatusCodes.Status400BadRequest, null);
        }

        var existing = await _store.GetByIdAsync(threadId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound, null);
        }

        var scopeCheck = await VerifyThreadParticipationAccessAsync(existing, currentUserId, isAdmin, cancellationToken);
        if (!scopeCheck.Allowed)
        {
            return (false, scopeCheck.ErrorMessage, scopeCheck.StatusCode, null);
        }

        var author = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == currentUserId)
            .Select(u => new { u.FullName, u.Email })
            .FirstOrDefaultAsync(cancellationToken);

        if (author is null)
        {
            return (false, "Không tìm thấy thông tin tài khoản.", StatusCodes.Status401Unauthorized, null);
        }

        var authorName = string.IsNullOrWhiteSpace(author.FullName) ? author.Email : author.FullName.Trim();
        var added = await _store.AddReplyAsync(threadId, new DiscussionReplyRecord
        {
            UserId = currentUserId,
            AuthorName = authorName,
            AuthorRole = isAdmin ? "Admin" : "Student",
            Content = content
        }, cancellationToken);

        if (!added.Succeeded || added.Reply is null || added.Thread is null)
        {
            return (false, added.ErrorMessage, added.StatusCode, null);
        }

        await BroadcastDiscussionEventAsync(
            eventType: AdminNotificationTypes.DiscussionReplied,
            courseId: added.Thread.CourseId,
            courseTitle: scopeCheck.CourseTitle,
            scopeType: added.Thread.ScopeType,
            lessonId: added.Thread.LessonId,
            quizId: added.Thread.QuizId,
            scopeTitle: scopeCheck.ScopeTitle,
            actorUserId: currentUserId,
            actorName: authorName,
            actorEmail: author.Email,
            isAdminActor: isAdmin,
            snippet: content,
            cancellationToken: cancellationToken);

        return (true, null, StatusCodes.Status201Created, new DiscussionReplyItemResponse
        {
            ReplyId = added.Reply.ReplyId,
            UserId = added.Reply.UserId,
            AuthorName = added.Reply.AuthorName,
            AuthorRole = added.Reply.AuthorRole,
            Content = added.Reply.Content,
            CreatedAt = added.Reply.CreatedAt,
            UpdatedAt = added.Reply.UpdatedAt,
            CanEdit = true,
            CanDelete = true
        });
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode, DiscussionReplyItemResponse? Data)> UpdateReplyAsync(
        string threadId,
        string replyId,
        UpdateDiscussionReplyRequest request,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var content = request.Content?.Trim() ?? string.Empty;
        if (content.Length < 2 || content.Length > 1500)
        {
            return (false, "Nội dung trả lời cần từ 2 đến 1500 ký tự.", StatusCodes.Status400BadRequest, null);
        }

        var existing = await _store.GetByIdAsync(threadId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound, null);
        }

        var scopeCheck = await VerifyThreadParticipationAccessAsync(existing, currentUserId, isAdmin, cancellationToken);
        if (!scopeCheck.Allowed)
        {
            return (false, scopeCheck.ErrorMessage, scopeCheck.StatusCode, null);
        }

        var updated = await _store.UpdateReplyIfLatestAsync(
            threadId,
            replyId,
            currentUserId,
            content,
            cancellationToken);

        if (!updated.Succeeded || updated.Reply is null)
        {
            return (false, updated.ErrorMessage, updated.StatusCode, null);
        }

        return (true, null, StatusCodes.Status200OK, new DiscussionReplyItemResponse
        {
            ReplyId = updated.Reply.ReplyId,
            UserId = updated.Reply.UserId,
            AuthorName = updated.Reply.AuthorName,
            AuthorRole = updated.Reply.AuthorRole,
            Content = updated.Reply.Content,
            CreatedAt = updated.Reply.CreatedAt,
            UpdatedAt = updated.Reply.UpdatedAt,
            CanEdit = true,
            CanDelete = true
        });
    }

    public async Task<(bool Succeeded, string? ErrorMessage, int StatusCode)> DeleteReplyAsync(
        string threadId,
        string replyId,
        int currentUserId,
        bool isAdmin,
        CancellationToken cancellationToken = default)
    {
        var existing = await _store.GetByIdAsync(threadId, cancellationToken);
        if (existing is null)
        {
            return (false, "Không tìm thấy câu hỏi thảo luận.", StatusCodes.Status404NotFound);
        }

        var scopeCheck = await VerifyThreadParticipationAccessAsync(existing, currentUserId, isAdmin, cancellationToken);
        if (!scopeCheck.Allowed)
        {
            return (false, scopeCheck.ErrorMessage, scopeCheck.StatusCode);
        }

        return await _store.DeleteReplyIfLatestAsync(threadId, replyId, currentUserId, cancellationToken);
    }

    private async Task<bool> HasActiveEnrollmentAsync(int userId, int courseId, CancellationToken ct)
    {
        return await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(e => e.UserId == userId && e.CourseId == courseId && e.Status == "Active", ct);
    }

    private async Task<QuizAccessEvaluation> EvaluateQuizAccessAsync(
        int quizId,
        int currentUserId,
        bool isAdmin,
        CancellationToken ct)
    {
        var quiz = await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => q.QuizId == quizId)
            .Select(q => new
            {
                q.QuizId,
                q.CourseId,
                CourseTitle = q.Course.Title,
                q.Title,
                q.Status,
                q.IsRequiredForCertificate,
                q.ShowAnswersAfterSubmit,
                TotalQuestions = q.QuizQuestions.Count
            })
            .FirstOrDefaultAsync(ct);

        if (quiz is null)
        {
            return new QuizAccessEvaluation { Found = false };
        }

        var config = await _examSessionConfigService.GetAsync(
            quiz.QuizId,
            quiz.IsRequiredForCertificate,
            quiz.ShowAnswersAfterSubmit,
            ct);

        var sessionState = _examSessionConfigService.ComputeSessionState(quiz.Status, config, DateTime.UtcNow);

        var hasSubmittedAttempt = await _dbContext.QuizAttempts
            .AsNoTracking()
            .AnyAsync(
                a => a.QuizId == quiz.QuizId
                     && a.UserId == currentUserId
                     && a.SubmittedAt != null,
                ct);

        if (isAdmin)
        {
            var lockedForAdmin = !string.Equals(sessionState, ExamSessionStates.Closed, StringComparison.OrdinalIgnoreCase);
            return new QuizAccessEvaluation
            {
                Found = true,
                HasEnrollmentAccess = true,
                CourseId = quiz.CourseId,
                CourseTitle = quiz.CourseTitle,
                QuizId = quiz.QuizId,
                QuizTitle = quiz.Title,
                TotalQuestions = quiz.TotalQuestions,
                SessionState = sessionState,
                ExamCloseAt = config.CloseAt,
                HasSubmittedAttempt = true,
                IsLocked = lockedForAdmin,
                LockCode = lockedForAdmin ? DiscussionLockCodes.ExamOpen : null,
                LockReason = lockedForAdmin
                    ? "Đợt kiểm tra chưa đóng/khóa nên thảo luận đang tạm khóa để chống lộ đề. Khu vực này sẽ tự động mở ngay khi bài kiểm tra đóng hoặc bị khóa."
                    : null,
                LockStatusCode = StatusCodes.Status409Conflict
            };
        }

        var enrolled = await HasActiveEnrollmentAsync(currentUserId, quiz.CourseId, ct);
        if (!enrolled)
        {
            return new QuizAccessEvaluation
            {
                Found = true,
                HasEnrollmentAccess = false
            };
        }

        // Quy tắc 1: Bài kiểm tra đang mở / sắp mở / bản nháp -> Khóa hoàn toàn chống lộ đề
        if (!string.Equals(sessionState, ExamSessionStates.Closed, StringComparison.OrdinalIgnoreCase))
        {
            var reason = config.CloseAt.HasValue
                ? "Bài kiểm tra đang mở để các thí sinh làm bài theo khung giờ riêng. Để đảm bảo công bằng và chống lộ đề, khu vực thảo luận chỉ tự động mở sau khi bài kiểm tra bị khóa."
                : "Bài kiểm tra đang mở để các thí sinh làm bài. Để chống lộ đề, khu vực thảo luận chỉ mở sau khi quản trị viên đóng/khóa bài kiểm tra.";

            return new QuizAccessEvaluation
            {
                Found = true,
                HasEnrollmentAccess = true,
                CourseId = quiz.CourseId,
                CourseTitle = quiz.CourseTitle,
                QuizId = quiz.QuizId,
                QuizTitle = quiz.Title,
                TotalQuestions = quiz.TotalQuestions,
                SessionState = sessionState,
                ExamCloseAt = config.CloseAt,
                HasSubmittedAttempt = hasSubmittedAttempt,
                IsLocked = true,
                LockCode = DiscussionLockCodes.ExamOpen,
                LockReason = reason,
                LockStatusCode = StatusCodes.Status409Conflict
            };
        }

        // Quy tắc 2: Chính sách chỉ hiện điểm -> Không mở thảo luận lộ đáp án
        if (string.Equals(config.ResultDisplayPolicy, ExamResultDisplayPolicies.ScoreOnly, StringComparison.OrdinalIgnoreCase))
        {
            return new QuizAccessEvaluation
            {
                Found = true,
                HasEnrollmentAccess = true,
                CourseId = quiz.CourseId,
                CourseTitle = quiz.CourseTitle,
                QuizId = quiz.QuizId,
                QuizTitle = quiz.Title,
                TotalQuestions = quiz.TotalQuestions,
                SessionState = sessionState,
                ExamCloseAt = config.CloseAt,
                HasSubmittedAttempt = hasSubmittedAttempt,
                IsLocked = true,
                LockCode = DiscussionLockCodes.ScoreOnly,
                LockReason = "Đợt kiểm tra áp dụng chính sách bảo mật chỉ hiển thị điểm số nên khu vực thảo luận đáp án không mở.",
                LockStatusCode = StatusCodes.Status403Forbidden
            };
        }

        // Quy tắc 3: Chỉ học viên ĐÃ LÀM VÀ NỘP BÀI kiểm tra này mới được vào thảo luận
        if (!hasSubmittedAttempt)
        {
            return new QuizAccessEvaluation
            {
                Found = true,
                HasEnrollmentAccess = true,
                CourseId = quiz.CourseId,
                CourseTitle = quiz.CourseTitle,
                QuizId = quiz.QuizId,
                QuizTitle = quiz.Title,
                TotalQuestions = quiz.TotalQuestions,
                SessionState = sessionState,
                ExamCloseAt = config.CloseAt,
                HasSubmittedAttempt = false,
                IsLocked = true,
                LockCode = DiscussionLockCodes.NotAttempted,
                LockReason = "Chỉ những học viên đã làm và nộp bài kiểm tra này mới được vào xem và tham gia thảo luận.",
                LockStatusCode = StatusCodes.Status403Forbidden
            };
        }

        return new QuizAccessEvaluation
        {
            Found = true,
            HasEnrollmentAccess = true,
            CourseId = quiz.CourseId,
            CourseTitle = quiz.CourseTitle,
            QuizId = quiz.QuizId,
            QuizTitle = quiz.Title,
            TotalQuestions = quiz.TotalQuestions,
            SessionState = sessionState,
            ExamCloseAt = config.CloseAt,
            HasSubmittedAttempt = true,
            IsLocked = false
        };
    }

    private async Task<(bool Allowed, string? ErrorMessage, int StatusCode, string CourseTitle, string ScopeTitle)> VerifyThreadParticipationAccessAsync(
        DiscussionThreadRecord thread,
        int currentUserId,
        bool isAdmin,
        CancellationToken ct)
    {
        if (string.Equals(thread.ScopeType, DiscussionScopeTypes.Quiz, StringComparison.OrdinalIgnoreCase) && thread.QuizId.HasValue)
        {
            var access = await EvaluateQuizAccessAsync(thread.QuizId.Value, currentUserId, isAdmin, ct);
            if (!access.Found)
            {
                return (false, "Không tìm thấy bài kiểm tra của chủ đề này.", StatusCodes.Status404NotFound, string.Empty, string.Empty);
            }
            if (!access.HasEnrollmentAccess)
            {
                return (false, "Bạn cần đăng ký khóa học để thao tác trong khu vực này.", StatusCodes.Status403Forbidden, string.Empty, string.Empty);
            }
            if (access.IsLocked)
            {
                return (false, access.LockReason, access.LockStatusCode, access.CourseTitle, access.QuizTitle);
            }
            return (true, null, StatusCodes.Status200OK, access.CourseTitle, access.QuizTitle);
        }

        if (!isAdmin && !await HasActiveEnrollmentAsync(currentUserId, thread.CourseId, ct))
        {
            return (false, "Bạn cần đăng ký khóa học để tham gia thảo luận.", StatusCodes.Status403Forbidden, string.Empty, string.Empty);
        }

        var meta = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.LessonId == thread.LessonId)
            .Select(l => new { l.Title, CourseTitle = l.Section.Course.Title })
            .FirstOrDefaultAsync(ct);

        return (true, null, StatusCodes.Status200OK, meta?.CourseTitle ?? "Khóa học", meta?.Title ?? "Bài học");
    }

    private static DiscussionThreadItemResponse MapThread(
        DiscussionThreadRecord record,
        int currentUserId,
        bool canMutate)
    {
        var replyCount = record.Replies.Count;
        var canMutateThread = canMutate && record.UserId == currentUserId && replyCount == 0;

        var mappedReplies = new List<DiscussionReplyItemResponse>(replyCount);
        for (var i = 0; i < replyCount; i++)
        {
            var r = record.Replies[i];
            var isLatestReply = i == replyCount - 1;
            var canMutateReply = canMutate && r.UserId == currentUserId && isLatestReply;
            mappedReplies.Add(new DiscussionReplyItemResponse
            {
                ReplyId = r.ReplyId,
                UserId = r.UserId,
                AuthorName = r.AuthorName,
                AuthorRole = r.AuthorRole,
                Content = r.Content,
                CreatedAt = r.CreatedAt,
                UpdatedAt = r.UpdatedAt,
                CanEdit = canMutateReply,
                CanDelete = canMutateReply
            });
        }

        return new DiscussionThreadItemResponse
        {
            ThreadId = record.ThreadId,
            CourseId = record.CourseId,
            ScopeType = record.ScopeType,
            LessonId = record.LessonId,
            QuizId = record.QuizId,
            QuestionNumber = record.QuestionNumber,
            UserId = record.UserId,
            AuthorName = record.AuthorName,
            AuthorRole = record.AuthorRole,
            Content = record.Content,
            CreatedAt = record.CreatedAt,
            UpdatedAt = record.UpdatedAt,
            CanEdit = canMutateThread,
            CanDelete = canMutateThread,
            ReplyCount = replyCount,
            Replies = mappedReplies
        };
    }

    private async Task BroadcastDiscussionEventAsync(
        string eventType,
        int courseId,
        string courseTitle,
        string scopeType,
        int? lessonId,
        int? quizId,
        string scopeTitle,
        int actorUserId,
        string actorName,
        string actorEmail,
        bool isAdminActor,
        string snippet,
        CancellationToken cancellationToken)
    {
        try
        {
            var trimmedSnippet = snippet.Length > 110 ? $"{snippet[..110]}..." : snippet;
            var isQuiz = string.Equals(scopeType, DiscussionScopeTypes.Quiz, StringComparison.OrdinalIgnoreCase);

            var studentTargetUrl = isQuiz && quizId.HasValue
                ? $"/learn/{courseId}/quiz/{quizId.Value}"
                : lessonId.HasValue
                    ? $"/learn/{courseId}/{lessonId.Value}"
                    : $"/learn/{courseId}";

            var adminTargetUrl = isQuiz && quizId.HasValue
                ? $"/admin/quizzes/{quizId.Value}/results"
                : $"/admin/courses/{courseId}/content";

            var title = eventType == AdminNotificationTypes.DiscussionPosted
                ? (isQuiz ? $"Thảo luận mới về đề: {scopeTitle}" : $"Câu hỏi mới trong bài: {scopeTitle}")
                : (isQuiz ? $"Phản hồi mới trong thảo luận đề: {scopeTitle}" : $"Phản hồi mới trong bài: {scopeTitle}");

            var description = $"{actorName}: {trimmedSnippet}";

            List<int> recipientUserIds;
            if (isQuiz && quizId.HasValue)
            {
                // Chỉ gửi thông báo real-time tới học viên ĐÃ LÀM & NỘP bài kiểm tra này và còn Active enrollment
                recipientUserIds = await _dbContext.QuizAttempts
                    .AsNoTracking()
                    .Where(a => a.QuizId == quizId.Value
                                && a.SubmittedAt != null
                                && a.UserId != actorUserId
                                && _dbContext.Enrollments.Any(e =>
                                    e.UserId == a.UserId && e.CourseId == courseId && e.Status == "Active"))
                    .Select(a => a.UserId)
                    .Distinct()
                    .ToListAsync(cancellationToken);
            }
            else
            {
                recipientUserIds = await _dbContext.Enrollments
                    .AsNoTracking()
                    .Where(e => e.CourseId == courseId && e.Status == "Active" && e.UserId != actorUserId)
                    .Select(e => e.UserId)
                    .Distinct()
                    .ToListAsync(cancellationToken);
            }

            if (recipientUserIds.Count > 0)
            {
                await _realtimeNotificationService.NotifyUsersAsync(
                    recipientUserIds,
                    new RealtimeNotificationDto
                    {
                        Id = $"disc-{Guid.NewGuid():N}",
                        Type = eventType,
                        Title = title,
                        Description = description,
                        CourseId = courseId,
                        CourseTitle = courseTitle,
                        StudentName = actorName,
                        StudentEmail = actorEmail,
                        CreatedAt = DateTime.UtcNow,
                        TargetUrl = studentTargetUrl
                    },
                    cancellationToken);
            }

            if (!isAdminActor)
            {
                await _realtimeNotificationService.NotifyAdminsAsync(
                    new RealtimeNotificationDto
                    {
                        Id = $"disc-adm-{Guid.NewGuid():N}",
                        Type = eventType,
                        Title = title,
                        Description = description,
                        CourseId = courseId,
                        CourseTitle = courseTitle,
                        StudentName = actorName,
                        StudentEmail = actorEmail,
                        CreatedAt = DateTime.UtcNow,
                        TargetUrl = adminTargetUrl
                    },
                    cancellationToken);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể phát thông báo SignalR cho sự kiện thảo luận.");
        }
    }

    private sealed class QuizAccessEvaluation
    {
        public bool Found { get; set; }
        public bool HasEnrollmentAccess { get; set; }
        public int CourseId { get; set; }
        public string CourseTitle { get; set; } = string.Empty;
        public int QuizId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public int TotalQuestions { get; set; }
        public string SessionState { get; set; } = ExamSessionStates.Open;
        public DateTime? ExamCloseAt { get; set; }
        public bool HasSubmittedAttempt { get; set; }
        public bool IsLocked { get; set; }
        public string? LockCode { get; set; }
        public string? LockReason { get; set; }
        public int LockStatusCode { get; set; } = StatusCodes.Status403Forbidden;
    }
}
