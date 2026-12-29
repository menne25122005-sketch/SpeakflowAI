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
    private const string RefreshTokenCookieName = "EnglishLabAI.RefreshToken";

    private readonly IAuthService _authService;
    private readonly IJwtTokenService _jwtTokenService;
    private readonly IRefreshTokenService _refreshTokenService;

    public AuthController(
        IAuthService authService,
        IJwtTokenService jwtTokenService,
        IRefreshTokenService refreshTokenService)
    {
        _authService = authService;
        _jwtTokenService = jwtTokenService;
        _refreshTokenService = refreshTokenService;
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
        var refresh = await _refreshTokenService.IssueAsync(result.User.UserId, cancellationToken);
        tokenResponse.RefreshToken = refresh.Token;
        tokenResponse.RefreshTokenExpiresAtUtc = refresh.ExpiresAtUtc;
        SetAuthCookies(tokenResponse);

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
        var refresh = await _refreshTokenService.IssueAsync(result.User.UserId, cancellationToken);
        tokenResponse.RefreshToken = refresh.Token;
        tokenResponse.RefreshTokenExpiresAtUtc = refresh.ExpiresAtUtc;
        SetAuthCookies(tokenResponse);

        return Ok(tokenResponse);
    }

    [AllowAnonymous]
    [HttpPost("refresh")]
    [ProducesResponseType(typeof(AuthTokenResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Refresh(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken cancellationToken)
    {
        var rawRefreshToken = !string.IsNullOrWhiteSpace(request?.RefreshToken)
            ? request.RefreshToken.Trim()
            : Request.Cookies[RefreshTokenCookieName];

        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            ClearAuthCookies();
            return Problem(
                title: "Phiên đăng nhập đã hết hạn",
                detail: "Không tìm thấy Refresh Token hợp lệ. Vui lòng đăng nhập lại.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var rotation = await _refreshTokenService.RotateAsync(rawRefreshToken, cancellationToken);
        if (!rotation.Succeeded || string.IsNullOrWhiteSpace(rotation.NewToken))
        {
            ClearAuthCookies();
            return Problem(
                title: "Phiên đăng nhập đã hết hạn",
                detail: rotation.ErrorMessage ?? "Refresh Token không hợp lệ hoặc đã hết hạn.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var activeUserResult = await _authService.GetActiveAuthUserAsync(rotation.UserId, cancellationToken);
        if (!activeUserResult.Succeeded || activeUserResult.User is null)
        {
            await _refreshTokenService.RevokeAllForUserAsync(rotation.UserId, cancellationToken);
            ClearAuthCookies();
            return Problem(
                title: "Không thể gia hạn phiên",
                detail: activeUserResult.ErrorMessage ?? "Tài khoản không còn hoạt động.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var tokenResponse = _jwtTokenService.GenerateToken(activeUserResult.User);
        tokenResponse.RefreshToken = rotation.NewToken;
        tokenResponse.RefreshTokenExpiresAtUtc = rotation.NewExpiresAtUtc;
        SetAuthCookies(tokenResponse);

        return Ok(tokenResponse);
    }

    [AllowAnonymous]
    [HttpPost("logout")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Logout(
        [FromBody] LogoutRequest? request,
        CancellationToken cancellationToken)
    {
        var rawRefreshToken = !string.IsNullOrWhiteSpace(request?.RefreshToken)
            ? request.RefreshToken.Trim()
            : Request.Cookies[RefreshTokenCookieName];

        if (!string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            await _refreshTokenService.RevokeAsync(rawRefreshToken, cancellationToken);
        }

        ClearAuthCookies();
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

    private void SetAuthCookies(AuthTokenResponse tokenResponse)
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

        if (!string.IsNullOrWhiteSpace(tokenResponse.RefreshToken))
        {
            Response.Cookies.Append(RefreshTokenCookieName, tokenResponse.RefreshToken, new CookieOptions
            {
                HttpOnly = true,
                SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
                Secure = isHttps,
                Expires = tokenResponse.RefreshTokenExpiresAtUtc,
                Path = "/"
            });
        }
    }

    private void ClearAuthCookies()
    {
        var isHttps = Request.IsHttps;
        var deleteOptions = new CookieOptions
        {
            HttpOnly = true,
            SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Secure = isHttps,
            Path = "/"
        };
        Response.Cookies.Delete(AccessTokenCookieName, deleteOptions);
        Response.Cookies.Delete(RefreshTokenCookieName, deleteOptions);
    }
}
