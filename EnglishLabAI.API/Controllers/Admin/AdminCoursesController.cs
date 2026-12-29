using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/courses")]
public class AdminCoursesController : ControllerBase
{
    private const long MaxUploadRequestBytes = 210L * 1024 * 1024;

    private readonly ICourseService _courseService;

    public AdminCoursesController(ICourseService courseService)
    {
        _courseService = courseService;
    }

    // =========================================================================
    // COURSES
    // =========================================================================

    [HttpGet]
    [ProducesResponseType(typeof(List<AdminCourseListItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCourses(
        [FromQuery] string? search,
        [FromQuery] string? statusFilter,
        [FromQuery] string? levelFilter,
        [FromQuery] int? programDetailId,
        CancellationToken cancellationToken)
    {
        var items = await _courseService.GetCoursesForAdminAsync(search, statusFilter, levelFilter, programDetailId, cancellationToken);
        return Ok(items);
    }

    [HttpGet("{courseId:int}")]
    [ProducesResponseType(typeof(AdminCourseDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseDetail(int courseId, CancellationToken cancellationToken)
    {
        var course = await _courseService.GetCourseDetailForAdminAsync(courseId, cancellationToken);
        if (course is null)
        {
            return NotFoundProblem("Không tìm thấy khóa học.");
        }

        return Ok(course);
    }

    [HttpPost]
    [RequestSizeLimit(MaxUploadRequestBytes)]
    [ProducesResponseType(typeof(AdminCourseDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> CreateCourse(
        [FromForm] AdminUpsertCourseRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.CreateCourseAsync(request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || !result.EntityId.HasValue)
        {
            return MapServiceFailure("Không thể tạo khóa học", result.ErrorMessage);
        }

        var created = await _courseService.GetCourseDetailForAdminAsync(result.EntityId.Value, cancellationToken);
        return CreatedAtAction(nameof(GetCourseDetail), new { courseId = result.EntityId.Value }, created);
    }

    [HttpPut("{courseId:int}")]
    [RequestSizeLimit(MaxUploadRequestBytes)]
    [ProducesResponseType(typeof(AdminCourseDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateCourse(
        int courseId,
        [FromForm] AdminUpsertCourseRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.UpdateCourseAsync(courseId, request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể cập nhật khóa học", result.ErrorMessage);
        }

        var updated = await _courseService.GetCourseDetailForAdminAsync(courseId, cancellationToken);
        return Ok(updated);
    }

    [HttpPatch("{courseId:int}/status")]
    [ProducesResponseType(typeof(AdminCourseDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangeCourseStatus(
        int courseId,
        [FromBody] AdminChangeCourseStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.ChangeCourseStatusAsync(courseId, request.Status, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể thay đổi trạng thái khóa học", result.ErrorMessage);
        }

        var updated = await _courseService.GetCourseDetailForAdminAsync(courseId, cancellationToken);
        return Ok(updated);
    }

    [HttpDelete("{courseId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteCourse(int courseId, CancellationToken cancellationToken)
    {
        var result = await _courseService.DeleteCourseAsync(courseId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể xóa khóa học", result.ErrorMessage);
        }

        return NoContent();
    }

    [HttpPost("{courseId:int}/clone")]
    [ProducesResponseType(typeof(AdminCloneCourseResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CloneCourse(int courseId, CancellationToken cancellationToken)
    {
        var result = await _courseService.CloneCourseAsync(courseId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return MapServiceFailure("Không thể nhân bản khóa học", result.ErrorMessage);
        }

        return CreatedAtAction(nameof(GetCourseDetail), new { courseId = result.Data.CourseId }, result.Data);
    }

    // =========================================================================
    // COURSE CERTIFICATE SETTINGS (MỨC 2)
    // =========================================================================

    [HttpGet("{courseId:int}/certificate-config")]
    [ProducesResponseType(typeof(AdminCourseCertificateConfigResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCertificateConfig(int courseId, CancellationToken cancellationToken)
    {
        var config = await _courseService.GetCourseCertificateConfigAsync(courseId, cancellationToken);
        if (config is null)
        {
            return NotFoundProblem("Không tìm thấy khóa học.");
        }

        return Ok(config);
    }

    [HttpPut("{courseId:int}/certificate-config")]
    [ProducesResponseType(typeof(AdminCourseCertificateConfigResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateCertificateConfig(
        int courseId,
        [FromBody] AdminUpdateCourseCertificateConfigRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.UpdateCourseCertificateConfigAsync(
            courseId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            if (result.Status == QuizServiceStatus.Conflict)
            {
                return Problem(
                    title: "Không thể đổi thang điểm khóa học",
                    detail: result.ErrorMessage ?? "Khóa học đã cấp chứng chỉ nên không thể thay đổi thang điểm.",
                    statusCode: StatusCodes.Status409Conflict);
            }

            return MapServiceFailure("Không thể cập nhật cấu hình chứng chỉ khóa học", result.ErrorMessage);
        }

        return Ok(result.Data);
    }

    [HttpPost("{courseId:int}/certificate-config/reset-text")]
    [ProducesResponseType(typeof(AdminCourseCertificateConfigResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ResetCertificateTemplateText(
        int courseId,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.ResetCourseCertificateTemplateTextAsync(
            courseId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapServiceFailure("Không thể khôi phục câu chữ phôi chứng chỉ mặc định", result.ErrorMessage);
        }

        return Ok(result.Data);
    }

    [HttpPost("{courseId:int}/certificate-template")]
    [RequestSizeLimit(10L * 1024 * 1024)]
    [ProducesResponseType(typeof(AdminUploadCertificateTemplateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UploadCertificateTemplate(
        int courseId,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return Problem(
                title: "Thiếu tệp ảnh nền phôi chứng chỉ",
                detail: "Vui lòng chọn tệp ảnh (.jpg, .jpeg, .png, .webp, tối đa 5MB).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var result = await _courseService.UploadCourseCertificateTemplateAsync(
            courseId,
            file,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return MapServiceFailure("Không thể tải ảnh nền phôi chứng chỉ", result.ErrorMessage);
        }

        return Ok(result.Data);
    }

    // =========================================================================
    // COURSE CONTENT & SECTIONS
    // =========================================================================

    [HttpGet("{courseId:int}/content")]
    [ProducesResponseType(typeof(AdminCourseContentResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseContent(int courseId, CancellationToken cancellationToken)
    {
        var content = await _courseService.GetCourseContentAsync(courseId, cancellationToken);
        if (content is null)
        {
            return NotFoundProblem("Không tìm thấy khóa học.");
        }

        return Ok(content);
    }

    [HttpGet("sections/{sectionId:int}")]
    [ProducesResponseType(typeof(AdminSectionDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetSection(int sectionId, CancellationToken cancellationToken)
    {
        var section = await _courseService.GetSectionForAdminAsync(sectionId, cancellationToken);
        if (section is null)
        {
            return NotFoundProblem("Không tìm thấy chương học.");
        }

        return Ok(section);
    }

    [HttpPost("{courseId:int}/sections")]
    [ProducesResponseType(typeof(AdminSectionDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CreateSection(
        int courseId,
        [FromBody] AdminUpsertSectionRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.CreateSectionAsync(courseId, request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || !result.EntityId.HasValue)
        {
            return MapServiceFailure("Không thể tạo chương học", result.ErrorMessage);
        }

        var created = await _courseService.GetSectionForAdminAsync(result.EntityId.Value, cancellationToken);
        return CreatedAtAction(nameof(GetSection), new { sectionId = result.EntityId.Value }, created);
    }

    [HttpPut("sections/{sectionId:int}")]
    [ProducesResponseType(typeof(AdminSectionDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateSection(
        int sectionId,
        [FromBody] AdminUpsertSectionRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.UpdateSectionAsync(sectionId, request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể cập nhật chương học", result.ErrorMessage);
        }

        var updated = await _courseService.GetSectionForAdminAsync(sectionId, cancellationToken);
        return Ok(updated);
    }

    [HttpDelete("sections/{sectionId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteSection(int sectionId, CancellationToken cancellationToken)
    {
        var result = await _courseService.DeleteSectionAsync(sectionId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể xóa chương học", result.ErrorMessage);
        }

        return NoContent();
    }

    // =========================================================================
    // LESSONS
    // =========================================================================

    [HttpGet("lessons/{lessonId:int}")]
    [ProducesResponseType(typeof(AdminLessonDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetLesson(int lessonId, CancellationToken cancellationToken)
    {
        var lesson = await _courseService.GetLessonForAdminAsync(lessonId, cancellationToken);
        if (lesson is null)
        {
            return NotFoundProblem("Không tìm thấy bài học.");
        }

        return Ok(lesson);
    }

    [HttpPost("lessons")]
    [RequestSizeLimit(MaxUploadRequestBytes)]
    [ProducesResponseType(typeof(AdminLessonDetailResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CreateLesson(
        [FromForm] AdminUpsertLessonRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.CreateLessonAsync(request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || !result.EntityId.HasValue)
        {
            return MapServiceFailure("Không thể tạo bài học", result.ErrorMessage);
        }

        var created = await _courseService.GetLessonForAdminAsync(result.EntityId.Value, cancellationToken);
        return CreatedAtAction(nameof(GetLesson), new { lessonId = result.EntityId.Value }, created);
    }

    [HttpPut("lessons/{lessonId:int}")]
    [RequestSizeLimit(MaxUploadRequestBytes)]
    [ProducesResponseType(typeof(AdminLessonDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateLesson(
        int lessonId,
        [FromForm] AdminUpsertLessonRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.UpdateLessonAsync(lessonId, request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể cập nhật bài học", result.ErrorMessage);
        }

        var updated = await _courseService.GetLessonForAdminAsync(lessonId, cancellationToken);
        return Ok(updated);
    }

    [HttpDelete("lessons/{lessonId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteLesson(int lessonId, CancellationToken cancellationToken)
    {
        var result = await _courseService.DeleteLessonAsync(lessonId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể xóa bài học", result.ErrorMessage);
        }

        return NoContent();
    }

    // =========================================================================
    // LESSON RESOURCES
    // =========================================================================

    [HttpPost("lessons/{lessonId:int}/resources")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> AddLessonResource(
        int lessonId,
        [FromForm] AdminCreateResourceRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _courseService.AddLessonResourceAsync(lessonId, request, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded || !result.EntityId.HasValue)
        {
            return MapServiceFailure("Không thể thêm tài liệu", result.ErrorMessage);
        }

        return StatusCode(StatusCodes.Status201Created, new { resourceId = result.EntityId.Value, lessonId });
    }

    [HttpDelete("resources/{resourceId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteLessonResource(int resourceId, CancellationToken cancellationToken)
    {
        var result = await _courseService.DeleteLessonResourceAsync(resourceId, User.GetRequiredUserId(), cancellationToken);
        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể xóa tài liệu", result.ErrorMessage);
        }

        return NoContent();
    }

    private ObjectResult NotFoundProblem(string detail) => Problem(
        title: "Không tìm thấy dữ liệu",
        detail: detail,
        statusCode: StatusCodes.Status404NotFound);

    private ObjectResult MapServiceFailure(string title, string? errorMessage)
    {
        var detail = errorMessage ?? title;
        int statusCode;
        if (detail.StartsWith("Không tìm thấy", StringComparison.OrdinalIgnoreCase))
        {
            statusCode = StatusCodes.Status404NotFound;
        }
        else if (
            detail.Contains("đã có học viên đăng ký", StringComparison.OrdinalIgnoreCase) ||
            detail.Contains("đã tồn tại", StringComparison.OrdinalIgnoreCase))
        {
            statusCode = StatusCodes.Status409Conflict;
        }
        else
        {
            statusCode = StatusCodes.Status400BadRequest;
        }

        return Problem(title: title, detail: detail, statusCode: statusCode);
    }
}
