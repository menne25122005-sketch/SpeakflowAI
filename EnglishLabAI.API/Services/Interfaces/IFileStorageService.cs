namespace EnglishLabAI.Services.Interfaces;

public record FileUploadResult(bool Succeeded, string? RelativeUrl = null, long FileSizeBytes = 0, string? ErrorMessage = null)
{
    public static FileUploadResult Ok(string url, long size) => new(true, url, size);
    public static FileUploadResult Fail(string message) => new(false, null, 0, message);
}

public interface IFileStorageService
{
    Task<FileUploadResult> SaveThumbnailAsync(IFormFile file, CancellationToken cancellationToken = default);
    Task<FileUploadResult> SaveCertificateTemplateAsync(IFormFile file, CancellationToken cancellationToken = default);
    Task<FileUploadResult> SaveVideoMp4Async(IFormFile file, CancellationToken cancellationToken = default);
    Task<FileUploadResult> SaveResourceAsync(IFormFile file, CancellationToken cancellationToken = default);
    void DeleteLocalFileIfExists(string? relativeUrl);
    string? ExtractYouTubeVideoId(string? url);
}
