"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { parseApiError } from "@/lib/format";
import { ApiError, courseService } from "@/services";

export default function LearnCourseRedirectPage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = params?.courseId;
  const [error, setError] = useState<string | null>(null);
  const [redirectingToCourse, setRedirectingToCourse] = useState(false);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    let redirectTimer: number | null = null;

    void courseService
      .getPublicCourseDetail(courseId)
      .then((detail) => {
        if (cancelled) return;
        const allLessons = detail.sections.flatMap((s) => s.lessons);
        const firstAccessible = allLessons.find((l) => l.canAccess);
        const targetLessonId = detail.continueLessonId ?? firstAccessible?.lessonId;

        if (!detail.isEnrolled && !targetLessonId) {
          setError("Bạn chưa đăng ký khóa học này. Hệ thống đang chuyển về trang giới thiệu khóa học...");
          setRedirectingToCourse(true);
          redirectTimer = window.setTimeout(() => {
            if (!cancelled) router.replace(`/courses/${detail.slug || courseId}`);
          }, 1800);
          return;
        }

        if (!targetLessonId) {
          setError("Khóa học chưa có bài học khả dụng để mở.");
          return;
        }

        router.replace(`/learn/${detail.courseId}/${targetLessonId}`);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setError("Bạn chưa có quyền truy cập phòng học của khóa này. Đang chuyển về trang giới thiệu khóa học...");
          setRedirectingToCourse(true);
          redirectTimer = window.setTimeout(() => {
            if (!cancelled) router.replace(`/courses/${courseId}`);
          }, 1800);
          return;
        }
        setError(parseApiError(err, "Không thể mở khóa học này.").message);
      });

    return () => {
      cancelled = true;
      if (redirectTimer !== null) {
        window.clearTimeout(redirectTimer);
      }
    };
  }, [courseId, router]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-8">
        <AlertMessage variant={redirectingToCourse ? "warning" : "error"} message={error} />
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/my-courses"
            className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Khóa học của tôi
          </Link>
          <Link
            href={courseId ? `/courses/${courseId}` : "/courses"}
            className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Xem thông tin khóa học
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="liquid-glass mx-auto flex min-h-[45vh] max-w-2xl flex-col items-center justify-center rounded-lg px-6 py-12 text-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
      <p className="mt-3 text-sm font-medium text-slate-700">
        Đang mở đúng bài học gần nhất của bạn...
      </p>
    </div>
  );
}
