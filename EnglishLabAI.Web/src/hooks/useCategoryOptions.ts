"use client";

import { useEffect, useMemo, useState } from "react";
import { categoryService } from "@/services";
import type { CategoryDetailItemResponse } from "@/types";

export interface CategorySelectOption {
  value: string;
  label: string;
  code?: string;
  detailId?: number;
}

export const DEFAULT_COURSE_LEVEL_OPTIONS: CategorySelectOption[] = [
  { value: "Beginner", label: "Cơ bản (Beginner)" },
  { value: "Intermediate", label: "Trung cấp (Intermediate)" },
  { value: "Advanced", label: "Nâng cao (Advanced)" },
];

export const DEFAULT_QUESTION_TOPIC_OPTIONS: CategorySelectOption[] = [
  { value: "Vocabulary", label: "Từ vựng (Vocabulary)" },
  { value: "Grammar", label: "Ngữ pháp (Grammar)" },
  { value: "Reading", label: "Đọc hiểu (Reading)" },
];

export const DEFAULT_QUESTION_DIFFICULTY_OPTIONS: CategorySelectOption[] = [
  { value: "Easy", label: "Dễ (Easy)" },
  { value: "Medium", label: "Trung bình (Medium)" },
  { value: "Hard", label: "Khó (Hard)" },
];

export function useCategoryOptions(
  categoryCode: string,
  fallbackOptions: CategorySelectOption[] = [],
) {
  const [items, setItems] = useState<CategoryDetailItemResponse[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    categoryService
      .getPublicDetailsByCode(categoryCode)
      .then((res) => {
        if (active) setItems(res);
      })
      .catch(() => {
        // Dùng danh sách mặc định nếu API tạm thời chưa sẵn sàng
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [categoryCode]);

  const options = useMemo<CategorySelectOption[]>(() => {
    if (items.length === 0) {
      return fallbackOptions;
    }
    return items.map((item) => ({
      value: item.value?.trim() || item.code,
      label: item.name,
      code: item.code,
      detailId: item.categoryDetailId,
    }));
  }, [items, fallbackOptions]);

  return { options, items, loading };
}

export function mergeCurrentOption(
  options: CategorySelectOption[],
  currentValue?: string | null,
): CategorySelectOption[] {
  const trimmed = currentValue?.trim();
  if (!trimmed) return options;
  if (options.some((opt) => opt.value === trimmed)) return options;
  return [...options, { value: trimmed, label: trimmed }];
}
