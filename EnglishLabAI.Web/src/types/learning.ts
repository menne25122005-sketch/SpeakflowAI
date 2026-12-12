import type {
  CourseStatus,
  LearningProgressStatus,
  ResourceType,
  VideoSourceType,
} from "./course";

export interface MyCourseItemResponse {
  courseId: number;
  title: string;
  slug: string;
  level: string;
  programDetailId?: number | null;
  programName?: string | null;
  thumbnailUrl: string | null;
  courseStatus: CourseStatus;
  completedLessons: number;
  totalRequiredLessons: number;
  progressPercent: number;
  nextLessonId: number | null;
  activatedAt: string | null;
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

  currentLessonId: number;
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
  sections: LearnSidebarSectionResponse[];
}

export interface UpdateProgressRequest {
  lessonId: number;
  lastPositionSeconds: number;
  progressPercent: number;
  markCompleted: boolean;
}

export interface UpdateProgressResponse {
  succeeded: boolean;
  errorMessage: string | null;
  lessonStatus: LearningProgressStatus;
  lessonProgressPercent: number;
  completedRequiredLessons: number;
  totalRequiredLessons: number;
  courseProgressPercent: number;
}

export interface LearningHistoryItemResponse {
  lessonId: number;
  lessonTitle: string;
  courseId: number;
  courseTitle: string;
  status: LearningProgressStatus;
  progressPercent: number;
  lastPositionSeconds: number;
  firstAccessedAt: string;
  updatedAt: string;
  completedAt: string | null;
}
