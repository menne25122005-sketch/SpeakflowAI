export type RefundRequestStatus = "Pending" | "Approved" | "Rejected" | "Withdrawn";

export type RefundReasonCode =
  | "WRONG_COURSE"
  | "CONTENT_MISMATCH"
  | "DUPLICATE_ORDER"
  | "OTHER";

export interface RefundRequestItem {
  refundId: string;
  orderId: number;
  orderCode: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  refundAmount: number;
  originalAmount: number;
  voucherCode?: string | null;
  discountAmount: number;
  courseProgressAtRequest: number;
  reasonCode: RefundReasonCode;
  reasonLabel: string;
  reasonDetail: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  status: RefundRequestStatus;
  adminNote?: string | null;
  transferReference?: string | null;
  reviewedByName?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface RefundEligibilityResponse {
  orderId: number;
  orderCode: string;
  isEligible: boolean;
  ineligibleReason?: string | null;
  refundAmount: number;
  paidAt?: string | null;
  daysSincePaid: number;
  maxRefundDays: number;
  courseProgressPercent: number;
  maxProgressPercent: number;
  hasValidCertificate: boolean;
  existingRefund?: RefundRequestItem | null;
}

export interface AdminRefundListResponse {
  totalCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalRefundedAmount: number;
  items: RefundRequestItem[];
}

export interface CreateRefundRequest {
  orderId: number;
  reasonCode: RefundReasonCode;
  reasonDetail: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}

export interface ApproveRefundRequest {
  transferReference?: string | null;
  adminNote?: string | null;
}

export interface RejectRefundRequest {
  adminNote: string;
}
