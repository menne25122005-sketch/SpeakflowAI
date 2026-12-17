"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { CertificateSheet, DEFAULT_CERTIFICATE_TEXT } from "@/components/CertificateSheet";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminDateRangeInput,
  AdminInput,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  useAdminToast,
} from "@/components/admin";
import { AdminEmailTemplatesTab } from "@/components/admin/AdminEmailTemplatesTab";
import { formatDateTime, getCertificateVerifyUrl, parseApiError } from "@/lib/format";
import { certificateService, courseService } from "@/services";
import type {
  AdminCertificateListResponse,
  AdminCourseCertificateConfigResponse,
  AdminCourseCertificateEligibilityResponse,
  AdminCourseListItemResponse,
  AdminCourseStudentEligibilityItem,
  CertificateItemResponse,
} from "@/types";

type ActiveTab = "issued" | "eligibility" | "config" | "email";
type CertTextFieldKey =
  | "certificateTitle"
  | "headingEn"
  | "headingVi"
  | "introText"
  | "completionText"
  | "signerName"
  | "signerTitle";

const ISSUED_PAGE_SIZE = 10;
const ELIGIBILITY_PAGE_SIZE = 10;

const CERTIFICATE_PLACEHOLDER_KEYS: { key: string; label: string }[] = [
  { key: "{{StudentName}}", label: "Họ tên học viên" },
  { key: "{{CourseTitle}}", label: "Tên khóa học" },
  { key: "{{CertificateTitle}}", label: "Tiêu đề chứng chỉ" },
  { key: "{{CourseLevel}}", label: "Trình độ khóa học" },
  { key: "{{CertificateCode}}", label: "Mã chứng chỉ" },
  { key: "{{IssuedAt}}", label: "Ngày cấp" },
  { key: "{{SignerName}}", label: "Tên người ký" },
  { key: "{{SignerTitle}}", label: "Chức danh người ký" },
  { key: "{{PlatformName}}", label: "Tên nền tảng" },
];

const CERT_FIELD_LABELS: Record<CertTextFieldKey, string> = {
  certificateTitle: "Tiêu đề hiển thị trên chứng chỉ",
  headingEn: "Tiêu đề tiếng Anh",
  headingVi: "Tiêu đề tiếng Việt",
  introText: "Lời dẫn học viên",
  completionText: "Nội dung hoàn thành",
  signerName: "Tên người ký",
  signerTitle: "Chức danh người ký",
};

const TAB_ORDER: { id: ActiveTab; label: string }[] = [
  { id: "issued", label: "Danh sách chứng chỉ đã cấp" },
  { id: "eligibility", label: "Theo dõi hoàn thành & Cấp theo khóa học" },
  { id: "config", label: "Cấu hình phôi & điều kiện theo khóa học" },
  { id: "email", label: "Cấu hình Email tự động" },
];

export default function AdminCertificatesPage() {
  const toast = useAdminToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>("issued");

  // Danh sách khóa học dùng chung cho bộ lọc & selector của 3 tab
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [error, setError] = useState<string | null>(null);

  // =========================================================================
  // TAB 1: DANH SÁCH CHỨNG CHỈ ĐÃ CẤP
  // =========================================================================
  const [issuedData, setIssuedData] = useState<AdminCertificateListResponse | null>(null);
  const [issuedSearch, setIssuedSearch] = useState("");
  const [issuedCourseId, setIssuedCourseId] = useState("");
  const [issuedStatus, setIssuedStatus] = useState("");
  const [issuedFromDate, setIssuedFromDate] = useState("");
  const [issuedToDate, setIssuedToDate] = useState("");
  const [issuedPage, setIssuedPage] = useState(1);
  const [loadingIssued, setLoadingIssued] = useState(true);
  const [busyCertId, setBusyCertId] = useState<number | null>(null);

  // Modal Preview PDF & Modal Thu hồi / Khôi phục
  const [previewCert, setPreviewCert] = useState<CertificateItemResponse | null>(null);
  const [statusTarget, setStatusTarget] = useState<CertificateItemResponse | null>(null);
  const [revokeReasonInput, setRevokeReasonInput] = useState("");

  // =========================================================================
  // TAB 2: THEO DÕI HOÀN THÀNH & CẤP THEO KHÓA HỌC
  // =========================================================================
  const [eligCourseId, setEligCourseId] = useState("");
  const [eligSearch, setEligSearch] = useState("");
  const [eligPage, setEligPage] = useState(1);
  const [eligData, setEligData] = useState<AdminCourseCertificateEligibilityResponse | null>(null);
  const [loadingElig, setLoadingElig] = useState(false);
  const [issuingUserId, setIssuingUserId] = useState<number | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<AdminCourseStudentEligibilityItem | null>(
    null,
  );

  // =========================================================================
  // TAB 3: CẤU HÌNH PHÔI & ĐIỀU KIỆN THEO KHÓA HỌC
  // =========================================================================
  const [configCourseId, setConfigCourseId] = useState("");
  const [courseConfig, setCourseConfig] = useState<AdminCourseCertificateConfigResponse | null>(
    null,
  );
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [resettingConfigText, setResettingConfigText] = useState(false);
  const [confirmResetCertText, setConfirmResetCertText] = useState(false);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);

  const [cfgEnabled, setCfgEnabled] = useState(true);
  const [cfgMinPercent, setCfgMinPercent] = useState(100);
  const [cfgRequireQuiz, setCfgRequireQuiz] = useState(true);
  const [cfgTitle, setCfgTitle] = useState("");
  const [cfgTemplateUrl, setCfgTemplateUrl] = useState<string | null>(null);
  const [cfgHeadingEn, setCfgHeadingEn] = useState<string>(DEFAULT_CERTIFICATE_TEXT.headingEn);
  const [cfgHeadingVi, setCfgHeadingVi] = useState<string>(DEFAULT_CERTIFICATE_TEXT.headingVi);
  const [cfgIntroText, setCfgIntroText] = useState<string>(DEFAULT_CERTIFICATE_TEXT.introText);
  const [cfgCompletionText, setCfgCompletionText] = useState<string>(
    DEFAULT_CERTIFICATE_TEXT.completionText,
  );
  const [cfgSignerName, setCfgSignerName] = useState<string>(DEFAULT_CERTIFICATE_TEXT.signerName);
  const [cfgSignerTitle, setCfgSignerTitle] = useState<string>(
    DEFAULT_CERTIFICATE_TEXT.signerTitle,
  );
  const [cfgShowQrCode, setCfgShowQrCode] = useState(true);
  const [activeCertField, setActiveCertField] = useState<CertTextFieldKey>("completionText");

  const [emailRefreshSignal, setEmailRefreshSignal] = useState(0);

  const templateFileInputRef = useRef<HTMLInputElement | null>(null);
  const certFieldRefs = useRef<Record<CertTextFieldKey, HTMLInputElement | null>>({
    certificateTitle: null,
    headingEn: null,
    headingVi: null,
    introText: null,
    completionText: null,
    signerName: null,
    signerTitle: null,
  });

  // Tải danh sách khóa học lần đầu
  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (!mounted) return;
        setCourses(list);
        if (list.length > 0) {
          const firstId = String(list[0].courseId);
          setEligCourseId((prev) => prev || firstId);
          setConfigCourseId((prev) => prev || firstId);
        }
      })
      .catch(() => {
        // Không chặn trang nếu tải danh sách khóa học phụ gặp lỗi
      });
    return () => {
      mounted = false;
    };
  }, []);

  // =========================================================================
  // DATA LOADERS
  // =========================================================================

  const loadIssuedCertificates = useCallback(async () => {
    setLoadingIssued(true);
    setError(null);
    try {
      const res = await certificateService.getAdminCertificates({
        courseId: issuedCourseId ? Number(issuedCourseId) : undefined,
        status: issuedStatus || undefined,
        fromDate: issuedFromDate || undefined,
        toDate: issuedToDate || undefined,
        search: issuedSearch.trim() || undefined,
        page: issuedPage,
        pageSize: ISSUED_PAGE_SIZE,
      });
      setIssuedData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
    } finally {
      setLoadingIssued(false);
    }
  }, [issuedCourseId, issuedStatus, issuedFromDate, issuedToDate, issuedSearch, issuedPage]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadIssuedCertificates();
      },
      issuedSearch.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [loadIssuedCertificates, issuedSearch]);

  const loadEligibility = useCallback(async () => {
    const cid = Number(eligCourseId);
    if (!cid || Number.isNaN(cid)) {
      setEligData(null);
      return;
    }

    setLoadingElig(true);
    setError(null);
    try {
      const res = await certificateService.getCourseEligibility(cid, eligSearch);
      setEligData(res);
      setEligPage(1);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải tiến độ hoàn thành khóa học.").message);
    } finally {
      setLoadingElig(false);
    }
  }, [eligCourseId, eligSearch]);

  useEffect(() => {
    if (activeTab !== "eligibility") return;
    const timer = window.setTimeout(
      () => {
        void loadEligibility();
      },
      eligSearch.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [activeTab, loadEligibility, eligSearch]);

  const loadCourseConfig = useCallback(async () => {
    const cid = Number(configCourseId);
    if (!cid || Number.isNaN(cid)) {
      setCourseConfig(null);
      return;
    }

    setLoadingConfig(true);
    setError(null);
    try {
      const cfg = await courseService.getCourseCertificateConfig(cid);
      setCourseConfig(cfg);
      setCfgEnabled(cfg.certificateEnabled);
      setCfgMinPercent(cfg.minCompletionPercent);
      setCfgRequireQuiz(cfg.requireFinalQuizPass);
      setCfgTitle(cfg.certificateTitle ?? "");
      setCfgTemplateUrl(cfg.certificateTemplateUrl ?? null);
      setCfgHeadingEn(cfg.headingEn || DEFAULT_CERTIFICATE_TEXT.headingEn);
      setCfgHeadingVi(cfg.headingVi || DEFAULT_CERTIFICATE_TEXT.headingVi);
      setCfgIntroText(cfg.introText || DEFAULT_CERTIFICATE_TEXT.introText);
      setCfgCompletionText(cfg.completionText || DEFAULT_CERTIFICATE_TEXT.completionText);
      setCfgSignerName(
        cfg.signerName || cfg.certificateSignerName || DEFAULT_CERTIFICATE_TEXT.signerName,
      );
      setCfgSignerTitle(cfg.signerTitle || DEFAULT_CERTIFICATE_TEXT.signerTitle);
      setCfgShowQrCode(cfg.showQrCode ?? true);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải cấu hình chứng chỉ của khóa học.").message);
    } finally {
      setLoadingConfig(false);
    }
  }, [configCourseId]);

  useEffect(() => {
    if (activeTab !== "config") return;
    const timer = window.setTimeout(() => {
      void loadCourseConfig();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, loadCourseConfig]);

  // =========================================================================
  // HANDLERS
  // =========================================================================

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = TAB_ORDER[(currentIdx + 1) % TAB_ORDER.length];
      setActiveTab(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = TAB_ORDER[(currentIdx - 1 + TAB_ORDER.length) % TAB_ORDER.length];
      setActiveTab(prev.id);
    }
  }

  function handleRefreshCurrentTab() {
    void loadIssuedCertificates();
    if (activeTab === "eligibility") void loadEligibility();
    if (activeTab === "config") void loadCourseConfig();
    if (activeTab === "email") setEmailRefreshSignal((prev) => prev + 1);
  }

  async function handleCopyVerifyLink(certCode: string) {
    const url = getCertificateVerifyUrl(certCode);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Đã sao chép liên kết xác thực chứng chỉ ${certCode}.`);
    } catch {
      toast.error("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  function openStatusModal(cert: CertificateItemResponse) {
    setStatusTarget(cert);
    setRevokeReasonInput(cert.revokeReason ?? "");
  }

  async function handleSubmitStatusChange(e?: FormEvent) {
    e?.preventDefault();
    if (!statusTarget) return;

    const nextStatus: "Valid" | "Revoked" = statusTarget.status === "Valid" ? "Revoked" : "Valid";
    const actionLabel = nextStatus === "Revoked" ? "thu hồi hiệu lực" : "khôi phục hiệu lực";

    setBusyCertId(statusTarget.certificateId);
    setError(null);
    try {
      const updated = await certificateService.changeCertificateStatus(
        statusTarget.certificateId,
        nextStatus,
        nextStatus === "Revoked" ? revokeReasonInput : null,
      );
      toast.success(`Đã ${actionLabel} cho chứng chỉ ${updated.certificateCode}.`);
      setStatusTarget(null);
      setRevokeReasonInput("");
      await loadIssuedCertificates();
      if (activeTab === "eligibility") {
        await loadEligibility();
      }
    } catch (err) {
      const msg = parseApiError(err, "Không thể cập nhật trạng thái chứng chỉ.").message;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyCertId(null);
    }
  }

  async function handleIssueCertificate(
    student: AdminCourseStudentEligibilityItem,
    overrideEligibility: boolean,
  ) {
    const cid = Number(eligCourseId);
    if (!cid) return;

    setIssuingUserId(student.userId);
    setError(null);
    try {
      const issued = await certificateService.issueCertificateByAdmin({
        userId: student.userId,
        courseId: cid,
        overrideEligibility,
      });
      toast.success(
        `Đã cấp chứng chỉ ${issued.certificateCode} cho học viên "${student.studentName}".`,
      );
      setOverrideTarget(null);
      await Promise.all([loadEligibility(), loadIssuedCertificates()]);
    } catch (err) {
      const msg = parseApiError(err, "Không thể cấp chứng chỉ cho học viên.").message;
      setError(msg);
      toast.error(msg);
      setOverrideTarget(null);
    } finally {
      setIssuingUserId(null);
    }
  }

  async function handleOpenPreviewByCode(certCode: string) {
    setError(null);
    try {
      const cert = await certificateService.getCertificateByCode(certCode);
      setPreviewCert(cert);
    } catch (err) {
      const msg = parseApiError(err, "Không thể mở phôi chứng chỉ.").message;
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleSaveCourseConfig(e?: FormEvent) {
    e?.preventDefault();
    const cid = Number(configCourseId);
    if (!cid) return;

    const safePercent = Math.max(1, Math.min(100, Math.round(cfgMinPercent || 100)));
    setSavingConfig(true);
    setError(null);
    try {
      const updated = await courseService.updateCourseCertificateConfig(cid, {
        certificateEnabled: cfgEnabled,
        minCompletionPercent: safePercent,
        requireFinalQuizPass: cfgRequireQuiz,
        certificateTitle: cfgTitle.trim() || null,
        certificateTemplateUrl: cfgTemplateUrl?.trim() || null,
        certificateSignerName: cfgSignerName.trim() || null,
        headingEn: cfgHeadingEn.trim() || DEFAULT_CERTIFICATE_TEXT.headingEn,
        headingVi: cfgHeadingVi.trim() || DEFAULT_CERTIFICATE_TEXT.headingVi,
        introText: cfgIntroText.trim() || DEFAULT_CERTIFICATE_TEXT.introText,
        completionText: cfgCompletionText.trim() || DEFAULT_CERTIFICATE_TEXT.completionText,
        signerName: cfgSignerName.trim() || DEFAULT_CERTIFICATE_TEXT.signerName,
        signerTitle: cfgSignerTitle.trim() || DEFAULT_CERTIFICATE_TEXT.signerTitle,
        showQrCode: cfgShowQrCode,
      });
      setCourseConfig(updated);
      setCfgMinPercent(updated.minCompletionPercent);
      setCfgTitle(updated.certificateTitle ?? "");
      setCfgTemplateUrl(updated.certificateTemplateUrl ?? null);
      setCfgHeadingEn(updated.headingEn || DEFAULT_CERTIFICATE_TEXT.headingEn);
      setCfgHeadingVi(updated.headingVi || DEFAULT_CERTIFICATE_TEXT.headingVi);
      setCfgIntroText(updated.introText || DEFAULT_CERTIFICATE_TEXT.introText);
      setCfgCompletionText(updated.completionText || DEFAULT_CERTIFICATE_TEXT.completionText);
      setCfgSignerName(
        updated.signerName || updated.certificateSignerName || DEFAULT_CERTIFICATE_TEXT.signerName,
      );
      setCfgSignerTitle(updated.signerTitle || DEFAULT_CERTIFICATE_TEXT.signerTitle);
      setCfgShowQrCode(updated.showQrCode ?? true);
      toast.success(`Đã lưu cấu hình chứng chỉ cho khóa "${updated.courseTitle}".`);
      void loadIssuedCertificates();
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu cấu hình chứng chỉ.").message;
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleConfirmResetCertText() {
    const cid = Number(configCourseId);
    if (!cid) return;

    setResettingConfigText(true);
    setError(null);
    try {
      const updated = await courseService.resetCourseCertificateTemplateText(cid);
      setCourseConfig(updated);
      setCfgHeadingEn(updated.headingEn || DEFAULT_CERTIFICATE_TEXT.headingEn);
      setCfgHeadingVi(updated.headingVi || DEFAULT_CERTIFICATE_TEXT.headingVi);
      setCfgIntroText(updated.introText || DEFAULT_CERTIFICATE_TEXT.introText);
      setCfgCompletionText(updated.completionText || DEFAULT_CERTIFICATE_TEXT.completionText);
      setCfgSignerName(updated.signerName || DEFAULT_CERTIFICATE_TEXT.signerName);
      setCfgSignerTitle(updated.signerTitle || DEFAULT_CERTIFICATE_TEXT.signerTitle);
      setCfgShowQrCode(updated.showQrCode ?? true);
      setConfirmResetCertText(false);
      toast.success(`Đã khôi phục câu chữ phôi chứng chỉ mặc định cho khóa "${updated.courseTitle}".`);
      void loadIssuedCertificates();
    } catch (err) {
      const msg = parseApiError(err, "Không thể khôi phục câu chữ phôi chứng chỉ mặc định.").message;
      setError(msg);
      toast.error(msg);
      setConfirmResetCertText(false);
    } finally {
      setResettingConfigText(false);
    }
  }

  function handleInsertCertKey(token: string) {
    const fieldMap: Record<
      CertTextFieldKey,
      { value: string; setter: (next: string) => void }
    > = {
      certificateTitle: { value: cfgTitle, setter: setCfgTitle },
      headingEn: { value: cfgHeadingEn, setter: setCfgHeadingEn },
      headingVi: { value: cfgHeadingVi, setter: setCfgHeadingVi },
      introText: { value: cfgIntroText, setter: setCfgIntroText },
      completionText: { value: cfgCompletionText, setter: setCfgCompletionText },
      signerName: { value: cfgSignerName, setter: setCfgSignerName },
      signerTitle: { value: cfgSignerTitle, setter: setCfgSignerTitle },
    };

    const current = fieldMap[activeCertField];
    const inputEl = certFieldRefs.current[activeCertField];
    const start = inputEl?.selectionStart ?? current.value.length;
    const end = inputEl?.selectionEnd ?? current.value.length;
    const nextValue = current.value.slice(0, start) + token + current.value.slice(end);
    current.setter(nextValue);

    const nextCaret = start + token.length;
    window.requestAnimationFrame(() => {
      const el = certFieldRefs.current[activeCertField];
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }

  async function handleUploadTemplateFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const cid = Number(configCourseId);
    if (!file || !cid) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ảnh nền phôi chứng chỉ vượt quá giới hạn tối đa 5MB.");
      return;
    }

    setUploadingTemplate(true);
    setError(null);
    try {
      const res = await courseService.uploadCourseCertificateTemplate(cid, file);
      setCfgTemplateUrl(res.certificateTemplateUrl);
      setCourseConfig((prev) =>
        prev ? { ...prev, certificateTemplateUrl: res.certificateTemplateUrl } : prev,
      );
      toast.success("Đã tải lên ảnh nền phôi chứng chỉ mới cho khóa học.");
    } catch (err) {
      const msg = parseApiError(err, "Không thể tải lên ảnh nền phôi chứng chỉ.").message;
      setError(msg);
      toast.error(msg);
    } finally {
      setUploadingTemplate(false);
    }
  }

  // =========================================================================
  // DERIVED STATE & PAGINATION
  // =========================================================================

  const issuedList = issuedData?.certificates ?? [];
  const hasIssuedFilters = Boolean(
    issuedSearch.trim() || issuedCourseId || issuedStatus || issuedFromDate || issuedToDate,
  );

  const eligStudents = useMemo(() => eligData?.students ?? [], [eligData]);
  const eligTotalPages = Math.max(1, Math.ceil(eligStudents.length / ELIGIBILITY_PAGE_SIZE));
  const safeEligPage = Math.min(eligPage, eligTotalPages);
  const pagedEligStudents = useMemo(() => {
    const start = (safeEligPage - 1) * ELIGIBILITY_PAGE_SIZE;
    return eligStudents.slice(start, start + ELIGIBILITY_PAGE_SIZE);
  }, [eligStudents, safeEligPage]);

  const totalIssued = issuedData?.totalIssued ?? issuedData?.totalCertificates ?? 0;
  const validCount = issuedData?.validCount ?? issuedData?.validCertificates ?? 0;
  const revokedCount = issuedData?.revokedCount ?? Math.max(0, totalIssued - validCount);
  const topCourseTitle = issuedData?.topCourseTitle ?? null;
  const topCourseCount = issuedData?.topCourseCount ?? 0;
  const [previewIssuedAt] = useState(() => new Date().toISOString());

  const isAnyLoading =
    activeTab === "issued"
      ? loadingIssued
      : activeTab === "eligibility"
        ? loadingElig
        : activeTab === "config"
          ? loadingConfig
          : false;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý chứng chỉ"
        description="Quản lý chứng chỉ đã cấp, theo dõi hoàn thành để cấp chứng chỉ theo khóa và cấu hình phôi in PDF A4 kèm QR."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="md"
            loading={isAnyLoading}
            onClick={handleRefreshCurrentTab}
          >
            Làm mới
          </AdminButton>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Metric Strip — 4 chỉ số */}
      <AdminMetricStrip
        ariaLabel="Thống kê chứng chỉ toàn hệ thống"
        items={[
          {
            label: "Tổng chứng chỉ đã cấp",
            value: totalIssued,
            subtext: "Toàn bộ chứng chỉ trên hệ thống",
            tone: "blue",
          },
          {
            label: "Đang có hiệu lực (Valid)",
            value: validCount,
            subtext: "Chứng chỉ hợp lệ có thể xác thực QR",
            tone: "emerald",
          },
          {
            label: "Đã thu hồi (Revoked)",
            value: revokedCount,
            subtext: "Chứng chỉ đã bị vô hiệu hóa",
            tone: "red",
          },
          {
            label: "Khóa nhiều chứng chỉ nhất",
            value: topCourseCount > 0 ? `${topCourseCount} CC` : "0 CC",
            subtext: topCourseTitle ? topCourseTitle : "Chưa có dữ liệu chứng chỉ",
            tone: "amber",
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất tích hợp 3 Tab nghiệp vụ */}
      <section aria-label="Quản trị chứng chỉ" className="liquid-glass overflow-hidden rounded-lg">
        {/* Thanh chuyển Tab */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div
            role="tablist"
            aria-label="Chức năng quản lý chứng chỉ"
            className="inline-flex flex-wrap gap-1 rounded-md border border-slate-200/80 bg-white/55 p-1"
          >
            {TAB_ORDER.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-9 sm:px-3.5 ${isSelected
                    ? "bg-blue-700 text-white"
                    : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
                    }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === "issued" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                    >
                      {totalIssued}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === "issued" && (
            <AdminBadge variant="indigo">
              {(issuedData?.totalFilteredCount ?? issuedList.length).toLocaleString("vi-VN")} kết
              quả
            </AdminBadge>
          )}
          {activeTab === "eligibility" && eligData && (
            <AdminBadge variant="indigo">
              {eligStudents.length.toLocaleString("vi-VN")} học viên đang học
            </AdminBadge>
          )}
          {activeTab === "config" && courseConfig && (
            <AdminBadge variant={cfgEnabled ? "emerald" : "neutral"} dot>
              {cfgEnabled ? "Đang bật cấp chứng chỉ" : "Đang tắt cấp chứng chỉ"}
            </AdminBadge>
          )}
          {activeTab === "email" && (
            <AdminBadge variant="indigo">MailKit SMTP · Biểu mẫu động</AdminBadge>
          )}
        </div>

        {/* ================================================================= */}
        {/* TAB 1: DANH SÁCH CHỨNG CHỈ ĐÃ CẤP                                 */}
        {/* ================================================================= */}
        {activeTab === "issued" && (
          <>
            <div className="border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:px-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="w-full sm:min-w-[185px] sm:flex-1 xl:max-w-[235px]">
                  <AdminSearchInput
                    value={issuedSearch}
                    onChange={(e) => {
                      setIssuedSearch(e.target.value);
                      setIssuedPage(1);
                    }}
                    onClear={() => {
                      setIssuedSearch("");
                      setIssuedPage(1);
                    }}
                    placeholder="Tìm mã, tên, email..."
                    aria-label="Tìm kiếm chứng chỉ"
                  />
                </div>

                <div className="w-full sm:min-w-[175px] sm:flex-1">
                  <AdminSelect
                    value={issuedCourseId}
                    onChange={(e) => {
                      setIssuedCourseId(e.target.value);
                      setIssuedPage(1);
                    }}
                    aria-label="Lọc theo khóa học"
                  >
                    <option value="">Tất cả khóa học</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div className="w-full sm:w-[180px] sm:shrink-0">
                  <AdminSelect
                    value={issuedStatus}
                    onChange={(e) => {
                      setIssuedStatus(e.target.value);
                      setIssuedPage(1);
                    }}
                    aria-label="Lọc theo trạng thái chứng chỉ"
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="Valid">Hợp lệ (Valid)</option>
                    <option value="Revoked">Đã thu hồi (Revoked)</option>
                  </AdminSelect>
                </div>

                <AdminDateRangeInput
                  fromDate={issuedFromDate}
                  toDate={issuedToDate}
                  fromLabel="Từ ngày cấp"
                  toLabel="Đến ngày cấp"
                  clearLabel="Xóa lọc khoảng ngày cấp"
                  onChange={(nextFrom, nextTo) => {
                    setIssuedFromDate(nextFrom);
                    setIssuedToDate(nextTo);
                    setIssuedPage(1);
                  }}
                />

                {hasIssuedFilters && (
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="md"
                    className="w-full shrink-0 sm:w-auto"
                    onClick={() => {
                      setIssuedSearch("");
                      setIssuedCourseId("");
                      setIssuedStatus("");
                      setIssuedFromDate("");
                      setIssuedToDate("");
                      setIssuedPage(1);
                    }}
                  >
                    Đặt lại
                  </AdminButton>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="whitespace-nowrap px-5 py-3">Mã chứng chỉ</th>
                    <th className="min-w-[170px] px-4 py-3">Học viên</th>
                    <th className="min-w-[210px] px-4 py-3">Khóa học</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Ngày cấp</th>
                    <th className="min-w-[180px] whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                    <th className="w-[88px] whitespace-nowrap px-4 py-3 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loadingIssued ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-5 py-3.5">
                          <div className="h-4 w-32 rounded bg-slate-200/80" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-36 rounded bg-slate-200/80" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-44 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-4 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-5 w-20 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-8 w-8 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : issuedList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          Chưa có chứng chỉ nào phù hợp
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {hasIssuedFilters
                            ? "Thử thay đổi khoảng thời gian, khóa học hoặc từ khóa tìm kiếm."
                            : "Chứng chỉ sẽ tự động được cấp khi học viên đạt điều kiện hoàn thành khóa học hoặc khi Admin cấp thủ công."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    issuedList.map((cert) => {
                      const isValid = cert.status === "Valid";
                      return (
                        <tr
                          key={cert.certificateId}
                          className="transition-colors hover:bg-blue-50/40"
                        >
                          <td className="whitespace-nowrap px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => setPreviewCert(cert)}
                              className="rounded font-mono font-bold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                              title="Bấm để xem phôi PDF chứng chỉ"
                            >
                              {cert.certificateCode}
                            </button>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900">{cert.studentName}</p>
                            {cert.studentEmail && (
                              <p className="text-[11px] text-slate-500">{cert.studentEmail}</p>
                            )}
                          </td>
                          <td className="max-w-[300px] px-4 py-3.5">
                            <p className="font-medium leading-snug text-slate-800">
                              {cert.courseTitle}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                              {cert.courseLevel}
                              {cert.certificateTitle && cert.certificateTitle !== cert.courseTitle
                                ? ` · ${cert.certificateTitle}`
                                : ""}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-600 tabular-nums">
                            {formatDateTime(cert.issuedAt)}
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <div className="flex flex-col items-center">
                              <AdminBadge variant={isValid ? "emerald" : "rose"} dot>
                                {isValid ? "Hợp lệ" : "Đã thu hồi"}
                              </AdminBadge>
                              {!isValid && cert.revokeReason && (
                                <p className="mt-1 max-w-[230px] whitespace-normal text-center text-[11px] leading-snug text-red-600">
                                  Lý do: {cert.revokeReason}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="w-[88px] whitespace-nowrap px-4 py-3.5 text-center">
                            <AdminRowActionMenu
                              ariaLabel={`Thao tác chứng chỉ ${cert.certificateCode}`}
                              disabled={busyCertId === cert.certificateId}
                              widthClass="w-52"
                            >
                              {(close) => (
                                <div className="space-y-0.5 text-left text-xs">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setPreviewCert(cert);
                                    }}
                                    className="flex w-full items-center rounded-md px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                  >
                                    Xem phôi PDF
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      void handleCopyVerifyLink(cert.certificateCode);
                                    }}
                                    className="flex w-full items-center rounded-md px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                  >
                                    Sao chép link xác thực
                                  </button>
                                  <div className="my-1 border-t border-slate-200/80" />
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      openStatusModal(cert);
                                    }}
                                    className={`flex w-full items-center rounded-md px-2.5 py-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                      isValid
                                        ? "text-red-600 hover:bg-red-50"
                                        : "text-emerald-700 hover:bg-emerald-50"
                                    }`}
                                  >
                                    {isValid ? "Thu hồi chứng chỉ" : "Khôi phục hiệu lực"}
                                  </button>
                                </div>
                              )}
                            </AdminRowActionMenu>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={issuedData?.page ?? issuedPage}
              totalPages={Math.max(1, issuedData?.totalPages ?? 1)}
              totalItems={issuedData?.totalFilteredCount ?? issuedList.length}
              itemLabel="chứng chỉ"
              onPageChange={setIssuedPage}
            />
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 2: THEO DÕI HOÀN THÀNH & CẤP THEO KHÓA HỌC                    */}
        {/* ================================================================= */}
        {activeTab === "eligibility" && (
          <>
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
              <AdminSelect
                aria-label="Chọn khóa học để theo dõi hoàn thành"
                className="w-full sm:w-80"
                value={eligCourseId}
                onChange={(e) => {
                  setEligCourseId(e.target.value);
                  setEligPage(1);
                }}
              >
                {courses.length === 0 && <option value="">Chưa có khóa học nào</option>}
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>

              <AdminSearchInput
                className="w-full sm:flex-1"
                value={eligSearch}
                onChange={(e) => setEligSearch(e.target.value)}
                onClear={() => setEligSearch("")}
                placeholder="Tìm tên hoặc email học viên trong khóa học..."
                aria-label="Tìm học viên trong khóa học"
              />
            </div>

            {eligData && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-200/75 bg-blue-50/45 px-4 py-2.5 text-xs text-slate-700 sm:px-5">
                <span>
                  Chế độ chứng chỉ:{" "}
                  <strong className={eligData.certificateEnabled ? "text-emerald-700" : "text-red-600"}>
                    {eligData.certificateEnabled ? "Đang bật" : "Đang tắt"}
                  </strong>
                </span>
                <span>
                  Tiến độ tối thiểu:{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {eligData.minCompletionPercent}%
                  </strong>{" "}
                  ({eligData.totalCountedLessons} bài tính tiến độ)
                </span>
                <span>
                  Bài kiểm tra:{" "}
                  <strong className="text-slate-900">
                    {eligData.requireFinalQuizPass
                      ? eligData.hasActiveQuizzes
                        ? "Bắt buộc đạt bài kiểm tra"
                        : "Không có bài kiểm tra xuất bản"
                      : "Không yêu cầu"}
                  </strong>
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="min-w-[200px] px-5 py-3">Học viên</th>
                    <th className="whitespace-nowrap px-4 py-3">Ngày ghi danh</th>
                    <th className="min-w-[180px] px-4 py-3">Tiến độ video</th>
                    <th className="whitespace-nowrap px-4 py-3">Bài kiểm tra</th>
                    <th className="whitespace-nowrap px-4 py-3">Trạng thái chứng chỉ</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loadingElig ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-5 py-3.5">
                          <div className="h-4 w-40 rounded bg-slate-200/80" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-36 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-5 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-5 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="ml-auto h-7 w-28 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : pagedEligStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          Chưa có học viên nào đăng ký khóa học này
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Khi học viên đăng ký và tham gia học khóa này, tiến độ video và kết quả
                          kiểm tra sẽ hiển thị để bạn cấp chứng chỉ trực tiếp.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    pagedEligStudents.map((st) => {
                      const hasValidCert = st.certificateStatus === "Valid" && Boolean(st.certificateCode);
                      const hasRevokedCert = st.certificateStatus === "Revoked";
                      const minReq = eligData?.minCompletionPercent ?? 100;
                      const metProgress = st.completionPercent >= minReq;

                      return (
                        <tr key={st.userId} className="transition-colors hover:bg-blue-50/40">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-slate-900">{st.studentName}</p>
                            <p className="text-[11px] text-slate-500">{st.studentEmail}</p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 tabular-nums">
                            {formatDateTime(st.enrolledAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tabular-nums">
                              <span className={metProgress ? "text-emerald-700" : "text-slate-700"}>
                                {st.completionPercent}%
                              </span>
                              <span className="font-normal text-slate-500">
                                {st.completedLessons}/{st.totalLessons} bài
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90">
                              <div
                                className={`h-full rounded-full transition-all ${metProgress ? "bg-emerald-500" : "bg-blue-700"
                                  }`}
                                style={{ width: `${Math.min(100, Math.max(0, st.completionPercent))}%` }}
                              />
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            {!st.quizRequired ? (
                              <AdminBadge variant="neutral">Không yêu cầu</AdminBadge>
                            ) : st.quizPassed ? (
                              <AdminBadge variant="emerald" dot>
                                Đạt
                                {st.bestQuizScore !== null ? ` (${st.bestQuizScore}%)` : ""}
                              </AdminBadge>
                            ) : (
                              <AdminBadge variant="amber" dot>
                                Chưa đạt
                                {st.bestQuizScore !== null ? ` (${st.bestQuizScore}%)` : ""}
                              </AdminBadge>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            {hasValidCert ? (
                              <div>
                                <AdminBadge variant="emerald" dot>
                                  Đã cấp
                                </AdminBadge>
                                <p className="mt-0.5 font-mono text-[11px] font-semibold text-blue-700">
                                  {st.certificateCode}
                                </p>
                              </div>
                            ) : hasRevokedCert ? (
                              <AdminBadge variant="rose" dot>
                                Đã thu hồi
                              </AdminBadge>
                            ) : st.isEligible ? (
                              <AdminBadge variant="indigo" dot>
                                Đủ điều kiện
                              </AdminBadge>
                            ) : (
                              <AdminBadge variant="neutral">Chưa đủ điều kiện</AdminBadge>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            {hasValidCert && st.certificateCode ? (
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() => void handleOpenPreviewByCode(st.certificateCode!)}
                              >
                                Xem phôi PDF
                              </AdminButton>
                            ) : st.isEligible ? (
                              <AdminButton
                                type="button"
                                variant="primary"
                                size="xs"
                                loading={issuingUserId === st.userId}
                                onClick={() => void handleIssueCertificate(st, false)}
                              >
                                Cấp chứng chỉ
                              </AdminButton>
                            ) : (
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                disabled={issuingUserId === st.userId}
                                onClick={() => setOverrideTarget(st)}
                              >
                                Cấp ngoại lệ
                              </AdminButton>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safeEligPage}
              totalPages={eligTotalPages}
              totalItems={eligStudents.length}
              itemLabel="học viên"
              onPageChange={setEligPage}
            />
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 3: CẤU HÌNH PHÔI & ĐIỀU KIỆN THEO KHÓA HỌC                    */}
        {/* ================================================================= */}
        {activeTab === "config" && (
          <>
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label
                  htmlFor="config-course-select"
                  className="text-xs font-semibold text-slate-700"
                >
                  Khóa học cấu hình:
                </label>
                <AdminSelect
                  id="config-course-select"
                  className="w-full sm:w-96"
                  value={configCourseId}
                  onChange={(e) => setConfigCourseId(e.target.value)}
                >
                  {courses.length === 0 && <option value="">Chưa có khóa học nào</option>}
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>
              <p className="text-xs text-slate-600">
                Thay đổi cấu hình chứng chỉ áp dụng ngay và không làm ảnh hưởng tiến độ học viên.
              </p>
            </div>

            {loadingConfig ? (
              <div className="grid grid-cols-1 gap-6 p-5 xl:grid-cols-12">
                <div className="h-96 animate-pulse rounded-md bg-slate-200/60 xl:col-span-5" />
                <div className="aspect-[297/210] animate-pulse rounded-md bg-slate-200/60 xl:col-span-7" />
              </div>
            ) : !courseConfig ? (
              <div className="px-4 py-12 text-center">
                <p className="font-heading text-sm font-semibold text-slate-900">
                  Vui lòng chọn khóa học để cấu hình chứng chỉ
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 divide-y divide-slate-200/75 xl:grid-cols-12 xl:divide-x xl:divide-y-0">
                {/* Cột trái: Form cấu hình */}
                <form
                  onSubmit={(e) => void handleSaveCourseConfig(e)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveCourseConfig();
                    }
                  }}
                  className="space-y-4 bg-white/35 p-4 sm:p-5 xl:col-span-5"
                >
                  {/* Công tắc Bật/tắt cấp chứng chỉ */}
                  <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Bật cấp chứng chỉ hoàn thành
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Tự động xét duyệt và cấp chứng chỉ khi học viên đạt điều kiện.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cfgEnabled}
                      onClick={() => setCfgEnabled((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${cfgEnabled ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${cfgEnabled ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  {/* % Hoàn thành video tối thiểu */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="min-completion-number"
                        className="text-xs font-semibold text-slate-800"
                      >
                        Tỷ lệ hoàn thành bài học tối thiểu (%)
                      </label>
                      <span className="font-mono text-xs font-bold text-blue-700 tabular-nums">
                        {cfgMinPercent}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={1}
                        max={100}
                        value={cfgMinPercent}
                        onChange={(e) => setCfgMinPercent(Number(e.target.value))}
                        aria-label="Thanh trượt tỷ lệ hoàn thành bài học tối thiểu"
                        className="h-2 flex-1 cursor-pointer accent-blue-700"
                      />
                      <AdminInput
                        id="min-completion-number"
                        type="number"
                        min={1}
                        max={100}
                        value={cfgMinPercent}
                        onChange={(e) => {
                          const v = Number.parseInt(e.target.value || "1", 10);
                          setCfgMinPercent(Number.isNaN(v) ? 1 : Math.max(1, Math.min(100, v)));
                        }}
                        className="w-20 text-center font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Công tắc Yêu cầu đạt bài kiểm tra */}
                  <div className="flex items-center justify-between gap-3 border-y border-slate-200/70 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Yêu cầu đạt bài kiểm tra
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {courseConfig.hasActiveQuizzes
                          ? "Khóa học này đang có bài kiểm tra xuất bản."
                          : "Khóa học hiện chưa có bài kiểm tra xuất bản (sẽ bỏ qua nếu chưa tạo)."}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cfgRequireQuiz}
                      onClick={() => setCfgRequireQuiz((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${cfgRequireQuiz ? "bg-blue-700" : "bg-slate-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${cfgRequireQuiz ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  {/* Công tắc Hiển thị mã QR xác thực */}
                  <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Hiển thị mã QR xác thực trên phôi
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Gắn mã QR liên kết trực tiếp tới trang xác thực chứng chỉ công khai.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cfgShowQrCode}
                      onClick={() => setCfgShowQrCode((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${cfgShowQrCode ? "bg-blue-700" : "bg-slate-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${cfgShowQrCode ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  {/* Khu vực Soạn nội dung & Chèn Key biểu mẫu */}
                  <div className="space-y-3 border-b border-slate-200/70 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="text-xs font-semibold text-slate-900">
                        Soạn nội dung &amp; Chèn Key biểu mẫu động
                      </p>
                      <span className="text-[11px] font-medium text-blue-700">
                        Đang chọn: {CERT_FIELD_LABELS[activeCertField]}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CERTIFICATE_PLACEHOLDER_KEYS.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          title={`Chèn ${item.key} (${item.label})`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleInsertCertKey(item.key)}
                          className="inline-flex min-h-9 items-center gap-1 rounded border border-blue-200 bg-blue-50/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-8"
                        >
                          <span aria-hidden="true" className="text-blue-600">
                            +
                          </span>
                          <span>{item.key}</span>
                        </button>
                      ))}
                    </div>

                    {/* Tiêu đề chứng chỉ tùy chỉnh */}
                    <div>
                      <label
                        htmlFor="cfg-cert-title"
                        className="mb-1.5 block text-xs font-semibold text-slate-800"
                      >
                        Tiêu đề hiển thị trên chứng chỉ
                      </label>
                      <AdminInput
                        ref={(el) => {
                          certFieldRefs.current.certificateTitle = el;
                        }}
                        id="cfg-cert-title"
                        type="text"
                        maxLength={200}
                        value={cfgTitle}
                        onFocus={() => setActiveCertField("certificateTitle")}
                        onChange={(e) => setCfgTitle(e.target.value)}
                        placeholder={courseConfig.courseTitle}
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Để trống sẽ tự động lấy tên khóa học: “{courseConfig.courseTitle}”.
                      </p>
                    </div>

                    {/* Tiêu đề tiếng Anh & tiếng Việt */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cfg-heading-en"
                          className="mb-1.5 block text-xs font-semibold text-slate-800"
                        >
                          Tiêu đề tiếng Anh
                        </label>
                        <AdminInput
                          ref={(el) => {
                            certFieldRefs.current.headingEn = el;
                          }}
                          id="cfg-heading-en"
                          type="text"
                          maxLength={150}
                          value={cfgHeadingEn}
                          onFocus={() => setActiveCertField("headingEn")}
                          onChange={(e) => setCfgHeadingEn(e.target.value)}
                          placeholder={DEFAULT_CERTIFICATE_TEXT.headingEn}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-heading-vi"
                          className="mb-1.5 block text-xs font-semibold text-slate-800"
                        >
                          Tiêu đề tiếng Việt
                        </label>
                        <AdminInput
                          ref={(el) => {
                            certFieldRefs.current.headingVi = el;
                          }}
                          id="cfg-heading-vi"
                          type="text"
                          maxLength={200}
                          value={cfgHeadingVi}
                          onFocus={() => setActiveCertField("headingVi")}
                          onChange={(e) => setCfgHeadingVi(e.target.value)}
                          placeholder={DEFAULT_CERTIFICATE_TEXT.headingVi}
                        />
                      </div>
                    </div>

                    {/* Lời dẫn học viên */}
                    <div>
                      <label
                        htmlFor="cfg-intro-text"
                        className="mb-1.5 block text-xs font-semibold text-slate-800"
                      >
                        Lời dẫn học viên
                      </label>
                      <AdminInput
                        ref={(el) => {
                          certFieldRefs.current.introText = el;
                        }}
                        id="cfg-intro-text"
                        type="text"
                        maxLength={250}
                        value={cfgIntroText}
                        onFocus={() => setActiveCertField("introText")}
                        onChange={(e) => setCfgIntroText(e.target.value)}
                        placeholder={DEFAULT_CERTIFICATE_TEXT.introText}
                      />
                    </div>

                    {/* Nội dung hoàn thành */}
                    <div>
                      <label
                        htmlFor="cfg-completion-text"
                        className="mb-1.5 block text-xs font-semibold text-slate-800"
                      >
                        Nội dung hoàn thành khóa học
                      </label>
                      <AdminInput
                        ref={(el) => {
                          certFieldRefs.current.completionText = el;
                        }}
                        id="cfg-completion-text"
                        type="text"
                        maxLength={350}
                        value={cfgCompletionText}
                        onFocus={() => setActiveCertField("completionText")}
                        onChange={(e) => setCfgCompletionText(e.target.value)}
                        placeholder={DEFAULT_CERTIFICATE_TEXT.completionText}
                      />
                    </div>

                    {/* Tách riêng Tên người ký & Chức danh người ký */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cfg-signer-name"
                          className="mb-1.5 block text-xs font-semibold text-slate-800"
                        >
                          Tên người ký (dòng trên, in nghiêng)
                        </label>
                        <AdminInput
                          ref={(el) => {
                            certFieldRefs.current.signerName = el;
                          }}
                          id="cfg-signer-name"
                          type="text"
                          maxLength={120}
                          value={cfgSignerName}
                          onFocus={() => setActiveCertField("signerName")}
                          onChange={(e) => setCfgSignerName(e.target.value)}
                          placeholder={DEFAULT_CERTIFICATE_TEXT.signerName}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-signer-title"
                          className="mb-1.5 block text-xs font-semibold text-slate-800"
                        >
                          Chức danh người ký (dòng dưới, in hoa)
                        </label>
                        <AdminInput
                          ref={(el) => {
                            certFieldRefs.current.signerTitle = el;
                          }}
                          id="cfg-signer-title"
                          type="text"
                          maxLength={180}
                          value={cfgSignerTitle}
                          onFocus={() => setActiveCertField("signerTitle")}
                          onChange={(e) => setCfgSignerTitle(e.target.value)}
                          placeholder={DEFAULT_CERTIFICATE_TEXT.signerTitle}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Upload / Xóa ảnh nền phôi chứng chỉ */}
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-800">
                      Ảnh nền phôi chứng chỉ (tùy chọn · JPG/PNG/WebP ≤ 5MB)
                    </span>
                    <input
                      ref={templateFileInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleUploadTemplateFile(e)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={uploadingTemplate}
                        onClick={() => templateFileInputRef.current?.click()}
                      >
                        {cfgTemplateUrl ? "Thay ảnh nền phôi" : "Tải lên ảnh nền phôi"}
                      </AdminButton>
                      {cfgTemplateUrl && (
                        <AdminButton
                          type="button"
                          variant="dangerSoft"
                          size="sm"
                          onClick={() => setCfgTemplateUrl(null)}
                        >
                          Xóa ảnh nền
                        </AdminButton>
                      )}
                    </div>
                    {cfgTemplateUrl && (
                      <p className="mt-1.5 truncate font-mono text-[11px] text-slate-500">
                        Đang dùng: {cfgTemplateUrl}
                      </p>
                    )}
                  </div>

                  {/* Nút chân Form — đúng thứ tự: Secondary trái, Primary ngoài cùng phải */}
                  <div className="flex flex-col-reverse gap-2 border-t border-slate-200/75 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="md"
                      className="w-full sm:w-auto"
                      onClick={() => setConfirmResetCertText(true)}
                    >
                      Khôi phục câu chữ mặc định
                    </AdminButton>
                    <AdminButton
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={savingConfig}
                      className="w-full sm:w-auto"
                    >
                      Lưu cấu hình
                    </AdminButton>
                  </div>
                </form>

                {/* Cột phải: Live Preview Phôi A4 (Sticky trên màn hình lớn để luôn thấy thay đổi khi gõ) */}
                <div className="flex flex-col gap-3 bg-white/20 p-4 sm:p-5 xl:sticky xl:top-4 xl:col-span-7 xl:self-start">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-heading text-sm font-semibold text-slate-900">
                        Xem trước trực tiếp phôi chứng chỉ A4 ngang
                      </h3>
                      <p className="text-xs text-slate-600">
                        Tự động thay thế các {"{{Key}}"} và cập nhật tức thì khi bạn nhập nội dung.
                      </p>
                    </div>
                    <AdminBadge variant="amber">Live Preview · A4</AdminBadge>
                  </div>

                  <div className="py-1">
                    <CertificateSheet
                      compact
                      certificateCode={`EL-${(courseConfig.courseLevel || "COURSE")
                        .replace(/[^A-Za-z0-9]/g, "")
                        .toUpperCase()
                        .slice(0, 6) || "CERT"}-202612-YZCX`}
                      studentName="Nguyễn Minh Anh"
                      certificateTitle={cfgTitle.trim() || courseConfig.courseTitle}
                      courseTitle={courseConfig.courseTitle}
                      courseLevel={courseConfig.courseLevel}
                      totalDurationSeconds={courseConfig.totalDurationSeconds}
                      issuedAt={previewIssuedAt}
                      status="Valid"
                      certificateTemplateUrl={cfgTemplateUrl}
                      certificateSignerName={
                        cfgSignerName.trim() || DEFAULT_CERTIFICATE_TEXT.signerName
                      }
                      headingEn={cfgHeadingEn}
                      headingVi={cfgHeadingVi}
                      introText={cfgIntroText}
                      completionText={cfgCompletionText}
                      signerName={cfgSignerName}
                      signerTitle={cfgSignerTitle}
                      showQrCode={cfgShowQrCode}
                      platformName="English Lab AI"
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 4: CẤU HÌNH EMAIL TỰ ĐỘNG (MAILKIT + KEY BIỂU MẪU ĐỘNG)       */}
        {/* ================================================================= */}
        {activeTab === "email" && (
          <AdminEmailTemplatesTab refreshSignal={emailRefreshSignal} />
        )}
      </section>

      {/* Modal Xem Phôi PDF Chứng Chỉ */}
      <AdminModal
        open={previewCert !== null}
        onClose={() => setPreviewCert(null)}
        title={previewCert ? `Phôi chứng chỉ ${previewCert.certificateCode}` : ""}
        subtitle={
          previewCert ? `${previewCert.studentName} · ${previewCert.courseTitle}` : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          previewCert ? (
            <>
              <AdminButton type="button" variant="secondary" onClick={() => setPreviewCert(null)}>
                Đóng
              </AdminButton>
              <Link
                href={`/certificates/${encodeURIComponent(previewCert.certificateCode)}`}
                target="_blank"
                className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                Mở trang in PDF
              </Link>
            </>
          ) : null
        }
      >
        {previewCert && (
          <div className="mx-auto w-full max-w-[min(100%,660px,calc((88dvh-180px)*1.414))]">
            <CertificateSheet
              compact
              certificateCode={previewCert.certificateCode}
              studentName={previewCert.studentName}
              certificateTitle={previewCert.certificateTitle}
              courseTitle={previewCert.courseTitle}
              courseLevel={previewCert.courseLevel}
              totalDurationSeconds={previewCert.totalDurationSeconds}
              issuedAt={previewCert.issuedAt}
              status={previewCert.status}
              revokeReason={previewCert.revokeReason}
              certificateTemplateUrl={previewCert.certificateTemplateUrl}
              certificateSignerName={previewCert.certificateSignerName}
              platformName={previewCert.platformName}
              headingEn={previewCert.headingEn}
              headingVi={previewCert.headingVi}
              introText={previewCert.introText}
              completionText={previewCert.completionText}
              signerName={previewCert.signerName}
              signerTitle={previewCert.signerTitle}
              showQrCode={previewCert.showQrCode ?? true}
            />
          </div>
        )}
      </AdminModal>

      {/* Modal Xác nhận Thu hồi / Khôi phục (kèm ô nhập Lý do thu hồi) */}
      <AdminModal
        open={statusTarget !== null}
        onClose={() => {
          setStatusTarget(null);
          setRevokeReasonInput("");
        }}
        title={
          statusTarget?.status === "Valid"
            ? "Thu hồi hiệu lực chứng chỉ"
            : "Khôi phục hiệu lực chứng chỉ"
        }
        subtitle={
          statusTarget
            ? `${statusTarget.certificateCode} · Học viên: ${statusTarget.studentName}`
            : undefined
        }
        maxWidthClass="max-w-md"
        footer={
          statusTarget ? (
            <>
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => {
                  setStatusTarget(null);
                  setRevokeReasonInput("");
                }}
              >
                Hủy
              </AdminButton>
              <AdminButton
                type="button"
                variant={statusTarget.status === "Valid" ? "danger" : "success"}
                loading={busyCertId === statusTarget.certificateId}
                onClick={() => void handleSubmitStatusChange()}
              >
                {statusTarget.status === "Valid" ? "Thu hồi chứng chỉ" : "Khôi phục hiệu lực"}
              </AdminButton>
            </>
          ) : null
        }
      >
        {statusTarget && (
          <form onSubmit={(e) => void handleSubmitStatusChange(e)} className="space-y-4">
            <p className="text-sm text-slate-700">
              {statusTarget.status === "Valid"
                ? `Chứng chỉ ${statusTarget.certificateCode} sẽ bị đánh dấu Đã thu hồi (Revoked) trên trang xác thực QR công khai. Thao tác sẽ được ghi vào Nhật ký hệ thống.`
                : `Chứng chỉ ${statusTarget.certificateCode} sẽ được khôi phục về trạng thái Hợp lệ (Valid) và xóa lý do thu hồi trước đó.`}
            </p>

            {statusTarget.status === "Valid" && (
              <div>
                <label
                  htmlFor="revoke-reason-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-800"
                >
                  Lý do thu hồi (hiển thị trên trang xác thực công khai)
                </label>
                <textarea
                  id="revoke-reason-input"
                  rows={3}
                  maxLength={500}
                  autoFocus
                  value={revokeReasonInput}
                  onChange={(e) => setRevokeReasonInput(e.target.value)}
                  placeholder="Ví dụ: Phát hiện gian lận bài kiểm tra cuối khóa hoặc cấp nhầm thông tin..."
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            )}
          </form>
        )}
      </AdminModal>

      {/* Confirm Dialog Cấp chứng chỉ ngoại lệ */}
      <AdminConfirmDialog
        open={overrideTarget !== null}
        title="Xác nhận cấp chứng chỉ ngoại lệ?"
        description={
          overrideTarget
            ? `Học viên "${overrideTarget.studentName}" hiện chưa đạt đủ điều kiện tự động (${overrideTarget.completionPercent}% tiến độ video). Bạn có chắc chắn muốn cấp chứng chỉ ngoại lệ cho học viên này không? Thao tác sẽ được ghi vào Nhật ký hệ thống.`
            : ""
        }
        confirmLabel="Xác nhận cấp ngoại lệ"
        variant="primary"
        loading={overrideTarget !== null && issuingUserId === overrideTarget.userId}
        onConfirm={() => {
          if (overrideTarget) void handleIssueCertificate(overrideTarget, true);
        }}
        onCancel={() => setOverrideTarget(null)}
      />

      {/* Confirm Dialog Khôi phục câu chữ mặc định của phôi chứng chỉ */}
      <AdminConfirmDialog
        open={confirmResetCertText}
        title="Khôi phục câu chữ mặc định?"
        description={
          courseConfig
            ? `Toàn bộ câu chữ phôi chứng chỉ (tiêu đề, lời dẫn, nội dung hoàn thành, tên & chức danh người ký) của khóa "${courseConfig.courseTitle}" sẽ được khôi phục về mặc định chuẩn English Lab AI.`
            : ""
        }
        confirmLabel="Khôi phục mặc định"
        variant="primary"
        loading={resettingConfigText}
        onConfirm={() => void handleConfirmResetCertText()}
        onCancel={() => setConfirmResetCertText(false)}
      />
    </div>
  );
}
