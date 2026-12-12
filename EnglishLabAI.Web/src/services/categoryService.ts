import type {
  AdminCategoryDetailListResponse,
  AdminCategoryListResponse,
  CategoryDetailItemResponse,
  CategoryItemResponse,
  CategoryWithDetailsResponse,
  SaveCategoryDetailRequest,
  SaveCategoryRequest,
} from "@/types";
import { apiClient, buildQueryString } from "./apiClient";

export interface AdminCategoryFilterParams {
  search?: string;
  isActive?: boolean;
}

export const categoryService = {
  getPublicDetailsByCode(code: string): Promise<CategoryDetailItemResponse[]> {
    return apiClient.get<CategoryDetailItemResponse[]>(
      `/api/v1/categories/${encodeURIComponent(code)}/details`,
      { suppressUnauthorizedEvent: true },
    );
  },

  getCategories(params?: AdminCategoryFilterParams): Promise<AdminCategoryListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminCategoryListResponse>(`/api/v1/admin/categories${qs}`);
  },

  getCategoryById(categoryId: number): Promise<CategoryWithDetailsResponse> {
    return apiClient.get<CategoryWithDetailsResponse>(`/api/v1/admin/categories/${categoryId}`);
  },

  createCategory(request: SaveCategoryRequest): Promise<CategoryItemResponse> {
    return apiClient.post<CategoryItemResponse>("/api/v1/admin/categories", request);
  },

  updateCategory(categoryId: number, request: SaveCategoryRequest): Promise<CategoryItemResponse> {
    return apiClient.put<CategoryItemResponse>(`/api/v1/admin/categories/${categoryId}`, request);
  },

  toggleCategoryStatus(categoryId: number, isActive?: boolean): Promise<CategoryItemResponse> {
    return apiClient.patch<CategoryItemResponse>(
      `/api/v1/admin/categories/${categoryId}/toggle-status`,
      { isActive: isActive ?? null },
    );
  },

  deleteCategory(categoryId: number): Promise<void> {
    return apiClient.delete<void>(`/api/v1/admin/categories/${categoryId}`);
  },

  getCategoryDetails(
    categoryId: number,
    params?: AdminCategoryFilterParams,
  ): Promise<AdminCategoryDetailListResponse> {
    const qs = buildQueryString(params ? { ...params } : undefined);
    return apiClient.get<AdminCategoryDetailListResponse>(
      `/api/v1/admin/categories/${categoryId}/details${qs}`,
    );
  },

  createCategoryDetail(
    categoryId: number,
    request: SaveCategoryDetailRequest,
  ): Promise<CategoryDetailItemResponse> {
    return apiClient.post<CategoryDetailItemResponse>(
      `/api/v1/admin/categories/${categoryId}/details`,
      request,
    );
  },

  updateCategoryDetail(
    categoryId: number,
    detailId: number,
    request: SaveCategoryDetailRequest,
  ): Promise<CategoryDetailItemResponse> {
    return apiClient.put<CategoryDetailItemResponse>(
      `/api/v1/admin/categories/${categoryId}/details/${detailId}`,
      request,
    );
  },

  toggleCategoryDetailStatus(
    categoryId: number,
    detailId: number,
    isActive?: boolean,
  ): Promise<CategoryDetailItemResponse> {
    return apiClient.patch<CategoryDetailItemResponse>(
      `/api/v1/admin/categories/${categoryId}/details/${detailId}/toggle-status`,
      { isActive: isActive ?? null },
    );
  },

  deleteCategoryDetail(categoryId: number, detailId: number): Promise<void> {
    return apiClient.delete<void>(`/api/v1/admin/categories/${categoryId}/details/${detailId}`);
  },
};
