"use client";

import Link from "next/link";
import { AdminPageHeader } from "@/components/admin";
import { CourseCreateWizard } from "@/components/admin/CourseCreateWizard";

export default function AdminCreateCoursePage() {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Tạo khóa học mới"
        description="Hoàn thiện khóa học theo 3 bước: Thông tin cơ bản, Xây dựng nội dung chương/bài học và Kiểm tra xuất bản."
        actions={
          <Link
            href="/admin/courses"
            className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            ← Danh sách khóa học
          </Link>
        }
      />

      <CourseCreateWizard />
    </div>
  );
}
