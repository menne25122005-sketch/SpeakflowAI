"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  COURSE_LEVELS,
  formatCurrencyVnd,
  formatTotalDurationLabel,
  parseApiError,
} from "@/lib/format";
import { courseService } from "@/services";
import type { PublicCourseCardResponse } from "@/types";

const PROGRAM_QUICK_FILTERS: { label: string; levelValue: string }[] = [
  { label: "Tất cả", levelValue: "" },
  { label: "Giao tiếp", levelValue: "Communication" },
  { label: "Ôn TOEIC", levelValue: "TOEIC" },
  { label: "IELTS 5.5 – 7.5", levelValue: "IELTS" },
  { label: "Cơ bản", levelValue: "Beginner" },
  { label: "Trung cấp", levelValue: "Intermediate" },
  { label: "Nâng cao", levelValue: "Advanced" },
];

export default function CoursesPage() {
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [courses, setCourses] = useState<PublicCourseCardResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async (qSearch: string, qLevel: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await courseService.getPublicCatalog({
        search: qSearch.trim() || undefined,
        level: qLevel || undefined,
      });
      setCourses(data.courses);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh mục khóa học.").message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog("", "");
  }, [loadCatalog]);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    void loadCatalog(search, level);
  }

  function handleReset() {
    setSearch("");
    setLevel("");
    void loadCatalog("", "");
  }

  function handleSelectProgramChip(levelValue: string) {
    setLevel(levelValue);
    void loadCatalog(search, levelValue);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Danh mục khóa học tiếng Anh</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tìm kiếm khóa học theo chương trình, mục tiêu học và trình độ; xem trước video giới thiệu và bài học mẫu miễn phí.
        </p>
      </div>

      {/* Quick Filter Chips: Chương trình / Mục tiêu học */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold text-slate-500">Chương trình / Mục tiêu:</span>
        {PROGRAM_QUICK_FILTERS.map((chip) => {
          const active = level === chip.levelValue;
          return (
            <button
              key={chip.label}
              type="button"
              onClick={() => handleSelectProgramChip(chip.levelValue)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-indigo-700 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs md:grid-cols-12"
      >
        <div className="md:col-span-6">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Từ khóa</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên khóa học, kỹ năng tiếng Anh..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div className="md:col-span-3">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Trình độ</label>
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          >
            <option value="">Tất cả trình độ</option>
            {COURSE_LEVELS.map((lv) => (
              <option key={lv} value={lv}>
                {lv}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2 md:col-span-3">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-800"
          >
            Tìm kiếm
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Đặt lại
          </button>
        </div>
      </form>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-800">Không tìm thấy khóa học phù hợp</p>
          <p className="mt-1 text-sm text-slate-500">
            Hãy thử thay đổi từ khóa tìm kiếm hoặc chọn trình độ khác.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <article
              key={course.courseId}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md"
            >
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="h-44 w-full object-cover"
                />
              ) : (
                <div className="flex h-44 w-full items-center justify-center bg-gradient-to-br from-indigo-100 to-slate-100 text-sm font-bold text-indigo-800">
                  SpeakFlow AI · {course.level}
                </div>
              )}
              <div className="flex flex-1 flex-col p-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    {course.level}
                  </span>
                  {course.isEnrolled && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      Đã đăng ký
                    </span>
                  )}
                </div>
                <h2 className="line-clamp-2 text-base font-bold text-slate-900">
                  <Link href={`/courses/${course.slug}`} className="hover:text-indigo-700">
                    {course.title}
                  </Link>
                </h2>
                <p className="mt-2 line-clamp-3 flex-1 text-sm text-slate-600">
                  {course.description || "Khóa học tiếng Anh trực tuyến với hệ thống video bài giảng và đánh giá."}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      {course.lessonCount} bài học · {formatTotalDurationLabel(course.totalDurationSeconds)}
                    </p>
                    <p className="text-base font-bold text-indigo-700">
                      {formatCurrencyVnd(course.price)}
                    </p>
                  </div>
                  <Link
                    href={`/courses/${course.slug}`}
                    className="rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-800"
                  >
                    {course.isEnrolled ? "Vào học" : "Xem chi tiết"}
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
