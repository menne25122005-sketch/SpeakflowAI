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
    /// Khởi tạo dữ liệu mặc định (idempotent — chỉ tạo nếu chưa tồn tại):
    /// 1. Tài khoản Admin mặc định (mật khẩu băm PBKDF2 theo NFR-01).
    /// 2. Bộ danh mục và danh mục chi tiết chuẩn cho hệ thống LMS.
    /// </summary>
    public static async Task SeedAsync(IServiceProvider serviceProvider)
    {
        using var scope = serviceProvider.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DbInitializer");

        await SeedDefaultAdminAsync(dbContext, passwordHasher, configuration, logger);
        await SeedDefaultCategoriesAsync(dbContext, logger);
    }

    private static async Task SeedDefaultAdminAsync(
        ApplicationDbContext dbContext,
        IPasswordHasher<User> passwordHasher,
        IConfiguration configuration,
        ILogger logger)
    {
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

    private static async Task SeedDefaultCategoriesAsync(
        ApplicationDbContext dbContext,
        ILogger logger)
    {
        if (await dbContext.Categories.AsNoTracking().AnyAsync())
        {
            return;
        }

        var now = DateTime.UtcNow;

        var categories = new List<Category>
        {
            new()
            {
                Code = "COURSE_LEVEL",
                Name = "Trình độ & Lộ trình khóa học",
                Description = "Phân loại các nhóm trình độ và chương trình đào tạo tiếng Anh trên hệ thống LMS.",
                SortOrder = 1,
                IsActive = true,
                CreatedAt = now,
                Details =
                [
                    new CategoryDetail
                    {
                        Code = "BEGINNER",
                        Name = "Cơ bản (Beginner)",
                        Value = "Beginner",
                        Description = "Dành cho người mất gốc hoặc mới bắt đầu xây dựng nền tảng tiếng Anh.",
                        SortOrder = 1,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "INTERMEDIATE",
                        Name = "Trung cấp (Intermediate)",
                        Value = "Intermediate",
                        Description = "Mở rộng vốn từ, phản xạ giao tiếp và ngữ pháp ứng dụng.",
                        SortOrder = 2,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "ADVANCED",
                        Name = "Nâng cao (Advanced)",
                        Value = "Advanced",
                        Description = "Hoàn thiện tư duy học thuật, thuyết trình và tiếng Anh chuyên sâu.",
                        SortOrder = 3,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "COMMUNICATION",
                        Name = "Giao tiếp thực chiến",
                        Value = "Communication",
                        Description = "Lộ trình luyện nghe nói và phản xạ trong công việc, đời sống.",
                        SortOrder = 4,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "TOEIC",
                        Name = "Luyện thi TOEIC",
                        Value = "TOEIC",
                        Description = "Ôn tập chiến lược và đề chuẩn TOEIC Listening & Reading.",
                        SortOrder = 5,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "IELTS",
                        Name = "Luyện thi IELTS",
                        Value = "IELTS",
                        Description = "Chương trình luyện thi IELTS học thuật theo mục tiêu band điểm.",
                        SortOrder = 6,
                        IsActive = true,
                        CreatedAt = now
                    }
                ]
            },
            new()
            {
                Code = "QUESTION_TOPIC",
                Name = "Chủ đề ngân hàng câu hỏi",
                Description = "Nhóm kiến thức phân loại câu hỏi trắc nghiệm và sinh câu hỏi AI Gemini.",
                SortOrder = 2,
                IsActive = true,
                CreatedAt = now,
                Details =
                [
                    new CategoryDetail
                    {
                        Code = "VOCABULARY",
                        Name = "Từ vựng (Vocabulary)",
                        Value = "Vocabulary",
                        Description = "Câu hỏi về nghĩa từ, cụm từ, collocation và từ vựng theo ngữ cảnh.",
                        SortOrder = 1,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "GRAMMAR",
                        Name = "Ngữ pháp (Grammar)",
                        Value = "Grammar",
                        Description = "Câu hỏi về cấu trúc câu, thì động từ, mệnh đề và sửa lỗi ngữ pháp.",
                        SortOrder = 2,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "READING",
                        Name = "Đọc hiểu (Reading)",
                        Value = "Reading",
                        Description = "Câu hỏi phân tích đoạn văn, tìm ý chính và suy luận nội dung.",
                        SortOrder = 3,
                        IsActive = true,
                        CreatedAt = now
                    }
                ]
            },
            new()
            {
                Code = "QUESTION_DIFFICULTY",
                Name = "Mức độ câu hỏi",
                Description = "Thang phân bậc độ khó cho câu hỏi trong ngân hàng và đề kiểm tra.",
                SortOrder = 3,
                IsActive = true,
                CreatedAt = now,
                Details =
                [
                    new CategoryDetail
                    {
                        Code = "EASY",
                        Name = "Dễ (Easy)",
                        Value = "Easy",
                        Description = "Mức độ nhận biết, kiểm tra kiến thức cơ bản.",
                        SortOrder = 1,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "MEDIUM",
                        Name = "Trung bình (Medium)",
                        Value = "Medium",
                        Description = "Mức độ thông hiểu và vận dụng trong ngữ cảnh.",
                        SortOrder = 2,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "HARD",
                        Name = "Khó (Hard)",
                        Value = "Hard",
                        Description = "Mức độ vận dụng cao, phân loại năng lực học viên.",
                        SortOrder = 3,
                        IsActive = true,
                        CreatedAt = now
                    }
                ]
            }
        };

        dbContext.Categories.AddRange(categories);
        await dbContext.SaveChangesAsync();

        logger.LogInformation("Đã khởi tạo {Count} danh mục mặc định cùng danh mục chi tiết.", categories.Count);
    }
}
