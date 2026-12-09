"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseForm } from "@/components/CourseForm";
import { parseApiError } from "@/lib/format";
import { courseService } from "@/services";
import type { AdminCourseDetailResponse, AdminUpsertCourseRequest } from "@/types";

export default function AdminEditCoursePage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = Number(params?.courseId);

  const [course, setCourse] = useState<AdminCourseDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!courseId || Number.isNaN(courseId)) {
      setError("Mã khóa học không hợp lệ.");
      setLoading(false);
      return;
    }

    let mounted = true;
    async function load() {
      try {
        const data = await courseService.getAdminCourseDetail(courseId);
        if (mounted) setCourse(data);
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải thông tin khóa học.").message);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [courseId]);

  async function handleUpdate(payload: AdminUpsertCourseRequest) {
    await courseService.updateCourse(courseId, payload);
    router.push("/admin/courses");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Chỉnh sửa khóa học #{Number.isNaN(courseId) ? "" : courseId}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cập nhật thông tin khóa học, ảnh đại diện, video giới thiệu hoặc trạng thái xuất bản.
          </p>
        </div>
        <div className="flex gap-2">
          {!Number.isNaN(courseId) && (
            <Link
              href={`/admin/courses/${courseId}/content`}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              Quản lý chương &amp; bài học
            </Link>
          )}
          <Link
            href="/admin/courses"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Danh sách khóa học
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="h-96 animate-pulse rounded-2xl bg-white" />
      ) : error || !course ? (
        <AlertMessage variant="error" message={error || "Không tìm thấy khóa học."} />
      ) : (
        <CourseForm
          mode="edit"
          initialData={course}
          onSubmit={handleUpdate}
          submitLabel="Lưu thay đổi"
        />
      )}
    </div>
  );
}
