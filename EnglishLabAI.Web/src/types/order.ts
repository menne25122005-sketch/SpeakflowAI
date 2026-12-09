export interface CreateOrderRequest {
  courseId: number;
  paymentMethod?: string | null;
  note?: string | null;
}

export interface SimulatePaymentRequest {
  outcome: "Success" | "Failed";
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
  totalAmount: number;
  status: "Pending" | "Paid" | "Failed" | "Cancelled" | string;
  paymentMethod: string;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
  isEnrolled: boolean;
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
  totalPaidRevenue: number;
  orders: AdminOrderListItemResponse[];
}
