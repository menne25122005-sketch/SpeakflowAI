"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminLessonItemResponse,
  AdminQuizDetailResponse,
  AdminQuizListItemResponse,
  QuestionItemResponse,
} from "@/types";

interface QuizFormState {
  courseId: string;
  lessonId: string;
  title: string;
  description: string;
  durationMinutes: string;
  passScore: string;
  isRequiredForCertificate: boolean;
  showAnswersAfterSubmit: boolean;
  status: string;
}

const EMPTY_QUIZ_FORM: QuizFormState = {
  courseId: "",
  lessonId: "",
  title: "",
  description: "",
  durationMinutes: "15",
  passScore: "70",
  isRequiredForCertificate: true,
  showAnswersAfterSubmit: true,
  status: "Draft",
};

interface AssignedQuestionDraft {
  questionId: number;
  topic: string;
  content: string;
  correctAnswer: string;
  sourceType: string;
  score: number;
}

function getQuizStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "Published":
      return { label: "Đã xuất bản", className: "bg-emerald-100 text-emerald-800" };
    case "Draft":
      return { label: "Bản nháp", className: "bg-amber-100 text-amber-800" };
    case "Archived":
      return { label: "Lưu trữ", className: "bg-slate-200 text-slate-700" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700" };
  }
}

export default function AdminQuizzesPage() {
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [quizzes, setQuizzes] = useState<AdminQuizListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [courseFilter, setCourseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  // Create / Edit Quiz Modal
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<number | null>(null);
  const [quizForm, setQuizForm] = useState<QuizFormState>(EMPTY_QUIZ_FORM);
  const [modalLessons, setModalLessons] = useState<AdminLessonItemResponse[]>([]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [quizFormError, setQuizFormError] = useState<string | null>(null);

  // Question Composer Modal
  const [composerQuiz, setComposerQuiz] = useState<AdminQuizDetailResponse | null>(null);
  const [bankQuestions, setBankQuestions] = useState<QuestionItemResponse[]>([]);
  const [assignedQuestions, setAssignedQuestions] = useState<AssignedQuestionDraft[]>([]);
  const [loadingComposer, setLoadingComposer] = useState(false);
  const [savingComposer, setSavingComposer] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState("");
  const [bankCourseOnly, setBankCourseOnly] = useState(false);

  // Busy row
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadLessonsForCourse = useCallback(async (courseIdStr: string): Promise<AdminLessonItemResponse[]> => {
    const cid = Number(courseIdStr);
    if (!cid || Number.isNaN(cid)) return [];
    try {
      const content = await courseService.getCourseContent(cid);
      return content.sections.flatMap((s) => s.lessons);
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await quizService.getAdminQuizzes({
        courseId: courseFilter ? Number(courseFilter) : undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      setQuizzes(list);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách bài kiểm tra.").message);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, statusFilter, search]);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  async function openCreateQuizModal() {
    setEditingQuizId(null);
    setQuizFormError(null);
    const defaultCourseId = courses[0]?.courseId ? String(courses[0].courseId) : "";
    setQuizForm({
      ...EMPTY_QUIZ_FORM,
      courseId: defaultCourseId,
    });
    setModalLessons(defaultCourseId ? await loadLessonsForCourse(defaultCourseId) : []);
    setQuizModalOpen(true);
  }

  async function openEditQuizModal(item: AdminQuizListItemResponse) {
    setEditingQuizId(item.quizId);
    setQuizFormError(null);
    const cid = String(item.courseId);
    setQuizForm({
      courseId: cid,
      lessonId: item.lessonId ? String(item.lessonId) : "",
      title: item.title,
      description: item.description ?? "",
      durationMinutes: item.durationMinutes !== null ? String(item.durationMinutes) : "",
      passScore: String(item.passScore),
      isRequiredForCertificate: item.isRequiredForCertificate,
      showAnswersAfterSubmit: item.showAnswersAfterSubmit,
      status: item.status,
    });
    setModalLessons(await loadLessonsForCourse(cid));
    setQuizModalOpen(true);
  }

  async function handleQuizFormCourseChange(newCourseId: string) {
    setQuizForm((prev) => ({ ...prev, courseId: newCourseId, lessonId: "" }));
    setModalLessons(await loadLessonsForCourse(newCourseId));
  }

  async function handleSaveQuiz(e: FormEvent) {
    e.preventDefault();
    setSavingQuiz(true);
    setQuizFormError(null);
    setNotice(null);

    const parsedCourseId = Number(quizForm.courseId);
    if (!parsedCourseId) {
      setQuizFormError("Vui lòng chọn khóa học.");
      setSavingQuiz(false);
      return;
    }

    const durationTrim = quizForm.durationMinutes.trim();
    const durationNum = durationTrim === "" ? null : Number(durationTrim);

    const payload = {
      courseId: parsedCourseId,
      lessonId: quizForm.lessonId ? Number(quizForm.lessonId) : null,
      title: quizForm.title.trim(),
      description: quizForm.description.trim() || null,
      durationMinutes: durationNum && !Number.isNaN(durationNum) ? durationNum : null,
      passScore: Number(quizForm.passScore) || 70,
      isRequiredForCertificate: quizForm.isRequiredForCertificate,
      showAnswersAfterSubmit: quizForm.showAnswersAfterSubmit,
      status: quizForm.status,
    };

    try {
      if (editingQuizId) {
        await quizService.updateAdminQuiz(editingQuizId, payload);
        setNotice(`Đã cập nhật bài kiểm tra #${editingQuizId}.`);
      } else {
        const created = await quizService.createAdminQuiz(payload);
        setNotice(
          `Đã tạo bài kiểm tra "${created.title}". Hãy nhấn "Soạn câu hỏi" để chọn câu hỏi từ ngân hàng.`,
        );
      }
      setQuizModalOpen(false);
      await loadQuizzes();
    } catch (err) {
      setQuizFormError(parseApiError(err, "Không thể lưu bài kiểm tra.").message);
    } finally {
      setSavingQuiz(false);
    }
  }

  async function handleChangeStatus(item: AdminQuizListItemResponse, newStatus: string) {
    setBusyId(item.quizId);
    setError(null);
    setNotice(null);
    try {
      await quizService.changeAdminQuizStatus(item.quizId, newStatus);
      setNotice(`Đã chuyển trạng thái bài kiểm tra "${item.title}" sang ${newStatus}.`);
      await loadQuizzes();
    } catch (err) {
      setError(parseApiError(err, "Không thể đổi trạng thái bài kiểm tra.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteQuiz(item: AdminQuizListItemResponse) {
    if (
      !window.confirm(
        `Xóa bài kiểm tra "${item.title}"? (Nếu đã có học viên làm bài, hệ thống sẽ chuyển sang Lưu trữ.)`,
      )
    ) {
      return;
    }
    setBusyId(item.quizId);
    setError(null);
    setNotice(null);
    try {
      const res = await quizService.deleteAdminQuiz(item.quizId);
      setNotice(res.message || "Đã xóa bài kiểm tra.");
      await loadQuizzes();
    } catch (err) {
      setError(parseApiError(err, "Không thể xóa bài kiểm tra.").message);
    } finally {
      setBusyId(null);
    }
  }

  // Question Composer
  async function openQuestionComposer(quizId: number) {
    setLoadingComposer(true);
    setComposerError(null);
    setBankSearch("");
    setBankTopicFilter("");
    setBankCourseOnly(false);

    try {
      const [detail, activeQuestions] = await Promise.all([
        quizService.getAdminQuizDetail(quizId),
        quizService.getAdminQuestions({ status: "Active" }),
      ]);
      setComposerQuiz(detail);
      setBankQuestions(activeQuestions);
      setAssignedQuestions(
        detail.questions.map((q) => ({
          questionId: q.questionId,
          topic: q.topic,
          content: q.content,
          correctAnswer: q.correctAnswer,
          sourceType: q.sourceType,
          score: q.score,
        })),
      );
    } catch (err) {
      setError(parseApiError(err, "Không thể mở trình soạn câu hỏi cho bài kiểm tra.").message);
    } finally {
      setLoadingComposer(false);
    }
  }

  const assignedIdSet = useMemo(
    () => new Set(assignedQuestions.map((q) => q.questionId)),
    [assignedQuestions],
  );

  const filteredBankQuestions = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (bankTopicFilter && q.topic !== bankTopicFilter) return false;
      if (bankCourseOnly && composerQuiz && q.sourceCourseId !== composerQuiz.courseId) {
        return false;
      }
      if (term && !q.content.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [bankQuestions, bankTopicFilter, bankCourseOnly, composerQuiz, bankSearch]);

  function addQuestionToAssigned(q: QuestionItemResponse) {
    if (assignedIdSet.has(q.questionId)) return;
    setAssignedQuestions((prev) => [
      ...prev,
      {
        questionId: q.questionId,
        topic: q.topic,
        content: q.content,
        correctAnswer: q.correctAnswer,
        sourceType: q.sourceType,
        score: 1,
      },
    ]);
  }

  function removeAssignedQuestion(questionId: number) {
    setAssignedQuestions((prev) => prev.filter((item) => item.questionId !== questionId));
  }

  function moveAssignedQuestion(index: number, direction: -1 | 1) {
    setAssignedQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function updateAssignedScore(questionId: number, score: number) {
    setAssignedQuestions((prev) =>
      prev.map((item) =>
        item.questionId === questionId ? { ...item, score: score > 0 ? score : 1 } : item,
      ),
    );
  }

  async function handleSaveComposer() {
    if (!composerQuiz) return;
    setSavingComposer(true);
    setComposerError(null);
    setNotice(null);

    try {
      const updated = await quizService.syncAdminQuizQuestions(composerQuiz.quizId, {
        questions: assignedQuestions.map((item, idx) => ({
          questionId: item.questionId,
          score: item.score,
          sortOrder: idx + 1,
        })),
      });
      setNotice(
        `Đã lưu ${updated.questionCount} câu hỏi (tổng ${updated.totalScore} điểm) cho bài kiểm tra "${updated.title}".`,
      );
      setComposerQuiz(null);
      await loadQuizzes();
    } catch (err) {
      setComposerError(parseApiError(err, "Không thể lưu danh sách câu hỏi.").message);
    } finally {
      setSavingComposer(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bài kiểm tra trắc nghiệm</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo bài kiểm tra gắn với khóa học/bài học, ghép câu hỏi đã duyệt từ ngân hàng và xuất bản cho học viên.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void openCreateQuizModal()}
          className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-800"
        >
          + Tạo bài kiểm tra mới
        </button>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && <AlertMessage variant="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên bài kiểm tra..."
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2 focus:border-indigo-500 focus:outline-none"
        />

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Tất cả khóa học</option>
          {courses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="Published">Đã xuất bản</option>
          <option value="Draft">Bản nháp</option>
          <option value="Archived">Lưu trữ</option>
        </select>
      </div>

      {/* Quiz List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">Chưa có bài kiểm tra nào.</p>
          <p className="mt-1 text-xs text-slate-500">
            Nhấn &ldquo;+ Tạo bài kiểm tra mới&rdquo; để khởi tạo đề thi cho khóa học.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {quizzes.map((quiz) => {
            const badge = getQuizStatusBadge(quiz.status);
            return (
              <article
                key={quiz.quizId}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                        #{quiz.quizId}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badge.className}`}>
                        {badge.label}
                      </span>
                      {quiz.isRequiredForCertificate && (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                          Bắt buộc chứng chỉ
                        </span>
                      )}
                      {quiz.questionCount === 0 && (
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                          Chưa có câu hỏi
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900">{quiz.title}</h2>
                    {quiz.description && (
                      <p className="text-xs text-slate-600">{quiz.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600">
                      <span>
                        Khóa học: <strong className="text-slate-900">{quiz.courseTitle}</strong>
                      </span>
                      {quiz.lessonTitle && (
                        <span>
                          Bài học: <strong className="text-slate-900">{quiz.lessonTitle}</strong>
                        </span>
                      )}
                      <span>
                        Số câu: <strong className="text-indigo-700">{quiz.questionCount}</strong> ({quiz.totalScore} điểm)
                      </span>
                      <span>
                        Thời lượng:{" "}
                        <strong>
                          {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"}
                        </strong>
                      </span>
                      <span>
                        Điểm đạt: <strong>{quiz.passScore}%</strong>
                      </span>
                      <span>
                        Lượt nộp: <strong>{quiz.attemptCount}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingComposer}
                      onClick={() => void openQuestionComposer(quiz.quizId)}
                      className="rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Soạn câu hỏi ({quiz.questionCount})
                    </button>

                    <button
                      type="button"
                      onClick={() => void openEditQuizModal(quiz)}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Sửa thông tin
                    </button>

                    {quiz.status !== "Published" ? (
                      <button
                        type="button"
                        disabled={busyId === quiz.quizId}
                        onClick={() => void handleChangeStatus(quiz, "Published")}
                        className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Xuất bản
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === quiz.quizId}
                        onClick={() => void handleChangeStatus(quiz, "Draft")}
                        className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        Chuyển Nháp
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === quiz.quizId}
                      onClick={() => void handleDeleteQuiz(quiz)}
                      className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      Xóa / Lưu trữ
                    </button>
                  </div>
                </div>

                <div className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                  Tạo lúc {formatDateTime(quiz.createdAt)}
                  {quiz.updatedAt ? ` · Cập nhật ${formatDateTime(quiz.updatedAt)}` : ""}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Quiz */}
      {quizModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingQuizId ? `Chỉnh sửa bài kiểm tra #${editingQuizId}` : "Tạo bài kiểm tra mới"}
              </h2>
              <button
                type="button"
                onClick={() => setQuizModalOpen(false)}
                className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveQuiz} className="mt-4 space-y-4">
              {quizFormError && <AlertMessage variant="error" message={quizFormError} />}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Khóa học *
                  </label>
                  <select
                    required
                    value={quizForm.courseId}
                    onChange={(e) => void handleQuizFormCourseChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">-- Chọn khóa học --</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gắn với bài học (tùy chọn)
                  </label>
                  <select
                    value={quizForm.lessonId}
                    onChange={(e) => setQuizForm((p) => ({ ...p, lessonId: e.target.value }))}
                    disabled={!quizForm.courseId}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="">-- Kiểm tra toàn khóa học --</option>
                    {modalLessons.map((l) => (
                      <option key={l.lessonId} value={l.lessonId}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên bài kiểm tra *
                </label>
                <input
                  type="text"
                  required
                  value={quizForm.title}
                  onChange={(e) => setQuizForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ví dụ: Kiểm tra Ngữ pháp & Từ vựng Unit 1"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Mô tả</label>
                <textarea
                  rows={2}
                  value={quizForm.description}
                  onChange={(e) => setQuizForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Hướng dẫn làm bài cho học viên..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thời lượng (phút)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={quizForm.durationMinutes}
                    onChange={(e) =>
                      setQuizForm((p) => ({ ...p, durationMinutes: e.target.value }))
                    }
                    placeholder="Để trống = không giới hạn"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Điểm đạt (%) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={100}
                    step="0.5"
                    value={quizForm.passScore}
                    onChange={(e) => setQuizForm((p) => ({ ...p, passScore: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Trạng thái
                  </label>
                  <select
                    value={quizForm.status}
                    onChange={(e) => setQuizForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="Draft">Bản nháp (Draft)</option>
                    <option value="Published">Xuất bản (Published)</option>
                    <option value="Archived">Lưu trữ (Archived)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={quizForm.isRequiredForCertificate}
                    onChange={(e) =>
                      setQuizForm((p) => ({ ...p, isRequiredForCertificate: e.target.checked }))
                    }
                  />
                  <span>Bắt buộc đạt bài kiểm tra này để xét cấp chứng chỉ</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={quizForm.showAnswersAfterSubmit}
                    onChange={(e) =>
                      setQuizForm((p) => ({ ...p, showAnswersAfterSubmit: e.target.checked }))
                    }
                  />
                  <span>Hiển thị đáp án đúng &amp; giải thích từ SpeakFlow AI sau khi nộp bài</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setQuizModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingQuiz}
                  className="rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
                >
                  {savingQuiz ? "Đang lưu..." : "Lưu bài kiểm tra"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Question Picker & Quiz Composer */}
      {composerQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Soạn câu hỏi cho: {composerQuiz.title}
                </h2>
                <p className="text-xs text-slate-500">
                  Chỉ các câu hỏi đã duyệt (Active) trong Ngân hàng câu hỏi chính thức mới xuất hiện để ghép vào đề thi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerQuiz(null)}
                className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            {composerError && (
              <div className="px-6 pt-4">
                <AlertMessage variant="error" message={composerError} />
              </div>
            )}

            <div className="grid flex-1 gap-4 overflow-y-auto p-6 lg:grid-cols-2">
              {/* Left: Question Bank */}
              <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Ngân hàng câu hỏi khả dụng ({filteredBankQuestions.length})
                </h3>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    placeholder="Tìm câu hỏi..."
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <select
                    value={bankTopicFilter}
                    onChange={(e) => setBankTopicFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">Tất cả chủ đề</option>
                    <option value="Vocabulary">Vocabulary</option>
                    <option value="Grammar">Grammar</option>
                    <option value="Reading">Reading</option>
                  </select>
                </div>

                <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={bankCourseOnly}
                    onChange={(e) => setBankCourseOnly(e.target.checked)}
                  />
                  <span>Chỉ lọc câu hỏi gắn với khóa học &ldquo;{composerQuiz.courseTitle}&rdquo;</span>
                </label>

                <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {filteredBankQuestions.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      Không tìm thấy câu hỏi Active phù hợp.
                    </p>
                  ) : (
                    filteredBankQuestions.map((q) => {
                      const alreadyAdded = assignedIdSet.has(q.questionId);
                      return (
                        <div
                          key={q.questionId}
                          className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-bold text-slate-500">#{q.questionId}</span>
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700">
                                {q.topic}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                Đáp án: {q.correctAnswer}
                              </span>
                              {q.sourceType === "AI" && (
                                <span className="rounded bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-700">
                                  AI
                                </span>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-800">
                              {q.content}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => addQuestionToAssigned(q)}
                            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                              alreadyAdded
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-indigo-700 text-white hover:bg-indigo-800"
                            }`}
                          >
                            {alreadyAdded ? "✓ Đã thêm" : "+ Thêm"}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Assigned Questions */}
              <div className="flex flex-col rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Câu hỏi trong đề thi ({assignedQuestions.length})
                  </h3>
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                    Tổng điểm:{" "}
                    {assignedQuestions.reduce((acc, item) => acc + item.score, 0).toFixed(2)}
                  </span>
                </div>

                <div className="mt-3 max-h-[470px] space-y-2 overflow-y-auto pr-1">
                  {assignedQuestions.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">
                      Chưa chọn câu hỏi nào. Hãy nhấn &ldquo;+ Thêm&rdquo; ở cột bên trái.
                    </p>
                  ) : (
                    assignedQuestions.map((item, idx) => (
                      <div
                        key={item.questionId}
                        className="rounded-xl border border-slate-200 bg-white p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="rounded bg-indigo-700 px-1.5 py-0.5 font-bold text-white">
                                Câu {idx + 1}
                              </span>
                              <span className="text-slate-500">#{item.questionId}</span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                                {item.topic}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-800">
                              {item.content}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveAssignedQuestion(idx, -1)}
                              className="rounded border border-slate-200 px-1.5 py-1 text-[11px] hover:bg-slate-50 disabled:opacity-30"
                              title="Lên trên"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={idx === assignedQuestions.length - 1}
                              onClick={() => moveAssignedQuestion(idx, 1)}
                              className="rounded border border-slate-200 px-1.5 py-1 text-[11px] hover:bg-slate-50 disabled:opacity-30"
                              title="Xuống dưới"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => removeAssignedQuestion(item.questionId)}
                              className="rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Gỡ
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center gap-2 text-xs">
                          <span className="text-slate-500">Điểm câu này:</span>
                          <input
                            type="number"
                            min={0.25}
                            max={100}
                            step={0.25}
                            value={item.score}
                            onChange={(e) =>
                              updateAssignedScore(item.questionId, Number(e.target.value))
                            }
                            className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setComposerQuiz(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={savingComposer}
                onClick={() => void handleSaveComposer()}
                className="rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {savingComposer ? "Đang lưu đề thi..." : "Lưu danh sách câu hỏi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
