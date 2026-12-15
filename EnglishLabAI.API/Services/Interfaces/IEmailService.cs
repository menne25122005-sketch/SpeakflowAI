namespace EnglishLabAI.Services.Interfaces;

public record EmailSendResult(
    bool Succeeded,
    bool UsedDevFallback = false,
    string? ErrorMessage = null);

public interface IEmailService
{
    Task<EmailSendResult> SendRegistrationOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default);
}
