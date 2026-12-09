using EnglishLabAI.DTOs.Auth;

namespace EnglishLabAI.Services.Interfaces;

public interface IJwtTokenService
{
    AuthTokenResponse GenerateToken(AuthUserDto user);
}
