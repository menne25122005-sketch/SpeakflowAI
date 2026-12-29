import type {
  AIQuestionDraftItemResponse,
  AdminApproveDraftRequest,
  AdminApproveDraftResponse,
  AdminAutoPickQuestionsRequest,
  AdminBulkAssignQuestionsRequest,
  AdminBulkAssignQuestionsResponse,
  AdminCloneQuizRequest,
  AdminExamSessionResultsResponse,
  AdminExamSessionsListResponse,
  AdminGenerateAIQuestionsRequest,
  AdminGenerateAIQuestionsResponse,
  AdminGeminiConfigStatusResponse,
  AdminGeminiConnectionTestResponse,
  AdminQuestionAllocationResponse,
  AdminQuizDetailResponse,
  AdminQuizOverviewResponse,
  AdminRemindStudentsRequest,
  AdminRemindStudentsResponse,
  AdminSyncQuizQuestionsRequest,
  AdminUpsertQuestionRequest,
  AdminUpsertQuizRequest,
  ExplainPracticeWrongRequest,
  ExplainPracticeWrongResponse,
  GeneratePracticeRequest,
  GeneratePracticeResponse,
  MessageResponse,
  QuestionItemResponse,
  QuizAttemptDetailResponse,
  StartQuizAttemptResponse,
  StudentCourseAttemptHistoryItemResponse,
  StudentCourseExamHubResponse,
  StudentCourseQuizItemResponse,
  StudentExamCourseItemResponse,
  StudentQuizAttemptsOverviewResponse,
  SubmitPracticeRequest,
  SubmitPracticeResponse,
  SubmitQuizAttemptRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";
import { tokenStorage } from "./tokenStorage";

export interface AdminQuestionsFilterParams {
  courseId?: number;
  sectionId?: number;
  lessonId?: number;
  unassignedOnly?: boolean;
  topic?: string;
  status?: string;
  sourceType?: string;
  search?: string;
}

export interface AdminDraftsFilterParams {
  reviewStatus?: string;
  courseId?: number;
  sectionId?: number;
  lessonId?: number;
  unassignedOnly?: boolean;
  topic?: string;
  search?: string;
}

export interface AdminQuizzesFilterParams {
  courseId?: number;
  sectionId?: number;
  lessonId?: number;
  status?: string;
  assessmentType?: string;
  sessionState?: string;
  search?: string;
}

export interface AdminExamSessionResultsFilterParams {
  status?: string;
  search?: string;
}

export const quizService = {
  // =========================================================================
  // ADMIN - QUESTION BANK & AI DRAFTS
  // =========================================================================

  getAdminQuestions(params?: AdminQuestionsFilterParams): Promise<QuestionItemResponse[]> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<QuestionItemResponse[]>(`/api/v1/admin/questions${qs}`);
  },

  getAdminQuestionAllocation(): Promise<AdminQuestionAllocationResponse> {
    return apiClient.get<AdminQuestionAllocationResponse>("/api/v1/admin/questions/allocation");
  },

  bulkAssignAdminQuestions(
    request: AdminBulkAssignQuestionsRequest,
  ): Promise<AdminBulkAssignQuestionsResponse> {
    return apiClient.post<AdminBulkAssignQuestionsResponse>(
      "/api/v1/admin/questions/bulk-assign",
      request,
    );
  },

  getAdminQuestionDetail(id: number): Promise<QuestionItemResponse> {
    return apiClient.get<QuestionItemResponse>(`/api/v1/admin/questions/${id}`);
  },

  createAdminQuestion(request: AdminUpsertQuestionRequest): Promise<QuestionItemResponse> {
    return apiClient.post<QuestionItemResponse>("/api/v1/admin/questions", request);
  },

  updateAdminQuestion(id: number, request: AdminUpsertQuestionRequest): Promise<QuestionItemResponse> {
    return apiClient.put<QuestionItemResponse>(`/api/v1/admin/questions/${id}`, request);
  },

  deleteAdminQuestion(id: number): Promise<MessageResponse> {
    return apiClient.delete<MessageResponse>(`/api/v1/admin/questions/${id}`);
  },

  getAdminDrafts(params?: AdminDraftsFilterParams): Promise<AIQuestionDraftItemResponse[]> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AIQuestionDraftItemResponse[]>(`/api/v1/admin/questions/drafts${qs}`);
  },

  getGeminiConfigStatus(): Promise<AdminGeminiConfigStatusResponse> {
    return apiClient.get<AdminGeminiConfigStatusResponse>("/api/v1/admin/questions/ai-status");
  },

  testGeminiConnection(): Promise<AdminGeminiConnectionTestResponse> {
    return apiClient.post<AdminGeminiConnectionTestResponse>(
      "/api/v1/admin/questions/ai-test",
      {},
    );
  },

  generateAIQuestions(
    request: AdminGenerateAIQuestionsRequest,
  ): Promise<AdminGenerateAIQuestionsResponse> {
    return apiClient.post<AdminGenerateAIQuestionsResponse>(
      "/api/v1/admin/questions/ai-generate",
      request,
    );
  },

  approveDraft(
    draftId: number,
    request?: AdminApproveDraftRequest,
  ): Promise<AdminApproveDraftResponse> {
    return apiClient.post<AdminApproveDraftResponse>(
      `/api/v1/admin/questions/${draftId}/approve`,
      request ?? {},
    );
  },

  rejectDraft(draftId: number): Promise<AIQuestionDraftItemResponse> {
    return apiClient.post<AIQuestionDraftItemResponse>(
      `/api/v1/admin/questions/${draftId}/reject`,
      {},
    );
  },

  // =========================================================================
  // ADMIN - QUIZZES
  // =========================================================================

  getAdminQuizOverview(): Promise<AdminQuizOverviewResponse> {
    return apiClient.get<AdminQuizOverviewResponse>("/api/v1/admin/quizzes/overview");
  },

  getAdminQuizzes(params?: AdminQuizzesFilterParams): Promise<AdminExamSessionsListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminExamSessionsListResponse>(`/api/v1/admin/quizzes${qs}`);
  },

  getAdminQuizDetail(quizId: number): Promise<AdminQuizDetailResponse> {
    return apiClient.get<AdminQuizDetailResponse>(`/api/v1/admin/quizzes/${quizId}`);
  },

  createAdminQuiz(request: AdminUpsertQuizRequest): Promise<AdminQuizDetailResponse> {
    return apiClient.post<AdminQuizDetailResponse>("/api/v1/admin/quizzes", request);
  },

  updateAdminQuiz(quizId: number, request: AdminUpsertQuizRequest): Promise<AdminQuizDetailResponse> {
    return apiClient.put<AdminQuizDetailResponse>(`/api/v1/admin/quizzes/${quizId}`, request);
  },

  changeAdminQuizStatus(quizId: number, status: string): Promise<AdminQuizDetailResponse> {
    return apiClient.patch<AdminQuizDetailResponse>(`/api/v1/admin/quizzes/${quizId}/status`, {
      status,
    });
  },

  deleteAdminQuiz(quizId: number): Promise<MessageResponse> {
    return apiClient.delete<MessageResponse>(`/api/v1/admin/quizzes/${quizId}`);
  },

  syncAdminQuizQuestions(
    quizId: number,
    request: AdminSyncQuizQuestionsRequest,
  ): Promise<AdminQuizDetailResponse> {
    return apiClient.put<AdminQuizDetailResponse>(
      `/api/v1/admin/quizzes/${quizId}/questions`,
      request,
    );
  },

  addAdminQuizQuestions(
    quizId: number,
    request: AdminSyncQuizQuestionsRequest,
  ): Promise<AdminQuizDetailResponse> {
    return apiClient.post<AdminQuizDetailResponse>(
      `/api/v1/admin/quizzes/${quizId}/questions`,
      request,
    );
  },

  removeAdminQuizQuestion(quizId: number, questionId: number): Promise<AdminQuizDetailResponse> {
    return apiClient.delete<AdminQuizDetailResponse>(
      `/api/v1/admin/quizzes/${quizId}/questions/${questionId}`,
    );
  },

  autoPickAdminQuizQuestions(
    quizId: number,
    request: AdminAutoPickQuestionsRequest,
  ): Promise<AdminQuizDetailResponse> {
    return apiClient.post<AdminQuizDetailResponse>(
      `/api/v1/admin/quizzes/${quizId}/auto-pick-questions`,
      request,
    );
  },

  cloneAdminQuiz(
    quizId: number,
    request?: AdminCloneQuizRequest,
  ): Promise<AdminQuizDetailResponse> {
    return apiClient.post<AdminQuizDetailResponse>(
      `/api/v1/admin/quizzes/${quizId}/clone`,
      request ?? {},
    );
  },

  getAdminExamSessionResults(
    quizId: number,
    params?: AdminExamSessionResultsFilterParams,
  ): Promise<AdminExamSessionResultsResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminExamSessionResultsResponse>(
      `/api/v1/admin/quizzes/${quizId}/results${qs}`,
    );
  },

  getAdminAttemptDetail(attemptId: number): Promise<QuizAttemptDetailResponse> {
    return apiClient.get<QuizAttemptDetailResponse>(
      `/api/v1/admin/quizzes/attempts/${attemptId}`,
    );
  },

  async exportAdminExamSessionResultsCsv(quizId: number): Promise<void> {
    const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
    const relativePath = `/api/v1/admin/quizzes/${quizId}/results/export-csv`;
    const url =
      apiBase &&
      !(
        typeof window !== "undefined" &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(apiBase) &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
      )
        ? `${apiBase}${relativePath}`
        : relativePath;

    const headers = new Headers();
    const token = tokenStorage.getAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetch(url, {
      method: "GET",
      headers,
      credentials: "include",
    });

    if (!res.ok) {
      throw new Error(`Không thể xuất file CSV (HTTP ${res.status}).`);
    }

    const blob = await res.blob();
    const disposition = res.headers.get("content-disposition") ?? "";
    const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
    const fileName = match?.[1]
      ? decodeURIComponent(match[1].replace(/"/g, "").trim())
      : `bang-diem-dot-thi-${quizId}.csv`;

    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(objectUrl);
  },

  remindAdminExamStudents(
    quizId: number,
    request?: AdminRemindStudentsRequest,
  ): Promise<AdminRemindStudentsResponse> {
    return apiClient.post<AdminRemindStudentsResponse>(
      `/api/v1/admin/quizzes/${quizId}/remind-students`,
      request ?? {},
    );
  },

  // =========================================================================
  // STUDENT - QUIZZES & ATTEMPTS
  // =========================================================================

  getCourseQuizzes(courseId: number): Promise<StudentCourseQuizItemResponse[]> {
    return apiClient.get<StudentCourseQuizItemResponse[]>(`/api/v1/quizzes/course/${courseId}`);
  },

  getMyQuizAttempts(quizId: number): Promise<StudentQuizAttemptsOverviewResponse> {
    return apiClient.get<StudentQuizAttemptsOverviewResponse>(
      `/api/v1/quizzes/${quizId}/my-attempts`,
    );
  },

  startQuiz(quizId: number): Promise<StartQuizAttemptResponse> {
    return apiClient.get<StartQuizAttemptResponse>(`/api/v1/quizzes/${quizId}/start`);
  },

  submitQuiz(
    quizId: number,
    request: SubmitQuizAttemptRequest,
  ): Promise<QuizAttemptDetailResponse> {
    return apiClient.post<QuizAttemptDetailResponse>(`/api/v1/quizzes/${quizId}/submit`, request);
  },

  getAttemptDetail(attemptId: number): Promise<QuizAttemptDetailResponse> {
    return apiClient.get<QuizAttemptDetailResponse>(`/api/v1/quizzes/attempts/${attemptId}`);
  },

  retryAttemptAiExplanation(
    attemptId: number,
    options?: { force?: boolean },
  ): Promise<QuizAttemptDetailResponse> {
    const qs = options?.force ? "?force=true" : "";
    return apiClient.post<QuizAttemptDetailResponse>(
      `/api/v1/quizzes/attempts/${attemptId}/retry-ai-explanation${qs}`,
      {},
    );
  },

  // =========================================================================
  // STUDENT - EXAM HUB & STATELESS PRACTICE (/my-exams)
  // =========================================================================

  getStudentExamCourses(): Promise<StudentExamCourseItemResponse[]> {
    return apiClient.get<StudentExamCourseItemResponse[]>("/api/v1/student/exams/courses");
  },

  getStudentCourseExamHub(courseId: number): Promise<StudentCourseExamHubResponse> {
    return apiClient.get<StudentCourseExamHubResponse>(
      `/api/v1/student/exams/courses/${courseId}/hub`,
    );
  },

  getStudentCourseAttempts(
    courseId: number,
    params?: { quizId?: number; status?: string },
  ): Promise<StudentCourseAttemptHistoryItemResponse[]> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<StudentCourseAttemptHistoryItemResponse[]>(
      `/api/v1/student/exams/courses/${courseId}/attempts${qs}`,
    );
  },

  generateStudentPractice(
    courseId: number,
    request: GeneratePracticeRequest,
  ): Promise<GeneratePracticeResponse> {
    return apiClient.post<GeneratePracticeResponse>(
      `/api/v1/student/practice/courses/${courseId}/generate`,
      request,
    );
  },

  submitStudentPractice(
    courseId: number,
    request: SubmitPracticeRequest,
  ): Promise<SubmitPracticeResponse> {
    return apiClient.post<SubmitPracticeResponse>(
      `/api/v1/student/practice/courses/${courseId}/submit`,
      request,
    );
  },

  explainStudentPracticeWrong(
    courseId: number,
    request: ExplainPracticeWrongRequest,
  ): Promise<ExplainPracticeWrongResponse> {
    return apiClient.post<ExplainPracticeWrongResponse>(
      `/api/v1/student/practice/courses/${courseId}/explain-wrong`,
      request,
    );
  },
};
