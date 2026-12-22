using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Certificates;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/certificates")]
public class CertificatesController : ControllerBase
{
    private readonly ICertificateService _certificateService;

    public CertificatesController(ICertificateService certificateService)
    {
        _certificateService = certificateService;
    }

    [Authorize]
    [HttpGet("my")]
    [ProducesResponseType(typeof(MyCertificatesDashboardResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyCertificates(CancellationToken cancellationToken)
    {
        var dashboard = await _certificateService.GetMyCertificatesDashboardAsync(
            User.GetRequiredUserId(),
            cancellationToken);

        return Ok(dashboard);
    }

    [Authorize]
    [HttpGet("eligibility/{courseId:int}")]
    [ProducesResponseType(typeof(StudentCourseCertificateEligibilityResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCourseEligibility(
        int courseId,
        CancellationToken cancellationToken)
    {
        var result = await _certificateService.GetCourseEligibilityForStudentAsync(
            User.GetRequiredUserId(),
            courseId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status switch
            {
                QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
                QuizServiceStatus.Forbidden => StatusCodes.Status403Forbidden,
                _ => StatusCodes.Status400BadRequest
            };

            return Problem(
                title: "Không thể kiểm tra điều kiện chứng chỉ",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return Ok(result.Data);
    }

    [AllowAnonymous]
    [HttpGet("{certificateCode}")]
    [ProducesResponseType(typeof(CertificateItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetByCode(
        string certificateCode,
        CancellationToken cancellationToken)
    {
        var includeEmail = User.Identity?.IsAuthenticated == true;
        var cert = await _certificateService.GetCertificateByCodeAsync(
            certificateCode,
            includeEmail,
            cancellationToken);

        if (cert is null)
        {
            return Problem(
                title: "Không tìm thấy chứng chỉ",
                detail: "Mã chứng chỉ không tồn tại trong hệ thống English Lab AI.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(cert);
    }

    [Authorize]
    [HttpPost("claim/{courseId:int}")]
    [ProducesResponseType(typeof(ClaimCertificateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ClaimCertificate(
        int courseId,
        CancellationToken cancellationToken)
    {
        var result = await _certificateService.EvaluateAndClaimCertificateAsync(
            User.GetRequiredUserId(),
            courseId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            var statusCode = result.Status switch
            {
                QuizServiceStatus.NotFound => StatusCodes.Status404NotFound,
                QuizServiceStatus.Forbidden => StatusCodes.Status403Forbidden,
                _ => StatusCodes.Status400BadRequest
            };

            return Problem(
                title: "Chưa đủ điều kiện cấp chứng chỉ",
                detail: result.ErrorMessage ?? "Yêu cầu không hợp lệ.",
                statusCode: statusCode);
        }

        return Ok(result.Data);
    }
}
