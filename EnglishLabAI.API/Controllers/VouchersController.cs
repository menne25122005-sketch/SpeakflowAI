using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Vouchers;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/vouchers")]
public class VouchersController : ControllerBase
{
    private readonly IVoucherService _voucherService;

    public VouchersController(IVoucherService voucherService)
    {
        _voucherService = voucherService;
    }

    [AllowAnonymous]
    [HttpGet("course/{courseId:int}")]
    [ProducesResponseType(typeof(List<PublicCourseVoucherItemResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPublicVouchersForCourse(
        int courseId,
        CancellationToken cancellationToken)
    {
        var currentUserId = User.Identity?.IsAuthenticated == true ? User.TryGetUserId() : null;
        var items = await _voucherService.GetPublicVouchersForCourseAsync(
            courseId,
            currentUserId,
            cancellationToken);
        return Ok(items);
    }

    [Authorize]
    [HttpPost("validate")]
    [ProducesResponseType(typeof(ValidateVoucherResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> ValidateVoucher(
        [FromBody] ValidateVoucherRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _voucherService.ValidateVoucherForCourseAsync(
            request.CourseId,
            request.Code,
            userId,
            cancellationToken);
        return Ok(result);
    }
}
