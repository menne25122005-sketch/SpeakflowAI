import Link from "next/link";

export function Footer() {
  return (
    <footer className="liquid-glass-transparent mt-auto border-x-0 border-b-0 border-t border-slate-200/75 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2.5 px-4 py-3.5 text-sm text-slate-700 sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png?v=2"
            alt="English Lab AI"
            className="h-9 w-9 shrink-0 object-contain"
          />
          <p className="leading-snug">
            <span className="font-heading font-semibold text-slate-900">English Lab AI</span> — Nền tảng học
            tiếng Anh trực tuyến qua video, tích hợp AI hỗ trợ kiểm tra và đánh giá.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-4 text-xs text-slate-700">
          <Link href="/courses" className="transition-colors hover:text-blue-700">
            Danh mục khóa học
          </Link>
          <Link href="/support" className="transition-colors hover:text-blue-700">
            Trung tâm Trợ giúp
          </Link>
          <Link href="/login" className="transition-colors hover:text-blue-700">
            Đăng nhập
          </Link>
          <span>© 2026 English Lab AI</span>
        </div>
      </div>
    </footer>
  );
}
