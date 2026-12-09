import type {
  LearningHistoryItemResponse,
  LearnLessonResponse,
  MyCourseItemResponse,
  UpdateProgressRequest,
  UpdateProgressResponse,
} from "@/types";
import { apiClient } from "./apiClient";

const LEARNING_BASE = "/api/v1/learning";

export const learningService = {
  getMyCourses(): Promise<MyCourseItemResponse[]> {
    return apiClient.get<MyCourseItemResponse[]>(`${LEARNING_BASE}/my-courses`);
  },

  watchLesson(lessonId: number): Promise<LearnLessonResponse> {
    return apiClient.get<LearnLessonResponse>(`${LEARNING_BASE}/lessons/${lessonId}`);
  },

  updateProgress(payload: UpdateProgressRequest): Promise<UpdateProgressResponse> {
    return apiClient.post<UpdateProgressResponse>(`${LEARNING_BASE}/progress`, payload);
  },

  getHistory(): Promise<LearningHistoryItemResponse[]> {
    return apiClient.get<LearningHistoryItemResponse[]>(`${LEARNING_BASE}/history`);
  },
};
