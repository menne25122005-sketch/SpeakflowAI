import type {
  AdminCertificateListResponse,
  AdminCourseCertificateEligibilityResponse,
  AdminIssueCertificateRequest,
  CertificateItemResponse,
  ClaimCertificateResponse,
  MyCertificatesDashboardResponse,
  StudentCourseCertificateEligibilityResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminCertificatesFilterParams {
  programDetailId?: number;
  courseId?: number;
  status?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export const certificateService = {
  getMyCertificates(): Promise<MyCertificatesDashboardResponse> {
    return apiClient.get<MyCertificatesDashboardResponse>("/api/v1/certificates/my");
  },

  getMyCourseEligibility(courseId: number): Promise<StudentCourseCertificateEligibilityResponse> {
    return apiClient.get<StudentCourseCertificateEligibilityResponse>(
      `/api/v1/certificates/eligibility/${courseId}`,
    );
  },

  getCertificateByCode(certificateCode: string): Promise<CertificateItemResponse> {
    return apiClient.get<CertificateItemResponse>(
      `/api/v1/certificates/${encodeURIComponent(certificateCode)}`,
      { suppressUnauthorizedEvent: true },
    );
  },

  claimCertificate(courseId: number): Promise<ClaimCertificateResponse> {
    return apiClient.post<ClaimCertificateResponse>(`/api/v1/certificates/claim/${courseId}`, {});
  },

  getAdminCertificates(
    params?: AdminCertificatesFilterParams,
  ): Promise<AdminCertificateListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminCertificateListResponse>(`/api/v1/admin/certificates${qs}`);
  },

  getCourseEligibility(params?: {
    courseId?: number;
    programDetailId?: number;
    search?: string;
  }): Promise<AdminCourseCertificateEligibilityResponse> {
    const qs = buildQueryString({
      courseId: params?.courseId && params.courseId > 0 ? params.courseId : undefined,
      programDetailId:
        params?.programDetailId !== undefined && !Number.isNaN(params.programDetailId)
          ? params.programDetailId
          : undefined,
      search: params?.search?.trim() || undefined,
    });
    return apiClient.get<AdminCourseCertificateEligibilityResponse>(
      `/api/v1/admin/certificates/course-eligibility${qs}`,
    );
  },

  issueCertificateByAdmin(
    request: AdminIssueCertificateRequest,
  ): Promise<CertificateItemResponse> {
    return apiClient.post<CertificateItemResponse>("/api/v1/admin/certificates/issue", request);
  },

  changeCertificateStatus(
    certificateId: number,
    status: "Valid" | "Revoked",
    revokeReason?: string | null,
  ): Promise<CertificateItemResponse> {
    return apiClient.patch<CertificateItemResponse>(
      `/api/v1/admin/certificates/${certificateId}/status`,
      {
        status,
        revokeReason: status === "Revoked" ? (revokeReason?.trim() || null) : null,
      },
    );
  },
};
