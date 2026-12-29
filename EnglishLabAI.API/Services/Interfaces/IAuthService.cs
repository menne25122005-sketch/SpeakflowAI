using EnglishLabAI.DTOs.Admin.Users;
using EnglishLabAI.DTOs.Auth;

namespace EnglishLabAI.Services.Interfaces;

public record ServiceResult(bool Succeeded, string? ErrorMessage = null)
{
    public static ServiceResult Ok() => new(true);
    public static ServiceResult Fail(string message) => new(false, message);
}

public record AuthResult(bool Succeeded, AuthUserDto? User = null, string? ErrorMessage = null)
{
    public static AuthResult Ok(AuthUserDto user) => new(true, user);
    public static AuthResult Fail(string message) => new(false, null, message);
}

public record SendOtpResult(
    bool Succeeded,
    SendRegisterOtpResponse? Data = null,
    string? ErrorMessage = null,
    int StatusCode = 200)
{
    public static SendOtpResult Ok(SendRegisterOtpResponse data) => new(true, data, null, 200);
    public static SendOtpResult Fail(string message, int statusCode) => new(false, null, message, statusCode);
}

public interface IAuthService
{
    Task<SendOtpResult> SendRegistrationOtpAsync(SendRegisterOtpRequest request, CancellationToken cancellationToken = default);
    Task<SendOtpResult> SendPasswordResetOtpAsync(ForgotPasswordRequest request, CancellationToken cancellationToken = default);
    Task<ServiceResult> ResetPasswordAsync(ResetPasswordRequest request, CancellationToken cancellationToken = default);
    Task<AuthResult> RegisterStudentAsync(RegisterRequest request, CancellationToken cancellationToken = default);
    Task<AuthResult> ValidateLoginAsync(string email, string password, CancellationToken cancellationToken = default);
    Task<AuthResult> GetActiveAuthUserAsync(int userId, CancellationToken cancellationToken = default);
    Task<bool> IsUserActiveAsync(int userId, CancellationToken cancellationToken = default);
    Task<ProfileResponse?> GetProfileAsync(int userId, CancellationToken cancellationToken = default);
    Task<ServiceResult> UpdateProfileAsync(int userId, UpdateProfileRequest request, CancellationToken cancellationToken = default);
    Task<ServiceResult> ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default);

    // Admin quản lý học viên (FR-ACC-06)
    Task<AdminUserListResponse> GetStudentsForAdminAsync(
        string? search,
        string? statusFilter,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default);

    Task<AdminUserDetailResponse?> GetStudentDetailForAdminAsync(int userId, CancellationToken cancellationToken = default);

    Task<ServiceResult> UpdateStudentByAdminAsync(
        int targetUserId,
        AdminUpdateUserRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<ServiceResult> ToggleStudentStatusAsync(
        int targetUserId,
        int adminId,
        CancellationToken cancellationToken = default);
}
