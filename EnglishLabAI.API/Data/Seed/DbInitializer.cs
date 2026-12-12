using EnglishLabAI.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Data.Seed;

public static class DbInitializer
{
    public const string DefaultAdminEmail = "admin@englishlab.com";
    public const string DefaultAdminPassword = "12345678";
    public const string DefaultAdminFullName = "Quản trị viên SpeakFlow AI";

    /// <summary>
    /// Khởi tạo tài khoản Admin mặc định (idempotent — chỉ tạo nếu chưa tồn tại).
    /// Mật khẩu được băm bằng PBKDF2 (PasswordHasher&lt;User&gt;), không lưu văn bản thuần (NFR-01).
    /// </summary>
    public static async Task SeedAsync(IServiceProvider serviceProvider)
    {
        using var scope = serviceProvider.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DbInitializer");

        var adminEmail = (configuration["SeedAdmin:Email"] ?? DefaultAdminEmail).Trim().ToLowerInvariant();
        var adminPassword = configuration["SeedAdmin:Password"] ?? DefaultAdminPassword;
        var adminFullName = configuration["SeedAdmin:FullName"] ?? DefaultAdminFullName;

        var existingAdmin = await dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email == adminEmail);

        if (existingAdmin is not null)
        {
            return;
        }

        var admin = new User
        {
            FullName = adminFullName,
            Email = adminEmail,
            Role = "Admin",
            Status = "Active",
            CreatedAt = DateTime.UtcNow
        };
        admin.PasswordHash = passwordHasher.HashPassword(admin, adminPassword);

        dbContext.Users.Add(admin);
        await dbContext.SaveChangesAsync();

        logger.LogInformation("Đã khởi tạo tài khoản Admin mặc định: {Email}", adminEmail);
    }
}
