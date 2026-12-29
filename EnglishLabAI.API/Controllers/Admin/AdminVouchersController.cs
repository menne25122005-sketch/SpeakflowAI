using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Vouchers;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/vouchers")]
public class AdminVouchersController : ControllerBase
{
    private readonly IVoucherService _voucherService;

    public AdminVouchersController(IVoucherService voucherService)
    {
        _voucherService = voucherService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminVoucherListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetVouchers(
        [FromQuery] string? status = null,
        [FromQuery] int? courseId = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _voucherService.GetAdminVouchersAsync(status, courseId, search, cancellationToken);
        return Ok(data);
    }

    [HttpGet("{voucherId}")]
    [ProducesResponseType(typeof(AdminVoucherDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetVoucherDetail(
        string voucherId,
        CancellationToken cancellationToken = default)
    {
        var detail = await _voucherService.GetAdminVoucherDetailAsync(voucherId, cancellationToken);
        if (detail is null)
        {
            return Problem(
                title: "Không tìm thấy voucher",
                detail: "Voucher không tồn tại hoặc đã bị xóa.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(detail);
    }

    [HttpPost]
    [ProducesResponseType(typeof(AdminVoucherItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateVoucher(
        [FromBody] UpsertVoucherRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _voucherService.CreateAdminVoucherAsync(request, adminId, cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể tạo voucher",
                detail: result.ErrorMessage ?? "Dữ liệu voucher không hợp lệ.",
                statusCode: result.StatusCode);
        }

        return StatusCode(StatusCodes.Status201Created, result.Data);
    }

    [HttpPut("{voucherId}")]
    [ProducesResponseType(typeof(AdminVoucherItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateVoucher(
        string voucherId,
        [FromBody] UpsertVoucherRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _voucherService.UpdateAdminVoucherAsync(voucherId, request, adminId, cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể cập nhật voucher",
                detail: result.ErrorMessage ?? "Dữ liệu voucher không hợp lệ.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpPatch("{voucherId}/status")]
    [ProducesResponseType(typeof(AdminVoucherItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ToggleVoucherStatus(
        string voucherId,
        [FromBody] ToggleVoucherStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _voucherService.ToggleAdminVoucherStatusAsync(
            voucherId,
            request.IsActive,
            adminId,
            cancellationToken);

        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể cập nhật trạng thái voucher",
                detail: result.ErrorMessage ?? "Không thể thay đổi trạng thái.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [HttpDelete("{voucherId}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteVoucher(
        string voucherId,
        CancellationToken cancellationToken = default)
    {
        var adminId = User.GetRequiredUserId();
        var result = await _voucherService.DeleteAdminVoucherAsync(voucherId, adminId, cancellationToken);
        if (!result.Succeeded)
        {
            return Problem(
                title: "Không thể xóa voucher",
                detail: result.ErrorMessage ?? "Không thể xóa voucher.",
                statusCode: result.StatusCode);
        }

        return Ok(new { message = "Đã xóa voucher thành công." });
    }
}
