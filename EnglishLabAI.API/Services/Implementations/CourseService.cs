using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.DTOs.Evaluation;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class CourseService : ICourseService
{
    private static readonly HashSet<string> AllowedCourseStatuses = new(StringComparer.Ordinal)
    {
        "Draft", "Published", "Hidden"
    };

    private static readonly HashSet<string> AllowedVideoTypes = new(StringComparer.Ordinal)
    {
        "Upload", "YouTube", "ExternalUrl"
    };

    private static readonly HashSet<string> AllowedResourceTypes = new(StringComparer.Ordinal)
    {
        "PDF", "DOCX", "PPTX", "TXT", "Link"
    };

    private readonly ApplicationDbContext _dbContext;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IFileStorageService _fileStorage;
    private readonly IAuditLogService _auditLog;
    private readonly ICertificateTemplateStore _certificateTemplateStore;
    private readonly ICourseGradingConfigStore _gradingConfigStore;
    private readonly ICertificateNumberStore _certificateNumberStore;

    public CourseService(
        ApplicationDbContext dbContext,
        ITransactionExecutor transactionExecutor,
        IFileStorageService fileStorage,
        IAuditLogService auditLog,
        ICertificateTemplateStore certificateTemplateStore,
        ICourseGradingConfigStore gradingConfigStore,
        ICertificateNumberStore certificateNumberStore)
    {
        _dbContext = dbContext;
        _transactionExecutor = transactionExecutor;
        _fileStorage = fileStorage;
        _auditLog = auditLog;
        _certificateTemplateStore = certificateTemplateStore;
        _gradingConfigStore = gradingConfigStore;
        _certificateNumberStore = certificateNumberStore;
    }

    // =========================================================================
    // ADMIN - COURSES
    // =========================================================================

    public async Task<List<AdminCourseListItemResponse>> GetCoursesForAdminAsync(
        string? search,
        string? statusFilter,
        string? levelFilter,
        int? programDetailId = null,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Courses.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(c =>
                EF.Functions.ILike(c.Title, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(c.Slug, pattern, PostgreSqlSearchHelper.EscapeChar));
        }

        if (!string.IsNullOrWhiteSpace(statusFilter) && AllowedCourseStatuses.Contains(statusFilter))
        {
            query = query.Where(c => c.Status == statusFilter);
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

        var items = await query
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new AdminCourseListItemResponse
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
                Status = c.Status,
                SectionCount = c.Sections.Count,
                LessonCount = c.Sections.SelectMany(s => s.Lessons).Count(),
                EnrollmentCount = 0,
                EnrolledCount = 0,
                CompletedCount = 0,
                InProgressCount = 0,
                CertificateEnabled = c.CertificateEnabled,
                CreatedAt = c.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var statsByCourse = await GetCourseEnrollmentProgressStatsAsync(
            items.Select(i => i.CourseId),
            cancellationToken);

        foreach (var item in items)
        {
            if (statsByCourse.TryGetValue(item.CourseId, out var stat))
            {
                item.EnrollmentCount = stat.Enrolled;
                item.EnrolledCount = stat.Enrolled;
                item.CompletedCount = stat.Completed;
                item.InProgressCount = stat.InProgress;
            }
        }

        return items;
    }

    public async Task<AdminCourseDetailResponse?> GetCourseDetailForAdminAsync(int courseId, CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Include(c => c.ProgramDetail)
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return null;
        }

        var stats = await GetCourseEnrollmentProgressStatsAsync([courseId], cancellationToken);
        stats.TryGetValue(courseId, out var stat);

        var totalDurationSeconds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.Section.IsActive && l.Section.CourseId == courseId)
            .SumAsync(l => (int?)l.DurationSeconds, cancellationToken) ?? 0;

        return new AdminCourseDetailResponse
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
            Status = course.Status,
            CertificateEnabled = course.CertificateEnabled,
            MinCompletionPercent = course.MinCompletionPercent,
            RequireFinalQuizPass = course.RequireFinalQuizPass,
            CertificateTitle = course.CertificateTitle,
            CertificateTemplateUrl = course.CertificateTemplateUrl,
            CertificateSignerName = course.CertificateSignerName,
            TotalDurationSeconds = totalDurationSeconds,
            EnrolledCount = stat.Enrolled,
            CompletedCount = stat.Completed,
            InProgressCount = stat.InProgress,
            CreatedAt = course.CreatedAt,
            UpdatedAt = course.UpdatedAt
        };
    }

    public async Task<CourseMutationResult> CreateCourseAsync(
        AdminUpsertCourseRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedCourseStatuses.Contains(request.Status))
        {
            return CourseMutationResult.Fail("Trạng thái khóa học không hợp lệ.");
        }

        if (request.ProgramDetailId.HasValue)
        {
            var programExists = await _dbContext.CategoryDetails
                .AsNoTracking()
                .AnyAsync(d => d.CategoryDetailId == request.ProgramDetailId.Value, cancellationToken);
            if (!programExists)
            {
                return CourseMutationResult.Fail("Chương trình học đã chọn không tồn tại trong hệ thống danh mục.");
            }
        }

        var normalizedTitle = (request.Title ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(normalizedTitle))
        {
            return CourseMutationResult.Fail("Vui lòng nhập tên khóa học.");
        }

        if (await IsCourseTitleDuplicateAsync(normalizedTitle, excludeCourseId: null, cancellationToken))
        {
            return CourseMutationResult.Fail("Tên khóa học đã tồn tại. Vui lòng chọn tên khóa học khác.");
        }

        // Theo thiết kế v2.0 Final Mục 2.3.1: Khóa mới tạo chưa có bài học nên không thể ở trạng thái Published
        if (request.Status == "Published")
        {
            return CourseMutationResult.Fail("Không thể xuất bản khóa học khi chưa có ít nhất 1 bài học hoạt động được tính vào tiến độ. Vui lòng lưu ở trạng thái Nháp (Draft) trước rồi thêm bài học.");
        }

        // Xử lý upload file NGOÀI Database Transaction (v2.0 Final Mục 2.4.4)
        string? uploadedThumbUrl = null;
        string? uploadedPreviewUrl = null;

        try
        {
            if (request.ThumbnailFile is not null)
            {
                var thumbResult = await _fileStorage.SaveThumbnailAsync(request.ThumbnailFile, cancellationToken);
                if (!thumbResult.Succeeded)
                {
                    return CourseMutationResult.Fail(thumbResult.ErrorMessage ?? "Tải ảnh đại diện thất bại.");
                }
                uploadedThumbUrl = thumbResult.RelativeUrl;
            }

            var previewValidation = await ResolvePreviewVideoAsync(
                request.PreviewVideoType,
                request.PreviewVideoUrl,
                request.PreviewVideoFile,
                existingUrl: null,
                cancellationToken);

            if (!previewValidation.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
                return CourseMutationResult.Fail(previewValidation.ErrorMessage!);
            }
            uploadedPreviewUrl = previewValidation.NewUploadedUrl;

            var slugResolution = await ResolveSlugAsync(normalizedTitle, request.Slug, excludeCourseId: null, cancellationToken);
            if (!slugResolution.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
                _fileStorage.DeleteLocalFileIfExists(uploadedPreviewUrl);
                return CourseMutationResult.Fail(slugResolution.ErrorMessage!);
            }

            var courseId = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                var now = DateTime.UtcNow;
                var course = new Course
                {
                    Title = normalizedTitle,
                    Slug = slugResolution.Slug!,
                    Description = NormalizeOptional(request.Description),
                    Objectives = NormalizeOptional(request.Objectives),
                    Level = request.Level.Trim(),
                    ProgramDetailId = request.ProgramDetailId,
                    Price = request.Price,
                    ThumbnailUrl = uploadedThumbUrl ?? NormalizeOptional(request.ThumbnailUrl),
                    PreviewVideoType = previewValidation.FinalType,
                    PreviewVideoUrl = previewValidation.FinalUrl,
                    Status = request.Status,
                    CertificateEnabled = request.CertificateEnabled ?? true,
                    MinCompletionPercent = Math.Clamp(request.MinCompletionPercent ?? 100, 1, 100),
                    RequireFinalQuizPass = request.RequireFinalQuizPass ?? true,
                    CertificateTitle = NormalizeOptional(request.CertificateTitle),
                    CertificateTemplateUrl = NormalizeOptional(request.CertificateTemplateUrl),
                    CertificateSignerName = NormalizeOptional(request.CertificateSignerName),
                    CreatedAt = now,
                    UpdatedAt = now
                };

                _dbContext.Courses.Add(course);
                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "Course.Create",
                    "Course",
                    course.CourseId,
                    new { course.Title, course.Slug, course.Level, course.Price, course.Status },
                    ct);

                return course.CourseId;
            }, cancellationToken: cancellationToken);

            return CourseMutationResult.Ok(courseId);
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
            _fileStorage.DeleteLocalFileIfExists(uploadedPreviewUrl);
            throw;
        }
    }

    public async Task<CourseMutationResult> UpdateCourseAsync(
        int courseId,
        AdminUpsertCourseRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedCourseStatuses.Contains(request.Status))
        {
            return CourseMutationResult.Fail("Trạng thái khóa học không hợp lệ.");
        }

        if (request.ProgramDetailId.HasValue)
        {
            var programExists = await _dbContext.CategoryDetails
                .AsNoTracking()
                .AnyAsync(d => d.CategoryDetailId == request.ProgramDetailId.Value, cancellationToken);
            if (!programExists)
            {
                return CourseMutationResult.Fail("Chương trình học đã chọn không tồn tại trong hệ thống danh mục.");
            }
        }

        var normalizedTitle = (request.Title ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(normalizedTitle))
        {
            return CourseMutationResult.Fail("Vui lòng nhập tên khóa học.");
        }

        if (await IsCourseTitleDuplicateAsync(normalizedTitle, excludeCourseId: courseId, cancellationToken))
        {
            return CourseMutationResult.Fail("Tên khóa học đã tồn tại. Vui lòng chọn tên khóa học khác.");
        }

        string? uploadedThumbUrl = null;
        string? uploadedPreviewUrl = null;
        string? oldThumbToDelete = null;
        string? oldPreviewToDelete = null;

        try
        {
            var existingSnapshot = await _dbContext.Courses
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

            if (existingSnapshot is null)
            {
                return CourseMutationResult.Fail("Không tìm thấy khóa học cần cập nhật.");
            }

            if (request.ThumbnailFile is not null)
            {
                var thumbResult = await _fileStorage.SaveThumbnailAsync(request.ThumbnailFile, cancellationToken);
                if (!thumbResult.Succeeded)
                {
                    return CourseMutationResult.Fail(thumbResult.ErrorMessage ?? "Tải ảnh đại diện thất bại.");
                }
                uploadedThumbUrl = thumbResult.RelativeUrl;
            }

            var previewValidation = await ResolvePreviewVideoAsync(
                request.PreviewVideoType,
                request.PreviewVideoUrl,
                request.PreviewVideoFile,
                existingSnapshot.PreviewVideoUrl,
                cancellationToken);

            if (!previewValidation.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
                return CourseMutationResult.Fail(previewValidation.ErrorMessage!);
            }
            uploadedPreviewUrl = previewValidation.NewUploadedUrl;

            var slugResolution = await ResolveSlugAsync(normalizedTitle, request.Slug, courseId, cancellationToken);
            if (!slugResolution.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
                _fileStorage.DeleteLocalFileIfExists(uploadedPreviewUrl);
                return CourseMutationResult.Fail(slugResolution.ErrorMessage!);
            }

            var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                // Bậc 3: Khóa dòng Courses(CourseId) theo thứ tự khóa toàn cục
                await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

                var course = await _dbContext.Courses
                    .FirstOrDefaultAsync(c => c.CourseId == courseId, ct);

                if (course is null)
                {
                    return CourseMutationResult.Fail("Không tìm thấy khóa học.");
                }

                if (await IsCourseTitleDuplicateAsync(normalizedTitle, excludeCourseId: courseId, ct))
                {
                    return CourseMutationResult.Fail("Tên khóa học đã tồn tại. Vui lòng chọn tên khóa học khác.");
                }

                // Kiểm tra điều kiện xuất bản sau khi đã giữ khóa Course
                if (request.Status == "Published")
                {
                    var hasActiveCountedLesson = await HasActiveCountedLessonAsync(course.CourseId, ct);
                    if (!hasActiveCountedLesson)
                    {
                        return CourseMutationResult.Fail("Không thể xuất bản khóa học khi chưa có ít nhất 1 bài học thuộc chương đang hoạt động và được tính vào tiến độ hoàn thành.");
                    }
                }

                // Nếu khóa đã có Enrollment thì không cho chuyển ngược về Draft (chỉ được Hidden hoặc Published)
                if (request.Status == "Draft" && course.Status != "Draft")
                {
                    var hasEnrollments = await _dbContext.Enrollments
                        .AnyAsync(e => e.CourseId == course.CourseId, ct);
                    if (hasEnrollments)
                    {
                        return CourseMutationResult.Fail("Khóa học đã có học viên đăng ký, không thể chuyển về Nháp (Draft). Vui lòng dùng trạng thái Ẩn (Hidden) để ngừng bán mới.");
                    }
                }

                if (uploadedThumbUrl is not null && !string.Equals(course.ThumbnailUrl, uploadedThumbUrl, StringComparison.OrdinalIgnoreCase))
                {
                    oldThumbToDelete = course.ThumbnailUrl;
                    course.ThumbnailUrl = uploadedThumbUrl;
                }
                else if (uploadedThumbUrl is null && request.ThumbnailUrl is not null)
                {
                    var nextThumb = NormalizeOptional(request.ThumbnailUrl);
                    if (!string.Equals(course.ThumbnailUrl, nextThumb, StringComparison.OrdinalIgnoreCase))
                    {
                        oldThumbToDelete = course.ThumbnailUrl;
                        course.ThumbnailUrl = nextThumb;
                    }
                }

                if (!string.Equals(course.PreviewVideoUrl, previewValidation.FinalUrl, StringComparison.OrdinalIgnoreCase))
                {
                    oldPreviewToDelete = course.PreviewVideoUrl;
                }

                var oldStatus = course.Status;
                course.Title = normalizedTitle;
                course.Slug = slugResolution.Slug!;
                course.Description = NormalizeOptional(request.Description);
                course.Objectives = NormalizeOptional(request.Objectives);
                course.Level = request.Level.Trim();
                course.ProgramDetailId = request.ProgramDetailId;
                course.Price = request.Price;
                course.PreviewVideoType = previewValidation.FinalType;
                course.PreviewVideoUrl = previewValidation.FinalUrl;
                course.Status = request.Status;
                if (request.CertificateEnabled.HasValue)
                {
                    course.CertificateEnabled = request.CertificateEnabled.Value;
                }
                if (request.MinCompletionPercent.HasValue)
                {
                    course.MinCompletionPercent = Math.Clamp(request.MinCompletionPercent.Value, 1, 100);
                }
                if (request.RequireFinalQuizPass.HasValue)
                {
                    course.RequireFinalQuizPass = request.RequireFinalQuizPass.Value;
                }
                if (request.CertificateTitle is not null)
                {
                    course.CertificateTitle = NormalizeOptional(request.CertificateTitle);
                }
                if (request.CertificateTemplateUrl is not null)
                {
                    course.CertificateTemplateUrl = NormalizeOptional(request.CertificateTemplateUrl);
                }
                if (request.CertificateSignerName is not null)
                {
                    course.CertificateSignerName = NormalizeOptional(request.CertificateSignerName);
                }
                course.UpdatedAt = DateTime.UtcNow;

                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "Course.Update",
                    "Course",
                    course.CourseId,
                    new { course.Title, course.Slug, course.Price, OldStatus = oldStatus, NewStatus = course.Status },
                    ct);

                return CourseMutationResult.Ok(course.CourseId);
            }, cancellationToken: cancellationToken);

            if (!result.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
                _fileStorage.DeleteLocalFileIfExists(uploadedPreviewUrl);
            }
            else
            {
                _fileStorage.DeleteLocalFileIfExists(oldThumbToDelete);
                _fileStorage.DeleteLocalFileIfExists(oldPreviewToDelete);
            }

            return result;
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(uploadedThumbUrl);
            _fileStorage.DeleteLocalFileIfExists(uploadedPreviewUrl);
            throw;
        }
    }

    public async Task<ServiceResult> ChangeCourseStatusAsync(
        int courseId,
        string newStatus,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedCourseStatuses.Contains(newStatus))
        {
            return ServiceResult.Fail("Trạng thái không hợp lệ.");
        }

        return await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var course = await _dbContext.Courses.FirstOrDefaultAsync(c => c.CourseId == courseId, ct);
            if (course is null)
            {
                return ServiceResult.Fail("Không tìm thấy khóa học.");
            }

            if (newStatus == "Published")
            {
                var hasActiveCountedLesson = await HasActiveCountedLessonAsync(courseId, ct);
                if (!hasActiveCountedLesson)
                {
                    return ServiceResult.Fail("Khóa học phải có ít nhất 1 bài học đang hoạt động (thuộc chương đang hoạt động) và được tính vào tiến độ mới có thể xuất bản.");
                }
            }

            if (newStatus == "Draft" && course.Status != "Draft")
            {
                var hasEnrollments = await _dbContext.Enrollments.AnyAsync(e => e.CourseId == courseId, ct);
                if (hasEnrollments)
                {
                    return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể chuyển về Nháp (Draft). Vui lòng dùng trạng thái Ẩn (Hidden).");
                }
            }

            var oldStatus = course.Status;
            course.Status = newStatus;
            course.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "Course.ChangeStatus",
                "Course",
                course.CourseId,
                new { OldStatus = oldStatus, NewStatus = newStatus },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);
    }

    public async Task<ServiceResult> DeleteCourseAsync(
        int courseId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var filesToDelete = new List<string?>();

        var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var course = await _dbContext.Courses
                .Include(c => c.Sections)
                    .ThenInclude(s => s.Lessons)
                        .ThenInclude(l => l.Resources)
                .FirstOrDefaultAsync(c => c.CourseId == courseId, ct);

            if (course is null)
            {
                return ServiceResult.Fail("Không tìm thấy khóa học.");
            }

            var hasEnrollments = await _dbContext.Enrollments.AnyAsync(e => e.CourseId == courseId, ct);
            if (hasEnrollments)
            {
                return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể xóa để bảo toàn tiến độ học tập. Vui lòng chuyển sang trạng thái Ẩn hoặc Nhân bản sang phiên bản mới.");
            }

            var hasOrders = await _dbContext.Orders.AnyAsync(o => o.CourseId == courseId, ct);
            var hasQuizzes = await _dbContext.Quizzes.AnyAsync(q => q.CourseId == courseId, ct);
            var hasCertificates = await _dbContext.Certificates.AnyAsync(cert => cert.CourseId == courseId, ct);

            if (hasOrders || hasQuizzes || hasCertificates)
            {
                return ServiceResult.Fail("Không thể xóa khóa học đã phát sinh đơn hàng, bài kiểm tra hoặc chứng chỉ. Vui lòng chuyển trạng thái khóa học sang Ẩn (Hidden) hoặc Nhân bản sang phiên bản mới.");
            }

            var lessonIds = course.Sections.SelectMany(s => s.Lessons).Select(l => l.LessonId).ToList();
            if (lessonIds.Count > 0)
            {
                var hasProgress = await _dbContext.LearningProgresses.AnyAsync(lp => lessonIds.Contains(lp.LessonId), ct);
                if (hasProgress)
                {
                    return ServiceResult.Fail("Không thể xóa khóa học vì đã có dữ liệu tiến độ học tập. Vui lòng chuyển trạng thái sang Ẩn (Hidden).");
                }
            }

            filesToDelete.Add(course.ThumbnailUrl);
            filesToDelete.Add(course.PreviewVideoUrl);
            filesToDelete.Add(course.CertificateTemplateUrl);
            foreach (var lesson in course.Sections.SelectMany(s => s.Lessons))
            {
                filesToDelete.Add(lesson.VideoUrl);
                foreach (var res in lesson.Resources)
                {
                    filesToDelete.Add(res.FileUrl);
                }
            }

            var title = course.Title;
            var allResources = course.Sections.SelectMany(s => s.Lessons).SelectMany(l => l.Resources).ToList();
            var allLessons = course.Sections.SelectMany(s => s.Lessons).ToList();
            var allSections = course.Sections.ToList();

            _dbContext.LessonResources.RemoveRange(allResources);
            _dbContext.Lessons.RemoveRange(allLessons);
            _dbContext.CourseSections.RemoveRange(allSections);
            _dbContext.Courses.Remove(course);

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "Course.Delete",
                "Course",
                courseId,
                new { Title = title },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);

        if (result.Succeeded)
        {
            await DeleteLocalFilesIfUnreferencedAsync(filesToDelete, cancellationToken);
        }

        return result;
    }

    public async Task<QuizServiceResult<AdminCloneCourseResponse>> CloneCourseAsync(
        int courseId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var clonedResult = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var source = await _dbContext.Courses
                .AsNoTracking()
                .Include(c => c.Sections.OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId))
                    .ThenInclude(s => s.Lessons.OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId))
                        .ThenInclude(l => l.Resources.OrderBy(r => r.ResourceId))
                .FirstOrDefaultAsync(c => c.CourseId == courseId, ct);

            if (source is null)
            {
                return QuizServiceResult<AdminCloneCourseResponse>.NotFound("Không tìm thấy khóa học cần nhân bản.");
            }

            var now = DateTime.UtcNow;
            var clonedTitle = await GenerateUniqueCloneTitleAsync(source.Title, ct);
            var clonedSlug = await GenerateUniqueCloneSlugAsync(source.Slug, ct);

            var clonedCourse = new Course
            {
                Title = clonedTitle,
                Slug = clonedSlug,
                Description = source.Description,
                Objectives = source.Objectives,
                Level = source.Level,
                ProgramDetailId = source.ProgramDetailId,
                Price = source.Price,
                ThumbnailUrl = source.ThumbnailUrl,
                PreviewVideoType = source.PreviewVideoType,
                PreviewVideoUrl = source.PreviewVideoUrl,
                Status = "Draft",
                CertificateEnabled = source.CertificateEnabled,
                MinCompletionPercent = source.MinCompletionPercent,
                RequireFinalQuizPass = source.RequireFinalQuizPass,
                CertificateTitle = source.CertificateTitle,
                CertificateTemplateUrl = source.CertificateTemplateUrl,
                CertificateSignerName = source.CertificateSignerName,
                CreatedAt = now,
                UpdatedAt = now
            };

            _dbContext.Courses.Add(clonedCourse);
            await _dbContext.SaveChangesAsync(ct);

            var clonedSectionCount = 0;
            var clonedLessonCount = 0;

            foreach (var srcSection in source.Sections.OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId))
            {
                var newSection = new CourseSection
                {
                    CourseId = clonedCourse.CourseId,
                    Title = srcSection.Title,
                    SortOrder = srcSection.SortOrder,
                    IsActive = srcSection.IsActive,
                    CreatedAt = now
                };

                _dbContext.CourseSections.Add(newSection);
                await _dbContext.SaveChangesAsync(ct);
                clonedSectionCount++;

                foreach (var srcLesson in srcSection.Lessons.OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId))
                {
                    var newLesson = new Lesson
                    {
                        SectionId = newSection.SectionId,
                        Title = srcLesson.Title,
                        Description = srcLesson.Description,
                        Objectives = srcLesson.Objectives,
                        TranscriptText = srcLesson.TranscriptText,
                        VideoSourceType = srcLesson.VideoSourceType,
                        VideoUrl = srcLesson.VideoUrl,
                        DurationSeconds = srcLesson.DurationSeconds,
                        SortOrder = srcLesson.SortOrder,
                        IsPreview = srcLesson.IsPreview,
                        IsCountedForProgress = srcLesson.IsCountedForProgress,
                        IsActive = srcLesson.IsActive,
                        CreatedAt = now,
                        UpdatedAt = now
                    };

                    _dbContext.Lessons.Add(newLesson);
                    await _dbContext.SaveChangesAsync(ct);
                    clonedLessonCount++;

                    if (srcLesson.Resources.Count > 0)
                    {
                        foreach (var srcRes in srcLesson.Resources.OrderBy(r => r.ResourceId))
                        {
                            _dbContext.LessonResources.Add(new LessonResource
                            {
                                LessonId = newLesson.LessonId,
                                FileName = srcRes.FileName,
                                FileUrl = srcRes.FileUrl,
                                ResourceType = srcRes.ResourceType,
                                FileSizeBytes = srcRes.FileSizeBytes,
                                CreatedAt = now
                            });
                        }

                        await _dbContext.SaveChangesAsync(ct);
                    }
                }
            }

            await _auditLog.LogAsync(
                adminId,
                "CloneCourse",
                "Course",
                clonedCourse.CourseId,
                new
                {
                    SourceCourseId = source.CourseId,
                    SourceTitle = source.Title,
                    ClonedCourseId = clonedCourse.CourseId,
                    clonedCourse.Title,
                    clonedCourse.Slug,
                    clonedCourse.Status,
                    ClonedSectionCount = clonedSectionCount,
                    ClonedLessonCount = clonedLessonCount
                },
                ct);

            return QuizServiceResult<AdminCloneCourseResponse>.Ok(new AdminCloneCourseResponse
            {
                Id = clonedCourse.CourseId,
                CourseId = clonedCourse.CourseId,
                Title = clonedCourse.Title,
                Slug = clonedCourse.Slug,
                Status = clonedCourse.Status,
                ClonedSectionCount = clonedSectionCount,
                ClonedLessonCount = clonedLessonCount
            });
        }, cancellationToken: cancellationToken);

        if (clonedResult.Succeeded && clonedResult.Data is not null)
        {
            await _certificateTemplateStore.CloneCourseConfigAsync(
                courseId,
                clonedResult.Data.CourseId,
                cancellationToken);
            await _gradingConfigStore.CloneCourseConfigAsync(
                courseId,
                clonedResult.Data.CourseId,
                cancellationToken);
        }

        return clonedResult;
    }

    // =========================================================================
    // ADMIN - COURSE CONTENT & SECTIONS
    // =========================================================================

    public async Task<AdminCourseContentResponse?> GetCourseContentAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .Include(c => c.Sections.OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId))
                .ThenInclude(s => s.Lessons.OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId))
                    .ThenInclude(l => l.Resources.OrderBy(r => r.ResourceId))
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return null;
        }

        var stats = await GetCourseEnrollmentProgressStatsAsync([courseId], cancellationToken);
        stats.TryGetValue(courseId, out var stat);
        var enrolledCount = stat.Enrolled;

        var hasEnrollments = enrolledCount > 0 || await _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(e => e.CourseId == courseId, cancellationToken);

        var lessonIds = course.Sections.SelectMany(s => s.Lessons).Select(l => l.LessonId).ToList();
        var lessonIdsWithProgress = lessonIds.Count == 0
            ? new HashSet<int>()
            : (await _dbContext.LearningProgresses
                .AsNoTracking()
                .Where(lp => lessonIds.Contains(lp.LessonId))
                .Select(lp => lp.LessonId)
                .Distinct()
                .ToListAsync(cancellationToken)).ToHashSet();

        var questionCountsByLesson = lessonIds.Count == 0
            ? new Dictionary<int, int>()
            : await _dbContext.Questions
                .AsNoTracking()
                .Where(q => q.SourceLessonId != null && lessonIds.Contains(q.SourceLessonId.Value) && q.Status == "Active")
                .GroupBy(q => q.SourceLessonId!.Value)
                .ToDictionaryAsync(g => g.Key, g => g.Count(), cancellationToken);

        var activeCountedCount = course.Sections
            .Where(s => s.IsActive)
            .SelectMany(s => s.Lessons)
            .Count(l => l.IsActive && l.IsCountedForProgress);

        return new AdminCourseContentResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseStatus = course.Status,
            HasEnrollments = hasEnrollments,
            EnrolledCount = enrolledCount,
            CompletedCount = stat.Completed,
            InProgressCount = stat.InProgress,
            ActiveCountedLessonsCount = activeCountedCount,
            Sections = course.Sections
                .OrderBy(s => s.SortOrder).ThenBy(s => s.SectionId)
                .Select(s =>
                {
                    var lessons = s.Lessons
                        .OrderBy(l => l.SortOrder).ThenBy(l => l.LessonId)
                        .Select(l => new AdminLessonItemResponse
                        {
                            LessonId = l.LessonId,
                            SectionId = l.SectionId,
                            Title = l.Title,
                            Description = l.Description,
                            Objectives = l.Objectives,
                            VideoSourceType = l.VideoSourceType,
                            VideoUrl = l.VideoUrl,
                            DurationSeconds = l.DurationSeconds,
                            SortOrder = l.SortOrder,
                            IsPreview = l.IsPreview,
                            IsCountedForProgress = l.IsCountedForProgress,
                            IsActive = l.IsActive,
                            HasProgressRecords = lessonIdsWithProgress.Contains(l.LessonId),
                            ResourceCount = l.Resources.Count,
                            QuestionCount = questionCountsByLesson.GetValueOrDefault(l.LessonId, 0),
                            Resources = l.Resources
                                .OrderBy(r => r.ResourceId)
                                .Select(r => new AdminResourceItemResponse
                                {
                                    ResourceId = r.ResourceId,
                                    LessonId = r.LessonId,
                                    FileName = r.FileName,
                                    FileUrl = r.FileUrl,
                                    ResourceType = r.ResourceType,
                                    FileSizeBytes = r.FileSizeBytes
                                })
                                .ToList()
                        })
                        .ToList();

                    return new AdminSectionItemResponse
                    {
                        SectionId = s.SectionId,
                        CourseId = s.CourseId,
                        Title = s.Title,
                        SortOrder = s.SortOrder,
                        IsActive = s.IsActive,
                        HasProgressRecords = lessons.Any(l => l.HasProgressRecords),
                        Lessons = lessons
                    };
                })
                .ToList()
        };
    }

    public async Task<AdminSectionDetailResponse?> GetSectionForAdminAsync(int sectionId, CancellationToken cancellationToken = default)
    {
        var section = await _dbContext.CourseSections
            .AsNoTracking()
            .Include(s => s.Course)
            .FirstOrDefaultAsync(s => s.SectionId == sectionId, cancellationToken);

        if (section is null)
        {
            return null;
        }

        return new AdminSectionDetailResponse
        {
            SectionId = section.SectionId,
            CourseId = section.CourseId,
            CourseTitle = section.Course.Title,
            Title = section.Title,
            SortOrder = section.SortOrder,
            IsActive = section.IsActive
        };
    }

    public async Task<CourseMutationResult> CreateSectionAsync(
        int courseId,
        AdminUpsertSectionRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        return await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var courseExists = await _dbContext.Courses.AnyAsync(c => c.CourseId == courseId, ct);
            if (!courseExists)
            {
                return CourseMutationResult.Fail("Không tìm thấy khóa học.");
            }

            if (await HasActiveEnrollmentsAsync(courseId, ct))
            {
                return CourseMutationResult.Fail("Khóa học đã có học viên đăng ký, không thể thêm chương mới làm thay đổi cấu trúc khung chương trình. Vui lòng nhân bản khóa học sang phiên bản mới.");
            }

            var section = new CourseSection
            {
                CourseId = courseId,
                Title = request.Title.Trim(),
                SortOrder = request.SortOrder,
                IsActive = request.IsActive,
                CreatedAt = DateTime.UtcNow
            };

            _dbContext.CourseSections.Add(section);
            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "CourseSection.Create",
                "CourseSection",
                section.SectionId,
                new { section.CourseId, section.Title, section.SortOrder, section.IsActive },
                ct);

            return CourseMutationResult.Ok(section.SectionId);
        }, cancellationToken: cancellationToken);
    }

    public async Task<ServiceResult> UpdateSectionAsync(
        int sectionId,
        AdminUpsertSectionRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var courseId = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.SectionId == sectionId)
            .Select(s => (int?)s.CourseId)
            .FirstOrDefaultAsync(cancellationToken);

        if (courseId is null)
        {
            return ServiceResult.Fail("Không tìm thấy chương cần cập nhật.");
        }

        return await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId.Value, ct);

            var section = await _dbContext.CourseSections
                .Include(s => s.Course)
                .Include(s => s.Lessons)
                .FirstOrDefaultAsync(s => s.SectionId == sectionId, ct);

            if (section is null)
            {
                return ServiceResult.Fail("Không tìm thấy chương.");
            }

            if (section.SortOrder != request.SortOrder && await HasActiveEnrollmentsAsync(courseId.Value, ct))
            {
                return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể sắp xếp lại thứ tự chương để tránh xáo trộn tiến độ học tập. Vui lòng nhân bản khóa học sang phiên bản mới.");
            }

            // Bảo vệ cấu trúc khi ẩn chương (v2.0 Final Mục 2.3.1 & 2.3.2)
            if (section.IsActive && !request.IsActive)
            {
                var countedLessonIds = section.Lessons
                    .Where(l => l.IsCountedForProgress)
                    .Select(l => l.LessonId)
                    .ToList();

                if (countedLessonIds.Count > 0)
                {
                    var hasProgressOnCounted = await _dbContext.LearningProgresses
                        .AnyAsync(lp => countedLessonIds.Contains(lp.LessonId), ct);

                    if (hasProgressOnCounted)
                    {
                        return ServiceResult.Fail("Không thể ẩn chương này vì chứa bài học tính tiến độ đã được ghi nhận trong tiến độ học tập của học viên. Nếu muốn ngừng bán mới, hãy chuyển trạng thái khóa học sang Ẩn (Hidden).");
                    }
                }

                if (section.Course.Status == "Published")
                {
                    var otherActiveCountedExists = await _dbContext.Lessons
                        .AnyAsync(l =>
                            l.Section.CourseId == section.CourseId &&
                            l.SectionId != section.SectionId &&
                            l.Section.IsActive &&
                            l.IsActive &&
                            l.IsCountedForProgress, ct);

                    if (!otherActiveCountedExists)
                    {
                        return ServiceResult.Fail("Khóa học đang ở trạng thái Xuất bản (Published) phải còn ít nhất 1 bài học đang hoạt động được tính vào tiến độ. Không thể ẩn chương duy nhất còn lại.");
                    }
                }
            }

            section.Title = request.Title.Trim();
            section.SortOrder = request.SortOrder;
            section.IsActive = request.IsActive;

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "CourseSection.Update",
                "CourseSection",
                section.SectionId,
                new { section.CourseId, section.Title, section.SortOrder, section.IsActive },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);
    }

    public async Task<ServiceResult> DeleteSectionAsync(
        int sectionId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var courseId = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.SectionId == sectionId)
            .Select(s => (int?)s.CourseId)
            .FirstOrDefaultAsync(cancellationToken);

        if (courseId is null)
        {
            return ServiceResult.Fail("Không tìm thấy chương cần xóa.");
        }

        var filesToDelete = new List<string?>();

        var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId.Value, ct);

            var section = await _dbContext.CourseSections
                .Include(s => s.Course)
                .Include(s => s.Lessons)
                    .ThenInclude(l => l.Resources)
                .FirstOrDefaultAsync(s => s.SectionId == sectionId, ct);

            if (section is null)
            {
                return ServiceResult.Fail("Không tìm thấy chương.");
            }

            if (await HasActiveEnrollmentsAsync(courseId.Value, ct))
            {
                return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể xóa chương để bảo toàn tiến độ học tập. Vui lòng nhân bản khóa học sang phiên bản mới.");
            }

            var lessonIds = section.Lessons.Select(l => l.LessonId).ToList();
            if (lessonIds.Count > 0)
            {
                var hasProgress = await _dbContext.LearningProgresses.AnyAsync(lp => lessonIds.Contains(lp.LessonId), ct);
                if (hasProgress)
                {
                    return ServiceResult.Fail("Không thể xóa chương vì có bài học đã gắn với tiến độ học tập của học viên.");
                }

                var hasQuiz = await _dbContext.Quizzes.AnyAsync(q => q.LessonId != null && lessonIds.Contains(q.LessonId.Value), ct);
                if (hasQuiz)
                {
                    return ServiceResult.Fail("Không thể xóa chương vì có bài học đang gắn với bài kiểm tra.");
                }
            }

            if (section.Course.Status == "Published")
            {
                var otherActiveCountedExists = await _dbContext.Lessons
                    .AnyAsync(l =>
                        l.Section.CourseId == section.CourseId &&
                        l.SectionId != section.SectionId &&
                        l.Section.IsActive &&
                        l.IsActive &&
                        l.IsCountedForProgress, ct);

                if (!otherActiveCountedExists)
                {
                    return ServiceResult.Fail("Không thể xóa chương cuối cùng chứa bài học tính tiến độ của khóa học đang Xuất bản (Published).");
                }
            }

            foreach (var lesson in section.Lessons)
            {
                filesToDelete.Add(lesson.VideoUrl);
                foreach (var res in lesson.Resources)
                {
                    filesToDelete.Add(res.FileUrl);
                }
            }

            var title = section.Title;
            _dbContext.LessonResources.RemoveRange(section.Lessons.SelectMany(l => l.Resources));
            _dbContext.Lessons.RemoveRange(section.Lessons);
            _dbContext.CourseSections.Remove(section);

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "CourseSection.Delete",
                "CourseSection",
                sectionId,
                new { CourseId = courseId.Value, Title = title },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);

        if (result.Succeeded)
        {
            await DeleteLocalFilesIfUnreferencedAsync(filesToDelete, cancellationToken);
        }

        return result;
    }

    // =========================================================================
    // ADMIN - LESSONS
    // =========================================================================

    public async Task<AdminLessonDetailResponse?> GetLessonForAdminAsync(int lessonId, CancellationToken cancellationToken = default)
    {
        var lesson = await _dbContext.Lessons
            .AsNoTracking()
            .Include(l => l.Section)
                .ThenInclude(s => s.Course)
            .FirstOrDefaultAsync(l => l.LessonId == lessonId, cancellationToken);

        if (lesson is null)
        {
            return null;
        }

        var isStructureLocked = await _dbContext.LearningProgresses
            .AsNoTracking()
            .AnyAsync(lp => lp.LessonId == lessonId, cancellationToken);

        var sections = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.CourseId == lesson.Section.CourseId)
            .OrderBy(s => s.SortOrder)
            .ThenBy(s => s.SectionId)
            .Select(s => new AdminSectionOptionDto
            {
                SectionId = s.SectionId,
                Title = s.Title
            })
            .ToListAsync(cancellationToken);

        var questionCount = await _dbContext.Questions
            .AsNoTracking()
            .CountAsync(q => q.SourceLessonId == lessonId && q.Status == "Active", cancellationToken);

        return new AdminLessonDetailResponse
        {
            LessonId = lesson.LessonId,
            CourseId = lesson.Section.CourseId,
            CourseTitle = lesson.Section.Course.Title,
            SectionId = lesson.SectionId,
            Title = lesson.Title,
            Description = lesson.Description,
            Objectives = lesson.Objectives,
            TranscriptText = lesson.TranscriptText,
            VideoSourceType = lesson.VideoSourceType,
            VideoUrl = lesson.VideoUrl,
            DurationSeconds = lesson.DurationSeconds,
            SortOrder = lesson.SortOrder,
            IsPreview = lesson.IsPreview,
            IsCountedForProgress = lesson.IsCountedForProgress,
            IsActive = lesson.IsActive,
            IsStructureLocked = isStructureLocked,
            QuestionCount = questionCount,
            AvailableSections = sections
        };
    }

    public async Task<CourseMutationResult> CreateLessonAsync(
        AdminUpsertLessonRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedVideoTypes.Contains(request.VideoSourceType))
        {
            return CourseMutationResult.Fail("Loại nguồn video không hợp lệ.");
        }

        var sectionInfo = await _dbContext.CourseSections
            .AsNoTracking()
            .Select(s => new { s.SectionId, s.CourseId })
            .FirstOrDefaultAsync(s => s.SectionId == request.SectionId, cancellationToken);

        if (sectionInfo is null)
        {
            return CourseMutationResult.Fail("Không tìm thấy chương đã chọn.");
        }

        if (await HasActiveEnrollmentsAsync(sectionInfo.CourseId, cancellationToken))
        {
            return CourseMutationResult.Fail("Khóa học đã có học viên đăng ký, không thể thêm bài học mới làm thay đổi cấu trúc tiến độ. Vui lòng nhân bản khóa học sang phiên bản mới.");
        }

        // Upload MP4 NGOÀI DB Transaction
        var videoResolution = await ResolveLessonVideoAsync(
            request.VideoSourceType,
            request.VideoUrl,
            request.VideoFile,
            existingUrl: null,
            cancellationToken);

        if (!videoResolution.Succeeded)
        {
            return CourseMutationResult.Fail(videoResolution.ErrorMessage!);
        }

        try
        {
            var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                await RowLockHelper.LockCourseAsync(_dbContext, sectionInfo.CourseId, ct);

                var sectionExists = await _dbContext.CourseSections
                    .AnyAsync(s => s.SectionId == request.SectionId && s.CourseId == sectionInfo.CourseId, ct);
                if (!sectionExists)
                {
                    return CourseMutationResult.Fail("Chương không tồn tại hoặc không thuộc khóa học.");
                }

                if (await HasActiveEnrollmentsAsync(sectionInfo.CourseId, ct))
                {
                    return CourseMutationResult.Fail("Khóa học đã có học viên đăng ký, không thể thêm bài học mới làm thay đổi cấu trúc tiến độ. Vui lòng nhân bản khóa học sang phiên bản mới.");
                }

                var now = DateTime.UtcNow;
                var lesson = new Lesson
                {
                    SectionId = request.SectionId,
                    Title = request.Title.Trim(),
                    Description = NormalizeOptional(request.Description),
                    Objectives = NormalizeOptional(request.Objectives),
                    TranscriptText = NormalizeOptional(request.TranscriptText),
                    VideoSourceType = request.VideoSourceType,
                    VideoUrl = videoResolution.FinalUrl,
                    DurationSeconds = request.DurationSeconds,
                    SortOrder = request.SortOrder,
                    IsPreview = request.IsPreview,
                    IsCountedForProgress = request.IsCountedForProgress,
                    IsActive = request.IsActive,
                    CreatedAt = now,
                    UpdatedAt = now
                };

                _dbContext.Lessons.Add(lesson);
                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "Lesson.Create",
                    "Lesson",
                    lesson.LessonId,
                    new
                    {
                        CourseId = sectionInfo.CourseId,
                        lesson.SectionId,
                        lesson.Title,
                        lesson.VideoSourceType,
                        lesson.IsPreview,
                        lesson.IsCountedForProgress
                    },
                    ct);

                return CourseMutationResult.Ok(lesson.LessonId);
            }, cancellationToken: cancellationToken);

            if (!result.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(videoResolution.NewUploadedUrl);
            }

            return result;
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(videoResolution.NewUploadedUrl);
            throw;
        }
    }

    public async Task<ServiceResult> UpdateLessonAsync(
        int lessonId,
        AdminUpsertLessonRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedVideoTypes.Contains(request.VideoSourceType))
        {
            return ServiceResult.Fail("Loại nguồn video không hợp lệ.");
        }

        var existingLesson = await _dbContext.Lessons
            .AsNoTracking()
            .Include(l => l.Section)
            .FirstOrDefaultAsync(l => l.LessonId == lessonId, cancellationToken);

        if (existingLesson is null)
        {
            return ServiceResult.Fail("Không tìm thấy bài học cần cập nhật.");
        }

        var targetSectionCourseId = await _dbContext.CourseSections
            .AsNoTracking()
            .Where(s => s.SectionId == request.SectionId)
            .Select(s => (int?)s.CourseId)
            .FirstOrDefaultAsync(cancellationToken);

        if (targetSectionCourseId is null || targetSectionCourseId.Value != existingLesson.Section.CourseId)
        {
            return ServiceResult.Fail("Chương đích không hợp lệ hoặc không thuộc cùng khóa học.");
        }

        var videoResolution = await ResolveLessonVideoAsync(
            request.VideoSourceType,
            request.VideoUrl,
            request.VideoFile,
            existingLesson.VideoUrl,
            cancellationToken);

        if (!videoResolution.Succeeded)
        {
            return ServiceResult.Fail(videoResolution.ErrorMessage!);
        }

        string? oldVideoToDelete = null;

        try
        {
            var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                // Bậc 3: Khóa Course trước khi kiểm tra LearningProgresses & cập nhật Lesson
                await RowLockHelper.LockCourseAsync(_dbContext, existingLesson.Section.CourseId, ct);

                var lesson = await _dbContext.Lessons
                    .Include(l => l.Section)
                        .ThenInclude(s => s.Course)
                    .FirstOrDefaultAsync(l => l.LessonId == lessonId, ct);

                if (lesson is null)
                {
                    return ServiceResult.Fail("Không tìm thấy bài học.");
                }

                if ((lesson.SortOrder != request.SortOrder || lesson.SectionId != request.SectionId) &&
                    await HasActiveEnrollmentsAsync(existingLesson.Section.CourseId, ct))
                {
                    return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể sắp xếp lại thứ tự hoặc chuyển chương bài học để tránh xáo trộn tiến độ học tập. Vui lòng nhân bản khóa học sang phiên bản mới.");
                }

                // Kiểm tra quy tắc bảo vệ cấu trúc (v2.0 Final Mục 2.3.2)
                var hasProgress = await _dbContext.LearningProgresses
                    .AnyAsync(lp => lp.LessonId == lesson.LessonId, ct);

                if (hasProgress)
                {
                    if (lesson.SectionId != request.SectionId)
                    {
                        return ServiceResult.Fail("Không thể chuyển chương (Section) của bài học đã có dữ liệu tiến độ học tập của học viên.");
                    }

                    if (lesson.IsCountedForProgress != request.IsCountedForProgress)
                    {
                        return ServiceResult.Fail("Không thể thay đổi cờ 'Tính vào tiến độ hoàn thành' đối với bài học đã được ghi nhận cho học viên.");
                    }

                    if (lesson.IsCountedForProgress && lesson.IsActive && !request.IsActive)
                    {
                        return ServiceResult.Fail("Không thể ẩn bài học tính tiến độ đã có học viên đăng ký. Nếu muốn ngừng bán mới, hãy ẩn toàn bộ khóa học.");
                    }
                }

                // Bảo đảm khóa học đang Published vẫn còn >= 1 bài học hoạt động tính tiến độ
                if (lesson.Section.Course.Status == "Published")
                {
                    var targetSectionActive = await _dbContext.CourseSections
                        .Where(s => s.SectionId == request.SectionId)
                        .Select(s => s.IsActive)
                        .FirstAsync(ct);

                    var willThisBeActiveCounted = targetSectionActive && request.IsActive && request.IsCountedForProgress;
                    if (!willThisBeActiveCounted)
                    {
                        var otherActiveCountedExists = await _dbContext.Lessons
                            .AnyAsync(l =>
                                l.Section.CourseId == lesson.Section.CourseId &&
                                l.LessonId != lesson.LessonId &&
                                l.Section.IsActive &&
                                l.IsActive &&
                                l.IsCountedForProgress, ct);

                        if (!otherActiveCountedExists)
                        {
                            return ServiceResult.Fail("Khóa học đang Xuất bản (Published) bắt buộc phải có ít nhất 1 bài học đang hoạt động được tính vào tiến độ.");
                        }
                    }
                }

                if (!string.Equals(lesson.VideoUrl, videoResolution.FinalUrl, StringComparison.OrdinalIgnoreCase))
                {
                    oldVideoToDelete = lesson.VideoUrl;
                }

                lesson.SectionId = request.SectionId;
                lesson.Title = request.Title.Trim();
                lesson.Description = NormalizeOptional(request.Description);
                lesson.Objectives = NormalizeOptional(request.Objectives);
                lesson.TranscriptText = NormalizeOptional(request.TranscriptText);
                lesson.VideoSourceType = request.VideoSourceType;
                lesson.VideoUrl = videoResolution.FinalUrl;
                lesson.DurationSeconds = request.DurationSeconds;
                lesson.SortOrder = request.SortOrder;
                lesson.IsPreview = request.IsPreview;
                lesson.IsCountedForProgress = request.IsCountedForProgress;
                lesson.IsActive = request.IsActive;
                lesson.UpdatedAt = DateTime.UtcNow;

                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "Lesson.Update",
                    "Lesson",
                    lesson.LessonId,
                    new { lesson.SectionId, lesson.Title, lesson.VideoSourceType, lesson.IsPreview, lesson.IsCountedForProgress, lesson.IsActive },
                    ct);

                return ServiceResult.Ok();
            }, cancellationToken: cancellationToken);

            if (!result.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(videoResolution.NewUploadedUrl);
            }
            else
            {
                _fileStorage.DeleteLocalFileIfExists(oldVideoToDelete);
            }

            return result;
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(videoResolution.NewUploadedUrl);
            throw;
        }
    }

    public async Task<ServiceResult> DeleteLessonAsync(
        int lessonId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var courseId = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.LessonId == lessonId)
            .Select(l => (int?)l.Section.CourseId)
            .FirstOrDefaultAsync(cancellationToken);

        if (courseId is null)
        {
            return ServiceResult.Fail("Không tìm thấy bài học cần xóa.");
        }

        var filesToDelete = new List<string?>();

        var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId.Value, ct);

            var lesson = await _dbContext.Lessons
                .Include(l => l.Section)
                    .ThenInclude(s => s.Course)
                .Include(l => l.Resources)
                .FirstOrDefaultAsync(l => l.LessonId == lessonId, ct);

            if (lesson is null)
            {
                return ServiceResult.Fail("Không tìm thấy bài học.");
            }

            if (await HasActiveEnrollmentsAsync(courseId.Value, ct))
            {
                return ServiceResult.Fail("Khóa học đã có học viên đăng ký, không thể xóa bài học để bảo toàn tiến độ học tập. Vui lòng nhân bản khóa học sang phiên bản mới.");
            }

            var hasProgress = await _dbContext.LearningProgresses.AnyAsync(lp => lp.LessonId == lessonId, ct);
            if (hasProgress)
            {
                return ServiceResult.Fail("Không thể xóa cứng bài học đã có dữ liệu tiến độ học tập của học viên.");
            }

            var hasQuiz = await _dbContext.Quizzes.AnyAsync(q => q.LessonId == lessonId, ct);
            if (hasQuiz)
            {
                return ServiceResult.Fail("Không thể xóa bài học đang được liên kết với bài kiểm tra.");
            }

            if (lesson.Section.Course.Status == "Published")
            {
                var otherActiveCountedExists = await _dbContext.Lessons
                    .AnyAsync(l =>
                        l.Section.CourseId == courseId.Value &&
                        l.LessonId != lessonId &&
                        l.Section.IsActive &&
                        l.IsActive &&
                        l.IsCountedForProgress, ct);

                if (!otherActiveCountedExists)
                {
                    return ServiceResult.Fail("Không thể xóa bài học tính tiến độ cuối cùng của khóa học đang Xuất bản (Published).");
                }
            }

            filesToDelete.Add(lesson.VideoUrl);
            foreach (var res in lesson.Resources)
            {
                filesToDelete.Add(res.FileUrl);
            }

            var title = lesson.Title;
            _dbContext.LessonResources.RemoveRange(lesson.Resources);
            _dbContext.Lessons.Remove(lesson);

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "Lesson.Delete",
                "Lesson",
                lessonId,
                new { CourseId = courseId.Value, Title = title },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);

        if (result.Succeeded)
        {
            await DeleteLocalFilesIfUnreferencedAsync(filesToDelete, cancellationToken);
        }

        return result;
    }

    // =========================================================================
    // ADMIN - LESSON RESOURCES
    // =========================================================================

    public async Task<CourseMutationResult> AddLessonResourceAsync(
        int lessonId,
        AdminCreateResourceRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedResourceTypes.Contains(request.ResourceType))
        {
            return CourseMutationResult.Fail("Loại tài liệu không hợp lệ.");
        }

        var lessonInfo = await _dbContext.Lessons
            .AsNoTracking()
            .Select(l => new { l.LessonId, l.Section.CourseId })
            .FirstOrDefaultAsync(l => l.LessonId == lessonId, cancellationToken);

        if (lessonInfo is null)
        {
            return CourseMutationResult.Fail("Không tìm thấy bài học.");
        }

        string? uploadedUrl = null;
        long? fileSize = null;
        string finalUrl;

        if (request.ResourceFile is not null)
        {
            var upload = await _fileStorage.SaveResourceAsync(request.ResourceFile, cancellationToken);
            if (!upload.Succeeded)
            {
                return CourseMutationResult.Fail(upload.ErrorMessage ?? "Tải tài liệu thất bại.");
            }
            uploadedUrl = upload.RelativeUrl;
            finalUrl = upload.RelativeUrl!;
            fileSize = upload.FileSizeBytes;
        }
        else if (!string.IsNullOrWhiteSpace(request.ExternalUrl))
        {
            finalUrl = request.ExternalUrl.Trim();
            if (!Uri.TryCreate(finalUrl, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                return CourseMutationResult.Fail("Đường dẫn tài liệu phải bắt đầu bằng http:// hoặc https://.");
            }
        }
        else
        {
            return CourseMutationResult.Fail("Vui lòng chọn tệp tài liệu tải lên hoặc nhập đường dẫn URL tài liệu.");
        }

        try
        {
            var resourceId = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                await RowLockHelper.LockCourseAsync(_dbContext, lessonInfo.CourseId, ct);

                var resource = new LessonResource
                {
                    LessonId = lessonId,
                    FileName = request.FileName.Trim(),
                    FileUrl = finalUrl,
                    ResourceType = request.ResourceType,
                    FileSizeBytes = fileSize,
                    CreatedAt = DateTime.UtcNow
                };

                _dbContext.LessonResources.Add(resource);
                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "LessonResource.Add",
                    "LessonResource",
                    resource.ResourceId,
                    new { resource.LessonId, resource.FileName, resource.ResourceType },
                    ct);

                return resource.ResourceId;
            }, cancellationToken: cancellationToken);

            return CourseMutationResult.Ok(resourceId);
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(uploadedUrl);
            throw;
        }
    }

    public async Task<ServiceResult> DeleteLessonResourceAsync(
        int resourceId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var info = await _dbContext.LessonResources
            .AsNoTracking()
            .Where(r => r.ResourceId == resourceId)
            .Select(r => new { r.ResourceId, r.FileUrl, r.Lesson.Section.CourseId })
            .FirstOrDefaultAsync(cancellationToken);

        if (info is null)
        {
            return ServiceResult.Fail("Không tìm thấy tài liệu cần xóa.");
        }

        var result = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, info.CourseId, ct);

            var resource = await _dbContext.LessonResources
                .FirstOrDefaultAsync(r => r.ResourceId == resourceId, ct);

            if (resource is null)
            {
                return ServiceResult.Fail("Không tìm thấy tài liệu.");
            }

            var fileName = resource.FileName;
            _dbContext.LessonResources.Remove(resource);
            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "LessonResource.Delete",
                "LessonResource",
                resourceId,
                new { info.CourseId, FileName = fileName },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);

        if (result.Succeeded)
        {
            _fileStorage.DeleteLocalFileIfExists(info.FileUrl);
        }

        return result;
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private Task<bool> HasActiveCountedLessonAsync(int courseId, CancellationToken cancellationToken)
    {
        return _dbContext.Lessons.AnyAsync(
            l => l.Section.CourseId == courseId &&
                 l.Section.IsActive &&
                 l.IsActive &&
                 l.IsCountedForProgress,
            cancellationToken);
    }

    private async Task<(bool Succeeded, string? Slug, string? ErrorMessage)> ResolveSlugAsync(
        string title,
        string? rawSlug,
        int? excludeCourseId,
        CancellationToken cancellationToken)
    {
        var userProvided = !string.IsNullOrWhiteSpace(rawSlug);
        var baseSlug = GenerateSlug(userProvided ? rawSlug! : title);

        if (string.IsNullOrWhiteSpace(baseSlug))
        {
            baseSlug = $"khoa-hoc-{DateTime.UtcNow:yyyyMMddHHmmss}";
        }

        if (baseSlug.Length > 200)
        {
            baseSlug = baseSlug[..200].TrimEnd('-');
        }

        var exists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.Slug == baseSlug && (!excludeCourseId.HasValue || c.CourseId != excludeCourseId.Value), cancellationToken);

        if (!exists)
        {
            return (true, baseSlug, null);
        }

        if (userProvided)
        {
            return (false, null, $"Đường dẫn (Slug) '{baseSlug}' đã tồn tại ở khóa học khác. Vui lòng chọn slug khác hoặc để trống để tự sinh.");
        }

        for (var i = 2; i <= 999; i++)
        {
            var candidate = $"{baseSlug}-{i}";
            var taken = await _dbContext.Courses
                .AsNoTracking()
                .AnyAsync(c => c.Slug == candidate && (!excludeCourseId.HasValue || c.CourseId != excludeCourseId.Value), cancellationToken);

            if (!taken)
            {
                return (true, candidate, null);
            }
        }

        return (true, $"{baseSlug}-{Guid.NewGuid():N}"[..Math.Min(215, baseSlug.Length + 9)], null);
    }

    private async Task<(bool Succeeded, string? FinalType, string? FinalUrl, string? NewUploadedUrl, string? ErrorMessage)> ResolvePreviewVideoAsync(
        string? rawType,
        string? rawUrl,
        IFormFile? file,
        string? existingUrl,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(rawType))
        {
            if (file is null && string.IsNullOrWhiteSpace(rawUrl))
            {
                return (true, null, null, null, null);
            }
            rawType = file is not null ? "Upload" : "YouTube";
        }

        if (!AllowedVideoTypes.Contains(rawType))
        {
            return (false, null, null, null, "Loại video giới thiệu không hợp lệ.");
        }

        if (rawType == "Upload")
        {
            if (file is not null)
            {
                var upload = await _fileStorage.SaveVideoMp4Async(file, cancellationToken);
                if (!upload.Succeeded)
                {
                    return (false, null, null, null, upload.ErrorMessage);
                }
                return (true, "Upload", upload.RelativeUrl, upload.RelativeUrl, null);
            }

            if (!string.IsNullOrWhiteSpace(existingUrl) && existingUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            {
                return (true, "Upload", existingUrl, null, null);
            }

            return (true, null, null, null, null);
        }

        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            return (true, null, null, null, null);
        }

        var trimmed = rawUrl.Trim();
        if (rawType == "YouTube")
        {
            if (_fileStorage.ExtractYouTubeVideoId(trimmed) is null)
            {
                return (false, null, null, null, "Link YouTube giới thiệu không hợp lệ (ví dụ: https://www.youtube.com/watch?v=... hoặc https://youtu.be/...).");
            }
            return (true, "YouTube", trimmed, null, null);
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return (false, null, null, null, "URL video giới thiệu phải bắt đầu bằng http:// hoặc https://.");
        }

        return (true, "ExternalUrl", trimmed, null, null);
    }

    private async Task<(bool Succeeded, string? FinalUrl, string? NewUploadedUrl, string? ErrorMessage)> ResolveLessonVideoAsync(
        string videoSourceType,
        string? rawUrl,
        IFormFile? file,
        string? existingUrl,
        CancellationToken cancellationToken)
    {
        if (videoSourceType == "Upload")
        {
            if (file is not null)
            {
                var upload = await _fileStorage.SaveVideoMp4Async(file, cancellationToken);
                if (!upload.Succeeded)
                {
                    return (false, null, null, upload.ErrorMessage);
                }
                return (true, upload.RelativeUrl, upload.RelativeUrl, null);
            }

            if (!string.IsNullOrWhiteSpace(existingUrl) && existingUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            {
                return (true, existingUrl, null, null);
            }

            return (false, null, null, "Vui lòng tải lên tệp video MP4 khi chọn nguồn video là Upload.");
        }

        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            return (false, null, null, "Vui lòng nhập đường dẫn video (YouTube hoặc URL MP4).");
        }

        var trimmed = rawUrl.Trim();
        if (videoSourceType == "YouTube")
        {
            if (_fileStorage.ExtractYouTubeVideoId(trimmed) is null)
            {
                return (false, null, null, "Đường dẫn YouTube không hợp lệ (ví dụ: https://www.youtube.com/watch?v=... hoặc https://youtu.be/...).");
            }
            return (true, trimmed, null, null);
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return (false, null, null, "URL video bên ngoài phải bắt đầu bằng http:// hoặc https://.");
        }

        return (true, trimmed, null, null);
    }

    private static string GenerateSlug(string input)
    {
        var replaced = input.Trim().ToLowerInvariant()
            .Replace('đ', 'd')
            .Replace('Đ', 'd');

        var normalized = replaced.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var c in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(c);
            if (category != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(c);
            }
        }

        var ascii = sb.ToString().Normalize(NormalizationForm.FormC);
        ascii = Regex.Replace(ascii, @"[^a-z0-9]+", "-");
        return ascii.Trim('-');
    }

    private static string? NormalizeOptional(string? value)
        => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private Task<bool> HasActiveEnrollmentsAsync(int courseId, CancellationToken ct)
    {
        var utcNow = DateTime.UtcNow;
        return _dbContext.Enrollments
            .AsNoTracking()
            .AnyAsync(
                e => e.CourseId == courseId && e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > utcNow),
                ct);
    }

    private async Task<Dictionary<int, (int Enrolled, int Completed, int InProgress)>> GetCourseEnrollmentProgressStatsAsync(
        IEnumerable<int> courseIds,
        CancellationToken ct)
    {
        var idList = courseIds.Distinct().ToList();
        var result = new Dictionary<int, (int Enrolled, int Completed, int InProgress)>();
        if (idList.Count == 0)
        {
            return result;
        }

        var utcNow = DateTime.UtcNow;
        var activeEnrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => idList.Contains(e.CourseId) &&
                        e.Status == "Active" &&
                        (e.ExpiresAt == null || e.ExpiresAt > utcNow))
            .Select(e => new { e.CourseId, e.UserId })
            .ToListAsync(ct);

        if (activeEnrollments.Count == 0)
        {
            return result;
        }

        var validCertPairs = (await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => idList.Contains(c.CourseId) && c.Status == "Valid")
            .Select(c => new { c.CourseId, c.UserId })
            .ToListAsync(ct))
            .Select(c => (c.CourseId, c.UserId))
            .ToHashSet();

        var progressByPair = (await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => idList.Contains(lp.Lesson.Section.CourseId) && lp.Lesson.IsCountedForProgress)
            .GroupBy(lp => new { lp.Lesson.Section.CourseId, lp.UserId })
            .Select(g => new
            {
                g.Key.CourseId,
                g.Key.UserId,
                Total = g.Count(),
                Completed = g.Count(x => x.Status == "Completed")
            })
            .ToListAsync(ct))
            .ToDictionary(x => (x.CourseId, x.UserId), x => (x.Total, x.Completed));

        foreach (var group in activeEnrollments.GroupBy(e => e.CourseId))
        {
            var enrolled = 0;
            var completed = 0;

            foreach (var item in group)
            {
                enrolled++;
                var key = (item.CourseId, item.UserId);
                if (validCertPairs.Contains(key))
                {
                    completed++;
                    continue;
                }

                if (progressByPair.TryGetValue(key, out var prog) &&
                    prog.Total > 0 &&
                    prog.Completed >= prog.Total)
                {
                    completed++;
                }
            }

            result[group.Key] = (enrolled, completed, Math.Max(0, enrolled - completed));
        }

        return result;
    }

    private async Task<bool> IsCourseTitleDuplicateAsync(
        string normalizedTitle,
        int? excludeCourseId,
        CancellationToken ct)
    {
        var lowerTitle = normalizedTitle.Trim().ToLowerInvariant();
        var query = _dbContext.Courses.AsNoTracking();
        if (excludeCourseId.HasValue)
        {
            query = query.Where(c => c.CourseId != excludeCourseId.Value);
        }

        return await query.AnyAsync(c => c.Title.ToLower() == lowerTitle, ct);
    }

    private async Task<string> GenerateUniqueCloneTitleAsync(string sourceTitle, CancellationToken ct)
    {
        const int maxLength = 200;
        var trimmed = sourceTitle.Trim();
        var baseSuffix = trimmed.EndsWith(" - Phiên bản mới", StringComparison.OrdinalIgnoreCase)
            ? " (Bản sao)"
            : " - Phiên bản mới";

        string Fit(string baseText, string suffix)
        {
            if (baseText.Length + suffix.Length <= maxLength)
            {
                return baseText + suffix;
            }
            var allowedBase = Math.Max(1, maxLength - suffix.Length);
            return baseText[..allowedBase].TrimEnd() + suffix;
        }

        var firstCandidate = Fit(trimmed, baseSuffix);
        if (!await IsCourseTitleDuplicateAsync(firstCandidate, excludeCourseId: null, ct))
        {
            return firstCandidate;
        }

        for (var version = 2; version <= 50; version++)
        {
            var candidate = Fit(trimmed, $"{baseSuffix} ({version})");
            if (!await IsCourseTitleDuplicateAsync(candidate, excludeCourseId: null, ct))
            {
                return candidate;
            }
        }

        return Fit(trimmed, $" - Bản sao {Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}");
    }

    private async Task<string> GenerateUniqueCloneSlugAsync(string sourceSlug, CancellationToken ct)
    {
        const int maxLength = 220;
        var baseSlug = Regex.Replace(sourceSlug.Trim(), @"-v\d+$", string.Empty, RegexOptions.IgnoreCase);
        if (string.IsNullOrWhiteSpace(baseSlug))
        {
            baseSlug = "khoa-hoc";
        }

        for (var version = 2; version <= 50; version++)
        {
            var suffix = $"-v{version}";
            var trimmedBase = baseSlug.Length + suffix.Length > maxLength
                ? baseSlug[..(maxLength - suffix.Length)].TrimEnd('-')
                : baseSlug;
            var candidate = trimmedBase + suffix;

            var exists = await _dbContext.Courses.AsNoTracking().AnyAsync(c => c.Slug == candidate, ct);
            if (!exists)
            {
                return candidate;
            }
        }

        var tsSuffix = $"-{DateTime.UtcNow:yyyyMMddHHmmss}";
        var safeBase = baseSlug.Length + tsSuffix.Length > maxLength
            ? baseSlug[..(maxLength - tsSuffix.Length)].TrimEnd('-')
            : baseSlug;
        return safeBase + tsSuffix;
    }

    public async Task<AdminCourseCertificateConfigResponse?> GetCourseCertificateConfigAsync(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return null;
        }

        var totalDurationSeconds = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive && l.Section.IsActive && l.Section.CourseId == courseId)
            .SumAsync(l => (int?)l.DurationSeconds, cancellationToken) ?? 0;

        var hasActiveQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .AnyAsync(q => q.CourseId == courseId && q.Status == "Published", cancellationToken);

        var (templateText, hasCourseOverride) = await _certificateTemplateStore.GetForCourseAsync(courseId, cancellationToken);
        var (gradingConfig, _) = await _gradingConfigStore.GetForCourseAsync(courseId, cancellationToken);
        var resolvedSignerName = ResolveEffectiveSignerName(course.CertificateSignerName, templateText.SignerName, hasCourseOverride);
        var issuedCertificateCount = await _dbContext.Certificates
            .AsNoTracking()
            .CountAsync(c => c.CourseId == courseId, cancellationToken);
        var normalizedScale = GradingScales.Normalize(gradingConfig.GradingScale);

        var existingCertificates = await _dbContext.Certificates
            .AsNoTracking()
            .OrderBy(c => c.IssuedAt)
            .ThenBy(c => c.CertificateId)
            .Select(c => new CertificateSeedEntry(c.CertificateId, c.CourseId, c.IssuedAt))
            .ToListAsync(cancellationToken);
        await _certificateNumberStore.EnsureBackfillAsync(existingCertificates, cancellationToken);
        var nextNumberPreview = await _certificateNumberStore.GetNextPreviewAsync(cancellationToken);

        return new AdminCourseCertificateConfigResponse
        {
            CourseId = course.CourseId,
            CourseTitle = course.Title,
            CourseLevel = course.Level,
            TotalDurationSeconds = totalDurationSeconds,
            HasActiveQuizzes = hasActiveQuizzes,
            CertificateEnabled = course.CertificateEnabled,
            MinCompletionPercent = course.MinCompletionPercent,
            RequireFinalQuizPass = course.RequireFinalQuizPass,
            CertificateTitle = course.CertificateTitle,
            CertificateTemplateUrl = course.CertificateTemplateUrl,
            CertificateSignerName = resolvedSignerName,
            HeadingEn = templateText.HeadingEn,
            HeadingVi = templateText.HeadingVi,
            IntroText = templateText.IntroText,
            CompletionText = templateText.CompletionText,
            SignerName = resolvedSignerName,
            SignerTitle = templateText.SignerTitle,
            ShowQrCode = templateText.ShowQrCode,
            NextCertificateSequenceNumber = nextNumberPreview.NextSequenceNumber,
            NextCertificateNumber = nextNumberPreview.NextCertificateNumber,
            GradingScale = normalizedScale,
            GradingScaleLabel = GradingScales.GetLabel(normalizedScale),
            IssuedCertificateCount = issuedCertificateCount,
            IsGradingScaleLocked = issuedCertificateCount > 0,
            ProgressWeightPercent = gradingConfig.ProgressWeightPercent,
            ProcessExamWeightPercent = gradingConfig.ProcessExamWeightPercent,
            FinalExamWeightPercent = gradingConfig.FinalExamWeightPercent,
            GradeAMinScore = gradingConfig.GradeAMinScore,
            GradeBMinScore = gradingConfig.GradeBMinScore,
            GradeCMinScore = gradingConfig.GradeCMinScore,
            GradeDMinScore = gradingConfig.GradeDMinScore,
            ShowGradeOnCertificate = gradingConfig.ShowGradeOnCertificate
        };
    }

    public async Task<QuizServiceResult<AdminCourseCertificateConfigResponse>> UpdateCourseCertificateConfigAsync(
        int courseId,
        AdminUpdateCourseCertificateConfigRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (request.MinCompletionPercent is < 1 or > 100)
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(
                "Tỷ lệ phần trăm bài học tối thiểu cần hoàn thành phải nằm trong khoảng 1 đến 100.");
        }

        string? oldTemplateToDelete = null;
        var (currentTemplate, _) = await _certificateTemplateStore.GetForCourseAsync(courseId, cancellationToken);
        var (currentGrading, _) = await _gradingConfigStore.GetForCourseAsync(courseId, cancellationToken);

        if (!GradingScales.IsValid(request.GradingScale))
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(
                "Thang điểm đánh giá không hợp lệ. Chỉ hỗ trợ: Scale100, Scale10, IeltsBand, Toeic990, PassFail.");
        }

        var currentScale = GradingScales.Normalize(currentGrading.GradingScale);
        var nextScale = string.IsNullOrWhiteSpace(request.GradingScale)
            ? currentScale
            : GradingScales.Normalize(request.GradingScale);

        var issuedCertCount = await _dbContext.Certificates
            .AsNoTracking()
            .CountAsync(c => c.CourseId == courseId, cancellationToken);

        if (issuedCertCount > 0 && !string.Equals(currentScale, nextScale, StringComparison.OrdinalIgnoreCase))
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.Conflict(
                $"Khóa học đã cấp {issuedCertCount} chứng chỉ theo {GradingScales.GetLabel(currentScale)} nên không thể chuyển sang thang điểm khác để đảm bảo tính nhất quán.");
        }

        var (defA, defB, defC, defD) = GradingScales.GetDefaultThresholds(nextScale);
        var scaleChanged = !string.Equals(currentScale, nextScale, StringComparison.OrdinalIgnoreCase);

        var nextGrading = new CourseGradingConfigDto
        {
            GradingScale = nextScale,
            ProgressWeightPercent = request.ProgressWeightPercent ?? currentGrading.ProgressWeightPercent,
            ProcessExamWeightPercent = request.ProcessExamWeightPercent ?? currentGrading.ProcessExamWeightPercent,
            FinalExamWeightPercent = request.FinalExamWeightPercent ?? currentGrading.FinalExamWeightPercent,
            GradeAMinScore = request.GradeAMinScore ?? (scaleChanged ? defA : currentGrading.GradeAMinScore),
            GradeBMinScore = request.GradeBMinScore ?? (scaleChanged ? defB : currentGrading.GradeBMinScore),
            GradeCMinScore = request.GradeCMinScore ?? (scaleChanged ? defC : currentGrading.GradeCMinScore),
            GradeDMinScore = request.GradeDMinScore ?? (scaleChanged ? defD : currentGrading.GradeDMinScore),
            ShowGradeOnCertificate = request.ShowGradeOnCertificate ?? currentGrading.ShowGradeOnCertificate
        };

        var weightSum = nextGrading.ProgressWeightPercent + nextGrading.ProcessExamWeightPercent + nextGrading.FinalExamWeightPercent;
        if (weightSum != 100)
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(
                $"Tổng 3 trọng số đánh giá (Tiến độ + Thi quá trình + Thi cuối khóa) bắt buộc bằng 100% (hiện tại {weightSum}%).");
        }

        var scaleMax = GradingScales.GetMaxScore(nextScale);
        if (string.Equals(nextScale, GradingScales.PassFail, StringComparison.OrdinalIgnoreCase))
        {
            if (nextGrading.GradeDMinScore <= 0m || nextGrading.GradeDMinScore > 100m)
            {
                return QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(
                    "Mức điểm Đạt tối thiểu cho thang Đạt / Chưa đạt phải nằm trong khoảng 1 đến 100%.");
            }
        }
        else if (!(nextGrading.GradeAMinScore <= scaleMax &&
                   nextGrading.GradeAMinScore > nextGrading.GradeBMinScore &&
                   nextGrading.GradeBMinScore > nextGrading.GradeCMinScore &&
                   nextGrading.GradeCMinScore > nextGrading.GradeDMinScore &&
                   nextGrading.GradeDMinScore > 0m))
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(
                $"Mốc điểm xếp loại theo {GradingScales.GetLabel(nextScale)} phải giảm dần hợp lệ: {scaleMax:0.#} ≥ Loại A > Loại B > Loại C > Loại D > 0.");
        }

        var requestedSignerName = NormalizeOptional(request.SignerName) ?? NormalizeOptional(request.CertificateSignerName);

        var nextTemplate = new CertificateTemplateTextConfig
        {
            HeadingEn = NormalizeOptional(request.HeadingEn) ?? currentTemplate.HeadingEn,
            HeadingVi = NormalizeOptional(request.HeadingVi) ?? currentTemplate.HeadingVi,
            IntroText = NormalizeOptional(request.IntroText) ?? currentTemplate.IntroText,
            CompletionText = NormalizeOptional(request.CompletionText) ?? currentTemplate.CompletionText,
            SignerName = requestedSignerName ?? currentTemplate.SignerName,
            SignerTitle = NormalizeOptional(request.SignerTitle) ?? currentTemplate.SignerTitle,
            ShowQrCode = request.ShowQrCode ?? currentTemplate.ShowQrCode
        };

        var txResult = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

            var course = await _dbContext.Courses
                .FirstOrDefaultAsync(c => c.CourseId == courseId, ct);

            if (course is null)
            {
                return QuizServiceResult<bool>.NotFound("Không tìm thấy khóa học.");
            }

            var nextTemplateUrl = NormalizeOptional(request.CertificateTemplateUrl);
            if (!string.Equals(course.CertificateTemplateUrl, nextTemplateUrl, StringComparison.OrdinalIgnoreCase))
            {
                oldTemplateToDelete = course.CertificateTemplateUrl;
            }

            course.CertificateEnabled = request.CertificateEnabled;
            course.MinCompletionPercent = request.MinCompletionPercent;
            course.RequireFinalQuizPass = request.RequireFinalQuizPass;
            course.CertificateTitle = NormalizeOptional(request.CertificateTitle);
            course.CertificateTemplateUrl = nextTemplateUrl;
            course.CertificateSignerName = nextTemplate.SignerName;
            course.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync(ct);

            await _auditLog.LogAsync(
                adminId,
                "UpdateCertificateConfig",
                "Course",
                course.CourseId,
                new
                {
                    course.CertificateEnabled,
                    course.MinCompletionPercent,
                    course.RequireFinalQuizPass,
                    course.CertificateTitle,
                    course.CertificateTemplateUrl,
                    course.CertificateSignerName,
                    nextTemplate.HeadingEn,
                    nextTemplate.HeadingVi,
                    nextTemplate.IntroText,
                    nextTemplate.CompletionText,
                    nextTemplate.SignerName,
                    nextTemplate.SignerTitle,
                    nextTemplate.ShowQrCode,
                    nextGrading.GradingScale,
                    nextGrading.ProgressWeightPercent,
                    nextGrading.ProcessExamWeightPercent,
                    nextGrading.FinalExamWeightPercent,
                    nextGrading.GradeAMinScore,
                    nextGrading.GradeBMinScore,
                    nextGrading.GradeCMinScore,
                    nextGrading.GradeDMinScore,
                    nextGrading.ShowGradeOnCertificate
                },
                ct);

            return QuizServiceResult<bool>.Ok(true);
        }, cancellationToken: cancellationToken);

        if (!txResult.Succeeded)
        {
            return txResult.Status == QuizServiceStatus.NotFound
                ? QuizServiceResult<AdminCourseCertificateConfigResponse>.NotFound(txResult.ErrorMessage ?? "Không tìm thấy khóa học.")
                : QuizServiceResult<AdminCourseCertificateConfigResponse>.BadRequest(txResult.ErrorMessage ?? "Không thể cập nhật cấu hình chứng chỉ.");
        }

        await _certificateTemplateStore.SaveForCourseAsync(courseId, nextTemplate, cancellationToken);
        await _gradingConfigStore.SaveForCourseAsync(courseId, nextGrading, cancellationToken);

        if (!string.IsNullOrWhiteSpace(oldTemplateToDelete))
        {
            await DeleteLocalFilesIfUnreferencedAsync([oldTemplateToDelete], cancellationToken);
        }

        var updated = await GetCourseCertificateConfigAsync(courseId, cancellationToken);
        return updated is null
            ? QuizServiceResult<AdminCourseCertificateConfigResponse>.NotFound("Không tìm thấy khóa học.")
            : QuizServiceResult<AdminCourseCertificateConfigResponse>.Ok(updated);
    }

    public async Task<QuizServiceResult<AdminCourseCertificateConfigResponse>> ResetCourseCertificateTemplateTextAsync(
        int courseId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var course = await _dbContext.Courses
            .FirstOrDefaultAsync(c => c.CourseId == courseId, cancellationToken);

        if (course is null)
        {
            return QuizServiceResult<AdminCourseCertificateConfigResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var defaults = await _certificateTemplateStore.ResetForCourseAsync(courseId, cancellationToken);
        course.CertificateSignerName = defaults.SignerName;
        course.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await _auditLog.LogAsync(
            adminId,
            "ResetCertificateTemplateText",
            "Course",
            course.CourseId,
            new
            {
                defaults.HeadingEn,
                defaults.HeadingVi,
                defaults.IntroText,
                defaults.CompletionText,
                defaults.SignerName,
                defaults.SignerTitle,
                defaults.ShowQrCode
            },
            cancellationToken);

        var updated = await GetCourseCertificateConfigAsync(courseId, cancellationToken);
        return updated is null
            ? QuizServiceResult<AdminCourseCertificateConfigResponse>.NotFound("Không tìm thấy khóa học.")
            : QuizServiceResult<AdminCourseCertificateConfigResponse>.Ok(updated);
    }

    private static string ResolveEffectiveSignerName(string? courseSignerName, string templateSignerName, bool hasCourseOverride)
    {
        if (hasCourseOverride && !string.IsNullOrWhiteSpace(templateSignerName))
        {
            return templateSignerName.Trim();
        }

        if (!string.IsNullOrWhiteSpace(courseSignerName))
        {
            var trimmed = courseSignerName.Trim();
            if (!string.Equals(trimmed, "Giám đốc Đào tạo English Lab AI", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(trimmed, "Giám đốc Đào tạo SpeakFlow AI", StringComparison.OrdinalIgnoreCase))
            {
                return trimmed;
            }
        }

        return string.IsNullOrWhiteSpace(templateSignerName)
            ? CertificateTemplateTextConfig.DefaultSignerName
            : templateSignerName.Trim();
    }

    public async Task<QuizServiceResult<AdminUploadCertificateTemplateResponse>> UploadCourseCertificateTemplateAsync(
        int courseId,
        IFormFile file,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        var courseExists = await _dbContext.Courses
            .AsNoTracking()
            .AnyAsync(c => c.CourseId == courseId, cancellationToken);

        if (!courseExists)
        {
            return QuizServiceResult<AdminUploadCertificateTemplateResponse>.NotFound("Không tìm thấy khóa học.");
        }

        var uploadResult = await _fileStorage.SaveCertificateTemplateAsync(file, cancellationToken);
        if (!uploadResult.Succeeded || string.IsNullOrWhiteSpace(uploadResult.RelativeUrl))
        {
            return QuizServiceResult<AdminUploadCertificateTemplateResponse>.BadRequest(
                uploadResult.ErrorMessage ?? "Tải ảnh nền phôi chứng chỉ thất bại.");
        }

        string? oldTemplateToDelete = null;

        try
        {
            var txResult = await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
            {
                await RowLockHelper.LockCourseAsync(_dbContext, courseId, ct);

                var course = await _dbContext.Courses
                    .FirstOrDefaultAsync(c => c.CourseId == courseId, ct);

                if (course is null)
                {
                    return QuizServiceResult<bool>.NotFound("Không tìm thấy khóa học.");
                }

                if (!string.Equals(course.CertificateTemplateUrl, uploadResult.RelativeUrl, StringComparison.OrdinalIgnoreCase))
                {
                    oldTemplateToDelete = course.CertificateTemplateUrl;
                }

                course.CertificateTemplateUrl = uploadResult.RelativeUrl;
                course.UpdatedAt = DateTime.UtcNow;

                await _dbContext.SaveChangesAsync(ct);

                await _auditLog.LogAsync(
                    adminId,
                    "UpdateCertificateConfig",
                    "Course",
                    course.CourseId,
                    new { CertificateTemplateUrl = uploadResult.RelativeUrl, uploadResult.FileSizeBytes },
                    ct);

                return QuizServiceResult<bool>.Ok(true);
            }, cancellationToken: cancellationToken);

            if (!txResult.Succeeded)
            {
                _fileStorage.DeleteLocalFileIfExists(uploadResult.RelativeUrl);
                return QuizServiceResult<AdminUploadCertificateTemplateResponse>.NotFound(
                    txResult.ErrorMessage ?? "Không tìm thấy khóa học.");
            }

            if (!string.IsNullOrWhiteSpace(oldTemplateToDelete))
            {
                await DeleteLocalFilesIfUnreferencedAsync([oldTemplateToDelete], cancellationToken);
            }

            return QuizServiceResult<AdminUploadCertificateTemplateResponse>.Ok(new AdminUploadCertificateTemplateResponse
            {
                CourseId = courseId,
                CertificateTemplateUrl = uploadResult.RelativeUrl,
                FileSizeBytes = uploadResult.FileSizeBytes
            });
        }
        catch
        {
            _fileStorage.DeleteLocalFileIfExists(uploadResult.RelativeUrl);
            throw;
        }
    }

    private async Task DeleteLocalFilesIfUnreferencedAsync(IEnumerable<string?> urls, CancellationToken ct)
    {
        var distinctLocalUrls = urls
            .Where(u => !string.IsNullOrWhiteSpace(u) && u!.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            .Select(u => u!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        foreach (var url in distinctLocalUrls)
        {
            var referencedInCourses = await _dbContext.Courses
                .AsNoTracking()
                .AnyAsync(c => c.ThumbnailUrl == url || c.PreviewVideoUrl == url || c.CertificateTemplateUrl == url, ct);
            if (referencedInCourses) continue;

            var referencedInLessons = await _dbContext.Lessons
                .AsNoTracking()
                .AnyAsync(l => l.VideoUrl == url, ct);
            if (referencedInLessons) continue;

            var referencedInResources = await _dbContext.LessonResources
                .AsNoTracking()
                .AnyAsync(r => r.FileUrl == url, ct);
            if (referencedInResources) continue;

            _fileStorage.DeleteLocalFileIfExists(url);
        }
    }
}
