import type { AcademicEvaluationSummary } from "./evaluation";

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

export type ExamAssessmentType =
  | "Placement"
  | "Progress"
  | "Midterm"
  | "Final"
  | "Practice"
  | string;
export type ExamResultDisplayPolicy = "FullWithAI" | "ScoreAndAnswers" | "ScoreOnly" | string;
export type ExamSessionState = "Draft" | "Upcoming" | "Open" | "Closed" | string;

export interface AdminQuizListItemResponse {
  quizId: number;
  courseId: number;
  courseTitle: string;
  sectionId: number | null;
  sectionTitle: string | null;
  sourceSectionIds?: number[];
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
  participatedStudentCount: number;
  passedStudentCount: number;
  passRatePercent: number;
  averageScorePercent: number | null;
  assessmentType: ExamAssessmentType;
  openAt: string | null;
  closeAt: string | null;
  maxAttempts: number;
  shuffleQuestions: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  sessionState: ExamSessionState;
  createdAt: string;
  updatedAt: string | null;
}

export interface AdminExamSessionsKpiResponse {
  totalSessions: number;
  openCount: number;
  upcomingCount: number;
  closedCount: number;
  draftCount: number;
  totalAttempts: number;
}

export interface AdminExamSessionsListResponse {
  kpi: AdminExamSessionsKpiResponse;
  items: AdminQuizListItemResponse[];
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
  sectionId?: number | null;
  sourceSectionIds?: number[];
  lessonId?: number | null;
  title: string;
  description?: string | null;
  durationMinutes?: number | null;
  passScore: number;
  isRequiredForCertificate: boolean;
  showAnswersAfterSubmit: boolean;
  status: string;
  assessmentType?: ExamAssessmentType;
  openAt?: string | null;
  closeAt?: string | null;
  maxAttempts?: number;
  shuffleQuestions?: boolean;
  resultDisplayPolicy?: ExamResultDisplayPolicy;
}

export interface AdminAutoPickQuestionsRequest {
  courseId?: number | null;
  sectionId?: number | null;
  sectionIds?: number[] | null;
  vocabularyCount: number;
  grammarCount: number;
  readingCount: number;
  replaceExisting: boolean;
}

export interface AdminCloneQuizRequest {
  title?: string | null;
  openAt?: string | null;
  closeAt?: string | null;
}

export interface AdminExamSessionAttemptItem {
  attemptId: number;
  attemptNumber: number;
  score: number;
  maxScore: number;
  scorePercent: number;
  isPassed: boolean;
  startedAt: string;
  submittedAt: string | null;
}

export interface AdminExamSessionParticipantItem {
  userId: number;
  studentName: string;
  studentEmail: string;
  attemptsUsed: number;
  bestScorePercent: number;
  latestAttemptId: number;
  latestSubmittedAt: string | null;
  isPassed: boolean;
  attempts?: AdminExamSessionAttemptItem[];
}

export interface AdminExamSessionNonParticipantItem {
  userId: number;
  studentName: string;
  studentEmail: string;
  enrolledAt: string;
}

export interface AdminExamSessionHardestQuestionItem {
  questionId: number;
  content: string;
  topic: string;
  totalAnswered: number;
  wrongCount: number;
  wrongRatePercent: number;
}

export interface AdminExamSessionResultsResponse {
  quizId: number;
  courseId: number;
  courseTitle: string;
  title: string;
  assessmentType: ExamAssessmentType;
  sessionState: ExamSessionState;
  openAt: string | null;
  closeAt: string | null;
  durationMinutes: number | null;
  passScore: number;
  maxAttempts: number;
  isRequiredForCertificate: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  participatedCount: number;
  enrolledCount: number;
  notParticipatedCount: number;
  totalAttempts: number;
  passedStudentCount: number;
  passRatePercent: number;
  averageScorePercent: number;
  highestScorePercent: number | null;
  lowestScorePercent: number | null;
  participants: AdminExamSessionParticipantItem[];
  nonParticipants: AdminExamSessionNonParticipantItem[];
  hardestQuestions: AdminExamSessionHardestQuestionItem[];
}

export interface AdminRemindStudentsRequest {
  userIds?: number[];
  customMessage?: string | null;
}

export interface AdminRemindStudentsResponse {
  targetCount: number;
  emailSentCount: number;
  realtimeSentCount: number;
  message: string;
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
  sectionId?: number | null;
  sectionTitle?: string | null;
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
  assessmentType: ExamAssessmentType;
  openAt: string | null;
  closeAt: string | null;
  sessionState: ExamSessionState;
  maxAttempts: number;
  attemptsUsed: number;
  remainingAttempts: number | null;
  shuffleQuestions: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  canStart: boolean;
  blockReason: string | null;
}

export interface StartQuizQuestionItemResponse {
  questionId: number;
  sortOrder: number;
  score: number;
  topic: string;
  content: string;
  options: Record<string, string>;
  selectedAnswer: string | null;
}

export interface StartQuizAttemptResponse {
  attemptId: number;
  quizId: number;
  courseId: number;
  lessonId: number | null;
  courseTitle: string;
  quizTitle: string;
  description: string | null;
  durationMinutes: number | null;
  passScore: number;
  totalQuestions: number;
  startedAt: string;
  expiresAt: string | null;
  questions: StartQuizQuestionItemResponse[];
}

export interface StudentQuizAttemptSummaryItemResponse {
  attemptId: number;
  attemptNumber?: number;
  startedAt: string;
  submittedAt: string | null;
  score: number;
  maxScore: number;
  scorePercent: number;
  isPassed: boolean;
  resultStatus: "Passed" | "Failed" | string;
  correctCount: number;
  totalQuestions: number;
  wrongCount: number;
  hasMissingAiExplanations: boolean;
}

export interface StudentQuizAttemptsOverviewResponse {
  quizId: number;
  courseId: number;
  courseTitle: string;
  lessonId: number | null;
  lessonTitle: string | null;
  title: string;
  description: string | null;
  durationMinutes: number | null;
  passScore: number;
  totalQuestions: number;
  isRequiredForCertificate: boolean;
  bestScorePercent: number | null;
  hasPassed: boolean;
  courseCertificateCode: string | null;
  assessmentType: ExamAssessmentType;
  openAt: string | null;
  closeAt: string | null;
  sessionState: ExamSessionState;
  maxAttempts: number;
  attemptsUsed: number;
  remainingAttempts: number | null;
  shuffleQuestions: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  canStart: boolean;
  blockReason: string | null;
  attempts: StudentQuizAttemptSummaryItemResponse[];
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
  lessonId: number | null;
  courseTitle: string;
  quizTitle: string;
  durationMinutes: number | null;
  passScore: number;
  showAnswersAfterSubmit: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  totalScore: number;
  maxScore: number;
  scorePercent: number;
  isPassed: boolean;
  resultStatus: "Passed" | "Failed" | string;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  aiExplanationSummaryStatus: string;
  hasMissingAiExplanations: boolean;
  aiNotice: string | null;
  courseCertificateCode: string | null;
  newlyIssuedCertificateCode: string | null;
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

// =========================================================================
// STUDENT EXAM HUB & STATELESS PRACTICE (/my-exams, /my-exams/practice)
// =========================================================================

export interface StudentExamCourseItemResponse {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  openExamCount: number;
  upcomingExamCount: number;
  requiredPassedCount: number;
  requiredTotalCount: number;
  practiceQuizCount: number;
  unresolvedWrongQuestionCount: number;
}

export interface StudentExamHubSummaryResponse {
  openSessionsCount: number;
  requiredPassedCount: number;
  requiredTotalCount: number;
  averageBestScorePercent: number | null;
  totalSubmittedAttempts: number;
  unresolvedWrongQuestionCount: number;
}

export interface StudentExamSessionItemResponse {
  quizId: number;
  courseId: number;
  sectionId?: number | null;
  sectionTitle?: string | null;
  sourceSectionIds?: number[];
  lessonId: number | null;
  lessonTitle: string | null;
  title: string;
  description: string | null;
  assessmentType: ExamAssessmentType;
  sessionState: ExamSessionState;
  openAt: string | null;
  closeAt: string | null;
  durationMinutes: number | null;
  questionCount: number;
  passScore: number;
  maxAttempts: number;
  attemptsUsed: number;
  remainingAttempts: number | null;
  isRequiredForCertificate: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  bestScorePercent: number | null;
  isPassed: boolean;
  latestAttemptId: number | null;
  latestSubmittedAt: string | null;
  canStart: boolean;
  blockReason: string | null;
}

export interface StudentExamTopicAvailabilityResponse {
  allCount: number;
  vocabularyCount: number;
  grammarCount: number;
  readingCount: number;
}

export interface StudentCourseExamHubResponse {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  summary: StudentExamHubSummaryResponse;
  officialSessions: StudentExamSessionItemResponse[];
  practiceQuizzes: StudentExamSessionItemResponse[];
  topicAvailability: StudentExamTopicAvailabilityResponse;
  evaluation?: AcademicEvaluationSummary | null;
}

export interface StudentCourseAttemptHistoryItemResponse {
  attemptId: number;
  quizId: number;
  quizTitle: string;
  assessmentType: ExamAssessmentType;
  score: number;
  maxScore: number;
  scorePercent: number;
  isPassed: boolean;
  correctCount: number;
  totalQuestions: number;
  wrongCount: number;
  submittedAt: string | null;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  hasMissingAiExplanations: boolean;
}

export type PracticeMode = "Topic" | "WrongQuestions";
export type PracticeTopic = "All" | "Vocabulary" | "Grammar" | "Reading";

export interface GeneratePracticeRequest {
  mode: PracticeMode;
  topic?: PracticeTopic;
  count: number;
}

export interface PracticeQuestionItemResponse {
  questionId: number;
  sortOrder: number;
  content: string;
  topic: string;
  options: Record<string, string>;
}

export interface GeneratePracticeResponse {
  courseId: number;
  courseTitle: string;
  mode: PracticeMode | string;
  topic: PracticeTopic | string;
  requestedCount: number;
  totalQuestions: number;
  questions: PracticeQuestionItemResponse[];
}

export interface PracticeAnswerSubmitItem {
  questionId: number;
  selectedAnswer?: string | null;
}

export interface SubmitPracticeRequest {
  mode: PracticeMode | string;
  topic?: PracticeTopic | string;
  answers: PracticeAnswerSubmitItem[];
  requestAiExplanation: boolean;
}

export interface PracticeResultItemResponse {
  questionId: number;
  sortOrder: number;
  content: string;
  topic: string;
  options: Record<string, string>;
  selectedAnswer: string | null;
  correctAnswer: string;
  isCorrect: boolean;
  officialExplanation: string | null;
  aiExplanation: string | null;
  aiExplanationStatus: string;
}

export interface SubmitPracticeResponse {
  courseId: number;
  courseTitle: string;
  mode: string;
  topic: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
  aiExplanationStatus: string;
  aiNotice: string | null;
  items: PracticeResultItemResponse[];
}

export interface ExplainPracticeWrongRequest {
  wrongAnswers: PracticeAnswerSubmitItem[];
}

export interface ExplainPracticeWrongResponse {
  aiExplanationStatus: string;
  aiNotice: string | null;
  explanationsByQuestionId: Record<number, string>;
}
