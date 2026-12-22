import type {
  AdminReplySupportTicketRequest,
  AdminSupportTicketListResponse,
  CreateSupportTicketRequest,
  ReplySupportTicketRequest,
  StudentSupportTicketListResponse,
  SupportAiChatRequest,
  SupportAiChatResponse,
  SupportFaqResponse,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
  UpdateSupportTicketStatusRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export const supportService = {
  aiChat(payload: SupportAiChatRequest): Promise<SupportAiChatResponse> {
    return apiClient.post<SupportAiChatResponse>("/api/v1/support/ai-chat", payload);
  },

  getFaq(): Promise<SupportFaqResponse> {
    return apiClient.get<SupportFaqResponse>("/api/v1/support/faq", { skipAuthHeader: true });
  },

  getMyTickets(status?: SupportTicketStatus | ""): Promise<StudentSupportTicketListResponse> {
    const qs = buildQueryString({ status: status || undefined });
    return apiClient.get<StudentSupportTicketListResponse>(`/api/v1/support/tickets/my${qs}`);
  },

  getMyTicketById(ticketId: string): Promise<SupportTicket> {
    return apiClient.get<SupportTicket>(`/api/v1/support/tickets/${encodeURIComponent(ticketId)}`);
  },

  createTicket(payload: CreateSupportTicketRequest): Promise<SupportTicket> {
    return apiClient.post<SupportTicket>("/api/v1/support/tickets", payload);
  },

  replyMyTicket(ticketId: string, payload: ReplySupportTicketRequest): Promise<SupportTicket> {
    return apiClient.post<SupportTicket>(
      `/api/v1/support/tickets/${encodeURIComponent(ticketId)}/reply`,
      payload,
    );
  },

  getAdminTickets(params?: {
    status?: SupportTicketStatus | "";
    category?: SupportTicketCategory | "";
    search?: string;
  }): Promise<AdminSupportTicketListResponse> {
    const qs = buildQueryString({
      status: params?.status || undefined,
      category: params?.category || undefined,
      search: params?.search?.trim() || undefined,
    });
    return apiClient.get<AdminSupportTicketListResponse>(`/api/v1/admin/support/tickets${qs}`);
  },

  replyAdminTicket(
    ticketId: string,
    payload: AdminReplySupportTicketRequest,
  ): Promise<SupportTicket> {
    return apiClient.post<SupportTicket>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/reply`,
      payload,
    );
  },

  updateAdminTicketStatus(
    ticketId: string,
    payload: UpdateSupportTicketStatusRequest,
  ): Promise<SupportTicket> {
    return apiClient.patch<SupportTicket>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/status`,
      payload,
    );
  },
};
