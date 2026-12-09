import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-slate-600 sm:flex-row sm:px-6 lg:px-8">
        <div>
          <span className="font-semibold text-indigo-950">SpeakFlow AI</span> — Nền tảng quản lý học tập
          trực tuyến và phân phối khóa học tiếng Anh qua video, ứng dụng AI hỗ trợ kiểm tra đánh giá.
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <Link href="/courses" className="hover:text-indigo-700">
            Danh mục khóa học
          </Link>
          <Link href="/login" className="hover:text-indigo-700">
            Đăng nhập
          </Link>
          <span>© 2026 SpeakFlow AI</span>
        </div>
      </div>
    </footer>
  );
}
