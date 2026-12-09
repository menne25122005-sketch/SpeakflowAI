"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { parseApiError } from "@/lib/format";
import { courseService } from "@/services";

export default function LearnCourseRedirectPage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = params?.courseId;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!courseId) return;
    let mounted = true;
    async function resolveEntryLesson() {
      try {
        const detail = await courseService.getPublicCourseDetail(courseId);
        const firstAccessible = detail.sections
          .flatMap((s) => s.lessons)
          .find((l) => l.canAccess);
        const targetLessonId = detail.continueLessonId ?? firstAccessible?.lessonId;

        if (!targetLessonId) {
          if (mounted) {
            setError("Khóa học chưa có bài học khả dụng để mở.");
          }
          return;
        }
        router.replace(`/learn/${detail.courseId}/${targetLessonId}`);
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể mở khóa học này.").message);
        }
      }
    }
    void resolveEntryLesson();
    return () => {
      mounted = false;
    };
  }, [courseId, router]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-8">
        <AlertMessage variant="error" message={error} />
        <Link
          href="/my-courses"
          className="inline-block rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
        >
          ← Quay lại khóa học của tôi
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
      Đang chuyển đến bài học tiếp theo...
    </div>
  );
}
