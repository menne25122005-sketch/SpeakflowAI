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
}
