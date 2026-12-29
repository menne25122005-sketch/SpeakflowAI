export interface CreateOrderRequest {
  courseId: number;
  paymentMethod?: string | null;
  note?: string | null;
  voucherCode?: string | null;
}

export interface SimulatePaymentRequest {
  outcome: "Success" | "Failed";
}

export interface CancelOrderRequest {
  reason?: string | null;
}

export interface AdminConfirmOrderRequest {
  note?: string | null;
}

export interface PaymentTransactionItemResponse {
  transactionId: number;
  provider: string;
  providerReference: string;
  amount: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export interface SandboxPaymentInstructionResponse {
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  transferContent: string;
  amount: number;
  qrPayload: string;
}

export interface OrderListItemResponse {
  orderId: number;
  orderCode: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseThumbnailUrl: string | null;
  courseLevel: string;
  totalAmount: number;
  originalAmount?: number;
  voucherCode?: string | null;
  discountAmount?: number;
  status: "Pending" | "Paid" | "Failed" | "Cancelled" | "Refunded" | string;
  paymentMethod: string;
  note: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  isEnrolled: boolean;
  refundStatus?: string | null;
  refundId?: string | null;
}

export interface MyOrderListResponse {
  totalOrders: number;
  paidCount: number;
  pendingCount: number;
  failedCount: number;
  cancelledCount: number;
  refundedCount?: number;
  totalSpent: number;
  orders: OrderListItemResponse[];
}

export interface OrderDetailResponse extends OrderListItemResponse {
  userId: number;
  studentName: string;
  studentEmail: string;
  alreadyActivated: boolean;
  paymentInstruction: SandboxPaymentInstructionResponse | null;
  transactions: PaymentTransactionItemResponse[];
}

export interface AdminOrderListItemResponse {
  orderId: number;
  orderCode: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  courseId: number;
  courseTitle: string;
  totalAmount: number;
  originalAmount?: number;
  voucherCode?: string | null;
  discountAmount?: number;
  status: "Pending" | "Paid" | "Failed" | "Cancelled" | string;
  paymentMethod: string;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
  hasActiveEnrollment: boolean;
}

export interface AdminOrderListResponse {
  totalOrders: number;
  pendingOrders: number;
  paidOrders: number;
  failedOrders: number;
  refundedOrders?: number;
  totalPaidRevenue: number;
  orders: AdminOrderListItemResponse[];
}
