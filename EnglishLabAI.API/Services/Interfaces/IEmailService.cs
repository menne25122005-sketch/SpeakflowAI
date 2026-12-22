using EnglishLabAI.DTOs.EmailTemplates;

namespace EnglishLabAI.Services.Interfaces;

public record EmailSendResult(
    bool Succeeded,
    bool UsedDevFallback = false,
    string? ErrorMessage = null);

public sealed record CourseEnrolledEmailData(
    string StudentEmail,
    string StudentName,
    int CourseId,
    string CourseTitle,
    string OrderCode,
    decimal Amount,
    DateTime ActivatedAtUtc);

public sealed record CertificateIssuedEmailData(
    string StudentEmail,
    string StudentName,
    string CourseTitle,
    string CertificateTitle,
    string CertificateCode,
    DateTime IssuedAtUtc);

public sealed record CourseAnnouncementEmailData(
    string StudentEmail,
    string StudentName,
    int CourseId,
    string CourseTitle,
    string AnnouncementTitle,
    string AnnouncementMessage,
    string SenderName);

public sealed record SupportTicketReplyEmailData(
    string StudentEmail,
    string StudentName,
    string TicketId,
    string TicketCode,
    string TicketSubject,
    string ReplyContent,
    string AdminName,
    string TicketStatusLabel);

public interface IEmailService
{
    string GetFrontendBaseUrl();

    Task<EmailSendResult> SendRegistrationOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default);

    Task<EmailSendResult> SendPasswordResetOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default);

    Task<EmailSendResult> SendCourseEnrolledEmailAsync(
        CourseEnrolledEmailData data,
        CancellationToken cancellationToken = default);

    Task<EmailSendResult> SendCertificateIssuedEmailAsync(
        CertificateIssuedEmailData data,
        CancellationToken cancellationToken = default);

    Task<EmailSendResult> SendCourseAnnouncementEmailAsync(
        CourseAnnouncementEmailData data,
        CancellationToken cancellationToken = default);

    Task<EmailSendResult> SendSupportTicketReplyEmailAsync(
        SupportTicketReplyEmailData data,
        CancellationToken cancellationToken = default);

    Task<AdminTestSendEmailResponse> SendTestTemplateEmailAsync(
        string templateCode,
        string recipientEmail,
        CancellationToken cancellationToken = default);
}
