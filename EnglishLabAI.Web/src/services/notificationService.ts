import { apiClient, buildQueryString } from "./apiClient";
import type {
  AdminNotificationEventType,
  AdminNotificationListResponse,
  MarkAdminNotificationsReadResponse,
} from "@/types";

export const notificationService = {
  getAdminNotifications(params?: {
    limit?: number;
    courseId?: number;
    type?: AdminNotificationEventType | "";
  }): Promise<AdminNotificationListResponse> {
    const query = buildQueryString({
      limit: params?.limit ?? 20,
      courseId: params?.courseId,
      type: params?.type || undefined,
    });
    return apiClient.get<AdminNotificationListResponse>(`/api/v1/admin/notifications${query}`);
  },

  markAdminNotificationsRead(options?: {
    upToUtc?: string;
    notificationId?: string;
  }): Promise<MarkAdminNotificationsReadResponse> {
    const body: Record<string, string> = {};
    if (options?.notificationId) body.notificationId = options.notificationId;
    if (options?.upToUtc) body.upToUtc = options.upToUtc;
    return apiClient.post<MarkAdminNotificationsReadResponse>(
      "/api/v1/admin/notifications/mark-read",
      body,
    );
  },
};
