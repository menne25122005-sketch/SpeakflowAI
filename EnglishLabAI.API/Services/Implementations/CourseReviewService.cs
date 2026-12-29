using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Notifications;
using EnglishLabAI.DTOs.Reviews;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class CourseReviewService : ICourseReviewService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly ICourseReviewStore _store;
    private readonly IAuditLogService _auditLogService;
    private readonly IRealtimeNotificationService _realtimeNotificationService;
    private readonly ILogger<CourseReviewService> _logger;

    public CourseReviewService(
        ApplicationDbContext dbContext,
        ICourseReviewStore store,
        IAuditLogService auditLogService,
        IRealtimeNotificationService realtimeNotificationService,
        ILogger<CourseReviewService> logger)
    {
        _dbContext = dbContext;
        _store = store;
        _auditLogService = auditLogService;
        _realtimeNotificationService = realtimeNotificationService;
        _logger = logger;
    }

    public async Task<PublicCourseReviewListResponse> GetPublicReviewsAsync(
        int? courseId,
        int? rating,
        string? search,
        int? currentUserId,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        await EnsureSampleReviewsSeededAsync(cancellationToken);

        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 50);

        var allRecords = await _store.GetAllAsync(cancellationToken);
        var publishedCourses = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.Status == "Published")
            .Select(c => new { c.CourseId, c.Title, c.Slug, c.Level })
            .ToDictionaryAsync(c => c.CourseId, cancellationToken);

        // Chỉ hiển thị đánh giá thuộc các khóa học đang công khai
        var visibleRecords = allRecords
            .Where(r => publishedCourses.ContainsKey(r.CourseId))
            .OrderByDescending(r => r.CreatedAt)
            .ToList();

        // Tính summary theo phạm vi courseId (nếu lọc khóa học) hoặc toàn hệ thống
        var summaryPool = courseId.HasValue && courseId.Value > 0
            ? visibleRecords.Where(r => r.CourseId == courseId.Value).ToList()
            : visibleRecords;

        var summary = BuildSummary(summaryPool);

        // Lọc theo courseId, rating, search
        IEnumerable<CourseReviewRecord> filtered = summaryPool;
        if (rating.HasValue && rating.Value is >= 1 and <= 5)
        {
            filtered = filtered.Where(r => r.Rating == rating.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filtered = filtered.Where(r =>
                r.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                r.Comment.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (publishedCourses.TryGetValue(r.CourseId, out var cInfo) &&
                 cInfo.Title.Contains(kw, StringComparison.OrdinalIgnoreCase)));
        }

        var filteredList = filtered.ToList();
        var totalFiltered = filteredList.Count;
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalFiltered / (double)safePageSize));
        if (safePage > totalPages)
        {
            safePage = totalPages;
        }

        var pagedItems = filteredList
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(r =>
            {
                var c = publishedCourses[r.CourseId];
                return MapToResponse(r, c.Title, c.Slug, c.Level, includeEmail: false, currentUserId: currentUserId);
            })
            .ToList();

        CourseReviewItemResponse? myReview = null;
        var canSubmitForCourse = false;
        var eligibleCourses = new List<StudentEligibleReviewCourseItem>();

        if (currentUserId.HasValue && currentUserId.Value > 0)
        {
            var uid = currentUserId.Value;
            var utcNow = DateTime.UtcNow;

            var myActiveEnrollments = await _dbContext.Enrollments
                .AsNoTracking()
                .Include(e => e.Course)
                .Where(e => e.UserId == uid &&
                            e.Status == "Active" &&
                            e.Course.Status == "Published" &&
                            (e.ExpiresAt == null || e.ExpiresAt > utcNow))
                .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
                .ToListAsync(cancellationToken);

            var enrolledCourseIds = myActiveEnrollments.Select(e => e.CourseId).Distinct().ToList();
            var progressByCourse = await ComputeProgressByCourseAsync(uid, enrolledCourseIds, cancellationToken);
            var myReviewByCourse = visibleRecords
                .Where(r => r.UserId == uid)
                .GroupBy(r => r.CourseId)
                .ToDictionary(g => g.Key, g => g.First());

            foreach (var e in myActiveEnrollments)
            {
                myReviewByCourse.TryGetValue(e.CourseId, out var existingRev);
                eligibleCourses.Add(new StudentEligibleReviewCourseItem
                {
                    CourseId = e.CourseId,
                    CourseTitle = e.Course.Title,
                    CourseSlug = e.Course.Slug,
                    CourseLevel = e.Course.Level,
                    ProgressPercent = progressByCourse.GetValueOrDefault(e.CourseId),
                    ExistingReviewId = existingRev?.ReviewId,
                    ExistingRating = existingRev?.Rating,
                    EditCount = existingRev?.EditCount ?? 0
                });
            }

            if (courseId.HasValue && courseId.Value > 0)
            {
                var isEnrolled = enrolledCourseIds.Contains(courseId.Value);
                if (myReviewByCourse.TryGetValue(courseId.Value, out var own) &&
                    publishedCourses.TryGetValue(courseId.Value, out var cInfo))
                {
                    myReview = MapToResponse(own, cInfo.Title, cInfo.Slug, cInfo.Level, includeEmail: false, currentUserId: uid);
                    canSubmitForCourse = false;
                }
                else
                {
                    canSubmitForCourse = isEnrolled;
                }
            }
        }

        return new PublicCourseReviewListResponse
        {
            Summary = summary,
            MyReview = myReview,
            CanSubmitReviewForCourse = canSubmitForCourse,
            EligibleCourses = eligibleCourses,
            Page = safePage,
            PageSize = safePageSize,
            TotalFilteredCount = totalFiltered,
            TotalPages = totalPages,
            Items = pagedItems
        };
    }

    public async Task<QuizServiceResult<CourseReviewItemResponse>> CreateReviewAsync(
        int userId,
        CreateCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        await EnsureSampleReviewsSeededAsync(cancellationToken);

        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == request.CourseId, cancellationToken);

        if (course is null || !string.Equals(course.Status, "Published", StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<CourseReviewItemResponse>.NotFound("Không tìm thấy khóa học công khai để đánh giá.");
        }

        var utcNow = DateTime.UtcNow;
        var hasActiveEnrollment = await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.UserId == userId &&
                     e.CourseId == request.CourseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);

        if (!hasActiveEnrollment)
        {
            return QuizServiceResult<CourseReviewItemResponse>.Forbidden(
                "Chỉ học viên đã đăng ký khóa học này mới có thể gửi đánh giá.");
        }

        var user = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == userId, cancellationToken);

        if (user is null)
        {
            return QuizServiceResult<CourseReviewItemResponse>.NotFound("Không tìm thấy tài khoản học viên.");
        }

        var progressMap = await ComputeProgressByCourseAsync(userId, [request.CourseId], cancellationToken);
        var progressPercent = progressMap.GetValueOrDefault(request.CourseId);

        var (succeeded, errorMessage, created) = await _store.CreateAsync(
            new CourseReviewRecord
            {
                CourseId = course.CourseId,
                UserId = user.UserId,
                StudentName = user.FullName,
                StudentEmail = user.Email,
                Rating = Math.Clamp(request.Rating, 1, 5),
                Comment = request.Comment.Trim(),
                ProgressPercentAtReview = progressPercent
            },
            cancellationToken);

        if (!succeeded || created is null)
        {
            return QuizServiceResult<CourseReviewItemResponse>.Conflict(
                errorMessage ?? "Bạn đã gửi đánh giá cho khóa học này rồi.");
        }

        // Thông báo Real-time tới Admin (fail-safe)
        try
        {
            await _realtimeNotificationService.NotifyAdminsAsync(
                new RealtimeNotificationDto
                {
                    Id = $"rev-{created.ReviewId}",
                    Type = AdminNotificationTypes.CourseReviewCreated,
                    Title = $"{user.FullName} vừa đánh giá {created.Rating}★ khóa học",
                    Description = $"Khóa \"{course.Title}\": {(created.Comment.Length > 90 ? created.Comment[..90] + "..." : created.Comment)}",
                    CourseId = course.CourseId,
                    CourseTitle = course.Title,
                    StudentName = user.FullName,
                    StudentEmail = user.Email,
                    CreatedAt = created.CreatedAt,
                    TargetUrl = "/admin/reviews"
                },
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi SignalR khi thông báo đánh giá mới {ReviewId}", created.ReviewId);
        }

        return QuizServiceResult<CourseReviewItemResponse>.Ok(
            MapToResponse(created, course.Title, course.Slug, course.Level, includeEmail: false, currentUserId: userId));
    }

    public async Task<QuizServiceResult<CourseReviewItemResponse>> UpdateReviewOnceAsync(
        string reviewId,
        int userId,
        UpdateCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(reviewId))
        {
            return QuizServiceResult<CourseReviewItemResponse>.BadRequest("Mã đánh giá không hợp lệ.");
        }

        var existingAll = await _store.GetAllAsync(cancellationToken);
        var target = existingAll.FirstOrDefault(r =>
            string.Equals(r.ReviewId, reviewId.Trim(), StringComparison.OrdinalIgnoreCase));

        if (target is null)
        {
            return QuizServiceResult<CourseReviewItemResponse>.NotFound("Không tìm thấy đánh giá cần chỉnh sửa.");
        }

        var progressMap = await ComputeProgressByCourseAsync(userId, [target.CourseId], cancellationToken);
        var latestProgress = Math.Max(target.ProgressPercentAtReview, progressMap.GetValueOrDefault(target.CourseId));

        var (succeeded, errorMessage, statusCode, updated) = await _store.UpdateByStudentOnceAsync(
            reviewId.Trim(),
            userId,
            request.Rating,
            request.Comment,
            latestProgress,
            cancellationToken);

        if (!succeeded || updated is null)
        {
            return statusCode switch
            {
                StatusCodes.Status404NotFound => QuizServiceResult<CourseReviewItemResponse>.NotFound(errorMessage ?? "Không tìm thấy đánh giá."),
                StatusCodes.Status403Forbidden => QuizServiceResult<CourseReviewItemResponse>.Forbidden(errorMessage ?? "Không có quyền chỉnh sửa đánh giá."),
                StatusCodes.Status409Conflict => QuizServiceResult<CourseReviewItemResponse>.Conflict(errorMessage ?? "Bạn đã hết lượt chỉnh sửa đánh giá."),
                _ => QuizServiceResult<CourseReviewItemResponse>.BadRequest(errorMessage ?? "Không thể chỉnh sửa đánh giá.")
            };
        }

        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == updated.CourseId)
            .Select(c => new { c.Title, c.Slug, c.Level })
            .FirstOrDefaultAsync(cancellationToken);

        return QuizServiceResult<CourseReviewItemResponse>.Ok(
            MapToResponse(
                updated,
                course?.Title ?? $"Khóa học #{updated.CourseId}",
                course?.Slug ?? updated.CourseId.ToString(),
                course?.Level ?? string.Empty,
                includeEmail: false,
                currentUserId: userId));
    }

    public async Task<AdminCourseReviewListResponse> GetAdminReviewsAsync(
        int? courseId,
        int? rating,
        string? replyStatus,
        string? search,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        await EnsureSampleReviewsSeededAsync(cancellationToken);

        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 50);

        var allRecords = (await _store.GetAllAsync(cancellationToken))
            .OrderByDescending(r => r.CreatedAt)
            .ToList();

        var courseIds = allRecords.Select(r => r.CourseId).Distinct().ToList();
        var coursesMap = courseIds.Count == 0
            ? new Dictionary<int, (string Title, string Slug, string Level)>()
            : await _dbContext.Courses
                .AsNoTracking()
                .Where(c => courseIds.Contains(c.CourseId))
                .ToDictionaryAsync(c => c.CourseId, c => (c.Title, c.Slug, c.Level), cancellationToken);

        var totalReviews = allRecords.Count;
        var avgRating = totalReviews > 0
            ? Math.Round((decimal)allRecords.Average(r => r.Rating), 1)
            : 0m;
        var repliedCount = allRecords.Count(r => !string.IsNullOrWhiteSpace(r.AdminReply));
        var unrepliedCount = totalReviews - repliedCount;

        IEnumerable<CourseReviewRecord> filtered = allRecords;

        if (courseId.HasValue && courseId.Value > 0)
        {
            filtered = filtered.Where(r => r.CourseId == courseId.Value);
        }

        if (rating.HasValue && rating.Value is >= 1 and <= 5)
        {
            filtered = filtered.Where(r => r.Rating == rating.Value);
        }

        if (!string.IsNullOrWhiteSpace(replyStatus))
        {
            var rs = replyStatus.Trim();
            if (string.Equals(rs, "Replied", StringComparison.OrdinalIgnoreCase))
            {
                filtered = filtered.Where(r => !string.IsNullOrWhiteSpace(r.AdminReply));
            }
            else if (string.Equals(rs, "Unreplied", StringComparison.OrdinalIgnoreCase))
            {
                filtered = filtered.Where(r => string.IsNullOrWhiteSpace(r.AdminReply));
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            filtered = filtered.Where(r =>
                r.StudentName.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (r.StudentEmail != null && r.StudentEmail.Contains(kw, StringComparison.OrdinalIgnoreCase)) ||
                r.Comment.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                (r.AdminReply != null && r.AdminReply.Contains(kw, StringComparison.OrdinalIgnoreCase)) ||
                (coursesMap.TryGetValue(r.CourseId, out var c) &&
                 c.Title.Contains(kw, StringComparison.OrdinalIgnoreCase)));
        }

        var filteredList = filtered.ToList();
        var totalFiltered = filteredList.Count;
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalFiltered / (double)safePageSize));
        if (safePage > totalPages)
        {
            safePage = totalPages;
        }

        var pagedItems = filteredList
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(r =>
            {
                coursesMap.TryGetValue(r.CourseId, out var c);
                return MapToResponse(
                    r,
                    string.IsNullOrWhiteSpace(c.Title) ? $"Khóa học #{r.CourseId}" : c.Title,
                    string.IsNullOrWhiteSpace(c.Slug) ? r.CourseId.ToString() : c.Slug,
                    c.Level ?? string.Empty,
                    includeEmail: true,
                    currentUserId: null);
            })
            .ToList();

        return new AdminCourseReviewListResponse
        {
            TotalReviews = totalReviews,
            AverageRating = avgRating,
            UnrepliedCount = unrepliedCount,
            RepliedCount = repliedCount,
            Page = safePage,
            PageSize = safePageSize,
            TotalFilteredCount = totalFiltered,
            TotalPages = totalPages,
            Items = pagedItems
        };
    }

    public async Task<QuizServiceResult<CourseReviewItemResponse>> ReplyReviewOnceAsync(
        string reviewId,
        int adminUserId,
        AdminReplyCourseReviewRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(reviewId))
        {
            return QuizServiceResult<CourseReviewItemResponse>.BadRequest("Mã đánh giá không hợp lệ.");
        }

        var admin = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == adminUserId, cancellationToken);
        var adminDisplayName = string.IsNullOrWhiteSpace(admin?.FullName)
            ? "Ban Đào tạo English Lab AI"
            : admin.FullName.Trim();

        var (succeeded, errorMessage, statusCode, updated) = await _store.ReplyByAdminOnceAsync(
            reviewId.Trim(),
            adminUserId,
            adminDisplayName,
            request.Reply,
            cancellationToken);

        if (!succeeded || updated is null)
        {
            return statusCode switch
            {
                StatusCodes.Status404NotFound => QuizServiceResult<CourseReviewItemResponse>.NotFound(errorMessage ?? "Không tìm thấy đánh giá."),
                StatusCodes.Status409Conflict => QuizServiceResult<CourseReviewItemResponse>.Conflict(errorMessage ?? "Đánh giá này đã được trả lời trước đó."),
                _ => QuizServiceResult<CourseReviewItemResponse>.BadRequest(errorMessage ?? "Không thể gửi phản hồi.")
            };
        }

        var course = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.CourseId == updated.CourseId)
            .Select(c => new { c.CourseId, c.Title, c.Slug, c.Level })
            .FirstOrDefaultAsync(cancellationToken);

        await _auditLogService.LogAsync(
            adminUserId,
            "ReplyCourseReview",
            "CourseReview",
            updated.CourseId,
            new
            {
                updated.ReviewId,
                updated.CourseId,
                updated.UserId,
                updated.Rating,
                ReplyPreview = updated.AdminReply?.Length > 120 ? updated.AdminReply[..120] : updated.AdminReply
            },
            cancellationToken);

        // Thông báo Real-time tới học viên (fail-safe)
        try
        {
            await _realtimeNotificationService.NotifyUserAsync(
                updated.UserId,
                new RealtimeNotificationDto
                {
                    Id = $"rev-reply-{updated.ReviewId}",
                    Type = AdminNotificationTypes.CourseReviewReplied,
                    Title = "Ban Đào tạo đã phản hồi đánh giá của bạn",
                    Description = $"Đánh giá của bạn tại khóa \"{course?.Title ?? "English Lab AI"}\" vừa nhận được phản hồi.",
                    CourseId = updated.CourseId,
                    CourseTitle = course?.Title ?? string.Empty,
                    StudentName = updated.StudentName,
                    StudentEmail = updated.StudentEmail ?? string.Empty,
                    CreatedAt = updated.AdminRepliedAt ?? DateTime.UtcNow,
                    TargetUrl = course is not null ? $"/courses/{course.Slug}#reviews" : "/reviews"
                },
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Bỏ qua lỗi SignalR khi báo học viên về phản hồi đánh giá {ReviewId}", updated.ReviewId);
        }

        return QuizServiceResult<CourseReviewItemResponse>.Ok(
            MapToResponse(
                updated,
                course?.Title ?? $"Khóa học #{updated.CourseId}",
                course?.Slug ?? updated.CourseId.ToString(),
                course?.Level ?? string.Empty,
                includeEmail: true,
                currentUserId: null));
    }

    private async Task EnsureSampleReviewsSeededAsync(CancellationToken cancellationToken)
    {
        var existing = await _store.GetAllAsync(cancellationToken);
        if (existing.Count > 0)
        {
            return;
        }

        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.User)
            .Include(e => e.Course)
            .Where(e => e.Status == "Active" &&
                        e.Course.Status == "Published" &&
                        e.User.Role == "Student")
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .Take(8)
            .ToListAsync(cancellationToken);

        if (enrollments.Count == 0)
        {
            return;
        }

        var sampleTemplates = new (int Rating, string Comment, int Progress, string? AdminReply)[]
        {
            (
                5,
                "Giáo trình chia chương và bài học rất rõ ràng. Mình thích nhất phần làm bài kiểm tra xong có AI chỉ ra chính xác sai ở chủ điểm ngữ pháp nào và cách làm từng bước cho lần sau, học vào đầu nhanh hơn hẳn.",
                100,
                "Cảm ơn bạn đã tin tưởng đồng hành cùng English Lab AI! Chúc bạn giữ vững phong độ và áp dụng thật tốt kiến thức vào công việc cũng như kỳ thi sắp tới."
            ),
            (
                5,
                "Video bài giảng dễ hiểu, có lưu tự động vị trí xem nên hôm nào bận vẫn quay lại học tiếp đúng đoạn đang dở. Tài liệu PDF đính kèm tóm tắt công thức rất gọn.",
                85,
                "English Lab AI rất vui khi tính năng lưu tiến độ và bộ tài liệu hỗ trợ hiệu quả cho lịch học của bạn. Nếu cần giải đáp thêm trong quá trình luyện đề, đừng ngần ngại nhắn cho đội ngũ nhé!"
            ),
            (
                4,
                "Nội dung bài học bám sát thực tế và phần ôn lại các câu từng làm sai cực kỳ hữu ích. Mình mong sắp tới hệ thống bổ sung thêm nhiều đề thi thử thời lượng dài hơn nữa.",
                72,
                null
            ),
            (
                5,
                "Hoàn thành khóa học xong nhận ngay chứng chỉ PDF có số chứng chỉ và mã QR xác thực để đính kèm CV rất chuyên nghiệp. Rất xứng đáng với học phí.",
                100,
                "Chúc mừng bạn đã xuất sắc hoàn thành khóa học và nhận chứng chỉ! Cảm ơn bạn đã chia sẻ trải nghiệm tích cực cùng cộng đồng học viên English Lab AI."
            ),
            (
                4,
                "Lộ trình từ dễ đến khó hợp lý cho người mất gốc lấy lại nền tảng. Phần giải thích từ vựng và ví dụ minh họa mới giúp mình đỡ nhầm các cặp từ dễ sai.",
                60,
                null
            ),
            (
                5,
                "Hỗ trợ phản hồi rất nhanh, các đợt đánh giá giữa khóa giúp mình kiểm tra lại kiến thức sau từng chương thay vì đợi tới cuối khóa mới ôn.",
                90,
                null
            )
        };

        var seenPairs = new HashSet<(int UserId, int CourseId)>();
        var seeds = new List<CourseReviewRecord>();
        var now = DateTime.UtcNow;

        for (var i = 0; i < enrollments.Count && seeds.Count < sampleTemplates.Length; i++)
        {
            var e = enrollments[i];
            if (!seenPairs.Add((e.UserId, e.CourseId)))
            {
                continue;
            }

            var tpl = sampleTemplates[seeds.Count];
            var createdAt = now.AddDays(-(sampleTemplates.Length - seeds.Count)).AddHours(-2);
            seeds.Add(new CourseReviewRecord
            {
                ReviewId = $"rev_seed_{seeds.Count + 1:D2}",
                CourseId = e.CourseId,
                UserId = e.UserId,
                StudentName = e.User.FullName,
                StudentEmail = e.User.Email,
                Rating = tpl.Rating,
                Comment = tpl.Comment,
                ProgressPercentAtReview = tpl.Progress,
                EditCount = 0,
                CreatedAt = createdAt,
                UpdatedAt = null,
                AdminReply = tpl.AdminReply,
                AdminRepliedByName = tpl.AdminReply is not null ? "Ban Đào tạo English Lab AI" : null,
                AdminRepliedAt = tpl.AdminReply is not null ? createdAt.AddHours(3) : null
            });
        }

        if (seeds.Count > 0)
        {
            await _store.SeedIfEmptyAsync(seeds, cancellationToken);
        }
    }

    private async Task<Dictionary<int, int>> ComputeProgressByCourseAsync(
        int userId,
        List<int> courseIds,
        CancellationToken cancellationToken)
    {
        var result = new Dictionary<int, int>();
        if (courseIds.Count == 0)
        {
            return result;
        }

        var progresses = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId &&
                         courseIds.Contains(lp.Lesson.Section.CourseId) &&
                         lp.Lesson.IsCountedForProgress)
            .Select(lp => new { CourseId = lp.Lesson.Section.CourseId, lp.Status })
            .ToListAsync(cancellationToken);

        foreach (var g in progresses.GroupBy(p => p.CourseId))
        {
            var total = g.Count();
            var completed = g.Count(x => x.Status == "Completed");
            result[g.Key] = total > 0 ? (int)Math.Round(completed * 100d / total) : 0;
        }

        return result;
    }

    private static CourseReviewSummaryResponse BuildSummary(List<CourseReviewRecord> records)
    {
        var total = records.Count;
        return new CourseReviewSummaryResponse
        {
            TotalReviews = total,
            AverageRating = total > 0 ? Math.Round((decimal)records.Average(r => r.Rating), 1) : 0m,
            FiveStarCount = records.Count(r => r.Rating == 5),
            FourStarCount = records.Count(r => r.Rating == 4),
            ThreeStarCount = records.Count(r => r.Rating == 3),
            TwoStarCount = records.Count(r => r.Rating == 2),
            OneStarCount = records.Count(r => r.Rating == 1),
            RepliedCount = records.Count(r => !string.IsNullOrWhiteSpace(r.AdminReply))
        };
    }

    private static CourseReviewItemResponse MapToResponse(
        CourseReviewRecord r,
        string courseTitle,
        string courseSlug,
        string courseLevel,
        bool includeEmail,
        int? currentUserId)
    {
        return new CourseReviewItemResponse
        {
            ReviewId = r.ReviewId,
            CourseId = r.CourseId,
            CourseTitle = courseTitle,
            CourseSlug = courseSlug,
            CourseLevel = courseLevel,
            UserId = r.UserId,
            StudentName = r.StudentName,
            StudentEmail = includeEmail ? r.StudentEmail : null,
            Rating = r.Rating,
            Comment = r.Comment,
            ProgressPercentAtReview = r.ProgressPercentAtReview,
            EditCount = r.EditCount,
            CanEdit = currentUserId.HasValue && r.UserId == currentUserId.Value && r.EditCount < 1,
            CreatedAt = r.CreatedAt,
            UpdatedAt = r.UpdatedAt,
            AdminReply = r.AdminReply,
            AdminRepliedByName = r.AdminRepliedByName,
            AdminRepliedAt = r.AdminRepliedAt
        };
    }
}
