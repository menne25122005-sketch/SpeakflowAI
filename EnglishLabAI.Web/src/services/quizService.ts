import type {
  AIQuestionDraftItemResponse,
  AdminApproveDraftRequest,
  AdminApproveDraftResponse,
  AdminBulkAssignQuestionsRequest,
  AdminBulkAssignQuestionsResponse,
  AdminGenerateAIQuestionsRequest,
  AdminGenerateAIQuestionsResponse,
  AdminGeminiConfigStatusResponse,
  AdminGeminiConnectionTestResponse,
  AdminQuestionAllocationResponse,
  AdminQuizDetailResponse,
  AdminQuizListItemResponse,
  AdminQuizOverviewResponse,
  AdminSyncQuizQuestionsRequest,
  AdminUpsertQuestionRequest,
  AdminUpsertQuizRequest,
  MessageResponse,
  QuestionItemResponse,
  QuizAttemptDetailResponse,
  StartQuizAttemptResponse,
  StudentCourseQuizItemResponse,
  SubmitQuizAttemptRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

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
  lessonId?: number;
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

  getAdminQuizzes(params?: AdminQuizzesFilterParams): Promise<AdminQuizListItemResponse[]> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminQuizListItemResponse[]>(`/api/v1/admin/quizzes${qs}`);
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

  // =========================================================================
  // STUDENT - QUIZZES & ATTEMPTS
  // =========================================================================

  getCourseQuizzes(courseId: number): Promise<StudentCourseQuizItemResponse[]> {
    return apiClient.get<StudentCourseQuizItemResponse[]>(`/api/v1/quizzes/course/${courseId}`);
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
};
