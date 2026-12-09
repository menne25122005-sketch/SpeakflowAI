# BÁO CÁO RÀ SOÁT KỸ THUẬT LẦN CUỐI — THIẾT KẾ GIAI ĐOẠN 2 (v1.9)

**Dự án:** `EnglishLabAI` — Nền tảng quản lý học tập trực tuyến và phân phối khóa học tiếng Anh qua video, ứng dụng AI hỗ trợ kiểm tra đánh giá  
**Tài liệu được rà soát:** [phase2_design_document.md](file:///C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/phase2_design_document.md) *(Phiên bản 1.9)* và [erd_18_tables_v1_9.png](file:///C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/erd_18_tables_v1_9.png)  
**Căn cứ đối chiếu:** Tài liệu Đặc tả Yêu cầu Phần mềm (SRS Phiên bản 1.0 – 17 trang), 4 phương án đã chốt (**1A, 2A, 3A, 4A**) và môi trường `.NET 10.0.101` + `SQL Server 2022 Express (16.0.1000)`

---

## 1. Kết quả kiểm tra tổng thể cấu trúc CSDL & Đối chiếu SRS 1.0

| Hạng mục kiểm tra | Kết quả | Nhận xét chi tiết |
|---|---|---|
| **Đối chiếu SRS 1.0** (`FR-*`, `BR-*`, `NFR-*`, Mục 9.1, Mục 10) | **Đạt ~95%** | Bao phủ toàn bộ 8 phân hệ chức năng và 14 quy tắc nghiệp vụ `BR-01` → `BR-14`. Còn 3 chi tiết nghiệp vụ/biên cần bổ sung rõ hơn (mục Minor M1–M2 bên dưới). |
| **18 bảng CSDL** | **Đạt 100%** | Giữ đúng 18 thực thể theo Mục 7 SRS, không thêm bảng phụ, không lưu BLOB video. |
| **29 Khóa ngoại (FK)** | **Đạt 100%** | `24 NO ACTION` · `3 SET NULL` · `2 CASCADE` bảng lá (`LessonResources`, `QuizQuestions`) · `7 NULL`, `22 NOT NULL`. Không xảy ra lỗi *Multiple Cascade Paths* trên SQL Server. |
| **12 Unique / Filtered Unique Index** | **Đạt 100%** | 9 Unique Index chuẩn + 3 Filtered Unique Index (`UX_PaymentTransactions_OrderId_Success`, `UX_Enrollments_OrderId`, `UX_Questions_ApprovedFromDraftId`). Đúng cú pháp SQL Server (`N'Success'`, `IS NOT NULL`). |
| **1 CHECK Constraint** | **Đạt 100%** | `CK_Enrollments_RequiredQuizIdsSnapshot_IsJson`: `ISJSON([RequiredQuizIdsSnapshot], ARRAY) = 1` tương thích 100% với SQL Server 2022 (`16.0.1000`, compatibility level 160). |
| **Đối chiếu ERD với 29 FK** | **Đạt 100% FK** *(1 Minor hiển thị)* | Toàn bộ `FK01` → `FK29` trong Mermaid ERD (Mục 4.2) và hình [erd_18_tables_v1_9.png](file:///C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/erd_18_tables_v1_9.png) khớp 1–1 về chiều, bội số và tên cột với bảng Mục 6.1 (0 FK thiếu, 0 FK thừa, 0 FK sai chiều). Chỉ thiếu hiển thị 2 cột non-key (`Quizzes.ShowAnswersAfterSubmit`, `QuizAttempts.MaxScore`) trong mã Mermaid. |
| **Concurrency, Edge Cases Quiz & EF Core Execution Strategy** | **Cần bổ sung trước GĐ 3** | Phát hiện **3 vấn đề Critical** và **3 vấn đề Major** ở tầng Service/Transaction cần chốt rõ trong thiết kế trước khi viết code. |

---

## 2. Danh sách vấn đề còn tồn tại & Phương án xử lý cụ thể

### A. Mức độ CRITICAL (3 vấn đề — Bắt buộc xử lý trước khi viết code Giai đoạn 3)

#### [C1] Rủi ro bất nhất khóa & snapshot trộn dữ liệu trong `StartAttemptAsync` (Luồng 2C)
- **Phân tích vấn đề:**
  1. Trong v1.9, `StartAttemptAsync` chỉ khóa **`Courses(C) → Quizzes(Z)`** mà **không khóa `Questions`** và **không xác minh lại `Quiz.CourseId`** sau khi khóa `Quizzes(Z)`.
  2. *Rủi ro 1 (Lệch `CourseId`):* Nếu `QuizService 2A` vừa chuyển `Quiz Z` từ `Course C1` sang `Course C2` ngay trước khi `StartAttemptAsync` lấy khóa `C1`, thì `StartAttemptAsync` khóa nhầm `C1` trong khi luồng chỉnh sửa trên `C2` khóa `C2` — mất tính loại trừ tương hỗ trên cấp khóa học.
  3. *Rủi ro 2 (Deadlock / Trộn dữ liệu):* Nếu khi lập trình có thao tác khóa thêm `Questions` **sau** `Courses → Quizzes`, sẽ tạo ngay **AB–BA Deadlock** với `QuestionService` (`Questions → Courses → Quizzes`) và `QuizService 2B` (`Questions → Courses → Quizzes`). Ngược lại, nếu không khóa `Questions` và đọc `Questions` dưới mức cô lập `READ COMMITTED` hoặc `RCSI`, bất kỳ giao dịch đồng thời nào cập nhật câu hỏi theo nhánh khác có thể tạo snapshot pha trộn (câu cũ + câu mới).
- **Phương án xử lý cụ thể (không thêm bảng, giữ nguyên thứ tự khóa toàn cục):**
  - Chuẩn hóa `StartAttemptAsync` tuân thủ tuyệt đối thứ tự khóa toàn cục **`Questions (ASC) → Courses (ASC) → Quizzes (ASC)`** kết hợp cơ chế **Pre-read + Lock + Post-Lock Verification (Retry nếu lệch)**:
    1. *Pre-read (ngoài khóa):* Đọc `expectedCourseId = Quiz.CourseId` và tập `expectedQuestionIds` hiện có trong `QuizQuestions WHERE QuizId = Z` (sắp xếp `Distinct().OrderBy(id => id)`).
    2. *Lấy khóa tuần tự từng dòng (`WITH (UPDLOCK, HOLDLOCK)`):*
       - **Bậc 2:** Khóa từng dòng `Questions` theo `expectedQuestionIds` tăng dần (`QuestionId ASC`).
       - **Bậc 3:** Khóa dòng `Courses(expectedCourseId)`.
       - **Bậc 4:** Khóa dòng `Quizzes(Z)`.
    3. *Xác minh lại sau khi giữ đủ khóa:*
       - Đọc lại `Quiz.CourseId` từ CSDL: nếu `Quiz.CourseId != expectedCourseId` → **Rollback & Retry** (tối đa 3 lần).
       - Đọc lại tập `actualQuestionIds` từ `QuizQuestions WHERE QuizId = Z`: nếu `!actualQuestionIds.SetEquals(expectedQuestionIds)` (vừa có luồng `QuizService 2B` thêm/xóa câu hỏi ngay trước khi khóa) → **Rollback & Retry** (tối đa 3 lần).
    4. *Chụp snapshot nguyên tử:* Đọc toàn bộ `Quizzes`, `QuizQuestions`, `Questions` (tất cả đều đã nằm trong khóa `UPDLOCK, HOLDLOCK` của chính Transaction này), xác minh `MaxScore > 0`, chèn `QuizAttempts` + `AttemptAnswers` và Commit.
  - **Chứng minh:** Đồng nhất 100% thứ tự khóa với `QuestionService`, `QuizService 2A/2B` và `EnrollmentService` → **0% nguy cơ AB–BA Deadlock**, **0% nguy cơ snapshot trộn dữ liệu**.

#### [C2] Thiếu điều kiện `MaxScore > 0` & `QuizQuestions.Score > 0` (Nguy cơ chia cho 0 & kẹt chứng chỉ)
- **Phân tích vấn đề:**
  - Thiết kế v1.9 đã chặn mẫu số bài học bằng 0 ở `LearningProgressService` và `CertificateService`, nhưng **chưa quy định điều kiện tương tự cho `Quizzes` và `QuizQuestions`**:
    - Nếu `Quiz` có 0 câu hỏi hoặc tổng `QuizQuestions.Score == 0` thì `QuizAttempts.MaxScore = 0` → khi chấm điểm `ScorePercent = (TotalScore / MaxScore) * 100` sẽ phát sinh lỗi chia cho 0 (`DivideByZeroException`).
    - Nếu Admin đặt `Status = 'Published'` và `IsRequiredForCertificate = 1` cho một `Quiz` rỗng (0 câu hỏi), `Enrollment` mới sẽ chụp `QuizId` đó vào `RequiredQuizIdsSnapshot` → học viên không thể thi đạt và bị kẹt chứng chỉ.
- **Phương án xử lý cụ thể (giữ nguyên 18 bảng):**
  1. **Ràng buộc dữ liệu tầng Service** *(có thể cân nhắc thêm CHECK constraint nếu muốn, hoặc thực thi chặt ở Service để giữ nguyên số lượng 1 CHECK constraint đã chốt)*:
     - `QuizQuestions.Score > 0` (từ chối điểm `<= 0`).
     - `Quizzes.PassScore`: `> 0` và `<= 100`.
     - `Quizzes.DurationMinutes`: nếu khác `NULL`, phải `> 0`.
  2. **Điều kiện xuất bản `Quiz` (`QuizService`):** Chặn chuyển `Quizzes.Status` sang `'Published'` nếu `Quiz` không có ít nhất 1 câu hỏi `Active` trong `QuizQuestions` hoặc `SUM(QuizQuestions.Score) <= 0`.
  3. **Điều kiện khi `Enrollment` chụp `RequiredQuizIdsSnapshot`:** Xác minh mỗi Quiz bắt buộc được chụp đều có `SUM(Score) > 0`.
  4. **Điều kiện khi bắt đầu làm bài (`StartAttemptAsync`):** Từ chối khởi tạo `QuizAttempt` nếu số câu hỏi `== 0` hoặc `MaxScore <= 0`.
  5. **Phòng thủ khi chấm bài (`GradingService`):** Kiểm tra tường minh `if (attempt.MaxScore <= 0)` → ném lỗi dữ liệu, không thực hiện phép chia cho 0.

#### [C3] Thiếu khóa đồng bộ cho `SubmitAttemptAsync` / `AutoSubmitExpiredAttemptsAsync` & Xung đột EF Core Execution Strategy với Manual Retry Transaction
- **Phân tích vấn đề:**
  1. **Nộp bài đồng thời (Double-Submit & Race với Auto-Submit):** v1.9 chưa quy định khóa dòng `QuizAttempts(AttemptId)` khi học viên bấm nộp bài (`SubmitAttemptAsync`) hoặc khi hệ thống tự chốt bài hết giờ (`AutoSubmitExpiredAttemptsAsync`). Nếu học viên double-click nút "Nộp bài" hoặc nộp đúng lúc `AutoSubmitExpiredAttemptsAsync` chạy, 2 luồng có thể cùng đọc `Status == 'InProgress'`, chấm bài 2 lần và gọi Gemini API trùng lặp 2 lần.
  2. **Tương thích EF Core Execution Strategy (`EnableRetryOnFailure`) vs Transaction Retry thủ công:** Trong EF Core + SQL Server, nếu bật `EnableRetryOnFailure()` trong `Program.cs` mà Service gọi trực tiếp `_context.Database.BeginTransactionAsync()`, EF Core sẽ ném ngay **`InvalidOperationException`** lúc chạy! Ngoài ra, nếu lồng vòng `retry` thủ công cho lỗi `1205` với `SqlServerRetryingExecutionStrategy` sẽ gây nhân bội số lần thử lại và dễ làm bẩn `ChangeTracker`.
- **Phương án xử lý cụ thể:**
  1. **Mở rộng thứ tự khóa toàn cục thành 5 bậc (không thêm bảng, chỉ bổ sung chốt chặn bậc cuối cho lượt thi):**
     > **Bậc 1: `Orders` (`OrderId ASC`) → Bậc 2: `Questions` (`QuestionId ASC`) → Bậc 3: `Courses` (`CourseId ASC`) → Bậc 4: `Quizzes` (`QuizId ASC`) → Bậc 5: `QuizAttempts` (`AttemptId ASC`)**
     - `SubmitAttemptAsync(attemptId, userId)` chỉ cần khóa **Bậc 5 (`QuizAttempts(AttemptId)` với `UPDLOCK, HOLDLOCK`)** → kiểm tra `Status == 'Submitted'` → nếu đã nộp thì thoát sớm idempotent (trả kết quả cũ, không chấm lại, không gọi AI lại).
     - `AutoSubmitExpiredAttemptsAsync(quizId)` khi gọi từ `QuizService`/`QuestionService` (đang giữ Bậc 3 `Courses` → Bậc 4 `Quizzes`) sẽ khóa các `QuizAttempts` quá hạn theo **`AttemptId ASC` (Bậc 5)** — **tuân thủ 100% chiều tăng dần 5 bậc, không bao giờ deadlock!**
  2. **Tách tuyệt đối lời gọi Gemini API ra NGOÀI Database Transaction:** Trong `SubmitAttemptAsync` / `AutoSubmitExpiredAttemptsAsync`, Transaction DB chỉ chấm điểm, lưu `Status = 'Submitted'`, đặt `AIExplanationStatus = 'Pending'` cho các câu sai và **Commit**. Sau khi Commit xong mới gọi Gemini API (tránh giữ khóa DB khi chờ HTTP và tránh gọi trùng Gemini khi Transaction retry).
  3. **Chuẩn hóa duy nhất 1 cơ chế Execution Strategy + Transaction Retry (`ITransactionExecutor`):**
     - **Phương án khuyến nghị cho `.\SQLEXPRESS` cục bộ:** **KHÔNG bật `EnableRetryOnFailure()` toàn cục** trên `UseSqlServer(...)`; thay vào đó tập trung toàn bộ Transaction + Retry vào **1 helper duy nhất `ITransactionExecutor.ExecuteAsync(...)`** (tự động `Rollback` + `_context.ChangeTracker.Clear()` + retry tối đa 3 lần với *exponential backoff + jitter* khi gặp `SqlException 1205` hoặc ngoại lệ nghiệp vụ *StaleLockRetryException* do lệch `CourseId`/`QuestionIds` sau khóa).
     - *(Ghi chú mở rộng nếu triển khai Cloud/Azure SQL cần bật `EnableRetryOnFailure()`):* Khi đó bắt buộc gói toàn bộ transaction vào `_context.Database.CreateExecutionStrategy().ExecuteAsync(...)`, bỏ vòng retry `1205` thủ công bên trong để tránh double-retry, và luôn gọi `_context.ChangeTracker.Clear()` đầu mỗi lần thực thi.

---

### B. Mức độ MAJOR (3 vấn đề — Nên cập nhật đầy đủ vào tài liệu trước Giai đoạn 3)

#### [M1] Chưa chuẩn hóa đầy đủ quy trình tự động nộp bài hết giờ (`AutoSubmitExpiredAttemptsAsync`)
- **Vấn đề:** v1.9 mới nêu việc gọi `AutoSubmitExpiredAttemptsAsync` khi Admin sửa Quiz/Question, chưa quy định rõ cách xử lý khi chính học viên mở lại trang bài thi quá giờ hoặc bấm nộp quá giờ, cũng như nguồn dữ liệu câu trả lời được chấm.
- **Phương án xử lý:**
  - Xác định **3 điểm kích hoạt** `AutoSubmitExpiredAttemptsAsync`: (1) khi học viên truy cập lại trang làm bài / lịch sử thi, (2) khi học viên bấm nộp bài đã quá `StartedAt + DurationMinutesSnapshot + 2 phút ân hạn`, (3) khi Admin kiểm tra `HasActiveInProgressAttemptAsync` trước khi sửa Quiz/Question.
  - Nếu nộp đúng hạn (trong `DurationMinutesSnapshot + 2 phút ân hạn`): ghi nhận các lựa chọn gửi lên rồi chấm. Nếu quá hạn: **từ chối nhận thêm đáp án mới**, chấm điểm theo các lựa chọn đã được auto-save trước mốc hết giờ trong `AttemptAnswers.SelectedAnswer`.
  - Khi `AutoSubmitExpiredAttemptsAsync` chạy trong ngữ cảnh Admin sửa bài: chỉ chốt điểm & đặt `AIExplanationStatus = 'Pending'` cho câu sai (tuyệt đối không gọi Gemini API trong luồng của Admin); khi học viên mở xem kết quả mới kích hoạt gọi Gemini giải thích.

#### [M2] Chưa phân định hết các trường hợp quyền truy cập `Quiz Hidden` và trạng thái `Enrollment`
- **Vấn đề:** v1.9 đã quy định học viên cũ có `QuizId` trong `RequiredQuizIdsSnapshot` được làm `Quiz Hidden`, nhưng chưa nêu rõ 2 biên còn lại:
  1. Học viên cũ đang có lượt **`InProgress`** trên một **Quiz KHÔNG bắt buộc** (không nằm trong `RequiredQuizIdsSnapshot`) mà Admin vừa chuyển Quiz đó sang `Hidden`.
  2. Học viên có `Enrollment.Status` là `Revoked` hoặc `Expired` cố truy cập URL làm bài hoặc nộp lượt `InProgress`.
- **Phương án xử lý:**
  - **Chỉ cho phép bắt đầu làm bài / nộp bài khi `Enrollment.Status == 'Active'`** (nếu `Revoked`/`Expired` thì chặn ở phía Server theo `BR-04`, `BR-13`).
  - Với học viên có `Enrollment.Status == 'Active'` đối với một `Quiz` có `Status == 'Hidden'`:
    - Nếu `QuizId` **nằm trong `RequiredQuizIdsSnapshot`**: được phép bắt đầu lượt mới, tiếp tục `InProgress`, nộp bài và xem lại lịch sử.
    - Nếu `QuizId` **KHÔNG nằm trong `RequiredQuizIdsSnapshot`**: không cho bắt đầu lượt mới, nhưng **vẫn cho tiếp tục hoàn thành & nộp lượt `InProgress` đã mở trước đó** và **vẫn cho xem lại lịch sử các lượt `Submitted`** của mình.

#### [M3] Chưa quy định chống tạo nhiều lượt `InProgress` song song cho cùng `(UserId, QuizId)`
- **Vấn đề:** Nếu học viên mở 2 tab cùng bấm "Bắt đầu làm bài" trên 1 Quiz, hệ thống có thể sinh 2 bản ghi `QuizAttempts` trạng thái `InProgress` song song cho cùng 1 học viên và cùng 1 bài kiểm tra.
- **Phương án xử lý:**
  - Trong `StartAttemptAsync` (sau khi đã giữ khóa `Courses → Quizzes`), kiểm tra xem `(UserId, QuizId)` có sẵn lượt `QuizAttempts` ở trạng thái `InProgress` chưa:
    - Nếu có và đã quá hạn thời lượng → gọi `AutoSubmitExpiredAttemptsAsync` chốt lượt cũ trước rồi mới tạo lượt mới.
    - Nếu có và **còn hạn** → **trả về chính `AttemptId` đang `InProgress` đó** để học viên tiếp tục làm bài (không tạo thêm lượt rác).
  - *(Không cần thêm bảng mới; có thể cân nhắc bổ sung Filtered Unique Index `UX_QuizAttempts_UserId_QuizId_InProgress` nếu muốn khóa ở tầng CSDL, nhưng để giữ đúng 12 Unique Index đã thống nhất thì kiểm soát nguyên tử ngay bên trong Transaction khóa `Quizzes(Z)` là đã hoàn toàn an toàn vì mọi `StartAttemptAsync` trên `Quiz Z` đều được tuần tự hóa bởi `UPDLOCK, HOLDLOCK` trên `Quizzes(Z)`!)*

---

### C. Mức độ MINOR (3 vấn đề — Bổ sung để thiết kế & demo hoàn hảo)

#### [m1] Lọc màn hình Lịch sử học (`FR-LMS-06`) & Auto-save câu trả lời tạm thời (SRS Mục 9.1)
- Vì `LearningProgresses` khởi tạo sẵn dòng `NotStarted` với `FirstAccessedAt = NULL` lúc kích hoạt `Enrollment`, màn hình **Lịch sử học tập** (`FR-LMS-06`) cần lọc tường minh `WHERE FirstAccessedAt IS NOT NULL ORDER BY UpdatedAt DESC` để không liệt kê bài chưa từng mở.
- Bổ sung rõ API/Action `SaveAnswerAsync(attemptId, questionId, selectedAnswer)` (auto-save mỗi khi học viên chọn phương án trong lúc `InProgress` còn hạn) để thỏa mãn trọn vẹn ngoại lệ trang 14 SRS (*"Học viên tải lại trang khi đang làm bài"*).

#### [m2] Tối ưu gọi Gemini API theo lô (Batch) & Chống tạo đơn `Pending` trùng lặp
- **Gemini AI (`FR-AI-07`, `FR-AI-09`):** Khi giải thích các câu làm sai sau khi nộp bài, gom tất cả câu sai của lượt thi gửi **theo lô (batch tối đa 5–10 câu/request)** với đầu ra JSON có cấu trúc ánh xạ theo `AnswerId` (thay vì gọi 1 HTTP request cho từng câu riêng lẻ) nhằm giảm tối đa rủi ro vượt giới hạn RPM của Gemini Free Tier; vẫn giữ nút "Thử lại giải thích AI" cho từng câu ở trạng thái `Failed`.
- **Tạo đơn hàng (`FR-ORD-02`):** Trước khi tạo `Order` mới cho `(UserId, CourseId)`: (1) nếu đã có `Enrollment.Status == 'Active'` → chặn mua trùng, chuyển vào trang học; (2) nếu đã có `Order` trạng thái `Pending` còn hiệu lực → chuyển hướng lại trang thanh toán của đơn `Pending` đó thay vì tạo nhiều đơn `Pending` rác.

#### [m3] Đồng bộ 2 cột non-key trong mã Mermaid ERD Mục 4.2
- Bổ sung hiển thị 2 cột `Quizzes.ShowAnswersAfterSubmit` và `QuizAttempts.MaxScore` vào khối mã Mermaid ERD ở Mục 4.2 cho đồng bộ 100% với Mục 7 và hình [erd_18_tables_v1_9.png](file:///C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/erd_18_tables_v1_9.png) *(chỉ bổ sung hiển thị thuộc tính, không thay đổi 18 bảng, 29 FK hay 12 Unique Index)*.

---

## 3. Tóm tắt những nội dung cần cập nhật vào tài liệu thiết kế (lên bản chốt v2.0)

> **Lưu ý:** Toàn bộ các chỉnh sửa trên **KHÔNG thêm bảng mới**, **KHÔNG thay đổi 29 FK**, **KHÔNG thay đổi 12 Unique / Filtered Unique Index**, **KHÔNG thay đổi 1 CHECK Constraint (`ISJSON(..., ARRAY) = 1`)** và **KHÔNG thay đổi 4 quyết định kỹ thuật (1A, 2A, 3A, 4A)**.

1. **Mục 2.4.4 (Thứ tự khóa toàn cục & EF Core Transaction Strategy):**
   - Nâng cấp thứ tự khóa toàn cục lên **5 bậc**: `Orders (ASC) → Questions (ASC) → Courses (ASC) → Quizzes (ASC) → QuizAttempts (ASC)`.
   - Chuẩn hóa `StartAttemptAsync` theo đúng thứ tự `Questions (ASC) → Courses (ASC) → Quizzes (ASC)` kèm Post-Lock Verification (`Quiz.CourseId` và tập `QuestionIds`) + tái sử dụng lượt `InProgress` còn hạn.
   - Bổ sung quy trình khóa `QuizAttempts(AttemptId)` (Bậc 5) cho `SubmitAttemptAsync` & `AutoSubmitExpiredAttemptsAsync`, tách Gemini API ra ngoài Transaction.
   - Bổ sung quy chuẩn tương thích **EF Core Execution Strategy**: tắt `EnableRetryOnFailure()` toàn cục và đóng gói toàn bộ Transaction + Retry (`1205` & stale-lock) trong 1 helper duy nhất `ITransactionExecutor` (luôn gọi `ChangeTracker.Clear()` trước mỗi lần thử).
2. **Mục 2.4.5 (Điều kiện điểm & Quyền `Quiz Hidden` & Auto-save):**
   - Thêm điều kiện `QuizQuestions.Score > 0`, `0 < PassScore <= 100`, `DurationMinutes > 0` (nếu có), chặn xuất bản & chặn thi khi `MaxScore <= 0`.
   - Làm rõ 3 điểm kích hoạt `AutoSubmitExpiredAttemptsAsync`, chấm theo auto-save khi quá hạn, và `SaveAnswerAsync`.
   - Làm rõ quyền truy cập `Quiz Hidden` cho cả Quiz bắt buộc lẫn lượt `InProgress` của Quiz không bắt buộc, và chặn mọi thao tác thi khi `Enrollment.Status != 'Active'`.
3. **Mục 2.3, 2.6, 2.7 & 4.2 (Hoàn thiện Minor):**
   - Ghi rõ lọc `FirstAccessedAt IS NOT NULL` cho Lịch sử học (`FR-LMS-06`).
   - Ghi rõ chiến lược gọi Gemini batch theo lượt thi & chống tạo đơn `Pending` trùng / chặn mua khóa đã có `Enrollment Active`.
   - Bổ sung hiển thị `ShowAnswersAfterSubmit` và `MaxScore` trong mã Mermaid ERD Mục 4.2.

---

## 4. Kết luận cuối cùng

> [!WARNING]
> **KẾT LUẬN: CHƯA SẴN SÀNG CHUYỂN NGAY SANG GIAI ĐOẠN 3.**

- **Cấu trúc CSDL (18 bảng, 29 FK, 12 Unique/Filtered Unique Index, 1 CHECK Constraint SQL Server 2022):** **ĐÃ HOÀN HẢO VÀ CHỐT ĐƯỢC NGAY** (không có lỗi cấu trúc bảng, FK hay ERD nào).
- **Lý do chưa nên nhảy ngay sang Giai đoạn 3:** Còn **3 vấn đề Critical** (`[C1]` đồng nhất thứ tự khóa `StartAttemptAsync`, `[C2]` chặn `MaxScore <= 0` gây chia cho 0, `[C3]` khóa chống nộp bài đồng thời + tương thích EF Core Execution Strategy) và **3 vấn đề Major** (`[M1]`–`[M3]`) ở tầng Service. Nếu cập nhật ngay toàn bộ các điểm này vào [phase2_design_document.md](file:///C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/phase2_design_document.md) thành **bản chốt v2.0 (Final)** — chỉ mất 1 bước đồng bộ tài liệu — thì toàn bộ thiết kế sẽ **đạt 100% tiêu chuẩn sẵn sàng chuyển sang Giai đoạn 3** mà không lo phát sinh lỗi kiến trúc khi viết code EF Core.
