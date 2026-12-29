using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Certificates;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/certificates")]
public class AdminCertificatesController : ControllerBase
{
    private readonly ICertificateService _certificateService;

    public AdminCertificatesController(ICertificateService certificateService)
    {
        _certificateService = certificateService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminCertificateListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCertificates(
        [FromQuery] int? programDetailId,
        [FromQuery] int? courseId,
        [FromQuery] string? status,
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var result = await _certificateService.GetCertificatesForAdminAsync(
            programDetailId,
            courseId,
            status,
            fromDate,
            toDate,
            search,
            page,
            pageSize,
            cancellationToken);

        return Ok(result);
    }

    [HttpGet("course-eligibility")]
    [ProducesResponseType(typeof(AdminCourseCertificateEligibilityResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseEligibility(
        [FromQuery] int courseId,
        [FromQuery] string? search,
        CancellationToken cancellationToken = default)
    {
        if (courseId <= 0)
        {
            return Problem(
                title: "Thiếu thông tin khóa học",
                detail: "Vui lòng chọn khóa học hợp lệ (courseId > 0).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var result = await _certificateService.GetCourseEligibilityForAdminAsync(
            courseId,
            search,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể tải danh sách đủ điều kiện cấp chứng chỉ",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: result.Status == QuizServiceStatus.NotFound
                    ? StatusCodes.Status404NotFound
                    : StatusCodes.Status400BadRequest);
        }

        return Ok(result.Data);
    }

    [HttpPost("issue")]
    [ProducesResponseType(typeof(CertificateItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> IssueCertificate(
        [FromBody] AdminIssueCertificateRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _certificateService.IssueCertificateByAdminAsync(
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status switch
            {
                QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
                QuizServiceStatus.Conflict => StatusCodes.Status409Conflict,
                _ => StatusCodes.Status400BadRequest
            };

            return Problem(
                title: "Không thể cấp chứng chỉ thủ công",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPatch("{certificateId:int}/status")]
    [ProducesResponseType(typeof(CertificateItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangeStatus(
        int certificateId,
        [FromBody] AdminChangeCertificateStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _certificateService.ChangeCertificateStatusAsync(
            certificateId,
            request.Status,
            request.RevokeReason,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status == QuizServiceStatus.NotFound
                ? StatusCodes.Status404NotFound
                : StatusCodes.Status400BadRequest;

            return Problem(
                title: "Không thể cập nhật trạng thái chứng chỉ",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return Ok(result.Data);
    }
}
