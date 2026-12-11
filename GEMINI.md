---
description: Quy tắc bắt buộc áp dụng các UI Skill, phân tích tối thiểu 3 vòng trước khi thiết kế, chống UI kiểu AI/bo góc tràn lan/lồng card, tối ưu ít thao tác và hỗ trợ đầy đủ bàn phím cho mọi tác vụ giao diện.
---

# Quy Tắc Bắt Buộc Khi Thiết Kế & Chỉnh Sửa Giao Diện (UI/UX Governance)

Quy tắc này áp dụng **bắt buộc** cho mọi yêu cầu tạo mới, thiết kế lại, chỉnh sửa layout, component, bảng dữ liệu, biểu mẫu hoặc CSS/Tailwind trong dự án. Bỏ qua bất kỳ cổng kiểm soát nào dưới đây được xem là **chưa hoàn thành yêu cầu**.

## 1. Bắt Buộc Kích Hoạt Bộ Skill Thiết Kế UI Trước Khi Code

Trước khi viết hoặc sửa bất kỳ mã giao diện nào (`.tsx`, `.jsx`, `.css`, component, page), Agent **PHẢI** đọc và áp dụng đồng thời các skill sau:
1. **`ui-design-governance`** (`.agents/skills/ui-design-governance/SKILL.md`): Quy trình phân tích 3 vòng, tiêu chuẩn chống UI AI, ít thao tác và thao tác bàn phím.
2. **`frontend-design`**: Định hướng thẩm mỹ có chủ đích, bản sắc rõ ràng, typography chuẩn mực, tránh lối mòn mặc định của AI.
3. **`ui-ux-pro-max`**: Tra cứu nguyên tắc UX, accessibility (WCAG AA), bố cục, tương tác và hướng dẫn stack (Next.js / Tailwind) khi thiết kế màn hình mới hoặc tối ưu component.
4. **`ui-styling`** *(nếu phù hợp với task component/Tailwind/Radix)*: Chuẩn hóa component accessibility và styling có hệ thống.

## 2. Bắt Buộc Phân Tích Tối Thiểu 3 Vòng Trước Khi Thiết Kế

**CẤM nhảy thẳng vào viết code UI.** Trước khi tạo hoặc sửa giao diện, Agent phải hoàn tất và trình bày rõ ràng tối thiểu **3 vòng phân tích theo đúng trình tự**:

1. **Vòng 1 – Dự kiến (Design Proposal):**
   - Xác định người dùng mục tiêu, tác vụ cốt lõi, luồng thao tác ngắn nhất (click budget), kiến trúc thông tin, wireframe bố cục, hệ bề mặt/bo góc/màu sắc/chữ và danh sách phím tắt dự kiến.
2. **Vòng 2 – Phân tích phản biện dự kiến (Critical Review):**
   - Tự phản biện nghiêm khắc Vòng 1 để tìm và loại bỏ: dấu hiệu "UI AI", bo góc quá đà, lồng card, thừa viền/bóng, bước thao tác rườm rà, thiếu đường đi bằng bàn phím, và các tình huống biên (dữ liệu rỗng, chữ dài, lỗi, màn hình nhỏ).
   - Liệt kê cụ thể những gì **bị loại bỏ hoặc sửa đổi** so với Vòng 1.
3. **Vòng 3 – Đánh giá UI & Chốt phương án (UI Evaluation & Sign-off):**
   - Đánh giá phương án sau chỉnh sửa theo bảng tiêu chí 6 trục trong skill `ui-design-governance` (Chống UI AI, Không lồng card, Kỷ luật bo góc, Ít thao tác, Đầy đủ phím bấm, Khả năng đọc & Responsive).
   - **Cổng chặn (Hard Gate):** Chỉ được bắt đầu viết code khi cả 6/6 tiêu chí đều **ĐẠT**. Nếu còn tiêu chí chưa đạt, bắt buộc thực hiện thêm Vòng 4+ cho tới khi đạt.

## 3. Hệ Màu Chủ Đạo Bắt Buộc & Luật Cấm Màu Lạ / Icon Vô Nghĩa

### 3.1. Bảng màu chuẩn đã khóa (Token trong `EnglishLabAI.Web/src/app/globals.css`)

| Vai trò | Tên màu | Mã màu (Hex) | Lớp Tailwind chuẩn | Phạm vi sử dụng duy nhất |
| :--- | :--- | :--- | :--- | :--- |
| **Chủ đạo (Primary)** | Royal Academic Blue | `#1D4ED8` · Hover `#1E40AF` · Nền nhạt `#EFF6FF` | `blue-700` / `blue-800` / `blue-50` | Nút CTA chính, mục menu đang chọn, tab active, đường biểu đồ chính, điểm nhấn thương hiệu |
| **Điểm nhấn (Accent)** | Warm Amber | `#B45309` · Nền badge `#FEF3C7` · Chữ badge `#92400E` | `amber-700` / `amber-100` / `amber-800` | Chuỗi học (Streak), XP, badge Best Seller / Hot, voucher, chứng chỉ, mốc thành tích |
| **Trung tính nền & chữ** | Cool Slate | Chữ chính `#0F172A` · Chữ phụ `#334155` · Nền `#F8FAFC` / `#F1F5F9` · Card `#FFFFFF` · Viền `#E2E8F0` | `slate-900` / `slate-700` / `slate-50` / `slate-100` / `white` / `slate-200` | Khung trang, sidebar, chữ nội dung, bảng dữ liệu, đường phân cách mảnh |
| **Trạng thái (Status)** | Emerald Success | `#10B981` | `emerald-500` | Trạng thái hoàn thành bài học, đã xác thực, nút bật/tắt thành công |

- **CẤM dùng màu lạ ngoài bảng:** Tuyệt đối không tự ý dùng tím/indigo (`purple-*`, `violet-*`, `indigo-*`), hồng (`pink-*`, `rose-*`, `fuchsia-*`), cyan/teal/sky, lime, orange gắt, màu neon hay phối nhiều màu cầu vồng cho thẻ KPI/badge. Ngoại lệ ngữ nghĩa duy nhất là màu đỏ lỗi (`red-600` / `#DC2626`) chỉ dành cho lỗi validation, thất bại hoặc hành động xóa/khóa tài khoản.
- **CẤM icon vô nghĩa:** Mọi icon SVG bắt buộc phục vụ chức năng cụ thể (điều hướng, nút hành động, báo trạng thái, tìm kiếm/ẩn-hiện mật khẩu). Tuyệt đối không chèn icon trang trí cạnh tiêu đề/nhãn đã rõ nghĩa, không nhét icon vào ô vuông màu lặp lại trên mọi thẻ KPI/feature, không dùng emoji thay icon SVG và không dùng icon sáo rỗng (sparkles, ngôi sao, robot, tên lửa...) mang tính trang trí. Nếu xóa icon đi mà người dùng vẫn hiểu và thao tác bình thường thì phải xóa.

## 4. Hệ Font Chữ Chuẩn & Hiệu Ứng Liquid Glass (Bắt Buộc)

### 4.1. Cặp font chữ đã khóa (khai báo trong `layout.tsx` & `globals.css`)
- **Tiêu đề (Heading & Display — dùng chung Anh/Việt):** `Plus Jakarta Sans` (`font-heading`) — font không chân hình học hiện đại, hỗ trợ đầy đủ bộ dấu tiếng Việt.
- **Nội dung & giao diện (Body & UI — dùng chung Anh/Việt):** `Inter` (`font-sans`) — tối ưu đọc trên màn hình, sắc nét chữ cái và số liệu trên dashboard, bảng biểu.
- **CẤM tự ý đổi sang font chữ khác** ngoài cặp `Plus Jakarta Sans` + `Inter` (trừ monospace hệ thống cho mã/code nếu thật sự cần).

| Kiểu chữ | Font | Độ đậm (Weight) | Kích thước | Giãn dòng / Giãn chữ | Dùng cho |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **H1 – Tiêu đề lớn** | `Plus Jakarta Sans` | Bold (`700`) | `32px – 40px` | Line-height `1.2` · Letter-spacing `-1%` (`-0.01em`) | Banner trang chủ, lời chào Dashboard |
| **H2 – Tiêu đề mục** | `Plus Jakarta Sans` | SemiBold (`600`) | `24px – 28px` | Line-height `1.3` | Tiêu đề khu vực (Khóa học của tôi, Overview) |
| **H3 – Tiêu đề thẻ** | `Plus Jakarta Sans` | Medium / SemiBold (`500–600`) | `18px – 20px` | Line-height `1.35` | Tên khóa học trên card, tiêu đề widget |
| **H4 – Tiêu đề phụ** | `Plus Jakarta Sans` | Medium (`500`) | `14px – 16px` | Line-height `1.4` | Tiêu đề mục nhỏ, chương trình học (Course Curriculum) |
| **Nội dung chính (Regular)** | `Inter` | Regular (`400`) | `14px – 15px` | Line-height `1.5` | Mô tả khóa học, đoạn văn, nội dung bảng |
| **In đậm (Medium / Bold)** | `Inter` | Medium (`500`) / Bold (`700`) | `14px` | Line-height `1.4` | Nút bấm (Đăng ký ngay), nhãn form, liên kết, số liệu |
| **Chữ nghiêng (Italic)** | `Inter` | Regular Italic (`400i`) | `13px – 14px` | Line-height `1.4` | Trích dẫn, phụ đề, thời lượng, metadata (Bài tiếp theo...) |
| **In hoa (Uppercase)** | `Inter` / `Plus Jakarta Sans` | SemiBold / Bold (`600–700`) | `11px – 12px` | Letter-spacing `+6%` đến `+8%` (`0.06em–0.08em`) | Nhãn badge (`BEST SELLER`, `BÁN CHẠY NHẤT`, `ADMIN`, `TÍCH HỢP AI`) |

### 4.2. Bắt Buộc Hiệu Ứng Liquid Glass Phẳng Tinh Tế, Nền & Tài Nguyên Thương Hiệu (`EnglishLabAI.Web/public`)

Mọi component bề mặt cấp 1 trong toàn hệ thống (Navbar, Sidebar Admin, Header, Footer, Panel/Card, Thẻ KPI, Khung bảng dữ liệu, Modal/Dialog, Dropdown, Form Auth) **BẮT BUỘC sử dụng hệ vật liệu Liquid Glass phẳng, mảnh, nhẹ bóng** (đã khai báo sẵn trong `EnglishLabAI.Web/src/app/globals.css`) — **CẤM đổ bóng dày, CẤM viền vát nổi 3D/nhiều lớp shadow gây cảm giác nhựa**:

| Class chuẩn (`globals.css`) | Phạm vi áp dụng | Thông số chuẩn |
| :--- | :--- | :--- |
| **`.liquid-glass`** | Card, Thẻ KPI, Bảng dữ liệu, Panel nội dung | `rgba(255, 255, 255, 0.50)` · `blur(18px) saturate(155%)` · 1 viền mảnh `rgba(226, 232, 240, 0.80)` · bóng cực nhẹ `0 2px 12px rgba(15, 23, 42, 0.035)` + 1 vạch sáng `inset 0 1px 0` |
| **`.liquid-glass-transparent`** | Navbar, Top Header Admin, Sidebar Admin, Footer (các thanh gắn cố định) | `rgba(255, 255, 255, 0.42)` · `blur(18px) saturate(160%)` · `box-shadow: none` (không đổ bóng đục lên nội dung), ngăn bằng đường kẻ mảnh `1px` |
| **`.liquid-glass-auth`** | Khung Form Đăng nhập (`/login`) & Đăng ký (`/register`) | `rgba(255, 255, 255, 0.36)` · `blur(18px) saturate(165%)` · viền sáng `rgba(255, 255, 255, 0.78)` · bóng nhẹ `0 6px 24px rgba(15, 23, 42, 0.05)` |
| **`.liquid-glass-input`** | Ô nhập liệu bên trong form kính (`.liquid-glass-auth`) | Phẳng hoàn toàn (`rgba(255, 255, 255, 0.54)`, viền `1px solid rgba(148, 163, 184, 0.45)`, `box-shadow: none`); khi `:focus` chuyển `rgba(255, 255, 255, 0.88)` + viền `#1D4ED8` |
| **`.liquid-glass-elevated`** | Modal, Confirm Dialog, Dropdown, Mobile Drawer (nằm đè trên bảng/chữ) | `rgba(255, 255, 255, 0.84)` · `blur(20px) saturate(150%)` · viền mảnh `rgba(226, 232, 240, 0.90)` · bóng gọn `0 10px 28px rgba(15, 23, 42, 0.08)` |

- **Kỷ luật bề mặt & Chống đè nội dung khi cuộn:**
  - Đảm bảo tương phản chữ ≥ 4.5:1 và **tuyệt đối không lồng thẻ Liquid Glass bên trong thẻ/card khác** (bên trong 1 panel kính chỉ phân tách bằng khoảng trắng và đường kẻ mảnh `1px`).
  - **Cố định Navbar/Header mà KHÔNG đè nội dung (App-Shell Scroll Container):** Không dùng `sticky top-0` để nội dung chui ra phía sau thanh kính trong suốt. Thay vào đó, khóa khung ngoài ở `h-dvh overflow-hidden flex flex-col` (có `print:h-auto print:overflow-visible`), giữ Navbar/Top Header cố định (`shrink-0 relative z-30/40`) và tách vùng cuộn độc lập bên dưới (`flex-1 min-h-0 overflow-y-auto`, tự `scrollTo({ top: 0 })` khi đổi `pathname`). Nhờ đó thanh điều hướng luôn hiển thị ở đỉnh màn hình mà nội dung cắt gọn ngay mép dưới, không bao giờ đè chữ lên kính.
  - **Preloader (`<MascotPreloader />`):** Mascot SVG nổi trực tiếp trên nền canvas kèm thanh tiến trình mảnh `#1D4ED8`, **tuyệt đối không bọc thêm khung card/popup** quanh Mascot.

**Ảnh nền & Tài nguyên nhận diện bắt buộc trong `EnglishLabAI.Web/public/`:**
- **Nền khu vực Quản trị (`/admin/*`) & nền ứng dụng chung:** `/admin_background.png` (class `.bg-app-canvas`, `background-size: cover`, `background-attachment: fixed`).
- **Nền khu vực Xác thực (`/login`, `/register`):** `/background_login.png` (class `.bg-auth-canvas`, phủ toàn khung để panel kính nổi ở trung tâm).
- **Logo đầy đủ có chữ (Navbar / Sidebar Admin mở rộng / Auth):** `/logo_text.png` (kích thước nổi bật: Navbar `h-14 lg:h-16`, Sidebar `h-14`, Auth `h-16 sm:h-20`; dùng `mix-blend-multiply` trên nền kính sáng để hòa nền trong suốt).
- **Logo biểu tượng & Favicon / App Icon:** `/logo.png` (Sidebar thu gọn `h-12 w-12`, Navbar mobile `h-12 w-12`, Footer `h-11 w-11`, và các bản tối ưu tự động tại `src/app/icon.png`, `src/app/apple-icon.png`, `src/app/favicon.ico`).
- **Mascot chính thức (Vector SVG):** `/mascot.svg` (component `<BrandMascot />`), dùng có chọn lọc tại Hero trang chủ, `<MascotPreloader />` (không bọc card) hoặc Empty State nổi bật — không đặt vào form Đăng nhập/Đăng ký và không chèn lặp lại vô nghĩa ở mọi mục nhỏ.

## 5. Các Điều Cấm Tuyệt Đối Khác (Chống UI Kiểu AI)

- **CẤM lồng card (Zero Nested Cards):** Tuyệt đối không đặt card có viền/nền/đổ bóng (kể cả Liquid Glass) bên trong một card khác. Phân tách khối bằng khoảng trắng, đường kẻ mảnh `1px` (`border-b` / `divide-y`), tương phản nền nhẹ hoặc phân cấp kiểu chữ.
- **CẤM bo góc tràn lan:** Không dùng `rounded-2xl` / `rounded-3xl` / `rounded-full` đồng loạt lên mọi khối. Giữ bo góc gọn, sắc nét theo thang phân cấp (`2px–6px` cho nút/input/badge, tối đa `6px–8px` cho panel/modal/bảng; `rounded-full` chỉ dùng cho avatar tròn hoặc chấm trạng thái nhỏ).
- **CẤM thẩm mỹ "UI AI rập khuôn":** Không gradient trang trí vô nghĩa, không đổ bóng dày tùy tiện ngoài thông số chuẩn, không lạm dụng nhãn ALL-CAPS eyebrow thừa trên mọi tiêu đề (in hoa chỉ dùng đúng quy cách cho nhãn badge), không đánh số `01 / 02 / 03` khi không phải chuỗi tuần tự, không animation màu mè làm chậm thao tác.

## 6. Nguyên Tắc Bắt Buộc Về Trải Nghiệm Người Dùng

- **Thuận tiện & Ít thao tác (Minimal Friction):**
  - Tác vụ chính phải hoàn thành trong **số bước tối thiểu (1–2 thao tác)**; ưu tiên thao tác trực tiếp (inline action, quick filter, drawer giữ nguyên ngữ cảnh) thay vì chuyển trang/mở nhiều tầng modal không cần thiết.
  - Tự động focus ô nhập đầu tiên khi mở form/modal; cung cấp giá trị mặc định thông minh; hiển thị lỗi rõ ràng ngay dưới từng trường nhập.
  - Không dùng hộp thoại xác nhận cho thao tác thông thường — chỉ xác nhận với hành động phá hủy/ảnh hưởng lớn (xóa, khóa tài khoản, thu hồi).
- **Sử dụng trọn vẹn bằng bàn phím (Keyboard-First):**
  - Hỗ trợ đầy đủ `Tab` / `Shift+Tab`, `Enter` / `Space`, `Esc` (đóng modal/drawer/dropdown và trả focus về đúng phần tử kích hoạt), phím mũi tên `↑` `↓` `←` `→` cho menu/tab/danh sách.
  - Luôn có `focus-visible` rõ nét và focus trap trong modal/drawer; tuyệt đối không tắt outline mà không có trạng thái focus thay thế.
  - Bổ sung phím tắt cho hành động thường dùng (`/` hoặc `Ctrl+K` tìm kiếm, `Ctrl+Enter` lưu/gửi biểu mẫu, `Esc` đóng/hủy), đồng thời **bắt buộc bỏ qua phím tắt đơn ký tự** khi focus đang ở input/textarea/select hoặc đang gõ bộ gõ tiếng Việt (`event.isComposing`).
