import type {
  AdminAIRequestLogListResponse,
  AdminAIRequestLogQuery,
  AdminAuditLogListResponse,
  AdminAuditLogQuery,
  AdminDashboardResponse,
  AdminReportsQuery,
  AdminReportsResponse,
  AdminUpdateUserRequest,
  AdminUserDetailResponse,
  AdminUserListQuery,
  AdminUserListResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

const ADMIN_USERS_BASE = "/api/v1/admin/users";
const ADMIN_DASHBOARD_BASE = "/api/v1/admin/dashboard";
const ADMIN_LOGS_BASE = "/api/v1/admin/logs";

export const adminService = {
  // AdminUsersController
  getUsers(query?: AdminUserListQuery): Promise<AdminUserListResponse> {
    const qs = buildQueryString({
      search: query?.search,
      statusFilter: query?.statusFilter,
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return apiClient.get<AdminUserListResponse>(`${ADMIN_USERS_BASE}${qs}`);
  },

  getUserDetail(userId: number): Promise<AdminUserDetailResponse> {
    return apiClient.get<AdminUserDetailResponse>(`${ADMIN_USERS_BASE}/${userId}`);
  },

  updateUser(userId: number, payload: AdminUpdateUserRequest): Promise<AdminUserDetailResponse> {
    return apiClient.put<AdminUserDetailResponse>(`${ADMIN_USERS_BASE}/${userId}`, payload);
  },

  toggleUserStatus(userId: number): Promise<AdminUserDetailResponse> {
    return apiClient.patch<AdminUserDetailResponse>(`${ADMIN_USERS_BASE}/${userId}/toggle-status`);
  },

  // AdminDashboardController
  getDashboardSummary(): Promise<AdminDashboardResponse> {
    return apiClient.get<AdminDashboardResponse>(ADMIN_DASHBOARD_BASE);
  },

  getReports(query?: AdminReportsQuery): Promise<AdminReportsResponse> {
    const qs = buildQueryString({
      fromDate: query?.fromDate,
      toDate: query?.toDate,
      courseId: query?.courseId,
    });
    return apiClient.get<AdminReportsResponse>(`${ADMIN_DASHBOARD_BASE}/reports${qs}`);
  },

  // AdminLogsController
  getAuditLogs(query?: AdminAuditLogQuery): Promise<AdminAuditLogListResponse> {
    const qs = buildQueryString({
      action: query?.action,
      objectType: query?.objectType,
      search: query?.search,
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return apiClient.get<AdminAuditLogListResponse>(`${ADMIN_LOGS_BASE}/audit${qs}`);
  },

  getAIRequestLogs(query?: AdminAIRequestLogQuery): Promise<AdminAIRequestLogListResponse> {
    const qs = buildQueryString({
      status: query?.status,
      requestType: query?.requestType,
      search: query?.search,
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return apiClient.get<AdminAIRequestLogListResponse>(`${ADMIN_LOGS_BASE}/ai${qs}`);
  },
};
