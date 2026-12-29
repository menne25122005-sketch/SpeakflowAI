using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

/// <summary>
/// Quản lý Refresh Token an toàn (chỉ lưu mã băm SHA-256 trong App_Data/refresh-tokens.json,
/// hỗ trợ xoay vòng token rotation và thu hồi tức thì khi đổi mật khẩu/khóa tài khoản, 0 migration mới).
/// </summary>
public sealed class RefreshTokenService : IRefreshTokenService
{
    private const int DefaultRefreshExpiryDays = 14;
    private const int MaxActiveTokensPerUser = 8;

    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly int _expiryDays;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<RefreshTokenService> _logger;

    public RefreshTokenService(
        IHostEnvironment environment,
        IConfiguration configuration,
        ILogger<RefreshTokenService> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "refresh-tokens.json");
        var configuredDays = configuration.GetValue<int?>("Jwt:RefreshTokenExpiryDays") ?? DefaultRefreshExpiryDays;
        _expiryDays = Math.Clamp(configuredDays, 1, 90);
        _logger = logger;
    }

    public async Task<IssuedRefreshToken> IssueAsync(int userId, CancellationToken cancellationToken = default)
    {
        var rawToken = GenerateOpaqueToken();
        var tokenHash = ComputeSha256Hex(rawToken);
        var nowUtc = DateTime.UtcNow;
        var expiresAtUtc = nowUtc.AddDays(_expiryDays);

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            PruneStaleUnlocked(doc, nowUtc);

            doc.Tokens.Add(new StoredRefreshTokenRecord
            {
                TokenHash = tokenHash,
                UserId = userId,
                CreatedAtUtc = nowUtc,
                ExpiresAtUtc = expiresAtUtc
            });

            // Giới hạn số phiên đồng thời trên mỗi tài khoản để tránh phình file
            var activeForUser = doc.Tokens
                .Where(t => t.UserId == userId && t.RevokedAtUtc is null && t.ExpiresAtUtc > nowUtc)
                .OrderByDescending(t => t.CreatedAtUtc)
                .Skip(MaxActiveTokensPerUser)
                .ToList();

            foreach (var overflow in activeForUser)
            {
                overflow.RevokedAtUtc = nowUtc;
            }

            await SaveUnlockedAsync(doc, cancellationToken);
            return new IssuedRefreshToken(rawToken, expiresAtUtc);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<RefreshTokenRotationResult> RotateAsync(
        string rawRefreshToken,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            return new RefreshTokenRotationResult(false, ErrorMessage: "Thiếu Refresh Token.");
        }

        var tokenHash = ComputeSha256Hex(rawRefreshToken.Trim());
        var nowUtc = DateTime.UtcNow;

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            PruneStaleUnlocked(doc, nowUtc);

            var existing = doc.Tokens.FirstOrDefault(t =>
                string.Equals(t.TokenHash, tokenHash, StringComparison.Ordinal));

            if (existing is null)
            {
                return new RefreshTokenRotationResult(
                    false,
                    ErrorMessage: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.");
            }

            if (existing.RevokedAtUtc is not null)
            {
                // Phát hiện tái sử dụng refresh token đã thu hồi → thu hồi toàn bộ phiên của user để bảo vệ tài khoản
                foreach (var userToken in doc.Tokens.Where(t => t.UserId == existing.UserId && t.RevokedAtUtc is null))
                {
                    userToken.RevokedAtUtc = nowUtc;
                }
                await SaveUnlockedAsync(doc, cancellationToken);

                return new RefreshTokenRotationResult(
                    false,
                    ErrorMessage: "Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại để đảm bảo an toàn.");
            }

            if (existing.ExpiresAtUtc <= nowUtc)
            {
                existing.RevokedAtUtc = nowUtc;
                await SaveUnlockedAsync(doc, cancellationToken);
                return new RefreshTokenRotationResult(
                    false,
                    ErrorMessage: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
            }

            var newRawToken = GenerateOpaqueToken();
            var newTokenHash = ComputeSha256Hex(newRawToken);
            var newExpiresAtUtc = nowUtc.AddDays(_expiryDays);

            existing.RevokedAtUtc = nowUtc;
            existing.ReplacedByTokenHash = newTokenHash;

            doc.Tokens.Add(new StoredRefreshTokenRecord
            {
                TokenHash = newTokenHash,
                UserId = existing.UserId,
                CreatedAtUtc = nowUtc,
                ExpiresAtUtc = newExpiresAtUtc
            });

            await SaveUnlockedAsync(doc, cancellationToken);

            return new RefreshTokenRotationResult(
                Succeeded: true,
                UserId: existing.UserId,
                NewToken: newRawToken,
                NewExpiresAtUtc: newExpiresAtUtc);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task RevokeAsync(string rawRefreshToken, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            return;
        }

        var tokenHash = ComputeSha256Hex(rawRefreshToken.Trim());
        var nowUtc = DateTime.UtcNow;

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var target = doc.Tokens.FirstOrDefault(t =>
                string.Equals(t.TokenHash, tokenHash, StringComparison.Ordinal));

            if (target is not null && target.RevokedAtUtc is null)
            {
                target.RevokedAtUtc = nowUtc;
                PruneStaleUnlocked(doc, nowUtc);
                await SaveUnlockedAsync(doc, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task RevokeAllForUserAsync(int userId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var doc = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var changed = false;
            foreach (var token in doc.Tokens.Where(t => t.UserId == userId && t.RevokedAtUtc is null))
            {
                token.RevokedAtUtc = nowUtc;
                changed = true;
            }

            if (changed)
            {
                PruneStaleUnlocked(doc, nowUtc);
                await SaveUnlockedAsync(doc, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<RefreshTokenDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var fresh = new RefreshTokenDocument();
            await SaveUnlockedAsync(fresh, ct);
            return fresh;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            if (string.IsNullOrWhiteSpace(json))
            {
                var fresh = new RefreshTokenDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            var parsed = JsonSerializer.Deserialize<RefreshTokenDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fresh = new RefreshTokenDocument();
                await SaveUnlockedAsync(fresh, ct);
                return fresh;
            }

            parsed.Tokens ??= [];
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc {Path}, khởi tạo kho Refresh Token mới.", _filePath);
            return new RefreshTokenDocument();
        }
    }

    private async Task SaveUnlockedAsync(RefreshTokenDocument document, CancellationToken ct)
    {
        var dir = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static void PruneStaleUnlocked(RefreshTokenDocument doc, DateTime nowUtc)
    {
        var cutoff = nowUtc.AddDays(-1);
        doc.Tokens.RemoveAll(t =>
            t.ExpiresAtUtc <= cutoff ||
            (t.RevokedAtUtc is not null && t.RevokedAtUtc.Value <= cutoff));
    }

    private static string GenerateOpaqueToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(64);
        return Convert.ToBase64String(bytes)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
    }

    private static string ComputeSha256Hex(string input)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(hash);
    }

    private sealed class RefreshTokenDocument
    {
        public List<StoredRefreshTokenRecord> Tokens { get; set; } = [];
    }

    private sealed class StoredRefreshTokenRecord
    {
        public string TokenHash { get; set; } = string.Empty;
        public int UserId { get; set; }
        public DateTime CreatedAtUtc { get; set; }
        public DateTime ExpiresAtUtc { get; set; }
        public DateTime? RevokedAtUtc { get; set; }
        public string? ReplacedByTokenHash { get; set; }
    }
}
