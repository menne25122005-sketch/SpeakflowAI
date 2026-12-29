import type { Metadata } from "next";
import Link from "next/link";
import { BrandMascot } from "@/components/BrandMascot";

export const metadata: Metadata = {
  title: "Về chúng tôi — English Lab AI",
  description:
    "Tìm hiểu sứ mệnh đào tạo tiếng Anh bài bản, phương pháp học video tích hợp AI chữa bài chuyên sâu và chứng chỉ xác thực QR của English Lab AI.",
};

const CORE_METRICS = [
  {
    value: "4 trụ cột",
    label: "AI chữa bài chuyên môn",
    note: "Chỉ rõ sai ở đâu, vì sao sai, quy tắc đúng & cách làm lần sau",
    tone: "text-blue-700",
  },
  {
    value: "100%",
    label: "Câu hỏi có kiểm duyệt",
    note: "Giảng viên rà soát chuyên môn trước khi đưa vào đề thi",
    tone: "text-emerald-600",
  },
  {
    value: "A4 + QR",
    label: "Chứng chỉ xác thực công khai",
    note: "Cấp số chứng chỉ tăng dần và mã QR tra cứu minh bạch",
    tone: "text-amber-700",
  },
  {
    value: "24/7",
    label: "Chủ động học & ôn luyện",
    note: "Tự động lưu vị trí video, lịch sử học tập và bài làm sai",
    tone: "text-slate-900",
  },
] as const;

const PILLARS = [
  {
    title: "Giáo trình video có mục tiêu đo lường được",
    description:
      "Mỗi khóa học được tổ chức mạch lạc theo Chương và Bài học kèm mục tiêu đầu ra, tài liệu PDF/DOCX đính kèm và cơ chế tự động lưu vị trí xem để bạn học tiếp mọi lúc mà không đứt mạch.",
  },
  {
    title: "Ngân hàng câu hỏi chuẩn hóa, không phụ thuộc AI mù quáng",
    description:
      "Google Gemini hỗ trợ biên soạn bản nháp câu hỏi từ chính nội dung bài giảng, nhưng 100% câu hỏi chính thức trong đợt thi và bài ôn luyện đều phải qua bước kiểm duyệt chuyên môn của giảng viên.",
  },
  {
    title: "AI chữa bài đi thẳng vào bản chất ngôn ngữ học",
    description:
      "Sau mỗi lượt nộp bài, English Lab AI phân tích từng câu làm sai theo chuẩn sư phạm Tiếng Anh: gọi đúng chủ điểm kiến thức, trích dấu hiệu trong đề bài, giải thích lỗi chọn sai và hướng dẫn quy trình 3 bước áp dụng lần sau.",
  },
  {
    title: "Đánh giá nghiêm túc và chứng chỉ minh bạch",
    description:
      "Học viên chỉ nhận chứng chỉ khi hoàn thành đúng tỷ lệ bài học và vượt qua các đợt đánh giá bắt buộc. Mỗi chứng chỉ mang số chứng chỉ riêng tăng dần và mã QR xác thực trực tuyến cho nhà tuyển dụng hoặc tổ chức.",
  },
] as const;

const LEARNING_STEPS = [
  {
    step: "Bước 1",
    title: "Chọn đúng lộ trình",
    description:
      "Khám phá khóa học từ nền tảng mất gốc, giao tiếp công sở đến luyện thi TOEIC/IELTS, xem trước bài học mẫu trước khi đăng ký.",
  },
  {
    step: "Bước 2",
    title: "Học video & tải tài liệu",
    description:
      "Học theo từng chương – bài trong phòng học tập trung, ghi nhận tiến độ tự động và tải tài liệu thực hành đi kèm.",
  },
  {
    step: "Bước 3",
    title: "Kiểm tra & AI chữa bài",
    description:
      "Tham gia các đợt đánh giá theo chương/khóa, luyện lại đúng các câu từng làm sai và nhận phân tích chuyên sâu từ English Lab AI.",
  },
  {
    step: "Bước 4",
    title: "Nhận chứng chỉ PDF + QR",
    description:
      "Hệ thống tự động đối chiếu điều kiện hoàn thành và cấp chứng chỉ khổ A4 có số chứng chỉ riêng cùng liên kết xác thực công khai.",
  },
] as const;

export default function AboutPage() {
  return (
    <div className="space-y-8">
      {/* Tầng 1: Hero giới thiệu thương hiệu */}
      <section className="liquid-glass rounded-lg px-5 py-7 sm:px-10 sm:py-11">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <span className="inline-flex items-center rounded bg-amber-100 px-2.5 py-1 text-[11px] font-bold tracking-[0.07em] text-amber-800 uppercase">
              VỀ ENGLISH LAB AI
            </span>
            <h1 className="font-heading text-[30px] leading-[1.2] font-bold tracking-[-0.01em] text-slate-900 sm:text-[40px]">
              Học tiếng Anh bài bản cùng công nghệ AI chữa bài chuyên sâu
            </h1>
            <p className="max-w-2xl text-[15px] leading-[1.6] text-slate-700">
              English Lab AI là nền tảng học tiếng Anh trực tuyến kết hợp giữa giáo trình video được
              xây dựng có hệ thống và trí tuệ nhân tạo hỗ trợ kiểm tra, chẩn đoán lỗi sai chuyên môn.
              Chúng tôi tập trung giúp người học Việt Nam hiểu đúng bản chất ngữ pháp, từ vựng và kỹ
              năng đọc hiểu thay vì học vẹt đáp án.
            </p>
            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center">
              <Link
                href="/support"
                className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Trung tâm Trợ giúp
              </Link>
              <Link
                href="/courses"
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
              >
                Khám phá khóa học
              </Link>
            </div>
          </div>

          <div className="flex justify-center lg:col-span-4 lg:justify-end">
            <BrandMascot
              className="h-44 w-44 sm:h-52 sm:w-52"
              alt="Mascot English Lab AI"
            />
          </div>
        </div>
      </section>

      {/* Tầng 2: Dải chỉ số năng lực thực tế (1 bề mặt kính, vạch chia 1px đều ở mọi breakpoint) */}
      <section aria-label="Giá trị cốt lõi của English Lab AI" className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
          {CORE_METRICS.map((item, idx) => (
            <div
              key={item.label}
              className={`p-5 sm:p-6 ${
                idx < 2 ? "sm:border-b sm:border-slate-200/80 lg:border-b-0" : ""
              } ${idx % 2 === 0 ? "sm:border-r sm:border-slate-200/80" : ""} ${
                idx < CORE_METRICS.length - 1 ? "lg:border-r lg:border-slate-200/80" : ""
              }`}
            >
              <p className={`font-heading text-[26px] leading-tight font-bold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-slate-900">{item.label}</p>
              <p className="mt-1 text-xs leading-[1.5] text-slate-600">{item.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tầng 3: 4 trụ cột học thuật (1 panel kính phẳng chia 2x2 bằng đường kẻ mảnh, 0 lồng card) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="border-b border-slate-200/80 px-5 py-5 sm:px-8 sm:py-6">
          <h2 className="font-heading text-[22px] leading-[1.3] font-semibold text-slate-900 sm:text-[26px]">
            Điều tạo nên khác biệt tại English Lab AI
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-[1.6] text-slate-700">
            Mỗi tính năng trên hệ thống được thiết kế xoay quanh hiệu quả học tập thực chất và tính
            minh bạch của kết quả đánh giá.
          </p>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200/80 md:grid-cols-2 md:divide-y-0">
          {PILLARS.map((pillar, idx) => (
            <div
              key={pillar.title}
              className={`p-5 sm:p-8 ${
                idx < 2 ? "md:border-b md:border-slate-200/80" : ""
              } ${idx % 2 === 0 ? "md:border-r md:border-slate-200/80" : ""}`}
            >
              <h3 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                {pillar.title}
              </h3>
              <p className="mt-2.5 text-sm leading-[1.65] text-slate-700">{pillar.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tầng 4: Lộ trình 4 bước học tập tuần tự */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="border-b border-slate-200/80 px-5 py-5 sm:px-8 sm:py-6">
          <h2 className="font-heading text-[22px] leading-[1.3] font-semibold text-slate-900 sm:text-[26px]">
            Lộ trình học tập khép kín trên nền tảng
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-[1.6] text-slate-700">
            Từ lúc bắt đầu chọn khóa học cho tới khi hoàn thành bài đánh giá và nhận chứng chỉ điện tử.
          </p>
        </div>

        <ol className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
          {LEARNING_STEPS.map((item, idx) => (
            <li
              key={item.step}
              className={`p-5 sm:p-6 ${
                idx < 2 ? "sm:border-b sm:border-slate-200/80 lg:border-b-0" : ""
              } ${idx % 2 === 0 ? "sm:border-r sm:border-slate-200/80" : ""} ${
                idx < LEARNING_STEPS.length - 1 ? "lg:border-r lg:border-slate-200/80" : ""
              }`}
            >
              <span className="inline-flex rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-blue-700 uppercase">
                {item.step}
              </span>
              <h3 className="font-heading mt-3 text-[16px] leading-[1.4] font-semibold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm leading-[1.6] text-slate-700">{item.description}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Tầng 5: Cam kết học thuật & Liên hệ */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-slate-200/80 md:grid-cols-12 md:divide-x md:divide-y-0">
          <div className="space-y-3 p-5 sm:p-8 md:col-span-7">
            <h2 className="font-heading text-[20px] leading-[1.35] font-semibold text-slate-900 sm:text-[22px]">
              Cam kết chất lượng từ Ban Đào tạo
            </h2>
            <p className="text-sm leading-[1.65] text-slate-700">
              Chúng tôi xây dựng English Lab AI với tiêu chuẩn rõ ràng: không bán khóa học đại trà
              thiếu lộ trình, không để học viên tự bơi với đáp án trắc nghiệm khô khan. Mọi chương
              trình từ Tiếng Anh Nền Tảng, Giao tiếp Công sở đến TOEIC và IELTS Academic đều được rà
              soát mục tiêu từng bài và cập nhật định kỳ theo phản hồi học viên.
            </p>
            <div className="border-t border-slate-200/80 pt-3">
              <p className="font-heading text-sm font-semibold text-slate-900">TS. Lê Quang Huy</p>
              <p className="text-xs text-slate-600">Giám đốc Đào tạo · English Lab AI</p>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5 p-5 sm:p-8 md:col-span-5">
            <div className="space-y-2.5">
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Cần tư vấn lộ trình phù hợp?
              </h2>
              <p className="text-sm leading-[1.6] text-slate-700">
                Bạn có thể xem nhanh câu hỏi thường gặp, trò chuyện cùng Trợ lý tư vấn AI ở góc dưới
                màn hình hoặc gửi phiếu hỗ trợ trực tiếp cho đội ngũ quản trị.
              </p>
              <dl className="space-y-1.5 pt-1 text-xs text-slate-700">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5">
                  <dt className="text-slate-600">Trung tâm hỗ trợ</dt>
                  <dd className="font-semibold text-slate-900">FAQ &amp; Phiếu hỗ trợ 2 chiều</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-600">Thời gian phản hồi</dt>
                  <dd className="font-semibold text-emerald-700">Trong giờ làm việc (T2 – T7)</dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              <Link
                href="/reviews"
                className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Xem đánh giá học viên
              </Link>
              <Link
                href="/courses?price=free"
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                Xem khóa miễn phí
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
