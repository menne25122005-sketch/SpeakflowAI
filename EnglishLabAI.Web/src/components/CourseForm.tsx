"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  DEFAULT_COURSE_LEVEL_OPTIONS,
  mergeCurrentOption,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { parseApiError } from "@/lib/format";
import { categoryService } from "@/services";
import type {
  AdminCourseDetailResponse,
  AdminUpsertCourseRequest,
  CategoryDetailItemResponse,
  CourseStatus,
  VideoSourceType,
} from "@/types";

interface CourseFormProps {
  mode: "create" | "edit";
  initialData?: AdminCourseDetailResponse;
  onSubmit: (payload: AdminUpsertCourseRequest) => Promise<void>;
  submitLabel: string;
}

export function CourseForm({ mode, initialData, onSubmit, submitLabel }: CourseFormProps) {
  const [title, setTitle] = useState(initialData?.title ?? "");
  const [slug, setSlug] = useState(initialData?.slug ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [objectives, setObjectives] = useState(initialData?.objectives ?? "");
  const [level, setLevel] = useState(initialData?.level ?? "Beginner");
  const { options: rawLevelOptions } = useCategoryOptions(
    "COURSE_LEVEL",
    DEFAULT_COURSE_LEVEL_OPTIONS,
  );
  const levelOptions = mergeCurrentOption(rawLevelOptions, level);
  const [programDetailId, setProgramDetailId] = useState<string>(
    initialData?.programDetailId ? String(initialData.programDetailId) : "",
  );
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [price, setPrice] = useState(String(initialData?.price ?? 0));
  const [status, setStatus] = useState<CourseStatus>(initialData?.status ?? "Draft");
  const [thumbnailUrl] = useState(initialData?.thumbnailUrl ?? "");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [previewVideoType, setPreviewVideoType] = useState<VideoSourceType | "">(
    initialData?.previewVideoType ?? "",
  );
  const [previewVideoUrl, setPreviewVideoUrl] = useState(initialData?.previewVideoUrl ?? "");
  const [previewVideoFile, setPreviewVideoFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; details: string[] } | null>(null);

  useEffect(() => {
    let active = true;
    categoryService
      .getPublicDetailsByCode("COURSE_PROGRAM")
      .then((items) => {
        if (active) setPrograms(items);
      })
      .catch(() => {
        // Giữ nguyên danh sách rỗng nếu chưa có danh mục chương trình học
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorInfo(null);

    try {
      await onSubmit({
        title: title.trim(),
        slug: slug.trim() || null,
        description: description.trim() || null,
        objectives: objectives.trim() || null,
        level,
        programDetailId: programDetailId ? Number(programDetailId) : null,
        price: Number(price) || 0,
        thumbnailUrl: thumbnailUrl || null,
        thumbnailFile,
        previewVideoType: previewVideoType || null,
        previewVideoUrl: previewVideoType === "Upload" ? null : previewVideoUrl.trim() || null,
        previewVideoFile: previewVideoType === "Upload" ? previewVideoFile : null,
        status,
      });
    } catch (err) {
      setErrorInfo(parseApiError(err, "Không thể lưu thông tin khóa học."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 liquid-glass rounded-lg p-5 sm:p-6"
    >
      {errorInfo && (
        <AlertMessage
          variant="error"
          message={errorInfo.message}
          details={errorInfo.details}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên khóa học *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Tiếng Anh Giao Tiếp Thực Chiến A1-A2"
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Đường dẫn (Slug) — để trống hệ thống sẽ tự tạo
            </label>
            <input
              type="text"
              maxLength={220}
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="tieng-anh-giao-tiep-thuc-chien"
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Mô tả chi tiết</label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Giới thiệu tổng quan về khóa học..."
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mục tiêu khóa học (mỗi mục tiêu một dòng)
            </label>
            <textarea
              rows={3}
              value={objectives}
              onChange={(e) => setObjectives(e.target.value)}
              placeholder="Nắm vững phát âm chuẩn IPA&#10;Tự tin giao tiếp tình huống công sở"
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Chương trình học
            </label>
            <select
              value={programDetailId}
              onChange={(e) => setProgramDetailId(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3 text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              <option value="">-- Chưa gắn chương trình học --</option>
              {programs.map((prog) => (
                <option key={prog.categoryDetailId} value={prog.categoryDetailId}>
                  {prog.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-700">
              Quản lý chương trình học (Ôn TOEIC, IELTS 5.5 – 7.5...) tại mục{" "}
              <Link href="/admin/programs" className="font-medium text-blue-700 hover:underline">
                Quản lý chương trình học
              </Link>
              .
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Trình độ *</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3 text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            >
              {levelOptions.map((lv) => (
                <option key={lv.value} value={lv.value}>
                  {lv.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Giá bán (VNĐ) *
            </label>
            <input
              type="number"
              min={0}
              max={100000000}
              step={1000}
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Trạng thái hiển thị *
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CourseStatus)}
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-700"
            >
              <option value="Draft">Bản nháp (Draft)</option>
              {mode === "edit" && <option value="Published">Xuất bản (Published)</option>}
              <option value="Hidden">Đã ẩn (Hidden)</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Khóa học chỉ xuất bản được khi có ít nhất 1 bài học hoạt động tính vào tiến độ.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Ảnh đại diện (.jpg, .png, .webp ≤ 5 MB)
            </label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
            />
            {thumbnailUrl && !thumbnailFile && (
              <div className="mt-2">
                <img
                  src={thumbnailUrl}
                  alt="Ảnh hiện tại"
                  className="h-24 w-full rounded-lg border border-slate-200 object-cover"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Preview Video Section */}
      <div className="border-t border-slate-200 pt-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900">
          Video giới thiệu khóa học (Preview — tùy chọn)
        </h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Loại video</label>
            <select
              value={previewVideoType}
              onChange={(e) => setPreviewVideoType(e.target.value as VideoSourceType | "")}
              className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-700"
            >
              <option value="">-- Không sử dụng --</option>
              <option value="YouTube">Link YouTube</option>
              <option value="ExternalUrl">URL MP4 trực tiếp</option>
              <option value="Upload">Tải lên MP4 cục bộ (≤ 200 MB)</option>
            </select>
          </div>

          {previewVideoType === "Upload" ? (
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Chọn file video MP4 giới thiệu
              </label>
              <input
                type="file"
                accept=".mp4"
                onChange={(e) => setPreviewVideoFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
              />
              {initialData?.previewVideoType === "Upload" && initialData.previewVideoUrl && (
                <p className="mt-1 text-xs text-slate-500">
                  Video hiện tại: <code>{initialData.previewVideoUrl}</code>
                </p>
              )}
            </div>
          ) : previewVideoType ? (
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Đường dẫn video ({previewVideoType})
              </label>
              <input
                type="url"
                maxLength={500}
                value={previewVideoUrl}
                onChange={(e) => setPreviewVideoUrl(e.target.value)}
                placeholder={
                  previewVideoType === "YouTube"
                    ? "https://www.youtube.com/watch?v=..."
                    : "https://.../preview.mp4"
                }
                className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
              />
            </div>
          ) : null}
        </div>
      </div>

      {submitting && (thumbnailFile || previewVideoFile) && (
        <AlertMessage
          variant="info"
          message="Đang tải tệp lên máy chủ, vui lòng không đóng trình duyệt..."
        />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-800 disabled:opacity-60"
        >
          {submitting ? "Đang lưu..." : submitLabel}
        </button>
        <Link
          href="/admin/courses"
          className="rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Hủy
        </Link>
      </div>
    </form>
  );
}
