export type QuestionTopic = string;
export type QuestionDifficulty = string;
export type QuestionOptionKey = "A" | "B" | "C" | "D";
export type QuestionOptionsMap = Record<QuestionOptionKey, string>;

export interface QuestionItemResponse {
  questionId: number;
  topic: string;
  content: string;
  options: Record<string, string>;
  correctAnswer: string;
  explanation: string | null;
  sourceLessonId: number | null;
  sourceLessonTitle: string | null;
  sourceSectionId: number | null;
  sourceSectionTitle: string | null;
  sourceCourseId: number | null;
  sourceCourseTitle: string | null;
  sourceType: "Manual" | "AI" | string;
  approvedFromDraftId: number | null;
  status: "Active" | "Inactive" | "Archived" | string;
  quizUsageCount: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface AdminUpsertQuestionRequest {
  topic: QuestionTopic | string;
  content: string;
  options: Record<string, string>;
  correctAnswer: QuestionOptionKey | string;
  explanation?: string | null;
  sourceLessonId?: number | null;
  status?: string;
}

export interface AIQuestionDraftItemResponse {
  draftId: number;
  batchId: string;
  sourceLessonId: number | null;
  sourceLessonTitle: string | null;
  sourceSectionId: number | null;
  sourceSectionTitle: string | null;
  sourceCourseId: number | null;
  sourceCourseTitle: string | null;
  topic: string;
  sourceText: string | null;
  generatedContent: string;
  options: Record<string, string>;
  suggestedAnswer: string;
  suggestedExplanation: string | null;
  reviewStatus: "Pending" | "Approved" | "Rejected" | string;
  validationWarning: string | null;
  approvedQuestionId: number | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  createdByName: string;
  createdAt: string;
}

export interface AdminGenerateAIQuestionsRequest {
  sourceLessonId?: number | null;
  sourceText?: string | null;
  topic: QuestionTopic | string;
  questionCount: number;
  difficulty: QuestionDifficulty | string;
}

export interface AdminGenerateAIQuestionsResponse {
  batchId: string;
  modelName: string;
  latencyMs: number | null;
  generatedCount: number;
  drafts: AIQuestionDraftItemResponse[];
}

export interface AdminApproveDraftRequest {
  topic?: string;
  content?: string;
  options?: Record<string, string>;
  correctAnswer?: string;
  explanation?: string | null;
  sourceLessonId?: number | null;
}

export interface AdminApproveDraftResponse {
  draftId: number;
  approvedQuestionId: number;
  question: QuestionItemResponse;
}

export interface AdminGeminiConfigStatusResponse {
  apiKeyConfigured: boolean;
  maskedApiKey: string;
  modelName: string;
  baseUrl: string;
  timeoutSeconds: number;
}

export interface AdminGeminiConnectionTestResponse extends AdminGeminiConfigStatusResponse {
  connected: boolean;
  httpStatusCode: number | null;
  latencyMs: number | null;
  message: string;
  sampleReply: string | null;
  checkedAtUtc: string;
}

export interface AdminQuestionAllocationLessonItem {
  lessonId: number;
  title: string;
  sortOrder: number;
  isActive: boolean;
  totalQuestions: number;
  activeQuestions: number;
  manualQuestions: number;
  aiQuestions: number;
  pendingDrafts: number;
}

export interface AdminQuestionAllocationSectionItem {
  sectionId: number;
  title: string;
  sortOrder: number;
  isActive: boolean;
  lessonCount: number;
  coveredLessonCount: number;
  totalQuestions: number;
  activeQuestions: number;
  pendingDrafts: number;
  lessons: AdminQuestionAllocationLessonItem[];
}

export interface AdminQuestionAllocationCourseItem {
  courseId: number;
  title: string;
  level: string;
  status: string;
  sectionCount: number;
  lessonCount: number;
  coveredLessonCount: number;
  totalQuestions: number;
  activeQuestions: number;
  pendingDrafts: number;
  sections: AdminQuestionAllocationSectionItem[];
}

export interface AdminQuestionAllocationResponse {
  totalQuestions: number;
  assignedQuestions: number;
  unassignedQuestions: number;
  totalPendingDrafts: number;
  totalLessons: number;
  coveredLessons: number;
  courses: AdminQuestionAllocationCourseItem[];
}

export interface AdminBulkAssignQuestionsRequest {
  questionIds: number[];
  sourceLessonId: number | null;
}

export interface AdminBulkAssignQuestionsResponse {
  updatedCount: number;
  sourceLessonId: number | null;
  sourceLessonTitle: string | null;
  sourceSectionId: number | null;
  sourceSectionTitle: string | null;
  sourceCourseId: number | null;
  sourceCourseTitle: string | null;
  message: string;
}

// =========================================================================
// ADMIN QUIZZES
// =========================================================================

export interface AdminQuizListItemResponse {
  quizId: number;
  courseId: number;
  courseTitle: string;
  lessonId: number | null;
  lessonTitle: string | null;
  title: string;
  description: string | null;
  durationMinutes: number | null;
  passScore: number;
  isRequiredForCertificate: boolean;
  showAnswersAfterSubmit: boolean;
  status: "Draft" | "Published" | "Archived" | string;
  questionCount: number;
  totalScore: number;
  attemptCount: number;
  createdAt: string;
  updatedAt: string | null;
}

export interface AdminQuizQuestionItemResponse {
  questionId: number;
  topic: string;
  content: string;
  options: Record<string, string>;
  correctAnswer: string;
  explanation: string | null;
  sourceType: string;
  questionStatus: string;
  score: number;
  sortOrder: number;
}

export interface AdminQuizDetailResponse extends AdminQuizListItemResponse {
  questions: AdminQuizQuestionItemResponse[];
}

export interface AdminUpsertQuizRequest {
  courseId: number;
  lessonId?: number | null;
  title: string;
  description?: string | null;
  durationMinutes?: number | null;
  passScore: number;
  isRequiredForCertificate: boolean;
  showAnswersAfterSubmit: boolean;
  status: string;
}

export interface AdminQuizQuestionAssignmentItem {
  questionId: number;
  score: number;
  sortOrder: number;
}

export interface AdminSyncQuizQuestionsRequest {
  questions: AdminQuizQuestionAssignmentItem[];
}

// =========================================================================
// STUDENT QUIZZES & ATTEMPTS
// =========================================================================

export interface StudentCourseQuizItemResponse {
  quizId: number;
  courseId: number;
  lessonId: number | null;
  lessonTitle: string | null;
  title: string;
  description: string | null;
  durationMinutes: number | null;
  passScore: number;
  isRequiredForCertificate: boolean;
  questionCount: number;
  attemptCount: number;
  bestScorePercent: number | null;
  hasPassed: boolean;
  latestAttemptId: number | null;
  latestSubmittedAt: string | null;
  inProgressAttemptId: number | null;
}

export interface StartQuizQuestionItemResponse {
  questionId: number;
  sortOrder: number;
  score: number;
  content: string;
  options: Record<string, string>;
  selectedAnswer: string | null;
}

export interface StartQuizAttemptResponse {
  attemptId: number;
  quizId: number;
  courseId: number;
  courseTitle: string;
  quizTitle: string;
  description: string | null;
  durationMinutes: number | null;
  passScore: number;
  startedAt: string;
  expiresAt: string | null;
  questions: StartQuizQuestionItemResponse[];
}

export interface SubmitQuizAnswerItemRequest {
  questionId: number;
  selectedAnswer?: string | null;
}

export interface SubmitQuizAttemptRequest {
  attemptId?: number | null;
  answers: SubmitQuizAnswerItemRequest[];
}

export interface AttemptAnswerDetailResponse {
  answerId: number;
  questionId: number;
  sortOrder: number;
  questionScore: number;
  content: string;
  options: Record<string, string>;
  selectedAnswer: string | null;
  isCorrect: boolean;
  awardedScore: number;
  correctAnswer: string | null;
  referenceExplanation: string | null;
  aiExplanation: string | null;
  aiExplanationStatus: "NotRequired" | "Success" | "Unavailable" | "Failed" | "Timeout" | string;
}

export interface QuizAttemptDetailResponse {
  attemptId: number;
  quizId: number;
  courseId: number;
  courseTitle: string;
  quizTitle: string;
  durationMinutes: number | null;
  passScore: number;
  showAnswersAfterSubmit: boolean;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  totalScore: number;
  maxScore: number;
  scorePercent: number;
  resultStatus: "Passed" | "Failed" | string;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  aiExplanationSummaryStatus: string;
  aiNotice: string | null;
  answers: AttemptAnswerDetailResponse[];
}

export interface AdminQuizLessonSummaryItem {
  lessonId: number;
  lessonTitle: string;
  sectionTitle: string;
  sectionSortOrder: number;
  lessonSortOrder: number;
  approvedQuestionCount: number;
  pendingDraftQuestionCount: number;
  publishedQuizCount: number;
  draftQuizCount: number;
  totalQuizCount: number;
  submittedAttemptCount: number;
  passedAttemptCount: number;
  averageScorePercent: number | null;
}

export interface AdminQuizCourseSummaryItem {
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  courseStatus: string;
  lessonCount: number;
  approvedQuestionCount: number;
  pendingDraftQuestionCount: number;
  publishedQuizCount: number;
  draftQuizCount: number;
  totalQuizCount: number;
  submittedAttemptCount: number;
  passedAttemptCount: number;
  averageScorePercent: number | null;
  lessons: AdminQuizLessonSummaryItem[];
}

export interface AdminRecentQuizAttemptItem {
  attemptId: number;
  quizId: number;
  quizTitle: string;
  courseId: number;
  courseTitle: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  status: "Submitted" | "InProgress" | string;
  resultStatus: "Passed" | "Failed" | string | null;
  totalScore: number;
  maxScore: number;
  scorePercent: number;
  passScore: number;
  startedAt: string;
  submittedAt: string | null;
}

export interface AdminQuizOverviewResponse {
  approvedQuestionCount: number;
  pendingDraftQuestionCount: number;
  publishedQuizCount: number;
  draftQuizCount: number;
  totalQuizCount: number;
  submittedAttemptCount: number;
  inProgressAttemptCount: number;
  passedAttemptCount: number;
  averageScorePercent: number;
  courses: AdminQuizCourseSummaryItem[];
  recentSubmissions: AdminRecentQuizAttemptItem[];
}
