using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.EmailTemplates;

public class EmailTemplateKeyItem
{
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string SampleValue { get; set; } = string.Empty;
    public bool IsUrl { get; set; }
}

public class EmailTemplateResponse
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsEnabled { get; set; } = true;
    public string Subject { get; set; } = string.Empty;
    public string BodyHtml { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; }
    public List<EmailTemplateKeyItem> AvailableKeys { get; set; } = new();
    public Dictionary<string, string> SampleData { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public string PreviewSubject { get; set; } = string.Empty;
    public string PreviewBodyHtml { get; set; } = string.Empty;
}

public class AdminUpdateEmailTemplateRequest
{
    public bool IsEnabled { get; set; } = true;

    [Required(ErrorMessage = "Vui lòng nhập tiêu đề email.")]
    [StringLength(250, ErrorMessage = "Tiêu đề email không được vượt quá 250 ký tự.")]
    public string Subject { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập nội dung email.")]
    [StringLength(20000, ErrorMessage = "Nội dung email không được vượt quá 20.000 ký tự.")]
    public string BodyHtml { get; set; } = string.Empty;
}

public class AdminTestSendEmailRequest
{
    [Required(ErrorMessage = "Vui lòng nhập địa chỉ email người nhận.")]
    [EmailAddress(ErrorMessage = "Địa chỉ email không hợp lệ.")]
    [StringLength(200, ErrorMessage = "Email không được vượt quá 200 ký tự.")]
    public string RecipientEmail { get; set; } = string.Empty;
}

public class AdminTestSendEmailResponse
{
    public bool Succeeded { get; set; }
    public bool UsedDevFallback { get; set; }
    public string Message { get; set; } = string.Empty;
    public string RecipientEmail { get; set; } = string.Empty;
    public string RenderedSubject { get; set; } = string.Empty;
}
