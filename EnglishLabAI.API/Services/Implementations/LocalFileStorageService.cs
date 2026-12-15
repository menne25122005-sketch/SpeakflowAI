using System.Text.RegularExpressions;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public class LocalFileStorageService : IFileStorageService
{
    private static readonly string[] AllowedImageExts = [".jpg", ".jpeg", ".png", ".webp"];
    private static readonly string[] AllowedVideoExts = [".mp4"];
    private static readonly string[] AllowedResourceExts = [".pdf", ".docx", ".doc", ".pptx", ".ppt", ".txt"];

    private const long MaxImageBytes = 5L * 1024 * 1024;       // 5 MB
    private const long MaxVideoBytes = 200L * 1024 * 1024;     // 200 MB
    private const long MaxResourceBytes = 25L * 1024 * 1024;   // 25 MB

    private readonly IWebHostEnvironment _env;

    public LocalFileStorageService(IWebHostEnvironment env)
    {
        _env = env;
    }

    public Task<FileUploadResult> SaveThumbnailAsync(IFormFile file, CancellationToken cancellationToken = default)
        => SaveFileInternalAsync(file, "thumbnails", AllowedImageExts, MaxImageBytes, "ảnh đại diện", cancellationToken);

    public Task<FileUploadResult> SaveCertificateTemplateAsync(IFormFile file, CancellationToken cancellationToken = default)
        => SaveFileInternalAsync(file, "certificate-templates", AllowedImageExts, MaxImageBytes, "ảnh nền phôi chứng chỉ", cancellationToken);

    public Task<FileUploadResult> SaveVideoMp4Async(IFormFile file, CancellationToken cancellationToken = default)
        => SaveFileInternalAsync(file, "videos", AllowedVideoExts, MaxVideoBytes, "video MP4", cancellationToken);

    public Task<FileUploadResult> SaveResourceAsync(IFormFile file, CancellationToken cancellationToken = default)
        => SaveFileInternalAsync(file, "resources", AllowedResourceExts, MaxResourceBytes, "tài liệu", cancellationToken);

    public void DeleteLocalFileIfExists(string? relativeUrl)
    {
        if (string.IsNullOrWhiteSpace(relativeUrl) || !relativeUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var trimmed = relativeUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        var fullPath = Path.Combine(_env.WebRootPath, trimmed);
        var uploadsRoot = Path.GetFullPath(Path.Combine(_env.WebRootPath, "uploads"));
        var normalizedFull = Path.GetFullPath(fullPath);

        // Chống Path Traversal (NFR-03)
        if (!normalizedFull.StartsWith(uploadsRoot, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        if (File.Exists(normalizedFull))
        {
            try { File.Delete(normalizedFull); } catch { /* ignore IO lock */ }
        }
    }

    public string? ExtractYouTubeVideoId(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return null;
        }

        var trimmed = url.Trim();
        // Hỗ trợ youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID, youtube.com/shorts/ID
        var match = Regex.Match(
            trimmed,
            @"(?:youtube\.com/(?:watch\?.*v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})",
            RegexOptions.IgnoreCase);

        return match.Success ? match.Groups[1].Value : null;
    }

    private async Task<FileUploadResult> SaveFileInternalAsync(
        IFormFile file,
        string subFolder,
        string[] allowedExtensions,
        long maxBytes,
        string displayType,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return FileUploadResult.Fail($"Vui lòng chọn tệp {displayType} hợp lệ.");
        }

        if (file.Length > maxBytes)
        {
            var maxMb = maxBytes / (1024 * 1024);
            return FileUploadResult.Fail($"Dung lượng tệp {displayType} vượt quá giới hạn tối đa {maxMb} MB.");
        }

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (string.IsNullOrEmpty(ext) || !allowedExtensions.Contains(ext))
        {
            return FileUploadResult.Fail($"Định dạng tệp {displayType} không được hỗ trợ. Chỉ chấp nhận: {string.Join(", ", allowedExtensions)}.");
        }

        var uploadDir = Path.Combine(_env.WebRootPath, "uploads", subFolder);
        Directory.CreateDirectory(uploadDir);

        var safeFileName = $"{Guid.NewGuid():N}{ext}";
        var fullPath = Path.Combine(uploadDir, safeFileName);

        await using (var stream = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        return FileUploadResult.Ok($"/uploads/{subFolder}/{safeFileName}", file.Length);
    }
}
