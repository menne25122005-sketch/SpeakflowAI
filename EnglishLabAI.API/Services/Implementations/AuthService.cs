using System.Security.Cryptography;
using System.Text;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Admin.Users;
using EnglishLabAI.DTOs.Auth;
using EnglishLabAI.Entities;
using EnglishLabAI.Options;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Npgsql;

namespace EnglishLabAI.Services.Implementations;

public class AuthService : IAuthService
{
    private const int MaxOtpFailedAttempts = 5;

    private sealed class RegistrationOtpEntry
    {
        public byte[] CodeHash { get; init; } = [];
        public byte[] Salt { get; init; } = [];
        public DateTime ExpiresAtUtc { get; init; }
        public DateTime CooldownUntilUtc { get; init; }
        public int FailedAttempts { get; set; }
    }

    private readonly ApplicationDbContext _dbContext;
    private readonly IPasswordHasher<User> _passwordHasher;
    private readonly ITransactionExecutor _transactionExecutor;
    private readonly IAuditLogService _auditLogService;
    private readonly IMemoryCache _memoryCache;
    private readonly IEmailService _emailService;
    private readonly IRefreshTokenService _refreshTokenService;
    private readonly EmailOptions _emailOptions;

    public AuthService(
        ApplicationDbContext dbContext,
        IPasswordHasher<User> passwordHasher,
        ITransactionExecutor transactionExecutor,
        IAuditLogService auditLogService,
        IMemoryCache memoryCache,
        IEmailService emailService,
        IRefreshTokenService refreshTokenService,
        IOptions<EmailOptions> emailOptions)
    {
        _dbContext = dbContext;
        _passwordHasher = passwordHasher;
        _transactionExecutor = transactionExecutor;
        _auditLogService = auditLogService;
        _memoryCache = memoryCache;
        _emailService = emailService;
        _refreshTokenService = refreshTokenService;
        _emailOptions = emailOptions.Value;
    }

    private static string BuildOtpCacheKey(string normalizedEmail) => $"auth:register-otp:{normalizedEmail}";
    private static string BuildResetPasswordOtpCacheKey(string normalizedEmail) => $"auth:reset-password-otp:{normalizedEmail}";

    private static byte[] ComputeOtpHash(string otpCode, byte[] salt)
    {
        var otpBytes = Encoding.UTF8.GetBytes(otpCode);
        var combined = new byte[salt.Length + otpBytes.Length];
        Buffer.BlockCopy(salt, 0, combined, 0, salt.Length);
        Buffer.BlockCopy(otpBytes, 0, combined, salt.Length, otpBytes.Length);
        return SHA256.HashData(combined);
    }

    public async Task<SendOtpResult> SendRegistrationOtpAsync(
        SendRegisterOtpRequest request,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var exists = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (exists)
        {
            return SendOtpResult.Fail(
                "Địa chỉ email này đã được đăng ký. Vui lòng sử dụng email khác hoặc đăng nhập.",
                StatusCodes.Status409Conflict);
        }

        var cacheKey = BuildOtpCacheKey(normalizedEmail);
        var now = DateTime.UtcNow;

        if (_memoryCache.TryGetValue<RegistrationOtpEntry>(cacheKey, out var existingEntry) &&
            existingEntry is not null &&
            existingEntry.CooldownUntilUtc > now)
        {
            var waitSeconds = Math.Max(1, (int)Math.Ceiling((existingEntry.CooldownUntilUtc - now).TotalSeconds));
            return SendOtpResult.Fail(
                $"Vui lòng đợi {waitSeconds} giây trước khi yêu cầu gửi lại mã xác nhận.",
                StatusCodes.Status429TooManyRequests);
        }

        var expiryMinutes = Math.Clamp(_emailOptions.OtpExpiryMinutes, 1, 30);
        var cooldownSeconds = Math.Clamp(_emailOptions.ResendCooldownSeconds, 15, 300);

        var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var salt = RandomNumberGenerator.GetBytes(16);
        var codeHash = ComputeOtpHash(otpCode, salt);

        var sendResult = await _emailService.SendRegistrationOtpAsync(
            normalizedEmail,
            request.FullName,
            otpCode,
            expiryMinutes,
            cancellationToken);

        if (!sendResult.Succeeded)
        {
            return SendOtpResult.Fail(
                sendResult.ErrorMessage ?? "Không thể gửi mã xác nhận về email lúc này.",
                StatusCodes.Status503ServiceUnavailable);
        }

        var entry = new RegistrationOtpEntry
        {
            CodeHash = codeHash,
            Salt = salt,
            ExpiresAtUtc = now.AddMinutes(expiryMinutes),
            CooldownUntilUtc = now.AddSeconds(cooldownSeconds),
            FailedAttempts = 0
        };

        _memoryCache.Set(cacheKey, entry, new MemoryCacheEntryOptions
        {
            AbsoluteExpiration = entry.ExpiresAtUtc
        });

        var message = sendResult.UsedDevFallback
            ? $"[Chế độ local] Chưa cấu hình Gmail App Password. Mã xác nhận tạm đã được ghi trên server log (hiệu lực {expiryMinutes} phút)."
            : $"Mã xác nhận 6 chữ số đã được gửi tới {normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Spam/Quảng cáo).";

        return SendOtpResult.Ok(new SendRegisterOtpResponse
        {
            Email = normalizedEmail,
            ExpiresInSeconds = expiryMinutes * 60,
            ResendAfterSeconds = cooldownSeconds,
            Message = message,
            DevMode = sendResult.UsedDevFallback,
            DevOtpCode = sendResult.UsedDevFallback ? otpCode : null
        });
    }

    public async Task<SendOtpResult> SendPasswordResetOtpAsync(
        ForgotPasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (user is null)
        {
            return SendOtpResult.Fail(
                "Không tìm thấy tài khoản nào đã đăng ký với địa chỉ email này.",
                StatusCodes.Status404NotFound);
        }

        if (!string.Equals(user.Status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            return SendOtpResult.Fail(
                "Tài khoản này đang bị khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.",
                StatusCodes.Status403Forbidden);
        }

        var cacheKey = BuildResetPasswordOtpCacheKey(normalizedEmail);
        var now = DateTime.UtcNow;

        if (_memoryCache.TryGetValue<RegistrationOtpEntry>(cacheKey, out var existingEntry) &&
            existingEntry is not null &&
            existingEntry.CooldownUntilUtc > now)
        {
            var waitSeconds = Math.Max(1, (int)Math.Ceiling((existingEntry.CooldownUntilUtc - now).TotalSeconds));
            return SendOtpResult.Fail(
                $"Vui lòng đợi {waitSeconds} giây trước khi yêu cầu gửi lại mã đặt lại mật khẩu.",
                StatusCodes.Status429TooManyRequests);
        }

        var expiryMinutes = Math.Clamp(_emailOptions.OtpExpiryMinutes, 1, 30);
        var cooldownSeconds = Math.Clamp(_emailOptions.ResendCooldownSeconds, 15, 300);

        var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var salt = RandomNumberGenerator.GetBytes(16);
        var codeHash = ComputeOtpHash(otpCode, salt);

        var sendResult = await _emailService.SendPasswordResetOtpAsync(
            normalizedEmail,
            user.FullName,
            otpCode,
            expiryMinutes,
            cancellationToken);

        if (!sendResult.Succeeded)
        {
            return SendOtpResult.Fail(
                sendResult.ErrorMessage ?? "Không thể gửi mã đặt lại mật khẩu về email lúc này.",
                StatusCodes.Status503ServiceUnavailable);
        }

        var entry = new RegistrationOtpEntry
        {
            CodeHash = codeHash,
            Salt = salt,
            ExpiresAtUtc = now.AddMinutes(expiryMinutes),
            CooldownUntilUtc = now.AddSeconds(cooldownSeconds),
            FailedAttempts = 0
        };

        _memoryCache.Set(cacheKey, entry, new MemoryCacheEntryOptions
        {
            AbsoluteExpiration = entry.ExpiresAtUtc
        });

        var message = sendResult.UsedDevFallback
            ? $"[Chế độ local] Chưa cấu hình Gmail App Password. Mã đặt lại mật khẩu tạm đã ghi trên server log (hiệu lực {expiryMinutes} phút)."
            : $"Mã xác nhận 6 chữ số đã được gửi tới {normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Spam/Quảng cáo).";

        return SendOtpResult.Ok(new SendRegisterOtpResponse
        {
            Email = normalizedEmail,
            ExpiresInSeconds = expiryMinutes * 60,
            ResendAfterSeconds = cooldownSeconds,
            Message = message,
            DevMode = sendResult.UsedDevFallback,
            DevOtpCode = sendResult.UsedDevFallback ? otpCode : null
        });
    }

    public async Task<ServiceResult> ResetPasswordAsync(
        ResetPasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var normalizedOtp = (request.OtpCode ?? string.Empty).Trim();

        var cacheKey = BuildResetPasswordOtpCacheKey(normalizedEmail);
        if (!_memoryCache.TryGetValue<RegistrationOtpEntry>(cacheKey, out var otpEntry) ||
            otpEntry is null ||
            otpEntry.ExpiresAtUtc <= DateTime.UtcNow)
        {
            _memoryCache.Remove(cacheKey);
            return ServiceResult.Fail("Mã xác nhận đã hết hạn hoặc chưa được gửi. Vui lòng yêu cầu gửi lại mã mới.");
        }

        var candidateHash = ComputeOtpHash(normalizedOtp, otpEntry.Salt);
        if (!CryptographicOperations.FixedTimeEquals(candidateHash, otpEntry.CodeHash))
        {
            otpEntry.FailedAttempts++;
            if (otpEntry.FailedAttempts >= MaxOtpFailedAttempts)
            {
                _memoryCache.Remove(cacheKey);
                return ServiceResult.Fail("Bạn đã nhập sai mã xác nhận quá 5 lần. Vui lòng yêu cầu gửi lại mã mới.");
            }

            var remaining = MaxOtpFailedAttempts - otpEntry.FailedAttempts;
            return ServiceResult.Fail($"Mã xác nhận không chính xác (còn {remaining} lần thử).");
        }

        var user = await _dbContext.Users
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (user is null)
        {
            _memoryCache.Remove(cacheKey);
            return ServiceResult.Fail("Không tìm thấy tài khoản.");
        }

        if (!string.Equals(user.Status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            _memoryCache.Remove(cacheKey);
            return ServiceResult.Fail("Tài khoản của bạn đang bị khóa. Vui lòng liên hệ quản trị viên.");
        }

        user.PasswordHash = _passwordHasher.HashPassword(user, request.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);
        _memoryCache.Remove(cacheKey);
        await _refreshTokenService.RevokeAllForUserAsync(user.UserId, cancellationToken);

        await _auditLogService.LogAsync(
            user.UserId,
            "ResetPassword",
            "User",
            user.UserId,
            new { user.Email },
            cancellationToken);

        return ServiceResult.Ok();
    }

    public async Task<AuthResult> RegisterStudentAsync(RegisterRequest request, CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var normalizedOtp = (request.OtpCode ?? string.Empty).Trim();

        var exists = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (exists)
        {
            return AuthResult.Fail("Địa chỉ email này đã được đăng ký. Vui lòng sử dụng email khác hoặc đăng nhập.");
        }

        var cacheKey = BuildOtpCacheKey(normalizedEmail);
        if (!_memoryCache.TryGetValue<RegistrationOtpEntry>(cacheKey, out var otpEntry) ||
            otpEntry is null ||
            otpEntry.ExpiresAtUtc <= DateTime.UtcNow)
        {
            _memoryCache.Remove(cacheKey);
            return AuthResult.Fail("Mã xác nhận đã hết hạn hoặc chưa được gửi. Vui lòng bấm gửi lại mã xác nhận về email.");
        }

        var candidateHash = ComputeOtpHash(normalizedOtp, otpEntry.Salt);
        if (!CryptographicOperations.FixedTimeEquals(candidateHash, otpEntry.CodeHash))
        {
            otpEntry.FailedAttempts++;
            if (otpEntry.FailedAttempts >= MaxOtpFailedAttempts)
            {
                _memoryCache.Remove(cacheKey);
                return AuthResult.Fail("Bạn đã nhập sai mã xác nhận quá 5 lần. Vui lòng bấm gửi lại mã mới.");
            }

            var remaining = MaxOtpFailedAttempts - otpEntry.FailedAttempts;
            return AuthResult.Fail($"Mã xác nhận không chính xác (còn {remaining} lần thử).");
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
            _memoryCache.Remove(cacheKey);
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

    public async Task<AuthResult> GetActiveAuthUserAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == userId, cancellationToken);

        if (user is null)
        {
            return AuthResult.Fail("Tài khoản không tồn tại.");
        }

        if (!string.Equals(user.Status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            return AuthResult.Fail("Tài khoản của bạn hiện đang bị khóa. Vui lòng liên hệ quản trị viên.");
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
        await _refreshTokenService.RevokeAllForUserAsync(user.UserId, cancellationToken);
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
            var pattern = PostgreSqlSearchHelper.ToContainsPattern(search.Trim());
            query = query.Where(u =>
                EF.Functions.ILike(u.FullName, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                EF.Functions.ILike(u.Email, pattern, PostgreSqlSearchHelper.EscapeChar) ||
                (u.PhoneNumber != null && EF.Functions.ILike(u.PhoneNumber, pattern, PostgreSqlSearchHelper.EscapeChar)));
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
        var detail = await _dbContext.Users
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

        if (detail is null)
        {
            return null;
        }

        // Tab 2: Enrollments & Learning Progress
        var enrollmentRows = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => e.UserId == userId)
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .Select(e => new
            {
                e.EnrollmentId,
                e.CourseId,
                CourseTitle = e.Course.Title,
                CourseLevel = e.Course.Level,
                ActivatedAt = e.ActivatedAt ?? e.CreatedAt,
                AccessStatus = e.Status
            })
            .ToListAsync(cancellationToken);

        var enrolledCourseIds = enrollmentRows.Select(e => e.CourseId).Distinct().ToList();
        var lessonCountsByCourse = new Dictionary<int, int>();
        var completedByCourse = new Dictionary<int, int>();

        if (enrolledCourseIds.Count > 0)
        {
            var countedLessons = await _dbContext.Lessons
                .AsNoTracking()
                .Where(l =>
                    enrolledCourseIds.Contains(l.Section.CourseId) &&
                    l.IsActive &&
                    l.IsCountedForProgress &&
                    l.Section.IsActive)
                .Select(l => new { l.LessonId, l.Section.CourseId })
                .ToListAsync(cancellationToken);

            foreach (var grp in countedLessons.GroupBy(x => x.CourseId))
            {
                lessonCountsByCourse[grp.Key] = grp.Count();
            }

            var countedLessonIds = countedLessons.Select(x => x.LessonId).ToList();
            if (countedLessonIds.Count > 0)
            {
                var completedLessonIds = await _dbContext.LearningProgresses
                    .AsNoTracking()
                    .Where(p =>
                        p.UserId == userId &&
                        p.Status == "Completed" &&
                        countedLessonIds.Contains(p.LessonId))
                    .Select(p => p.LessonId)
                    .ToListAsync(cancellationToken);

                var completedSet = completedLessonIds.ToHashSet();
                foreach (var grp in countedLessons.GroupBy(x => x.CourseId))
                {
                    completedByCourse[grp.Key] = grp.Count(x => completedSet.Contains(x.LessonId));
                }
            }
        }

        detail.Enrollments = enrollmentRows.Select(e =>
        {
            var totalLessons = lessonCountsByCourse.GetValueOrDefault(e.CourseId, 0);
            var completedLessons = completedByCourse.GetValueOrDefault(e.CourseId, 0);
            var progressPercent = totalLessons > 0
                ? Math.Round(completedLessons * 100m / totalLessons, 1)
                : 0m;

            return new AdminUserEnrollmentItemDto
            {
                EnrollmentId = e.EnrollmentId,
                CourseId = e.CourseId,
                CourseTitle = e.CourseTitle,
                CourseLevel = e.CourseLevel,
                ActivatedAt = e.ActivatedAt,
                AccessStatus = e.AccessStatus,
                CompletedLessons = completedLessons,
                TotalLessons = totalLessons,
                ProgressPercent = progressPercent
            };
        }).ToList();

        // Tab 3: Order History
        detail.Orders = await _dbContext.Orders
            .AsNoTracking()
            .Where(o => o.UserId == userId)
            .OrderByDescending(o => o.CreatedAt)
            .Select(o => new AdminUserOrderItemDto
            {
                OrderId = o.OrderId,
                OrderCode = o.OrderCode,
                CourseId = o.CourseId,
                CourseTitle = o.Course.Title,
                TotalAmount = o.TotalAmount,
                PaymentStatus = o.Status,
                PaymentMethod = o.PaymentMethod,
                TransactionDate = o.PaidAt ?? o.CreatedAt,
                CreatedAt = o.CreatedAt,
                PaidAt = o.PaidAt
            })
            .ToListAsync(cancellationToken);

        // Tab 4A: Quiz Results (grouped per quiz)
        var submittedAttempts = await _dbContext.QuizAttempts
            .AsNoTracking()
            .Where(a => a.UserId == userId && a.Status == "Submitted")
            .OrderByDescending(a => a.SubmittedAt ?? a.StartedAt)
            .Select(a => new
            {
                a.QuizId,
                QuizTitle = !string.IsNullOrWhiteSpace(a.QuizTitleSnapshot) ? a.QuizTitleSnapshot : a.Quiz.Title,
                CourseTitle = a.Quiz.Course.Title,
                a.TotalScore,
                a.MaxScore,
                a.ScorePercent,
                a.PassScoreSnapshot,
                a.ResultStatus,
                SubmittedAt = a.SubmittedAt ?? a.StartedAt
            })
            .ToListAsync(cancellationToken);

        detail.QuizResults = submittedAttempts
            .GroupBy(a => a.QuizId)
            .Select(g =>
            {
                var latest = g.OrderByDescending(x => x.SubmittedAt).First();
                var best = g.OrderByDescending(x => x.ScorePercent).ThenByDescending(x => x.SubmittedAt).First();
                var isPassed = g.Any(x =>
                    string.Equals(x.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase) ||
                    x.ScorePercent >= x.PassScoreSnapshot);

                return new AdminUserQuizResultItemDto
                {
                    QuizId = g.Key,
                    QuizTitle = latest.QuizTitle,
                    CourseTitle = latest.CourseTitle,
                    AttemptCount = g.Count(),
                    BestScore = best.TotalScore,
                    MaxScore = best.MaxScore,
                    BestScorePercent = Math.Round(best.ScorePercent, 1),
                    LatestScorePercent = Math.Round(latest.ScorePercent, 1),
                    PassScorePercent = best.PassScoreSnapshot,
                    IsPassed = isPassed,
                    LastSubmittedAt = latest.SubmittedAt
                };
            })
            .OrderByDescending(r => r.LastSubmittedAt)
            .ToList();

        // Tab 4B: Issued Certificates
        detail.Certificates = await _dbContext.Certificates
            .AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.IssuedAt)
            .Select(c => new AdminUserCertificateItemDto
            {
                CertificateId = c.CertificateId,
                CertificateCode = c.CertificateCode,
                CourseId = c.CourseId,
                CourseTitle = c.Course.Title,
                IssuedAt = c.IssuedAt,
                Status = c.Status
            })
            .ToListAsync(cancellationToken);

        return detail;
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

            if (newStatus == "Locked")
            {
                await _refreshTokenService.RevokeAllForUserAsync(user.UserId, ct);
            }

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
            if (inner is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return true;
            }
            inner = inner.InnerException;
        }
        return false;
    }
}
