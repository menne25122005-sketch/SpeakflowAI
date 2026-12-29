import type {
  AdminCourseReviewListResponse,
  AdminReplyCourseReviewRequest,
  CourseReviewItemResponse,
  CreateCourseReviewRequest,
  PublicCourseReviewListResponse,
  UpdateCourseReviewRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface PublicReviewQueryParams {
  courseId?: number;
  rating?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminReviewQueryParams {
  courseId?: number;
  rating?: number;
  replyStatus?: "Replied" | "Unreplied" | string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export const reviewService = {
  getPublicReviews(params?: PublicReviewQueryParams): Promise<PublicCourseReviewListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<PublicCourseReviewListResponse>(`/api/v1/reviews${qs}`);
  },

  createReview(request: CreateCourseReviewRequest): Promise<CourseReviewItemResponse> {
    return apiClient.post<CourseReviewItemResponse>("/api/v1/reviews", request);
  },

  updateReviewOnce(
    reviewId: string,
    request: UpdateCourseReviewRequest,
  ): Promise<CourseReviewItemResponse> {
    return apiClient.put<CourseReviewItemResponse>(
      `/api/v1/reviews/${encodeURIComponent(reviewId)}`,
      request,
    );
  },

  getAdminReviews(params?: AdminReviewQueryParams): Promise<AdminCourseReviewListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminCourseReviewListResponse>(`/api/v1/admin/reviews${qs}`);
  },

  replyReviewOnce(
    reviewId: string,
    request: AdminReplyCourseReviewRequest,
  ): Promise<CourseReviewItemResponse> {
    return apiClient.post<CourseReviewItemResponse>(
      `/api/v1/admin/reviews/${encodeURIComponent(reviewId)}/reply`,
      request,
    );
  },
};
