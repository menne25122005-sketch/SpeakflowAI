namespace EnglishLabAI.Options;

public class EmailSettings
{
    public const string SectionName = "EmailSettings";

    public bool Enabled { get; set; } = true;
    public string SmtpHost { get; set; } = "smtp.gmail.com";
    public int SmtpPort { get; set; } = 587;
    public string SenderName { get; set; } = "English Lab AI";
    public string SenderEmail { get; set; } = string.Empty;
    public string AppPassword { get; set; } = string.Empty;
    public string FrontendBaseUrl { get; set; } = "http://localhost:3000";
}
