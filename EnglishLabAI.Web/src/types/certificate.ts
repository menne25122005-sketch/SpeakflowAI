export interface CertificateItemResponse {
  certificateId: number;
  certificateCode: string;
  userId: number;
  studentName: string;
  studentEmail: string | null;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseLevel: string;
  issuedAt: string;
  status: "Valid" | "Revoked" | string;
  platformName: string;
}

export interface ClaimCertificateResponse {
  issued: boolean;
  alreadyIssued: boolean;
  message: string;
  completedRequiredLessons: number;
  totalRequiredLessons: number;
  passedRequiredQuizzes: number;
  totalRequiredQuizzes: number;
  certificate: CertificateItemResponse | null;
}

export interface AdminCertificateListResponse {
  totalCertificates: number;
  validCertificates: number;
  certificates: CertificateItemResponse[];
}
