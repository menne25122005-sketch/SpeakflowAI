import type {
  AdminTestSendEmailRequest,
  AdminTestSendEmailResponse,
  AdminUpdateEmailTemplateRequest,
  EmailTemplateResponse,
} from "@/types";
import { apiClient } from "./apiClient";

const BASE = "/api/v1/admin/email-templates";

export const emailTemplateService = {
  getTemplates(): Promise<EmailTemplateResponse[]> {
    return apiClient.get<EmailTemplateResponse[]>(BASE);
  },

  updateTemplate(
    code: string,
    payload: AdminUpdateEmailTemplateRequest,
  ): Promise<EmailTemplateResponse> {
    return apiClient.put<EmailTemplateResponse>(`${BASE}/${encodeURIComponent(code)}`, payload);
  },

  resetTemplate(code: string): Promise<EmailTemplateResponse> {
    return apiClient.post<EmailTemplateResponse>(
      `${BASE}/${encodeURIComponent(code)}/reset`,
      {},
    );
  },

  testSend(
    code: string,
    payload: AdminTestSendEmailRequest,
  ): Promise<AdminTestSendEmailResponse> {
    return apiClient.post<AdminTestSendEmailResponse>(
      `${BASE}/${encodeURIComponent(code)}/test-send`,
      payload,
    );
  },
};
