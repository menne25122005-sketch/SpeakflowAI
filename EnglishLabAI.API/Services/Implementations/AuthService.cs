using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Users;
using EnglishLabAI.DTOs.Auth;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public class AuthService : IAuthService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IPasswordHasher<User> _passwordHasher;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;

    public AuthService(
        ApplicationDbContext dbContext,
        IPasswordHasher<User> passwordHasher,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService)
    {
        _dbContext = dbContext;
        _passwordHasher = passwordHasher;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
    }

    public async Task<AuthResult> RegisterStudentAsync(RegisterRequest request, CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var exists = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (exists)
        {
            return AuthResult.Fail("Địa chỉ email này đã được đăng ký. Vui lòng sử dụng email khác hoặc đăng nhập.");
        }

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = normalizedEmail,
            PhoneNumber = string.IsNullOrWhiteSpace(request.PhoneNumber) ? null : request.PhoneNumber.Trim(),
            Role = "Student",
            Status = "Active",
            CreatedAt = DateTime.UtcNow
        };
        user.PasswordHash = _passwordHasher.HashPassword(user, request.Password);

        try
        {
            _dbContext.Users.Add(user);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return AuthResult.Ok(MapToAuthUserDto(user));
        }
        catch (DbUpdateException ex) when (IsUniqueKeyViolation(ex))
        {
            _dbContext.ChangeTracker.Clear();
            return AuthResult.Fail("Địa chỉ email này đã được đăng ký. Vui lòng sử dụng email khác hoặc đăng nhập.");
        }
    }

    public async Task<AuthResult> ValidateLoginAsync(string email, string password, CancellationToken cancellationToken = default)
    {
        var normalizedEmail = email.Trim().ToLowerInvariant();

        var user = await _dbContext.Users
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (user is null)
        {
            return AuthResult.Fail("Email hoặc mật khẩu không chính xác.");
        }

        var verifyResult = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (verifyResult == PasswordVerificationResult.Failed)
        {
            return AuthResult.Fail("Email hoặc mật khẩu không chính xác.");
        }

        if (!string.Equals(user.Status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            return AuthResult.Fail("Tài khoản của bạn hiện đang bị khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.");
        }

        if (verifyResult == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = _passwordHasher.HashPassword(user, password);
            user.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        return AuthResult.Ok(MapToAuthUserDto(user));
    }

    public async Task<bool> IsUserActiveAsync(int userId, CancellationToken cancellationToken = default)
    {
        return await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.UserId == userId && u.Status == "Active", cancellationToken);
    }

    public async Task<ProfileResponse?> GetProfileAsync(int userId, CancellationToken cancellationToken = default)
    {
        return await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == userId)
            .Select(u => new ProfileResponse
            {
                UserId = u.UserId,
                Email = u.Email,
                Role = u.Role,
                Status = u.Status,
                CreatedAt = u.CreatedAt,
                FullName = u.FullName,
                PhoneNumber = u.PhoneNumber,
                AvatarUrl = u.AvatarUrl
            })
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<ServiceResult> UpdateProfileAsync(int userId, UpdateProfileRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.UserId == userId, cancellationToken);
        if (user is null)
        {
            return ServiceResult.Fail("Không tìm thấy tài khoản.");
        }

        user.FullName = request.FullName.Trim();
        user.PhoneNumber = string.IsNullOrWhiteSpace(request.PhoneNumber) ? null : request.PhoneNumber.Trim();
        user.AvatarUrl = string.IsNullOrWhiteSpace(request.AvatarUrl) ? null : request.AvatarUrl.Trim();
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return ServiceResult.Ok();
    }

    public async Task<ServiceResult> ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.UserId == userId, cancellationToken);
        if (user is null)
        {
            return ServiceResult.Fail("Không tìm thấy tài khoản.");
        }

        var verifyResult = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword);
        if (verifyResult == PasswordVerificationResult.Failed)
        {
            return ServiceResult.Fail("Mật khẩu hiện tại không chính xác.");
        }

        user.PasswordHash = _passwordHasher.HashPassword(user, request.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return ServiceResult.Ok();
    }

    public async Task<AdminUserListResponse> GetStudentsForAdminAsync(
        string? search,
        string? statusFilter,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 5, 50);

        var query = _dbContext.Users
            .AsNoTracking()
            .Where(u => u.Role == "Student");

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim();
            query = query.Where(u =>
                u.FullName.Contains(kw) ||
                u.Email.Contains(kw) ||
                (u.PhoneNumber != null && u.PhoneNumber.Contains(kw)));
        }

        if (!string.IsNullOrWhiteSpace(statusFilter) && (statusFilter == "Active" || statusFilter == "Locked"))
        {
            query = query.Where(u => u.Status == statusFilter);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(u => u.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new AdminUserListItemResponse
            {
                UserId = u.UserId,
                FullName = u.FullName,
                Email = u.Email,
                PhoneNumber = u.PhoneNumber,
                Role = u.Role,
                Status = u.Status,
                CreatedAt = u.CreatedAt,
                EnrollmentCount = u.Enrollments.Count(e => e.Status == "Active"),
                OrderCount = u.Orders.Count
            })
            .ToListAsync(cancellationToken);

        return new AdminUserListResponse
        {
            Search = search,
            StatusFilter = statusFilter,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
            Items = items
        };
    }

    public async Task<AdminUserDetailResponse?> GetStudentDetailForAdminAsync(int userId, CancellationToken cancellationToken = default)
    {
        return await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.UserId == userId && u.Role == "Student")
            .Select(u => new AdminUserDetailResponse
            {
                UserId = u.UserId,
                FullName = u.FullName,
                Email = u.Email,
                PhoneNumber = u.PhoneNumber,
                AvatarUrl = u.AvatarUrl,
                Role = u.Role,
                Status = u.Status,
                CreatedAt = u.CreatedAt,
                UpdatedAt = u.UpdatedAt,
                ActiveEnrollmentsCount = u.Enrollments.Count(e => e.Status == "Active"),
                TotalOrdersCount = u.Orders.Count,
                CompletedAttemptsCount = u.QuizAttempts.Count(a => a.Status == "Submitted"),
                CertificatesCount = u.Certificates.Count(c => c.Status == "Valid")
            })
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<ServiceResult> UpdateStudentByAdminAsync(
        int targetUserId,
        AdminUpdateUserRequest request,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (request.Status != "Active" && request.Status != "Locked")
        {
            return ServiceResult.Fail("Trạng thái tài khoản không hợp lệ.");
        }

        return await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(
                u => u.UserId == targetUserId && u.Role == "Student", ct);

            if (user is null)
            {
                return ServiceResult.Fail("Không tìm thấy tài khoản học viên.");
            }

            var oldSnapshot = new { user.FullName, user.PhoneNumber, user.Status };

            user.FullName = request.FullName.Trim();
            user.PhoneNumber = string.IsNullOrWhiteSpace(request.PhoneNumber) ? null : request.PhoneNumber.Trim();
            user.Status = request.Status;
            user.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync(ct);

            await _auditLogService.LogAsync(
                adminId,
                "UpdateStudentAccount",
                "User",
                user.UserId,
                new { Before = oldSnapshot, After = new { user.FullName, user.PhoneNumber, user.Status } },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);
    }

    public async Task<ServiceResult> ToggleStudentStatusAsync(
        int targetUserId,
        int adminId,
        CancellationToken cancellationToken = default)
    {
        if (targetUserId == adminId)
        {
            return ServiceResult.Fail("Không thể tự khóa tài khoản quản trị đang đăng nhập.");
        }

        return await _transactionExecutor.ExecuteInTransactionAsync(async ct =>
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(
                u => u.UserId == targetUserId && u.Role == "Student", ct);

            if (user is null)
            {
                return ServiceResult.Fail("Không tìm thấy tài khoản học viên.");
            }

            var oldStatus = user.Status;
            var newStatus = user.Status == "Active" ? "Locked" : "Active";
            user.Status = newStatus;
            user.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync(ct);

            await _auditLogService.LogAsync(
                adminId,
                newStatus == "Locked" ? "LockUser" : "UnlockUser",
                "User",
                user.UserId,
                new { user.Email, OldStatus = oldStatus, NewStatus = newStatus },
                ct);

            return ServiceResult.Ok();
        }, cancellationToken: cancellationToken);
    }

    private static AuthUserDto MapToAuthUserDto(User user) => new()
    {
        UserId = user.UserId,
        FullName = user.FullName,
        Email = user.Email,
        Role = user.Role,
        Status = user.Status
    };

    private static bool IsUniqueKeyViolation(DbUpdateException ex)
    {
        var inner = ex.InnerException;
        while (inner is not null)
        {
            if (inner is SqlException sqlEx && (sqlEx.Number == 2601 || sqlEx.Number == 2627))
            {
                return true;
            }
            inner = inner.InnerException;
        }
        return false;
    }
}
