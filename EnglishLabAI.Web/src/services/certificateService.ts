import type {
  AdminCertificateListResponse,
  CertificateItemResponse,
  ClaimCertificateResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminCertificatesFilterParams {
  search?: string;
  status?: string;
}

export const certificateService = {
  getMyCertificates(): Promise<CertificateItemResponse[]> {
    return apiClient.get<CertificateItemResponse[]>("/api/v1/certificates/my");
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

  changeCertificateStatus(
    certificateId: number,
    status: "Valid" | "Revoked",
  ): Promise<CertificateItemResponse> {
    return apiClient.patch<CertificateItemResponse>(
      `/api/v1/admin/certificates/${certificateId}/status`,
      { status },
    );
  },
};
