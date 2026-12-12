using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Learning;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class LearningProgressService : ILearningProgressService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IFileStorageService _fileStorage;
    private readonly ICertificateService _certificateService;

    public LearningProgressService(
        ApplicationDbContext dbContext,
        IFileStorageService fileStorage,
        ICertificateService certificateService)
    {
        _dbContext = dbContext;
        _fileStorage = fileStorage;
        _certificateService = certificateService;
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
                    .Sum(l => (int?)l.DurationSeconds) ?? 0
            })
            .ToListAsync(cancellationToken);

        foreach (var item in courses)
        {
            item.IsEnrolled = enrolledCourseIds.Contains(item.CourseId);
        }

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
        // Học viên cũ vẫn truy cập được khóa học dù Course.Status == 'Hidden'
        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Include(e => e.Course)
                .ThenInclude(c => c.ProgramDetail)
            .Include(e => e.Course)
                .ThenInclude(c => c.Sections)
                    .ThenInclude(s => s.Lessons)
            .Where(e => e.UserId == userId && e.Status == "Active")
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .ToListAsync(cancellationToken);

        if (enrollments.Count == 0)
        {
            return new List<MyCourseItemResponse>();
        }

        var courseIds = enrollments.Select(e => e.CourseId).ToList();
        var allProgresses = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Include(lp => lp.Lesson)
                .ThenInclude(l => l.Section)
            .Where(lp => lp.UserId == userId && courseIds.Contains(lp.Lesson.Section.CourseId))
            .ToListAsync(cancellationToken);

        var progressesByCourse = allProgresses
            .GroupBy(lp => lp.Lesson.Section.CourseId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var result = new List<MyCourseItemResponse>();
        foreach (var enrollment in enrollments)
        {
            var course = enrollment.Course;
            progressesByCourse.TryGetValue(course.CourseId, out var courseProgresses);
            courseProgresses ??= new List<Entities.LearningProgress>();

            var required = courseProgresses.Where(p => p.Lesson.IsCountedForProgress).ToList();
            var completedRequired = required.Count(p => p.Status == "Completed");
            var totalRequired = required.Count;
            var percent = CalculateCourseProgressPercent(completedRequired, totalRequired);

            var enrolledLessonIds = courseProgresses.Select(p => p.LessonId).ToHashSet();

            // Tìm bài học tiếp theo ưu tiên: bài đang học dở gần nhất -> bài chưa hoàn thành đầu tiên -> bài đầu tiên
            int? nextLessonId = courseProgresses
                .Where(p => p.FirstAccessedAt != null && p.Status != "Completed")
                .OrderByDescending(p => p.UpdatedAt)
                .Select(p => (int?)p.LessonId)
                .FirstOrDefault();

            if (nextLessonId is null)
            {
                var orderedAccessibleLessons = course.Sections
                    .OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId)
                    .SelectMany(s => s.Lessons
                        .OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId)
                        .Where(l => (s.IsActive && l.IsActive) || enrolledLessonIds.Contains(l.LessonId)))
                    .ToList();

                var completedIds = courseProgresses
                    .Where(p => p.Status == "Completed")
                    .Select(p => p.LessonId)
                    .ToHashSet();

                nextLessonId = orderedAccessibleLessons.FirstOrDefault(l => !completedIds.Contains(l.LessonId))?.LessonId
                    ?? orderedAccessibleLessons.FirstOrDefault()?.LessonId;
            }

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
                CompletedLessons = completedRequired,
                TotalRequiredLessons = totalRequired,
                ProgressPercent = percent,
                NextLessonId = nextLessonId,
                ActivatedAt = enrollment.ActivatedAt ?? enrollment.CreatedAt
            });
        }

        return result;
    }

    public async Task<LessonAccessResult> GetLessonForLearningAsync(
        int lessonId,
        int? currentUserId,
        bool isAdmin,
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

        var course = lesson.Section.Course;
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
                .AnyAsync(e => e.UserId == currentUserId.Value && e.CourseId == course.CourseId && e.Status == "Active", cancellationToken);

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

        // Kiểm tra quyền truy cập bài học theo v2.0 Final Mục 2.3.3 & BR-04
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
            // Khách / Học viên chưa đăng ký chỉ xem được bài Preview của khóa Published thuộc chương & bài đang hoạt động
            if (course.Status != "Published" || !lesson.Section.IsActive || !lesson.IsActive || !lesson.IsPreview)
            {
                return new LessonAccessResult(LessonAccessStatus.Forbidden, null, "Bạn cần đăng ký khóa học để xem nội dung bài học này.");
            }
            isPreviewMode = true;
        }

        // Cập nhật FirstAccessedAt ở lần đầu tiên học viên đã đăng ký mở bài học (v2.0 Final Mục 2.3.4)
        Entities.LearningProgress? currentProgress = null;
        if (isEnrolled && progressMap.TryGetValue(lesson.LessonId, out currentProgress))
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

                secLessons.Add(new LearnSidebarLessonResponse
                {
                    LessonId = l.LessonId,
                    Title = l.Title,
                    DurationSeconds = l.DurationSeconds,
                    IsPreview = l.IsPreview,
                    IsCountedForProgress = l.IsCountedForProgress,
                    CanAccess = canAccess,
                    ProgressStatus = progressMap.TryGetValue(l.LessonId, out var lp) ? lp.Status : "NotStarted"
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

        var requiredProgresses = progressMap.Values.Where(p => p.Lesson.IsCountedForProgress).ToList();
        var completedRequired = requiredProgresses.Count(p => p.Status == "Completed");
        var totalRequired = requiredProgresses.Count;
        var courseProgressPercent = CalculateCourseProgressPercent(completedRequired, totalRequired);

        var lessonQuestions = await _dbContext.Questions
            .AsNoTracking()
            .Where(q => q.SourceLessonId == lesson.LessonId && q.Status == "Active")
            .OrderBy(q => q.QuestionId)
            .ToListAsync(cancellationToken);

        var dto = new LearnLessonResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseSlug = course.Slug,
            IsEnrolled = isEnrolled,
            IsPreviewMode = isPreviewMode,
            CurrentLessonId = lesson.LessonId,
            LessonTitle = lesson.Title,
            LessonDescription = lesson.Description,
            LessonObjectives = lesson.Objectives,
            VideoSourceType = lesson.VideoSourceType,
            VideoUrl = lesson.VideoUrl,
            YouTubeVideoId = lesson.VideoSourceType == "YouTube"
                ? _fileStorage.ExtractYouTubeVideoId(lesson.VideoUrl)
                : null,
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
            .Select(l => new { l.LessonId, l.Section.CourseId })
            .FirstOrDefaultAsync(cancellationToken);

        if (lessonInfo is null)
        {
            return new UpdateProgressResponse { Succeeded = false, ErrorMessage = "Không tìm thấy bài học." };
        }

        // Xác minh Enrollment đang Active phía Server (BR-04, BR-13)
        var hasActiveEnrollment = await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(e => e.UserId == userId && e.CourseId == lessonInfo.CourseId && e.Status == "Active", cancellationToken);

        if (!hasActiveEnrollment)
        {
            return new UpdateProgressResponse { Succeeded = false, ErrorMessage = "Bạn chưa có quyền học hợp lệ cho khóa học này." };
        }

        var progress = await _dbContext.LearningProgresses
            .FirstOrDefaultAsync(lp => lp.UserId == userId && lp.LessonId == request.LessonId, cancellationToken);

        var clampedPosition = Math.Max(0, request.LastPositionSeconds);
        var clampedPercent = Math.Clamp(Math.Round(request.ProgressPercent, 2), 0m, 100m);

        // Nếu bài học thuộc snapshot LearningProgresses ban đầu của học viên -> cập nhật tiến độ
        if (progress is not null)
        {
            var now = DateTime.UtcNow;
            progress.FirstAccessedAt ??= now;
            progress.LastPositionSeconds = clampedPosition;
            progress.UpdatedAt = now;

            var monotonicPercent = Math.Max(progress.ProgressPercent, clampedPercent);
            if (request.MarkCompleted || monotonicPercent >= 90m || progress.Status == "Completed")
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

            // Tự động xét cấp chứng chỉ khi học viên hoàn thành bài học (M6.2)
            if (progress.Status == "Completed")
            {
                await _certificateService.TryAutoIssueCertificateAsync(userId, lessonInfo.CourseId, cancellationToken);
            }
        }

        // Tính lại tổng tiến độ khóa học theo L_req(u, c) — an toàn chống chia cho 0
        var requiredRows = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId && lp.Lesson.Section.CourseId == lessonInfo.CourseId && lp.Lesson.IsCountedForProgress)
            .Select(lp => lp.Status)
            .ToListAsync(cancellationToken);

        var totalRequired = requiredRows.Count;
        var completedRequired = requiredRows.Count(s => s == "Completed");
        var coursePercent = CalculateCourseProgressPercent(completedRequired, totalRequired);

        return new UpdateProgressResponse
        {
            Succeeded = true,
            LessonStatus = progress?.Status ?? (request.MarkCompleted ? "Completed" : "InProgress"),
            LessonProgressPercent = progress?.ProgressPercent ?? clampedPercent,
            CompletedRequiredLessons = completedRequired,
            TotalRequiredLessons = totalRequired,
            CourseProgressPercent = coursePercent
        };
    }

    public async Task<List<LearningHistoryItemResponse>> GetLearningHistoryAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        // Theo v2.0 Final Mục 2.3.4 & FR-LMS-06: Bắt buộc lọc FirstAccessedAt IS NOT NULL ORDER BY UpdatedAt DESC
        return await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => lp.UserId == userId && lp.FirstAccessedAt != null)
            .OrderByDescending(lp => lp.UpdatedAt)
            .Select(lp => new LearningHistoryItemResponse
            {
                LessonId = lp.LessonId,
                LessonTitle = lp.Lesson.Title,
                CourseId = lp.Lesson.Section.CourseId,
                CourseTitle = lp.Lesson.Section.Course.Title,
                Status = lp.Status,
                ProgressPercent = lp.ProgressPercent,
                LastPositionSeconds = lp.LastPositionSeconds,
                FirstAccessedAt = lp.FirstAccessedAt!.Value,
                UpdatedAt = lp.UpdatedAt,
                CompletedAt = lp.CompletedAt
            })
            .ToListAsync(cancellationToken);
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
