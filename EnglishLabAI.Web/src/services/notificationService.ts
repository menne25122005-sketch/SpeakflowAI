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

  markAdminNotificationsRead(upToUtc?: string): Promise<MarkAdminNotificationsReadResponse> {
    return apiClient.post<MarkAdminNotificationsReadResponse>(
      "/api/v1/admin/notifications/mark-read",
      upToUtc ? { upToUtc } : {},
    );
  },
};
