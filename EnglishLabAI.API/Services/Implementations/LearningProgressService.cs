using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Learning;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class LearningProgressService : ILearningProgressService
{
    private const decimal LessonCompletionThresholdPercent = 90m;

    private readonly ApplicationDbContext _dbContext;
    private readonly IFileStorageService _fileStorage;
    private readonly ICertificateService _certificateService;
    private readonly IExamSessionConfigService _examSessionConfigService;
    private readonly IAcademicEvaluationService _academicEvaluationService;
    private readonly ICourseReviewStore _courseReviewStore;

    public LearningProgressService(
        ApplicationDbContext dbContext,
        IFileStorageService fileStorage,
        ICertificateService certificateService,
        IExamSessionConfigService examSessionConfigService,
        IAcademicEvaluationService academicEvaluationService,
        ICourseReviewStore courseReviewStore)
    {
        _dbContext = dbContext;
        _fileStorage = fileStorage;
        _certificateService = certificateService;
        _examSessionConfigService = examSessionConfigService;
        _academicEvaluationService = academicEvaluationService;
        _courseReviewStore = courseReviewStore;
    }

    public async Task<CourseCatalogResponse> GetPublishedCatalogAsync(
        string? search,
        string? levelFilter,
        int? programDetailId,
        int? currentUserId,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.Status == "Published");

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(c =>
                EF.Functions.ILike(c.Title, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (c.Description != null && EF.Functions.ILike(c.Description, pattern, PostgreSqlSearchHelper.EscapeChar)));
        }

        if (!string.IsNullOrWhiteSpace(levelFilter))
        {
            var level = levelFilter.Trim();
            query = query.Where(c => c.Level == level);
        }

        if (programDetailId.HasValue)
        {
            query = query.Where(c => c.ProgramDetailId == programDetailId.Value);
        }

        var enrolledCourseIds = currentUserId.HasValue
            ? (await _dbContext.Enrollments
                .AsNoTracking()
                .Where(e => e.UserId == currentUserId.Value && e.Status == "Active")
                .Select(e => e.CourseId)
                .ToListAsync(cancellationToken)).ToHashSet()
            : new HashSet<int>();

        var courses = await query
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new PublicCourseCardResponse
            {
                CourseId = c.CourseId,
                Title = c.Title,
                Slug = c.Slug,
                Description = c.Description,
                Level = c.Level,
                ProgramDetailId = c.ProgramDetailId,
                ProgramCode = c.ProgramDetail != null ? c.ProgramDetail.Code : null,
                ProgramName = c.ProgramDetail != null ? c.ProgramDetail.Name : null,
                Price = c.Price,
                ThumbnailUrl = c.ThumbnailUrl,
                LessonCount = c.Sections
                    .Where(s => s.IsActive)
                    .SelectMany(s => s.Lessons)
                    .Count(l => l.IsActive),
                TotalDurationSeconds = c.Sections
                    .Where(s => s.IsActive)
                    .SelectMany(s => s.Lessons)
                    .Where(l => l.IsActive)
                    .Sum(l => (int?)l.DurationSeconds) ?? 0,
                CreatedAt = c.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var courseIds = courses.Select(c => c.CourseId).ToList();

        var enrollmentCounts = courseIds.Count == 0
            ? new Dictionary<int, int>()
            : await _dbContext.Enrollments
                .AsNoTracking()
                .Where(e => e.Status == "Active" && courseIds.Contains(e.CourseId))
                .GroupBy(e => e.CourseId)
                .Select(g => new { CourseId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.CourseId, x => x.Count, cancellationToken);

        var allReviews = courseIds.Count == 0
            ? []
            : await _courseReviewStore.GetAllAsync(cancellationToken);

        var reviewStatsByCourse = allReviews
            .Where(r => courseIds.Contains(r.CourseId))
            .GroupBy(r => r.CourseId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Count = g.Count(),
                    Avg = Math.Round(g.Average(r => r.Rating), 1)
                });

        var popularityScores = new Dictionary<int, double>(courses.Count);
        foreach (var item in courses)
        {
            item.IsEnrolled = enrolledCourseIds.Contains(item.CourseId);
            if (reviewStatsByCourse.TryGetValue(item.CourseId, out var rStat))
            {
                item.ReviewCount = rStat.Count;
                item.AverageRating = rStat.Avg;
            }
            var enrollCnt = enrollmentCounts.GetValueOrDefault(item.CourseId, 0);
            popularityScores[item.CourseId] =
                enrollCnt * 2.0 + item.ReviewCount * 1.5 + (item.ReviewCount > 0 ? item.AverageRating : 0.0);
        }

        // Highlight top featured courses (up to 3 when >= 6 courses, otherwise up to 2)
        var maxFeatured = courses.Count >= 6 ? 3 : 2;
        var featuredIds = courses
            .Where(c => popularityScores.GetValueOrDefault(c.CourseId, 0) > 0)
            .OrderByDescending(c => popularityScores.GetValueOrDefault(c.CourseId, 0))
            .ThenByDescending(c => c.CreatedAt)
            .Take(maxFeatured)
            .Select(c => c.CourseId)
            .ToHashSet();

        foreach (var item in courses)
        {
            item.IsFeatured = featuredIds.Contains(item.CourseId);
        }

        courses = courses
            .OrderByDescending(c => c.IsFeatured)
            .ThenByDescending(c => popularityScores.GetValueOrDefault(c.CourseId, 0))
            .ThenByDescending(c => c.CreatedAt)
            .ToList();

        return new CourseCatalogResponse
        {
            Search = search,
            LevelFilter = levelFilter,
            ProgramDetailId = programDetailId,
            Courses = courses
        };
    }

    public async Task<PublicCourseDetailResponse?> GetPublicCourseDetailAsync(
        string slugOrId,
        int? currentUserId,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Courses
            .AsNoTracking()
            .Include(c => c.ProgramDetail)
            .Include(c => c.Sections)
                .ThenInclude(s => s.Lessons);

        Entities.Course? course = null;
        if (int.TryParse(slugOrId, out var numericId))
        {
            course = await query.FirstOrDefaultAsync(c => c.CourseId == numericId, cancellationToken);
        }
        course ??= await query.FirstOrDefaultAsync(c => c.Slug == slugOrId, cancellationToken);

        if (course is null)
        {
            return null;
        }

        var isEnrolled = false;
        var progressByLessonId = new Dictionary<int, string>();
        decimal courseProgressPercent = 0m;
        int? continueLessonId = null;

        if (currentUserId.HasValue)
        {
            isEnrolled = await _dbContext.Enrollments
                .AsNoTracking()
                .AnyAsync(e => e.UserId == currentUserId.Value && e.CourseId == course.CourseId && e.Status == "Active", cancellationToken);
        }

        // Khách hoặc chưa đăng ký chỉ xem được khóa đang Published (v2.0 Final Mục 2.3.3)
        if (!isEnrolled && course.Status != "Published")
        {
            return null;
        }

        HashSet<int> enrolledLessonIds = new();
        if (isEnrolled && currentUserId.HasValue)
        {
            var progresses = await _dbContext.LearningProgresses
                .AsNoTracking()
                .Include(lp => lp.Lesson)
                .Where(lp => lp.UserId == currentUserId.Value && lp.Lesson.Section.CourseId == course.CourseId)
                .ToListAsync(cancellationToken);

            enrolledLessonIds = progresses.Select(p => p.LessonId).ToHashSet();
            progressByLessonId = progresses.ToDictionary(p => p.LessonId, p => p.Status);

            var required = progresses.Where(p => p.Lesson.IsCountedForProgress).ToList();
            courseProgressPercent = CalculateCourseProgressPercent(
                required.Count(p => p.Status == "Completed"),
                required.Count);

            var lastAccessed = progresses
                .Where(p => p.FirstAccessedAt != null && p.Status != "Completed")
                .OrderByDescending(p => p.UpdatedAt)
                .FirstOrDefault();

            continueLessonId = lastAccessed?.LessonId;
        }

        var allCourseLessonIds = course.Sections.SelectMany(s => s.Lessons).Select(l => l.LessonId).ToList();
        var questionCountsByLesson = allCourseLessonIds.Count == 0
            ? new Dictionary<int, int>()
            : await _dbContext.Questions
                .AsNoTracking()
                .Where(q => q.SourceLessonId != null && allCourseLessonIds.Contains(q.SourceLessonId.Value) && q.Status == "Active")
                .GroupBy(q => q.SourceLessonId!.Value)
                .ToDictionaryAsync(g => g.Key, g => g.Count(), cancellationToken);

        var visibleSections = new List<PublicSectionResponse>();

        foreach (var section in course.Sections.OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId))
        {
            // Học viên cũ: hiển thị section nếu IsActive HOẶC chứa bài đã snapshot trong LearningProgresses
            // Khách / chưa đăng ký: chỉ hiển thị section.IsActive
            var sectionVisible = isEnrolled
                ? (section.IsActive || section.Lessons.Any(l => enrolledLessonIds.Contains(l.LessonId)))
                : section.IsActive;

            if (!sectionVisible)
            {
                continue;
            }

            var visibleLessons = new List<PublicLessonSummaryResponse>();
            foreach (var lesson in section.Lessons.OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId))
            {
                var lessonVisible = isEnrolled
                    ? ((section.IsActive && lesson.IsActive) || enrolledLessonIds.Contains(lesson.LessonId))
                    : (section.IsActive && lesson.IsActive);

                if (!lessonVisible)
                {
                    continue;
                }

                visibleLessons.Add(new PublicLessonSummaryResponse
                {
                    LessonId = lesson.LessonId,
                    Title = lesson.Title,
                    Objectives = lesson.Objectives,
                    QuestionCount = questionCountsByLesson.GetValueOrDefault(lesson.LessonId, 0),
                    DurationSeconds = lesson.DurationSeconds,
                    IsPreview = lesson.IsPreview,
                    CanAccess = isEnrolled || lesson.IsPreview,
                    ProgressStatus = progressByLessonId.TryGetValue(lesson.LessonId, out var st) ? st : null
                });
            }

            if (visibleLessons.Count > 0)
            {
                visibleSections.Add(new PublicSectionResponse
                {
                    SectionId = section.SectionId,
                    Title = section.Title,
                    SortOrder = section.SortOrder,
                    Lessons = visibleLessons
                });
            }
        }

        if (isEnrolled && continueLessonId is null)
        {
            continueLessonId = visibleSections
                .SelectMany(s => s.Lessons)
                .FirstOrDefault(l => l.ProgressStatus != "Completed")?.LessonId
                ?? visibleSections.SelectMany(s => s.Lessons).FirstOrDefault()?.LessonId;
        }

        return new PublicCourseDetailResponse
        {
            CourseId = course.CourseId,
            Title = course.Title,
            Slug = course.Slug,
            Description = course.Description,
            Objectives = course.Objectives,
            Level = course.Level,
            ProgramDetailId = course.ProgramDetailId,
            ProgramCode = course.ProgramDetail?.Code,
            ProgramName = course.ProgramDetail?.Name,
            Price = course.Price,
            ThumbnailUrl = course.ThumbnailUrl,
            PreviewVideoType = course.PreviewVideoType,
            PreviewVideoUrl = course.PreviewVideoUrl,
            PreviewYouTubeVideoId = course.PreviewVideoType == "YouTube"
                ? _fileStorage.ExtractYouTubeVideoId(course.PreviewVideoUrl)
                : null,
            IsEnrolled = isEnrolled,
            ContinueLessonId = continueLessonId,
            CourseProgressPercent = courseProgressPercent,
            Sections = visibleSections
        };
    }

    public async Task<List<MyCourseItemResponse>> GetMyCoursesAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var utcNow = DateTime.UtcNow;

        // Học viên cũ vẫn truy cập được khóa học dù Course.Status == 'Hidden'
        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.Course)
                .ThenInclude(c => c.ProgramDetail)
            .Include(e => e.Course)
                .ThenInclude(c => c.Sections)
                    .ThenInclude(s => s.Lessons)
            .Where(e => e.UserId == userId &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        if (enrollments.Count == 0)
        {
            return new List<MyCourseItemResponse>();
        }

        var courseIds = enrollments.Select(e => e.CourseId).Distinct().ToList();

        var allProgresses = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Include(lp => lp.Lesson)
                .ThenInclude(l => l.Section)
            .Where(lp => lp.UserId == userId && courseIds.Contains(lp.Lesson.Section.CourseId))
            .ToListAsync(cancellationToken);

        var progressesByCourse = allProgresses
            .GroupBy(lp => lp.Lesson.Section.CourseId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var validCertificates = await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.UserId == userId && courseIds.Contains(c.CourseId) && c.Status == "Valid")
            .Select(c => new { c.CourseId, c.CertificateCode })
            .ToListAsync(cancellationToken);

        var certByCourse = validCertificates
            .GroupBy(c => c.CourseId)
            .ToDictionary(g => g.Key, g => g.First().CertificateCode);

        var evaluationsByCourse = await _academicEvaluationService.EvaluateForStudentCoursesAsync(
            userId,
            courseIds,
            cancellationToken);

        var result = new List<MyCourseItemResponse>();
        foreach (var enrollment in enrollments)
        {
            var course = enrollment.Course;
            progressesByCourse.TryGetValue(course.CourseId, out var courseProgresses);
            courseProgresses ??= new List<Entities.LearningProgress>();

            var activeCountedLessons = course.Sections
                .Where(s => s.IsActive)
                .SelectMany(s => s.Lessons)
                .Where(l => l.IsActive && l.IsCountedForProgress)
                .ToList();

            var requiredProgresses = courseProgresses.Where(p => p.Lesson.IsCountedForProgress).ToList();
            int totalRequired;
            int completedRequired;

            if (requiredProgresses.Count > 0)
            {
                var trackedRequiredIds = requiredProgresses
                    .Select(p => p.LessonId)
                    .Union(activeCountedLessons.Select(l => l.LessonId))
                    .Distinct()
                    .ToHashSet();
                totalRequired = trackedRequiredIds.Count;
                completedRequired = requiredProgresses
                    .Where(p => trackedRequiredIds.Contains(p.LessonId) && p.Status == "Completed")
                    .Select(p => p.LessonId)
                    .Distinct()
                    .Count();
            }
            else
            {
                totalRequired = activeCountedLessons.Count;
                completedRequired = 0;
            }

            var percent = CalculateCourseProgressPercent(completedRequired, totalRequired);
            var enrolledLessonIds = courseProgresses.Select(p => p.LessonId).ToHashSet();

            var orderedAccessibleLessons = course.Sections
                .OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId)
                .SelectMany(s => s.Lessons
                    .OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId)
                    .Where(l => (s.IsActive && l.IsActive) || enrolledLessonIds.Contains(l.LessonId)))
                .ToList();

            var progressMapByLesson = courseProgresses.ToDictionary(p => p.LessonId, p => p);

            // Bài đang học dở gần nhất -> bài gần nhất đã mở -> bài chưa hoàn thành đầu tiên -> bài đầu tiên
            var lastAccessedInProgress = courseProgresses
                .Where(p => p.FirstAccessedAt != null && p.Status != "Completed")
                .OrderByDescending(p => p.UpdatedAt)
                .FirstOrDefault();

            var lastAccessedAny = courseProgresses
                .Where(p => p.FirstAccessedAt != null)
                .OrderByDescending(p => p.UpdatedAt)
                .FirstOrDefault();

            int? targetLessonId = lastAccessedInProgress?.LessonId;
            string? targetLessonTitle = lastAccessedInProgress?.Lesson.Title;
            int targetPositionSeconds = lastAccessedInProgress?.LastPositionSeconds ?? 0;

            if (targetLessonId is null)
            {
                var completedIds = courseProgresses
                    .Where(p => p.Status == "Completed")
                    .Select(p => p.LessonId)
                    .ToHashSet();

                var fallbackLesson =
                    orderedAccessibleLessons.FirstOrDefault(l => !completedIds.Contains(l.LessonId))
                    ?? (lastAccessedAny is not null ? lastAccessedAny.Lesson : orderedAccessibleLessons.FirstOrDefault());

                if (fallbackLesson is not null)
                {
                    targetLessonId = fallbackLesson.LessonId;
                    targetLessonTitle = fallbackLesson.Title;
                    targetPositionSeconds = progressMapByLesson.TryGetValue(fallbackLesson.LessonId, out var lp)
                        ? lp.LastPositionSeconds
                        : 0;
                }
            }

            certByCourse.TryGetValue(course.CourseId, out var certCode);

            result.Add(new MyCourseItemResponse
            {
                CourseId = course.CourseId,
                Title = course.Title,
                Slug = course.Slug,
                Level = course.Level,
                ProgramDetailId = course.ProgramDetailId,
                ProgramName = course.ProgramDetail?.Name,
                ThumbnailUrl = course.ThumbnailUrl,
                CourseStatus = course.Status,
                EnrollmentStatus = enrollment.Status,
                CompletedLessons = completedRequired,
                TotalLessons = totalRequired,
                TotalRequiredLessons = totalRequired,
                ProgressPercent = percent,
                NextLessonId = targetLessonId,
                LastLessonId = targetLessonId,
                LastLessonTitle = targetLessonTitle,
                LastPositionSeconds = targetPositionSeconds,
                LastAccessedAt = lastAccessedAny?.UpdatedAt,
                ActivatedAt = enrollment.ActivatedAt ?? enrollment.CreatedAt,
                CertificateCode = certCode,
                Evaluation = evaluationsByCourse.GetValueOrDefault(course.CourseId)
            });
        }

        return result;
    }

    public async Task<LessonAccessResult> GetLessonForLearningAsync(
        int lessonId,
        int? currentUserId,
        bool isAdmin,
        int? expectedCourseId = null,
        CancellationToken cancellationToken = default)
    {
        var lesson = await _dbContext.Lessons
            .AsNoTracking()
            .Include(l => l.Resources.OrderBy(r => r.ResourceId))
            .Include(l => l.Section)
                .ThenInclude(s => s.Course)
            .FirstOrDefaultAsync(l => l.LessonId == lessonId, cancellationToken);

        if (lesson is null)
        {
            return new LessonAccessResult(LessonAccessStatus.NotFound, null, "Không tìm thấy bài học.");
        }

        if (expectedCourseId.HasValue && lesson.Section.CourseId != expectedCourseId.Value)
        {
            return new LessonAccessResult(LessonAccessStatus.NotFound, null, "Bài học không thuộc khóa học này.");
        }

        var course = lesson.Section.Course;
        var utcNow = DateTime.UtcNow;

        var courseSections = await _dbContext.CourseSections
            .AsNoTracking()
            .Include(s => s.Lessons)
            .Where(s => s.CourseId == course.CourseId)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.SectionId)
            .ToListAsync(cancellationToken);

        var isEnrolled = false;
        var enrolledLessonIds = new HashSet<int>();
        var progressMap = new Dictionary<int, Entities.LearningProgress>();

        if (currentUserId.HasValue)
        {
            isEnrolled = await _dbContext.Enrollments
                .AsNoTracking()
                .AnyAsync(
                    e => e.UserId == currentUserId.Value &&
                         e.CourseId == course.CourseId &&
                         e.Status == "Active" &&
                         (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                    cancellationToken);

            if (isEnrolled)
            {
                var progresses = await _dbContext.LearningProgresses
                    .Include(lp => lp.Lesson)
                    .Where(lp => lp.UserId == currentUserId.Value && lp.Lesson.Section.CourseId == course.CourseId)
                    .ToListAsync(cancellationToken);

                foreach (var p in progresses)
                {
                    enrolledLessonIds.Add(p.LessonId);
                    progressMap[p.LessonId] = p;
                }
            }
        }

        // Kiểm tra quyền truy cập bài học nghiêm ngặt phía server (FR-CRS-08, BR-03, NFR-02)
        var isPreviewMode = false;
        if (isEnrolled)
        {
            var canEnrolledAccess = (lesson.Section.IsActive && lesson.IsActive) || enrolledLessonIds.Contains(lesson.LessonId);
            if (!canEnrolledAccess)
            {
                return new LessonAccessResult(LessonAccessStatus.Forbidden, null, "Bài học này hiện không khả dụng trong chương trình học của bạn.");
            }
        }
        else if (isAdmin)
        {
            isPreviewMode = true;
        }
        else
        {
            if (course.Status != "Published" || !lesson.Section.IsActive || !lesson.IsActive || !lesson.IsPreview)
            {
                return new LessonAccessResult(LessonAccessStatus.Forbidden, null, "Bạn cần đăng ký khóa học để xem nội dung bài học này.");
            }
            isPreviewMode = true;
        }

        // Cập nhật FirstAccessedAt ở lần đầu tiên học viên đã đăng ký mở bài học (BR-06, FR-LMS-06)
        Entities.LearningProgress? currentProgress = null;
        if (isEnrolled && currentUserId.HasValue)
        {
            if (progressMap.TryGetValue(lesson.LessonId, out currentProgress))
            {
                if (currentProgress.FirstAccessedAt is null)
                {
                    var now = DateTime.UtcNow;
                    currentProgress.FirstAccessedAt = now;
                    currentProgress.UpdatedAt = now;
                    if (currentProgress.Status == "NotStarted")
                    {
                        currentProgress.Status = "InProgress";
                    }
                    await _dbContext.SaveChangesAsync(cancellationToken);
                }
            }
            else if (lesson.Section.IsActive && lesson.IsActive)
            {
                var now = DateTime.UtcNow;
                currentProgress = new Entities.LearningProgress
                {
                    UserId = currentUserId.Value,
                    LessonId = lesson.LessonId,
                    Status = "InProgress",
                    ProgressPercent = 0m,
                    LastPositionSeconds = 0,
                    FirstAccessedAt = now,
                    UpdatedAt = now
                };
                _dbContext.LearningProgresses.Add(currentProgress);
                await _dbContext.SaveChangesAsync(cancellationToken);
                progressMap[lesson.LessonId] = currentProgress;
                enrolledLessonIds.Add(lesson.LessonId);
            }
        }

        // Xây dựng Sidebar chương trình học theo đúng quyền truy cập
        var sidebarSections = new List<LearnSidebarSectionResponse>();
        var flatAccessibleLessonIds = new List<int>();

        foreach (var sec in courseSections)
        {
            var sectionVisible = (isEnrolled || isAdmin)
                ? (isAdmin || sec.IsActive || sec.Lessons.Any(l => enrolledLessonIds.Contains(l.LessonId)))
                : sec.IsActive;

            if (!sectionVisible)
            {
                continue;
            }

            var secLessons = new List<LearnSidebarLessonResponse>();
            foreach (var l in sec.Lessons.OrderBy(x => x.SortOrder).ThenBy(x => x.LessonId))
            {
                var lessonVisible = isAdmin
                    ? true
                    : isEnrolled
                        ? ((sec.IsActive && l.IsActive) || enrolledLessonIds.Contains(l.LessonId))
                        : (sec.IsActive && l.IsActive);

                if (!lessonVisible)
                {
                    continue;
                }

                var canAccess = isAdmin || isEnrolled || l.IsPreview;
                if (canAccess)
                {
                    flatAccessibleLessonIds.Add(l.LessonId);
                }

                progressMap.TryGetValue(l.LessonId, out var lp);
                secLessons.Add(new LearnSidebarLessonResponse
                {
                    LessonId = l.LessonId,
                    Title = l.Title,
                    DurationSeconds = l.DurationSeconds,
                    IsPreview = l.IsPreview,
                    IsCountedForProgress = l.IsCountedForProgress,
                    CanAccess = canAccess,
                    ProgressStatus = lp?.Status ?? "NotStarted",
                    ProgressPercent = lp?.ProgressPercent ?? 0m,
                    LastPositionSeconds = lp?.LastPositionSeconds ?? 0
                });
            }

            if (secLessons.Count > 0)
            {
                sidebarSections.Add(new LearnSidebarSectionResponse
                {
                    SectionId = sec.SectionId,
                    Title = sec.Title,
                    Lessons = secLessons
                });
            }
        }

        var currentIndex = flatAccessibleLessonIds.IndexOf(lesson.LessonId);
        int? previousLessonId = currentIndex > 0 ? flatAccessibleLessonIds[currentIndex - 1] : null;
        int? nextLessonId = currentIndex >= 0 && currentIndex < flatAccessibleLessonIds.Count - 1
            ? flatAccessibleLessonIds[currentIndex + 1]
            : null;

        var activeCountedLessonIds = courseSections
            .Where(s => s.IsActive)
            .SelectMany(s => s.Lessons)
            .Where(l => l.IsActive && l.IsCountedForProgress)
            .Select(l => l.LessonId)
            .ToHashSet();

        var requiredProgresses = progressMap.Values
            .Where(p => p.Lesson is not null ? p.Lesson.IsCountedForProgress : activeCountedLessonIds.Contains(p.LessonId))
            .ToList();

        var totalRequired = requiredProgresses.Count > 0
            ? requiredProgresses.Select(p => p.LessonId).Union(activeCountedLessonIds).Distinct().Count()
            : activeCountedLessonIds.Count;
        var completedRequired = requiredProgresses
            .Where(p => p.Status == "Completed")
            .Select(p => p.LessonId)
            .Distinct()
            .Count();
        var courseProgressPercent = CalculateCourseProgressPercent(completedRequired, totalRequired);

        var lessonQuestions = await _dbContext.Questions
            .AsNoTracking()
            .Where(q => q.SourceLessonId == lesson.LessonId && q.Status == "Active")
            .OrderBy(q => q.QuestionId)
            .ToListAsync(cancellationToken);

        // Nạp bài kiểm tra và chứng chỉ hợp lệ nếu học viên đã ghi danh
        string? certificateCode = null;
        var quizzes = new List<LearnCourseQuizSummaryResponse>();

        if (isEnrolled && currentUserId.HasValue)
        {
            certificateCode = await _dbContext.Certificates
                .AsNoTracking()
                .Where(c => c.UserId == currentUserId.Value && c.CourseId == course.CourseId && c.Status == "Valid")
                .Select(c => c.CertificateCode)
                .FirstOrDefaultAsync(cancellationToken);

            var publishedQuizzes = await _dbContext.Quizzes
                .AsNoTracking()
                .Where(q => q.CourseId == course.CourseId && q.Status == "Published")
                .OrderBy(q => q.LessonId == lesson.LessonId ? 0 : 1)
                .ThenBy(q => q.QuizId)
                .Select(q => new
                {
                    q.QuizId,
                    q.LessonId,
                    q.Title,
                    q.Status,
                    q.ShowAnswersAfterSubmit,
                    QuestionCount = q.QuizQuestions.Count,
                    q.DurationMinutes,
                    q.PassScore,
                    q.IsRequiredForCertificate
                })
                .ToListAsync(cancellationToken);

            if (publishedQuizzes.Count > 0)
            {
                var quizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
                var userAttempts = await _dbContext.QuizAttempts
                    .AsNoTracking()
                    .Where(a => a.UserId == currentUserId.Value && quizIds.Contains(a.QuizId) && a.Status == "Submitted")
                    .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
                    .Select(a => new { a.AttemptId, a.QuizId, a.ScorePercent, a.ResultStatus })
                    .ToListAsync(cancellationToken);

                var attemptsByQuiz = userAttempts
                    .GroupBy(a => a.QuizId)
                    .ToDictionary(g => g.Key, g => g.ToList());

                var configs = await _examSessionConfigService.GetManyAsync(
                    publishedQuizzes.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
                    cancellationToken);
                var nowUtc = DateTime.UtcNow;

                foreach (var q in publishedQuizzes)
                {
                    attemptsByQuiz.TryGetValue(q.QuizId, out var qAttempts);
                    qAttempts ??= [];
                    var cfg = configs.TryGetValue(q.QuizId, out var c)
                        ? c
                        : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);
                    var sessionState = _examSessionConfigService.ComputeSessionState(q.Status, cfg, nowUtc);
                    int? remaining = cfg.MaxAttempts > 0 ? Math.Max(0, cfg.MaxAttempts - qAttempts.Count) : null;
                    var canStart = true;
                    string? blockReason = null;
                    if (sessionState == ExamSessionStates.Upcoming)
                    {
                        canStart = false;
                        blockReason = "Chưa tới thời gian mở thi.";
                    }
                    else if (sessionState == ExamSessionStates.Closed)
                    {
                        canStart = false;
                        blockReason = "Đợt đánh giá đã kết thúc.";
                    }
                    else if (cfg.MaxAttempts > 0 && qAttempts.Count >= cfg.MaxAttempts)
                    {
                        canStart = false;
                        blockReason = $"Đã hết {cfg.MaxAttempts} lượt dự thi.";
                    }

                    quizzes.Add(new LearnCourseQuizSummaryResponse
                    {
                        QuizId = q.QuizId,
                        LessonId = q.LessonId,
                        Title = q.Title,
                        QuestionCount = q.QuestionCount,
                        DurationMinutes = q.DurationMinutes,
                        PassScore = q.PassScore,
                        IsRequiredForCertificate = q.IsRequiredForCertificate,
                        AttemptCount = qAttempts.Count,
                        BestScorePercent = qAttempts.Count > 0 ? qAttempts.Max(a => a.ScorePercent) : null,
                        HasPassed = qAttempts.Any(a => string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase)),
                        LatestAttemptId = qAttempts.FirstOrDefault()?.AttemptId,
                        AssessmentType = cfg.AssessmentType,
                        OpenAt = cfg.OpenAt,
                        CloseAt = cfg.CloseAt,
                        SessionState = sessionState,
                        MaxAttempts = cfg.MaxAttempts,
                        AttemptsUsed = qAttempts.Count,
                        RemainingAttempts = remaining,
                        CanStart = canStart,
                        BlockReason = blockReason
                    });
                }
            }
        }

        var extractedYouTubeId = _fileStorage.ExtractYouTubeVideoId(lesson.VideoUrl);

        var dto = new LearnLessonResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseSlug = course.Slug,
            IsEnrolled = isEnrolled,
            IsPreviewMode = isPreviewMode,
            CertificateCode = certificateCode,
            CurrentLessonId = lesson.LessonId,
            SectionId = lesson.SectionId,
            SectionTitle = lesson.Section.Title,
            LessonTitle = lesson.Title,
            LessonDescription = lesson.Description,
            LessonObjectives = lesson.Objectives,
            VideoSourceType = !string.IsNullOrWhiteSpace(extractedYouTubeId) ? "YouTube" : lesson.VideoSourceType,
            VideoUrl = lesson.VideoUrl,
            YouTubeVideoId = extractedYouTubeId,
            DurationSeconds = lesson.DurationSeconds,
            LessonProgressPercent = currentProgress?.ProgressPercent ?? 0m,
            LessonProgressStatus = currentProgress?.Status ?? "NotStarted",
            LastPositionSeconds = currentProgress?.LastPositionSeconds ?? 0,
            CompletedRequiredLessons = completedRequired,
            TotalRequiredLessons = totalRequired,
            CourseProgressPercent = courseProgressPercent,
            PreviousLessonId = previousLessonId,
            NextLessonId = nextLessonId,
            Resources = lesson.Resources
                .OrderBy(r => r.ResourceId)
                .Select(r => new LearnResourceResponse
                {
                    ResourceId = r.ResourceId,
                    FileName = r.FileName,
                    FileUrl = r.FileUrl,
                    ResourceType = r.ResourceType,
                    FileSizeBytes = r.FileSizeBytes
                })
                .ToList(),
            LessonQuestions = lessonQuestions
                .Select(q => new LearnLessonQuestionResponse
                {
                    QuestionId = q.QuestionId,
                    Topic = q.Topic,
                    Content = q.Content,
                    Options = QuestionOptionsHelper.ParseOptions(q.OptionsJson),
                    CorrectAnswer = q.CorrectAnswer,
                    Explanation = q.Explanation
                })
                .ToList(),
            Quizzes = quizzes,
            Sections = sidebarSections
        };

        return new LessonAccessResult(LessonAccessStatus.Allowed, dto);
    }

    public async Task<UpdateProgressResponse> UpdateVideoProgressAsync(
        int userId,
        UpdateProgressRequest request,
        CancellationToken cancellationToken = default)
    {
        var lessonInfo = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.LessonId == request.LessonId)
            .Select(l => new
            {
                l.LessonId,
                l.Section.CourseId,
                l.IsActive,
                SectionIsActive = l.Section.IsActive,
                l.DurationSeconds,
                l.VideoUrl
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (lessonInfo is null)
        {
            return new UpdateProgressResponse { Succeeded = false, ErrorMessage = "Không tìm thấy bài học." };
        }

        var utcNow = DateTime.UtcNow;

        // Xác minh Enrollment đang Active phía Server (BR-03, BR-06, NFR-02)
        var hasActiveEnrollment = await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.UserId == userId &&
                     e.CourseId == lessonInfo.CourseId &&
                     e.Status == "Active" &&
                     (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                cancellationToken);

        if (!hasActiveEnrollment)
        {
            return new UpdateProgressResponse { Succeeded = false, ErrorMessage = "Bạn chưa có quyền học hợp lệ cho khóa học này." };
        }

        var progress = await _dbContext.LearningProgresses
            .FirstOrDefaultAsync(lp => lp.UserId == userId && lp.LessonId == request.LessonId, cancellationToken);

        var clampedPosition = Math.Max(0, request.LastPositionSeconds);
        var effectiveInputPercent = request.WatchedPercent.HasValue
            ? Math.Max(request.ProgressPercent, request.WatchedPercent.Value)
            : request.ProgressPercent;
        var clampedPercent = Math.Clamp(Math.Round(effectiveInputPercent, 2), 0m, 100m);

        var now = DateTime.UtcNow;

        if (progress is null && lessonInfo.IsActive && lessonInfo.SectionIsActive)
        {
            progress = new Entities.LearningProgress
            {
                UserId = userId,
                LessonId = request.LessonId,
                Status = "NotStarted",
                ProgressPercent = 0m,
                LastPositionSeconds = 0,
                FirstAccessedAt = now,
                UpdatedAt = now
            };
            _dbContext.LearningProgresses.Add(progress);
        }

        string? existingCertCode = await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.UserId == userId && c.CourseId == lessonInfo.CourseId && c.Status == "Valid")
            .Select(c => c.CertificateCode)
            .FirstOrDefaultAsync(cancellationToken);

        string? newlyIssuedCertificateCode = null;
        string? finalCertificateCode = existingCertCode;

        if (progress is not null)
        {
            var wasAlreadyCompleted = string.Equals(progress.Status, "Completed", StringComparison.OrdinalIgnoreCase);
            var hasVideo = !string.IsNullOrWhiteSpace(lessonInfo.VideoUrl);

            // Kiểm tra tốc độ tăng tiến độ hợp lý theo thời gian thực để chống gửi giả API (cho phép tối đa tốc độ 2x + dung sai mạng)
            var acceptedPercent = clampedPercent;
            if (!wasAlreadyCompleted && hasVideo && lessonInfo.DurationSeconds >= 30)
            {
                var referenceUtc = progress.UpdatedAt != default
                    ? progress.UpdatedAt
                    : (progress.FirstAccessedAt ?? now);
                var elapsedRealSeconds = Math.Max(15d, (now - referenceUtc).TotalSeconds + 15d);
                var maxAllowedGain = (decimal)((elapsedRealSeconds * 2.0d / lessonInfo.DurationSeconds) * 100.0d) + 5m;
                var maxReasonablePercent = Math.Min(100m, progress.ProgressPercent + maxAllowedGain);
                acceptedPercent = Math.Min(clampedPercent, Math.Round(maxReasonablePercent, 2));
            }

            progress.FirstAccessedAt ??= now;
            progress.LastPositionSeconds = clampedPosition;
            progress.UpdatedAt = now;

            var monotonicPercent = Math.Max(progress.ProgressPercent, acceptedPercent);

            // Không bao giờ hạ ngược từ Completed về InProgress.
            // Bài có video: chỉ hoàn thành khi thời lượng xem thực tế đạt >= 90% (không cho bỏ qua bằng markCompleted < 90%).
            // Bài không có video (hoặc không có duration): cho phép đánh dấu hoàn thành thủ công.
            var canManualComplete = request.MarkCompleted && (!hasVideo || lessonInfo.DurationSeconds <= 0 || monotonicPercent >= LessonCompletionThresholdPercent);

            if (wasAlreadyCompleted || monotonicPercent >= LessonCompletionThresholdPercent || canManualComplete)
            {
                progress.ProgressPercent = 100m;
                progress.Status = "Completed";
                progress.CompletedAt ??= now;
            }
            else
            {
                progress.ProgressPercent = monotonicPercent;
                progress.Status = "InProgress";
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            // Tự động xét cấp chứng chỉ idempotent khi bài học đạt Completed (BR-12)
            if (progress.Status == "Completed" && string.IsNullOrWhiteSpace(existingCertCode))
            {
                var issued = await _certificateService.TryAutoIssueCertificateAsync(userId, lessonInfo.CourseId, cancellationToken);
                if (issued is not null && !string.IsNullOrWhiteSpace(issued.CertificateCode))
                {
                    finalCertificateCode = issued.CertificateCode;
                    newlyIssuedCertificateCode = issued.CertificateCode;
                }
            }
        }

        // Tính lại tổng tiến độ khóa học theo BR-07 (an toàn chống chia cho 0)
        var activeCountedLessonIds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.IsCountedForProgress && l.Section.IsActive && l.Section.CourseId == lessonInfo.CourseId)
            .Select(l => l.LessonId)
            .ToListAsync(cancellationToken);

        var requiredRows = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId && lp.Lesson.Section.CourseId == lessonInfo.CourseId && lp.Lesson.IsCountedForProgress)
            .Select(lp => new { lp.LessonId, lp.Status })
            .ToListAsync(cancellationToken);

        var totalRequired = requiredRows.Count > 0
            ? requiredRows.Select(r => r.LessonId).Union(activeCountedLessonIds).Distinct().Count()
            : activeCountedLessonIds.Count;
        var completedRequired = requiredRows
            .Where(r => r.Status == "Completed")
            .Select(r => r.LessonId)
            .Distinct()
            .Count();
        var coursePercent = CalculateCourseProgressPercent(completedRequired, totalRequired);

        return new UpdateProgressResponse
        {
            Succeeded = true,
            LessonStatus = progress?.Status ?? (request.MarkCompleted ? "Completed" : "InProgress"),
            LessonProgressPercent = progress?.ProgressPercent ?? clampedPercent,
            LastPositionSeconds = progress?.LastPositionSeconds ?? clampedPosition,
            CompletedRequiredLessons = completedRequired,
            TotalRequiredLessons = totalRequired,
            CourseProgressPercent = coursePercent,
            CertificateCode = finalCertificateCode,
            NewlyIssuedCertificateCode = newlyIssuedCertificateCode
        };
    }

    public async Task<LearningHistoryPageResponse> GetLearningHistoryAsync(
        int userId,
        int? courseId = null,
        string? status = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize <= 0 ? 20 : pageSize, 1, 100);

        // Theo FR-LMS-06 & BR-06: cô lập hoàn toàn theo userId, lọc FirstAccessedAt != null
        var query = _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId && lp.FirstAccessedAt != null);

        if (courseId.HasValue && courseId.Value > 0)
        {
            query = query.Where(lp => lp.Lesson.Section.CourseId == courseId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalized = status.Trim();
            if (string.Equals(normalized, "InProgress", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(lp => lp.Status == "InProgress");
            }
            else if (string.Equals(normalized, "Completed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(lp => lp.Status == "Completed");
            }
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)safePageSize));
        var clampedPage = Math.Min(safePage, totalPages);

        var items = await query
            .OrderByDescending(lp => lp.UpdatedAt)
            .Skip((clampedPage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(lp => new LearningHistoryItemResponse
            {
                LessonId = lp.LessonId,
                LessonTitle = lp.Lesson.Title,
                SectionTitle = lp.Lesson.Section.Title,
                CourseId = lp.Lesson.Section.CourseId,
                CourseTitle = lp.Lesson.Section.Course.Title,
                CourseThumbnailUrl = lp.Lesson.Section.Course.ThumbnailUrl,
                Status = lp.Status,
                ProgressPercent = lp.ProgressPercent,
                LastPositionSeconds = lp.LastPositionSeconds,
                DurationSeconds = lp.Lesson.DurationSeconds,
                FirstAccessedAt = lp.FirstAccessedAt!.Value,
                UpdatedAt = lp.UpdatedAt,
                CompletedAt = lp.CompletedAt
            })
            .ToListAsync(cancellationToken);

        return new LearningHistoryPageResponse
        {
            Page = clampedPage,
            PageSize = safePageSize,
            TotalCount = totalCount,
            TotalPages = totalPages,
            Items = items
        };
    }

    private static decimal CalculateCourseProgressPercent(int completedRequired, int totalRequired)
    {
        if (totalRequired <= 0)
        {
            return 0m;
        }

        return Math.Round((decimal)completedRequired / totalRequired * 100m, 2);
    }
}
