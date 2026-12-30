import type { AcademicEvaluationSummary } from "./evaluation";

export type CourseStatus = "Draft" | "Published" | "Hidden";
export type VideoSourceType = "Upload" | "YouTube" | "ExternalUrl";
export type ResourceType = "PDF" | "DOCX" | "PPTX" | "TXT" | "Link";
export type LearningProgressStatus = "NotStarted" | "InProgress" | "Completed";

// ============================================================================
// PUBLIC COURSES DTOs (CoursesController)
// ============================================================================

export interface PublicCourseCardResponse {
  courseId: number;
  title: string;
  slug: string;
  description: string | null;
  level: string;
  programDetailId?: number | null;
  programCode?: string | null;
  programName?: string | null;
  price: number;
  thumbnailUrl: string | null;
  lessonCount: number;
  totalDurationSeconds: number;
  isEnrolled: boolean;
  isFeatured?: boolean;
  averageRating?: number;
  reviewCount?: number;
  createdAt?: string;
}

export interface CourseCatalogResponse {
  search: string | null;
  levelFilter: string | null;
  programDetailId?: number | null;
  courses: PublicCourseCardResponse[];
}

export interface PublicLessonSummaryResponse {
  lessonId: number;
  title: string;
  objectives?: string | null;
  questionCount?: number;
  durationSeconds: number;
  isPreview: boolean;
  canAccess: boolean;
  progressStatus: LearningProgressStatus | null;
}

export interface PublicSectionResponse {
  sectionId: number;
  title: string;
  sortOrder: number;
  lessons: PublicLessonSummaryResponse[];
}

export interface PublicCourseDetailResponse {
  courseId: number;
  title: string;
  slug: string;
  description: string | null;
  objectives: string | null;
  level: string;
  programDetailId?: number | null;
  programCode?: string | null;
  programName?: string | null;
  price: number;
  thumbnailUrl: string | null;
  previewVideoUrl: string | null;
  previewVideoType: VideoSourceType | null;
  previewYouTubeVideoId: string | null;
  isEnrolled: boolean;
  continueLessonId: number | null;
  courseProgressPercent: number;
  sections: PublicSectionResponse[];
}

export interface PublicCourseCatalogQuery {
  search?: string;
  level?: string;
  programDetailId?: number;
}

// ============================================================================
// ADMIN COURSES DTOs (AdminCoursesController)
// ============================================================================

export interface AdminCourseListQuery {
  search?: string;
  statusFilter?: CourseStatus | "";
  levelFilter?: string;
  programDetailId?: number;
}

export interface AdminCourseListItemResponse {
  courseId: number;
  title: string;
  slug: string;
  description?: string | null;
  level: string;
  programDetailId?: number | null;
  programCode?: string | null;
  programName?: string | null;
  price: number;
  thumbnailUrl: string | null;
  status: CourseStatus;
  sectionCount: number;
  lessonCount: number;
  enrollmentCount: number;
  enrolledCount?: number;
  completedCount?: number;
  inProgressCount?: number;
  certificateEnabled?: boolean;
  createdAt: string;
}

export interface AdminCourseDetailResponse {
  courseId: number;
  title: string;
  slug: string;
  description: string | null;
  objectives: string | null;
  level: string;
  programDetailId?: number | null;
  programCode?: string | null;
  programName?: string | null;
  price: number;
  thumbnailUrl: string | null;
  previewVideoType: VideoSourceType | null;
  previewVideoUrl: string | null;
  status: CourseStatus;
  certificateEnabled?: boolean;
  minCompletionPercent?: number;
  requireFinalQuizPass?: boolean;
  certificateTitle?: string | null;
  certificateTemplateUrl?: string | null;
  certificateSignerName?: string | null;
  totalDurationSeconds?: number;
  enrolledCount?: number;
  completedCount?: number;
  inProgressCount?: number;
  createdAt: string;
  updatedAt: string | null;
}

export interface AdminCourseCertificateConfigResponse {
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  totalDurationSeconds: number;
  hasActiveQuizzes: boolean;
  certificateEnabled: boolean;
  minCompletionPercent: number;
  requireFinalQuizPass: boolean;
  certificateTitle: string | null;
  certificateTemplateUrl: string | null;
  certificateSignerName: string | null;
  headingEn: string;
  headingVi: string;
  introText: string;
  completionText: string;
  signerName: string;
  signerTitle: string;
  showQrCode: boolean;
  nextCertificateSequenceNumber?: number;
  nextCertificateNumber?: string;
  gradingScale?: string;
  gradingScaleLabel?: string;
  issuedCertificateCount?: number;
  isGradingScaleLocked?: boolean;
  progressWeightPercent?: number;
  processExamWeightPercent?: number;
  finalExamWeightPercent?: number;
  gradeAMinScore?: number;
  gradeBMinScore?: number;
  gradeCMinScore?: number;
  gradeDMinScore?: number;
  showGradeOnCertificate?: boolean;
}

export interface AdminUpdateCourseCertificateConfigRequest {
  certificateEnabled: boolean;
  minCompletionPercent: number;
  requireFinalQuizPass: boolean;
  certificateTitle: string | null;
  certificateTemplateUrl: string | null;
  certificateSignerName: string | null;
  headingEn?: string | null;
  headingVi?: string | null;
  introText?: string | null;
  completionText?: string | null;
  signerName?: string | null;
  signerTitle?: string | null;
  showQrCode?: boolean;
  gradingScale?: string;
  progressWeightPercent?: number;
  processExamWeightPercent?: number;
  finalExamWeightPercent?: number;
  gradeAMinScore?: number;
  gradeBMinScore?: number;
  gradeCMinScore?: number;
  gradeDMinScore?: number;
  showGradeOnCertificate?: boolean;
}

export interface AdminUploadCertificateTemplateResponse {
  courseId: number;
  certificateTemplateUrl: string;
  fileSizeBytes: number;
}

export interface AdminCloneCourseResponse {
  id: number;
  courseId: number;
  title: string;
  slug: string;
  status: CourseStatus;
  clonedSectionCount: number;
  clonedLessonCount: number;
}

export interface AdminUpsertCourseRequest {
  title: string;
  slug?: string | null;
  description?: string | null;
  objectives?: string | null;
  level: string;
  programDetailId?: number | null;
  price: number;
  thumbnailUrl?: string | null;
  thumbnailFile?: File | null;
  previewVideoType?: VideoSourceType | "" | null;
  previewVideoUrl?: string | null;
  previewVideoFile?: File | null;
  status: CourseStatus;
}

export interface AdminChangeCourseStatusRequest {
  status: CourseStatus;
}

export interface AdminResourceItemResponse {
  resourceId: number;
  lessonId: number;
  fileName: string;
  fileUrl: string;
  resourceType: ResourceType;
  fileSizeBytes: number | null;
}

export interface AdminLessonItemResponse {
  lessonId: number;
  sectionId: number;
  title: string;
  description?: string | null;
  objectives?: string | null;
  videoSourceType: VideoSourceType;
  videoUrl: string | null;
  durationSeconds: number;
  sortOrder: number;
  isPreview: boolean;
  isCountedForProgress: boolean;
  isActive: boolean;
  hasProgressRecords: boolean;
  resourceCount: number;
  questionCount?: number;
  resources: AdminResourceItemResponse[];
}

export interface AdminSectionItemResponse {
  sectionId: number;
  courseId: number;
  title: string;
  sortOrder: number;
  isActive: boolean;
  hasProgressRecords: boolean;
  lessons: AdminLessonItemResponse[];
}

export interface AdminCourseContentResponse {
  courseId: number;
  courseTitle: string;
  courseStatus: CourseStatus;
  hasEnrollments: boolean;
  enrolledCount?: number;
  completedCount?: number;
  inProgressCount?: number;
  activeCountedLessonsCount: number;
  sections: AdminSectionItemResponse[];
}

export interface AdminSectionOptionDto {
  sectionId: number;
  title: string;
}

export interface AdminSectionDetailResponse {
  sectionId: number;
  courseId: number;
  courseTitle: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminUpsertSectionRequest {
  title: string;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminLessonDetailResponse {
  lessonId: number;
  courseId: number;
  courseTitle: string;
  sectionId: number;
  title: string;
  description: string | null;
  objectives?: string | null;
  transcriptText: string | null;
  videoSourceType: VideoSourceType;
  videoUrl: string | null;
  durationSeconds: number;
  sortOrder: number;
  isPreview: boolean;
  isCountedForProgress: boolean;
  isActive: boolean;
  isStructureLocked: boolean;
  questionCount?: number;
  availableSections: AdminSectionOptionDto[];
}

export interface AdminUpsertLessonRequest {
  sectionId: number;
  title: string;
  description?: string | null;
  objectives?: string | null;
  transcriptText?: string | null;
  videoSourceType: VideoSourceType;
  videoUrl?: string | null;
  videoFile?: File | null;
  durationSeconds: number;
  sortOrder: number;
  isPreview: boolean;
  isCountedForProgress: boolean;
  isActive: boolean;
}

export interface AdminCreateResourceRequest {
  fileName: string;
  resourceType: ResourceType;
  externalUrl?: string | null;
  resourceFile?: File | null;
}

export interface AdminCreateResourceResponse {
  resourceId: number;
  lessonId: number;
}

export type EnrollmentStatus = "Active" | "Pending" | "Revoked" | "Expired";

export type CourseProgressFilter = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export type CourseAnnouncementAudience = "ALL_ACTIVE" | "UNDER_50_PERCENT" | "COMPLETED";

export interface AdminCourseEnrollmentKpi {
  totalEnrolled: number;
  activeCount: number;
  completedCount: number;
  revokedOrInactiveCount: number;
  averageProgressPercent: number;
  under50ActiveCount: number;
  graduatedCount?: number;
  gradeACount?: number;
  gradeBCount?: number;
  gradeCCount?: number;
  gradeDCount?: number;
  notPassedCount?: number;
  averageFinalScore?: number;
  gradingScale?: string;
  gradingScaleLabel?: string;
  formattedAverageFinalScore?: string;
}

export interface AdminCourseEnrollmentItem {
  enrollmentId: number;
  userId: number;
  studentName: string;
  studentEmail: string;
  orderCode?: string | null;
  orderStatus?: string | null;
  enrollmentStatus: EnrollmentStatus;
  activatedAt?: string | null;
  createdAt: string;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  lastAccessedAt?: string | null;
  evaluation?: AcademicEvaluationSummary | null;
}

export interface AdminCourseEnrollmentListResponse {
  courseId: number;
  courseTitle: string;
  kpi: AdminCourseEnrollmentKpi;
  page: number;
  pageSize: number;
  totalFilteredCount: number;
  totalPages: number;
  items: AdminCourseEnrollmentItem[];
}

export interface AdminUpdateEnrollmentStatusRequest {
  status: EnrollmentStatus;
  reason?: string | null;
}

export interface AdminUpdateEnrollmentStatusResponse {
  enrollmentId: number;
  enrollmentStatus: EnrollmentStatus;
  activatedAt?: string | null;
  message: string;
}

export interface AdminResendEnrollmentEmailResponse {
  succeeded: boolean;
  usedDevFallback: boolean;
  recipientEmail: string;
  message: string;
}

export interface AdminCourseAnnouncementItem {
  id: string;
  courseId: number;
  title: string;
  message: string;
  audience: CourseAnnouncementAudience;
  recipientCount: number;
  sentSuccessCount: number;
  sentBy: string;
  sentAt: string;
}

export interface AdminCreateCourseAnnouncementRequest {
  title: string;
  message: string;
  audience: CourseAnnouncementAudience;
}

export interface AdminSendCourseAnnouncementResponse {
  announcement: AdminCourseAnnouncementItem;
  failedCount: number;
  message: string;
}
