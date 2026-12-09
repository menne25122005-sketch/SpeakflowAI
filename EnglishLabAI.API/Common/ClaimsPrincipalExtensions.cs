using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace EnglishLabAI.Common;

public static class ClaimsPrincipalExtensions
{
    public static int? TryGetUserId(this ClaimsPrincipal? principal)
    {
        var raw = principal?.FindFirstValue(ClaimTypes.NameIdentifier)
                  ?? principal?.FindFirstValue(JwtRegisteredClaimNames.Sub);

        return int.TryParse(raw, out var userId) ? userId : null;
    }

    public static int GetRequiredUserId(this ClaimsPrincipal principal)
    {
        return principal.TryGetUserId()
               ?? throw new UnauthorizedAccessException("Không xác định được danh tính người dùng từ token.");
    }
}
