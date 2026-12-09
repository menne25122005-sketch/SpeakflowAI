import type {
  AdminDashboardResponse,
  AdminUpdateUserRequest,
  AdminUserDetailResponse,
  AdminUserListQuery,
  AdminUserListResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

const ADMIN_USERS_BASE = "/api/v1/admin/users";
const ADMIN_DASHBOARD_BASE = "/api/v1/admin/dashboard";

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
};
