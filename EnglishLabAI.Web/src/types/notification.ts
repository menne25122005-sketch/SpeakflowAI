export type AdminNotificationEventType =
  | "ENROLLMENT_ACTIVATED"
  | "ORDER_CREATED"
  | "ORDER_PAID"
  | "CERTIFICATE_ISSUED"
  | "COURSE_ANNOUNCEMENT"
  | "EXAM_REMINDER"
  | "SUPPORT_TICKET_CREATED"
  | "SUPPORT_TICKET_REPLIED"
  | "SUPPORT_TICKET_STATUS_UPDATED"
  | "DISCUSSION_POSTED"
  | "DISCUSSION_REPLIED"
  | "REFUND_REQUESTED"
  | "REFUND_APPROVED"
  | "REFUND_REJECTED";

export interface RealtimeNotificationPayload {
  id: string;
  type: AdminNotificationEventType;
  title: string;
  description: string;
  courseId: number;
  courseTitle: string;
  studentName: string;
  studentEmail: string;
  orderCode?: string | null;
  amount?: number | null;
  createdAt: string;
  targetUrl: string;
}

export interface AdminNotificationItem extends RealtimeNotificationPayload {
  isRead: boolean;
}

export interface AdminNotificationListResponse {
  unreadCount: number;
  totalCount: number;
  lastReadAtUtc?: string | null;
  items: AdminNotificationItem[];
}

export interface MarkAdminNotificationsReadResponse {
  lastReadAtUtc: string;
  message: string;
}
