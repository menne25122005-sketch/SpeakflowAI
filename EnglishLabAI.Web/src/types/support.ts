export type SupportTicketCategory =
  | "Payment"
  | "CourseVideo"
  | "ExamCertificate"
  | "Account"
  | "Other";

export type SupportTicketStatus = "Open" | "InProgress" | "Resolved" | "Closed";

export interface SupportChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface SupportAiChatRequest {
  message: string;
  history?: SupportChatHistoryItem[];
}

export interface SuggestedCourseItem {
  id: number;
  slug: string;
  title: string;
  level: string;
  price: number;
}

export interface SupportAiChatResponse {
  reply: string;
  suggestedCourses: SuggestedCourseItem[];
  shouldEscalateToTicket: boolean;
  isFallback: boolean;
}

export interface SupportFaqItem {
  id: string;
  category: string;
  categoryLabel: string;
  question: string;
  answer: string;
}

export interface SupportFaqGroup {
  category: string;
  categoryLabel: string;
  items: SupportFaqItem[];
}

export interface SupportFaqResponse {
  groups: SupportFaqGroup[];
}

export interface SupportTicketMessage {
  id: string;
  senderRole: "Student" | "Admin";
  senderName: string;
  content: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketCode: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  category: SupportTicketCategory;
  subject: string;
  courseId?: number | null;
  courseTitle?: string | null;
  orderCode?: string | null;
  status: SupportTicketStatus;
  createdAt: string;
  updatedAt: string;
  messages: SupportTicketMessage[];
}

export interface CreateSupportTicketRequest {
  category: SupportTicketCategory;
  subject: string;
  content: string;
  courseId?: number | null;
  orderCode?: string | null;
}

export interface ReplySupportTicketRequest {
  content: string;
}

export interface AdminReplySupportTicketRequest {
  content: string;
  status?: SupportTicketStatus | null;
}

export interface UpdateSupportTicketStatusRequest {
  status: SupportTicketStatus;
}

export interface StudentSupportTicketListResponse {
  totalCount: number;
  openCount: number;
  items: SupportTicket[];
}

export interface AdminSupportTicketKpi {
  totalCount: number;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
}

export interface AdminSupportTicketListResponse {
  kpi: AdminSupportTicketKpi;
  items: SupportTicket[];
}
