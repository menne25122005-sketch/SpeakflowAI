import type {
  AdminConfirmOrderRequest,
  AdminOrderListResponse,
  CreateOrderRequest,
  OrderDetailResponse,
  OrderListItemResponse,
  SimulatePaymentRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminOrdersFilterParams {
  status?: string;
  search?: string;
}

export const orderService = {
  createOrder(request: CreateOrderRequest): Promise<OrderDetailResponse> {
    return apiClient.post<OrderDetailResponse>("/api/v1/orders", request);
  },

  getMyOrders(): Promise<OrderListItemResponse[]> {
    return apiClient.get<OrderListItemResponse[]>("/api/v1/orders/my");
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
