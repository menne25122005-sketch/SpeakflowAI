import type { AcademicEvaluationSummary } from "./evaluation";

export interface CertificateItemResponse {
  certificateId: number;
  certificateSequenceNumber: number;
  certificateNumber: string;
  certificateCode: string;
  userId: number;
  studentName: string;
  studentEmail: string | null;
  courseId: number;
  courseTitle: string;
  certificateTitle: string;
  courseSlug: string;
  courseLevel: string;
  programDetailId?: number | null;
  programCode?: string | null;
  programName?: string | null;
  totalDurationSeconds: number;
  issuedAt: string;
  status: "Valid" | "Revoked" | string;
  revokeReason: string | null;
  certificateTemplateUrl: string | null;
  certificateSignerName: string;
  verifyUrl?: string;
  platformName: string;
  headingEn?: string;
  headingVi?: string;
  introText?: string;
  completionText?: string;
  signerName?: string;
  signerTitle?: string;
  showQrCode?: boolean;
  gradingScale?: string | null;
  gradingScaleLabel?: string | null;
  finalScore?: number | null;
  scaledFinalScore?: number | null;
  scaleMaxScore?: number | null;
  formattedFinalScore?: string | null;
  gradeLetter?: string | null;
  gradeLabel?: string | null;
  gradeDisplay?: string | null;
  showGradeOnCertificate?: boolean;
}

export interface ClaimCertificateResponse {
  issued: boolean;
  alreadyIssued: boolean;
  message: string;
  completedRequiredLessons: number;
  totalRequiredLessons: number;
  completionPercent: number;
  minCompletionPercent: number;
  passedRequiredQuizzes: number;
  totalRequiredQuizzes: number;
  missingRequirements?: string[];
  certificate: CertificateItemResponse | null;
}

export interface RequiredQuizEligibilityItemResponse {
  quizId: number;
  quizTitle: string;
  passScore: number;
  bestScorePercent: number | null;
  isPassed: boolean;
}

export interface StudentCourseCertificateEligibilityResponse {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  isCertificateEnabled: boolean;
  completedLessons: number;
  totalLessons: number;
  lessonProgressPercent: number;
  minCompletionPercent: number;
  isLessonsCompleted: boolean;
  requiredQuizzes: RequiredQuizEligibilityItemResponse[];
  passedQuizzes: number;
  totalRequiredQuizzes: number;
  isAllQuizzesPassed: boolean;
  isEligible: boolean;
  missingRequirements: string[];
  existingCertificateCode: string | null;
  existingCertificateStatus: "Valid" | "Revoked" | string | null;
  continueLessonId: number | null;
  evaluation?: AcademicEvaluationSummary | null;
}

export interface StudentEnrolledCertificateProgressItem {
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseThumbnail: string | null;
  courseLevel: string;
  isCertificateEnabled: boolean;
  completedLessons: number;
  totalLessons: number;
  lessonProgressPercent: number;
  minCompletionPercent: number;
  passedQuizzes: number;
  totalRequiredQuizzes: number;
  isEligible: boolean;
  missingRequirements: string[];
  evaluation?: AcademicEvaluationSummary | null;
}

export interface MyCertificatesDashboardResponse {
  validCertificateCount: number;
  eligibleCourseCount: number;
  inProgressCourseCount: number;
  certificates: CertificateItemResponse[];
  enrolledProgress: StudentEnrolledCertificateProgressItem[];
}

export interface AdminCertificateListResponse {
  totalCertificates: number;
  validCertificates: number;
  totalIssued: number;
  validCount: number;
  revokedCount: number;
  topCourseTitle: string | null;
  topCourseCount: number;
  nextCertificateSequenceNumber?: number;
  nextCertificateNumber?: string;
  page: number;
  pageSize: number;
  totalFilteredCount: number;
  totalPages: number;
  programGroups?: AdminCertificateProgramGroupSummary[];
  certificates: CertificateItemResponse[];
}

export interface AdminCertificateCourseGroupSummary {
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  gradingScale: string;
  gradingScaleLabel: string;
  totalCount: number;
  validCount: number;
  revokedCount: number;
  latestIssuedAt: string | null;
  latestCertificateNumber: string | null;
}

export interface AdminCertificateProgramGroupSummary {
  programDetailId: number | null;
  programCode: string | null;
  programName: string;
  courseCount: number;
  totalCount: number;
  validCount: number;
  revokedCount: number;
  courses: AdminCertificateCourseGroupSummary[];
}

export interface AdminCourseStudentEligibilityItem {
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  minCompletionPercent: number;
  certificateEnabled: boolean;
  userId: number;
  studentName: string;
  studentEmail: string;
  enrolledAt: string;
  completedLessons: number;
  totalLessons: number;
  completionPercent: number;
  quizRequired: boolean;
  quizPassed: boolean;
  bestQuizScore: number | null;
  passedQuizzes: number;
  totalRequiredQuizzes: number;
  isEligible: boolean;
  certificateId: number | null;
  certificateSequenceNumber?: number | null;
  certificateNumber?: string | null;
  certificateCode: string | null;
  certificateStatus: "Valid" | "Revoked" | string | null;
  issuedAt: string | null;
}

export interface AdminCourseCertificateEligibilityResponse {
  courseId: number | null;
  courseTitle: string;
  courseLevel: string;
  certificateEnabled: boolean;
  minCompletionPercent: number;
  requireFinalQuizPass: boolean;
  hasActiveQuizzes: boolean;
  totalCountedLessons: number;
  nextCertificateSequenceNumber?: number;
  nextCertificateNumber?: string;
  students: AdminCourseStudentEligibilityItem[];
}

export interface AdminIssueCertificateRequest {
  userId: number;
  courseId: number;
  overrideEligibility?: boolean;
}
