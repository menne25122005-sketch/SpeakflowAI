namespace EnglishLabAI.Options;

public class EmailOptions
{
    public const string SectionName = "Email";

    public string SmtpHost { get; set; } = "smtp.gmail.com";
    public int SmtpPort { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string FromName { get; set; } = "English Lab AI";
    public string FromEmail { get; set; } = string.Empty;
    public int OtpExpiryMinutes { get; set; } = 5;
    public int ResendCooldownSeconds { get; set; } = 60;
}
