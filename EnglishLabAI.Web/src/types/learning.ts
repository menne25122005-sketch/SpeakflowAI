import type {
  CourseStatus,
  LearningProgressStatus,
  ResourceType,
  VideoSourceType,
} from "./course";
import type { AcademicEvaluationSummary } from "./evaluation";

export interface MyCourseItemResponse {
  courseId: number;
  title: string;
  slug: string;
  level: string;
  programDetailId?: number | null;
  programName?: string | null;
  thumbnailUrl: string | null;
  courseStatus: CourseStatus;
  enrollmentStatus: string;
  completedLessons: number;
  totalLessons: number;
  totalRequiredLessons: number;
  progressPercent: number;
  nextLessonId: number | null;
  lastLessonId: number | null;
  lastLessonTitle: string | null;
  lastPositionSeconds: number;
  lastAccessedAt: string | null;
  activatedAt: string | null;
  certificateCode: string | null;
  evaluation?: AcademicEvaluationSummary | null;
}

export interface LearnCourseQuizSummaryResponse {
  quizId: number;
  lessonId: number | null;
  title: string;
  questionCount: number;
  durationMinutes: number | null;
  passScore: number;
  isRequiredForCertificate: boolean;
  attemptCount: number;
  bestScorePercent: number | null;
  hasPassed: boolean;
  latestAttemptId: number | null;
  assessmentType?: string;
  openAt?: string | null;
  closeAt?: string | null;
  sessionState?: string;
  maxAttempts?: number;
  attemptsUsed?: number;
  remainingAttempts?: number | null;
  canStart?: boolean;
  blockReason?: string | null;
}

export interface LearnResourceResponse {
  resourceId: number;
  fileName: string;
  fileUrl: string;
  resourceType: ResourceType;
  fileSizeBytes: number | null;
}

export interface LearnSidebarLessonResponse {
  lessonId: number;
  title: string;
  durationSeconds: number;
  isPreview: boolean;
  isCountedForProgress: boolean;
  canAccess: boolean;
  progressStatus: LearningProgressStatus;
  progressPercent: number;
  lastPositionSeconds: number;
}

export interface LearnSidebarSectionResponse {
  sectionId: number;
  title: string;
  lessons: LearnSidebarLessonResponse[];
}

export interface LearnLessonQuestionResponse {
  questionId: number;
  topic: string;
  content: string;
  options: Record<string, string>;
  correctAnswer: string;
  explanation?: string | null;
}

export interface LearnLessonResponse {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  isEnrolled: boolean;
  isPreviewMode: boolean;
  certificateCode: string | null;

  currentLessonId: number;
  sectionId: number;
  sectionTitle: string;
  lessonTitle: string;
  lessonDescription: string | null;
  lessonObjectives?: string | null;
  videoSourceType: VideoSourceType;
  videoUrl: string | null;
  youTubeVideoId: string | null;
  durationSeconds: number;

  lessonProgressPercent: number;
  lessonProgressStatus: LearningProgressStatus;
  lastPositionSeconds: number;

  completedRequiredLessons: number;
  totalRequiredLessons: number;
  courseProgressPercent: number;

  previousLessonId: number | null;
  nextLessonId: number | null;

  resources: LearnResourceResponse[];
  lessonQuestions?: LearnLessonQuestionResponse[];
  quizzes: LearnCourseQuizSummaryResponse[];
  sections: LearnSidebarSectionResponse[];
}

export interface UpdateProgressRequest {
  lessonId: number;
  lastPositionSeconds: number;
  progressPercent: number;
  watchedPercent?: number;
  markCompleted: boolean;
}

export interface UpdateProgressResponse {
  succeeded: boolean;
  errorMessage: string | null;
  lessonStatus: LearningProgressStatus;
  lessonProgressPercent: number;
  lastPositionSeconds: number;
  completedRequiredLessons: number;
  totalRequiredLessons: number;
  courseProgressPercent: number;
  certificateCode: string | null;
  newlyIssuedCertificateCode: string | null;
}

export interface LearningHistoryItemResponse {
  lessonId: number;
  lessonTitle: string;
  sectionTitle: string;
  courseId: number;
  courseTitle: string;
  courseThumbnailUrl: string | null;
  status: LearningProgressStatus;
  progressPercent: number;
  lastPositionSeconds: number;
  durationSeconds: number;
  firstAccessedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface LearningHistoryPageResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  items: LearningHistoryItemResponse[];
}
