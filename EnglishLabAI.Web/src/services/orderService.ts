import type {
  AdminConfirmOrderRequest,
  AdminOrderListResponse,
  CancelOrderRequest,
  CreateOrderRequest,
  MyOrderListResponse,
  OrderDetailResponse,
  SimulatePaymentRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminOrdersFilterParams {
  status?: string;
  search?: string;
}

export interface MyOrdersFilterParams {
  status?: string;
  search?: string;
}

export const orderService = {
  createOrder(request: CreateOrderRequest): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>("/api/v1/orders", request);
  },

  getMyOrders(params?: MyOrdersFilterParams): Promise<MyOrderListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<MyOrderListResponse>(`/api/v1/orders/my${qs}`);
  },

  getOrderDetail(orderId: number): Promise<OrderDetailResponse> {
    return apiClient.get<OrderDetailResponse>(`/api/v1/orders/${orderId}`);
  },

  simulatePayment(
    orderId: number,
    request: SimulatePaymentRequest = { outcome: "Success" },
  ): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>(
      `/api/v1/orders/${orderId}/simulate-payment`,
      request,
    );
  },

  cancelOrder(
    orderId: number,
    request?: CancelOrderRequest,
  ): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>(
      `/api/v1/orders/${orderId}/cancel`,
      request ?? {},
    );
  },

  applyOrderVoucher(
    orderId: number,
    code?: string | null,
  ): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>(
      `/api/v1/orders/${orderId}/voucher`,
      { code: code ?? null },
    );
  },

  getAdminOrders(params?: AdminOrdersFilterParams): Promise<AdminOrderListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminOrderListResponse>(`/api/v1/admin/orders${qs}`);
  },

  confirmOrderByAdmin(
    orderId: number,
    request?: AdminConfirmOrderRequest,
  ): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>(
      `/api/v1/admin/orders/${orderId}/confirm`,
      request ?? {},
    );
  },
};
