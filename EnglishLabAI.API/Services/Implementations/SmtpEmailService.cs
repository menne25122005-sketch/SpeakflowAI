using System.Net;
using System.Net.Mail;
using System.Text;
using EnglishLabAI.Options;
using EnglishLabAI.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace EnglishLabAI.Services.Implementations;

public class SmtpEmailService : IEmailService
{
    private readonly EmailOptions _options;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<SmtpEmailService> _logger;

    public SmtpEmailService(
        IOptions<EmailOptions> options,
        IHostEnvironment environment,
        ILogger<SmtpEmailService> logger)
    {
        _options = options.Value;
        _environment = environment;
        _logger = logger;
    }

    public async Task<EmailSendResult> SendRegistrationOtpAsync(
        string toEmail,
        string? recipientName,
        string otpCode,
        int expiryMinutes,
        CancellationToken cancellationToken = default)
    {
        var username = _options.Username?.Trim() ?? string.Empty;
        var password = (_options.Password ?? string.Empty).Replace(" ", string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning(
                    "[DEV EMAIL OTP] Chưa cấu hình Email:Username / Email:Password (Gmail App Password). " +
                    "Mã xác nhận đăng ký cho {Email} là: {OtpCode} (hiệu lực {Minutes} phút).",
                    toEmail,
                    otpCode,
                    expiryMinutes);
                return new EmailSendResult(Succeeded: true, UsedDevFallback: true);
            }

            _logger.LogError("Thiếu cấu hình SMTP (Email:Username hoặc Email:Password) ở môi trường Production.");
            return new EmailSendResult(
                Succeeded: false,
                ErrorMessage: "Hệ thống gửi email xác nhận chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
        }

        var fromEmail = string.IsNullOrWhiteSpace(_options.FromEmail) ? username : _options.FromEmail.Trim();
        var fromName = string.IsNullOrWhiteSpace(_options.FromName) ? "English Lab AI" : _options.FromName.Trim();
        var safeRecipient = string.IsNullOrWhiteSpace(recipientName) ? "bạn" : WebUtility.HtmlEncode(recipientName.Trim());
        var safeBrand = WebUtility.HtmlEncode(fromName);
        var safeCode = WebUtility.HtmlEncode(otpCode);

        var htmlBody = $"""
            <!DOCTYPE html>
            <html lang="vi">
            <head>
              <meta charset="UTF-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            </head>
            <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
              <div style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
                <div style="padding:20px 24px;border-bottom:1px solid #E2E8F0;background-color:#1D4ED8;color:#FFFFFF;">
                  <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">{safeBrand}</div>
                  <div style="font-size:12px;opacity:0.9;margin-top:4px;">Xác nhận địa chỉ email đăng ký tài khoản</div>
                </div>
                <div style="padding:24px;">
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Xin chào <strong>{safeRecipient}</strong>,</p>
                  <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
                    Vui lòng sử dụng mã xác nhận 6 chữ số dưới đây để hoàn tất đăng ký tài khoản học viên trên <strong>{safeBrand}</strong>:
                  </p>
                  <div style="margin:20px 0;padding:16px;text-align:center;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;">
                    <span style="font-family:Consolas,Monaco,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#1D4ED8;">{safeCode}</span>
                  </div>
                  <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#334155;">
                    Mã có hiệu lực trong <strong>{expiryMinutes} phút</strong> và chỉ dùng được một lần.
                  </p>
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
                    Nếu bạn không thực hiện yêu cầu đăng ký này, vui lòng bỏ qua email này và không chia sẻ mã cho bất kỳ ai.
                  </p>
                </div>
                <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background-color:#F8FAFC;font-size:11px;color:#64748B;text-align:center;">
                  © {DateTime.UtcNow.Year} {safeBrand} · Email tự động, vui lòng không trả lời.
                </div>
              </div>
            </body>
            </html>
            """;

        try
        {
            using var message = new MailMessage
            {
                From = new MailAddress(fromEmail, fromName, Encoding.UTF8),
                Subject = $"[{fromName}] Mã xác nhận đăng ký: {otpCode}",
                SubjectEncoding = Encoding.UTF8,
                Body = htmlBody,
                BodyEncoding = Encoding.UTF8,
                IsBodyHtml = true
            };
            message.To.Add(new MailAddress(toEmail));

            using var smtp = new SmtpClient(_options.SmtpHost, _options.SmtpPort)
            {
                EnableSsl = _options.EnableSsl,
                DeliveryMethod = SmtpDeliveryMethod.Network,
                UseDefaultCredentials = false,
                Credentials = new NetworkCredential(username, password),
                Timeout = 15000
            };

            await smtp.SendMailAsync(message, cancellationToken);
            _logger.LogInformation("Đã gửi email OTP đăng ký tới {Email} qua {Host}:{Port}.", toEmail, _options.SmtpHost, _options.SmtpPort);
            return new EmailSendResult(Succeeded: true, UsedDevFallback: false);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Gửi email OTP qua SMTP ({Host}:{Port}) thất bại cho {Email}.", _options.SmtpHost, _options.SmtpPort, toEmail);
            return new EmailSendResult(
                Succeeded: false,
                ErrorMessage: "Không thể gửi email xác nhận lúc này. Vui lòng kiểm tra cấu hình Gmail SMTP (App Password) hoặc thử lại sau.");
        }
    }
}
