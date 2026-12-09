using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Admin.Users;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/users")]
public class AdminUsersController : ControllerBase
{
    private readonly IAuthService _authService;

    public AdminUsersController(IAuthService authService)
    {
        _authService = authService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(AdminUserListResponse), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetStudents(
        [FromQuery] string? search,
        [FromQuery] string? statusFilter,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var result = await _authService.GetStudentsForAdminAsync(
            search,
            statusFilter,
            page,
            pageSize,
            cancellationToken);

        return Ok(result);
    }

    [HttpGet("{userId:int}")]
    [ProducesResponseType(typeof(AdminUserDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetStudentDetail(
        int userId,
        CancellationToken cancellationToken)
    {
        var detail = await _authService.GetStudentDetailForAdminAsync(userId, cancellationToken);
        if (detail is null)
        {
            return Problem(
                title: "Không tìm thấy học viên",
                detail: "Không tìm thấy tài khoản học viên.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(detail);
    }

    [HttpPut("{userId:int}")]
    [ProducesResponseType(typeof(AdminUserDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateStudent(
        int userId,
        [FromBody] AdminUpdateUserRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.UpdateStudentByAdminAsync(
            userId,
            request,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể cập nhật tài khoản học viên", result.ErrorMessage);
        }

        var updated = await _authService.GetStudentDetailForAdminAsync(userId, cancellationToken);
        return Ok(updated);
    }

    [HttpPatch("{userId:int}/toggle-status")]
    [ProducesResponseType(typeof(AdminUserDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ToggleStudentStatus(
        int userId,
        CancellationToken cancellationToken)
    {
        var result = await _authService.ToggleStudentStatusAsync(
            userId,
            User.GetRequiredUserId(),
            cancellationToken);

        if (!result.Succeeded)
        {
            return MapServiceFailure("Không thể thay đổi trạng thái tài khoản", result.ErrorMessage);
        }

        var updated = await _authService.GetStudentDetailForAdminAsync(userId, cancellationToken);
        return Ok(updated);
    }

    private ObjectResult MapServiceFailure(string title, string? errorMessage)
    {
        var detail = errorMessage ?? title;
        var statusCode = detail.StartsWith("Không tìm thấy", StringComparison.OrdinalIgnoreCase)
            ? StatusCodes.Status404NotFound
            : StatusCodes.Status400BadRequest;

        return Problem(title: title, detail: detail, statusCode: statusCode);
    }
}
