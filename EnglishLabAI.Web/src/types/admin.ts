import type { UserRole, UserStatus } from "./auth";
import type { PaginationQuery } from "./common";

// ============================================================================
// ADMIN USERS DTOs (AdminUsersController)
// ============================================================================

export interface AdminUserListQuery extends PaginationQuery {
  search?: string;
  statusFilter?: UserStatus | "";
}

export interface AdminUserListItemResponse {
  userId: number;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  enrollmentCount: number;
  orderCount: number;
}

export interface AdminUserListResponse {
  search: string | null;
  statusFilter: string | null;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  items: AdminUserListItemResponse[];
}

export interface AdminUserDetailResponse {
  userId: number;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string | null;
  activeEnrollmentsCount: number;
  totalOrdersCount: number;
  completedAttemptsCount: number;
  certificatesCount: number;
}

export interface AdminUpdateUserRequest {
  fullName: string;
  phoneNumber?: string | null;
  status: UserStatus;
}

// ============================================================================
// ADMIN DASHBOARD DTOs (AdminDashboardController)
// ============================================================================

export interface RecentAuditLogItemDto {
  logId: number;
  adminName: string;
  action: string;
  objectType: string;
  objectId: number | null;
  createdAt: string;
}

export interface AdminDashboardResponse {
  totalStudents: number;
  activeStudents: number;
  lockedStudents: number;
  totalCourses: number;
  publishedCourses: number;
  totalOrders: number;
  paidOrders: number;
  totalRevenue: number;
  enrolledCount?: number;
  inProgressCount?: number;
  completedCount?: number;
  pendingAiDrafts: number;
  totalCertificates: number;
  recentAuditLogs: RecentAuditLogItemDto[];
}
