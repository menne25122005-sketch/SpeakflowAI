# KẾ HOẠCH KHẢO SÁT VÀ CHUYỂN ĐỔI KIẾN TRÚC ENGLISHLABAI

- **Dự án:** EnglishLabAI
- **Đề tài KLTN:** *"Xây dựng nền tảng quản lý học tập trực tuyến và phân phối khóa học tiếng Anh qua video, ứng dụng AI hỗ trợ kiểm tra đánh giá"*
- **Workspace:** `E:\Projects\EnglishLab-AI`
- **Tài liệu thiết kế CSDL căn cứ cao nhất:** `docs/phase2_design_document.md` (v2.0 – Final)
- **Kiến trúc chuyển đổi:** Từ **ASP.NET Core MVC (Monolith Razor Views)** sang **Frontend – Backend tách biệt**:
  - **Backend:** ASP.NET Core Web API (`.NET 10 LTS`, C#, EF Core 10, SQL Server) — `EnglishLabAI.API`
  - **Frontend:** Next.js (App Router) + TypeScript — `EnglishLabAI.Web`
  - **Tài liệu:** `docs`
- **Trạng thái bước này:** Chỉ khảo sát và lập kế hoạch — **không sửa/xóa/di chuyển bất kỳ mã nguồn nào**.

---

## 1. Cấu trúc thực tế hiện tại

### 1.1. Môi trường công cụ đã xác minh trên máy
| Thành phần | Phiên bản thực tế | Ghi chú |
|---|---|---|
| `.NET SDK` | `10.0.101` | Ghim tại `E:\Projects\EnglishLab-AI\global.json` (`rollForward: latestPatch`) |
| `dotnet-ef` | `10.0.15` | Đã cài và hoạt động với `ApplicationDbContext` |
| `Node.js` / `npm` | `v24.19.0` / `11.17.0` | Đã sẵn sàng khởi tạo Next.js + TypeScript |
| `SQL Server` | `.\SQLEXPRESS` (SQL Server 2022) | CSDL `EnglishLabAIDB` đã được tạo và khớp thiết kế v2.0 Final |
| Solution file (`.sln` / `.slnx`) | **Chưa có** | Cần tạo ở bước triển khai mới |

### 1.2. Hiện trạng thực tế của workspace `E:\Projects\EnglishLab-AI`

> **Lưu ý quan trọng từ kết quả khảo sát thực tế:** Ngoài 18 Entity Classes đã hoàn thành ở Bước 3.2.1, thư mục `EnglishLabAI/` hiện đã có sẵn đầy đủ **18 Fluent API Configurations, `ApplicationDbContext`, `DbInitializer`, Migration `InitialCreate` (đã áp dụng lên SQL Server `EnglishLabAIDB`), hạ tầng `Services/Transactions` (khóa 5 bậc + retry), và các Service nghiệp vụ Giai đoạn 3–4**. Toàn bộ phần lõi CSDL và phần lớn tầng dịch vụ này đều có thể tái sử dụng trực tiếp sang `EnglishLabAI.API` mà không phải viết lại.

```text
E:\Projects\EnglishLab-AI\
├── global.json                                 (Ghim .NET SDK 10.0.101)
├── docs\
│   ├── phase2_design_document.md               (Tài liệu thiết kế v2.0 Final - bất biến)
│   ├── erd_18_tables_v2_0.png                  (Sơ đồ ERD 18 bảng v2.0)
│   └── phase2_v1_9_final_audit_report.md       (Báo cáo thẩm định v1.9)
└── EnglishLabAI\                               (Dự án ASP.NET Core MVC hiện tại - net10.0)
    ├── EnglishLabAI.csproj                     (EF Core Design 10.0.15, SqlServer 10.0.15)
    ├── Program.cs                              (MVC + Cookie Auth + DI + Upload 210MB + StaticFiles)
    ├── appsettings.json                        (Logging, AllowedHosts)
    ├── appsettings.Development.json            (ConnectionStrings:DefaultConnection -> .\SQLEXPRESS / EnglishLabAIDB)
    ├── Properties\launchSettings.json          (http://localhost:5129, https://localhost:7011)
    ├── Entities\                               (18 Entity Classes - 183 thuộc tính, ns: EnglishLabAI.Entities)
    ├── Data\
    │   ├── ApplicationDbContext.cs             (18 DbSet, ApplyConfigurationsFromAssembly)
    │   ├── Configurations\                     (18 file IEntityTypeConfiguration<T>)
    │   ├── Migrations\                         (20261207033803_InitialCreate + ModelSnapshot)
    │   └── Seed\DbInitializer.cs               (Seed Admin PBKDF2 idempotent)
    ├── Services\
    │   ├── Transactions\                       (ITransactionExecutor, TransactionExecutor, RowLockHelper, StaleLockRetryException)
    │   ├── Interfaces\                         (IAuditLogService, IAuthService, IFileStorageService, ICourseService, ILearningProgressService)
    │   └── Implementations\                    (AuditLogService, AuthService, LocalFileStorageService, CourseService, LearningProgressService)
    ├── Models\                                 (ErrorViewModel + MVC ViewModels cho Account, Courses)
    ├── Controllers\                            (MVC Controllers: Home, Account, Courses, Learning)
    ├── Views\                                  (Razor Views công khai & học viên)
    ├── Areas\Admin\                            (MVC Controllers, Admin ViewModels, Admin Razor Views)
    └── wwwroot\                                (Bootstrap/jQuery, site.css/js, uploads\videos & uploads\resources)
```

### 1.3. Kiểm tra chi tiết 18 Entity Classes hiện có
Tất cả 18 file nằm trong `EnglishLabAI\Entities\`, sử dụng chung namespace `EnglishLabAI.Entities`, ánh xạ đầy đủ 18 bảng / 183 cột theo `docs/phase2_design_document.md` v2.0 Final:

| STT | File Entity | Tên Class | Namespace hiện tại |
|---:|---|---|---|
| 1 | `AIQuestionDraft.cs` | `AIQuestionDraft` | `EnglishLabAI.Entities` |
| 2 | `AIRequestLog.cs` | `AIRequestLog` | `EnglishLabAI.Entities` |
| 3 | `AttemptAnswer.cs` | `AttemptAnswer` | `EnglishLabAI.Entities` |
| 4 | `AuditLog.cs` | `AuditLog` | `EnglishLabAI.Entities` |
| 5 | `Certificate.cs` | `Certificate` | `EnglishLabAI.Entities` |
| 6 | `Course.cs` | `Course` | `EnglishLabAI.Entities` |
| 7 | `CourseSection.cs` | `CourseSection` | `EnglishLabAI.Entities` |
| 8 | `Enrollment.cs` | `Enrollment` | `EnglishLabAI.Entities` |
| 9 | `LearningProgress.cs` | `LearningProgress` | `EnglishLabAI.Entities` |
| 10 | `Lesson.cs` | `Lesson` | `EnglishLabAI.Entities` |
| 11 | `LessonResource.cs` | `LessonResource` | `EnglishLabAI.Entities` |
| 12 | `Order.cs` | `Order` | `EnglishLabAI.Entities` |
| 13 | `PaymentTransaction.cs` | `PaymentTransaction` | `EnglishLabAI.Entities` |
| 14 | `Question.cs` | `Question` | `EnglishLabAI.Entities` |
| 15 | `Quiz.cs` | `Quiz` | `EnglishLabAI.Entities` |
| 16 | `QuizAttempt.cs` | `QuizAttempt` | `EnglishLabAI.Entities` |
| 17 | `QuizQuestion.cs` | `QuizQuestion` | `EnglishLabAI.Entities` |
| 18 | `User.cs` | `User` | `EnglishLabAI.Entities` |

### 1.4. Kiểm tra các file cấu hình hiện tại
- **`EnglishLabAI.csproj`**: `Sdk="Microsoft.NET.Sdk.Web"`, `TargetFramework = net10.0`, `Nullable = enable`, `ImplicitUsings = enable`. Đã cài `Microsoft.EntityFrameworkCore.Design` (`10.0.15`) và `Microsoft.EntityFrameworkCore.SqlServer` (`10.0.15`).
- **`Program.cs`**: Đang gọi `AddControllersWithViews()`, `MapStaticAssets()`, `MapControllerRoute` (areas + default), dùng Cookie Authentication có `LoginPath = "/Account/Login"` (trả redirect `302` thay vì `401/403` chuẩn API). Đã có sẵn cấu hình Kestrel/FormOptions `210 MB`, `UseStaticFiles()`, `DbInitializer.SeedAsync` kèm guard `!EF.IsDesignTime`, và không bật `EnableRetryOnFailure()` toàn cục (đúng thiết kế v2.0 Final C3).
- **`appsettings.Development.json`**: Chuỗi kết nối `DefaultConnection` trỏ tới `.\SQLEXPRESS`, DB `EnglishLabAIDB`, `Trusted_Connection=True`, `MultipleActiveResultSets=true`.
- **`Properties/launchSettings.json`**: Chạy HTTP `http://localhost:5129` và HTTPS `https://localhost:7011`, `ASPNETCORE_ENVIRONMENT = Development`.
- **CSDL thực tế `EnglishLabAIDB`**: Đã áp dụng migration `20261207033803_InitialCreate` (`10.0.15`), tồn tại đủ 18 bảng nghiệp vụ (+ `__EFMigrationsHistory` = 19 bảng), bảo toàn đủ 183 cột, 29 FK, 12 Unique/Filtered Unique Index, 1 CHECK Constraint (`CK_Enrollments_RequiredQuizIdsSnapshot_IsJson`), 38 SQL DEFAULT, 16 cột `DATETIME2 NOT NULL` không có SQL DEFAULT và `PaymentTransactions.Status` không có SQL DEFAULT.

---

## 2. Danh sách thành phần có thể tái sử dụng

| Nhóm thành phần | Đường dẫn hiện tại | Mức độ tái sử dụng | Ghi chú chuyển sang `EnglishLabAI.API` |
|---|---|---|---|
| **18 Entity Classes** | `EnglishLabAI/Entities/*.cs` | **100% trực tiếp** | Không đổi bất kỳ thuộc tính, kiểu dữ liệu, độ dài hay navigation nào. |
| **18 Fluent API Configurations** | `EnglishLabAI/Data/Configurations/*.cs` | **100% trực tiếp** | Bảo toàn nguyên vẹn 29 FK, 12 UX/Filtered UX, 1 CHECK, 38 DEFAULT + `ValueGeneratedNever()`. |
| **DbContext & Seed** | `Data/ApplicationDbContext.cs`, `Data/Seed/DbInitializer.cs` | **100% trực tiếp** | Giữ nguyên toàn bộ `DbSet`, `ApplyConfigurationsFromAssembly`, seed Admin PBKDF2. |
| **EF Core Migrations** | `Data/Migrations/*` | **100% trực tiếp** | Giữ nguyên `20261207033803_InitialCreate` để không phải xóa/tạo lại CSDL `EnglishLabAIDB`. |
| **Hạ tầng Transaction & Locking 5 bậc** | `Services/Transactions/*.cs` | **100% trực tiếp** | Giữ nguyên `ITransactionExecutor`, `TransactionExecutor`, `RowLockHelper`, `StaleLockRetryException`. |
| **AuditLogService** | `Services/Interfaces/IAuditLogService.cs`, `Services/Implementations/AuditLogService.cs` | **100% trực tiếp** | Không phụ thuộc MVC hay ViewModel. |
| **LocalFileStorageService** | `Services/Interfaces/IFileStorageService.cs`, `Services/Implementations/LocalFileStorageService.cs` | **100% trực tiếp** | Lưu ảnh/MP4/tài liệu vào `wwwroot/uploads/` và chống Path Traversal. |
| **Logic nghiệp vụ cốt lõi trong Services** | `AuthService.cs`, `CourseService.cs`, `LearningProgressService.cs` | **~90% trực tiếp (tách khỏi MVC ViewModels)** | Giữ toàn bộ truy vấn, khóa dòng, validate quy tắc v2.0 Final; chỉ thay kiểu tham số/trả về từ `Areas.Admin.Models` / `Models.ViewModels` sang `DTOs/*` thuần JSON. |
| **Cấu hình DB & Upload Limit** | `appsettings.Development.json`, `launchSettings.json`, cấu hình Kestrel/FormOptions `210 MB` | **100% trực tiếp** | Bổ sung thêm cấu hình `Jwt`, `Cors`, `Gemini` (qua User Secrets). |
| **Tài liệu thiết kế v2.0 Final** | `docs/*` | **100% giữ nguyên** | Không chỉnh sửa tài liệu gốc v2.0 Final. |

---

## 3. Danh sách thành phần cần thay đổi / loại bỏ khi chuyển từ MVC sang Web API

| Thành phần MVC hiện tại | Lý do cần thay đổi | Hướng xử lý trong kiến trúc mới |
|---|---|---|
| `Program.cs` (`AddControllersWithViews`, `MapStaticAssets`, `MapControllerRoute`) | Cấu hình riêng cho Razor MVC routing | Đổi sang `AddControllers()`, JSON `JsonStringEnumConverter` / camelCase chuẩn, `AddOpenApi()` (Swagger/Scalar ở Dev), `UseCors()`, `UseExceptionHandler` / `ExceptionHandlingMiddleware`, `MapControllers()`, giữ `UseStaticFiles()` cho `wwwroot/uploads/`. |
| Cookie Authentication redirect `302` (`LoginPath`, `AccessDeniedPath`) | SPA/Next.js gọi API cần mã HTTP `401 Unauthorized` / `403 Forbidden` dạng JSON, không redirect HTML | Chuyển sang **JWT Bearer Authentication** (`Microsoft.AspNetCore.Authentication.JwtBearer`) + kiểm tra trạng thái `User.Status == "Active"` trong `JwtBearerEvents.OnTokenValidated` (giữ nguyên hiệu lực khóa tài khoản tức thì `FR-ACC-04`). |
| `Controllers/*.cs` & `Areas/Admin/Controllers/*.cs` | Trả về `View()`, `RedirectToAction()`, `TempData`, `[ValidateAntiForgeryToken]` | Thay bằng **API Controllers** gắn `[ApiController]` dưới `Controllers/V1/` và `Controllers/V1/Admin/`, trả JSON chuẩn (`200/201/204/400/401/403/404/409`). |
| `Models/ViewModels/*` & `Areas/Admin/Models/*` | Gắn chặt với form Razor (`DisplayAttribute`, tuple `AvailableSections`, `ErrorViewModel`) | Chuyển hóa thành `DTOs/` tách bạch rõ `Request` / `Response` (và `IFormFile` dùng `[FromForm]` cho endpoint upload). |
| `Views/*`, `Areas/Admin/Views/*` | Giao diện Razor SSR cũ | **Loại bỏ khỏi Backend API**; xây dựng lại toàn bộ giao diện hiện đại trên **Next.js + TypeScript** (`EnglishLabAI.Web`). |
| `wwwroot/lib/*`, `wwwroot/css/*`, `wwwroot/js/*` | Thư viện Bootstrap/jQuery của MVC | Loại bỏ khỏi `EnglishLabAI.API`; chỉ giữ `wwwroot/uploads/` (`thumbnails`, `videos`, `resources`) để phục vụ tệp tĩnh & video streaming. |
| Xử lý lỗi & Validation mặc định của MVC | Trả trang HTML `/Home/Error` | Thêm `GlobalExceptionMiddleware` chuẩn hóa phản hồi JSON (`ApiErrorResponse` / RFC 7807 `ProblemDetails`), map `ValidationException`, `UnauthorizedAccessException`, `KeyNotFoundException`, SQL `2601/2627`. |

---

## 4. Cấu trúc Solution mục tiêu

```text
E:\Projects\EnglishLab-AI\
├── EnglishLabAI.slnx                           (Solution .NET 10 quản lý EnglishLabAI.API)
├── global.json                                 (Giữ nguyên .NET SDK 10.0.101)
├── docs\                                       (Tài liệu thiết kế & kế hoạch)
│   ├── phase2_design_document.md               (Giữ nguyên v2.0 Final)
│   ├── erd_18_tables_v2_0.png                  (Giữ nguyên)
│   ├── phase2_v1_9_final_audit_report.md       (Giữ nguyên)
│   └── architecture_migration_plan.md          (File báo cáo này)
├── EnglishLabAI.API\                           (Backend: ASP.NET Core Web API - net10.0)
│   ├── EnglishLabAI.API.csproj
│   ├── Program.cs
│   ├── appsettings.json
│   ├── appsettings.Development.json
│   ├── Properties\launchSettings.json          (http://localhost:5129, https://localhost:7011)
│   ├── Entities\                               (18 Entity Classes - bảo toàn 100% thiết kế v2.0)
│   ├── Data\
│   │   ├── ApplicationDbContext.cs
│   │   ├── Configurations\                     (18 Fluent API Configurations)
│   │   ├── Migrations\                         (20261207033803_InitialCreate + Snapshot)
│   │   └── Seed\DbInitializer.cs
│   ├── Common\
│   │   ├── ApiResponse.cs                      (Chuẩn hóa envelope/lỗi JSON)
│   │   ├── PagedResult.cs                      (Phân trang thống nhất)
│   │   └── ClaimsPrincipalExtensions.cs        (Helper lấy UserId/Role từ JWT Claims)
│   ├── Middleware\
│   │   └── GlobalExceptionMiddleware.cs        (Bắt lỗi tập trung, trả ProblemDetails/JSON)
│   ├── DTOs\
│   │   ├── Auth\                               (RegisterRequest, LoginRequest, AuthResponse, ProfileDto, ChangePasswordRequest)
│   │   ├── Admin\Users\                        (AdminUserListItemDto, AdminUserDetailDto, AdminUpdateUserRequest)
│   │   ├── Courses\                            (CourseCatalogItemDto, CourseDetailDto, AdminCourseUpsertRequest, SectionDto, LessonDto, ResourceDto)
│   │   ├── Learning\                           (MyCourseDto, WatchLessonDto, UpdateProgressRequest/Response, LearningHistoryDto)
│   │   ├── Questions\                          (GĐ 5: QuestionDto, AIQuestionDraftDto, GenerateQuestionsRequest)
│   │   ├── Quizzes\                            (GĐ 5: QuizDto, StartAttemptResponse, SaveAnswerRequest, SubmitAttemptResponse)
│   │   ├── Orders\                             (GĐ 6: CreateOrderRequest, OrderDto, PaymentCallbackRequest)
│   │   └── Certificates\                       (GĐ 6: CertificateDto)
│   ├── Services\
│   │   ├── Transactions\                       (ITransactionExecutor, TransactionExecutor, RowLockHelper, StaleLockRetryException)
│   │   ├── Interfaces\                         (IAuditLogService, IAuthService, IJwtTokenService, IFileStorageService, ICourseService, ILearningProgressService, + GĐ 5-6 Services)
│   │   └── Implementations\                    (Các implementation tương ứng)
│   ├── Controllers\
│   │   ├── AuthController.cs                   (/api/v1/auth/*)
│   │   ├── CoursesController.cs                (/api/v1/courses/*)
│   │   ├── LearningController.cs               (/api/v1/learning/*)
│   │   ├── QuizzesController.cs                (GĐ 5: /api/v1/quizzes/*)
│   │   ├── OrdersController.cs                 (GĐ 6: /api/v1/orders/*, /api/v1/payments/*)
│   │   ├── CertificatesController.cs           (GĐ 6: /api/v1/certificates/*)
│   │   └── Admin\
│   │       ├── AdminDashboardController.cs     (/api/v1/admin/dashboard)
│   │       ├── AdminUsersController.cs         (/api/v1/admin/users/*)
│   │       ├── AdminCoursesController.cs       (/api/v1/admin/courses/*, sections, lessons, resources)
│   │       ├── AdminQuestionsController.cs     (GĐ 5: /api/v1/admin/questions/*)
│   │       ├── AdminAiDraftsController.cs      (GĐ 5: /api/v1/admin/ai-drafts/*)
│   │       ├── AdminQuizzesController.cs       (GĐ 5: /api/v1/admin/quizzes/*)
│   │       ├── AdminOrdersController.cs        (GĐ 6: /api/v1/admin/orders/*)
│   │       └── AdminReportsController.cs       (GĐ 6: /api/v1/admin/reports/*)
│   └── wwwroot\
│       └── uploads\
│           ├── thumbnails\
│           ├── videos\
│           └── resources\
└── EnglishLabAI.Web\                           (Frontend: Next.js App Router + TypeScript)
    ├── package.json
    ├── tsconfig.json
    ├── next.config.ts                          (Rewrite/Image domains + API proxy)
    ├── .env.local                              (NEXT_PUBLIC_API_URL=http://localhost:5129)
    └── src\
        ├── app\
        │   ├── layout.tsx                      (Root layout + AuthProvider + Toast)
        │   ├── page.tsx                        (Trang chủ)
        │   ├── (auth)\                         (login, register)
        │   ├── courses\                        (Danh mục công khai & [slug] chi tiết + preview)
        │   ├── learning\                       (my-courses, watch/[lessonId], history)
        │   ├── quizzes\                        (GĐ 5: [quizId], attempts/[attemptId])
        │   ├── orders\                         (GĐ 6: danh sách đơn & QR sandbox checkout)
        │   ├── certificates\                   (GĐ 6: danh sách & tải PDF chứng chỉ)
        │   ├── profile\                        (Hồ sơ & đổi mật khẩu)
        │   ├── admin\                          (layout guard Admin + dashboard, users, courses, questions, ai-drafts, quizzes, orders, reports)
        │   └── api\auth\                       (Route Handlers quản lý HttpOnly cookie token nếu chọn mô hình BFF)
        ├── components\                         (Navbar, AdminSidebar, VideoPlayer, CourseCard, DataTable, ProtectedRoute, UI primitives)
        ├── lib\                                (apiClient.ts, auth.ts, format.ts)
        ├── types\                              (TypeScript interfaces khớp 1-1 với DTOs của Backend)
        └── hooks\                              (useAuth.ts, useVideoProgress.ts)
```

> **Ghi chú về thư mục `EnglishLabAI\` cũ:** Trong quá trình chuyển đổi, **giữ tạm `EnglishLabAI\` làm bản đối chiếu dự phòng** (chỉ đọc). Chỉ xóa hoặc di chuyển vào nhánh archive sau khi `EnglishLabAI.API` đã build sạch, vượt qua kiểm thử API tương đương Giai đoạn 3–4 và được bạn xác nhận.

---

## 5. Kế hoạch chuyển đổi từng bước (Thứ tự tối ưu, không làm lại phần đã xong)

### 5.1. Chiến lược chuyển 18 Entity & Tầng Data mà không sai lệch thiết kế
Để đảm bảo **0 sai lệch schema** và **không cần tạo lại Migration hay xóa DB `EnglishLabAIDB`**:
1. Khi tạo `EnglishLabAI.API/EnglishLabAI.API.csproj`, đặt **`<RootNamespace>EnglishLabAI.API</RootNamespace>`** (hoặc giữ nguyên `namespace EnglishLabAI.Entities` / cập nhật đồng bộ sang `EnglishLabAI.API.Entities`).
   - **Khuyến nghị kỹ thuật (An toàn nhất):** Đặt `<AssemblyName>EnglishLabAI.API</AssemblyName>` và `<RootNamespace>EnglishLabAI</RootNamespace>` trong `EnglishLabAI.API.csproj` — hoặc nếu muốn đổi toàn bộ namespace sang `EnglishLabAI.API.*` thì phải cập nhật đồng bộ trong 18 Entities, 18 Configurations, `ApplicationDbContext`, `20261207033803_InitialCreate.Designer.cs` và `ApplicationDbContextModelSnapshot.cs`.
   - Với phương án giữ `<RootNamespace>EnglishLabAI</RootNamespace>`: **100% file trong `Entities/`, `Data/Configurations/`, `Data/ApplicationDbContext.cs`, `Data/Migrations/`, `Data/Seed/` và `Services/Transactions/` được sao chép nguyên trạng từng ký tự** — không đụng vào 18 Entity, không đụng vào Snapshot Migration, `dotnet ef migrations has-pending-model-changes` đảm bảo trả về **0 thay đổi** ngay lập tức.
2. Sau khi sao chép sang `EnglishLabAI.API`, chạy ngay kiểm chứng:
   - `dotnet build` → bắt buộc `0 Warning, 0 Error`.
   - `dotnet ef migrations has-pending-model-changes` → bắt buộc không có pending changes so với `InitialCreate`.
   - Kiểm tra kết nối trực tiếp `EnglishLabAIDB` và xác nhận `DbInitializer.SeedAsync` hoạt động idempotent.

### 5.2. Thiết kế CORS, Xác thực (JWT), Phân quyền & Kết nối Next.js

1. **Cơ chế Xác thực (Authentication):**
   - Dùng **JWT Bearer Token** (`Microsoft.AspNetCore.Authentication.JwtBearer`, thuật toán `HMAC-SHA256`), `Jwt:SecretKey` lưu trong **`.NET User Secrets`** ở Development và **Biến môi trường** ở Production (tuyệt đối không hardcode).
   - Claims trong JWT: `sub` (`UserId`), `email`, `name` (`FullName`), `role` (`Admin` hoặc `Student`), `jti`.
   - **Bảo toàn yêu cầu `FR-ACC-04` (Khóa tài khoản có hiệu lực ngay lập tức):** Cấu hình `JwtBearerEvents.OnTokenValidated` gọi `IAuthService.IsUserActiveAsync(userId)` để kiểm tra trạng thái thực tế trong SQL Server. Nếu Admin vừa khóa học viên, mọi request dùng token cũ lập tức nhận `401 Unauthorized`.
   - **Thời hạn & Làm mới:** Access Token thời hạn hợp lý (ví dụ 2 giờ hoặc 24 giờ cho KLTN; hoặc kèm HttpOnly Cookie). Khi dùng trên trình duyệt với Next.js:
     - **Cách gọn & bảo mật cho Next.js App Router:** Dùng **Next.js Route Handlers (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`)** hoặc gửi JWT qua **HttpOnly Cookie** do `EnglishLabAI.API` cấp (đọc token từ cả `Authorization: Bearer` lẫn `Request.Cookies["EnglishLabAI.AccessToken"]` trong `JwtBearerEvents.OnMessageReceived`).
     - Lợi ích kép: Trình duyệt chống XSS (không lưu token trong `localStorage`), đồng thời Swagger/Postman/script test vẫn gửi `Authorization: Bearer <token>` bình thường!

2. **Cơ chế Phân quyền (Authorization):**
   - Toàn bộ Controller trong `Controllers/Admin/` gắn `[Authorize(Roles = "Admin")]`.
   - Các endpoint học viên (`/api/v1/learning/*`, `/api/v1/account/*`, `/api/v1/orders/*`) gắn `[Authorize]`.
   - Các endpoint công khai (`/api/v1/courses`, `/api/v1/courses/{slugOrId}`, `/api/v1/learning/watch/{lessonId}` ở chế độ Preview) gắn `[AllowAnonymous]` và kiểm tra quyền chi tiết ở tầng Service (đã làm sẵn trong `LearningProgressService`).

3. **Cấu hình CORS (`Program.cs`):**
   - Đọc danh sách origin từ `appsettings` (`Cors:AllowedOrigins`, mặc định Development: `["http://localhost:3000"]`).
   - Cấu hình policy `"FrontendCors"`:
     - `WithOrigins(allowedOrigins)` (tuyệt đối không kết hợp `AllowAnyOrigin()` với `AllowCredentials()`).
     - `AllowAnyHeader()`, `AllowAnyMethod()`, `AllowCredentials()`.
   - Đặt `app.UseCors("FrontendCors")` **sau `UseRouting()` và trước `UseAuthentication()` / `UseAuthorization()`**.
   - Với `app.UseStaticFiles()` (phục vụ `/uploads/videos/*.mp4`, ảnh, PDF): đảm bảo trả header `Accept-Ranges: bytes` và cho phép Next.js nhúng `<video src="http://localhost:5129/uploads/videos/...">` hoặc đi qua Next.js rewrite `/uploads/* -> http://localhost:5129/uploads/*` (đi qua rewrite giúp cùng origin `localhost:3000`, tránh hoàn toàn lỗi CORS cho cả API và Media!).

4. **Kết nối Next.js với ASP.NET Core Web API:**
   - Khai báo biến môi trường `NEXT_PUBLIC_API_BASE_URL=http://localhost:5129` trong `EnglishLabAI.Web/.env.local`.
   - Cấu hình `rewrites()` trong `next.config.ts` chuyển tiếp `/api/v1/:path*` → `http://localhost:5129/api/v1/:path*` và `/uploads/:path*` → `http://localhost:5129/uploads/:path*`.
   - Xây dựng `src/lib/apiClient.ts` (wrapper chuẩn trên `fetch`) tự động gửi `credentials: 'include'`, xử lý lỗi chuẩn hóa (`401` điều hướng `/login`, `403` hiển thị thông báo không có quyền, `400/409` hiển thị thông báo lỗi nghiệp vụ tiếng Việt từ API).

### 5.3. Lộ trình triển khai theo thứ tự từng bước (không lặp lại công việc)

| Bước | Tên bước | Phạm vi thực hiện | Tiêu chí nghiệm thu (Definition of Done) |
|---|---|---|---|
| **Bước M1** | Khởi tạo Solution & Dự án `EnglishLabAI.API` | Tạo `EnglishLabAI.slnx` + `EnglishLabAI.API` (`webapi`, `net10.0`), cài EF Core `10.0.15`, `JwtBearer`, `OpenApi`/Swagger. Cấu hình User Secrets cho `Jwt:SecretKey` (và sẵn chỗ cho `Gemini:ApiKey`). | `dotnet build` đạt 0 Error / 0 Warning. |
| **Bước M2** | Chuyển 18 Entities, Data (18 Configs, DbContext, Migration, Seed) & Transactions | Sao chép nguyên trạng `Entities/`, `Data/`, `Services/Transactions/`, `AuditLogService`, `LocalFileStorageService` sang `EnglishLabAI.API`. | `dotnet build` xanh; `dotnet ef migrations has-pending-model-changes` = 0 thay đổi; kết nối `EnglishLabAIDB` thành công. |
| **Bước M3** | Tách DTOs & chuyển đổi Services GĐ 3–4 | Tách `DTOs/` độc lập khỏi MVC ViewModels; chuyển `AuthService`, `CourseService`, `LearningProgressService` sang dùng DTOs; thêm `IJwtTokenService` và `GlobalExceptionMiddleware`. | `dotnet build` xanh; toàn bộ logic khóa dòng 5 bậc, bảo vệ cấu trúc khóa học, tiến độ `FirstAccessedAt` giữ nguyên 100%. |
| **Bước M4** | Xây dựng API Controllers cho GĐ 3–4 & Kiểm thử E2E API | Tạo `AuthController`, `CoursesController`, `LearningController`, `AdminDashboardController`, `AdminUsersController`, `AdminCoursesController`; cấu hình CORS + JWT + StaticFiles 210 MB. | Kiểm thử E2E toàn bộ endpoint JSON (Auth, Lock user tức thì 401, Admin CRUD Course/Section/Lesson/MP4/PDF, Guest preview 200 / non-preview 403, Progress 50%→95%→Completed, Hidden course cho học viên cũ). |
| **Bước M5** | Khởi tạo `EnglishLabAI.Web` (Next.js + TypeScript) & Giao diện GĐ 3–4 | `create-next-app` (TypeScript, Tailwind CSS, App Router, `src/`), cấu hình `next.config.ts` rewrite, xây dựng `apiClient`, `AuthContext`, layout công khai & Admin, và toàn bộ màn hình GĐ 3–4 (Đăng nhập/Đăng ký/Hồ sơ, Admin Users, Admin Courses/Curriculum/Upload, Danh mục công khai, Phòng học Video + Progress + Lịch sử). | Chạy song song API (`:5129`) + Next.js (`:3000`); kiểm thử trực tiếp trên trình duyệt toàn luồng GĐ 3–4. |
| **Bước M6** | Dọn dẹp dự án MVC cũ (sau khi xác nhận) | Xác nhận mọi chức năng GĐ 3–4 hoạt động ổn định trên kiến trúc mới → loại bỏ/lưu trữ thư mục `EnglishLabAI\` cũ để workspace sạch chỉ còn `EnglishLabAI.API`, `EnglishLabAI.Web`, `docs`. | Workspace chỉ còn 3 thư mục mục tiêu + solution file. |
| **Bước M7** | Triển khai **Giai đoạn 5** (API + Next.js) | Ngân hàng câu hỏi (`QuestionService`), AI Google Gemini sinh câu hỏi & kiểm duyệt đồng thời (`GeminiAiService`, `AIQuestionDraftService`), Bài kiểm tra trắc nghiệm, Snapshot 2 lớp, Auto-save, Auto-submit hết giờ, Chấm điểm & AI giải thích câu sai theo lô (`QuizService`, `GradingService`) + UI Next.js tương ứng. | Vượt qua toàn bộ kịch bản kiểm thử GĐ 5 (`AT-06`, `AT-07`, `AT-08`, concurrency lock). |
| **Bước M8** | Triển khai **Giai đoạn 6** (API + Next.js) | Đơn hàng, Thanh toán QR Sandbox, Callback Idempotent + xác minh trùng khóa `2601/2627`, Admin xác nhận thủ công (`OrderPaymentService`), Chứng chỉ tự động + xuất PDF QuestPDF (`CertificateService`), Báo cáo Dashboard + UI Next.js tương ứng. | Vượt qua `AT-04`, `AT-09`, `AT-10`, idempotency & tải PDF chứng chỉ. |
| **Bước M9** | Kiểm thử chấp nhận tổng thể (`AT-01` → `AT-10`) & Hoàn thiện báo cáo KLTN | Chạy toàn bộ 10 kịch bản chấp nhận SRS v1.0 trên hệ thống hoàn chỉnh (Next.js + ASP.NET Core Web API + SQL Server + Gemini API). | 10/10 kịch bản AT đạt, không còn dữ liệu rác. |

---

## 6. Rủi ro và cách phòng tránh

| STT | Rủi ro tiềm ẩn | Tác động | Cách phòng tránh cụ thể |
|---:|---|---|---|
| 1 | **Lệch Namespace / ModelSnapshot khi chuyển EF Core sang `EnglishLabAI.API`** | `dotnet ef` nhận nhầm là model thay đổi, sinh migration trùng hoặc lỗi khóa ngoại | Giữ `<RootNamespace>EnglishLabAI</RootNamespace>` trong `EnglishLabAI.API.csproj` (hoặc cập nhật đồng bộ Snapshot) và bắt buộc chạy `dotnet ef migrations has-pending-model-changes` kiểm tra bằng 0 trước khi viết code mới. |
| 2 | **Quên kiểm tra khóa tài khoản tức thì với JWT (stateless)** | Admin khóa học viên (`FR-ACC-04`) nhưng token cũ vẫn dùng được đến khi hết hạn | Bắt buộc gắn `JwtBearerEvents.OnTokenValidated` truy vấn `IAuthService.IsUserActiveAsync(userId)` — mọi request từ tài khoản `Locked` trả `401` ngay lập tức. |
| 3 | **Lỗi CORS / Cookie `SameSite` giữa `localhost:3000` và `localhost:5129`** | Trình duyệt chặn gửi cookie hoặc chặn `fetch` khi upload/streaming video | Cấu hình `rewrites()` trong `next.config.ts` (`/api/v1/*` và `/uploads/*` đi qua cùng origin `localhost:3000`) **kết hợp** cấu hình `AddCors` chuẩn ở Backend cho trường hợp gọi trực tiếp. |
| 4 | **Upload Video MP4 (≤ 200 MB) bị Next.js proxy giới hạn kích thước body** | Request upload video lớn qua proxy Next.js bị lỗi `413 Payload Too Large` hoặc timeout | Đối với endpoint upload tệp lớn (`multipart/form-data`), gửi trực tiếp tới `NEXT_PUBLIC_API_BASE_URL` (với CORS + JWT Bearer) hoặc cấu hình `experimental.proxyClientMaxBodySize` / `middlewareClientMaxBodySize` trong Next.js; phía Backend giữ giới hạn `210 MB`. |
| 5 | **Xung đột hoặc mất code đang hoạt động ở dự án MVC cũ** | Mất logic đã kiểm thử E2E của Giai đoạn 3–4 | Chỉ sao chép từ `EnglishLabAI\` sang `EnglishLabAI.API\`, không xóa `EnglishLabAI\` cho tới khi Bước M4 & M5 hoàn tất kiểm thử. |
| 6 | **Lộ `Jwt:SecretKey` hoặc `Gemini:ApiKey` vào source code** | Vi phạm bảo mật NFR & yêu cầu khóa luận | Lưu 100% khóa bí mật trong `.NET User Secrets` (`dotnet user-secrets set`) ở Development và biến môi trường khi deploy; thêm `.env.local` vào `.gitignore`. |
| 7 | **Kiểu dữ liệu `decimal` / `DateTime` (UTC) / JSON naming lệch giữa C# và TypeScript** | Lỗi hiển thị giá tiền, phần trăm tiến độ, múi giờ hoặc lỗi bind JSON | Chuẩn hóa `System.Text.Json` camelCase toàn cục ở Backend, luôn lưu & trả `DateTime` UTC chuẩn ISO-8601 (`Z`), định nghĩa bộ TypeScript types trong `src/types/` khớp 1-1 với DTOs Backend. |

---

## 7. Danh sách file dự kiến tạo mới, chỉnh sửa và giữ nguyên

> *(Bảng dưới đây là **kế hoạch dự kiến** cho giai đoạn triển khai tiếp theo — hiện tại chưa có file nào được sửa/tạo ngoài báo cáo này.)*

### 7.1. Giữ nguyên tuyệt đối (không sửa nội dung)
- `E:\Projects\EnglishLab-AI\global.json`
- `E:\Projects\EnglishLab-AI\docs\phase2_design_document.md`
- `E:\Projects\EnglishLab-AI\docs\erd_18_tables_v2_0.png`
- `E:\Projects\EnglishLab-AI\docs\phase2_v1_9_final_audit_report.md`
- 18 Entity classes (chuyển sang `EnglishLabAI.API/Entities/*.cs` nguyên trạng thiết kế 183 thuộc tính)
- 18 Fluent API Configurations (chuyển sang `EnglishLabAI.API/Data/Configurations/*.cs` nguyên trạng)
- `Data/ApplicationDbContext.cs`, `Data/Seed/DbInitializer.cs`, `Data/Migrations/*`
- `Services/Transactions/*` (`ITransactionExecutor.cs`, `TransactionExecutor.cs`, `RowLockHelper.cs`, `StaleLockRetryException.cs`)
- `AuditLogService.cs` & `LocalFileStorageService.cs` (+ Interfaces tương ứng)
- Cơ sở dữ liệu SQL Server `EnglishLabAIDB` hiện tại

### 7.2. Tạo mới trong `EnglishLabAI.API\` và gốc workspace
- `E:\Projects\EnglishLab-AI\EnglishLabAI.slnx`
- `EnglishLabAI.API\EnglishLabAI.API.csproj`, `Program.cs`, `appsettings.json`, `appsettings.Development.json`, `Properties\launchSettings.json`
- `EnglishLabAI.API\Common\ApiResponse.cs`, `PagedResult.cs`, `ClaimsPrincipalExtensions.cs`
- `EnglishLabAI.API\Middleware\GlobalExceptionMiddleware.cs`
- `EnglishLabAI.API\Services\Interfaces\IJwtTokenService.cs`, `Services\Implementations\JwtTokenService.cs`
- `EnglishLabAI.API\DTOs\Auth\*.cs`, `DTOs\Admin\Users\*.cs`, `DTOs\Courses\*.cs`, `DTOs\Learning\*.cs`
- `EnglishLabAI.API\Controllers\AuthController.cs`, `CoursesController.cs`, `LearningController.cs`
- `EnglishLabAI.API\Controllers\Admin\AdminDashboardController.cs`, `AdminUsersController.cs`, `AdminCoursesController.cs`
- *(Các bước M7–M8 sẽ bổ sung thêm Controllers, DTOs và Services cho Giai đoạn 5 & 6)*

### 7.3. Chỉnh sửa nhẹ khi đưa từ MVC sang `EnglishLabAI.API\`
- `IAuthService.cs` & `AuthService.cs`: đổi kiểu tham số/trả về từ MVC ViewModels sang `DTOs/Auth/*` và `DTOs/Admin/Users/*` (giữ nguyên toàn bộ nghiệp vụ PBKDF2, unique email, lock status, audit log).
- `ICourseService.cs` & `CourseService.cs`: đổi kiểu tham số/trả về sang `DTOs/Courses/*` (giữ nguyên toàn bộ nghiệp vụ khóa dòng Bậc 3, publish guard, structure protection, upload ngoài transaction).
- `ILearningProgressService.cs` & `LearningProgressService.cs`: đổi kiểu tham số/trả về sang `DTOs/Courses/*` và `DTOs/Learning/*` (giữ nguyên toàn bộ quy tắc preview, hidden course cho học viên cũ, `FirstAccessedAt`, công thức tiến độ chống chia 0).

### 7.4. Tạo mới trong `EnglishLabAI.Web\` (Next.js + TypeScript)
- Bộ khung dự án Next.js (`package.json`, `tsconfig.json`, `next.config.ts`, `.env.local`, `src/app/layout.tsx`, `src/app/globals.css`)
- Hạ tầng kết nối API & Auth (`src/lib/apiClient.ts`, `src/lib/auth.ts`, `src/types/*.ts`, `src/components/AuthProvider.tsx`)
- Giao diện Giai đoạn 3–4: Trang chủ, Đăng nhập, Đăng ký, Hồ sơ, Danh mục khóa học, Chi tiết & Xem trước khóa học, Khóa học của tôi, Phòng học Video + tiến độ tự động + tài liệu, Lịch sử học tập, Admin Dashboard, Admin Quản lý học viên, Admin Quản lý khóa học / Chương / Bài học / Tài liệu.

### 7.5. Dự kiến loại bỏ sau khi nghiệm thu Bước M5
- Toàn bộ thư mục MVC cũ `E:\Projects\EnglishLab-AI\EnglishLabAI\` (chỉ xóa sau khi bạn xác nhận hệ thống mới chạy ổn định).

---

## 8. Đề xuất bước triển khai tiếp theo

Sau khi bạn phê duyệt kế hoạch này, đề xuất bắt đầu ngay **Bước M1 + M2 + M3 + M4** theo thứ tự an toàn:
1. Tạo `EnglishLabAI.slnx` và khởi tạo dự án **`EnglishLabAI.API`** (`net10.0`, cài EF Core `10.0.15`, `JwtBearer`, `OpenApi`).
2. Chuyển nguyên trạng 18 Entities, 18 Configurations, `ApplicationDbContext`, `InitialCreate` Migration, `DbInitializer`, `Services/Transactions` sang `EnglishLabAI.API` và xác minh **`dotnet build` (0 lỗi/0 cảnh báo)** + **`0 pending model changes`** so với `EnglishLabAIDB`.
3. Tạo bộ `DTOs`, `GlobalExceptionMiddleware`, `JwtTokenService`, chuyển 3 Service GĐ 3–4 sang DTOs và xây dựng đầy đủ REST API Controllers cho Giai đoạn 3–4.
4. Chạy kiểm thử E2E tự động cho toàn bộ REST API trên `http://localhost:5129` trước khi sang **Bước M5** (khởi tạo **Next.js + TypeScript** `EnglishLabAI.Web`).

> **Điểm cần bạn chốt nhanh trước khi triển khai M1:**
> 1. Xác nhận giữ `<RootNamespace>EnglishLabAI</RootNamespace>` trong `EnglishLabAI.API.csproj` (để giữ nguyên 100% file 18 Entities, 18 Configs & Migration `InitialCreate` không sửa 1 dòng nào), hay muốn đổi namespace toàn bộ sang `EnglishLabAI.API.*`? *(Khuyến nghị: giữ `<RootNamespace>EnglishLabAI</RootNamespace>` cho giai đoạn này để giảm rủi ro lệch Migration về 0).*
> 2. Với Frontend `EnglishLabAI.Web` (Next.js App Router + TypeScript), xác nhận dùng **Tailwind CSS** (mặc định chuẩn của Next.js) cho giao diện?
