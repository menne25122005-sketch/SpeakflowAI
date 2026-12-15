using EnglishLabAI.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Data.Seed;

public static class DbInitializer
{
    public const string DefaultAdminEmail = "admin@englishlab.com";
    public const string DefaultAdminPassword = "12345678";
    public const string DefaultAdminFullName = "Quản trị viên English Lab AI";

    /// <summary>
    /// Khởi tạo dữ liệu mặc định (idempotent — chỉ tạo những mục chưa tồn tại):
    /// 1. Tài khoản Admin mặc định (mật khẩu băm PBKDF2 theo NFR-01).
    /// 2. Bộ danh mục và danh mục chi tiết chuẩn (bao gồm Chương trình học: Ôn TOEIC, IELTS 5.5 – 7.5...).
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
        var existingCodes = (await dbContext.Categories
            .AsNoTracking()
            .Select(c => c.Code)
            .ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var now = DateTime.UtcNow;

        var defaultCategories = new List<Category>
        {
            new()
            {
                Code = "COURSE_PROGRAM",
                Name = "Chương trình học",
                Description = "Các chương trình đào tạo chính (Ôn TOEIC, IELTS 5.5 – 7.5, Giao tiếp thực chiến...) chứa các khóa học liên quan.",
                SortOrder = 1,
                IsActive = true,
                CreatedAt = now,
                Details =
                [
                    new CategoryDetail
                    {
                        Code = "ON_TOEIC",
                        Name = "Ôn TOEIC",
                        Value = "TOEIC",
                        Description = "Chương trình ôn luyện TOEIC Listening & Reading theo mục tiêu điểm số.",
                        SortOrder = 1,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "IELTS_55_75",
                        Name = "IELTS 5.5 – 7.5",
                        Value = "IELTS 5.5 - 7.5",
                        Description = "Chương trình luyện thi IELTS học thuật nâng band 5.5 lên 7.5+.",
                        SortOrder = 2,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "GIAO_TIEP",
                        Name = "Giao tiếp thực chiến",
                        Value = "Communication",
                        Description = "Lộ trình luyện phản xạ nghe nói tiếng Anh trong công việc và đời sống.",
                        SortOrder = 3,
                        IsActive = true,
                        CreatedAt = now
                    },
                    new CategoryDetail
                    {
                        Code = "NEN_TANG",
                        Name = "Tiếng Anh nền tảng",
                        Value = "Foundation",
                        Description = "Chương trình xây dựng gốc phát âm, từ vựng và ngữ pháp cơ bản.",
                        SortOrder = 4,
                        IsActive = true,
                        CreatedAt = now
                    }
                ]
            },
            new()
            {
                Code = "COURSE_LEVEL",
                Name = "Trình độ khóa học",
                Description = "Phân bậc trình độ đầu vào của khóa học tiếng Anh.",
                SortOrder = 2,
                IsActive = true,
                CreatedAt = now,
                Details =
                [
                    new CategoryDetail
                    {
                        Code = "BEGINNER",
                        Name = "Cơ bản (Beginner)",
                        Value = "Beginner",
                        Description = "Dành cho người mất gốc hoặc mới bắt đầu.",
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
                    }
                ]
            },
            new()
            {
                Code = "QUESTION_TOPIC",
                Name = "Chủ đề ngân hàng câu hỏi",
                Description = "Nhóm kiến thức phân loại câu hỏi trắc nghiệm và sinh câu hỏi AI Gemini.",
                SortOrder = 3,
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
                SortOrder = 4,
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

        var missing = defaultCategories
            .Where(c => !existingCodes.Contains(c.Code))
            .ToList();

        if (missing.Count == 0)
        {
            return;
        }

        dbContext.Categories.AddRange(missing);
        await dbContext.SaveChangesAsync();

        logger.LogInformation("Đã khởi tạo thêm {Count} nhóm danh mục mặc định.", missing.Count);
    }
}
