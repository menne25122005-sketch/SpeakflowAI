"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseForm } from "@/components/CourseForm";
import { AdminPageHeader, useAdminToast } from "@/components/admin";
import { parseApiError } from "@/lib/format";
import { courseService } from "@/services";
import type { AdminCourseDetailResponse, AdminUpsertCourseRequest } from "@/types";

export default function AdminEditCoursePage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const toast = useAdminToast();
  const courseId = Number(params?.courseId);
  const invalidCourseId = !courseId || Number.isNaN(courseId);

  const [course, setCourse] = useState<AdminCourseDetailResponse | null>(null);
  const [loading, setLoading] = useState(!invalidCourseId);
  const [error, setError] = useState<string | null>(
    invalidCourseId ? "Mã khóa học không hợp lệ." : null,
  );

  useEffect(() => {
    if (invalidCourseId) {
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
  }, [courseId, invalidCourseId]);

  async function handleUpdate(payload: AdminUpsertCourseRequest) {
    await courseService.updateCourse(courseId, payload);
    toast.success("Đã lưu thay đổi thông tin khóa học.");
    router.push("/admin/courses");
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`Chỉnh sửa khóa học #${Number.isNaN(courseId) ? "" : courseId}`}
        description="Cập nhật thông tin khóa học, ảnh đại diện, video giới thiệu hoặc trạng thái xuất bản."
        actions={
          <>
            {!Number.isNaN(courseId) && (
              <Link
                href={`/admin/courses/${courseId}/content`}
                className="inline-flex h-9 items-center rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                Quản lý chương &amp; bài học
              </Link>
            )}
            <Link
              href="/admin/courses"
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              ← Danh sách khóa học
            </Link>
          </>
        }
      />

      {loading ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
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
