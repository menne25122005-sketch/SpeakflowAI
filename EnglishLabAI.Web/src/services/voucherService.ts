import type {
  AdminVoucherDetailResponse,
  AdminVoucherItem,
  AdminVoucherListResponse,
  PublicCourseVoucherItem,
  UpsertVoucherRequest,
  ValidateVoucherRequest,
  ValidateVoucherResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminVouchersFilterParams {
  status?: string;
  courseId?: number;
  search?: string;
}

export const voucherService = {
  getPublicCourseVouchers(courseId: number): Promise<PublicCourseVoucherItem[]> {
    return apiClient.get<PublicCourseVoucherItem[]>(`/api/v1/vouchers/course/${courseId}`);
  },

  validateVoucher(request: ValidateVoucherRequest): Promise<ValidateVoucherResponse> {
    return apiClient.post<ValidateVoucherResponse>("/api/v1/vouchers/validate", request);
  },

  getAdminVouchers(params?: AdminVouchersFilterParams): Promise<AdminVoucherListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminVoucherListResponse>(`/api/v1/admin/vouchers${qs}`);
  },

  getAdminVoucherDetail(voucherId: string): Promise<AdminVoucherDetailResponse> {
    return apiClient.get<AdminVoucherDetailResponse>(
      `/api/v1/admin/vouchers/${encodeURIComponent(voucherId)}`,
    );
  },

  createAdminVoucher(request: UpsertVoucherRequest): Promise<AdminVoucherItem> {
    return apiClient.post<AdminVoucherItem>("/api/v1/admin/vouchers", request);
  },

  updateAdminVoucher(
    voucherId: string,
    request: UpsertVoucherRequest,
  ): Promise<AdminVoucherItem> {
    return apiClient.put<AdminVoucherItem>(
      `/api/v1/admin/vouchers/${encodeURIComponent(voucherId)}`,
      request,
    );
  },

  toggleAdminVoucherStatus(voucherId: string, isActive: boolean): Promise<AdminVoucherItem> {
    return apiClient.patch<AdminVoucherItem>(
      `/api/v1/admin/vouchers/${encodeURIComponent(voucherId)}/status`,
      { isActive },
    );
  },

  deleteAdminVoucher(voucherId: string): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(
      `/api/v1/admin/vouchers/${encodeURIComponent(voucherId)}`,
    );
  },
};
