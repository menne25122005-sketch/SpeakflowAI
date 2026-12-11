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

export interface AdminUserEnrollmentItemDto {
  enrollmentId: number;
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  activatedAt: string;
  accessStatus: string;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
}

export interface AdminUserOrderItemDto {
  orderId: number;
  orderCode: string;
  courseId: number;
  courseTitle: string;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod: string;
  transactionDate: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AdminUserQuizResultItemDto {
  quizId: number;
  quizTitle: string;
  courseTitle: string;
  attemptCount: number;
  bestScore: number;
  maxScore: number;
  bestScorePercent: number;
  latestScorePercent: number;
  passScorePercent: number;
  isPassed: boolean;
  lastSubmittedAt: string | null;
}

export interface AdminUserCertificateItemDto {
  certificateId: number;
  certificateCode: string;
  courseId: number;
  courseTitle: string;
  issuedAt: string;
  status: string;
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
  enrollments?: AdminUserEnrollmentItemDto[];
  orders?: AdminUserOrderItemDto[];
  quizResults?: AdminUserQuizResultItemDto[];
  certificates?: AdminUserCertificateItemDto[];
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

// ============================================================================
// ADMIN REPORTS DTOs (AdminDashboardController /reports)
// ============================================================================

export interface AdminReportsQuery {
  fromDate?: string;
  toDate?: string;
  courseId?: number;
}

export interface RevenueByPeriodDto {
  periodKey: string;
  periodLabel: string;
  paidOrderCount: number;
  revenue: number;
}

export interface OrderStatusBreakdownDto {
  status: string;
  count: number;
  totalAmount: number;
  percentage: number;
}

export interface CourseReportItemDto {
  courseId: number;
  courseTitle: string;
  level: string;
  status: string;
  price: number;
  paidOrders: number;
  revenue: number;
  enrolledCount: number;
  inProgressCount: number;
  completedCount: number;
  completionRatePercent: number;
  quizAttemptCount: number;
  averageQuizScorePercent: number;
  quizPassRatePercent: number;
}

export interface AdminReportsResponse {
  fromDate: string | null;
  toDate: string | null;
  courseId: number | null;
  groupBy: "day" | "month" | string;
  totalPaidRevenue: number;
  totalOrders: number;
  paidOrders: number;
  pendingOrders: number;
  failedOrders: number;
  cancelledOrders: number;
  totalEnrolled: number;
  totalInProgress: number;
  totalCompleted: number;
  overallCompletionRatePercent: number;
  totalQuizAttempts: number;
  averageQuizScorePercent: number;
  quizPassRatePercent: number;
  revenueByPeriod: RevenueByPeriodDto[];
  orderStatusBreakdown: OrderStatusBreakdownDto[];
  courseReports: CourseReportItemDto[];
}

// ============================================================================
// ADMIN LOGS DTOs (AdminLogsController /audit & /ai)
// ============================================================================

export interface AdminAuditLogQuery extends PaginationQuery {
  action?: string;
  objectType?: string;
  search?: string;
}

export interface AdminAuditLogItemResponse {
  logId: number;
  adminId: number;
  adminName: string;
  adminEmail: string;
  action: string;
  objectType: string;
  objectId: number | null;
  detailJson: string | null;
  createdAt: string;
}

export interface AdminAuditLogListResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  availableActions: string[];
  availableObjectTypes: string[];
  items: AdminAuditLogItemResponse[];
}

export interface AdminAIRequestLogQuery extends PaginationQuery {
  status?: string;
  requestType?: string;
  search?: string;
}

export interface AdminAIRequestLogItemResponse {
  requestId: number;
  requestType: string;
  relatedId: number | null;
  requestedByUserId: number | null;
  requestedByName: string | null;
  requestedByEmail: string | null;
  modelName: string | null;
  status: string;
  httpStatusCode: number | null;
  latencyMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface AdminAIRequestLogListResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  successCount: number;
  failedCount: number;
  items: AdminAIRequestLogItemResponse[];
}
