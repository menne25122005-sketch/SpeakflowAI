using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Courses;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin")]
public class AdminCourseEnrollmentsController : ControllerBase
{
    private readonly IAdminCourseEnrollmentService _enrollmentService;

    public AdminCourseEnrollmentsController(IAdminCourseEnrollmentService enrollmentService)
    {
        _enrollmentService = enrollmentService;
    }

    [HttpGet("courses/{courseId:int}/enrollments")]
    [ProducesResponseType(typeof(AdminCourseEnrollmentListResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseEnrollments(
        int courseId,
        [FromQuery] string? status = null,
        [FromQuery] string? progressFilter = null,
        [FromQuery] string? gradeFilter = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15,
        CancellationToken cancellationToken = default)
    {
        var result = await _enrollmentService.GetCourseEnrollmentsAsync(
            courseId,
            status,
            progressFilter,
            gradeFilter,
            search,
            page,
            pageSize,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return ToProblem(result.Status, "Không thể tải danh sách học viên khóa học", result.ErrorMessage ?? "Không tìm thấy khóa học.");
        }

        return Ok(result.Data);
    }

    [HttpPatch("enrollments/{enrollmentId:int}/status")]
    [ProducesResponseType(typeof(AdminUpdateEnrollmentStatusResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateEnrollmentStatus(
        int enrollmentId,
        [FromBody] AdminUpdateEnrollmentStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _enrollmentService.UpdateEnrollmentStatusAsync(
            enrollmentId,
            request,
            adminId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return ToProblem(result.Status, "Không thể cập nhật quyền học", result.ErrorMessage ?? "Yêu cầu không hợp lệ.");
        }

        return Ok(result.Data);
    }

    [HttpPost("enrollments/{enrollmentId:int}/resend-email")]
    [ProducesResponseType(typeof(AdminResendEnrollmentEmailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ResendEnrollmentEmail(
        int enrollmentId,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _enrollmentService.ResendEnrollmentEmailAsync(
            enrollmentId,
            adminId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return ToProblem(result.Status, "Không thể gửi lại email đăng ký", result.ErrorMessage ?? "Không tìm thấy bản ghi đăng ký.");
        }

        return Ok(result.Data);
    }

    [HttpGet("courses/{courseId:int}/announcements")]
    [ProducesResponseType(typeof(List<AdminCourseAnnouncementItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseAnnouncements(
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var result = await _enrollmentService.GetCourseAnnouncementsAsync(courseId, cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return ToProblem(result.Status, "Không thể tải lịch sử thông báo khóa học", result.ErrorMessage ?? "Không tìm thấy khóa học.");
        }

        return Ok(result.Data);
    }

    [HttpPost("courses/{courseId:int}/announcements")]
    [ProducesResponseType(typeof(AdminSendCourseAnnouncementResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SendCourseAnnouncement(
        int courseId,
        [FromBody] AdminCreateCourseAnnouncementRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _enrollmentService.SendCourseAnnouncementAsync(
            courseId,
            request,
            adminId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return ToProblem(result.Status, "Không thể gửi thông báo cho khóa học", result.ErrorMessage ?? "Yêu cầu không hợp lệ.");
        }

        return Ok(result.Data);
    }

    private IActionResult ToProblem(QuizServiceStatus status, string title, string detail)
    {
        var statusCode = status switch
        {
            QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
            QuizServiceStatus.Forbidden => StatusCodes.Status403Forbidden,
            QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
            QuizServiceStatus.ExternalServiceError => StatusCodes.Status502BadGateway,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(title: title, detail: detail, statusCode: statusCode);
    }
}
