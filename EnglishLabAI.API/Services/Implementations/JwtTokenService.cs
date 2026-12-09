using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using EnglishLabAI.DTOs.Auth;
using EnglishLabAI.Services.Interfaces;
using Microsoft.IdentityModel.Tokens;

namespace EnglishLabAI.Services.Implementations;

public class JwtTokenService : IJwtTokenService
{
    private const int MinimumSecretKeyBytes = 32;
    private const int DefaultExpiryMinutes = 120;

    private readonly IConfiguration _configuration;

    public JwtTokenService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public AuthTokenResponse GenerateToken(AuthUserDto user)
    {
        ArgumentNullException.ThrowIfNull(user);

        var secretKey = _configuration["Jwt:SecretKey"];
        if (string.IsNullOrWhiteSpace(secretKey) || Encoding.UTF8.GetByteCount(secretKey) < MinimumSecretKeyBytes)
        {
            throw new InvalidOperationException(
                "Chưa cấu hình 'Jwt:SecretKey' hợp lệ (yêu cầu tối thiểu 32 byte trong User Secrets hoặc biến môi trường).");
        }

        var issuer = _configuration["Jwt:Issuer"];
        if (string.IsNullOrWhiteSpace(issuer))
        {
            throw new InvalidOperationException("Chưa cấu hình 'Jwt:Issuer'.");
        }

        var audience = _configuration["Jwt:Audience"];
        if (string.IsNullOrWhiteSpace(audience))
        {
            throw new InvalidOperationException("Chưa cấu hình 'Jwt:Audience'.");
        }

        var expiryMinutes = _configuration.GetValue<int?>("Jwt:ExpiryMinutes") ?? DefaultExpiryMinutes;
        if (expiryMinutes <= 0)
        {
            expiryMinutes = DefaultExpiryMinutes;
        }

        var nowUtc = DateTime.UtcNow;
        var expiresAtUtc = nowUtc.AddMinutes(expiryMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.UserId.ToString()),
            new(ClaimTypes.NameIdentifier, user.UserId.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(ClaimTypes.Name, user.FullName),
            new("fullName", user.FullName),
            new(ClaimTypes.Role, user.Role),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var tokenDescriptor = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: nowUtc,
            expires: expiresAtUtc,
            signingCredentials: credentials);

        var tokenString = new JwtSecurityTokenHandler().WriteToken(tokenDescriptor);

        return new AuthTokenResponse
        {
            AccessToken = tokenString,
            TokenType = "Bearer",
            ExpiresAtUtc = expiresAtUtc,
            User = user
        };
    }
}
