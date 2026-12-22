using EnglishLabAI.DTOs.Support;

namespace EnglishLabAI.Services.Interfaces;

public interface ISupportAssistantService
{
    Task<SupportAiChatResponse> ChatAsync(
        SupportAiChatRequest request,
        int? currentUserId,
        CancellationToken cancellationToken = default);
}

public interface ISupportTicketStore
{
    Task<List<SupportTicketDto>> GetAllAsync(CancellationToken cancellationToken = default);

    Task<SupportTicketDto?> GetByIdAsync(string ticketId, CancellationToken cancellationToken = default);

    Task<SupportTicketDto> CreateAsync(SupportTicketDto ticket, CancellationToken cancellationToken = default);

    Task<SupportTicketDto?> UpdateAsync(
        string ticketId,
        Action<SupportTicketDto> mutator,
        CancellationToken cancellationToken = default);
}

public sealed record SupportTicketOperationResult(
    bool Succeeded,
    int StatusCode,
    SupportTicketDto? Ticket = null,
    string? ErrorMessage = null);

public interface ISupportTicketService
{
    SupportFaqResponse GetFaq();

    Task<StudentSupportTicketListResponse> GetMyTicketsAsync(
        int userId,
        string? status,
        CancellationToken cancellationToken = default);

    Task<SupportTicketOperationResult> GetMyTicketByIdAsync(
        int userId,
        string ticketId,
        CancellationToken cancellationToken = default);

    Task<SupportTicketOperationResult> CreateTicketAsync(
        int userId,
        CreateSupportTicketRequest request,
        CancellationToken cancellationToken = default);

    Task<SupportTicketOperationResult> ReplyAsStudentAsync(
        int userId,
        string ticketId,
        ReplySupportTicketRequest request,
        CancellationToken cancellationToken = default);

    Task<AdminSupportTicketListResponse> GetAdminTicketsAsync(
        string? status,
        string? category,
        string? search,
        CancellationToken cancellationToken = default);

    Task<SupportTicketOperationResult> ReplyAsAdminAsync(
        int adminId,
        string ticketId,
        AdminReplySupportTicketRequest request,
        CancellationToken cancellationToken = default);

    Task<SupportTicketOperationResult> UpdateStatusAsAdminAsync(
        int adminId,
        string ticketId,
        UpdateSupportTicketStatusRequest request,
        CancellationToken cancellationToken = default);
}
