import type {
  AdminRefundListResponse,
  ApproveRefundRequest,
  CreateRefundRequest,
  RefundEligibilityResponse,
  RefundRequestItem,
  RejectRefundRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminRefundsFilterParams {
  status?: string;
  search?: string;
}

export const refundService = {
  getEligibility(orderId: number): Promise<RefundEligibilityResponse> {
    return apiClient.get<RefundEligibilityResponse>(
      `/api/v1/refunds/eligibility/${orderId}`,
    );
  },

  getMyRefunds(): Promise<RefundRequestItem[]> {
    return apiClient.get<RefundRequestItem[]>("/api/v1/refunds/my");
  },

  createRefundRequest(request: CreateRefundRequest): Promise<RefundRequestItem> {
    return apiClient.post<RefundRequestItem>("/api/v1/refunds", request);
  },

  withdrawRefundRequest(refundId: string): Promise<RefundRequestItem> {
    return apiClient.post<RefundRequestItem>(
      `/api/v1/refunds/${encodeURIComponent(refundId)}/withdraw`,
      {},
    );
  },

  getAdminRefunds(params?: AdminRefundsFilterParams): Promise<AdminRefundListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminRefundListResponse>(`/api/v1/admin/refunds${qs}`);
  },

  approveRefund(
    refundId: string,
    request?: ApproveRefundRequest,
  ): Promise<RefundRequestItem> {
    return apiClient.post<RefundRequestItem>(
      `/api/v1/admin/refunds/${encodeURIComponent(refundId)}/approve`,
      request ?? {},
    );
  },

  rejectRefund(
    refundId: string,
    request: RejectRefundRequest,
  ): Promise<RefundRequestItem> {
    return apiClient.post<RefundRequestItem>(
      `/api/v1/admin/refunds/${encodeURIComponent(refundId)}/reject`,
      request,
    );
  },
};
