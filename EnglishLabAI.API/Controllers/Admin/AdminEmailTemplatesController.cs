using EnglishLabAI.Common;
using EnglishLabAI.DTOs.EmailTemplates;
using EnglishLabAI.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLabAI.Controllers.Admin;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/email-templates")]
public class AdminEmailTemplatesController : ControllerBase
{
    private readonly IEmailTemplateStore _templateStore;
    private readonly IEmailService _emailService;
    private readonly IAuditLogService _auditLogService;

    public AdminEmailTemplatesController(
        IEmailTemplateStore templateStore,
        IEmailService emailService,
        IAuditLogService auditLogService)
    {
        _templateStore = templateStore;
        _emailService = emailService;
        _auditLogService = auditLogService;
    }

    [HttpGet]
    [ProducesResponseType(typeof(List<EmailTemplateResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetTemplates(CancellationToken cancellationToken)
    {
        var items = await _templateStore.GetAllResponsesAsync(
            _emailService.GetFrontendBaseUrl(),
            cancellationToken);

        return Ok(items);
    }

    [HttpPut("{code}")]
    [ProducesResponseType(typeof(EmailTemplateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateTemplate(
        string code,
        [FromBody] AdminUpdateEmailTemplateRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _templateStore.UpdateAsync(
            code,
            request.IsEnabled,
            request.Subject,
            request.BodyHtml,
            _emailService.GetFrontendBaseUrl(),
            cancellationToken);

        if (updated is null)
        {
            return Problem(
                title: "Không tìm thấy biểu mẫu email",
                detail: $"Không tồn tại biểu mẫu email với mã '{code}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        await _auditLogService.LogAsync(
            User.GetRequiredUserId(),
            "UpdateEmailTemplate",
            "EmailTemplate",
            null,
            new
            {
                updated.Code,
                updated.IsEnabled,
                updated.Subject,
                BodyLength = updated.BodyHtml.Length
            },
            cancellationToken);

        return Ok(updated);
    }

    [HttpPost("{code}/reset")]
    [ProducesResponseType(typeof(EmailTemplateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ResetTemplate(
        string code,
        CancellationToken cancellationToken)
    {
        var reset = await _templateStore.ResetAsync(
            code,
            _emailService.GetFrontendBaseUrl(),
            cancellationToken);

        if (reset is null)
        {
            return Problem(
                title: "Không tìm thấy biểu mẫu email",
                detail: $"Không tồn tại biểu mẫu email với mã '{code}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        await _auditLogService.LogAsync(
            User.GetRequiredUserId(),
            "ResetEmailTemplate",
            "EmailTemplate",
            null,
            new
            {
                reset.Code,
                reset.IsEnabled,
                reset.Subject
            },
            cancellationToken);

        return Ok(reset);
    }

    [HttpPost("{code}/test-send")]
    [ProducesResponseType(typeof(AdminTestSendEmailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> TestSend(
        string code,
        [FromBody] AdminTestSendEmailRequest request,
        CancellationToken cancellationToken)
    {
        var existing = await _templateStore.GetByCodeAsync(code, cancellationToken);
        if (existing is null)
        {
            return Problem(
                title: "Không tìm thấy biểu mẫu email",
                detail: $"Không tồn tại biểu mẫu email với mã '{code}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var result = await _emailService.SendTestTemplateEmailAsync(
            existing.Code,
            request.RecipientEmail,
            cancellationToken);

        await _auditLogService.LogAsync(
            User.GetRequiredUserId(),
            "TestSendEmailTemplate",
            "EmailTemplate",
            null,
            new
            {
                existing.Code,
                result.RecipientEmail,
                result.Succeeded,
                result.Message
            },
            cancellationToken);

        if (!result.Succeeded)
        {
            return Problem(
                title: "Gửi thử email không thành công",
                detail: result.Message,
                statusCode: StatusCodes.Status400BadRequest);
        }

        return Ok(result);
    }
}
