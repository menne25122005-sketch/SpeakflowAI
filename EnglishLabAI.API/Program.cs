using System.Security.Claims;
using System.Text;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.Data.Seed;
using EnglishLabAI.Entities;
using EnglishLabAI.Hubs;
using EnglishLabAI.Middleware;
using EnglishLabAI.Options;
using EnglishLabAI.Services.Implementations;
using EnglishLabAI.Services.Interfaces;
using EnglishLabAI.Services.Transactions;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

// Nạp biến môi trường từ file .env cục bộ (nếu tồn tại) — không ghi đè biến môi trường của hệ thống/Render
LoadDotEnvIfExists(Path.Combine(Directory.GetCurrentDirectory(), ".env"));
LoadDotEnvIfExists(Path.Combine(Directory.GetCurrentDirectory(), "..", ".env"));

var builder = WebApplication.CreateBuilder(args);

const string FrontendCorsPolicy = "FrontendCors";
const string AccessTokenCookieName = "EnglishLabAI.AccessToken";
const long MaxUploadRequestBytes = 210L * 1024 * 1024; // 200 MB MP4 + multipart overhead

// Giới hạn dung lượng tải lên cho Video MP4 cục bộ, ảnh đại diện và tài liệu
builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = MaxUploadRequestBytes;
});
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = MaxUploadRequestBytes;
});

// Add services to the container.
builder.Services.AddControllers();
builder.Services.AddSignalR();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

// Đăng ký ApplicationDbContext kết nối PostgreSQL (EnglishLabAIDB).
// Theo thiết kế v2.0 Final (C3): KHÔNG bật EnableRetryOnFailure() toàn cục để tương thích
// với Database Transaction thủ công và cơ chế Retry tập trung trong ITransactionExecutor.
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Không tìm thấy chuỗi kết nối 'DefaultConnection' trong cấu hình.");

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(connectionString));

// Đăng ký hạ tầng dùng chung & Service nghiệp vụ
builder.Services.AddMemoryCache();
builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection(EmailOptions.SectionName));
builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection(EmailSettings.SectionName));
builder.Services.AddSingleton<ICertificateTemplateStore, JsonCertificateTemplateStore>();
builder.Services.AddSingleton<ICourseGradingConfigStore, JsonCourseGradingConfigStore>();
builder.Services.AddSingleton<ICertificateNumberStore, JsonCertificateNumberStore>();
builder.Services.AddSingleton<IEmailTemplateStore, JsonEmailTemplateStore>();
builder.Services.AddSingleton<IAdminNotificationReadStore, JsonAdminNotificationReadStore>();
builder.Services.AddSingleton<ICourseAnnouncementStore, JsonCourseAnnouncementStore>();
builder.Services.AddSingleton<ISupportTicketStore, JsonSupportTicketStore>();
builder.Services.AddSingleton<ICourseReviewStore, JsonCourseReviewStore>();
builder.Services.AddSingleton<ICourseDiscussionStore, JsonCourseDiscussionStore>();
builder.Services.AddSingleton<IVoucherStore, JsonVoucherStore>();
builder.Services.AddSingleton<IRefundRequestStore, JsonRefundRequestStore>();
builder.Services.AddSingleton<IRefreshTokenService, RefreshTokenService>();
builder.Services.AddSingleton<IRealtimeNotificationService, SignalRNotificationService>();
builder.Services.AddScoped<IEmailService, MailKitEmailService>();
builder.Services.AddScoped<IAdminNotificationService, AdminNotificationService>();
builder.Services.AddScoped<IAdminCourseEnrollmentService, AdminCourseEnrollmentService>();
builder.Services.AddScoped<ISupportAssistantService, SupportAssistantService>();
builder.Services.AddScoped<ISupportTicketService, SupportTicketService>();
builder.Services.AddScoped<ICourseReviewService, CourseReviewService>();
builder.Services.AddScoped<ICourseDiscussionService, CourseDiscussionService>();
builder.Services.AddScoped<IVoucherService, VoucherService>();
builder.Services.AddScoped<IRefundService, RefundService>();
builder.Services.AddScoped<ITransactionExecutor, TransactionExecutor>();
builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddScoped<IAuditLogService, AuditLogService>();
builder.Services.AddScoped<IFileStorageService, LocalFileStorageService>();
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICourseService, CourseService>();
builder.Services.AddScoped<ILearningProgressService, LearningProgressService>();

// Cấu hình Google Gemini API & Phân hệ Ngân hàng câu hỏi / Bài kiểm tra (M6.1)
builder.Services.Configure<GeminiAIOptions>(builder.Configuration.GetSection(GeminiAIOptions.SectionName));
builder.Services.AddHttpClient(GeminiAIService.HttpClientName);
builder.Services.AddSingleton<IExamSessionConfigService, ExamSessionConfigService>();
builder.Services.AddScoped<IGeminiAIService, GeminiAIService>();
builder.Services.AddScoped<IQuestionBankService, QuestionBankService>();
builder.Services.AddScoped<IQuizService, QuizService>();
builder.Services.AddScoped<IStudentExamService, StudentExamService>();
builder.Services.AddScoped<IAcademicEvaluationService, AcademicEvaluationService>();

// Phân hệ Đơn hàng, Thanh toán Sandbox & Cấp chứng chỉ hoàn thành (M6.2)
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<ICertificateService, CertificateService>();

// Phân hệ Quản lý Danh mục & Danh mục chi tiết
builder.Services.AddScoped<ICategoryService, CategoryService>();

// Cấu hình CORS cho Next.js Frontend (hỗ trợ cả mảng Cors:AllowedOrigins:0 lẫn chuỗi ngăn cách dấu phẩy, tự bỏ dấu '/' cuối)
var corsSection = builder.Configuration.GetSection("Cors:AllowedOrigins");
var rawOrigins = corsSection.Get<string[]>() ?? [];
if (rawOrigins.Length == 0 && !string.IsNullOrWhiteSpace(corsSection.Value))
{
    rawOrigins = corsSection.Value.Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
}

var allowedOrigins = rawOrigins
    .Select(origin => origin.Trim().TrimEnd('/'))
    .Where(origin => !string.IsNullOrWhiteSpace(origin))
    .Append("http://localhost:3000")
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCorsPolicy, policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
    });
});

// Cấu hình JWT Bearer Authentication & kiểm tra trạng thái tài khoản tức thì (FR-ACC-04, NFR-01, NFR-02)
var jwtSecretKey = builder.Configuration["Jwt:SecretKey"];
var jwtIssuer = builder.Configuration["Jwt:Issuer"];
var jwtAudience = builder.Configuration["Jwt:Audience"];

if (!EF.IsDesignTime)
{
    if (string.IsNullOrWhiteSpace(jwtSecretKey) || Encoding.UTF8.GetByteCount(jwtSecretKey) < 32)
    {
        throw new InvalidOperationException(
            "Chưa cấu hình 'Jwt:SecretKey' hợp lệ (tối thiểu 32 byte trong User Secrets hoặc biến môi trường).");
    }

    if (string.IsNullOrWhiteSpace(jwtIssuer) || string.IsNullOrWhiteSpace(jwtAudience))
    {
        throw new InvalidOperationException("Chưa cấu hình 'Jwt:Issuer' hoặc 'Jwt:Audience'.");
    }
}

var problemJsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.SaveToken = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwtIssuer,
        ValidateAudience = true,
        ValidAudience = jwtAudience,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = !string.IsNullOrWhiteSpace(jwtSecretKey)
            ? new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecretKey))
            : null,
        ValidateLifetime = true,
        ClockSkew = TimeSpan.FromMinutes(1),
        NameClaimType = ClaimTypes.Name,
        RoleClaimType = ClaimTypes.Role
    };

    options.Events = new JwtBearerEvents
    {
        // Hỗ trợ Authorization: Bearer <token>, query ?access_token= cho SignalR WebSocket (/hubs/notifications), và HttpOnly Cookie (Next.js)
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrWhiteSpace(accessToken) &&
                path.StartsWithSegments(NotificationHub.HubRoute))
            {
                context.Token = accessToken;
                return Task.CompletedTask;
            }

            var authHeader = context.Request.Headers.Authorization.ToString();
            if (string.IsNullOrWhiteSpace(authHeader) &&
                context.Request.Cookies.TryGetValue(AccessTokenCookieName, out var cookieToken) &&
                !string.IsNullOrWhiteSpace(cookieToken))
            {
                context.Token = cookieToken;
            }

            return Task.CompletedTask;
        },

        // Kiểm tra tài khoản còn Active trong PostgreSQL ở mọi request (hiệu lực khóa tài khoản tức thì FR-ACC-04)
        OnTokenValidated = async context =>
        {
            var userId = context.Principal.TryGetUserId();
            if (userId is null)
            {
                context.Fail("Token không chứa định danh người dùng hợp lệ.");
                return;
            }

            var authService = context.HttpContext.RequestServices.GetRequiredService<IAuthService>();
            var isActive = await authService.IsUserActiveAsync(userId.Value, context.HttpContext.RequestAborted);
            if (!isActive)
            {
                context.Fail("Tài khoản của bạn đã bị khóa hoặc không còn hoạt động.");
            }
        },

        // Chuẩn hóa phản hồi 401 dạng JSON ProblemDetails (không redirect 302)
        OnChallenge = async context =>
        {
            context.HandleResponse();
            if (context.Response.HasStarted)
            {
                return;
            }

            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            context.Response.ContentType = "application/problem+json; charset=utf-8";

            var detail = !string.IsNullOrWhiteSpace(context.AuthenticateFailure?.Message)
                ? context.AuthenticateFailure.Message
                : "Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn.";

            var problem = new ProblemDetails
            {
                Status = StatusCodes.Status401Unauthorized,
                Title = "Chưa xác thực",
                Detail = detail,
                Instance = context.Request.Path
            };
            problem.Extensions["traceId"] = context.HttpContext.TraceIdentifier;

            await context.Response.WriteAsync(JsonSerializer.Serialize(problem, problemJsonOptions));
        },

        // Chuẩn hóa phản hồi 403 dạng JSON ProblemDetails
        OnForbidden = async context =>
        {
            if (context.Response.HasStarted)
            {
                return;
            }

            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            context.Response.ContentType = "application/problem+json; charset=utf-8";

            var problem = new ProblemDetails
            {
                Status = StatusCodes.Status403Forbidden,
                Title = "Không có quyền truy cập",
                Detail = "Tài khoản của bạn không có quyền thực hiện thao tác này.",
                Instance = context.Request.Path
            };
            problem.Extensions["traceId"] = context.HttpContext.TraceIdentifier;

            await context.Response.WriteAsync(JsonSerializer.Serialize(problem, problemJsonOptions));
        }
    };
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

builder.Services.AddAuthorization();

var app = builder.Build();

// Tự động áp dụng EF Core Migrations mỗi lần khởi động/deploy (mặc định bật, có thể tắt bằng Database:AutoMigrate=false)
if (!EF.IsDesignTime && app.Configuration.GetValue("Database:AutoMigrate", true))
{
    using var scope = app.Services.CreateScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    var migrationLogger = scope.ServiceProvider
        .GetRequiredService<ILoggerFactory>()
        .CreateLogger("DatabaseMigration");

    try
    {
        migrationLogger.LogInformation("Đang kiểm tra và áp dụng EF Core Migrations cho PostgreSQL...");
        await dbContext.Database.MigrateAsync();
        migrationLogger.LogInformation("Hoàn tất áp dụng EF Core Migrations.");
    }
    catch (Exception ex)
    {
        migrationLogger.LogCritical(ex, "Áp dụng EF Core Migrations thất bại khi khởi động ứng dụng.");
        throw;
    }
}

// Khởi tạo tài khoản Admin mặc định (idempotent — chỉ tạo nếu chưa tồn tại)
if (!EF.IsDesignTime && app.Configuration.GetValue("Database:SeedDefaultAdmin", true))
{
    await DbInitializer.SeedAsync(app.Services);
}

app.UseForwardedHeaders();
app.UseMiddleware<GlobalExceptionMiddleware>();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

// Phục vụ tệp tĩnh tải lên trong wwwroot/uploads/ (hỗ trợ HTTP Range cho video MP4)
app.UseStaticFiles();

app.UseRouting();

app.UseCors(FrontendCorsPolicy);

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapControllers();
app.MapHub<NotificationHub>(NotificationHub.HubRoute);

await app.RunAsync();

static void LoadDotEnvIfExists(string filePath)
{
    if (!File.Exists(filePath)) return;

    foreach (var rawLine in File.ReadAllLines(filePath))
    {
        var line = rawLine.Trim();
        if (string.IsNullOrEmpty(line) || line.StartsWith('#')) continue;

        var eqIndex = line.IndexOf('=');
        if (eqIndex <= 0) continue;

        var key = line[..eqIndex].Trim();
        var value = line[(eqIndex + 1)..].Trim();

        if (value.Length >= 2 &&
            ((value.StartsWith('"') && value.EndsWith('"')) ||
             (value.StartsWith('\'') && value.EndsWith('\''))))
        {
            value = value[1..^1];
        }

        // Không ghi đè biến môi trường đã được thiết lập ở OS / Render
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
        {
            Environment.SetEnvironmentVariable(key, value);
        }
    }
}
