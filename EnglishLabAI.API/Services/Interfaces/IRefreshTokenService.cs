namespace EnglishLabAI.Services.Interfaces;

public sealed record IssuedRefreshToken(
    string Token,
    DateTime ExpiresAtUtc);

public sealed record RefreshTokenRotationResult(
    bool Succeeded,
    int UserId = 0,
    string? NewToken = null,
    DateTime NewExpiresAtUtc = default,
    string? ErrorMessage = null);

public interface IRefreshTokenService
{
    Task<IssuedRefreshToken> IssueAsync(int userId, CancellationToken cancellationToken = default);

    Task<RefreshTokenRotationResult> RotateAsync(
        string rawRefreshToken,
        CancellationToken cancellationToken = default);

    Task RevokeAsync(string rawRefreshToken, CancellationToken cancellationToken = default);

    Task RevokeAllForUserAsync(int userId, CancellationToken cancellationToken = default);
}
