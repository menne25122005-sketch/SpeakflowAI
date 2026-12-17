export interface CertificateItemResponse {
  certificateId: number;
  certificateCode: string;
  userId: number;
  studentName: string;
  studentEmail: string | null;
  courseId: number;
  courseTitle: string;
  certificateTitle: string;
  courseSlug: string;
  courseLevel: string;
  totalDurationSeconds: number;
  issuedAt: string;
  status: "Valid" | "Revoked" | string;
  revokeReason: string | null;
  certificateTemplateUrl: string | null;
  certificateSignerName: string;
  platformName: string;
  headingEn?: string;
  headingVi?: string;
  introText?: string;
  completionText?: string;
  signerName?: string;
  signerTitle?: string;
  showQrCode?: boolean;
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
  certificate: CertificateItemResponse | null;
}

export interface AdminCertificateListResponse {
  totalCertificates: number;
  validCertificates: number;
  totalIssued: number;
  validCount: number;
  revokedCount: number;
  topCourseTitle: string | null;
  topCourseCount: number;
  page: number;
  pageSize: number;
  totalFilteredCount: number;
  totalPages: number;
  certificates: CertificateItemResponse[];
}

export interface AdminCourseStudentEligibilityItem {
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
  certificateCode: string | null;
  certificateStatus: "Valid" | "Revoked" | string | null;
  issuedAt: string | null;
}

export interface AdminCourseCertificateEligibilityResponse {
  courseId: number;
  courseTitle: string;
  courseLevel: string;
  certificateEnabled: boolean;
  minCompletionPercent: number;
  requireFinalQuizPass: boolean;
  hasActiveQuizzes: boolean;
  totalCountedLessons: number;
  students: AdminCourseStudentEligibilityItem[];
}

export interface AdminIssueCertificateRequest {
  userId: number;
  courseId: number;
  overrideEligibility?: boolean;
}
