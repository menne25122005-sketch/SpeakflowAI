using EnglishLabAI.Common;
using EnglishLabAI.DTOs.Auth;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers;

[ApiController]
[Route("api/v1/auth")]
public class AuthController : ControllerBase
{
    private const string AccessTokenCookieName = "EnglishLabAI.AccessToken";

    private readonly IAuthService _authService;
    private readonly IJwtTokenService _jwtTokenService;

    public AuthController(
        IAuthService authService,
        IJwtTokenService jwtTokenService)
    {
        _authService = authService;
        _jwtTokenService = jwtTokenService;
    }

    [AllowAnonymous]
    [HttpPost("send-register-otp")]
    [ProducesResponseType(typeof(SendRegisterOtpResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> SendRegisterOtp(
        [FromBody] SendRegisterOtpRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.SendRegistrationOtpAsync(request, cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể gửi mã xác nhận",
                detail: result.ErrorMessage ?? "Không thể gửi mã xác nhận về email.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [AllowAnonymous]
    [HttpPost("forgot-password")]
    [ProducesResponseType(typeof(SendRegisterOtpResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.SendPasswordResetOtpAsync(request, cancellationToken);
        if (!result.Succeeded || result.Data is null)
        {
            return Problem(
                title: "Không thể gửi mã đặt lại mật khẩu",
                detail: result.ErrorMessage ?? "Không thể gửi mã đặt lại mật khẩu về email.",
                statusCode: result.StatusCode);
        }

        return Ok(result.Data);
    }

    [AllowAnonymous]
    [HttpPost("reset-password")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.ResetPasswordAsync(request, cancellationToken);
        if (!result.Succeeded)
        {
            return Problem(
                title: "Đặt lại mật khẩu thất bại",
                detail: result.ErrorMessage ?? "Không thể đặt lại mật khẩu.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        return Ok(new { message = "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới." });
    }

    [AllowAnonymous]
    [HttpPost("register")]
    [ProducesResponseType(typeof(AuthTokenResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register(
        [FromBody] RegisterRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.RegisterStudentAsync(request, cancellationToken);
        if (!result.Succeeded || result.User is null)
        {
            var detail = result.ErrorMessage ?? "Không thể đăng ký tài khoản.";
            var statusCode = detail.Contains("đã được đăng ký", StringComparison.OrdinalIgnoreCase)
                ? StatusCodes.Status409Conflict
                : StatusCodes.Status400BadRequest;

            return Problem(
                title: "Đăng ký thất bại",
                detail: detail,
                statusCode: statusCode);
        }

        var tokenResponse = _jwtTokenService.GenerateToken(result.User);
        SetAccessTokenCookie(tokenResponse);

        return StatusCode(StatusCodes.Status201Created, tokenResponse);
    }

    [AllowAnonymous]
    [HttpPost("login")]
    [ProducesResponseType(typeof(AuthTokenResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _authService.ValidateLoginAsync(request.Email, request.Password, cancellationToken);
        if (!result.Succeeded || result.User is null)
        {
            return Problem(
                title: "Đăng nhập thất bại",
                detail: result.ErrorMessage ?? "Email hoặc mật khẩu không chính xác.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var tokenResponse = _jwtTokenService.GenerateToken(result.User);
        SetAccessTokenCookie(tokenResponse);

        return Ok(tokenResponse);
    }

    [AllowAnonymous]
    [HttpPost("logout")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public IActionResult Logout()
    {
        var isHttps = Request.IsHttps;
        Response.Cookies.Delete(AccessTokenCookieName, new CookieOptions
        {
            HttpOnly = true,
            SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Secure = isHttps,
            Path = "/"
        });

        return Ok(new { message = "Đăng xuất thành công." });
    }

    [Authorize]
    [HttpGet("profile")]
    [ProducesResponseType(typeof(ProfileResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetProfile(CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var profile = await _authService.GetProfileAsync(userId, cancellationToken);
        if (profile is null)
        {
            return Problem(
                title: "Không tìm thấy hồ sơ",
                detail: "Tài khoản không tồn tại.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return Ok(profile);
    }

    [Authorize]
    [HttpPut("profile")]
    [ProducesResponseType(typeof(ProfileResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpdateProfileRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _authService.UpdateProfileAsync(userId, request, cancellationToken);
        if (!result.Succeeded)
        {
            return Problem(
                title: "Cập nhật hồ sơ thất bại",
                detail: result.ErrorMessage ?? "Không thể cập nhật thông tin cá nhân.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var updatedProfile = await _authService.GetProfileAsync(userId, cancellationToken);
        return Ok(updatedProfile);
    }

    [Authorize]
    [HttpPost("change-password")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        var userId = User.GetRequiredUserId();
        var result = await _authService.ChangePasswordAsync(userId, request, cancellationToken);
        if (!result.Succeeded)
        {
            return Problem(
                title: "Đổi mật khẩu thất bại",
                detail: result.ErrorMessage ?? "Không thể đổi mật khẩu.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        return Ok(new { message = "Đổi mật khẩu thành công." });
    }

    private void SetAccessTokenCookie(AuthTokenResponse tokenResponse)
    {
        var isHttps = Request.IsHttps;
        Response.Cookies.Append(AccessTokenCookieName, tokenResponse.AccessToken, new CookieOptions
        {
            HttpOnly = true,
            SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Secure = isHttps,
            Expires = tokenResponse.ExpiresAtUtc,
            Path = "/"
        });
    }
}
