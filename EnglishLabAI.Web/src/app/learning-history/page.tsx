"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AdminPagination } from "@/components/admin";
import {
  formatDateTime,
  formatDuration,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { learningService } from "@/services";
import type { LearningHistoryItemResponse } from "@/types";

const PAGE_SIZE = 10;

function LearningHistoryContent() {
  const [items, setItems] = useState<LearningHistoryItemResponse[]>([]);
  const [page, setPage] = useState(1);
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

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return items.slice(start, start + PAGE_SIZE);
  }, [items, safePage]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Lịch sử học tập
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Các bài học bạn đã mở và tiến độ ghi nhận gần đây nhất.
          </p>
        </div>
        <Link
          href="/my-courses"
          className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-white/75 px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:w-auto"
        >
          Khóa học của tôi
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="liquid-glass h-64 animate-pulse rounded-lg" />
      ) : items.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-14 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            Chưa có lịch sử học tập
          </p>
          <p className="mt-1 text-sm text-slate-700">
            Khi bạn mở và học bài trong mục Khóa học của tôi, hệ thống sẽ tự động ghi nhận tại đây.
          </p>
        </div>
      ) : (
        <div className="liquid-glass overflow-hidden rounded-lg">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/75 text-sm">
              <thead className="bg-white/45 text-left text-xs font-semibold tracking-wide text-slate-700 uppercase">
                <tr>
                  <th className="min-w-[220px] px-4 py-3">Bài học / Khóa học</th>
                  <th className="whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                  <th className="whitespace-nowrap px-4 py-3 text-center">Tiến độ</th>
                  <th className="whitespace-nowrap px-4 py-3 text-center">Vị trí dừng</th>
                  <th className="whitespace-nowrap px-4 py-3">Cập nhật gần nhất</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {pagedItems.map((item) => (
                  <tr key={`${item.courseId}-${item.lessonId}`} className="transition-colors hover:bg-white/40">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{item.lessonTitle}</p>
                      <p className="text-xs text-slate-700">{item.courseTitle}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          item.status === "Completed"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-100 text-amber-800"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.status === "Completed" ? "bg-emerald-500" : "bg-amber-700"
                          }`}
                        />
                        {getProgressStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center font-semibold text-blue-700 tabular-nums">
                      {item.progressPercent}%
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center text-xs text-slate-700 tabular-nums">
                      {formatDuration(item.lastPositionSeconds)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700">
                      {formatDateTime(item.updatedAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <Link
                        href={`/learn/${item.courseId}/${item.lessonId}`}
                        className="inline-flex h-9 items-center justify-center rounded-md border border-blue-700/30 bg-blue-50/80 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8"
                      >
                        Học tiếp
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AdminPagination
            page={safePage}
            totalPages={totalPages}
            totalItems={items.length}
            itemLabel="bài học"
            onPageChange={setPage}
          />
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
