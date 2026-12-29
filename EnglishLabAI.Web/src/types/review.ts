export interface CourseReviewItemResponse {
  reviewId: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  userId: number;
  studentName: string;
  studentEmail: string | null;
  rating: number;
  comment: string;
  progressPercentAtReview: number;
  editCount: number;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string | null;
  adminReply: string | null;
  adminRepliedByName: string | null;
  adminRepliedAt: string | null;
  hasAdminReply: boolean;
}

export interface CourseReviewSummaryResponse {
  totalReviews: number;
  averageRating: number;
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
  repliedCount: number;
}

export interface StudentEligibleReviewCourseItem {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  progressPercent: number;
  existingReviewId: string | null;
  existingRating: number | null;
  editCount: number;
  canCreate: boolean;
  canEdit: boolean;
}

export interface PublicCourseReviewListResponse {
  summary: CourseReviewSummaryResponse;
  myReview: CourseReviewItemResponse | null;
  canSubmitReviewForCourse: boolean;
  eligibleCourses: StudentEligibleReviewCourseItem[];
  page: number;
  pageSize: number;
  totalFilteredCount: number;
  totalPages: number;
  items: CourseReviewItemResponse[];
}

export interface AdminCourseReviewListResponse {
  totalReviews: number;
  averageRating: number;
  unrepliedCount: number;
  repliedCount: number;
  page: number;
  pageSize: number;
  totalFilteredCount: number;
  totalPages: number;
  items: CourseReviewItemResponse[];
}

export interface CreateCourseReviewRequest {
  courseId: number;
  rating: number;
  comment: string;
}

export interface UpdateCourseReviewRequest {
  rating: number;
  comment: string;
}

export interface AdminReplyCourseReviewRequest {
  reply: string;
}
