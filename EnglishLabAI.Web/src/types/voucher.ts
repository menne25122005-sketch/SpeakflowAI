export type VoucherDiscountType = "Percentage" | "FixedAmount";

export type VoucherLifecycleState =
  | "Active"
  | "Scheduled"
  | "Expired"
  | "Exhausted"
  | "Disabled";

export type VoucherUsageStatus = "Reserved" | "Redeemed" | "Released";

export interface PublicCourseVoucherItem {
  voucherId: string;
  code: string;
  name: string;
  description?: string | null;
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  endAt?: string | null;
  remainingUses?: number | null;
  estimatedDiscountAmount: number;
  estimatedFinalAmount: number;
}

export interface ValidateVoucherRequest {
  courseId: number;
  code: string;
}

export interface ValidateVoucherResponse {
  isValid: boolean;
  message: string;
  voucherId?: string | null;
  code: string;
  name?: string | null;
  discountType?: VoucherDiscountType | null;
  discountValue?: number | null;
  maxDiscountAmount?: number | null;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
}

export interface ApplyOrderVoucherRequest {
  code?: string | null;
}

export interface AdminVoucherItem {
  voucherId: string;
  code: string;
  name: string;
  description?: string | null;
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  applyToAllCourses: boolean;
  applicableCourseIds: number[];
  applicableCourseTitles: string[];
  startAt?: string | null;
  endAt?: string | null;
  maxTotalUses: number;
  maxUsesPerUser: number;
  isActive: boolean;
  isPublic: boolean;
  lifecycleState: VoucherLifecycleState;
  redeemedCount: number;
  reservedCount: number;
  totalDiscountGiven: number;
  createdAt: string;
  updatedAt?: string | null;
}

export interface AdminVoucherListResponse {
  totalCount: number;
  activeCount: number;
  totalRedeemedUses: number;
  totalDiscountGiven: number;
  vouchers: AdminVoucherItem[];
}

export interface AdminVoucherUsageItem {
  usageId: string;
  voucherId: string;
  voucherCode: string;
  orderId: number;
  orderCode: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  courseId: number;
  courseTitle: string;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
  status: VoucherUsageStatus;
  createdAt: string;
  redeemedAt?: string | null;
}

export interface AdminVoucherDetailResponse {
  voucher: AdminVoucherItem;
  usages: AdminVoucherUsageItem[];
}

export interface UpsertVoucherRequest {
  code: string;
  name: string;
  description?: string | null;
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  applyToAllCourses: boolean;
  applicableCourseIds: number[];
  startAt?: string | null;
  endAt?: string | null;
  maxTotalUses: number;
  maxUsesPerUser: number;
  isActive: boolean;
  isPublic: boolean;
}
