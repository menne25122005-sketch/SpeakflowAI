using EnglishLabAI.DTOs.EmailTemplates;

namespace EnglishLabAI.Services.Interfaces;

public static class EmailTemplateCodes
{
    public const string CourseEnrolled = "COURSE_ENROLLED";
    public const string CertificateIssued = "CERTIFICATE_ISSUED";
}

public sealed class EmailTemplateRecord
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsEnabled { get; set; } = true;
    public string Subject { get; set; } = string.Empty;
    public string BodyHtml { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public interface IEmailTemplateStore
{
    Task<List<EmailTemplateResponse>> GetAllResponsesAsync(
        string frontendBaseUrl,
        CancellationToken cancellationToken = default);

    Task<EmailTemplateRecord?> GetByCodeAsync(
        string code,
        CancellationToken cancellationToken = default);

    Task<EmailTemplateResponse?> UpdateAsync(
        string code,
        bool isEnabled,
        string subject,
        string bodyHtml,
        string frontendBaseUrl,
        CancellationToken cancellationToken = default);

    Task<EmailTemplateResponse?> ResetAsync(
        string code,
        string frontendBaseUrl,
        CancellationToken cancellationToken = default);

    IReadOnlyDictionary<string, string> BuildSampleValues(string code, string frontendBaseUrl);

    IReadOnlySet<string> GetRawUrlKeys(string code);

    string ReplacePlaceholders(
        string template,
        IReadOnlyDictionary<string, string> values,
        bool encodeHtml,
        IReadOnlySet<string>? rawUrlKeys = null);
}
