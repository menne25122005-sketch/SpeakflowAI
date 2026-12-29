import type {
  AdminChangeCourseStatusRequest,
  AdminCloneCourseResponse,
  AdminCourseCertificateConfigResponse,
  AdminCourseAnnouncementItem,
  AdminCourseContentResponse,
  AdminCourseDetailResponse,
  AdminCourseEnrollmentListResponse,
  AdminCourseListItemResponse,
  AdminCourseListQuery,
  AdminCreateCourseAnnouncementRequest,
  AdminCreateResourceRequest,
  AdminCreateResourceResponse,
  AdminLessonDetailResponse,
  AdminResendEnrollmentEmailResponse,
  AdminSectionDetailResponse,
  AdminSendCourseAnnouncementResponse,
  AdminUpdateCourseCertificateConfigRequest,
  AdminUpdateEnrollmentStatusRequest,
  AdminUpdateEnrollmentStatusResponse,
  AdminUploadCertificateTemplateResponse,
  AdminUpsertCourseRequest,
  AdminUpsertLessonRequest,
  AdminUpsertSectionRequest,
  CourseCatalogResponse,
  CourseGradeFilter,
  CourseProgressFilter,
  EnrollmentStatus,
  PublicCourseCatalogQuery,
  PublicCourseDetailResponse,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

const PUBLIC_COURSES_BASE = "/api/v1/courses";
const ADMIN_COURSES_BASE = "/api/v1/admin/courses";

function appendOptional(formData: FormData, key: string, value: string | number | boolean | null | undefined): void {
  if (value !== undefined && value !== null) {
    formData.append(key, String(value));
  }
}

function toCourseFormData(payload: AdminUpsertCourseRequest): FormData {
  const formData = new FormData();
  formData.append("Title", payload.title);
  appendOptional(formData, "Slug", payload.slug);
  appendOptional(formData, "Description", payload.description);
  appendOptional(formData, "Objectives", payload.objectives);
  formData.append("Level", payload.level);
  appendOptional(formData, "ProgramDetailId", payload.programDetailId);
  formData.append("Price", String(payload.price));
  appendOptional(formData, "ThumbnailUrl", payload.thumbnailUrl);
  if (payload.thumbnailFile) {
    formData.append("ThumbnailFile", payload.thumbnailFile);
  }
  appendOptional(formData, "PreviewVideoType", payload.previewVideoType);
  appendOptional(formData, "PreviewVideoUrl", payload.previewVideoUrl);
  if (payload.previewVideoFile) {
    formData.append("PreviewVideoFile", payload.previewVideoFile);
  }
  formData.append("Status", payload.status);
  return formData;
}

function toLessonFormData(payload: AdminUpsertLessonRequest): FormData {
  const formData = new FormData();
  formData.append("SectionId", String(payload.sectionId));
  formData.append("Title", payload.title);
  appendOptional(formData, "Description", payload.description);
  appendOptional(formData, "Objectives", payload.objectives);
  appendOptional(formData, "TranscriptText", payload.transcriptText);
  formData.append("VideoSourceType", payload.videoSourceType);
  appendOptional(formData, "VideoUrl", payload.videoUrl);
  if (payload.videoFile) {
    formData.append("VideoFile", payload.videoFile);
  }
  formData.append("DurationSeconds", String(payload.durationSeconds));
  formData.append("SortOrder", String(payload.sortOrder));
  formData.append("IsPreview", String(payload.isPreview));
  formData.append("IsCountedForProgress", String(payload.isCountedForProgress));
  formData.append("IsActive", String(payload.isActive));
  return formData;
}

function toResourceFormData(payload: AdminCreateResourceRequest): FormData {
  const formData = new FormData();
  formData.append("FileName", payload.fileName);
  formData.append("ResourceType", payload.resourceType);
  appendOptional(formData, "ExternalUrl", payload.externalUrl);
  if (payload.resourceFile) {
    formData.append("ResourceFile", payload.resourceFile);
  }
  return formData;
}

export const courseService = {
  // ==========================================================================
  // PUBLIC CATALOG & COURSE DETAIL (CoursesController)
  // ==========================================================================

  getPublicCatalog(query?: PublicCourseCatalogQuery): Promise<CourseCatalogResponse> {
    const qs = buildQueryString({
      search: query?.search,
      level: query?.level,
      programDetailId: query?.programDetailId,
    });
    return apiClient.get<CourseCatalogResponse>(`${PUBLIC_COURSES_BASE}${qs}`);
  },

  getPublicCourseDetail(slugOrId: string | number): Promise<PublicCourseDetailResponse> {
    return apiClient.get<PublicCourseDetailResponse>(
      `${PUBLIC_COURSES_BASE}/${encodeURIComponent(String(slugOrId))}`,
    );
  },

  // ==========================================================================
  // ADMIN COURSES, SECTIONS, LESSONS, RESOURCES (AdminCoursesController)
  // ==========================================================================

  getAdminCourses(query?: AdminCourseListQuery): Promise<AdminCourseListItemResponse[]> {
    const qs = buildQueryString({
      search: query?.search,
      statusFilter: query?.statusFilter,
      levelFilter: query?.levelFilter,
      programDetailId: query?.programDetailId,
    });
    return apiClient.get<AdminCourseListItemResponse[]>(`${ADMIN_COURSES_BASE}${qs}`);
  },

  getAdminCourseDetail(courseId: number): Promise<AdminCourseDetailResponse> {
    return apiClient.get<AdminCourseDetailResponse>(`${ADMIN_COURSES_BASE}/${courseId}`);
  },

  getCourseCertificateConfig(courseId: number): Promise<AdminCourseCertificateConfigResponse> {
    return apiClient.get<AdminCourseCertificateConfigResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/certificate-config`,
    );
  },

  updateCourseCertificateConfig(
    courseId: number,
    payload: AdminUpdateCourseCertificateConfigRequest,
  ): Promise<AdminCourseCertificateConfigResponse> {
    return apiClient.put<AdminCourseCertificateConfigResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/certificate-config`,
      payload,
    );
  },

  uploadCourseCertificateTemplate(
    courseId: number,
    file: File,
  ): Promise<AdminUploadCertificateTemplateResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient.post<AdminUploadCertificateTemplateResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/certificate-template`,
      formData,
    );
  },

  resetCourseCertificateTemplateText(
    courseId: number,
  ): Promise<AdminCourseCertificateConfigResponse> {
    return apiClient.post<AdminCourseCertificateConfigResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/certificate-config/reset-text`,
      {},
    );
  },

  createCourse(payload: AdminUpsertCourseRequest): Promise<AdminCourseDetailResponse> {
    return apiClient.post<AdminCourseDetailResponse>(ADMIN_COURSES_BASE, toCourseFormData(payload));
  },

  updateCourse(courseId: number, payload: AdminUpsertCourseRequest): Promise<AdminCourseDetailResponse> {
    return apiClient.put<AdminCourseDetailResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}`,
      toCourseFormData(payload),
    );
  },

  changeCourseStatus(
    courseId: number,
    payload: AdminChangeCourseStatusRequest,
  ): Promise<AdminCourseDetailResponse> {
    return apiClient.patch<AdminCourseDetailResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/status`,
      payload,
    );
  },

  deleteCourse(courseId: number): Promise<void> {
    return apiClient.delete<void>(`${ADMIN_COURSES_BASE}/${courseId}`);
  },

  cloneCourse(courseId: number | string): Promise<AdminCloneCourseResponse> {
    return apiClient.post<AdminCloneCourseResponse>(
      `${ADMIN_COURSES_BASE}/${encodeURIComponent(String(courseId))}/clone`,
      {},
    );
  },

  getCourseContent(courseId: number): Promise<AdminCourseContentResponse> {
    return apiClient.get<AdminCourseContentResponse>(`${ADMIN_COURSES_BASE}/${courseId}/content`);
  },

  getSection(sectionId: number): Promise<AdminSectionDetailResponse> {
    return apiClient.get<AdminSectionDetailResponse>(`${ADMIN_COURSES_BASE}/sections/${sectionId}`);
  },

  createSection(
    courseId: number,
    payload: AdminUpsertSectionRequest,
  ): Promise<AdminSectionDetailResponse> {
    return apiClient.post<AdminSectionDetailResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/sections`,
      payload,
    );
  },

  updateSection(
    sectionId: number,
    payload: AdminUpsertSectionRequest,
  ): Promise<AdminSectionDetailResponse> {
    return apiClient.put<AdminSectionDetailResponse>(
      `${ADMIN_COURSES_BASE}/sections/${sectionId}`,
      payload,
    );
  },

  deleteSection(sectionId: number): Promise<void> {
    return apiClient.delete<void>(`${ADMIN_COURSES_BASE}/sections/${sectionId}`);
  },

  getLesson(lessonId: number): Promise<AdminLessonDetailResponse> {
    return apiClient.get<AdminLessonDetailResponse>(`${ADMIN_COURSES_BASE}/lessons/${lessonId}`);
  },

  createLesson(payload: AdminUpsertLessonRequest): Promise<AdminLessonDetailResponse> {
    return apiClient.post<AdminLessonDetailResponse>(
      `${ADMIN_COURSES_BASE}/lessons`,
      toLessonFormData(payload),
    );
  },

  updateLesson(lessonId: number, payload: AdminUpsertLessonRequest): Promise<AdminLessonDetailResponse> {
    return apiClient.put<AdminLessonDetailResponse>(
      `${ADMIN_COURSES_BASE}/lessons/${lessonId}`,
      toLessonFormData(payload),
    );
  },

  deleteLesson(lessonId: number): Promise<void> {
    return apiClient.delete<void>(`${ADMIN_COURSES_BASE}/lessons/${lessonId}`);
  },

  addLessonResource(
    lessonId: number,
    payload: AdminCreateResourceRequest,
  ): Promise<AdminCreateResourceResponse> {
    return apiClient.post<AdminCreateResourceResponse>(
      `${ADMIN_COURSES_BASE}/lessons/${lessonId}/resources`,
      toResourceFormData(payload),
    );
  },

  deleteLessonResource(resourceId: number): Promise<void> {
    return apiClient.delete<void>(`${ADMIN_COURSES_BASE}/resources/${resourceId}`);
  },

  getCourseEnrollments(
    courseId: number,
    params?: {
      status?: EnrollmentStatus | "";
      progressFilter?: CourseProgressFilter | "";
      gradeFilter?: CourseGradeFilter | "";
      search?: string;
      page?: number;
      pageSize?: number;
    },
  ): Promise<AdminCourseEnrollmentListResponse> {
    const query = buildQueryString({
      status: params?.status || undefined,
      progressFilter: params?.progressFilter || undefined,
      gradeFilter: params?.gradeFilter || undefined,
      search: params?.search?.trim() || undefined,
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 15,
    });
    return apiClient.get<AdminCourseEnrollmentListResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/enrollments${query}`,
    );
  },

  updateEnrollmentStatus(
    enrollmentId: number,
    payload: AdminUpdateEnrollmentStatusRequest,
  ): Promise<AdminUpdateEnrollmentStatusResponse> {
    return apiClient.patch<AdminUpdateEnrollmentStatusResponse>(
      `/api/v1/admin/enrollments/${enrollmentId}/status`,
      payload,
    );
  },

  resendEnrollmentEmail(enrollmentId: number): Promise<AdminResendEnrollmentEmailResponse> {
    return apiClient.post<AdminResendEnrollmentEmailResponse>(
      `/api/v1/admin/enrollments/${enrollmentId}/resend-email`,
      {},
    );
  },

  getCourseAnnouncements(courseId: number): Promise<AdminCourseAnnouncementItem[]> {
    return apiClient.get<AdminCourseAnnouncementItem[]>(
      `${ADMIN_COURSES_BASE}/${courseId}/announcements`,
    );
  },

  sendCourseAnnouncement(
    courseId: number,
    payload: AdminCreateCourseAnnouncementRequest,
  ): Promise<AdminSendCourseAnnouncementResponse> {
    return apiClient.post<AdminSendCourseAnnouncementResponse>(
      `${ADMIN_COURSES_BASE}/${courseId}/announcements`,
      payload,
    );
  },
};
