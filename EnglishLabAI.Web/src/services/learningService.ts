import type {
  LearningHistoryPageResponse,
  LearnLessonResponse,
  MyCourseItemResponse,
  UpdateProgressRequest,
  UpdateProgressResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

const LEARNING_BASE = "/api/v1/learning";

export interface LearningHistoryFilterParams {
  courseId?: number;
  status?: "InProgress" | "Completed" | "";
  page?: number;
  pageSize?: number;
}

export const learningService = {
  getMyCourses(): Promise<MyCourseItemResponse[]> {
    return apiClient.get<MyCourseItemResponse[]>(`${LEARNING_BASE}/my-courses`);
  },

  watchLesson(lessonId: number, courseId?: number): Promise<LearnLessonResponse> {
    if (courseId && courseId > 0) {
      return apiClient.get<LearnLessonResponse>(
        `${LEARNING_BASE}/courses/${courseId}/lessons/${lessonId}`,
      );
    }
    return apiClient.get<LearnLessonResponse>(`${LEARNING_BASE}/lessons/${lessonId}`);
  },

  updateProgress(payload: UpdateProgressRequest): Promise<UpdateProgressResponse> {
    return apiClient.post<UpdateProgressResponse>(`${LEARNING_BASE}/progress`, payload);
  },

  getHistory(params?: LearningHistoryFilterParams): Promise<LearningHistoryPageResponse> {
    const qs = buildQueryString(
      params
        ? {
            courseId: params.courseId,
            status: params.status || undefined,
            page: params.page ?? 1,
            pageSize: params.pageSize ?? 20,
          }
        : undefined,
    );
    return apiClient.get<LearningHistoryPageResponse>(`${LEARNING_BASE}/history${qs}`);
  },
};
