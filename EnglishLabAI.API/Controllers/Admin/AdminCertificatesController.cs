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
        [FromQuery] string? search,
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        var result = await _certificateService.GetCertificatesForAdminAsync(search, status, cancellationToken);
        return Ok(result);
    }

    [HttpPatch("{certificateId:int}/status")]
    [ProducesResponseType(typeof(CertificateItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangeStatus(
        int certificateId,
        [FromBody] AdminChangeCertificateStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _certificateService.ChangeCertificateStatusAsync(
            certificateId,
            request.Status,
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
