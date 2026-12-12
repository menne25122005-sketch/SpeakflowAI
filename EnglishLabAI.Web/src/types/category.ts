export interface CategoryDetailItemResponse {
  categoryDetailId: number;
  categoryId: number;
  code: string;
  name: string;
  value?: string | null;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CategoryItemResponse {
  categoryId: number;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  detailCount: number;
  activeDetailCount: number;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CategoryWithDetailsResponse extends CategoryItemResponse {
  details: CategoryDetailItemResponse[];
}

export interface AdminCategoryListResponse {
  totalCategories: number;
  activeCategories: number;
  totalDetails: number;
  activeDetails: number;
  items: CategoryItemResponse[];
}

export interface AdminCategoryDetailListResponse {
  category: CategoryItemResponse;
  totalItems: number;
  items: CategoryDetailItemResponse[];
}

export interface SaveCategoryRequest {
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface SaveCategoryDetailRequest {
  code: string;
  name: string;
  value?: string | null;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
}
