"use client";

import Link from "next/link";
import { AdminPageHeader } from "@/components/admin";
import { QuizCreateWizard } from "@/components/admin/QuizCreateWizard";

export default function AdminCreateQuizPage() {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Tạo bài kiểm tra mới"
        description="Xây dựng bài kiểm tra trắc nghiệm qua 3 bước: Thông tin đề thi, Chọn câu hỏi từ ngân hàng chính thức và Kiểm tra xuất bản."
        actions={
          <Link
            href="/admin/quizzes"
            className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            ← Danh sách bài kiểm tra
          </Link>
        }
      />

      <QuizCreateWizard />
    </div>
  );
}
