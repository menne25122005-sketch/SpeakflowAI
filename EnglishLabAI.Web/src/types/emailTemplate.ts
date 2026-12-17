export interface EmailTemplateKeyItem {
  key: string;
  label: string;
  sampleValue: string;
  isUrl: boolean;
}

export interface EmailTemplateResponse {
  code: string;
  name: string;
  description: string;
  isEnabled: boolean;
  subject: string;
  bodyHtml: string;
  updatedAt: string;
  availableKeys: EmailTemplateKeyItem[];
  sampleData: Record<string, string>;
  previewSubject: string;
  previewBodyHtml: string;
}

export interface AdminUpdateEmailTemplateRequest {
  isEnabled: boolean;
  subject: string;
  bodyHtml: string;
}

export interface AdminTestSendEmailRequest {
  recipientEmail: string;
}

export interface AdminTestSendEmailResponse {
  succeeded: boolean;
  usedDevFallback: boolean;
  message: string;
  recipientEmail: string;
  renderedSubject: string;
}
