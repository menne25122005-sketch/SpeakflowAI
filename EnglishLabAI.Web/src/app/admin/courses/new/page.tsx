"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CourseForm } from "@/components/CourseForm";
import { courseService } from "@/services";
import type { AdminUpsertCourseRequest } from "@/types";

export default function AdminCreateCoursePage() {
  const router = useRouter();

  async function handleCreate(payload: AdminUpsertCourseRequest) {
    const created = await courseService.createCourse(payload);
    router.push(`/admin/courses/${created.courseId}/content`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tạo khóa học mới</h1>
          <p className="mt-1 text-sm text-slate-600">
            Sau khi lưu khóa học ở trạng thái Nháp, hãy thêm chương và bài học trước khi xuất bản.
          </p>
        </div>
        <Link
          href="/admin/courses"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Danh sách khóa học
        </Link>
      </div>

      <CourseForm
        mode="create"
        onSubmit={handleCreate}
        submitLabel="Lưu & Tiếp tục thêm chương/bài học"
      />
    </div>
  );
}
