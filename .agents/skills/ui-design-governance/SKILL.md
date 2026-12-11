---
name: ui-design-governance
description: >-
  Mandatory UI/UX design governance workflow for all frontend design, layout, and component work.
  Enforces activating UI design skills (frontend-design, ui-ux-pro-max, ui-styling), running at
  least 3 structured analysis rounds (Proposal, Critical Review, UI Evaluation) before coding,
  eliminating AI-slop aesthetics, excessive border-radius, and nested cards, and ensuring
  low-friction, minimal-click, keyboard-first usability with shortcuts.
---

# UI Design Governance — Quy Trình Thiết Kế Giao Diện 3 Vòng & Tiêu Chuẩn Chống UI AI

Skill này định nghĩa quy trình bắt buộc và tiêu chuẩn chất lượng cho mọi công việc thiết kế, nâng cấp hoặc xây dựng mới giao diện người dùng (UI/UX).

---

## Bước 0: Kích Hoạt Bắt Buộc Các UI Skill Liên Quan

Trước khi phân tích thiết kế, kiểm tra và đọc các skill UI đang cài đặt trong môi trường:
1. **`frontend-design`**: Lấy định hướng thẩm mỹ riêng biệt, typography, nhịp bố cục và tránh các dấu hiệu giao diện AI sinh tự động.
2. **`ui-ux-pro-max`**: Tra cứu design system, UX guidelines, accessibility và stack rules (Next.js / Tailwind) qua `scripts/search.py` khi xây trang mới hoặc xử lý vấn đề tương tác/accessibility.
3. **`ui-styling`** *(nếu có trong workspace)*: Tham chiếu cấu trúc component accessible (Radix/shadcn/Tailwind).

> **Nguyên tắc phối hợp:** `ui-design-governance` giữ vai trò **cổng kiểm soát quy trình và luật cấm**; `frontend-design` dẫn dắt **thẩm mỹ & bản sắc**; `ui-ux-pro-max` cung cấp **dữ liệu UX, accessibility & stack**.

---

## Bước 1–3: Quy Trình Phân Tích Tối Thiểu 3 Vòng (Bắt Buộc Trước Khi Code)

**TUYỆT ĐỐI không viết hoặc sửa mã giao diện khi chưa hoàn thành đủ 3 vòng dưới đây.** Ghi rõ kết quả từng vòng ngắn gọn, đi thẳng vào quyết định thiết kế.

### Vòng 1 — Dự Kiến Thiết Kế (Design Proposal)
Trả lời rõ 5 nội dung:
1. **Bối cảnh & Tác vụ cốt lõi (Primary Job):** Ai dùng màn hình này? Hành động quan trọng nhất chiếm 80% thời gian của họ là gì?
2. **Kiến trúc thông tin & Bố cục Mobile-First dự kiến:** Thiết kế **từ mobile (`360px–390px`) trước** rồi mở rộng lên `sm:` / `md:` / `lg:` / `xl:` (ASCII wireframe hoặc sơ đồ khối), thứ tự quét mắt, cấu trúc bề mặt phẳng (0 card lồng card).
3. **Hệ thị giác dự kiến:** Tuân thủ tuyệt đối bảng màu đã khóa (`#1D4ED8` / `#B45309` / Cool Slate / `#10B981`), cặp font chuẩn (`Plus Jakarta Sans` cho H1–H4 + `Inter` cho Body/UI đúng thang kích thước/weight), thông số `.liquid-glass` nếu dùng bề mặt kính cấp 1, thang bo góc (`2px–6px` / `6px–8px`) và chỉ liệt kê icon thật sự có chức năng.
4. **Ngân sách thao tác (Click Budget):** Đếm số thao tác dự kiến cho từng tác vụ chính (mục tiêu ≤ 2 thao tác cho tác vụ thường xuyên).
5. **Bản đồ bàn phím dự kiến:** Liệt kê thứ tự `Tab`, hành động `Enter` / `Esc`, điều hướng mũi tên và phím tắt nhanh cho màn hình này.

### Vòng 2 — Phân Tích Phản Biện Dự Kiến (Critical Review / Red-Team)
Tự đặt vai **Design Lead khó tính + Người dùng thao tác hàng ngày** để phản biện trực diện Vòng 1 trên 4 góc nhìn:
1. **Soi dấu vết "UI AI", Màu lạ, Icon vô nghĩa, Bo góc & Lồng card:**
   - Có bất kỳ màu nào nằm ngoài bảng màu chuẩn (ví dụ tím/indigo/hồng/cyan/teal/gradient trang trí) không?
   - Có icon nào thừa/trang trí vô nghĩa (bỏ đi người dùng vẫn hiểu bình thường, hoặc icon nhét trong hộp vuông màu trên thẻ KPI/tiêu đề) không?
   - Có khối nào đang bị bọc thừa viền/nền/bóng hay lồng hộp trong hộp không?
   - Độ bo góc có bị mềm/tròn quá mức hoặc đồng nhất vô nghĩa không?
   - Có trang trí thừa (eyebrow ALL-CAPS, shadow dày, số thứ tự giả) không?
2. **Soi ma sát thao tác (Friction Audit):**
   - Người dùng có phải click thừa, chuyển trang thừa, mở modal thừa, hoặc gõ lại thông tin không?
   - Có thao tác hay dùng nào đang bị giấu sâu sau menu không?
   - Có thể gộp bước, đưa thành inline action, hay đặt giá trị mặc định thông minh không?
3. **Soi khả năng dùng bàn phím (Keyboard Audit):**
   - Nếu rút chuột ra, người dùng có hoàn thành 100% tác vụ chính không?
   - Modal/drawer/dropdown có bẫy focus, đóng bằng `Esc` và trả focus đúng chỗ không?
   - Phím tắt có xung đột với ô nhập liệu hoặc bộ gõ tiếng Việt (Telex/VNI IME) không?
4. **Soi Mobile-First, Dữ liệu thực & Trường hợp biên:**
   - Ở chiều rộng `360px–390px` (mobile), bố cục có phát sinh cuộn ngang ngoài ý muốn, nút bấm bị nhỏ dưới `40px`, hành động bị giấu sau `:hover`, hay nhãn tiếng Việt dài 2–3 dòng làm vỡ khung không?
   - Khi bảng/danh sách rỗng, đang tải, lỗi API thì bố cục có giật layout (CLS) không?

> **Đầu ra bắt buộc của Vòng 2:** Danh sách cụ thể các điểm yếu phát hiện được và **quyết định chỉnh sửa / cắt bỏ** tương ứng (nếu không tìm ra gì để cắt giảm hay cải thiện, nghĩa là phản biện chưa đủ sâu — phải soi lại).

### Vòng 3 — Đánh Giá UI & Chốt Phương Án (UI Evaluation & Final Sign-off)
Chấm phương án đã hiệu chỉnh theo bảng cổng chặn 6 tiêu chí:

| # | Tiêu chí đánh giá | Yêu cầu bắt buộc để ĐẠT | Kết quả |
| :-: | :--- | :--- | :-: |
| 1 | **Chống UI AI, đúng bảng màu & không icon vô nghĩa** | Dùng đúng bảng màu khóa (`#1D4ED8` / `#B45309` / Cool Slate / `#10B981`, không màu lạ/gradient rác); chỉ giữ icon có chức năng rõ ràng; không shadow tràn lan hay eyebrow thừa | ĐẠT / CHƯA |
| 2 | **Không lồng card** | 0 card lồng trong card; phân nhóm bằng whitespace, đường kẻ mảnh `1px`, nền phân tầng nhẹ hoặc typography | ĐẠT / CHƯA |
| 3 | **Kỷ luật bo góc** | Bo góc nhỏ, sắc nét, phân cấp rõ (`2–6px` control, ≤ `8px` panel/modal); không bo tròn đồng loạt `rounded-2xl/3xl` | ĐẠT / CHƯA |
| 4 | **Thuận tiện & Ít thao tác** | Tác vụ chính ≤ 2 bước; có smart default, auto-focus, inline/quick action, không có hộp thoại thừa | ĐẠT / CHƯA |
| 5 | **Thao tác bàn phím đầy đủ** | Chạy trọn vẹn bằng `Tab`/`Enter`/`Esc`/Mũi tên + phím tắt thao tác nhanh an toàn với IME + focus ring rõ | ĐẠT / CHƯA |
| 6 | **Mobile-First, Typography, Liquid Glass & Khả năng đọc** | Thiết kế & viết code Mobile-First (`360px` → `sm:`/`md:`/`lg:`/`xl:`), 0 tràn ngang, vùng chạm ≥ `40px`, không phụ thuộc `:hover`; đúng font `Plus Jakarta Sans` + `Inter` & `.liquid-glass`; tương phản ≥ 4.5:1 (WCAG AA) | ĐẠT / CHƯA |

- **Quy tắc cổng chặn:** Chỉ chuyển sang viết code khi **6/6 tiêu chí đều ĐẠT**. Nếu còn bất kỳ mục nào `CHƯA`, quay lại điều chỉnh và đánh giá ở **Vòng 4** trước khi code.

---

## Tiêu Chuẩn Chi Tiết Bắt Buộc Khi Triển Khai

### 0. Hệ Màu Chủ Đạo Bắt Buộc & Kỷ Luật Icon (Không Màu Lạ — Không Icon Vô Nghĩa)

**Bảng màu duy nhất được phép sử dụng** (đã khai báo token CSS trong `EnglishLabAI.Web/src/app/globals.css`):

| Vai trò | Tên màu | Mã màu chuẩn | Tailwind tương ứng | Phạm vi sử dụng đúng mục đích |
| :--- | :--- | :--- | :--- | :--- |
| **Chủ đạo (Primary)** | Royal Academic Blue | `#1D4ED8` · Hover `#1E40AF` · Nền nhạt `#EFF6FF` | `blue-700` / `blue-800` / `blue-50` | Nút CTA chính, mục menu đang chọn, tab active, đường biểu đồ chính, điểm nhấn thương hiệu |
| **Điểm nhấn (Accent)** | Warm Amber | `#B45309` · Nền badge `#FEF3C7` · Chữ badge `#92400E` | `amber-700` / `amber-100` / `amber-800` | Chuỗi học (Streak), XP, badge Best Seller / Hot, voucher, chứng chỉ, mốc thành tích |
| **Trung tính nền & chữ** | Cool Slate | Chữ chính `#0F172A` · Chữ phụ `#334155` · Nền `#F8FAFC` / `#F1F5F9` · Card `#FFFFFF` · Viền `#E2E8F0` | `slate-900` / `slate-700` / `slate-50` / `slate-100` / `white` / `slate-200` | Khung trang, sidebar, chữ nội dung, bảng dữ liệu, đường phân cách mảnh |
| **Trạng thái (Status)** | Emerald Success | `#10B981` | `emerald-500` | Trạng thái hoàn thành bài học, đã xác thực, nút bật/tắt thành công |

- **Khóa cứng bảng màu:** Cấm dùng `purple-*`, `violet-*`, `indigo-*`, `pink-*`, `rose-*`, `fuchsia-*`, `cyan-*`, `teal-*`, `sky-*`, `lime-*`, `orange-*` hoặc gradient trang trí. Ngoại lệ ngữ nghĩa duy nhất là `red-600` (`#DC2626`) / nền nhạt `red-50` chỉ dùng cho lỗi validation, trạng thái thất bại hoặc hành động xóa/khóa tài khoản.
- **Kỷ luật Icon tối giản (Zero Meaningless Icons):**
  - Chỉ đặt icon SVG khi icon **giúp nhận diện nhanh hoặc là nút thao tác trực tiếp** (menu sidebar, kính lúp ô tìm kiếm, nút đóng `×`, mắt ẩn/hiện mật khẩu, tải xuống, sắp xếp bảng, trạng thái đạt/lỗi).
  - Cấm đặt icon trang trí cạnh tiêu đề trang, tiêu đề section, tiêu đề bảng, nhãn form hay mỗi ô KPI; cấm hộp vuông/tròn chứa icon tô màu; cấm icon sáo rỗng (sparkles/robot/tên lửa/ngôi sao) khi không gắn với chức năng thật; cấm emoji thay icon SVG.
  - **Bài test cắt bỏ:** Nếu bỏ icon mà ý nghĩa & khả năng thao tác không giảm → **xóa icon**.

### 0.1. Hệ Font Chữ & Thang Typography Chuẩn (Bắt Buộc)

Đã cấu hình sẵn trong `EnglishLabAI.Web/src/app/layout.tsx` và `globals.css` (hỗ trợ đầy đủ bộ dấu tiếng Việt `latin`, `vietnamese`):
- **Tiêu đề (Heading & Display — Anh/Việt):** `Plus Jakarta Sans` (`font-heading`)
- **Nội dung & giao diện (Body & UI — Anh/Việt):** `Inter` (`font-sans`)

| Kiểu chữ | Font | Độ đậm (Weight) | Kích thước | Giãn dòng / Giãn chữ | Dùng cho |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **H1 – Tiêu đề lớn** | `Plus Jakarta Sans` | Bold (`700`) | `32px – 40px` | Line-height `1.2` · Letter-spacing `-1%` (`-0.01em`) | Banner trang chủ, lời chào Dashboard |
| **H2 – Tiêu đề mục** | `Plus Jakarta Sans` | SemiBold (`600`) | `24px – 28px` | Line-height `1.3` | Tiêu đề khu vực (Khóa học của tôi, Overview) |
| **H3 – Tiêu đề thẻ** | `Plus Jakarta Sans` | Medium / SemiBold (`500–600`) | `18px – 20px` | Line-height `1.35` | Tên khóa học trên card, tiêu đề widget |
| **H4 – Tiêu đề phụ** | `Plus Jakarta Sans` | Medium (`500`) | `14px – 16px` | Line-height `1.4` | Tiêu đề mục nhỏ, chương trình học (Course Curriculum) |
| **Nội dung chính (Regular)** | `Inter` | Regular (`400`) | `14px – 15px` | Line-height `1.5` | Mô tả khóa học, đoạn văn, nội dung bảng |
| **In đậm (Medium / Bold)** | `Inter` | Medium (`500`) / Bold (`700`) | `14px` | Line-height `1.4` | Nút bấm (Đăng ký ngay), nhãn form, liên kết, số liệu |
| **Chữ nghiêng (Italic)** | `Inter` | Regular Italic (`400i`) | `13px – 14px` | Line-height `1.4` | Trích dẫn, phụ đề, thời lượng, metadata (Bài tiếp theo...) |
| **In hoa (Uppercase)** | `Inter` / `Plus Jakarta Sans` | SemiBold / Bold (`600–700`) | `11px – 12px` | Letter-spacing `+6%` đến `+8%` | Nhãn badge (`BEST SELLER`, `BÁN CHẠY NHẤT`, `ADMIN`, `TÍCH HỢP AI`) |

### 0.2. Bắt Buộc Liquid Glass Phẳng Tinh Tế, Nền & Tài Nguyên Thương Hiệu (`EnglishLabAI.Web/public`)

Mọi component bề mặt cấp 1 **bắt buộc sử dụng hệ vật liệu Liquid Glass trong sáng, phẳng, nhẹ bóng** trong `globals.css` (**CẤM ám xám đục, CẤM đổ bóng dày/viền nhựa 3D**):
- **`.liquid-glass`** (Card, KPI, Bảng, Form công khai): `rgba(255, 255, 255, 0.34)`, `blur(18px) saturate(175%) brightness(1.06)`, viền sáng trắng `rgba(255, 255, 255, 0.82)`, bóng cực nhẹ `0 2px 14px rgba(15, 23, 42, 0.035)`.
- **`.liquid-glass-transparent`** (Navbar, Sidebar Admin, Top Header Admin, Footer): `rgba(255, 255, 255, 0.30)`, `blur(18px) saturate(175%) brightness(1.05)`, **`box-shadow: none`**.
- **`.liquid-glass-auth`** (Form `/login`, `/register`): `rgba(255, 255, 255, 0.24)`, `blur(18px) saturate(180%) brightness(1.06)`, viền trắng `rgba(255, 255, 255, 0.88)`, bóng nhẹ `0 6px 24px rgba(15, 23, 42, 0.045)`, kèm ô nhập **`.liquid-glass-input`** phẳng sáng (`rgba(255, 255, 255, 0.50)`, `box-shadow: none`).
- **`.liquid-glass-elevated`** (Dropdown Thông báo/Tài khoản, Menu `⋮`, Modal, Dialog, Mobile Drawer): **`rgba(255, 255, 255, 0.96)`**, `blur(20px)`, bóng gọn `0 12px 32px rgba(15, 23, 42, 0.12)` — bắt buộc đủ độ đục để **không bao giờ xuyên/đè chữ phía sau**.
- **Kỷ luật bề mặt, Header & KPI Strip:**
  - Tương phản chữ ≥ 4.5:1 và **không bao giờ lồng 2 lớp `.liquid-glass` / card chồng vào nhau** (nội dung trong panel kính tách bằng khoảng trắng & đường kẻ mảnh `1px`).
  - Cụm nút trên Top Header (Collapse, Thông báo, Tài khoản) bắt buộc cao đều `h-10`, nền kính nhẹ đồng bộ, không cắt tên cụt xấu; dải KPI 1 khối phải chia vạch `1px` đều ở mọi cột (không mất vạch hoặc lặp vạch `2px`).
  - **Cố định Navbar/Header không đè nội dung (App-Shell Scroll Container):** Dùng khung ngoài `h-dvh overflow-hidden` (`print:h-auto print:overflow-visible`), giữ Navbar/Top Header cố định `shrink-0 relative z-30/40` và cho phần nội dung cuộn độc lập bên dưới (`flex-1 min-h-0 overflow-y-auto`, reset `scrollTop = 0` khi đổi route) để thanh điều hướng luôn hiện mà nội dung không bao giờ trượt ra sau lớp kính.
  - **Preloader (`<MascotPreloader />`):** Mascot SVG nổi trực tiếp trên nền canvas + thanh tải mảnh `#1D4ED8`, **không bọc thêm card**.

**Bản đồ tài nguyên `EnglishLabAI.Web/public/` bắt buộc dùng đúng ngữ cảnh:**
- `/admin_background.png` → Nền toàn trang Quản trị Admin (`/admin/*`, `.bg-app-canvas`).
- `/hocvien_background.png` → Nền toàn trang Học viên & Công khai (`/`, `/courses`, `/my-*`, `/learn/*`, `/profile`, `.bg-student-canvas`).
- `/background_login.png` → Nền toàn khung cho `/login` và `/register` (`.bg-auth-canvas`).
- `/logo_text.png` → Logo ngang đã cắt gọn viền trắng (`1200×293`, rõ thương hiệu, kèm `mix-blend-multiply`): Sidebar Admin mở rộng **căn giữa** (`w-full max-w-[216px] max-h-[54px]`), Navbar (`h-10 lg:h-11`), Auth căn giữa (`h-11 sm:h-12 max-w-[230px]`).
- `/logo.png` → Logo biểu tượng đã cắt gọn (`512×481`; Sidebar thu gọn căn giữa `h-11 w-11`, Navbar mobile `h-10 w-10`, Footer `h-9 w-9`) và nguồn sinh Favicon (`src/app/favicon.ico`, `src/app/icon.png`, `src/app/apple-icon.png`).
- `/mascot.svg` (component `<BrandMascot />`) → Mascot vector chính thức cho Hero trang chủ, `<MascotPreloader />` (không bọc card) hoặc Empty State nổi bật (không đặt ở form Đăng nhập/Đăng ký).

### 1. Luật Chống "UI AI", Bo Góc Quá Đà & Lồng Card

| Tránh (Anti-Pattern — CẤM) | Thay bằng (Tiêu chuẩn — NÊN LÀM) |
| :--- | :--- |
| Card lồng trong card (`div.rounded-2xl.border` bọc thêm nhiều `div.rounded-xl.border` bên trong) | Cấu trúc bề mặt phẳng: 1 vùng nội dung chính, bên trong phân tách bằng `divide-y`, đường kẻ mảnh `border-b` `1px`, padding nhất quán và khoảng trắng |
| Mọi phần tử đều bo `rounded-2xl` / `rounded-3xl` / `rounded-full` | Nút, input, select, badge: `rounded` / `rounded-md` (`4px–6px`). Bảng, panel, modal, dropdown: `rounded-md` / `rounded-lg` (tối đa `8px`). Avatar tròn hoặc chấm trạng thái: `rounded-full` |
| Đổ bóng mềm dày tùy tiện (`shadow-md`, `shadow-lg`) lên mọi khối nội dung | Dùng viền mảnh `1px` sắc nét (`#E2E8F0`) cho khối tĩnh; chỉ dùng đổ bóng chuẩn Liquid Glass (`0 8px 32px rgba(15, 23, 42, 0.06)`) cho bề mặt `.liquid-glass` hoặc lớp nổi thực sự (dropdown, popover, modal, toast) |
| Lưới thẻ KPI/Feature giống hệt nhau có icon nằm trong ô vuông màu + nền gradient nhạt | Hàng chỉ số gọn (metric strip) phân tách bằng vạch dọc mảnh, hoặc bảng/danh sách có mật độ thông tin cao, số liệu rõ ràng (`tabular-nums`) |
| Eyebrow ALL-CAPS trên mọi tiêu đề, dấu `→` ở cuối mọi nút, emoji làm icon | Tiêu đề trực diện bằng sentence case, ngôn ngữ tự nhiên; icon SVG đồng bộ kích thước/nét vẽ (stroke) |
| Hiệu ứng fade-in/slide-up từng khối, card nảy lên (`hover:-translate-y-1`) khi rê chuột | Chuyển đổi màu nền/viền tinh tế `100–150ms` để báo phản hồi tương tác; tôn trọng `prefers-reduced-motion` |

### 2. Luật Thuận Tiện, Tìm Kiếm, Phân Trang & Thứ Tự Button Bắt Buộc
- **Tìm kiếm thuận tiện nhất:** Mọi ô tìm kiếm dùng `AdminSearchInput` có phím tắt `/` hoặc `Ctrl+K` (gợi ý `<kbd>/</kbd>`), nút xóa nhanh `×`, `Esc` xóa nhanh/blur, và tự lọc debounce `300ms` khi gõ + lọc tức thì khi đổi Select.
- **Chân bảng phân trang bắt buộc (Không cụt chân):** Mọi bảng dữ liệu bắt buộc gắn `footer={<AdminPagination ... />}` và **luôn hiển thị kể cả khi `totalPages <= 1`** (`Trang X / Y · Tổng Z <đối tượng>` bên trái; `[Trước]` → `[Số trang]` → `[Sau]` bên phải).
- **Thứ tự Button BẮT BUỘC (tuyệt đối không đảo ngược):**
  1. **Page Header (góc phải, trái → phải):** `[Phụ / Làm mới (Secondary)]` → `[Phụ nổi bật]` → **`[Hành động chính duy nhất (Primary — ngoài cùng phải)]`**.
  2. **Filter Bar (trái → phải):** `[Ô tìm kiếm]` → `[Select lọc]` → **`[Đặt lại (Secondary)]`** → **`[Lọc / Xem báo cáo (Primary)]`**.
  3. **Form / Modal / Drawer / Confirm Dialog Footer (căn phải):** `[Quay lại / Lưu nháp]` → **`[Hủy / Đóng (Secondary)]`** → **`[Lưu / Tạo / Xuất bản / Xóa (Primary/Danger — ngoài cùng phải)]`**.
  4. **Row Action Menu (`⋮`, trên → dưới):** `Xem chi tiết` → `Chỉnh sửa / Nội dung` → `Nhân bản` → `Đổi trạng thái` → *(vạch ngăn `1px`)* → **`Hành động phá hủy màu đỏ (Xóa / Thu hồi)`**.
  5. **Table Footer Pagination:** Trái `Trang X / Y · Tổng Z` | Phải `[Trước]` → `[Số trang]` → `[Sau]`.
- **Ưu tiên 1–2 thao tác & Giảm tải nhận thức:** Auto-focus ô nhập đầu tiên khi mở form/modal; giữ nguyên ngữ cảnh cuộn; chỉ hỏi xác nhận (Confirm Dialog) cho hành động phá hủy/rủi ro cao.

### 3. Luật Thao Tác Bàn Phím & Phím Tắt (Keyboard-First Specification)

Mọi trang/component mới hoặc nâng cấp phải đáp ứng đầy đủ bảng tương tác phím sau:

| Phím / Tổ hợp | Hành vi bắt buộc | Phạm vi áp dụng |
| :--- | :--- | :--- |
| `Tab` / `Shift+Tab` | Di chuyển focus tuần tự, logic (trái → phải, trên → dưới); không kẹt focus, không nhảy thứ tự | Toàn bộ trang, form, bảng, thanh điều hướng |
| `Enter` / `Space` | Kích hoạt nút, checkbox, mở hàng/chi tiết, gửi form khi đang ở input đơn dòng | Mọi phần tử tương tác (`<button>`, `<a>`, control) |
| `Esc` | Đóng modal, drawer, dropdown, popover, hoặc hủy chế độ sửa trực tiếp; **trả focus về đúng nút đã mở** | Modal, Drawer, Menu, Combobox, Inline Edit |
| `↑` `↓` `←` `→` | Di chuyển giữa các mục trong dropdown/menu/combobox/bảng (`↑`/`↓`), chuyển tab (`←`/`→`), `Home`/`End` nhảy đầu/cuối | Menu, Dropdown, Tabs, Listbox, Pagination |
| `/` hoặc `Ctrl+K` (`Cmd+K`) | Focus thẳng vào ô tìm kiếm chính của trang hoặc mở tìm kiếm nhanh | Mọi trang danh sách, tra cứu, quản trị |
| `Ctrl+Enter` (`Cmd+Enter`) | Gửi/Lưu biểu mẫu ngay cả khi con trỏ đang trong `textarea` hoặc form dài | Form tạo/sửa, Modal nhập liệu, Bộ lọc phức tạp |
| `Alt+N` *(hoặc `N` ngoài ô nhập)* | Mở nhanh hành động tạo mới chính trên trang quản lý (nếu trang có nút tạo mới) | Trang danh sách có thao tác Tạo mới |
| `?` *(ngoài ô nhập)* | Tùy chọn hiển thị nhanh gợi ý phím tắt (hoặc hiển thị thẻ `<kbd>` tinh gọn ngay tại control) | Màn hình có nhiều thao tác lặp |

**Quy tắc kỹ thuật bắt buộc cho bàn phím:**
1. **Dùng thẻ HTML ngữ nghĩa thật:** `<button type="button|submit">`, `<a href>`, `<input>`, `<select>` — không gắn `onClick` lên `<div>`/`<span>` trừ khi có đủ `role`, `tabIndex`, `onKeyDown` (`Enter`/`Space`).
2. **Focus ring bắt buộc:** Mọi phần tử nhận focus phải có `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1` với độ tương phản rõ.
3. **An toàn với ô nhập & bộ gõ tiếng Việt (IME):** Mọi listener phím tắt toàn trang (đặc biệt phím đơn như `/`, `N`, `Esc`, mũi tên) **BẮT BUỘC** kiểm tra:
   - `if (event.isComposing || event.keyCode === 229) return;` (tránh cắt ngang dấu tiếng Việt Telex/VNI).
   - Bỏ qua phím đơn khi `target` là `input`, `textarea`, `select`, hoặc `isContentEditable` (trừ `Esc` và `Ctrl+Enter` / `Ctrl+K`).
4. **Focus Trap & Restore:** Khi mở Modal/Drawer, focus tự động vào phần tử đầu tiên (hoặc nút đóng/ô nhập chính), giữ `Tab` bên trong Modal/Drawer, và khi đóng phải trả focus lại chính xác phần tử đã kích hoạt nó.

### 4. Luật Thiết Kế & Lập Trình Mobile-First (Bắt Buộc)
- **Từ nhỏ lên lớn (`360px` → `xl:`):** Class Tailwind mặc định (không tiền tố) luôn viết cho Mobile (`grid-cols-1`, `flex-col`, `w-full`, `px-4`), sau đó mới tăng cột/chuyển hàng ngang ở `sm:` / `md:` / `lg:` / `xl:`. Tuyệt đối không đặt chiều rộng cố định gây cuộn ngang toàn trang.
- **Vùng chạm & cảm ứng:** Chiều cao nút/input/mục tương tác tối thiểu `40px–44px` (`h-10` / `min-h-11`), khoảng cách tối thiểu `8px` (`gap-2`); không giấu hành động chính sau `:hover`.
- **Khung di động an toàn:** Dùng `h-dvh` cho app-shell; bảng luôn bọc `overflow-x-auto` + `AdminPagination` `flex-wrap`; Modal/Drawer có `p-4` và `max-h-[90dvh]` cuộn độc lập.

---

## Checklist Tự Kiểm Tra Trước Khi Bàn Giao UI

Trước khi báo cáo hoàn thành bất kỳ thay đổi UI nào, xác nhận nhanh toàn bộ các điểm sau:
- [ ] Đã kích hoạt và tham chiếu các skill UI (`ui-design-governance`, `frontend-design`, `ui-ux-pro-max`).
- [ ] Đã hoàn tất đủ 3 vòng phân tích (**Dự kiến → Phản biện → Đánh giá UI**) và đạt 6/6 tiêu chí.
- [ ] Đã thiết kế & lập trình theo **Mobile-First** (`360px` → `sm:`/`md:`/`lg:`/`xl:`), 0 tràn ngang, vùng chạm ≥ `40px`, không giấu thao tác sau `:hover`.
- [ ] Không có card lồng trong card; bo góc gọn, sắc nét, phân cấp nhất quán.
- [ ] Tuân thủ tuyệt đối bảng màu khóa (`#1D4ED8` / `#B45309` / Cool Slate / `#10B981`), không có màu lạ ngoài bảng.
- [ ] Tuân thủ đúng cặp font `Plus Jakarta Sans` (H1–H4) + `Inter` (Body/UI) theo thang kích thước/weight và thông số `.liquid-glass` (nếu áp dụng).
- [ ] Không có icon trang trí vô nghĩa, không icon-in-box lặp lại, không emoji thay icon SVG.
- [ ] Không còn chi tiết mang màu sắc "UI AI" (gradient thừa, shadow dày, eyebrow ALL-CAPS).
- [ ] Tác vụ chính thực hiện được trong ít thao tác nhất, có auto-focus và phản hồi trạng thái rõ ràng.
- [ ] Đã cài đặt và kiểm tra vận hành bàn phím (`Tab`, `Enter`, `Esc`, mũi tên, phím tắt `/`, `Ctrl+K`, `Ctrl+Enter`, an toàn IME).
- [ ] Không lỗi TypeScript (`npx tsc --noEmit`), không lỗi build, không làm vỡ responsive hoặc dữ liệu API hiện có.
