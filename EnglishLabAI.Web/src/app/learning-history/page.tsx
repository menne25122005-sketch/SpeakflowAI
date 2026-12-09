"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  formatDateTime,
  formatDuration,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { learningService } from "@/services";
import type { LearningHistoryItemResponse } from "@/types";

function LearningHistoryContent() {
  const [items, setItems] = useState<LearningHistoryItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const data = await learningService.getHistory();
        if (mounted) {
          setItems(data);
        }
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải lịch sử học tập.").message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lịch sử học tập</h1>
          <p className="mt-1 text-sm text-slate-600">
            Các bài học bạn đã mở và tiến độ ghi nhận gần đây nhất.
          </p>
        </div>
        <Link
          href="/my-courses"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Khóa học của tôi
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-800">Chưa có lịch sử học tập</p>
          <p className="mt-1 text-sm text-slate-500">
            Khi bạn mở và học bài trong mục Khóa học của tôi, hệ thống sẽ tự động ghi nhận tại đây.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Bài học / Khóa học</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                  <th className="px-4 py-3 text-center">Tiến độ</th>
                  <th className="px-4 py-3 text-center">Vị trí dừng</th>
                  <th className="px-4 py-3">Cập nhật gần nhất</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={`${item.courseId}-${item.lessonId}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{item.lessonTitle}</p>
                      <p className="text-xs text-slate-500">{item.courseTitle}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          item.status === "Completed"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {getProgressStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-indigo-700">
                      {item.progressPercent}%
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-slate-600">
                      {formatDuration(item.lastPositionSeconds)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDateTime(item.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/learn/${item.courseId}/${item.lessonId}`}
                        className="rounded-lg border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        Học tiếp
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LearningHistoryPage() {
  return (
    <ProtectedRoute>
      <LearningHistoryContent />
    </ProtectedRoute>
  );
}
