"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useToast } from "@/contexts/ToastContext";
import { USER_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService, refundService, voucherService } from "@/services";
import type {
  OrderDetailResponse,
  PublicCourseVoucherItem,
  RealtimeNotificationPayload,
  RefundEligibilityResponse,
  RefundReasonCode,
} from "@/types";

function getOrderStatusMeta(status: string): { label: string; badgeClass: string; dotClass: string } {
  switch (status) {
    case "Paid":
      return {
        label: "Đã thanh toán",
        badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
        dotClass: "bg-emerald-500",
      };
    case "Pending":
      return {
        label: "Chờ thanh toán",
        badgeClass: "border-amber-200 bg-amber-100 text-amber-800",
        dotClass: "bg-amber-700",
      };
    case "Failed":
      return {
        label: "Thanh toán thất bại",
        badgeClass: "border-red-200 bg-red-50 text-red-700",
        dotClass: "bg-red-600",
      };
    case "Cancelled":
      return {
        label: "Đã hủy",
        badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-500",
      };
    case "Refunded":
      return {
        label: "Đã hoàn tiền",
        badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
        dotClass: "bg-blue-700",
      };
    default:
      return {
        label: status,
        badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-500",
      };
  }
}

function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function OrderPaymentContent() {
  const params = useParams<{ orderId: string }>();
  const orderIdNum = Number(params?.orderId);
  const toast = useToast();

  const [order, setOrder] = useState<OrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingAction, setProcessingAction] = useState<"Success" | "Failed" | "Cancel" | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  // Voucher controls on Pending / Failed orders
  const [publicVouchers, setPublicVouchers] = useState<PublicCourseVoucherItem[]>([]);
  const [voucherCodeInput, setVoucherCodeInput] = useState("");
  const [applyingVoucher, setApplyingVoucher] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  // Refund request controls on Paid / Refunded orders
  const [refundEligibility, setRefundEligibility] = useState<RefundEligibilityResponse | null>(null);
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundReasonCode, setRefundReasonCode] = useState<RefundReasonCode>("WRONG_COURSE");
  const [refundReasonDetail, setRefundReasonDetail] = useState("");
  const [refundBankName, setRefundBankName] = useState("");
  const [refundBankAcc, setRefundBankAcc] = useState("");
  const [refundBankHolder, setRefundBankHolder] = useState("");
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [withdrawingRefund, setWithdrawingRefund] = useState(false);
  const [refundFormError, setRefundFormError] = useState<string | null>(null);

  // Client-side QR image data URL (tránh lỗi SSR)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const reloadOrder = useCallback(async () => {
    if (!orderIdNum || Number.isNaN(orderIdNum)) return;
    try {
      const data = await orderService.getOrderDetail(orderIdNum);
      setOrder(data);
      setError(null);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải thông tin đơn hàng.").message);
    } finally {
      setLoading(false);
    }
  }, [orderIdNum]);

  useEffect(() => {
    let cancelled = false;
    if (!orderIdNum || Number.isNaN(orderIdNum)) {
      const t = window.setTimeout(() => {
        if (!cancelled) {
          setError("Mã đơn hàng không hợp lệ.");
          setLoading(false);
        }
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }

    void orderService
      .getOrderDetail(orderIdNum)
      .then((data) => {
        if (cancelled) return;
        setOrder(data);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(parseApiError(err, "Không thể tải thông tin đơn hàng.").message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderIdNum]);

  // Render QR code phía client từ qrPayload
  const qrPayload = order?.paymentInstruction?.qrPayload ?? "";
  useEffect(() => {
    if (!qrPayload) {
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(qrPayload, {
      width: 224,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0F172A", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  // Đồng hồ đếm ngược 15 phút phiên thanh toán
  const expiresAtIso = order?.expiresAt;
  const orderStatus = order?.status;
  useEffect(() => {
    if (!expiresAtIso || (orderStatus !== "Pending" && orderStatus !== "Failed")) {
      return;
    }

    const computeRemaining = () => {
      const targetMs = Date.parse(expiresAtIso);
      if (Number.isNaN(targetMs)) return 0;
      return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
    };

    const tick = () => setSecondsLeft(computeRemaining());
    const initTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [expiresAtIso, orderStatus]);

  // Tự động cập nhật Real-time qua SignalR khi Admin xác nhận thanh toán thủ công
  useEffect(() => {
    if (!order || order.status === "Paid") return;
    const handleRealtime = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (!detail) return;
      const matchesOrder =
        detail.courseId === order.courseId ||
        (detail.orderCode && detail.orderCode === order.orderCode);
      if (matchesOrder && (detail.type === "ENROLLMENT_ACTIVATED" || detail.type === "ORDER_PAID")) {
        void reloadOrder();
        toast.success(
          "Đơn hàng của bạn vừa được xác nhận thanh toán thành công! Khóa học đã sẵn sàng.",
        );
      }
      if (matchesOrder && (detail.type === "REFUND_APPROVED" || detail.type === "REFUND_REJECTED")) {
        void reloadOrder();
        if (orderIdNum) {
          void refundService
            .getEligibility(orderIdNum)
            .then((elig) => setRefundEligibility(elig))
            .catch(() => undefined);
        }
      }
    };
    window.addEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => window.removeEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
  }, [order, orderIdNum, reloadOrder, toast]);

  // Tải thông tin điều kiện / trạng thái hoàn tiền cho đơn Paid hoặc Refunded
  const orderIdForRefund = order?.orderId;
  useEffect(() => {
    if (!orderIdForRefund || (orderStatus !== "Paid" && orderStatus !== "Refunded")) {
      return;
    }
    let cancelled = false;
    void refundService
      .getEligibility(orderIdForRefund)
      .then((elig) => {
        if (!cancelled) setRefundEligibility(elig);
      })
      .catch(() => {
        if (!cancelled) setRefundEligibility(null);
      });
    return () => {
      cancelled = true;
    };
  }, [orderIdForRefund, orderStatus]);

  // Tải danh sách voucher công khai khả dụng cho khóa học khi đơn đang chờ thanh toán
  const orderCourseId = order?.courseId;
  useEffect(() => {
    if (!orderCourseId || (orderStatus !== "Pending" && orderStatus !== "Failed")) {
      return;
    }
    let cancelled = false;
    void voucherService
      .getPublicCourseVouchers(orderCourseId)
      .then((list) => {
        if (!cancelled) setPublicVouchers(list);
      })
      .catch(() => {
        if (!cancelled) setPublicVouchers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [orderCourseId, orderStatus]);

  // Đóng Confirm / Refund Dialog bằng phím Esc
  useEffect(() => {
    if (!cancelConfirmOpen && !refundModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (cancelConfirmOpen && processingAction !== "Cancel") {
          setCancelConfirmOpen(false);
        }
        if (refundModalOpen && !submittingRefund) {
          setRefundModalOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cancelConfirmOpen, processingAction, refundModalOpen, submittingRefund]);

  async function handleCopy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  async function handleApplyOrRemoveOrderVoucher(code: string | null) {
    if (!order || applyingVoucher || processingAction !== null) return;
    const normalized = code ? code.trim().toUpperCase() : null;
    setApplyingVoucher(true);
    setVoucherError(null);
    try {
      const updated = await orderService.applyOrderVoucher(order.orderId, normalized);
      setOrder(updated);
      setVoucherCodeInput(updated.voucherCode ?? "");
      if (!normalized) {
        toast.info("Đã gỡ mã giảm giá và khôi phục học phí gốc. Lượt voucher đã được hoàn lại.");
      } else if (updated.status === "Paid") {
        toast.success(`Áp dụng mã ${normalized} giảm 100%! Khóa học đã được mở khóa ngay lập tức.`);
      } else {
        toast.success(
          `Đã áp dụng mã ${updated.voucherCode} (−${formatCurrencyVnd(updated.discountAmount ?? 0)}). Mã QR đã cập nhật theo số tiền mới.`,
        );
      }
    } catch (err) {
      setVoucherError(parseApiError(err, "Không thể áp dụng mã voucher.").message);
    } finally {
      setApplyingVoucher(false);
    }
  }

  async function handleSimulate(outcome: "Success" | "Failed") {
    if (!order || processingAction !== null) return;
    setProcessingAction(outcome);
    setError(null);
    try {
      const updated = await orderService.simulatePayment(order.orderId, { outcome });
      setOrder(updated);
      if (outcome === "Success") {
        toast.success(
          updated.alreadyActivated
            ? "Đơn hàng này đã được xác nhận thanh toán trước đó. Quyền học của bạn đang hoạt động."
            : "Thanh toán thành công! Khóa học đã được kích hoạt trong tài khoản của bạn.",
        );
      } else {
        toast.warning(
          "Giao dịch thử nghiệm thất bại. Hệ thống chưa kích hoạt khóa học — bạn có thể kiểm tra lại thông tin và thử thanh toán lại trên đơn này.",
        );
      }
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xử lý giao dịch thanh toán thử nghiệm.").message);
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleSubmitRefundRequest() {
    if (!order || submittingRefund) return;
    const detailText = refundReasonDetail.trim();
    const bankName = refundBankName.trim();
    const bankAcc = refundBankAcc.trim();
    const bankHolder = refundBankHolder.trim();

    if (detailText.length < 10) {
      setRefundFormError("Vui lòng mô tả rõ lý do hoàn tiền (tối thiểu 10 ký tự).");
      return;
    }
    if (bankName.length < 2 || bankAcc.length < 5 || bankHolder.length < 2) {
      setRefundFormError("Vui lòng nhập đầy đủ Tên ngân hàng, Số tài khoản và Chủ tài khoản nhận tiền hoàn.");
      return;
    }

    setSubmittingRefund(true);
    setRefundFormError(null);
    try {
      await refundService.createRefundRequest({
        orderId: order.orderId,
        reasonCode: refundReasonCode,
        reasonDetail: detailText,
        bankName,
        bankAccountNumber: bankAcc,
        bankAccountHolder: bankHolder,
      });
      setRefundModalOpen(false);
      setRefundReasonDetail("");
      toast.success("Đã gửi yêu cầu hoàn tiền thành công. Quản trị viên sẽ xem xét và phản hồi sớm nhất.");
      const [refreshedOrder, refreshedElig] = await Promise.all([
        orderService.getOrderDetail(order.orderId),
        refundService.getEligibility(order.orderId),
      ]);
      setOrder(refreshedOrder);
      setRefundEligibility(refreshedElig);
    } catch (err) {
      setRefundFormError(parseApiError(err, "Không thể gửi yêu cầu hoàn tiền.").message);
    } finally {
      setSubmittingRefund(false);
    }
  }

  async function handleWithdrawRefund(refundId: string) {
    if (!order || withdrawingRefund) return;
    setWithdrawingRefund(true);
    try {
      await refundService.withdrawRefundRequest(refundId);
      toast.info("Đã rút yêu cầu hoàn tiền. Bạn có thể tiếp tục học khóa học bình thường.");
      const [refreshedOrder, refreshedElig] = await Promise.all([
        orderService.getOrderDetail(order.orderId),
        refundService.getEligibility(order.orderId),
      ]);
      setOrder(refreshedOrder);
      setRefundEligibility(refreshedElig);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể rút yêu cầu hoàn tiền.").message);
    } finally {
      setWithdrawingRefund(false);
    }
  }

  async function handleCancelOrder() {
    if (!order || processingAction !== null) return;
    setProcessingAction("Cancel");
    setError(null);
    try {
      const cancelled = await orderService.cancelOrder(order.orderId, {
        reason: "Học viên chủ động hủy đơn hàng",
      });
      setOrder(cancelled);
      setCancelConfirmOpen(false);
      toast.info(
        `Đã hủy đơn hàng ${cancelled.orderCode}. Bạn có thể quay lại trang khóa học để đặt lại bất cứ lúc nào.`,
      );
    } catch (err) {
      toast.error(parseApiError(err, "Không thể hủy đơn hàng này.").message);
      setCancelConfirmOpen(false);
    } finally {
      setProcessingAction(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="h-12 w-72 animate-pulse rounded-md bg-slate-200/70" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="liquid-glass h-96 animate-pulse rounded-lg lg:col-span-5" />
          <div className="liquid-glass h-96 animate-pulse rounded-lg lg:col-span-7" />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage variant="error" message={error || "Không tìm thấy đơn hàng."} />
        <Link
          href="/my-orders"
          className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          ← Xem danh sách đơn hàng
        </Link>
      </div>
    );
  }

  const statusMeta = getOrderStatusMeta(order.status);
  const isPaid = order.status === "Paid";
  const isCancelled = order.status === "Cancelled";
  const isRefunded = order.status === "Refunded";
  const canPayOrRetry = order.status === "Pending" || order.status === "Failed";
  const latestSuccessTx = order.transactions.find((t) => t.status === "Success");
  const isBusy = processingAction !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/my-orders"
            className="text-xs font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline"
          >
            ← Đơn hàng của tôi
          </Link>
          <h1 className="font-heading mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Đơn hàng <span className="font-mono">{order.orderCode}</span>
          </h1>
        </div>
        <span
          className={`inline-flex h-8 w-fit items-center gap-1.5 rounded border px-3 text-xs font-semibold ${statusMeta.badgeClass}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
          {statusMeta.label}
        </span>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Order Info & Payment Transactions */}
        <section className="liquid-glass divide-y divide-slate-200/75 overflow-hidden rounded-lg lg:col-span-5">
          {/* Course Summary */}
          <div className="p-5">
            <h2 className="font-heading text-base font-semibold text-slate-900">
              Thông tin đơn hàng
            </h2>

            <div className="mt-4 flex items-start gap-3">
              {order.courseThumbnailUrl ? (
                <img
                  src={order.courseThumbnailUrl}
                  alt={order.courseTitle}
                  className="h-14 w-20 shrink-0 rounded-md border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border border-blue-200 bg-blue-50 px-1 text-center text-[11px] font-bold text-blue-700">
                  {order.courseLevel || "Course"}
                </div>
              )}
              <div className="min-w-0 flex-1">
                {order.courseLevel && (
                  <span className="inline-block rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                    {order.courseLevel}
                  </span>
                )}
                <Link
                  href={`/courses/${order.courseSlug}`}
                  className="mt-1 block text-sm font-semibold text-slate-900 transition-colors hover:text-blue-700"
                >
                  {order.courseTitle}
                </Link>
              </div>
            </div>

            <dl className="mt-4 divide-y divide-slate-200/65 text-xs">
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Mã đơn hàng</dt>
                <dd className="font-mono font-semibold text-slate-900">{order.orderCode}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Học viên</dt>
                <dd className="text-right font-medium text-slate-900">
                  {order.studentName}
                  <span className="block text-[11px] font-normal text-slate-600">
                    {order.studentEmail}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Ngày tạo</dt>
                <dd className="text-slate-800 tabular-nums">{formatDateTime(order.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Phương thức</dt>
                <dd className="font-medium text-slate-800">{order.paymentMethod}</dd>
              </div>
              {order.paidAt && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-600">Thanh toán lúc</dt>
                  <dd className="font-semibold text-emerald-700 tabular-nums">
                    {formatDateTime(order.paidAt)}
                  </dd>
                </div>
              )}
              {order.voucherCode && (order.discountAmount ?? 0) > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-slate-600">Giá gốc khóa học</dt>
                    <dd className="text-slate-600 line-through tabular-nums">
                      {formatCurrencyVnd(order.originalAmount ?? order.totalAmount + (order.discountAmount ?? 0))}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="flex items-center gap-1.5 text-slate-600">
                      <span>Voucher</span>
                      <span className="rounded border border-amber-200 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                        {order.voucherCode}
                      </span>
                    </dt>
                    <dd className="font-semibold text-emerald-700 tabular-nums">
                      −{formatCurrencyVnd(order.discountAmount ?? 0)}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex items-baseline justify-between gap-2 pt-3">
                <dt className="text-sm font-semibold text-slate-900">Tổng thanh toán</dt>
                <dd className="font-heading text-xl font-bold text-blue-700 tabular-nums">
                  {formatCurrencyVnd(order.totalAmount)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Payment Transactions History */}
          <div className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-semibold text-slate-900">
                Lịch sử giao dịch
              </h3>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {order.transactions.length} lượt
              </span>
            </div>

            {order.transactions.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-600">
                Chưa có giao dịch thanh toán nào được ghi nhận cho đơn hàng này.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200/70">
                {order.transactions.map((tx) => {
                  const isSuccess = tx.status === "Success";
                  return (
                    <li key={tx.transactionId} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-mono font-semibold text-slate-900">
                          {tx.providerReference}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            isSuccess
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {isSuccess ? "Thành công" : "Thất bại"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                        {tx.provider} · {formatCurrencyVnd(tx.amount)} ·{" "}
                        {formatDateTime(tx.paidAt ?? tx.createdAt)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Dynamic Payment Panel */}
        <section className="liquid-glass overflow-hidden rounded-lg lg:col-span-7">
          {isPaid ? (
            /* PAID STATE */
            <div className="divide-y divide-slate-200/75">
              <div className="p-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      className="h-5 w-5"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 10.5l3.2 3.2L15 7" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-heading text-lg font-semibold text-slate-900">
                      Thanh toán thành công — Khóa học đã mở
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">
                      Tài khoản của bạn đã được kích hoạt đầy đủ quyền truy cập bài giảng video, tài liệu đính kèm và bài kiểm tra AI cho khóa{" "}
                      <strong>{order.courseTitle}</strong>.
                    </p>
                  </div>
                </div>

                <dl className="mt-5 divide-y divide-slate-200/70 rounded-md border border-slate-200/80 bg-white/75 px-4 text-xs">
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-slate-600">Mã hóa đơn điện tử</dt>
                    <dd className="font-mono font-semibold text-slate-900">{order.orderCode}</dd>
                  </div>
                  {latestSuccessTx && (
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <dt className="text-slate-600">Mã giao dịch</dt>
                      <dd className="font-mono font-semibold text-slate-900">
                        {latestSuccessTx.providerReference}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-slate-600">Thời điểm thanh toán</dt>
                    <dd className="font-semibold text-emerald-700 tabular-nums">
                      {formatDateTime(order.paidAt ?? order.createdAt)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-slate-600">Số tiền đã thanh toán</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {formatCurrencyVnd(order.totalAmount)}
                    </dd>
                  </div>
                </dl>

                {/* Strict Button Order: Secondary left -> Primary rightmost */}
                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
                  <Link
                    href="/my-orders"
                    className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Xem đơn hàng của tôi
                  </Link>
                  <Link
                    href={`/learn/${order.courseId}`}
                    className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                  >
                    Bắt đầu học ngay
                  </Link>
                </div>
              </div>

              {/* Refund Request & Policy Section (Flat divide-y, 0 nested cards) */}
              {refundEligibility && (
                <div className="space-y-3 bg-slate-50/55 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-sm font-semibold text-slate-900">
                      Chính sách hoàn tiền khóa học
                    </h3>
                    <span className="text-xs text-slate-600 tabular-nums">
                      Trong {refundEligibility.maxRefundDays} ngày · Tiến độ hiện tại:{" "}
                      <strong>{refundEligibility.courseProgressPercent}%</strong> / &lt;{" "}
                      {refundEligibility.maxProgressPercent}%
                    </span>
                  </div>

                  {refundEligibility.existingRefund?.status === "Pending" ? (
                    <div className="space-y-2.5 border-l-4 border-l-amber-700 bg-amber-50/85 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-amber-800">
                          ĐANG CHỜ QUẢN TRỊ VIÊN DUYỆT HOÀN TIỀN
                        </span>
                        <span className="text-slate-600 tabular-nums">
                          Gửi lúc {formatDateTime(refundEligibility.existingRefund.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-800">
                        Lý do: <strong>{refundEligibility.existingRefund.reasonLabel}</strong> —{" "}
                        {refundEligibility.existingRefund.reasonDetail}
                      </p>
                      <p className="text-slate-700">
                        Tài khoản nhận hoàn: <strong>{refundEligibility.existingRefund.bankName}</strong> ·{" "}
                        <span className="font-mono font-semibold">
                          {refundEligibility.existingRefund.bankAccountNumber}
                        </span>{" "}
                        ({refundEligibility.existingRefund.bankAccountHolder})
                      </p>
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={withdrawingRefund}
                          onClick={() =>
                            void handleWithdrawRefund(refundEligibility.existingRefund!.refundId)
                          }
                          className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          {withdrawingRefund ? "Đang rút yêu cầu..." : "Rút yêu cầu hoàn tiền"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {refundEligibility.existingRefund?.status === "Rejected" && (
                        <div className="border-l-4 border-l-red-600 bg-red-50/90 p-3 text-xs text-red-800">
                          <p className="font-semibold">
                            Yêu cầu hoàn tiền gần nhất đã bị từ chối:
                          </p>
                          <p className="mt-0.5">{refundEligibility.existingRefund.adminNote}</p>
                        </div>
                      )}

                      {refundEligibility.isEligible ? (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs leading-relaxed text-slate-600">
                            Đơn hàng đủ điều kiện gửi yêu cầu hoàn{" "}
                            <strong className="text-slate-900 tabular-nums">
                              {formatCurrencyVnd(refundEligibility.refundAmount)}
                            </strong>{" "}
                            (đúng số tiền thực trả). Quyền học sẽ bị thu hồi sau khi Admin duyệt hoàn.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setRefundFormError(null);
                              setRefundModalOpen(true);
                            }}
                            className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                          >
                            Yêu cầu hoàn tiền
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">
                          {refundEligibility.ineligibleReason}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : isRefunded ? (
            /* REFUNDED STATE */
            <div className="p-6">
              <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-blue-700">
                ĐÃ HOÀN TIỀN THÀNH CÔNG
              </span>
              <h2 className="font-heading mt-2 text-lg font-semibold text-slate-900">
                Đơn hàng này đã được hoàn tiền
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                Yêu cầu hoàn tiền cho đơn hàng <strong className="font-mono">{order.orderCode}</strong>{" "}
                ({formatCurrencyVnd(order.totalAmount)}) đã được quản trị viên phê duyệt và quyền truy cập khóa học đã được thu hồi.
              </p>
              {refundEligibility?.existingRefund && (
                <dl className="mt-4 divide-y divide-slate-200/75 rounded-md border border-slate-200 bg-white/80 px-4 text-xs">
                  {refundEligibility.existingRefund.transferReference && (
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <dt className="text-slate-600">Mã tham chiếu hoàn tiền</dt>
                      <dd className="font-mono font-semibold text-slate-900">
                        {refundEligibility.existingRefund.transferReference}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-slate-600">Tài khoản nhận hoàn</dt>
                    <dd className="font-medium text-slate-900">
                      {refundEligibility.existingRefund.bankName} ·{" "}
                      <span className="font-mono">
                        {refundEligibility.existingRefund.bankAccountNumber}
                      </span>
                    </dd>
                  </div>
                  {refundEligibility.existingRefund.adminNote && (
                    <div className="py-2.5">
                      <dt className="text-slate-600">Ghi chú từ quản trị viên</dt>
                      <dd className="mt-0.5 text-slate-800">
                        {refundEligibility.existingRefund.adminNote}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
                <Link
                  href="/my-orders"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Đơn hàng của tôi
                </Link>
                <Link
                  href={`/courses/${order.courseSlug}`}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  Xem lại khóa học
                </Link>
              </div>
            </div>
          ) : isCancelled ? (
            /* CANCELLED STATE */
            <div className="p-6">
              <h2 className="font-heading text-lg font-semibold text-slate-900">
                Đơn hàng này đã bị hủy
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                Đơn hàng <strong className="font-mono">{order.orderCode}</strong> đã được hủy và
                không còn hiệu lực thanh toán. Quyền truy cập khóa học chưa được kích hoạt.
              </p>
              {order.note && (
                <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                  Ghi chú: {order.note}
                </p>
              )}
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
                <Link
                  href="/my-orders"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Đơn hàng của tôi
                </Link>
                <Link
                  href={`/courses/${order.courseSlug}`}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  Quay lại khóa học để đặt lại
                </Link>
              </div>
            </div>
          ) : (
            /* PENDING / FAILED (RETRYABLE) STATE */
            <div className="divide-y divide-slate-200/75">
              {/* Voucher Apply / Switch / Remove Section */}
              <div className="space-y-3 px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-sm font-semibold text-slate-900">
                      Mã giảm giá (Voucher)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Mỗi đơn hàng áp dụng tối đa 1 mã. Giá thanh toán và mã QR sẽ tự động cập nhật.
                    </p>
                  </div>
                  {order.voucherCode && (
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-amber-200 bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                        {order.voucherCode}
                      </span>
                      <button
                        type="button"
                        disabled={applyingVoucher || isBusy}
                        onClick={() => void handleApplyOrRemoveOrderVoucher(null)}
                        className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Gỡ mã
                      </button>
                    </div>
                  )}
                </div>

                {publicVouchers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {publicVouchers.slice(0, 4).map((v) => {
                      const active = order.voucherCode === v.code;
                      return (
                        <button
                          key={v.voucherId}
                          type="button"
                          disabled={applyingVoucher || isBusy || active}
                          onClick={() => void handleApplyOrRemoveOrderVoucher(v.code)}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 ${
                            active
                              ? "border-amber-700 bg-amber-100 font-semibold text-amber-900"
                              : "border-amber-200 bg-amber-50/85 font-medium text-amber-900 hover:bg-amber-100"
                          }`}
                        >
                          <span className="font-mono font-bold">{v.code}</span>
                          <span className="text-[11px] text-amber-800 tabular-nums">
                            (−{formatCurrencyVnd(v.estimatedDiscountAmount)})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={voucherCodeInput}
                    onChange={(e) =>
                      setVoucherCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ""))
                    }
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === "Enter" && voucherCodeInput.trim()) {
                        e.preventDefault();
                        void handleApplyOrRemoveOrderVoucher(voucherCodeInput);
                      }
                    }}
                    placeholder="Nhập mã giảm giá khác (VD: WELCOME15, VIP30)..."
                    aria-label="Nhập mã giảm giá cho đơn hàng"
                    className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 font-mono text-xs font-semibold text-slate-900 uppercase placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                  <button
                    type="button"
                    disabled={applyingVoucher || isBusy || !voucherCodeInput.trim()}
                    onClick={() => void handleApplyOrRemoveOrderVoucher(voucherCodeInput)}
                    className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    {applyingVoucher ? "Đang áp dụng..." : "Áp dụng mã"}
                  </button>
                </div>

                {voucherError && (
                  <p className="text-xs font-medium text-red-600">{voucherError}</p>
                )}
              </div>

              {/* QR 24/7 Transfer Section */}
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-base font-semibold text-slate-900">
                      Chuyển khoản QR 24/7
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Quét mã QR hoặc chuyển khoản đúng nội dung để tự động kích hoạt khóa học.
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                      secondsLeft > 0
                        ? "border-amber-200 bg-amber-100 text-amber-800"
                        : "border-slate-200 bg-slate-100 text-slate-700"
                    }`}
                  >
                    {secondsLeft > 0
                      ? `Hết hạn sau ${formatCountdown(secondsLeft)}`
                      : "Phiên giữ chỗ đã quá 15 phút"}
                  </span>
                </div>

                {order.status === "Failed" && (
                  <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                    Lần thử thanh toán trước không thành công. Bạn vẫn có thể thử thanh toán lại
                    ngay trên đơn hàng này hoặc hủy đơn để tạo đơn mới.
                  </div>
                )}

                {order.paymentInstruction && (
                  <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-12 sm:items-start">
                    {/* QR Image */}
                    <div className="flex flex-col items-center sm:col-span-5">
                      <div className="flex h-[216px] w-[216px] items-center justify-center rounded-lg border border-slate-200 bg-white p-2.5">
                        {qrDataUrl ? (
                          <img
                            src={qrDataUrl}
                            alt={`Mã QR thanh toán đơn hàng ${order.orderCode}`}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="h-44 w-44 animate-pulse rounded bg-slate-100" />
                        )}
                      </div>
                      <p className="mt-2 text-center text-[11px] font-medium text-slate-600">
                        VietQR Sandbox · {order.paymentInstruction.bankCode}
                      </p>
                    </div>

                    {/* Transfer Details Table with 1-tap Copy */}
                    <div className="sm:col-span-7">
                      <dl className="divide-y divide-slate-200/75 text-xs">
                        <div className="py-2.5 first:pt-0">
                          <dt className="text-slate-600">Ngân hàng</dt>
                          <dd className="mt-0.5 font-semibold text-slate-900">
                            {order.paymentInstruction.bankName}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <dt className="text-slate-600">Số tài khoản</dt>
                            <dd className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                              {order.paymentInstruction.accountNumber}
                            </dd>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy("số tài khoản", order.paymentInstruction!.accountNumber)
                            }
                            className="inline-flex h-8 shrink-0 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            Sao chép
                          </button>
                        </div>

                        <div className="py-2.5">
                          <dt className="text-slate-600">Chủ tài khoản</dt>
                          <dd className="mt-0.5 font-semibold text-slate-900">
                            {order.paymentInstruction.accountName}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <dt className="text-slate-600">Số tiền</dt>
                            <dd className="mt-0.5 text-sm font-bold text-blue-700 tabular-nums">
                              {formatCurrencyVnd(order.paymentInstruction.amount)}
                            </dd>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy("số tiền", String(Math.round(order.paymentInstruction!.amount)))
                            }
                            className="inline-flex h-8 shrink-0 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            Sao chép
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <dt className="text-slate-600">Nội dung chuyển khoản</dt>
                            <dd className="mt-0.5 break-all font-mono text-sm font-bold text-slate-900">
                              {order.paymentInstruction.transferContent}
                            </dd>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(
                                "nội dung chuyển khoản",
                                order.paymentInstruction!.transferContent,
                              )
                            }
                            className="inline-flex h-8 shrink-0 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            Sao chép
                          </button>
                        </div>
                      </dl>
                    </div>
                  </div>
                )}

                <p className="mt-4 text-xs text-slate-600">
                  Trang này tự động cập nhật ngay lập tức khi Quản trị viên xác nhận thanh toán thủ công — bạn không cần tải lại trang.
                </p>
              </div>

              {/* Sandbox Demo Controls */}
              {canPayOrRetry && (
                <div className="bg-slate-50/75 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                      Chế độ kiểm thử Thanh toán Sandbox (Demo)
                    </span>
                    <span className="text-xs text-slate-600">Không trừ tiền thật</span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-700">
                    Dùng các nút bên dưới để mô phỏng phản hồi từ cổng thanh toán hoặc hủy đơn hàng đang chờ.
                  </p>

                  {/* Strict Button Order: Secondary / Cancel left -> DangerSoft -> Primary Success rightmost */}
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setCancelConfirmOpen(true)}
                      className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Hủy đơn hàng
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSimulate("Failed")}
                      className="inline-flex h-10 items-center justify-center rounded-md border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {processingAction === "Failed"
                        ? "Đang ghi nhận thất bại..."
                        : "Giả lập thanh toán thất bại"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSimulate("Success")}
                      className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-500 px-5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {processingAction === "Success"
                        ? "Đang xác nhận thanh toán..."
                        : "Giả lập thanh toán thành công"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Request Refund Modal */}
      {refundModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-refund-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !submittingRefund) {
              setRefundModalOpen(false);
            }
          }}
        >
          <div className="liquid-glass-elevated flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200/90">
            <div className="border-b border-slate-200/80 px-6 py-4">
              <h3 id="request-refund-title" className="font-heading text-base font-semibold text-slate-900">
                Gửi yêu cầu hoàn tiền — {order.orderCode}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Số tiền đề nghị hoàn:{" "}
                <strong className="font-semibold text-blue-700 tabular-nums">
                  {formatCurrencyVnd(order.totalAmount)}
                </strong>{" "}
                (quyền học sẽ bị thu hồi sau khi Admin phê duyệt).
              </p>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-6 py-4 text-xs">
              {refundFormError && (
                <AlertMessage
                  variant="error"
                  message={refundFormError}
                  onClose={() => setRefundFormError(null)}
                />
              )}

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Lý do hoàn tiền *</label>
                <select
                  value={refundReasonCode}
                  onChange={(e) => setRefundReasonCode(e.target.value as RefundReasonCode)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                >
                  <option value="WRONG_COURSE">Chọn nhầm khóa học / sai trình độ</option>
                  <option value="CONTENT_MISMATCH">Nội dung chưa phù hợp với nhu cầu học</option>
                  <option value="DUPLICATE_ORDER">Thanh toán nhầm hoặc trùng đơn hàng</option>
                  <option value="OTHER">Lý do khác</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Mô tả chi tiết lý do *
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={refundReasonDetail}
                  onChange={(e) => setRefundReasonDetail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleSubmitRefundRequest();
                    }
                  }}
                  placeholder="Vui lòng trình bày rõ lý do bạn muốn hoàn tiền khóa học này (tối thiểu 10 ký tự)..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Ngân hàng nhận hoàn *
                  </label>
                  <input
                    type="text"
                    value={refundBankName}
                    onChange={(e) => setRefundBankName(e.target.value)}
                    placeholder="VD: Vietcombank, MB Bank..."
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Số tài khoản *
                  </label>
                  <input
                    type="text"
                    value={refundBankAcc}
                    onChange={(e) => setRefundBankAcc(e.target.value.replace(/\s+/g, ""))}
                    placeholder="VD: 0988886666"
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Tên chủ tài khoản (không dấu) *
                </label>
                <input
                  type="text"
                  value={refundBankHolder}
                  onChange={(e) => setRefundBankHolder(e.target.value.toUpperCase())}
                  placeholder="VD: NGUYEN VAN A"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm uppercase text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/75 px-6 py-3.5">
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => setRefundModalOpen(false)}
                className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => void handleSubmitRefundRequest()}
                className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
              >
                {submittingRefund ? "Đang gửi yêu cầu..." : "Gửi yêu cầu hoàn tiền"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Order Dialog */}
      {cancelConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cancel-order-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && processingAction !== "Cancel") {
              setCancelConfirmOpen(false);
            }
          }}
        >
          <div className="liquid-glass-elevated w-full max-w-md overflow-hidden rounded-lg border border-slate-200/90">
            <div className="p-6">
              <h3 id="cancel-order-title" className="font-heading text-base font-semibold text-slate-900">
                Xác nhận hủy đơn hàng {order.orderCode}?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                Đơn hàng cho khóa học <strong>{order.courseTitle}</strong> sẽ chuyển sang trạng thái{" "}
                <strong>Đã hủy</strong> và không thể thanh toán tiếp. Bạn vẫn có thể đặt lại đơn mới bất cứ lúc nào.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/75 px-6 py-3.5">
              <button
                type="button"
                disabled={processingAction === "Cancel"}
                onClick={() => setCancelConfirmOpen(false)}
                className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={processingAction === "Cancel"}
                onClick={() => void handleCancelOrder()}
                className="inline-flex h-10 items-center rounded-md bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-50"
              >
                {processingAction === "Cancel" ? "Đang hủy đơn..." : "Xác nhận hủy đơn"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrderPaymentPage() {
  return (
    <ProtectedRoute>
      <OrderPaymentContent />
    </ProtectedRoute>
  );
}
