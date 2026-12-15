"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminInput,
  AdminSearchInput,
  AdminSelect,
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconExternalLink,
  useAdminToast,
} from "@/components/admin";
import { QuizPreviewModal } from "@/components/admin/QuizPreviewModal";
import {
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminLessonItemResponse,
  AdminQuizDetailResponse,
  QuestionItemResponse,
  QuestionOptionKey,
} from "@/types";

type WizardStep = 1 | 2 | 3;

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

interface AssignedQuestionDraft {
  questionId: number;
  topic: string;
  content: string;
  options: Record<string, string>;
  correctAnswer: string;
  explanation: string | null;
  sourceType: string;
  score: number;
}

const STEPS: { step: WizardStep; title: string; subtitle: string }[] = [
  {
    step: 1,
    title: "Bước 1 – Thông tin bài kiểm tra",
    subtitle: "Tên, mô tả, khóa học, thời lượng & điểm đạt",
  },
  {
    step: 2,
    title: "Bước 2 – Chọn câu hỏi",
    subtitle: "Chọn câu hỏi chính thức đã duyệt & sắp xếp thứ tự",
  },
  {
    step: 3,
    title: "Bước 3 – Kiểm tra và xuất bản",
    subtitle: "Xem trước giao diện học viên, lưu nháp hoặc xuất bản",
  },
];

export function QuizCreateWizard() {
  const router = useRouter();
  const toast = useAdminToast();
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );

  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [quizId, setQuizId] = useState<number | null>(null);
  const [quizDetail, setQuizDetail] = useState<AdminQuizDetailResponse | null>(null);

  // Reference data
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [lessons, setLessons] = useState<AdminLessonItemResponse[]>([]);

  // Step 1 form state
  const [courseId, setCourseId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("15");
  const [passScore, setPassScore] = useState("70");
  const [isRequiredForCertificate, setIsRequiredForCertificate] = useState(true);
  const [showAnswersAfterSubmit, setShowAnswersAfterSubmit] = useState(true);
  const [savingStep1, setSavingStep1] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Step 2 question bank & picker state
  const [bankQuestions, setBankQuestions] = useState<QuestionItemResponse[]>([]);
  const [loadingBank, setLoadingBank] = useState(false);
  const [bankSearch, setBankSearch] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState("");
  const [bankCourseOnly, setBankCourseOnly] = useState(false);
  const [selectedBankIds, setSelectedBankIds] = useState<number[]>([]);
  const [expandedQuestionId, setExpandedQuestionId] = useState<number | null>(null);
  const [assignedQuestions, setAssignedQuestions] = useState<AssignedQuestionDraft[]>([]);
  const [savingStep2, setSavingStep2] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 preview & publish
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  const loadLessonsForCourse = useCallback(
    async (courseIdStr: string): Promise<AdminLessonItemResponse[]> => {
      const cid = Number(courseIdStr);
      if (!cid || Number.isNaN(cid)) return [];
      try {
        const content = await courseService.getCourseContent(cid);
        return content.sections.flatMap((s) => s.lessons);
      } catch {
        return [];
      }
    },
    [],
  );

  // Tự điền sẵn Khóa học & Bài học khi bấm "+ Tạo đề cho bài này" từ màn Bài kiểm tra
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qCourseId = params.get("courseId");
    const qLessonId = params.get("lessonId");
    if (!qCourseId || !/^\d+$/.test(qCourseId)) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCourseId(qCourseId);
      const loadedLessons = await loadLessonsForCourse(qCourseId);
      if (cancelled) return;
      setLessons(loadedLessons);
      if (qLessonId && /^\d+$/.test(qLessonId)) {
        setLessonId(qLessonId);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadLessonsForCourse]);

  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (!mounted) return;
        setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadActiveBankQuestions = useCallback(async () => {
    setLoadingBank(true);
    try {
      // Chỉ lấy câu hỏi chính thức ở trạng thái Active từ bảng Questions
      const activeList = await quizService.getAdminQuestions({ status: "Active" });
      setBankQuestions(activeList);
    } catch (err) {
      setStep2Error(parseApiError(err, "Không thể tải ngân hàng câu hỏi chính thức.").message);
    } finally {
      setLoadingBank(false);
    }
  }, []);

  async function handleCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId);
    setLessonId("");
    setLessons(await loadLessonsForCourse(nextCourseId));
  }

  // ==================== STEP 1 SUBMIT ====================

  async function handleSaveStep1(e: FormEvent) {
    e.preventDefault();
    setStep1Error(null);
    const parsedCourseId = Number(courseId);
    if (!parsedCourseId) {
      setStep1Error("Vui lòng chọn khóa học cho bài kiểm tra.");
      return;
    }

    setSavingStep1(true);
    const durationTrim = durationMinutes.trim();
    const durationNum = durationTrim === "" ? null : Number(durationTrim);

    const payload = {
      courseId: parsedCourseId,
      lessonId: lessonId ? Number(lessonId) : null,
      title: title.trim(),
      description: description.trim() || null,
      durationMinutes: durationNum && !Number.isNaN(durationNum) ? durationNum : null,
      passScore: Number(passScore) || 70,
      isRequiredForCertificate,
      showAnswersAfterSubmit,
      status: quizDetail?.status ?? "Draft",
    };

    try {
      let saved: AdminQuizDetailResponse;
      if (!quizId) {
        saved = await quizService.createAdminQuiz(payload);
        setQuizId(saved.quizId);
        toast.success(`Đã tạo bản nháp bài kiểm tra "${saved.title}". Tiếp tục chọn câu hỏi.`);
      } else {
        saved = await quizService.updateAdminQuiz(quizId, payload);
        toast.success("Đã cập nhật thông tin bài kiểm tra.");
      }

      setQuizDetail(saved);
      if (bankQuestions.length === 0) {
        await loadActiveBankQuestions();
      }
      setCurrentStep(2);
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu thông tin bài kiểm tra.").message;
      setStep1Error(msg);
      toast.error(msg);
    } finally {
      setSavingStep1(false);
    }
  }

  // ==================== STEP 2 PICKER & REORDER ====================

  const assignedIdSet = useMemo(
    () => new Set(assignedQuestions.map((q) => q.questionId)),
    [assignedQuestions],
  );

  const filteredBankQuestions = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (bankTopicFilter && q.topic !== bankTopicFilter) return false;
      if (bankCourseOnly && quizDetail && q.sourceCourseId !== quizDetail.courseId) return false;
      if (term && !q.content.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [bankQuestions, bankTopicFilter, bankCourseOnly, quizDetail, bankSearch]);

  function toAssignedDraft(q: QuestionItemResponse): AssignedQuestionDraft {
    return {
      questionId: q.questionId,
      topic: q.topic,
      content: q.content,
      options: q.options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      sourceType: q.sourceType,
      score: 1,
    };
  }

  function addSingleQuestion(q: QuestionItemResponse) {
    if (assignedIdSet.has(q.questionId)) return;
    setAssignedQuestions((prev) => [...prev, toAssignedDraft(q)]);
    setSelectedBankIds((prev) => prev.filter((id) => id !== q.questionId));
  }

  function toggleSelectBankId(questionId: number) {
    setSelectedBankIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId],
    );
  }

  function addSelectedBatch() {
    const toAdd = bankQuestions.filter(
      (q) => selectedBankIds.includes(q.questionId) && !assignedIdSet.has(q.questionId),
    );
    if (toAdd.length === 0) return;
    setAssignedQuestions((prev) => [...prev, ...toAdd.map(toAssignedDraft)]);
    setSelectedBankIds([]);
    toast.success(`Đã thêm ${toAdd.length} câu hỏi vào đề thi.`);
  }

  function removeAssigned(questionId: number) {
    setAssignedQuestions((prev) => prev.filter((item) => item.questionId !== questionId));
  }

  function moveAssigned(index: number, direction: -1 | 1) {
    setAssignedQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function updateScore(questionId: number, score: number) {
    setAssignedQuestions((prev) =>
      prev.map((item) =>
        item.questionId === questionId ? { ...item, score: score > 0 ? score : 1 } : item,
      ),
    );
  }

  async function handleSaveStep2() {
    if (!quizId) return;
    setSavingStep2(true);
    setStep2Error(null);
    try {
      const updated = await quizService.syncAdminQuizQuestions(quizId, {
        questions: assignedQuestions.map((item, idx) => ({
          questionId: item.questionId,
          score: item.score,
          sortOrder: idx + 1,
        })),
      });
      setQuizDetail(updated);
      toast.success(
        `Đã lưu ${updated.questionCount} câu hỏi (tổng ${updated.totalScore} điểm) cho bài kiểm tra.`,
      );
      setCurrentStep(3);
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu danh sách câu hỏi cho bài kiểm tra.").message;
      setStep2Error(msg);
      toast.error(msg);
    } finally {
      setSavingStep2(false);
    }
  }

  // ==================== STEP 3 PUBLISH / DRAFT ====================

  const totalScore = useMemo(
    () => assignedQuestions.reduce((acc, q) => acc + q.score, 0),
    [assignedQuestions],
  );
  const canPublish = (quizDetail?.questionCount ?? assignedQuestions.length) > 0;

  async function handleSaveDraftAndExit() {
    if (!quizId) return;
    setPublishing(true);
    setStep3Error(null);
    try {
      if (quizDetail?.status !== "Draft") {
        await quizService.changeAdminQuizStatus(quizId, "Draft");
      }
      toast.success(`Đã lưu bài kiểm tra "${quizDetail?.title ?? title}" ở trạng thái Bản nháp.`);
      router.push("/admin/quizzes");
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu bản nháp bài kiểm tra.").message;
      setStep3Error(msg);
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  }

  async function handlePublish() {
    if (!quizId) return;
    setPublishing(true);
    setStep3Error(null);
    try {
      await quizService.changeAdminQuizStatus(quizId, "Published");
      toast.success(`Đã xuất bản bài kiểm tra "${quizDetail?.title ?? title}" cho học viên!`);
      router.push("/admin/quizzes");
    } catch (err) {
      const msg = parseApiError(err, "Không thể xuất bản bài kiểm tra.").message;
      setStep3Error(msg);
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  }

  function handleStepperClick(step: WizardStep) {
    if (step === 1) {
      setCurrentStep(1);
      return;
    }
    if (!quizId) {
      toast.warning("Vui lòng hoàn thành và lưu Bước 1 – Thông tin bài kiểm tra trước.");
      return;
    }
    if (step === 2 && bankQuestions.length === 0) {
      void loadActiveBankQuestions();
    }
    setCurrentStep(step);
  }

  return (
    <div className="space-y-6">
      {/* Stepper Bar */}
      <AdminCard className="p-4 sm:p-5">
        <ol className="grid gap-3 md:grid-cols-3">
          {STEPS.map((item) => {
            const isActive = currentStep === item.step;
            const isDone =
              (item.step === 1 && quizId !== null && currentStep > 1) ||
              (item.step === 2 && quizId !== null && currentStep > 2);
            const isLocked = item.step > 1 && quizId === null;

            return (
              <li key={item.step}>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleStepperClick(item.step)}
                  className={`flex w-full items-start gap-3 rounded-md border p-3.5 text-left transition ${
                    isActive
                      ? "border-blue-700 bg-blue-50/70"
                      : isDone
                        ? "border-emerald-200 bg-emerald-50/50 hover:border-emerald-300"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                  } disabled:cursor-not-allowed disabled:opacity-55`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isActive
                        ? "bg-blue-700 text-white"
                        : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {isDone ? <IconCheck className="h-4 w-4" /> : item.step}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold ${
                        isActive
                          ? "text-blue-800"
                          : isDone
                            ? "text-emerald-900"
                            : "text-slate-700"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{item.subtitle}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </AdminCard>

      {/* ==================== BƯỚC 1: THÔNG TIN BÀI KIỂM TRA ==================== */}
      {currentStep === 1 && (
        <AdminCard className="overflow-hidden">
          <AdminCardHeader
            title="Bước 1 – Thông tin bài kiểm tra"
            subtitle="Thiết lập tên đề thi, mô tả, khóa học/bài học liên quan và các thông số chấm điểm theo thiết kế hệ thống."
            action={
              quizId ? (
                <AdminBadge variant="indigo">Bản nháp #{quizId}</AdminBadge>
              ) : (
                <AdminBadge variant="amber">Khởi tạo mới</AdminBadge>
              )
            }
          />

          <form onSubmit={handleSaveStep1} className="space-y-5 p-6">
            {step1Error && (
              <AlertMessage
                variant="error"
                message={step1Error}
                onClose={() => setStep1Error(null)}
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Khóa học *
                </label>
                <AdminSelect
                  required
                  value={courseId}
                  onChange={(e) => void handleCourseChange(e.target.value)}
                >
                  <option value="">-- Chọn khóa học --</option>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Bài học liên quan (tùy chọn)
                </label>
                <AdminSelect
                  value={lessonId}
                  onChange={(e) => setLessonId(e.target.value)}
                  disabled={!courseId}
                >
                  <option value="">
                    {courseId ? "-- Kiểm tra toàn khóa học --" : "-- Chọn khóa học trước --"}
                  </option>
                  {lessons.map((l) => (
                    <option key={l.lessonId} value={l.lessonId}>
                      {l.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tên bài kiểm tra *
              </label>
              <AdminInput
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Kiểm tra tổng kết Ngữ pháp & Từ vựng Chương 1"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Mô tả / Hướng dẫn làm bài
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Nhập hướng dẫn ngắn cho học viên trước khi bắt đầu làm bài..."
                className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Thời lượng làm bài (phút)
                </label>
                <AdminInput
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder="Để trống = không giới hạn thời gian"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Điểm đạt tối thiểu (%) *
                </label>
                <AdminInput
                  type="number"
                  required
                  min={0}
                  max={100}
                  step="0.5"
                  value={passScore}
                  onChange={(e) => setPassScore(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={isRequiredForCertificate}
                  onChange={(e) => setIsRequiredForCertificate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Bắt buộc học viên đạt bài kiểm tra này để xét cấp chứng chỉ khóa học</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={showAnswersAfterSubmit}
                  onChange={(e) => setShowAnswersAfterSubmit(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Hiển thị đáp án đúng &amp; phân tích lỗi sai từ English Lab AI sau khi nộp bài</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => router.push("/admin/quizzes")}
              >
                Hủy
              </AdminButton>

              <AdminButton type="submit" variant="primary" size="md" loading={savingStep1}>
                <span>
                  {quizId ? "Lưu cập nhật & Sang Bước 2" : "Lưu & Sang Bước 2 – Chọn câu hỏi"}
                </span>
                <IconChevronRight className="h-4 w-4" />
              </AdminButton>
            </div>
          </form>
        </AdminCard>
      )}

      {/* ==================== BƯỚC 2: CHỌN CÂU HỎI ==================== */}
      {currentStep === 2 && quizId && (
        <div className="space-y-5">
          {step2Error && (
            <AlertMessage
              variant="error"
              message={step2Error}
              onClose={() => setStep2Error(null)}
            />
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left Column: Official Active Question Bank */}
            <AdminCard className="flex flex-col overflow-hidden lg:col-span-7">
              <AdminCardHeader
                title={`Ngân hàng câu hỏi chính thức (${filteredBankQuestions.length})`}
                subtitle="Chỉ hiển thị câu hỏi đã duyệt (Active) từ bảng Questions. Không dùng trực tiếp AIQuestionDrafts."
                action={
                  selectedBankIds.length > 0 ? (
                    <AdminButton
                      type="button"
                      variant="primary"
                      size="xs"
                      onClick={addSelectedBatch}
                    >
                      + Thêm {selectedBankIds.length} câu đã chọn
                    </AdminButton>
                  ) : null
                }
              />

              <div className="space-y-3 border-b border-slate-100 bg-slate-50/70 p-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <AdminSearchInput
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    placeholder="Tìm nội dung câu hỏi..."
                    className="sm:col-span-1"
                  />

                  <AdminSelect
                    value={bankTopicFilter}
                    onChange={(e) => setBankTopicFilter(e.target.value)}
                    aria-label="Lọc theo chủ đề"
                  >
                    <option value="">Tất cả chủ đề</option>
                    {topicOptions.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </AdminSelect>

                  <AdminSelect
                    value=""
                    disabled
                    aria-label="Lọc theo mức độ"
                    title="CSDL Questions hiện chưa lưu trường mức độ"
                  >
                    <option value="">Mức độ (API chưa lưu)</option>
                  </AdminSelect>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={bankCourseOnly}
                    onChange={(e) => setBankCourseOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>
                    Chỉ hiển thị câu hỏi gắn với khóa học &ldquo;{quizDetail?.courseTitle}&rdquo;
                  </span>
                </label>
              </div>

              <div className="max-h-[540px] flex-1 space-y-2.5 overflow-y-auto p-4">
                {loadingBank ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-20 animate-pulse rounded-md bg-slate-100" />
                    ))}
                  </div>
                ) : filteredBankQuestions.length === 0 ? (
                  <p className="py-12 text-center text-xs text-slate-500">
                    Không tìm thấy câu hỏi Active nào phù hợp trong Ngân hàng câu hỏi chính thức.
                  </p>
                ) : (
                  filteredBankQuestions.map((q) => {
                    const alreadyAdded = assignedIdSet.has(q.questionId);
                    const isChecked = selectedBankIds.includes(q.questionId);
                    const isExpanded = expandedQuestionId === q.questionId;

                    return (
                      <div
                        key={q.questionId}
                        className={`rounded-md border p-3.5 transition ${
                          alreadyAdded
                            ? "border-emerald-200 bg-emerald-50/40"
                            : isChecked
                              ? "border-blue-600 bg-blue-50/40"
                              : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            disabled={alreadyAdded}
                            checked={alreadyAdded || isChecked}
                            onChange={() => toggleSelectBankId(q.questionId)}
                            aria-label={`Chọn câu hỏi #${q.questionId}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-mono font-bold text-slate-500">
                                #{q.questionId}
                              </span>
                              <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                              <AdminBadge variant={q.sourceType === "AI" ? "violet" : "sky"}>
                                {q.sourceType === "AI" ? "AI" : "Manual"}
                              </AdminBadge>
                              <AdminBadge variant="neutral">Đáp án: {q.correctAnswer}</AdminBadge>
                            </div>

                            <p className="mt-1.5 text-xs font-semibold leading-relaxed text-slate-800">
                              {q.content}
                            </p>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedQuestionId(isExpanded ? null : q.questionId)
                              }
                              className="mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline"
                            >
                              {isExpanded ? "Thu gọn đáp án ▲" : "Xem 4 đáp án & giải thích ▼"}
                            </button>

                            {isExpanded && (
                              <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                                <div className="grid gap-1.5 sm:grid-cols-2">
                                  {OPTION_KEYS.map((key) => {
                                    const isCorrect = q.correctAnswer === key;
                                    return (
                                      <div
                                        key={key}
                                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                                          isCorrect
                                            ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                                            : "border-slate-200 bg-slate-50 text-slate-700"
                                        }`}
                                      >
                                        <span className="mr-1 font-bold">{key}.</span>
                                        {q.options[key]}
                                      </div>
                                    );
                                  })}
                                </div>
                                {q.explanation && (
                                  <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                                    <strong>Giải thích:</strong> {q.explanation}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          <AdminButton
                            type="button"
                            variant={alreadyAdded ? "secondary" : "primary"}
                            size="xs"
                            disabled={alreadyAdded}
                            onClick={() => addSingleQuestion(q)}
                            className="shrink-0"
                          >
                            {alreadyAdded ? (
                              <>
                                <IconCheck className="h-3 w-3 text-emerald-600" />
                                <span>Đã chọn</span>
                              </>
                            ) : (
                              "+ Thêm"
                            )}
                          </AdminButton>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </AdminCard>

            {/* Right Column: Assigned Questions + Reorder */}
            <AdminCard className="flex flex-col overflow-hidden border-blue-200 lg:col-span-5">
              <AdminCardHeader
                title={`Câu hỏi đã chọn (${assignedQuestions.length})`}
                subtitle="Sắp xếp thứ tự bằng nút ↑/↓ và chỉnh điểm cho từng câu hỏi."
                action={
                  <AdminBadge variant="indigo">Tổng: {totalScore.toFixed(2)} điểm</AdminBadge>
                }
              />

              <div className="max-h-[600px] flex-1 space-y-2.5 overflow-y-auto bg-blue-50/20 p-4">
                {assignedQuestions.length === 0 ? (
                  <div className="rounded-md border border-dashed border-blue-200 bg-white px-4 py-12 text-center text-xs text-slate-500">
                    <p className="font-semibold text-slate-700">Chưa chọn câu hỏi nào</p>
                    <p className="mt-1">
                      Tích chọn nhiều câu hỏi hoặc bấm <strong>+ Thêm</strong> ở cột bên trái để ghép vào đề thi.
                    </p>
                  </div>
                ) : (
                  assignedQuestions.map((item, idx) => (
                    <div
                      key={item.questionId}
                      className="rounded-md border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded-md bg-blue-700 px-1.5 py-0.5 font-bold text-white">
                              Câu {idx + 1}
                            </span>
                            <span className="font-mono text-slate-500">#{item.questionId}</span>
                            <AdminBadge variant="neutral">{item.topic}</AdminBadge>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-800">
                            {item.content}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="xs"
                            disabled={idx === 0}
                            onClick={() => moveAssigned(idx, -1)}
                            title="Lên trên"
                            className="px-2"
                          >
                            ↑
                          </AdminButton>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="xs"
                            disabled={idx === assignedQuestions.length - 1}
                            onClick={() => moveAssigned(idx, 1)}
                            title="Xuống dưới"
                            className="px-2"
                          >
                            ↓
                          </AdminButton>
                          <AdminButton
                            type="button"
                            variant="dangerSoft"
                            size="xs"
                            onClick={() => removeAssigned(item.questionId)}
                          >
                            Gỡ
                          </AdminButton>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2 text-xs">
                        <span className="text-slate-500">Điểm câu này:</span>
                        <input
                          type="number"
                          min={0.25}
                          max={100}
                          step={0.25}
                          value={item.score}
                          onChange={(e) => updateScore(item.questionId, Number(e.target.value))}
                          className="h-7 w-20 rounded-lg border border-slate-200 px-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </AdminCard>
          </div>

          {/* Step 2 Footer */}
          <AdminCard className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setCurrentStep(1)}
              >
                <IconChevronLeft className="h-4 w-4" />
                <span>Quay lại Bước 1</span>
              </AdminButton>

              <AdminButton
                type="button"
                variant="primary"
                size="md"
                loading={savingStep2}
                onClick={() => void handleSaveStep2()}
              >
                <span>Lưu câu hỏi &amp; Sang Bước 3 – Kiểm tra xuất bản</span>
                <IconChevronRight className="h-4 w-4" />
              </AdminButton>
            </div>
          </AdminCard>
        </div>
      )}

      {/* ==================== BƯỚC 3: KIỂM TRA VÀ XUẤT BẢN ==================== */}
      {currentStep === 3 && quizId && quizDetail && (
        <div className="space-y-6">
          {step3Error && (
            <AlertMessage
              variant="error"
              message={step3Error}
              onClose={() => setStep3Error(null)}
            />
          )}

          {/* Readiness Summary */}
          <AdminCard className="overflow-hidden">
            <AdminCardHeader
              title="Kiểm tra thông tin & điều kiện xuất bản"
              subtitle="Xem trước trải nghiệm làm bài của học viên trước khi lưu bản nháp hoặc xuất bản công khai."
              action={
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  <IconExternalLink className="h-4 w-4 text-blue-700" />
                  <span>Xem trước giao diện làm bài</span>
                </AdminButton>
              }
            />

            <div className="grid gap-4 p-5 lg:grid-cols-12">
              <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 text-xs lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Thông tin bài kiểm tra</span>
                  <AdminButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setCurrentStep(1)}
                  >
                    Sửa Bước 1
                  </AdminButton>
                </div>
                <p className="text-sm font-bold text-slate-900">{quizDetail.title}</p>
                {quizDetail.description && (
                  <p className="text-slate-600">{quizDetail.description}</p>
                )}
                <dl className="space-y-1.5 border-t border-slate-200 pt-2.5 text-slate-600">
                  <div className="flex justify-between gap-2">
                    <dt>Khóa học:</dt>
                    <dd className="font-semibold text-slate-900">{quizDetail.courseTitle}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Bài học:</dt>
                    <dd className="font-semibold text-slate-900">
                      {quizDetail.lessonTitle || "Toàn khóa học"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Thời lượng:</dt>
                    <dd className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <IconClock className="h-3.5 w-3.5 text-slate-400" />
                      {quizDetail.durationMinutes
                        ? `${quizDetail.durationMinutes} phút`
                        : "Không giới hạn"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Điểm đạt:</dt>
                    <dd className="font-semibold text-emerald-700">≥ {quizDetail.passScore}%</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Bắt buộc chứng chỉ:</dt>
                    <dd className="font-semibold text-slate-900">
                      {quizDetail.isRequiredForCertificate ? "Có" : "Không"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4 text-xs lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    Danh sách câu hỏi trong đề ({quizDetail.questions.length} câu ·{" "}
                    {quizDetail.totalScore} điểm)
                  </span>
                  <AdminButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setCurrentStep(2)}
                  >
                    Sửa câu hỏi
                  </AdminButton>
                </div>

                {quizDetail.questions.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-3.5 text-red-700">
                    <IconAlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Bài kiểm tra chưa có câu hỏi nào. Cần có ít nhất 1 câu hỏi chính thức để xuất bản.
                    </span>
                  </div>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {quizDetail.questions.map((q, idx) => (
                      <div
                        key={q.questionId}
                        className="flex items-start justify-between gap-3 rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="rounded bg-blue-700 px-1.5 py-0.5 font-bold text-white">
                              Câu {idx + 1}
                            </span>
                            <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                            <span className="text-emerald-700 font-semibold">
                              Đáp án: {q.correctAnswer}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 font-medium text-slate-800">
                            {q.content}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold text-slate-600 tabular-nums">
                          {q.score} đ
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </AdminCard>

          {/* Step 3 Footer */}
          <AdminCard className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                disabled={publishing}
                onClick={() => setCurrentStep(2)}
              >
                <IconChevronLeft className="h-4 w-4" />
                <span>Quay lại Bước 2</span>
              </AdminButton>

              <div className="flex flex-wrap items-center gap-2.5">
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setPreviewOpen(true)}
                >
                  <IconExternalLink className="h-4 w-4 text-blue-700" />
                  <span>Xem trước</span>
                </AdminButton>

                <AdminButton
                  type="button"
                  variant="warning"
                  size="md"
                  loading={publishing}
                  onClick={() => void handleSaveDraftAndExit()}
                >
                  Lưu bản nháp
                </AdminButton>

                <AdminButton
                  type="button"
                  variant="success"
                  size="md"
                  disabled={!canPublish}
                  loading={publishing}
                  onClick={() => void handlePublish()}
                >
                  <IconCheck className="h-4 w-4" />
                  <span>Xuất bản bài kiểm tra</span>
                </AdminButton>
              </div>
            </div>
          </AdminCard>
        </div>
      )}

      {/* Student Preview Modal */}
      <QuizPreviewModal
        open={previewOpen}
        quiz={quizDetail}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}
