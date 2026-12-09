/**
 * Chuẩn lỗi RFC 7807 ProblemDetails mà EnglishLabAI.API trả về
 * từ GlobalExceptionMiddleware, OnChallenge/OnForbidden và Controller.Problem().
 */
export interface ProblemDetails {
  type?: string | null;
  title?: string | null;
  status?: number | null;
  detail?: string | null;
  instance?: string | null;
  traceId?: string | null;
  errors?: Record<string, string[]>;
}

/**
 * Phản hồi thông báo đơn giản (ví dụ: POST /api/v1/auth/logout, POST /api/v1/auth/change-password).
 */
export interface MessageResponse {
  message: string;
}

/**
 * Tham số phân trang dùng chung cho các danh sách có phân trang.
 */
export interface PaginationQuery {
  page?: number;
  pageSize?: number;
}
