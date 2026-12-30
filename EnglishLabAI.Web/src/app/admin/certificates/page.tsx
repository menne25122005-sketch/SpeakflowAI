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
import { GRADING_SCALE_OPTIONS, getGradingScaleMeta } from "@/lib/evaluation";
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
  { key: "{{CertificateNumber}}", label: "Số chứng chỉ tăng dần" },
  { key: "{{CertificateCode}}", label: "Mã xác thực chứng chỉ" },
  { key: "{{IssuedAt}}", label: "Ngày cấp" },
  { key: "{{GraduationGrade}}", label: "Xếp loại tốt nghiệp (A/B/C/D)" },
  { key: "{{FinalScore}}", label: "Điểm tổng kết (/100)" },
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
  // TAB 1: DANH SÁCH CHỨNG CHỈ ĐÃ CẤP (THEO CHƯƠNG TRÌNH -> KHÓA HỌC)
  // =========================================================================
  const [issuedData, setIssuedData] = useState<AdminCertificateListResponse | null>(null);
  const [issuedViewMode, setIssuedViewMode] = useState<"grouped" | "table">("grouped");
  const [issuedSearch, setIssuedSearch] = useState("");
  const [issuedProgramId, setIssuedProgramId] = useState("");
  const [issuedCourseId, setIssuedCourseId] = useState("");
  const [issuedStatus, setIssuedStatus] = useState("");
  const [issuedFromDate, setIssuedFromDate] = useState("");
  const [issuedToDate, setIssuedToDate] = useState("");
  const [issuedPage, setIssuedPage] = useState(1);
  const [loadingIssued, setLoadingIssued] = useState(true);
  const [busyCertId, setBusyCertId] = useState<number | null>(null);
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<number, boolean>>({});
  const [courseCertsById, setCourseCertsById] = useState<Record<number, CertificateItemResponse[]>>({});
  const [loadingCourseCertIds, setLoadingCourseCertIds] = useState<Record<number, boolean>>({});

  // Modal Preview PDF & Modal Thu hồi / Khôi phục
  const [previewCert, setPreviewCert] = useState<CertificateItemResponse | null>(null);
  const [statusTarget, setStatusTarget] = useState<CertificateItemResponse | null>(null);
  const [revokeReasonInput, setRevokeReasonInput] = useState("");

  // =========================================================================
  // TAB 2: THEO DÕI HOÀN THÀNH & CẤP THEO KHÓA HỌC
  // =========================================================================
  const [eligProgramId, setEligProgramId] = useState("");
  const [eligCourseId, setEligCourseId] = useState("");
  const [eligSearch, setEligSearch] = useState("");
  const [eligPage, setEligPage] = useState(1);
  const [eligData, setEligData] = useState<AdminCourseCertificateEligibilityResponse | null>(null);
  const [loadingElig, setLoadingElig] = useState(false);
  const [issuingKey, setIssuingKey] = useState<string | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<AdminCourseStudentEligibilityItem | null>(
    null,
  );

  // =========================================================================
  // TAB 3: CẤU HÌNH PHÔI & ĐIỀU KIỆN THEO KHÓA HỌC
  // =========================================================================
  const [configProgramId, setConfigProgramId] = useState("");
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
  const [cfgGradingScale, setCfgGradingScale] = useState<string>("Scale100");
  const [cfgProgressWeight, setCfgProgressWeight] = useState(20);
  const [cfgProcessWeight, setCfgProcessWeight] = useState(30);
  const [cfgFinalWeight, setCfgFinalWeight] = useState(50);
  const [cfgGradeAMin, setCfgGradeAMin] = useState(85);
  const [cfgGradeBMin, setCfgGradeBMin] = useState(75);
  const [cfgGradeCMin, setCfgGradeCMin] = useState(65);
  const [cfgGradeDMin, setCfgGradeDMin] = useState(50);
  const [cfgShowGradeOnCert, setCfgShowGradeOnCert] = useState(true);
  const [activeCertField, setActiveCertField] = useState<CertTextFieldKey>("completionText");

  const activeScaleMeta = getGradingScaleMeta(cfgGradingScale);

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
      const parsedProgramId =
        issuedProgramId !== "" ? Number(issuedProgramId) : undefined;
      const res = await certificateService.getAdminCertificates({
        programDetailId:
          parsedProgramId !== undefined && !Number.isNaN(parsedProgramId)
            ? parsedProgramId
            : undefined,
        courseId: issuedCourseId ? Number(issuedCourseId) : undefined,
        status: issuedStatus || undefined,
        fromDate: issuedFromDate || undefined,
        toDate: issuedToDate || undefined,
        search: issuedSearch.trim() || undefined,
        page: issuedPage,
        pageSize: ISSUED_PAGE_SIZE,
      });
      setIssuedData(res);
      setCourseCertsById({});
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
    } finally {
      setLoadingIssued(false);
    }
  }, [
    issuedProgramId,
    issuedCourseId,
    issuedStatus,
    issuedFromDate,
    issuedToDate,
    issuedSearch,
    issuedPage,
  ]);

  const loadCertificatesForCourseGroup = useCallback(
    async (courseId: number) => {
      setLoadingCourseCertIds((prev) => ({ ...prev, [courseId]: true }));
      try {
        const res = await certificateService.getAdminCertificates({
          courseId,
          status: issuedStatus || undefined,
          fromDate: issuedFromDate || undefined,
          toDate: issuedToDate || undefined,
          search: issuedSearch.trim() || undefined,
          page: 1,
          pageSize: 50,
        });
        setCourseCertsById((prev) => ({ ...prev, [courseId]: res.certificates }));
      } catch (err) {
        toast.error(parseApiError(err, "Không thể tải chứng chỉ của khóa học này.").message);
      } finally {
        setLoadingCourseCertIds((prev) => ({ ...prev, [courseId]: false }));
      }
    },
    [issuedStatus, issuedFromDate, issuedToDate, issuedSearch, toast],
  );

  function handleToggleCourseGroup(courseId: number) {
    setExpandedCourseIds((prev) => {
      const nextOpen = !prev[courseId];
      if (nextOpen && !courseCertsById[courseId]) {
        void loadCertificatesForCourseGroup(courseId);
      }
      return { ...prev, [courseId]: nextOpen };
    });
  }

  function handleJumpToCourseTab(targetTab: "eligibility" | "config", courseId: number) {
    const targetCourse = courses.find((c) => c.courseId === courseId);
    const progVal = targetCourse?.programDetailId ? String(targetCourse.programDetailId) : "";
    if (targetTab === "eligibility") {
      setEligProgramId(progVal);
      setEligCourseId(String(courseId));
      setEligPage(1);
    } else {
      setConfigProgramId(progVal);
      setConfigCourseId(String(courseId));
    }
    setActiveTab(targetTab);
  }

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadIssuedCertificates();
      },
      issuedSearch.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [loadIssuedCertificates, issuedSearch]);

  useEffect(() => {
    if (activeTab !== "issued" || issuedViewMode !== "grouped") return;
    const openIds = Object.entries(expandedCourseIds)
      .filter(([, isOpen]) => isOpen)
      .map(([id]) => Number(id))
      .filter((cid) => !courseCertsById[cid] && !loadingCourseCertIds[cid]);
    if (openIds.length === 0) return;

    const timer = window.setTimeout(() => {
      openIds.forEach((cid) => {
        void loadCertificatesForCourseGroup(cid);
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    issuedViewMode,
    expandedCourseIds,
    courseCertsById,
    loadingCourseCertIds,
    loadCertificatesForCourseGroup,
  ]);

  const loadEligibility = useCallback(async () => {
    const cid = eligCourseId ? Number(eligCourseId) : undefined;
    const pid = eligProgramId !== "" ? Number(eligProgramId) : undefined;

    setLoadingElig(true);
    setError(null);
    try {
      const res = await certificateService.getCourseEligibility({
        courseId: cid && !Number.isNaN(cid) ? cid : undefined,
        programDetailId: pid !== undefined && !Number.isNaN(pid) ? pid : undefined,
        search: eligSearch,
      });
      setEligData(res);
      setEligPage(1);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải tiến độ hoàn thành khóa học.").message);
    } finally {
      setLoadingElig(false);
    }
  }, [eligCourseId, eligProgramId, eligSearch]);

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
      const loadedMeta = getGradingScaleMeta(cfg.gradingScale);
      setCfgGradingScale(loadedMeta.value);
      setCfgProgressWeight(cfg.progressWeightPercent ?? 20);
      setCfgProcessWeight(cfg.processExamWeightPercent ?? 30);
      setCfgFinalWeight(cfg.finalExamWeightPercent ?? 50);
      setCfgGradeAMin(cfg.gradeAMinScore ?? loadedMeta.defaultThresholds.a);
      setCfgGradeBMin(cfg.gradeBMinScore ?? loadedMeta.defaultThresholds.b);
      setCfgGradeCMin(cfg.gradeCMinScore ?? loadedMeta.defaultThresholds.c);
      setCfgGradeDMin(cfg.gradeDMinScore ?? loadedMeta.defaultThresholds.d);
      setCfgShowGradeOnCert(cfg.showGradeOnCertificate ?? true);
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
    const cid = student.courseId || Number(eligCourseId);
    if (!cid) return;

    const rowKey = `${cid}-${student.userId}`;
    setIssuingKey(rowKey);
    setError(null);
    try {
      const issued = await certificateService.issueCertificateByAdmin({
        userId: student.userId,
        courseId: cid,
        overrideEligibility,
      });
      toast.success(
        `Đã cấp chứng chỉ Số ${issued.certificateNumber} (${issued.certificateCode}) cho học viên "${student.studentName}".`,
      );
      setOverrideTarget(null);
      await Promise.all([loadEligibility(), loadIssuedCertificates()]);
    } catch (err) {
      const msg = parseApiError(err, "Không thể cấp chứng chỉ cho học viên.").message;
      setError(msg);
      toast.error(msg);
      setOverrideTarget(null);
    } finally {
      setIssuingKey(null);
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
    const totalWeight = cfgProgressWeight + cfgProcessWeight + cfgFinalWeight;
    if (totalWeight !== 100) {
      const msg = `Tổng 3 trọng số đánh giá (Tiến độ + Thi quá trình + Thi cuối khóa) phải bằng 100% (hiện tại ${totalWeight}%).`;
      setError(msg);
      toast.error(msg);
      return;
    }

    const scaleMeta = getGradingScaleMeta(cfgGradingScale);
    if (scaleMeta.value === "PassFail") {
      if (cfgGradeDMin <= 0 || cfgGradeDMin > 100) {
        const msg = "Mức điểm Đạt tối thiểu phải từ 1 đến 100%.";
        setError(msg);
        toast.error(msg);
        return;
      }
    } else if (
      !(
        cfgGradeAMin <= scaleMeta.maxScore &&
        cfgGradeAMin > cfgGradeBMin &&
        cfgGradeBMin > cfgGradeCMin &&
        cfgGradeCMin > cfgGradeDMin &&
        cfgGradeDMin > 0
      )
    ) {
      const msg = `Mốc điểm xếp loại theo ${scaleMeta.shortLabel} phải giảm dần hợp lệ: ${scaleMeta.maxScore} ≥ A > B > C > D > 0.`;
      setError(msg);
      toast.error(msg);
      return;
    }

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
        gradingScale: scaleMeta.value,
        progressWeightPercent: cfgProgressWeight,
        processExamWeightPercent: cfgProcessWeight,
        finalExamWeightPercent: cfgFinalWeight,
        gradeAMinScore: cfgGradeAMin,
        gradeBMinScore: cfgGradeBMin,
        gradeCMinScore: cfgGradeCMin,
        gradeDMinScore: cfgGradeDMin,
        showGradeOnCertificate: cfgShowGradeOnCert,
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
      const updatedMeta = getGradingScaleMeta(updated.gradingScale);
      setCfgGradingScale(updatedMeta.value);
      setCfgProgressWeight(updated.progressWeightPercent ?? 20);
      setCfgProcessWeight(updated.processExamWeightPercent ?? 30);
      setCfgFinalWeight(updated.finalExamWeightPercent ?? 50);
      setCfgGradeAMin(updated.gradeAMinScore ?? updatedMeta.defaultThresholds.a);
      setCfgGradeBMin(updated.gradeBMinScore ?? updatedMeta.defaultThresholds.b);
      setCfgGradeCMin(updated.gradeCMinScore ?? updatedMeta.defaultThresholds.c);
      setCfgGradeDMin(updated.gradeDMinScore ?? updatedMeta.defaultThresholds.d);
      setCfgShowGradeOnCert(updated.showGradeOnCertificate ?? true);
      toast.success(`Đã lưu cấu hình chứng chỉ & ${updatedMeta.shortLabel} cho khóa "${updated.courseTitle}".`);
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

  const programOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; count: number }>();
    let unassignedCount = 0;
    for (const c of courses) {
      if (c.programDetailId && c.programName) {
        const key = String(c.programDetailId);
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, {
            value: key,
            label: c.programName,
            count: 1,
          });
        }
      } else {
        unassignedCount += 1;
      }
    }
    const list = Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "vi"));
    if (unassignedCount > 0) {
      list.push({
        value: "0",
        label: "Chưa phân chương trình học",
        count: unassignedCount,
      });
    }
    return list;
  }, [courses]);

  const filterCoursesByProgram = useCallback(
    (programValue: string) => {
      if (!programValue) return courses;
      if (programValue === "0") return courses.filter((c) => !c.programDetailId);
      const pid = Number(programValue);
      return courses.filter((c) => c.programDetailId === pid);
    },
    [courses],
  );

  const issuedCourseOptions = useMemo(
    () => filterCoursesByProgram(issuedProgramId),
    [filterCoursesByProgram, issuedProgramId],
  );
  const eligCourseOptions = useMemo(
    () => filterCoursesByProgram(eligProgramId),
    [filterCoursesByProgram, eligProgramId],
  );
  const configCourseOptions = useMemo(
    () => filterCoursesByProgram(configProgramId),
    [filterCoursesByProgram, configProgramId],
  );

  const issuedList = issuedData?.certificates ?? [];
  const programGroups = issuedData?.programGroups ?? [];
  const hasIssuedFilters = Boolean(
    issuedSearch.trim() ||
      issuedProgramId ||
      issuedCourseId ||
      issuedStatus ||
      issuedFromDate ||
      issuedToDate,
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
  const nextCertNumber = issuedData?.nextCertificateNumber || "000001";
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
            size="sm"
            className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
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
            subtext: `Số chứng chỉ kế tiếp: ${nextCertNumber}`,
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
            <div className="space-y-3 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:px-5">
              {/* Chuyển đổi chế độ xem: Theo Chương trình & Khóa học vs Dạng bảng */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div
                  role="tablist"
                  aria-label="Chế độ hiển thị danh sách chứng chỉ"
                  className="inline-flex w-full rounded-md border border-slate-200/85 bg-white/75 p-0.5 sm:w-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={issuedViewMode === "grouped"}
                    onClick={() => setIssuedViewMode("grouped")}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        setIssuedViewMode((prev) => (prev === "grouped" ? "table" : "grouped"));
                      }
                    }}
                    className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold transition sm:flex-initial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      issuedViewMode === "grouped"
                        ? "bg-blue-700 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Theo Chương trình &amp; Khóa học ({programGroups.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={issuedViewMode === "table"}
                    onClick={() => setIssuedViewMode("table")}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        setIssuedViewMode((prev) => (prev === "grouped" ? "table" : "grouped"));
                      }
                    }}
                    className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold transition sm:flex-initial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      issuedViewMode === "table"
                        ? "bg-blue-700 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Dạng bảng chi tiết
                  </button>
                </div>

                {issuedViewMode === "grouped" && (
                  <p className="text-xs text-slate-600">
                    Bấm vào từng khóa học để mở sổ chứng chỉ đã cấp của khóa đó.
                  </p>
                )}
              </div>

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
                    placeholder="Tìm số CC, mã, tên, chương trình..."
                    aria-label="Tìm kiếm theo số chứng chỉ, mã, học viên, khóa học hoặc chương trình học"
                  />
                </div>

                <div className="w-full sm:min-w-[185px] sm:flex-1">
                  <AdminSelect
                    value={issuedProgramId}
                    onChange={(e) => {
                      setIssuedProgramId(e.target.value);
                      setIssuedCourseId("");
                      setIssuedPage(1);
                    }}
                    aria-label="Lọc theo chương trình học"
                  >
                    <option value="">Tất cả chương trình học</option>
                    {programOptions.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label} ({p.count} khóa)
                      </option>
                    ))}
                  </AdminSelect>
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
                    <option value="">
                      {issuedProgramId ? "Tất cả khóa trong chương trình" : "Tất cả khóa học"}
                    </option>
                    {issuedCourseOptions.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div className="w-full sm:w-[175px] sm:shrink-0">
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
                      setIssuedProgramId("");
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

            {issuedViewMode === "grouped" ? (
              <div className="divide-y divide-slate-200/80">
                {loadingIssued ? (
                  <div className="space-y-3 p-5">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="h-16 animate-pulse rounded-md bg-slate-200/60" />
                    ))}
                  </div>
                ) : programGroups.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-900">
                      Chưa có chứng chỉ nào phù hợp
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {hasIssuedFilters
                        ? "Thử thay đổi chương trình học, khóa học hoặc từ khóa tìm kiếm."
                        : "Chứng chỉ sẽ tự động tổ chức theo Chương trình học và Khóa học ngay khi có chứng chỉ được cấp."}
                    </p>
                  </div>
                ) : (
                  programGroups.map((program) => (
                    <div key={program.programDetailId ?? "unassigned"} className="bg-white/25">
                      {/* Tầng 1: Tiêu đề Chương trình học */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/85 px-4 py-3 sm:px-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-heading text-sm font-bold text-slate-900">
                            {program.programName}
                          </h3>
                          {program.programCode && (
                            <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700">
                              {program.programCode}
                            </span>
                          )}
                          <span className="text-xs text-slate-600 tabular-nums">
                            {program.courseCount} khóa học
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
                          <AdminBadge variant="emerald" dot>
                            {program.validCount} hợp lệ
                          </AdminBadge>
                          {program.revokedCount > 0 && (
                            <AdminBadge variant="rose" dot>
                              {program.revokedCount} thu hồi
                            </AdminBadge>
                          )}
                        </div>
                      </div>

                      {/* Tầng 2: Danh sách Khóa học thuộc Chương trình */}
                      <div className="divide-y divide-slate-200/70">
                        {program.courses.map((cg) => {
                          const isExpanded = Boolean(expandedCourseIds[cg.courseId]);
                          const courseCerts = courseCertsById[cg.courseId] ?? [];
                          const isLoadingCourseCerts = Boolean(loadingCourseCertIds[cg.courseId]);

                          return (
                            <div key={cg.courseId}>
                              <div className="flex flex-col gap-2.5 bg-white/40 px-4 py-3.5 transition-colors hover:bg-blue-50/35 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => handleToggleCourseGroup(cg.courseId)}
                                  className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                >
                                  <svg
                                    viewBox="0 0 20 20"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                    className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                                      isExpanded ? "rotate-90 text-blue-700" : ""
                                    }`}
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      d="M7.5 5l5 5-5 5"
                                    />
                                  </svg>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-heading text-sm font-semibold text-slate-900">
                                        {cg.courseTitle}
                                      </span>
                                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-blue-700">
                                        {cg.courseLevel}
                                      </span>
                                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                        {cg.gradingScaleLabel}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                      Tổng <strong className="text-slate-900">{cg.totalCount}</strong> chứng chỉ
                                      {" · "}
                                      <span className="font-medium text-emerald-700">{cg.validCount} hợp lệ</span>
                                      {cg.revokedCount > 0 && (
                                        <>
                                          {" · "}
                                          <span className="font-medium text-red-600">{cg.revokedCount} thu hồi</span>
                                        </>
                                      )}
                                      {cg.latestCertificateNumber && (
                                        <>
                                          {" · "}Số mới nhất:{" "}
                                          <span className="font-mono font-semibold text-amber-800">
                                            {cg.latestCertificateNumber}
                                          </span>
                                        </>
                                      )}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 pl-6 sm:pl-0">
                                  <AdminButton
                                    type="button"
                                    variant="secondary"
                                    size="xs"
                                    onClick={() => handleJumpToCourseTab("config", cg.courseId)}
                                  >
                                    Cấu hình phôi
                                  </AdminButton>
                                  <AdminButton
                                    type="button"
                                    variant="secondary"
                                    size="xs"
                                    onClick={() => handleJumpToCourseTab("eligibility", cg.courseId)}
                                  >
                                    Cấp thêm
                                  </AdminButton>
                                  <AdminButton
                                    type="button"
                                    variant="primary"
                                    size="xs"
                                    onClick={() => handleToggleCourseGroup(cg.courseId)}
                                  >
                                    {isExpanded ? "Thu gọn" : `Xem sổ (${cg.totalCount})`}
                                  </AdminButton>
                                </div>
                              </div>

                              {/* Bảng chi tiết chứng chỉ của đúng khóa học đang mở */}
                              {isExpanded && (
                                <div className="overflow-x-auto border-t border-slate-200/75 bg-white/60">
                                  <table className="min-w-full divide-y divide-slate-200/75 text-left text-xs">
                                    <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                                      <tr>
                                        <th className="w-[115px] whitespace-nowrap px-5 py-2.5">Số CC</th>
                                        <th className="whitespace-nowrap px-4 py-2.5">Mã xác thực</th>
                                        <th className="min-w-[170px] px-4 py-2.5">Học viên</th>
                                        <th className="whitespace-nowrap px-4 py-2.5">Xếp loại</th>
                                        <th className="whitespace-nowrap px-4 py-2.5 text-center">Ngày cấp</th>
                                        <th className="whitespace-nowrap px-4 py-2.5 text-center">Trạng thái</th>
                                        <th className="w-[80px] whitespace-nowrap px-4 py-2.5 text-center">Thao tác</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200/60">
                                      {isLoadingCourseCerts ? (
                                        <tr>
                                          <td colSpan={7} className="px-5 py-5 text-center text-slate-500">
                                            Đang tải danh sách chứng chỉ của khóa học...
                                          </td>
                                        </tr>
                                      ) : courseCerts.length === 0 ? (
                                        <tr>
                                          <td colSpan={7} className="px-5 py-5 text-center text-slate-500">
                                            Không có bản ghi chứng chỉ khớp bộ lọc.
                                          </td>
                                        </tr>
                                      ) : (
                                        courseCerts.map((cert) => {
                                          const isValid = cert.status === "Valid";
                                          return (
                                            <tr key={cert.certificateId} className="hover:bg-blue-50/40">
                                              <td className="whitespace-nowrap px-5 py-3">
                                                <button
                                                  type="button"
                                                  onClick={() => setPreviewCert(cert)}
                                                  className="inline-flex items-center rounded border border-amber-200/90 bg-amber-100/80 px-2 py-0.5 font-mono text-xs font-bold text-amber-800 tabular-nums hover:border-amber-400 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                                >
                                                  {cert.certificateNumber}
                                                </button>
                                              </td>
                                              <td className="whitespace-nowrap px-4 py-3">
                                                <button
                                                  type="button"
                                                  onClick={() => setPreviewCert(cert)}
                                                  className="rounded font-mono font-semibold text-blue-700 hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                                >
                                                  {cert.certificateCode}
                                                </button>
                                              </td>
                                              <td className="px-4 py-3">
                                                <p className="font-semibold text-slate-900">{cert.studentName}</p>
                                                {cert.studentEmail && (
                                                  <p className="text-[11px] text-slate-500">{cert.studentEmail}</p>
                                                )}
                                              </td>
                                              <td className="whitespace-nowrap px-4 py-3 text-slate-700 tabular-nums">
                                                {cert.gradeDisplay ? (
                                                  <div>
                                                    <p className="font-semibold text-slate-900">{cert.gradeDisplay}</p>
                                                    {cert.formattedFinalScore &&
                                                      cert.gradingScale !== "IeltsBand" &&
                                                      cert.gradingScale !== "Toeic990" && (
                                                        <p className="text-[11px] text-slate-500">
                                                          {cert.formattedFinalScore}
                                                        </p>
                                                      )}
                                                  </div>
                                                ) : (
                                                  <span className="text-slate-400">—</span>
                                                )}
                                              </td>
                                              <td className="whitespace-nowrap px-4 py-3 text-center text-slate-600 tabular-nums">
                                                {formatDateTime(cert.issuedAt)}
                                              </td>
                                              <td className="px-4 py-3 text-center">
                                                <AdminBadge variant={isValid ? "emerald" : "rose"} dot>
                                                  {isValid ? "Hợp lệ" : "Đã thu hồi"}
                                                </AdminBadge>
                                              </td>
                                              <td className="whitespace-nowrap px-4 py-3 text-center">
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
                                                        className="flex w-full items-center rounded-md px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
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
                                                        className="flex w-full items-center rounded-md px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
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
                                                        className={`flex w-full items-center rounded-md px-2.5 py-2 font-medium transition-colors ${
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
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                    <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                      <tr>
                        <th className="w-[120px] whitespace-nowrap px-5 py-3">Số chứng chỉ</th>
                        <th className="whitespace-nowrap px-4 py-3">Mã xác thực</th>
                        <th className="min-w-[170px] px-4 py-3">Học viên</th>
                        <th className="min-w-[220px] px-4 py-3">Chương trình &amp; Khóa học</th>
                        <th className="whitespace-nowrap px-4 py-3 text-center">Ngày cấp</th>
                        <th className="min-w-[170px] whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                        <th className="w-[84px] whitespace-nowrap px-4 py-3 text-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 bg-white/35">
                      {loadingIssued ? (
                        Array.from({ length: 5 }).map((_, idx) => (
                          <tr key={idx} className="animate-pulse">
                            <td className="px-5 py-3.5">
                              <div className="h-5 w-20 rounded bg-slate-200/80" />
                            </td>
                            <td className="px-4 py-3.5">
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
                          <td colSpan={7} className="px-4 py-12 text-center">
                            <p className="font-heading text-sm font-semibold text-slate-900">
                              Chưa có chứng chỉ nào phù hợp
                            </p>
                            <p className="mt-1 text-xs text-slate-600">
                              {hasIssuedFilters
                                ? "Thử thay đổi khoảng thời gian, chương trình, khóa học hoặc từ khóa tìm kiếm."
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
                                  className="inline-flex items-center rounded border border-amber-200/90 bg-amber-100/80 px-2 py-0.5 font-mono text-xs font-bold text-amber-800 tabular-nums transition-colors hover:border-amber-400 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                                  title={`Số chứng chỉ ${cert.certificateNumber} — Bấm để xem phôi PDF`}
                                >
                                  {cert.certificateNumber}
                                </button>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5">
                                <button
                                  type="button"
                                  onClick={() => setPreviewCert(cert)}
                                  className="rounded font-mono font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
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
                                {cert.programName && (
                                  <span className="mb-1 inline-block rounded bg-amber-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    {cert.programName}
                                  </span>
                                )}
                                <p className="font-medium leading-snug text-slate-800">
                                  {cert.courseTitle}
                                </p>
                                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                                  {cert.courseLevel}
                                  {cert.gradeDisplay ? ` · ${cert.gradeDisplay}` : ""}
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
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 2: THEO DÕI HOÀN THÀNH & CẤP THEO KHÓA HỌC                    */}
        {/* ================================================================= */}
        {activeTab === "eligibility" && (
          <>
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
              <AdminSelect
                aria-label="Lọc theo chương trình học"
                className="w-full sm:w-60"
                value={eligProgramId}
                onChange={(e) => {
                  const nextProg = e.target.value;
                  setEligProgramId(nextProg);
                  setEligCourseId("");
                  setEligPage(1);
                }}
              >
                <option value="">Tất cả chương trình học</option>
                {programOptions.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label} ({p.count} khóa)
                  </option>
                ))}
              </AdminSelect>

              <AdminSelect
                aria-label="Lọc theo khóa học"
                className="w-full sm:w-72"
                value={eligCourseId}
                onChange={(e) => {
                  setEligCourseId(e.target.value);
                  setEligPage(1);
                }}
              >
                <option value="">Tất cả khóa học</option>
                {eligCourseOptions.map((c) => (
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
                placeholder="Tìm tên, email học viên hoặc tên khóa học..."
                aria-label="Tìm học viên hoặc khóa học"
              />

              {(eligProgramId || eligCourseId || eligSearch.trim()) && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="md"
                  className="w-full shrink-0 sm:w-auto"
                  onClick={() => {
                    setEligProgramId("");
                    setEligCourseId("");
                    setEligSearch("");
                    setEligPage(1);
                  }}
                >
                  Đặt lại
                </AdminButton>
              )}
            </div>

            {eligData && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-200/75 bg-blue-50/45 px-4 py-2.5 text-xs text-slate-700 sm:px-5">
                {eligData.courseId ? (
                  <>
                    <span>
                      Chế độ chứng chỉ:{" "}
                      <strong
                        className={eligData.certificateEnabled ? "text-emerald-700" : "text-red-600"}
                      >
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
                  </>
                ) : (
                  <span>
                    Phạm vi:{" "}
                    <strong className="text-slate-900">
                      {eligProgramId
                        ? programOptions.find((p) => p.value === eligProgramId)?.label ||
                          "Chương trình đã chọn"
                        : "Tất cả khóa học"}
                    </strong>{" "}
                    (chọn 1 khóa cụ thể để xem chi tiết cấu hình điều kiện cấp bằng)
                  </span>
                )}
                <span>
                  Số chứng chỉ cấp kế tiếp:{" "}
                  <strong className="font-mono text-amber-800 tabular-nums">
                    {eligData.nextCertificateNumber || nextCertNumber}
                  </strong>
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="min-w-[190px] px-5 py-3">Học viên</th>
                    {!eligCourseId && <th className="min-w-[200px] px-4 py-3">Khóa học</th>}
                    <th className="whitespace-nowrap px-4 py-3">Ngày ghi danh</th>
                    <th className="min-w-[170px] px-4 py-3">Tiến độ video</th>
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
                        {!eligCourseId && (
                          <td className="px-4 py-3.5">
                            <div className="h-4 w-44 rounded bg-slate-200/70" />
                          </td>
                        )}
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
                      <td colSpan={eligCourseId ? 6 : 7} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          {eligCourseId
                            ? "Chưa có học viên nào đăng ký khóa học này"
                            : "Chưa có dữ liệu học viên khớp bộ lọc"}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {eligCourseId
                            ? "Khi học viên đăng ký và tham gia học khóa này, tiến độ video và kết quả kiểm tra sẽ hiển thị để bạn cấp chứng chỉ trực tiếp."
                            : "Thử thay đổi bộ lọc chương trình, khóa học hoặc từ khóa tìm kiếm."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    pagedEligStudents.map((st) => {
                      const rowKey = `${st.courseId}-${st.userId}`;
                      const hasValidCert = st.certificateStatus === "Valid" && Boolean(st.certificateCode);
                      const hasRevokedCert = st.certificateStatus === "Revoked";
                      const minReq = st.minCompletionPercent || eligData?.minCompletionPercent || 100;
                      const metProgress = st.completionPercent >= minReq;

                      return (
                        <tr key={rowKey} className="transition-colors hover:bg-blue-50/40">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-slate-900">{st.studentName}</p>
                            <p className="text-[11px] text-slate-500">{st.studentEmail}</p>
                          </td>
                          {!eligCourseId && (
                            <td className="px-4 py-3.5">
                              <p className="line-clamp-2 font-medium text-slate-900">
                                {st.courseTitle}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span>{st.courseLevel}</span>
                                {!st.certificateEnabled && (
                                  <span className="font-medium text-red-600">· Đã tắt chứng chỉ</span>
                                )}
                              </div>
                            </td>
                          )}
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
                                <div className="flex items-center gap-1.5">
                                  <AdminBadge variant="emerald" dot>
                                    Đã cấp
                                  </AdminBadge>
                                  {st.certificateNumber && (
                                    <span className="rounded bg-amber-100/90 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                                      Số {st.certificateNumber}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 font-mono text-[11px] font-semibold text-blue-700">
                                  {st.certificateCode}
                                </p>
                              </div>
                            ) : hasRevokedCert ? (
                              <div>
                                <AdminBadge variant="rose" dot>
                                  Đã thu hồi
                                </AdminBadge>
                                {st.certificateNumber && (
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                                    Số cũ: {st.certificateNumber}
                                  </p>
                                )}
                              </div>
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
                                loading={issuingKey === rowKey}
                                onClick={() => void handleIssueCertificate(st, false)}
                              >
                                Cấp chứng chỉ
                              </AdminButton>
                            ) : (
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                disabled={issuingKey === rowKey}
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
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <AdminSelect
                  aria-label="Lọc theo chương trình học để cấu hình phôi"
                  className="w-full sm:w-60"
                  value={configProgramId}
                  onChange={(e) => {
                    const nextProg = e.target.value;
                    setConfigProgramId(nextProg);
                    const matching = filterCoursesByProgram(nextProg);
                    setConfigCourseId(matching[0] ? String(matching[0].courseId) : "");
                  }}
                >
                  <option value="">Tất cả chương trình học</option>
                  {programOptions.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label} ({p.count} khóa)
                    </option>
                  ))}
                </AdminSelect>

                <label
                  htmlFor="config-course-select"
                  className="text-xs font-semibold text-slate-700"
                >
                  Khóa học:
                </label>
                <AdminSelect
                  id="config-course-select"
                  className="w-full sm:w-80"
                  value={configCourseId}
                  onChange={(e) => setConfigCourseId(e.target.value)}
                >
                  {configCourseOptions.length === 0 && <option value="">Không có khóa học nào</option>}
                  {configCourseOptions.map((c) => (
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

                  {/* Cấu hình Thang điểm, Trọng số đánh giá & Xếp loại tốt nghiệp */}
                  <div className="space-y-3 border-b border-slate-200/70 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Thang điểm đánh giá &amp; Xếp loại tốt nghiệp
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Chốt thang điểm nào cho khóa học, toàn bộ điểm &amp; chứng chỉ sẽ đánh giá theo thang đó.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCfgProgressWeight(20);
                          setCfgProcessWeight(30);
                          setCfgFinalWeight(50);
                          setCfgGradeAMin(activeScaleMeta.defaultThresholds.a);
                          setCfgGradeBMin(activeScaleMeta.defaultThresholds.b);
                          setCfgGradeCMin(activeScaleMeta.defaultThresholds.c);
                          setCfgGradeDMin(activeScaleMeta.defaultThresholds.d);
                        }}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Mặc định theo thang
                      </button>
                    </div>

                    <div>
                      <label htmlFor="cfg-grading-scale" className="mb-1 block text-xs font-medium text-slate-700">
                        Thang điểm áp dụng cho khóa học
                      </label>
                      <AdminSelect
                        id="cfg-grading-scale"
                        value={cfgGradingScale}
                        disabled={Boolean(courseConfig.isGradingScaleLocked)}
                        onChange={(e) => {
                          const nextMeta = getGradingScaleMeta(e.target.value);
                          setCfgGradingScale(nextMeta.value);
                          setCfgGradeAMin(nextMeta.defaultThresholds.a);
                          setCfgGradeBMin(nextMeta.defaultThresholds.b);
                          setCfgGradeCMin(nextMeta.defaultThresholds.c);
                          setCfgGradeDMin(nextMeta.defaultThresholds.d);
                        }}
                      >
                        {GRADING_SCALE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </AdminSelect>
                      {courseConfig.isGradingScaleLocked && (
                        <p className="mt-1 text-[11px] font-medium text-amber-800">
                          Đã khóa thang điểm vì khóa học đã cấp {courseConfig.issuedCertificateCount} chứng chỉ (đảm bảo đồng nhất giữa học viên).
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <label htmlFor="cfg-w-progress" className="mb-1 block text-xs font-medium text-slate-700">
                          Tiến độ học (%)
                        </label>
                        <AdminInput
                          id="cfg-w-progress"
                          type="number"
                          min={0}
                          max={100}
                          value={cfgProgressWeight}
                          onChange={(e) => setCfgProgressWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        />
                      </div>
                      <div>
                        <label htmlFor="cfg-w-process" className="mb-1 block text-xs font-medium text-slate-700">
                          Thi quá trình (%)
                        </label>
                        <AdminInput
                          id="cfg-w-process"
                          type="number"
                          min={0}
                          max={100}
                          value={cfgProcessWeight}
                          onChange={(e) => setCfgProcessWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        />
                      </div>
                      <div>
                        <label htmlFor="cfg-w-final" className="mb-1 block text-xs font-medium text-slate-700">
                          Thi cuối khóa (%)
                        </label>
                        <AdminInput
                          id="cfg-w-final"
                          type="number"
                          min={0}
                          max={100}
                          value={cfgFinalWeight}
                          onChange={(e) => setCfgFinalWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        />
                      </div>
                    </div>

                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        cfgProgressWeight + cfgProcessWeight + cfgFinalWeight === 100
                          ? "text-emerald-700"
                          : "text-red-600"
                      }`}
                    >
                      Tổng trọng số: {cfgProgressWeight + cfgProcessWeight + cfgFinalWeight}%
                      {cfgProgressWeight + cfgProcessWeight + cfgFinalWeight !== 100
                        ? " (cần điều chỉnh về đúng 100%)"
                        : " (hợp lệ)"}
                    </p>

                    {activeScaleMeta.value === "PassFail" ? (
                      <div className="max-w-xs">
                        <label htmlFor="cfg-grade-d" className="mb-1 block text-xs font-medium text-slate-700">
                          {activeScaleMeta.tierLabels.d}
                        </label>
                        <AdminInput
                          id="cfg-grade-d"
                          type="number"
                          min={1}
                          max={100}
                          step={1}
                          value={cfgGradeDMin}
                          onChange={(e) => setCfgGradeDMin(Number(e.target.value) || 0)}
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div>
                          <label htmlFor="cfg-grade-a" className="mb-1 block text-xs font-medium text-slate-700">
                            {activeScaleMeta.tierLabels.a}
                          </label>
                          <AdminInput
                            id="cfg-grade-a"
                            type="number"
                            min={activeScaleMeta.step}
                            max={activeScaleMeta.maxScore}
                            step={activeScaleMeta.step}
                            value={cfgGradeAMin}
                            onChange={(e) => setCfgGradeAMin(Number(e.target.value) || 0)}
                          />
                        </div>
                        <div>
                          <label htmlFor="cfg-grade-b" className="mb-1 block text-xs font-medium text-slate-700">
                            {activeScaleMeta.tierLabels.b}
                          </label>
                          <AdminInput
                            id="cfg-grade-b"
                            type="number"
                            min={activeScaleMeta.step}
                            max={activeScaleMeta.maxScore}
                            step={activeScaleMeta.step}
                            value={cfgGradeBMin}
                            onChange={(e) => setCfgGradeBMin(Number(e.target.value) || 0)}
                          />
                        </div>
                        <div>
                          <label htmlFor="cfg-grade-c" className="mb-1 block text-xs font-medium text-slate-700">
                            {activeScaleMeta.tierLabels.c}
                          </label>
                          <AdminInput
                            id="cfg-grade-c"
                            type="number"
                            min={activeScaleMeta.step}
                            max={activeScaleMeta.maxScore}
                            step={activeScaleMeta.step}
                            value={cfgGradeCMin}
                            onChange={(e) => setCfgGradeCMin(Number(e.target.value) || 0)}
                          />
                        </div>
                        <div>
                          <label htmlFor="cfg-grade-d" className="mb-1 block text-xs font-medium text-slate-700">
                            {activeScaleMeta.tierLabels.d}
                          </label>
                          <AdminInput
                            id="cfg-grade-d"
                            type="number"
                            min={activeScaleMeta.step}
                            max={activeScaleMeta.maxScore}
                            step={activeScaleMeta.step}
                            value={cfgGradeDMin}
                            onChange={(e) => setCfgGradeDMin(Number(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          In Xếp loại tốt nghiệp (A/B/C/D) lên chứng chỉ PDF
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Hiển thị nhãn xếp loại &amp; điểm tổng kết ngay dưới tên khóa học trên phôi.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfgShowGradeOnCert}
                        onClick={() => setCfgShowGradeOnCert((prev) => !prev)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
                          cfgShowGradeOnCert ? "bg-blue-700" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            cfgShowGradeOnCert ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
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
                      certificateNumber={courseConfig.nextCertificateNumber || nextCertNumber}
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
                      gradingScale={activeScaleMeta.value}
                      finalScore={activeScaleMeta.sampleScore}
                      formattedFinalScore={activeScaleMeta.sampleFormattedScore}
                      gradeLetter={activeScaleMeta.sampleGradeLetter}
                      gradeLabel={activeScaleMeta.sampleGradeLabel}
                      gradeDisplay={activeScaleMeta.sampleGradeDisplay}
                      showGradeOnCertificate={cfgShowGradeOnCert}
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
        title={
          previewCert
            ? `Phôi chứng chỉ Số ${previewCert.certificateNumber} · ${previewCert.certificateCode}`
            : ""
        }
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
              certificateNumber={previewCert.certificateNumber}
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
              gradingScale={previewCert.gradingScale}
              finalScore={previewCert.finalScore}
              formattedFinalScore={previewCert.formattedFinalScore}
              gradeLetter={previewCert.gradeLetter}
              gradeLabel={previewCert.gradeLabel}
              gradeDisplay={previewCert.gradeDisplay}
              showGradeOnCertificate={previewCert.showGradeOnCertificate ?? true}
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
            ? `Học viên "${overrideTarget.studentName}" hiện chưa đạt đủ điều kiện tự động của khóa "${overrideTarget.courseTitle || eligData?.courseTitle || ""}" (${overrideTarget.completionPercent}% tiến độ video). Hệ thống sẽ tự động cấp Số chứng chỉ kế tiếp (${eligData?.nextCertificateNumber || nextCertNumber}) và ghi vào Nhật ký hệ thống. Bạn có chắc chắn muốn cấp chứng chỉ ngoại lệ không?`
            : ""
        }
        confirmLabel="Xác nhận cấp ngoại lệ"
        variant="primary"
        loading={
          overrideTarget !== null &&
          issuingKey === `${overrideTarget.courseId || Number(eligCourseId)}-${overrideTarget.userId}`
        }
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
