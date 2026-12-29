export type DiscussionScopeType = "Lesson" | "Quiz";

export type DiscussionLockCode = "EXAM_OPEN" | "SCORE_ONLY" | "NOT_ATTEMPTED";

export interface DiscussionReplyItem {
  replyId: string;
  userId: number;
  authorName: string;
  authorRole: "Student" | "Admin";
  content: string;
  createdAt: string;
  updatedAt?: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface DiscussionThreadItem {
  threadId: string;
  courseId: number;
  scopeType: DiscussionScopeType;
  lessonId?: number | null;
  quizId?: number | null;
  questionNumber?: number | null;
  userId: number;
  authorName: string;
  authorRole: "Student" | "Admin";
  content: string;
  createdAt: string;
  updatedAt?: string | null;
  canEdit: boolean;
  canDelete: boolean;
  replyCount: number;
  replies: DiscussionReplyItem[];
}

export interface DiscussionBoardResponse {
  scopeType: DiscussionScopeType;
  courseId: number;
  lessonId?: number | null;
  quizId?: number | null;
  scopeTitle: string;
  isLocked: boolean;
  lockCode?: DiscussionLockCode | null;
  lockReason?: string | null;
  examSessionState?: string | null;
  examCloseAt?: string | null;
  hasSubmittedAttempt: boolean;
  canPost: boolean;
  totalQuestions?: number | null;
  totalThreads: number;
  threads: DiscussionThreadItem[];
}

export interface CreateDiscussionThreadRequest {
  scopeType: DiscussionScopeType;
  lessonId?: number | null;
  quizId?: number | null;
  questionNumber?: number | null;
  content: string;
}

export interface UpdateDiscussionThreadRequest {
  questionNumber?: number | null;
  content: string;
}

export interface CreateDiscussionReplyRequest {
  content: string;
}

export interface UpdateDiscussionReplyRequest {
  content: string;
}
