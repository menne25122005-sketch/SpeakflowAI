# GIAI ĐOẠN 2: PHÂN TÍCH NGHIỆP VỤ, KIẾN TRÚC HỆ THỐNG & THIẾT KẾ CSDL (v2.0 – Final)

**Đề tài:** Xây dựng nền tảng quản lý học tập trực tuyến và phân phối khóa học tiếng Anh qua video, ứng dụng AI hỗ trợ kiểm tra đánh giá  
**Project:** `EnglishLabAI` (ASP.NET Core MVC – .NET 10.0.101 | SQL Server 2022 Express `.\SQLEXPRESS`)  
**Database dự kiến:** `EnglishLabAIDB` (**18 bảng** — giữ nguyên theo mô hình SRS)  
**Tổng ràng buộc:** **29 Khóa ngoại (FK)** | **12 Unique / Filtered Unique Index** (9 chuẩn + 3 Filtered) | **1 CHECK Constraint** (`ISJSON(..., ARRAY) = 1`)  
**Căn cứ:** Tài liệu SRS Phiên bản 1.0, 4 phương án kỹ thuật đã chốt (**1A, 2A, 3A, 4A**) và **Bản chốt cuối cùng v2.0 (Final)** sau khi xử lý toàn bộ 3 Critical (`C1–C3`), 3 Major (`M1–M3`) và 3 Minor (`m1–m3`) từ báo cáo rà soát kỹ thuật.

---

## 1. Tóm tắt các quyết định kỹ thuật đã chốt (Cơ sở thiết kế)

| Hạng mục | Quyết định đã chốt | Tác động trực tiếp đến kiến trúc & CSDL |
|---|---|---|
| **Video (1A)** | Upload MP4 cục bộ (`wwwroot/uploads/videos`) + Nhúng link (YouTube / URL MP4). SQL Server chỉ lưu metadata và đường dẫn, **không lưu file BLOB**. | Bảng `Lessons` và `Courses` lưu `VideoSourceType` (`Upload` / `YouTube` / `ExternalUrl`) và `VideoUrl`. Trình phát phía giao diện tự chọn `<video>` HTML5 hoặc YouTube IFrame API. |
| **AI (2A)** | Google Gemini API gọi qua `HttpClient` trong .NET. Bảo mật API Key, có cơ chế xử lý lỗi/hết hạn mức. | API Key đặt trong **User Secrets** (dev) / biến môi trường, không lưu trong mã nguồn (`NFR-10`). Tách riêng `IGeminiAiService`, ghi nhật ký mọi lời gọi vào `AIRequestLogs`, lưu `AIExplanationStatus` trên từng câu sai để dự phòng & thử lại. |
| **Thanh toán (3A)** | Mã QR + Callback sandbox mô phỏng + Admin xác nhận thủ công. Chống callback lặp & đồng thời, xác minh đối chiếu chặt khi trùng khóa. | `PaymentTransactions.ProviderReference` (`UNIQUE`), `UX_PaymentTransactions_OrderId_Success`, `UX_Enrollments_UserId_CourseId`, `UX_Enrollments_OrderId`, Transaction + khóa dòng `Order` + xác minh bắt buộc khi gặp SQL `2601/2627`. |
| **Chứng chỉ (4A)** | Hoàn thành 100% bài học đã chốt + Đạt toàn bộ bài kiểm tra bắt buộc đã chốt → Tự động cấp chứng chỉ PDF, mã duy nhất, có thể tra cứu. | `LearningProgresses` chốt tập bài học bắt buộc; `Enrollments.RequiredQuizIdsSnapshot` chốt danh sách Quiz bắt buộc và khóa bất biến cấu hình Quiz/Question liên quan; chặn cấp chứng chỉ nếu danh sách bài học bắt buộc rỗng; `Certificates` đặt `UNIQUE (CertificateCode)` và `UNIQUE (UserId, CourseId)`. |

---

## 2. Phân tích nghiệp vụ & Đồng bộ quy trình các Service

### 2.1. Quy trình khép kín tổng quát

```mermaid
flowchart LR
    A["Khách xem khóa học Published và Preview"] --> B["Đăng ký / Đăng nhập"]
    B --> C["Tạo Order (Pending)"]
    C --> D["Thanh toán QR / Sandbox Callback / Admin duyệt"]
    D --> E["Kích hoạt Enrollment: Chốt LearningProgresses và RequiredQuizIdsSnapshot"]
    E --> F["Học Video và Tài liệu"]
    F --> G["Làm Quiz (Snapshot câu hỏi, Chấm tự động, AI giải thích)"]
    G --> H{"Bài học > 0, 100% Completed và Đạt đủ Quiz Snapshot?"}
    H -- "Có" --> I["Tự động cấp Certificate và Tải PDF"]
    H -- "Chưa" --> F
```

### 2.2. Quy trình `Enrollment` (Kích hoạt lần đầu & Tái kích hoạt)

#### A. Kích hoạt lần đầu (tạo `Enrollment` mới với `Status = 'Active'`):
Ngay trong cùng Database Transaction kích hoạt `Enrollment` cho cặp `(UserId, CourseId)`:
1. **Khóa đồng bộ theo phân cấp toàn cục (`Orders → Courses`):** Thực hiện khóa dòng `Orders` (nếu đi từ thanh toán) rồi khóa dòng `SELECT CourseId FROM Courses WITH (UPDLOCK, HOLDLOCK) WHERE CourseId = @CourseId` (tuân thủ nghiêm ngặt thứ tự khóa toàn cục **5 bậc** `Orders → Questions → Courses → Quizzes → QuizAttempts` ở Mục 2.4.4 để ngăn vòng chờ AB–BA và tuần tự hóa với mọi thao tác chỉnh sửa `Quiz`/`QuizQuestions`/`Question`).
2. **Kiểm tra danh sách bài học bắt buộc không rỗng:**
   - Truy vấn danh sách bài học thuộc khóa học thỏa mãn `CourseSections.IsActive == 1 && Lessons.IsActive == 1 && Lessons.IsCountedForProgress == 1`.
   - Nếu danh sách **rỗng** (`Count == 0`): từ chối kích hoạt, ghi log lỗi cấu hình khóa học để Admin xử lý, không tạo `Enrollment` với tập điều kiện rỗng.
3. **Chốt danh sách bài học bắt buộc (`LearningProgresses`):**
   - Khởi tạo các dòng `LearningProgresses` cho toàn bộ bài học trên với `Status = 'NotStarted'`, `ProgressPercent = 0`, `LastPositionSeconds = 0`, **`FirstAccessedAt = NULL`**.
4. **Chốt và xác thực chặt chẽ `RequiredQuizIdsSnapshot` (`EnrollmentService`):**
   - Truy vấn danh sách `QuizId` thuộc đúng `CourseId` thỏa mãn `Quizzes.Status == 'Published' && Quizzes.IsRequiredForCertificate == 1`.
   - **Kiểm tra tính hợp lệ của từng Quiz bắt buộc (`C2`):** Mỗi Quiz được chốt phải có ít nhất 1 câu hỏi trong `QuizQuestions` và tổng điểm `SUM(QuizQuestions.Score) > 0`; nếu phát hiện Quiz bắt buộc rỗng/tổng điểm `<= 0` → từ chối kích hoạt & ghi log lỗi cấu hình để tránh kẹt chứng chỉ học viên.
   - **Quy tắc xác thực từng phần tử JSON (áp dụng cả lúc ghi và lúc đọc/kiểm tra bằng `JsonDocument`):**
     1. Giá trị gốc bắt buộc là JSON Array (`JsonValueKind.Array`).
     2. Từng phần tử bắt buộc là **JSON number** (`JsonValueKind.Number`) — **từ chối** `string`, `boolean`, `null`, `object`, `array`.
     3. Phải là **số nguyên** nằm trong phạm vi **`INT`** (`TryGetInt32(out int id)` thành công và chuỗi JSON thô không chứa dấu `.` hay ký hiệu khoa học `e`/`E` — từ chối mọi số thập phân như `1.5`, `1.0`).
     4. Phải là **số nguyên dương** (`id > 0`).
     5. **Không có `QuizId` trùng lặp** (kiểm tra bằng `HashSet<int>`).
     6. Mọi `QuizId` phải **tồn tại trong `Quizzes` và thuộc đúng `CourseId`** của `Enrollment` đó.
   - Serialize thành chuỗi JSON Array chuẩn (ví dụ `[2,5]` hoặc `[]`) lưu vào **`Enrollments.RequiredQuizIdsSnapshot`** (được bảo vệ ở tầng SQL Server 2022 bởi `CHECK (ISJSON([RequiredQuizIdsSnapshot], ARRAY) = 1)`).
   - Học viên mới đăng ký về sau sẽ nhận `LearningProgresses` và `RequiredQuizIdsSnapshot` theo cấu hình đang hoạt động tại thời điểm kích hoạt mới.

#### B. Tái kích hoạt `Enrollment` (từ `Revoked` hoặc `Expired` trở lại `Active`):
Khi Admin hoặc luồng gia hạn tái kích hoạt một `Enrollment` đã từng bị `Revoked` hoặc `Expired`:
1. **Giữ nguyên toàn bộ `LearningProgresses`** đã có của cặp `(UserId, CourseId)`.
2. **Giữ nguyên `RequiredQuizIdsSnapshot` ban đầu** đã chốt ở lần kích hoạt đầu tiên — **tuyệt đối không ghi đè dữ liệu snapshot cũ**.
3. **Không tự động bổ sung bài học mới hoặc Quiz mới** (được Admin thêm sau lần đăng ký ban đầu) vào điều kiện hoàn thành của học viên đó.
4. **Không ghi đè** `ProgressPercent`, `Status`, `LastPositionSeconds`, `FirstAccessedAt` hay `CompletedAt` đã ghi nhận trước đó.
5. Chỉ cập nhật `Enrollment.Status = 'Active'` (và gia hạn `ExpiresAt` nếu có) kèm ghi `AuditLogs` nếu do Admin thao tác.

### 2.3. Quy trình `CourseService` & `LearningProgressService` (Quyền truy cập khi Chương/Bài ẩn & Chống mẫu số bằng 0)

1. **Điều kiện xuất bản khóa học (`CourseService`):**
   - Không cho phép chuyển `Courses.Status` sang `'Published'` nếu khóa học **không có ít nhất 1 bài học** thỏa mãn `CourseSections.IsActive == 1 && Lessons.IsActive == 1 && Lessons.IsCountedForProgress == 1`.
2. **Chính sách bảo vệ cấu trúc Khóa học – Chương – Bài học khi đã có học viên (`CourseService`):**
   - Mọi thao tác sửa/ẩn/xóa/xuất bản cấu trúc khóa học trong `CourseService` đều mở Database Transaction, **khóa tuần tự từng dòng `Courses` liên quan theo `CourseId ASC`** (`WITH (UPDLOCK, HOLDLOCK)` — tuân thủ Bậc 3 của thứ tự khóa toàn cục), sau đó mới truy vấn lại `Enrollments` và `LearningProgresses` từ CSDL để kiểm tra:
   - **Khóa chưa có `Enrollment`:** Admin được phép tự do thêm/sửa/xóa cứng/ẩn (`IsActive = 0`) chương, bài học, di chuyển chương/bài và đổi `IsCountedForProgress`.
   - **Khóa ĐÃ có `Enrollment` / bài học đã có `LearningProgresses`:**
     - **Không cho phép thay đổi `Lessons.SectionId`** nếu bài học đã tồn tại bất kỳ bản ghi nào trong `LearningProgresses`.
     - **Không cho phép thay đổi `CourseSections.CourseId`** nếu chương đã có ít nhất 1 bài học được ghi nhận trong `LearningProgresses`.
     - **Không cho phép mọi thao tác làm thay đổi quan hệ giữa bài học đã được snapshot và khóa học ban đầu** (chặn xóa cứng, chặn đổi `IsCountedForProgress`, chặn ẩn `IsActive = 0` đối với chương/bài đang tính tiến độ làm sai lệch điều kiện hoàn thành của học viên cũ).
     - **Hướng xử lý cho Admin:** Nếu cần thay đổi cấu trúc khóa học, Admin tạo chương hoặc bài học mới (hoặc chuyển khóa cũ sang `Courses.Status = 'Hidden'` để ngừng bán mới và tạo phiên bản khóa học mới).
3. **Quyền truy cập chương (`CourseSections.IsActive = 0`) và bài học (`Lessons.IsActive = 0`) bị ẩn:**
   - **Khách truy cập & Học viên mới (chưa có `Enrollment` hiệu lực):**
     - Luôn lọc chặt `Courses.Status == 'Published' && CourseSections.IsActive == 1 && Lessons.IsActive == 1`.
     - Chương bị ẩn (`CourseSections.IsActive = 0`) và toàn bộ bài học thuộc chương đó không hiển thị, không cho xem preview và không được đưa vào `LearningProgresses` của `Enrollment` mới.
   - **Học viên đã có `Enrollment.Status = 'Active'` (học viên cũ):**
     - **Tuyệt đối không dùng điều kiện cứng `WHERE CourseSections.IsActive = 1`** khi tải chương trình học hoặc kiểm tra quyền mở bài học của học viên cũ.
     - Một `CourseSection` được hiển thị cho học viên cũ nếu `section.IsActive == true` **HOẶC** chương đó chứa ít nhất 1 `Lesson` đã được chốt trong `LearningProgresses` của học viên đó (`enrolledLessonIds`).
     - Một `Lesson` được hiển thị và cho phép truy cập học đầy đủ (video, tài liệu, lưu tiến độ) nếu `(section.IsActive && lesson.IsActive)` **HOẶC** `enrolledLessonIds.Contains(lesson.LessonId)`.
4. **Công thức tính tiến độ an toàn (`LearningProgressService`):**
   - Tập bài học bắt buộc của học viên $u$ trong khóa học $c$:
     $$L_{\text{req}}(u, c) = \{ l \in \text{Lessons}(c) \mid l.\text{IsCountedForProgress} = 1 \text{ và } (u, l) \in \text{LearningProgresses} \}$$
   - **Chống chia cho 0:** Nếu $|L_{\text{req}}(u, c)| = 0$, hàm trả về `0.00%` (không chia cho 0, không bao giờ tự đạt 100%).
   - Nếu $|L_{\text{req}}(u, c)| > 0$:
     $$\text{Tiến độ (\%)} = \frac{|\{ l \in L_{\text{req}}(u, c) \mid \text{Status}(u, l) = \texttt{Completed} \}|}{|L_{\text{req}}(u, c)|} \times 100\%$$
   - Không bao giờ tự loại bài học chưa hoàn thành khỏi $L_{\text{req}}(u, c)$ chỉ vì `IsActive = 0`.
   - `FirstAccessedAt` giữ nguyên `NULL` ở trạng thái `NotStarted`, chỉ gán `GETUTCDATE()` ở lần đầu tiên học viên thực sự mở bài học.
   - **Lọc màn hình Lịch sử học tập (`FR-LMS-06`, `m1`):** Truy vấn lịch sử học của học viên bắt buộc lọc **`WHERE FirstAccessedAt IS NOT NULL ORDER BY UpdatedAt DESC`** để không hiển thị nhầm các bản ghi `NotStarted` được khởi tạo sẵn lúc đăng ký khóa học nhưng học viên chưa từng mở.

### 2.4. Quy trình `QuizService` & `QuestionService` (Bảo toàn cấu hình Quiz bắt buộc đã chốt, nhất quán Course–Lesson & Snapshot câu hỏi)

1. **Kiểm tra tính hợp lệ & nhất quán của `Quiz` (`QuizService`, `C2`):**
   - Khi tạo mới hoặc cập nhật `Quiz`: nếu `Quiz.LessonId != NULL`, bắt buộc truy vấn `Lesson` kèm `CourseSection` và xác minh **`Lesson.CourseSection.CourseId == Quiz.CourseId`**. Từ chối lưu nếu bài học không thuộc đúng khóa học của bài kiểm tra.
   - **Ràng buộc giá trị hợp lệ (chống chia cho 0 & Quiz rỗng):**
     - `QuizQuestions.Score`: bắt buộc **`> 0`** (từ chối điểm `<= 0`).
     - `Quizzes.PassScore`: bắt buộc **`0 < PassScore <= 100`**.
     - `Quizzes.DurationMinutes`: nếu khác `NULL`, bắt buộc **`> 0`**.
     - **Điều kiện xuất bản `Quiz` (`Status = 'Published'`):** Chặn chuyển `Quizzes.Status` sang `'Published'` nếu `Quiz` chưa có ít nhất 1 câu hỏi `Active` trong `QuizQuestions` hoặc tổng điểm **`SUM(QuizQuestions.Score) <= 0`**.
2. **Bảo toàn cấu hình bài kiểm tra bắt buộc đối với học viên cũ (giữ nguyên 18 bảng):**
   - **Cách xác định Quiz đã bị khóa cấu hình (`IsQuizLockedByEnrollmentAsync(int quizId)`):**
     - Kiểm tra `quizId` có xuất hiện trong mảng JSON `Enrollments.RequiredQuizIdsSnapshot` của **TẤT CẢ các bản ghi `Enrollment` bất kể trạng thái (`Active`, `Expired`, `Revoked`, `Inactive`)** — tuyệt đối **không lọc theo `Status`** và không bỏ qua snapshot chỉ vì `Enrollment` đã đổi trạng thái.
     - **Quy tắc truy vấn `OPENJSON` an toàn (không chỉ dùng `TRY_CAST`):** Bắt buộc kiểm tra đồng thời cột **`j.[type] = 2`** (JSON number trong SQL Server `OPENJSON`), loại trừ số thập phân/khoa học (`CHARINDEX('.', j.[value]) = 0 AND CHARINDEX('e', LOWER(j.[value])) = 0`) và đối chiếu số nguyên dương trong phạm vi `INT` (`TRY_CONVERT(INT, j.[value]) = @QuizId AND TRY_CONVERT(INT, j.[value]) > 0`).
   - **Ma trận thuộc tính bị KHÓA vs được phép chỉnh sửa khi `IsQuizLockedByEnrollmentAsync(quizId) == true`:**
     - **KHÔNG cho phép chỉnh sửa / xóa:**
       1. **`Quizzes.PassScore`** — bảo toàn ngưỡng điểm đạt ban đầu.
       2. **`Quizzes.CourseId`** và **`Quizzes.LessonId`** — bảo toàn liên kết khóa học/bài học ban đầu.
       3. **`Quizzes.DurationMinutes`** — bảo toàn thời lượng làm bài ban đầu.
       4. **`Quizzes.ShowAnswersAfterSubmit`** — bảo toàn chính sách hiển thị đáp án sau khi nộp (`FR-QUIZ-08`) nhất quán cho toàn bộ học viên đã đăng ký.
       5. **`QuizQuestions`**: không cho thêm câu hỏi, xóa câu hỏi, đổi trọng số **`Score`** và **không cho đổi thứ tự `SortOrder`** (bảo toàn nguyên vẹn cấu trúc và thứ tự đề thi).
       6. **`Questions` thuộc Quiz đã khóa**: không cho sửa **`Content`**, **`OptionsJson`**, **`CorrectAnswer`**, **`Explanation`**, không cho gỡ liên kết khỏi Quiz đã khóa.
       7. **Xóa cứng** `Quiz` hoặc bất kỳ `Question` nào đang thuộc `Quiz` đã khóa.
     - **VẪN cho phép chỉnh sửa:**
       1. **`Quizzes.Status = 'Hidden'`** — ngừng hiển thị cho học viên mới và loại khỏi `RequiredQuizIdsSnapshot` của các `Enrollment` mới (không cho chuyển ngược về `'Draft'`).
       2. **`Quizzes.IsRequiredForCertificate`** — Admin có thể tắt/bật cho các `Enrollment` **mới** về sau; **tuy nhiên** toàn bộ `Enrollment` cũ vẫn căn cứ tuyệt đối vào `Enrollments.RequiredQuizIdsSnapshot`, hoàn toàn không phụ thuộc giá trị hiện tại của `Quizzes.IsRequiredForCertificate` (và việc tắt `IsRequiredForCertificate = 0` không mở khóa các trường bị khóa ở trên).
       3. **`Quizzes.Title`** và **`Quizzes.Description`** — chỉ cập nhật thông tin hiển thị, không thay đổi nội dung đánh giá hay điều kiện chấm điểm.
     - **Quyền của học viên cũ & hướng xử lý cho Admin:** Học viên cũ có `QuizId` trong `RequiredQuizIdsSnapshot` vẫn được mở làm bài, nộp bài và xem lại kết quả theo đúng cấu hình ban đầu. Nếu Admin cần thay đổi cấu hình, thứ tự/bộ câu hỏi hoặc nội dung/giải thích câu hỏi, Admin ẩn Quiz cũ (`Hidden`) và **tạo Quiz mới / nhân bản Question mới** cho học viên mới.

3. **Ma trận quy tắc sửa / gỡ liên kết / xóa `Question` & Bảo toàn lịch sử `AttemptAnswers` (`QuestionService`):**

   | Trạng thái tham chiếu của `Question` | Sửa `Content` / `OptionsJson` / `CorrectAnswer` / `Explanation` | Gỡ liên kết `QuizQuestions` | Chuyển `Status = 'Inactive'` | Xóa cứng `Question` |
   |---|---|---|---|---|
   | **1. Đang thuộc ít nhất 1 `Quiz` đã bị snapshot** | **KHÔNG** | **KHÔNG** (với Quiz đã khóa) | **Được phép** *(ngừng dùng cho Quiz mới; không ảnh hưởng Quiz đã khóa)* | **KHÔNG** |
   | **2. Chỉ thuộc các `Quiz` CHƯA khóa (chưa có `AttemptAnswers`)** | **Được phép** *(sau khi khóa và xác minh tất cả Quiz liên quan)* | **Được phép** *(sau khi khóa đồng bộ & kiểm tra lại trạng thái mọi Quiz liên quan)* | **Được phép** | **KHÔNG xóa trực tiếp** khi còn FK `QuizQuestions` *(phải gỡ hết liên kết trước)* |
   | **3. Đã được `AttemptAnswers` tham chiếu (KHÔNG thuộc Quiz đã snapshot)** | **Được phép** *(theo quy tắc nghiệp vụ; **tuyệt đối không cập nhật ngược** các cột snapshot trong `AttemptAnswers`)* | **Được phép** *(nếu Quiz liên quan chưa bị khóa)* | **Được phép** | **KHÔNG** *(bảo toàn lịch sử thi & FK `ON DELETE NO ACTION`)* |
   | **4. Không còn `QuizQuestions` và chưa có `AttemptAnswers`** | **Được phép** | *(Không có liên kết)* | **Được phép** | **Được phép** *(sau khi khóa `Questions(Q)` và xác minh lại từ CSDL trong cùng Transaction)* |

   - **Quy tắc bảo toàn lịch sử `AttemptAnswers`:** Các cột `QuestionContentSnapshot`, `OptionsJsonSnapshot`, `CorrectAnswerSnapshot` trong `AttemptAnswers` là **bất biến vĩnh viễn** sau khi chụp — hệ thống tuyệt đối không bao giờ cập nhật ngược dù câu hỏi gốc trong `Questions` được chỉnh sửa sau đó; `Question` đã có `AttemptAnswers` không bao giờ được xóa cứng.

4. **Cơ chế đồng bộ Transaction, Thứ tự khóa toàn cục 5 bậc & Tương thích EF Core Execution Strategy (`C1`, `C3`):**
   - **Thứ tự khóa toàn cục bắt buộc (Strict Global Lock Hierarchy — 5 bậc):**
     > **Bậc 1: `Orders` (`OrderId ASC`) → Bậc 2: `Questions` (`QuestionId ASC`) → Bậc 3: `Courses` (`CourseId ASC`) → Bậc 4: `Quizzes` (`QuizId ASC`) → Bậc 5: `QuizAttempts` (`AttemptId ASC`)**
     *(Riêng `AIQuestionDraftService` khóa độc lập trên `AIQuestionDrafts(DraftId)` — không giao cắt với 5 bậc trên).*
   - **Nguyên tắc thi hành khóa & Phạm vi bảo đảm chống Deadlock:**
     1. **Khóa từng dòng theo ID tăng dần:** Khi thao tác cần khóa nhiều bản ghi trong cùng một bảng (nhiều `QuestionId`, `CourseId`, `QuizId`, `AttemptId`), Service phải sắp xếp `Distinct().OrderBy(id => id)` rồi **thực thi khóa tuần tự từng dòng theo từng ID tăng dần** bằng `WITH (UPDLOCK, HOLDLOCK)` — **không dựa riêng vào `ORDER BY`** trong một câu `WHERE Id IN (...)` để khẳng định thứ tự lấy khóa của SQL Server.
     2. **Không đảo ngược thứ tự:** Không có bất kỳ luồng nào được phép lấy khóa bảng bậc sau rồi quay ngược lại lấy khóa bảng bậc trước. Được phép bỏ qua bậc không cần thiết nhưng phải giữ đúng chiều tăng dần của các bậc còn lại.
     3. **Kiểm tra lại dữ liệu từ CSDL sau khi lấy đủ khóa:** Mọi kiểm tra trạng thái (`Quiz.CourseId`, tập `QuestionIds`, `QuizQuestions`, `AttemptAnswers`, `IsQuizLockedByEnrollmentAsync`, `HasActiveInProgressAttemptAsync`, `QuizAttempt.Status`) bắt buộc đọc mới từ CSDL **sau khi đã giữ đủ khóa**, tuyệt đối không dùng dữ liệu cũ đọc trước Transaction.
     4. **Phạm vi bảo đảm & điều kiện tránh Deadlock (không khẳng định deadlock bằng 0%):** Việc mọi luồng cùng tuân thủ nghiêm ngặt thứ tự 5 bậc tăng dần và khóa tuần tự từng ID tăng dần giúp **triệt tiêu deadlock dạng vòng chờ AB–BA ở tầng khóa dòng nghiệp vụ** với điều kiện không có luồng nào phá vỡ thứ tự khóa hoặc tự ý khóa bảng ngược chiều. Tuy nhiên, ở tầng nội bộ SQL Server vẫn có thể phát sinh deadlock hiếm gặp (mã lỗi **`1205`**) do tranh chấp trên Non-Clustered Index, Foreign Key lookup hoặc Lock Escalation — do đó hệ thống bắt buộc kết hợp cơ chế Transaction Retry an toàn bên dưới.
   - **Quy trình khóa đồng bộ thống nhất của tất cả các Service:**
     - **Luồng 1 (`OrderPaymentService` / `EnrollmentService` — Kích hoạt `Enrollment` mới cho đơn `O`, khóa `C`):**
       - Thứ tự khóa: **Bậc 1 (`Orders(O)`) → Bậc 3 (`Courses(C)`)**.
       - Kiểm tra bài học bắt buộc `> 0` và mọi Quiz bắt buộc có `SUM(Score) > 0` → xác thực chặt chẽ JSON Array `RequiredQuizIdsSnapshot` → ghi `Enrollments` + `LearningProgresses` → Commit.
     - **Luồng 2A (`QuizService` — Mọi thao tác sửa cấu hình `Quiz Z` không tác động `QuizQuestions`, hoặc xóa `Quiz Z`):**
       - Thứ tự khóa: **Bậc 3 (`Courses` từng dòng `CourseId ASC`) → Bậc 4 (`Quizzes(Z)`) → Bậc 5 (`QuizAttempts` quá hạn từng dòng `AttemptId ASC` khi chạy auto-submit)**.
       - Khóa `Courses` (gồm `[OldCourseId, NewCourseId]` tăng dần nếu đổi khóa) → khóa `Quizzes(Z)` → xác minh lại `Quiz.CourseId` khớp khóa đã lấy (nếu lệch do luồng khác vừa chuyển khóa → Rollback & Retry) → gọi `AutoSubmitExpiredAttemptsAsync(Z)` (khóa Bậc 5 tăng dần, **không gọi Gemini**) → gọi `IsQuizLockedByEnrollmentAsync(Z)` và `HasActiveInProgressAttemptAsync(Z)` → cập nhật & Commit nếu hợp lệ.
     - **Luồng 2B (`QuizService` — Thêm/xóa `QuizQuestions` hoặc sửa `Score`/`SortOrder` của `Quiz Z` thuộc khóa `C`, liên quan tập `QuestionIds`):**
       - Thứ tự khóa: **Bậc 2 (`Questions` từng dòng `QuestionId ASC`) → Bậc 3 (`Courses(C)`) → Bậc 4 (`Quizzes(Z)`) → Bậc 5 (`QuizAttempts` quá hạn theo `AttemptId ASC`)**.
       - Xác minh `Quiz.CourseId == C`, xác minh `Questions` tồn tại & `Active` (khi thêm mới), xác minh `Score > 0`, gọi `AutoSubmitExpiredAttemptsAsync(Z)`, `IsQuizLockedByEnrollmentAsync(Z)` và `HasActiveInProgressAttemptAsync(Z)` → cập nhật & Commit nếu hợp lệ.
     - **Luồng 2C (`QuizService` — Học viên bắt đầu làm bài `StartAttemptAsync(userId, quizId)`, `C1`, `M3`):**
       - **Mọi luồng tạo lượt thi bắt buộc tuân thủ quy trình khóa đồng bộ sau (đồng nhất hoàn toàn với `QuestionService` và `QuizService 2B`):**
       - *Pre-read (ngoài khóa):* Đọc `expectedCourseId = Quiz.CourseId` và tập `expectedQuestionIds` từ `QuizQuestions WHERE QuizId = Z` (`Distinct().OrderBy(id => id)`).
       - *Thứ tự khóa:* **Bậc 2 (`Questions` từng dòng theo `expectedQuestionIds ASC`) → Bậc 3 (`Courses(expectedCourseId)`) → Bậc 4 (`Quizzes(Z)`) → Bậc 5 (`QuizAttempts` `InProgress` của `(userId, Z)` theo `AttemptId ASC` nếu cần auto-submit quá hạn)**.
       - *Xác minh lại sau khi giữ đủ khóa (Post-Lock Verification):*
         1. Đọc lại `Quiz.CourseId` từ CSDL: nếu `Quiz.CourseId != expectedCourseId` → **Rollback & Retry**.
         2. Đọc lại tập `actualQuestionIds` từ `QuizQuestions WHERE QuizId = Z`: nếu `!actualQuestionIds.SetEquals(expectedQuestionIds)` → **Rollback & Retry**.
         3. Kiểm tra quyền truy cập của học viên (`Enrollment.Status == 'Active'` và chính sách `Quiz Hidden` ở Mục 2.4.5).
         4. **Chống tạo nhiều lượt `InProgress` song song (`M3`):** Kiểm tra lượt `QuizAttempts` trạng thái `InProgress` của `(userId, Z)`: nếu đã quá hạn thì chốt bằng `AutoSubmitExpiredAttemptsAsync`; nếu **còn hạn** thì **trả về chính `AttemptId` hiện có** để học viên tiếp tục làm bài (không chèn lượt thứ 2).
         5. Xác minh `actualQuestionIds.Count > 0` và **`MaxScore = SUM(Score) > 0` (`C2`)**.
         6. Chụp **nguyên tử** toàn bộ cấu hình Quiz vào `QuizAttempts` và 6 cột snapshot từng câu hỏi vào `AttemptAnswers` → Commit.
     - **Luồng 2D (`QuizService` / `GradingService` — Nộp bài `SubmitAttemptAsync` & Tự động chốt quá hạn `AutoSubmitExpiredAttemptsAsync`, `C3`):**
       - Thứ tự khóa: **Bậc 5 (`QuizAttempts(AttemptId)` từng dòng theo `AttemptId ASC` bằng `UPDLOCK, HOLDLOCK`)** *(bỏ qua Bậc 1–4 khi học viên nộp trực tiếp; hoặc kế thừa ngay sau Bậc 4 khi gọi từ Luồng 2A/2B/2C/3)*.
       - Sau khi giữ khóa `QuizAttempts(AttemptId)`: đọc lại `attempt.Status`. Nếu đã là `'Submitted'` → **thoát sớm idempotent**, trả về kết quả đã chấm (không chấm lại, không gọi lại Gemini API).
       - Kiểm tra `attempt.MaxScore > 0`, tính `TotalScore`, `ScorePercent`, `ResultStatus` từ snapshot, đặt `Status = 'Submitted'`, `SubmittedAt = GETUTCDATE()`, đặt `AIExplanationStatus = 'Pending'` cho các câu sai (`IsCorrect = 0`), **Commit Transaction**.
       - **Sau khi Commit Transaction thành công (NGOÀI Database Transaction):** mới gọi Gemini API giải thích câu sai theo lô (batch) và gọi `CertificateService.EvaluateAndIssueAsync(userId, courseId)`. **Tuyệt đối không gọi Gemini API bên trong Database Transaction.**
     - **Luồng 3 (`QuestionService` — Sửa nội dung/giải thích, gỡ liên kết hoặc xóa `Question Q`):**
       - Thứ tự khóa: **Bậc 2 (`Questions(Q)`) → Bậc 3 (`Courses` từng dòng `CourseId ASC`) → Bậc 4 (`Quizzes` từng dòng `QuizId ASC`) → Bậc 5 (`QuizAttempts` quá hạn theo `AttemptId ASC`)**.
       - Bước 1: Khóa dòng `Questions(Q)` bằng `UPDLOCK, HOLDLOCK`.
       - Bước 2: Truy vấn mới từ CSDL các `Quiz` và `CourseId` đang sử dụng `Q` trong `QuizQuestions JOIN Quizzes`.
       - Bước 3: Khóa tuần tự từng dòng `Courses` (`CourseId ASC`), rồi từng dòng `Quizzes` (`QuizId ASC`).
       - Bước 4: Gọi `AutoSubmitExpiredAttemptsAsync` (chỉ chốt DB, không gọi Gemini), truy vấn lại `QuizQuestions`, `AttemptAnswers`, gọi `IsQuizLockedByEnrollmentAsync` và `HasActiveInProgressAttemptAsync` cho toàn bộ Quiz liên quan → áp dụng Ma trận ở Mục 2.4.3 → Commit hoặc Rollback.
     - **Luồng 4 (`CourseService` — Sửa/ẩn/xóa/xuất bản `Course`, `CourseSections`, `Lessons`):**
       - Thứ tự khóa: **Bậc 3 (`Courses` từng dòng `CourseId ASC`)** → đọc lại `Enrollments` và `LearningProgresses` từ CSDL → kiểm tra quy tắc bảo toàn cấu trúc → Commit hoặc Rollback.
   - **Tương thích EF Core Execution Strategy & Cơ chế Retry an toàn (`ITransactionExecutor`, `C3`):**
     - **Cấu hình EF Core cho `.\SQLEXPRESS` cục bộ:** **Không bật `EnableRetryOnFailure()` toàn cục** trong `UseSqlServer(...)` để tránh xung đột `InvalidOperationException` khi khởi tạo Transaction thủ công và tránh lồng 2 vòng retry. Toàn bộ giao dịch có khóa bắt buộc đi qua **duy nhất 1 thành phần `ITransactionExecutor.ExecuteInTransactionAsync(...)`**. *(Nếu về sau triển khai lên môi trường Cloud cần bật `EnableRetryOnFailure()`, phải gói toàn bộ khối transaction trong `_context.Database.CreateExecutionStrategy().ExecuteAsync(...)` và tắt vòng retry `1205` thủ công bên trong để không lặp retry).*
     - **Quy tắc bắt buộc khi Retry (tối đa 3 lần cho SQL Error `1205` hoặc *StaleLockRetryException* do lệch `CourseId`/`QuestionIds` sau khóa):**
       1. **Rollback hoàn toàn** Transaction thất bại trước khi thử lại.
       2. **Làm sạch hoàn toàn `ChangeTracker`** (`_context.ChangeTracker.Clear()`).
       3. Đợi theo độ trễ tăng dần có nhiễu ngẫu nhiên (*exponential backoff + jitter*: ~`50ms`, `150ms`, `350ms`).
       4. **Đọc lại toàn bộ dữ liệu mới nhất từ database** và lấy lại toàn bộ khóa từ đầu (tuyệt đối không tái sử dụng entity/biến trạng thái từ lần thử trước).
       5. **Tuyệt đối không đặt các tác vụ ngoại vi không idempotent** (gọi Google Gemini API, ghi file lên đĩa) bên trong khối `ITransactionExecutor`.

5. **Snapshot đầy đủ cấu hình Quiz & từng câu hỏi, Auto-save, Tự động nộp hết giờ, Quyền `Quiz Hidden` & Bảo vệ lượt `InProgress` (`BR-08`, `BR-09`, `BR-11`, `M1`, `M2`, `m1`, `m2`):**
   - **Lớp 1 — Snapshot nguyên tử toàn diện ngay khi bắt đầu (`StartAttemptAsync`):**
     - Chụp cố định **trên `QuizAttempts`**: `QuizTitleSnapshot`, `DurationMinutesSnapshot`, `PassScoreSnapshot`, `ShowAnswersAfterSubmitSnapshot`, `MaxScore` (`> 0`).
     - Chụp cố định **trên `AttemptAnswers`** (mỗi câu hỏi 1 dòng): `QuestionContentSnapshot`, `OptionsJsonSnapshot`, `CorrectAnswerSnapshot`, `ExplanationSnapshot`, `QuestionScoreSnapshot` (`> 0`), `SortOrderSnapshot`.
     - Trong suốt quá trình `InProgress` (kể cả khi học viên F5 tải lại trang): giao diện đọc **100% từ snapshot** trên `QuizAttempts` và `AttemptAnswers` (sắp xếp theo `SortOrderSnapshot`, đếm ngược theo `StartedAt + DurationMinutesSnapshot`), **tuyệt đối không gửi `CorrectAnswerSnapshot` và `ExplanationSnapshot` xuống trình duyệt trước khi nộp** (`BR-09`).
   - **Lưu tạm câu trả lời khi đang làm bài (`SaveAnswerAsync(attemptId, questionId, selectedAnswer, currentUserId)`, `m1`):**
     - Đáp ứng ngoại lệ trang 14 SRS (*"Học viên tải lại trang khi đang làm bài"*); trước khi cập nhật `AttemptAnswers.SelectedAnswer`, Server **bắt buộc kiểm tra đủ 4 điều kiện**:
       1. **Quyền sở hữu lượt thi & quyền học:** `attempt.UserId == currentUserId` và học viên đang có `Enrollment.Status == 'Active'` cho khóa học của bài kiểm tra.
       2. **Trạng thái lượt thi:** `attempt.Status == 'InProgress'`.
       3. **Còn trong thời hạn:** `attempt.DurationMinutesSnapshot == null || DateTime.UtcNow <= attempt.StartedAt.AddMinutes(attempt.DurationMinutesSnapshot.Value).AddMinutes(2)` *(nếu quá hạn → kích hoạt `AutoSubmitExpiredAttemptsAsync` và từ chối lưu đáp án mới)*.
       4. **Câu hỏi thuộc đúng lượt thi:** tồn tại bản ghi `AttemptAnswers` khớp đúng `(AttemptId, QuestionId)` và `selectedAnswer` nằm trong `{"A", "B", "C", "D"}` hoặc `null`.
   - **Tự động nộp bài hết giờ (`AutoSubmitExpiredAttemptsAsync`, `M1`):**
     - **3 điểm kích hoạt:** (1) Học viên mở lại trang làm bài / lịch sử kết quả khi lượt `InProgress` đã quá hạn; (2) Học viên bấm nộp bài sau mốc `StartedAt + DurationMinutesSnapshot + 2 phút ân hạn`; (3) Admin kiểm tra `HasActiveInProgressAttemptAsync` trước khi sửa Quiz/Question.
     - Khi đã quá hạn: **không chấp nhận thêm đáp án gửi trễ**, chấm điểm dựa trên các `AttemptAnswers.SelectedAnswer` đã được auto-save trước mốc hết giờ.
     - **Tuyệt đối không gọi Gemini API trong luồng `AutoSubmitExpiredAttemptsAsync`** (đặc biệt khi chạy trong ngữ cảnh Admin sửa bài); chỉ đặt `AIExplanationStatus = 'Pending'` cho câu sai — khi học viên vào xem kết quả sẽ kích hoạt gọi Gemini giải thích ngoài Transaction.
   - **Chấm điểm & Giải thích câu sai bằng Gemini API theo lô (`m2`):**
     - `GradingService` chấm điểm **100% từ snapshot** (`CorrectAnswerSnapshot`, `QuestionScoreSnapshot`, `MaxScore > 0`, `PassScoreSnapshot`), lưu kết quả và Commit Transaction trước.
     - **Ngoài Transaction:** gom các câu sai (`IsCorrect = 0` & `AIExplanationStatus = 'Pending'`) gửi **theo lô (batch tối đa 5–10 câu/request)** với JSON đầu ra có cấu trúc ánh xạ theo `AnswerId` nhằm giảm rủi ro vượt hạn mức RPM của Gemini Free Tier. Nếu API lỗi/timeout/HTTP 429: cập nhật `AIExplanationStatus = 'Failed'`, ghi `AIRequestLogs`, hiển thị `ExplanationSnapshot` tham khảo (nếu có) kèm nút **"Thử lại giải thích AI"** (`FR-AI-09`).
   - **Quyền truy cập `Quiz Hidden` & Trạng thái `Enrollment` (`M2`):**
     - **Nếu `Enrollment.Status != 'Active'` (`Revoked`, `Expired`, `Inactive`):** Chặn hoàn toàn việc bắt đầu làm bài, lưu tạm `SaveAnswerAsync` và nộp bài ở phía Server (`BR-04`, `BR-13`).
     - **Nếu `Enrollment.Status == 'Active'` và `Quizzes.Status == 'Hidden'`:**
       - `QuizId` **nằm trong `Enrollment.RequiredQuizIdsSnapshot`:** Học viên cũ được phép xem, bắt đầu lượt mới, tiếp tục `InProgress`, nộp bài và xem lại lịch sử kết quả.
       - `QuizId` **KHÔNG nằm trong `Enrollment.RequiredQuizIdsSnapshot`:** Không cho bắt đầu lượt thi mới, nhưng **vẫn cho tiếp tục hoàn thành & nộp lượt `InProgress` đã mở trước đó** và **vẫn cho xem lại lịch sử các lượt `Submitted`** của mình.
   - **Lớp 2 — Bảo vệ chủ động lượt `InProgress` đang diễn ra & chống khóa treo vĩnh viễn:**
     - Trước khi Admin sửa `PassScore`, `DurationMinutes`, `CourseId`, `LessonId`, `ShowAnswersAfterSubmit`, `QuizQuestions` hoặc xóa `Quiz` (và trước khi sửa `Content`/`OptionsJson`/`CorrectAnswer`/`Explanation` hay gỡ/xóa `Question` thuộc Quiz đó), hệ thống giữ khóa rồi kiểm tra `HasActiveInProgressAttemptAsync(quizId)`:
       1. Tự động chốt nộp mọi lượt `InProgress` đã quá `StartedAt + DurationMinutesSnapshot + 2 phút ân hạn` (không gọi Gemini).
       2. Nếu vẫn còn lượt `InProgress` đang hoạt động (chưa hết giờ với Quiz giới hạn thời gian, hoặc còn trong vòng 24 giờ gần nhất với Quiz không giới hạn thời gian): **từ chối sửa cấu hình đánh giá / nội dung câu hỏi và xóa cứng** (Admin vẫn có thể chuyển `Quiz.Status = 'Hidden'` để ngừng nhận lượt thi mới).
       3. Với Quiz không giới hạn thời gian (`DurationMinutesSnapshot == NULL`) mà lượt `InProgress` đã quá 24 giờ không tương tác: không chặn Admin sửa Quiz không bắt buộc (Lớp 1 đã snapshot toàn bộ cấu hình Quiz + 6 trường câu hỏi bất biến cho lượt đó).

### 2.5. Quy trình `CertificateService` (Xét điều kiện dựa trên Snapshot)

Hàm `EvaluateAndIssueAsync(userId, courseId)` chỉ cấp chứng chỉ khi đồng thời thỏa mãn **cả 3 điều kiện**:
1. `Enrollment` của `(userId, courseId)` tồn tại và ở trạng thái `Active`.
2. **Điều kiện bài học bắt buộc:**
   - Tập $L_{\text{req}}(u, c)$ từ `LearningProgresses` **KHÔNG rỗng** (`totalRequiredLessons > 0`) — tuyệt đối không cấp chứng chỉ khi tập rỗng.
   - Toàn bộ bài học trong $L_{\text{req}}(u, c)$ đều có `Status == 'Completed'`.
3. **Điều kiện bài kiểm tra bắt buộc (đọc từ Snapshot):**
   - Đọc danh sách `requiredQuizIds` từ **`Enrollment.RequiredQuizIdsSnapshot`** (không phụ thuộc trạng thái `Quizzes.Status` hay `Quizzes.IsRequiredForCertificate` hiện tại).
   - Với mọi `quizId` trong `requiredQuizIds`, tồn tại ít nhất 1 `QuizAttempt` của `(userId, quizId)` có `Status == 'Submitted'` và `ResultStatus == 'Passed'`.
- Khi đủ điều kiện và chưa có chứng chỉ trong `Certificates`: tự động sinh `CertificateCode` duy nhất (`CERT-ELA-YYYY-XXXXX`), lưu `Certificates` (`UNIQUE (UserId, CourseId)`, `UNIQUE (CertificateCode)`) và cho phép xuất/tải PDF.

### 2.6. Quy trình AI Sinh câu hỏi & Kiểm duyệt đồng thời an toàn (`AIQuestionDraftService`, `BR-10`, `FR-AI-01` → `06`)
- **Sinh câu hỏi nháp:** Admin chọn bài học nguồn (hoặc nhập văn bản nguồn thủ công → `SourceLessonId = NULL`), chọn chủ đề (`Vocabulary` / `Grammar` / `Reading`), giới hạn tối đa 10 câu/lần gọi. Mọi câu AI sinh lưu vào `AIQuestionDrafts` với `ReviewStatus = 'Pending'`, `ReviewerId = NULL`; câu lỗi định dạng gắn `ValidationWarning`.
- **Duyệt câu hỏi chống 2 Admin duyệt trùng đồng thời (`ApproveDraftAsync(draftId, adminId)`):**
  1. Mở Database Transaction qua `ITransactionExecutor` và **khóa dòng `AIQuestionDrafts(DraftId)` bằng `WITH (UPDLOCK, HOLDLOCK)`** (luồng khóa độc lập không giao cắt với 5 bậc `Orders`/`Questions`/`Courses`/`Quizzes`/`QuizAttempts`).
  2. **Truy vấn lại trạng thái thực tế của `Draft` sau khi giữ khóa:**
     - Nếu `Draft.ReviewStatus == 'Approved'`: truy vấn bảng `Questions` theo `ApprovedFromDraftId == draftId` và thông báo rõ bản nháp đã được Admin khác duyệt trước đó thành `QuestionId` tương ứng — tuyệt đối không chèn bản sao thứ 2.
     - Nếu `Draft.ReviewStatus == 'Rejected'` hoặc còn lỗi định dạng chưa hợp lệ (thiếu 4 phương án A–D hoặc đáp án không thuộc `{A, B, C, D}`) → từ chối duyệt.
  3. **Chèn `Question` & cập nhật `Draft` nguyên tử:** Chèn 1 dòng vào `Questions` (`SourceType = 'AI_Approved'`, `ApprovedFromDraftId = DraftId`), cập nhật `AIQuestionDrafts` (`ReviewStatus = 'Approved'`, `ReviewerId = adminId`, `ReviewedAt = GETUTCDATE()`), ghi `AuditLogs` và Commit Transaction.
  4. **Xử lý chốt chặn tầng CSDL khi gặp lỗi trùng khóa SQL `2601` / `2627` (từ `UX_Questions_ApprovedFromDraftId`):**
     - `Rollback` Transaction và gọi `_context.ChangeTracker.Clear()`.
     - **Truy vấn lại thực tế cả `AIQuestionDrafts(DraftId)` và `Questions` (theo `ApprovedFromDraftId == draftId`)**:
       - Chỉ thông báo bản nháp đã được duyệt thành công (kèm `QuestionId` thực tế) khi xác nhận **chắc chắn tồn tại `Question` chính thức liên kết đúng `ApprovedFromDraftId == draftId`** và `Draft.ReviewStatus == 'Approved'`.
       - Nếu không xác nhận được `Question` hợp lệ liên kết đúng `Draft` → báo lỗi bất thường và ghi log hệ thống để Admin kiểm tra, không báo thành công giả.

### 2.7. Quy trình xử lý thanh toán chống callback đồng thời, trùng lặp & xác minh lỗi trùng khóa (`OrderPaymentService`)

```mermaid
flowchart TD
    IN["Nhận Callback Sandbox hoặc Admin xác nhận thủ công"] --> REF{"Admin xác nhận thủ công?"}
    REF -- "Có" --> GEN["Sinh ProviderReference duy nhất: MANUAL-OrderCode-Timestamp-ShortGuid"]
    REF -- "Không" --> TX
    GEN --> TX["Bắt đầu Database Transaction"]
    TX --> CHK1{"ProviderReference đã tồn tại?"}
    CHK1 -- "Có" --> VERIFY1["Đối chiếu: ProviderReference, OrderId, Amount, Status"]
    VERIFY1 -- "Khớp hoàn toàn và hợp lệ" --> IDEM1["Trả về Idempotent (Không xử lý lại)"]
    VERIFY1 -- "Lệch OrderId, Amount hoặc Status" --> REJ1["Từ chối (Conflict), ghi log cảnh báo, KHÔNG cấp quyền"]
    CHK1 -- "Chưa" --> LOCK["Khóa dòng Order mục tiêu (UPDLOCK, HOLDLOCK)"]
    LOCK --> CHK2{"Order hợp lệ (Pending/Failed) và Amount == TotalAmount?"}
    CHK2 -- "Order đã Paid" --> REJ2["Kiểm tra giao dịch Success cũ; nếu khác ProviderReference thì từ chối và ghi log đối soát"]
    CHK2 -- "Không hợp lệ hoặc Lệch tiền" --> FAIL["Ghi PaymentTransaction Failed, KHÔNG cấp quyền học"]
    CHK2 -- "Hợp lệ và Callback Success" --> SAVE["1. Insert PaymentTransaction Success | 2. Update Order Paid | 3. Kiểm tra bài học bắt buộc > 0 | 4. Tạo/Tái kích hoạt Enrollment | 5. Chốt LearningProgresses và RequiredQuizIdsSnapshot (nếu lần đầu)"]
    SAVE --> COMMIT{"Commit Transaction"}
    COMMIT -- "Thành công" --> DONE["Hoàn tất và Ghi AuditLog (nếu Admin duyệt)"]
    COMMIT -- "DbUpdateException (SQL 2601/2627)" --> RB["Rollback và Chạy VerifyDuplicateTransactionAsync"]
    RB --> VERIFY2{"Truy vấn giao dịch đã tồn tại và đối chiếu: ProviderReference, OrderId, Amount, Status"}
    VERIFY2 -- "Đúng là cùng giao dịch hợp lệ (Success và Order Paid)" --> IDEM2["Trả về Idempotent an toàn"]
    VERIFY2 -- "Khác OrderId, Khác Amount hoặc Trùng OrderId bởi Ref khác" --> REJ3["Từ chối giao dịch, ghi log bất thường, KHÔNG cấp quyền học"]
```

- **Quy tắc chống tạo đơn trùng lặp khi học viên đăng ký mua khóa học (`FR-ORD-02`, `m2`):**
  1. Nếu học viên đã có `Enrollment.Status == 'Active'` cho khóa học đó → **chặn tạo đơn mới**, chuyển thẳng vào trang học.
  2. Nếu học viên đã có sẵn 1 `Order` trạng thái `Pending` cho cùng khóa học đó → **tái sử dụng và điều hướng tới trang thanh toán của đơn `Pending` hiện tại** (tránh sinh nhiều đơn `Pending` rác).
- Khi gặp lỗi SQL Server `2601` / `2627`, **không mặc định trả idempotent**: phải `Rollback`, làm sạch `ChangeTracker`, truy vấn lại giao dịch đã tồn tại và đối chiếu cả 4 trường (`ProviderReference`, `OrderId`, `Amount`, `Status`). Chỉ trả kết quả idempotent khi thực sự là cùng 1 giao dịch hợp lệ; nếu lệch `OrderId`/`Amount` hoặc trùng `UX_PaymentTransactions_OrderId_Success` bởi mã tham chiếu khác thì từ chối, ghi log và không cấp quyền học.

---

## 3. Thiết kế kiến trúc hệ thống (ASP.NET Core MVC – .NET 10)

```mermaid
flowchart TD
    subgraph UI["Tầng Trình diễn (Presentation Layer)"]
        PUB["Website Công khai (Home, Courses, Account, Certificates)"]
        STU["Khu vực Học viên (MyCourses, Learning, Quizzes, Orders)"]
        ADM["Areas/Admin (Dashboard, Courses, Lessons, Questions, AiDrafts, Quizzes, Orders, Users, Reports)"]
    end

    subgraph BLL["Tầng Nghiệp vụ (Services Layer)"]
        S1["AuthService và PasswordHasher"]
        S2["CourseService và FileStorageService"]
        S3["LearningProgressService"]
        S4["QuizService, QuestionService và GradingService"]
        S5["GeminiAiService và AIQuestionDraftService"]
        S6["OrderPaymentService (Idempotent và VerifyDuplicate)"]
        S7["CertificateService (QuestPDF) và AuditLogService"]
    end

    subgraph DAL["Tầng Dữ liệu (Data Access Layer)"]
        EF["ApplicationDbContext (EF Core 10, Fluent API và ITransactionExecutor)"]
    end

    DB[("SQL Server .\SQLEXPRESS - EnglishLabAIDB")]
    EXT["Google Gemini API (HTTPS)"]
    FS["Lưu trữ cục bộ (wwwroot/uploads)"]

    UI --> BLL
    BLL --> DAL
    DAL --> DB
    S5 --> EXT
    S2 --> FS
```

### Cấu trúc thư mục dự kiến (`E:\Projects\EnglishLab-AI\EnglishLabAI`)
- `Areas/Admin/` — Toàn bộ Controllers & Views quản trị (`[Authorize(Roles = "Admin")]`)
- `Controllers/` — Controllers Công khai & Học viên
- `Data/` — `ApplicationDbContext.cs`, `Configurations/` (Fluent API cho 18 bảng), `DbInitializer.cs`
- `Models/Entities/` — 18 lớp Entity
- `Models/ViewModels/` — DTO / ViewModel tách biệt khỏi Entity
- `Services/Interfaces/` & `Services/Implementations/` — Tầng nghiệp vụ
- `Views/` — Giao diện Razor Bootstrap 5 responsive tiếng Việt
- `wwwroot/uploads/` — `thumbnails/`, `videos/`, `resources/`

### Cấu trúc giao diện 3 khu vực (bám sát Phụ lục B – trang 16 SRS)
1. **Website công khai:** Trang chủ | Danh mục khóa học | Chi tiết khóa học & Video preview | Tra cứu chứng chỉ | Đăng nhập / Đăng ký.
2. **Khu vực Học viên:** Tổng quan học tập | Khóa học của tôi | Học video & tài liệu | Làm bài kiểm tra & Xem kết quả + Giải thích AI | Lịch sử học | Chứng chỉ (xem/tải PDF) | Đơn hàng của tôi | Hồ sơ cá nhân.
3. **Khu vực Admin:** Dashboard tổng quan | Quản lý khóa học | Quản lý chương/bài học & video/tài liệu | Quản lý học viên | Ngân hàng câu hỏi | AI sinh câu hỏi & Duyệt câu hỏi | Quản lý bài kiểm tra | Quản lý đơn hàng & thanh toán | Báo cáo học tập | Báo cáo doanh thu | Nhật ký AI & AuditLog.

---

## 4. Sơ đồ quan hệ thực thể đầy đủ (ERD – 18 bảng, 29 FK, 12 Unique / Filtered Unique Index)

### 4.1. Hình ảnh sơ đồ ERD trực quan (độ phân giải cao, dùng trực tiếp cho báo cáo khóa luận)

![Sơ đồ ERD đầy đủ 18 bảng EnglishLabAIDB v2.0 Final](C:/Users/Men/.gemini/antigravity/brain/232cca47-ee59-4d02-ab04-09bc805d75ed/erd_18_tables_v2_0.png)

### 4.2. Sơ đồ ERD tương tác dạng Mermaid (khớp đủ 18 bảng & 29 đường quan hệ FK)

```mermaid
erDiagram
    Users {
        int UserId PK
        nvarchar FullName
        nvarchar Email "UK: UX_Users_Email"
        nvarchar PasswordHash
        nvarchar Role
        nvarchar Status
        datetime2 CreatedAt
    }

    Courses {
        int CourseId PK
        nvarchar Title
        nvarchar Slug "UK: UX_Courses_Slug"
        nvarchar Level
        decimal Price
        nvarchar PreviewVideoType
        nvarchar Status
        datetime2 CreatedAt
    }

    CourseSections {
        int SectionId PK
        int CourseId FK "NOT NULL, NO ACTION"
        nvarchar Title
        int SortOrder
        bit IsActive
    }

    Lessons {
        int LessonId PK
        int SectionId FK "NOT NULL, NO ACTION"
        nvarchar Title
        nvarchar VideoSourceType
        nvarchar VideoUrl
        int DurationSeconds
        int SortOrder
        bit IsPreview
        bit IsCountedForProgress
        bit IsActive
    }

    LessonResources {
        int ResourceId PK
        int LessonId FK "NOT NULL, CASCADE"
        nvarchar FileName
        nvarchar FileUrl
        nvarchar ResourceType
    }

    Orders {
        int OrderId PK
        nvarchar OrderCode "UK: UX_Orders_OrderCode"
        int UserId FK "NOT NULL, NO ACTION"
        int CourseId FK "NOT NULL, NO ACTION"
        decimal TotalAmount
        nvarchar Status
        nvarchar PaymentMethod
        datetime2 CreatedAt
        datetime2 PaidAt
    }

    PaymentTransactions {
        int TransactionId PK
        int OrderId FK "NOT NULL, F-UK(Success)"
        nvarchar Provider
        nvarchar ProviderReference "UK: ProviderReference"
        decimal Amount
        nvarchar Status
        datetime2 PaidAt
    }

    Enrollments {
        int EnrollmentId PK
        int UserId FK "UK(UserId,CourseId)"
        int CourseId FK "UK(UserId,CourseId)"
        int OrderId FK "NULL, F-UK(OrderId)"
        nvarchar RequiredQuizIdsSnapshot "CK: ISJSON(ARRAY)=1"
        nvarchar Status
        datetime2 ActivatedAt
    }

    LearningProgresses {
        int ProgressId PK
        int UserId FK "UK(UserId,LessonId)"
        int LessonId FK "UK(UserId,LessonId)"
        decimal ProgressPercent
        nvarchar Status
        int LastPositionSeconds
        datetime2 FirstAccessedAt "NULL"
        datetime2 CompletedAt
    }

    AIQuestionDrafts {
        int DraftId PK
        uniqueidentifier BatchId
        int SourceLessonId FK "NULL, SET NULL"
        nvarchar Topic
        nvarchar ReviewStatus
        int ReviewerId FK "NULL, NO ACTION"
        int CreatedBy FK "NOT NULL, NO ACTION"
        datetime2 CreatedAt
    }

    Questions {
        int QuestionId PK
        nvarchar Topic
        nvarchar Content
        nvarchar OptionsJson
        nvarchar CorrectAnswer
        int SourceLessonId FK "NULL, SET NULL"
        nvarchar SourceType
        int ApprovedFromDraftId FK "NULL, F-UK"
        nvarchar Status
        int CreatedBy FK "NOT NULL, NO ACTION"
    }

    Quizzes {
        int QuizId PK
        int CourseId FK "NOT NULL, NO ACTION"
        int LessonId FK "NULL, NO ACTION"
        nvarchar Title
        int DurationMinutes
        decimal PassScore
        bit IsRequiredForCertificate
        bit ShowAnswersAfterSubmit
        nvarchar Status
    }

    QuizQuestions {
        int QuizId PK,FK "NOT NULL, CASCADE"
        int QuestionId PK,FK "NOT NULL, NO ACTION"
        decimal Score
        int SortOrder
    }

    QuizAttempts {
        int AttemptId PK
        int UserId FK "NOT NULL, NO ACTION"
        int QuizId FK "NOT NULL, NO ACTION"
        nvarchar QuizTitleSnapshot
        int DurationMinutesSnapshot
        decimal PassScoreSnapshot
        bit ShowAnswersAfterSubmitSnapshot
        nvarchar Status
        datetime2 StartedAt
        datetime2 SubmittedAt
        decimal MaxScore
        decimal ScorePercent
        nvarchar ResultStatus
    }

    AttemptAnswers {
        int AnswerId PK
        int AttemptId FK "UK(AttemptId,QuestionId)"
        int QuestionId FK "UK(AttemptId,QuestionId)"
        nvarchar QuestionContentSnapshot
        nvarchar OptionsJsonSnapshot
        nvarchar CorrectAnswerSnapshot
        nvarchar ExplanationSnapshot
        decimal QuestionScoreSnapshot
        int SortOrderSnapshot
        nvarchar SelectedAnswer
        bit IsCorrect
        nvarchar AIExplanationStatus
    }

    Certificates {
        int CertificateId PK
        int UserId FK "UK(UserId,CourseId)"
        int CourseId FK "UK(UserId,CourseId)"
        nvarchar CertificateCode "UK: CertificateCode"
        datetime2 IssuedAt
        nvarchar Status
    }

    AIRequestLogs {
        int RequestId PK
        nvarchar RequestType
        int RelatedId
        int RequestedByUserId FK "NULL, SET NULL"
        nvarchar Status
        int HttpStatusCode
        datetime2 CreatedAt
    }

    AuditLogs {
        int LogId PK
        int AdminId FK "NOT NULL, NO ACTION"
        nvarchar Action
        nvarchar ObjectType
        int ObjectId
        datetime2 CreatedAt
    }

    Users ||--o{ Orders : "FK01 UserId 1-N"
    Users ||--o{ Enrollments : "FK02 UserId 1-N"
    Users ||--o{ LearningProgresses : "FK03 UserId 1-N"
    Users ||--o{ QuizAttempts : "FK04 UserId 1-N"
    Users ||--o{ Certificates : "FK05 UserId 1-N"
    Users ||--o{ Questions : "FK06 CreatedBy 1-N"
    Users ||--o{ AIQuestionDrafts : "FK07 CreatedBy 1-N"
    Users |o--o{ AIQuestionDrafts : "FK08 ReviewerId 0..1-N"
    Users |o--o{ AIRequestLogs : "FK09 RequestedByUserId 0..1-N"
    Users ||--o{ AuditLogs : "FK10 AdminId 1-N"
    Courses ||--o{ CourseSections : "FK11 CourseId 1-N"
    Courses ||--o{ Orders : "FK12 CourseId 1-N"
    Courses ||--o{ Enrollments : "FK13 CourseId 1-N"
    Courses ||--o{ Quizzes : "FK14 CourseId 1-N"
    Courses ||--o{ Certificates : "FK15 CourseId 1-N"
    CourseSections ||--o{ Lessons : "FK16 SectionId 1-N"
    Lessons ||--o{ LessonResources : "FK17 LessonId 1-N"
    Lessons ||--o{ LearningProgresses : "FK18 LessonId 1-N"
    Lessons |o--o{ Questions : "FK19 SourceLessonId 0..1-N"
    Lessons |o--o{ AIQuestionDrafts : "FK20 SourceLessonId 0..1-N"
    Lessons |o--o{ Quizzes : "FK21 LessonId 0..1-N"
    Orders ||--o{ PaymentTransactions : "FK22 OrderId 1-N"
    Orders |o--o| Enrollments : "FK23 OrderId 0..1-0..1"
    AIQuestionDrafts |o--o| Questions : "FK24 ApprovedFromDraftId 0..1-0..1"
    Quizzes ||--o{ QuizQuestions : "FK25 QuizId N-N"
    Questions ||--o{ QuizQuestions : "FK26 QuestionId N-N"
    Quizzes ||--o{ QuizAttempts : "FK27 QuizId 1-N"
    QuizAttempts ||--o{ AttemptAnswers : "FK28 AttemptId 1-N"
    Questions ||--o{ AttemptAnswers : "FK29 QuestionId 1-N"
```

---

## 5. Quy tắc xóa & khóa chỉnh sửa dữ liệu theo từng nhóm bảng

| Nhóm bảng | Quy tắc xóa & bảo toàn dữ liệu | Cơ chế CSDL (`ON DELETE`) |
|---|---|---|
| **Nhóm 1: Tài khoản (`Users`)** | **Không xóa cứng.** Admin khóa/mở khóa bằng `Status = 'Locked' / 'Active'`. | Mọi FK trỏ về `Users` dùng `NO ACTION` (riêng `AIRequestLogs.RequestedByUserId` dùng `SET NULL`). |
| **Nhóm 2: Nội dung khóa học (`Courses`, `CourseSections`, `Lessons`, `LessonResources`)** | **Chưa có `Enrollment`:** cho phép sửa/ẩn/xóa cứng nếu rỗng. **Đã có `Enrollment` / `LearningProgresses`:** không cho xóa cứng, không cho đổi `Lessons.SectionId`, không cho đổi `CourseSections.CourseId`, không cho đổi `IsCountedForProgress`, không cho ẩn bài tính tiến độ làm đổi điều kiện hoàn thành của học viên cũ; muốn đổi cấu trúc thì tạo chương/bài mới hoặc chuyển `Courses.Status = 'Hidden'`. Riêng `LessonResources` có thể xóa độc lập. | `CourseSections.CourseId`, `Lessons.SectionId`, `LearningProgresses.LessonId`, `Quizzes.CourseId`, `Quizzes.LessonId` dùng **`NO ACTION`**. Chỉ `LessonResources.LessonId` dùng `CASCADE`. |
| **Nhóm 3: Đơn hàng, Thanh toán & Quyền học (`Orders`, `PaymentTransactions`, `Enrollments`)** | **Không xóa cứng** đơn hàng đã có giao dịch hoặc đã kích hoạt quyền học; chỉ đổi trạng thái nghiệp vụ (`Cancelled`, `Failed`, `Refunded`, `Revoked`). Tái kích hoạt `Enrollment` giữ nguyên `LearningProgresses` và `RequiredQuizIdsSnapshot` (không ghi đè). | Toàn bộ FK liên quan dùng **`NO ACTION`**. Bổ sung `CHECK (ISJSON([RequiredQuizIdsSnapshot], ARRAY) = 1)`. |
| **Nhóm 4: Câu hỏi, Nháp AI & Bài kiểm tra (`Questions`, `AIQuestionDrafts`, `Quizzes`, `QuizQuestions`)** | **1) Quiz đã snapshot (`RequiredQuizIdsSnapshot` mọi trạng thái) HOẶC đang có lượt `InProgress` hoạt động:** không xóa cứng `Quiz`/`Question` liên quan, không đổi `PassScore`/`CourseId`/`LessonId`/`DurationMinutes`/`ShowAnswersAfterSubmit`, không thêm/xóa/đổi `Score`/`SortOrder` trong `QuizQuestions`, không sửa `Content`/`OptionsJson`/`CorrectAnswer`/`Explanation` của `Question` thuộc Quiz đó; vẫn cho ẩn `Quiz.Status = 'Hidden'`, bật/tắt `IsRequiredForCertificate` (chỉ áp dụng học viên mới), sửa `Title`/`Description` *(lượt `InProgress` quá hạn thời lượng sẽ được tự động chốt nộp để không khóa treo Admin)*. **2) Question chỉ thuộc Quiz chưa khóa và không có `InProgress`:** chỉ gỡ liên kết sau khi khóa đồng bộ & kiểm tra lại tất cả Quiz liên quan; không xóa cứng khi còn FK `QuizQuestions`. **3) Question đã có `AttemptAnswers`:** không xóa cứng (vẫn sửa được nếu không thuộc Quiz đã khóa/đang `InProgress`, không cập nhật ngược snapshot trong `QuizAttempts`/`AttemptAnswers`, có thể chuyển `Status = 'Inactive'`). **4) `AIQuestionDrafts`:** khóa dòng khi duyệt, bản nháp đã `Approved` không được xóa cứng. | `QuizAttempts.QuizId`, `AttemptAnswers.QuestionId`, `QuizQuestions.QuestionId`, `Questions.ApprovedFromDraftId` dùng **`NO ACTION`**. Chỉ `QuizQuestions.QuizId` dùng `CASCADE`. |
| **Nhóm 5: Lịch sử bất biến & Nhật ký (`LearningProgresses`, `QuizAttempts`, `AttemptAnswers`, `Certificates`, `AIRequestLogs`, `AuditLogs`)** | **Tuyệt đối không xóa cứng.** Chứng chỉ bị thu hồi chuyển `Certificates.Status = 'Revoked'`. | Toàn bộ FK dùng **`NO ACTION`** (riêng `AIRequestLogs.RequestedByUserId` dùng `SET NULL`). |

---

## 6. Bảng tổng kiểm tra 29 Khóa ngoại, 12 Unique / Filtered Unique Index & 1 CHECK Constraint

### 6.1. Tổng kiểm tra 29 Khóa ngoại (FK) — Đảm bảo không xảy ra Multiple Cascade Paths trên SQL Server

| # | Bảng con | Cột FK | Bảng cha | Tính NULL | Hành vi `ON DELETE` |
|---|---|---|---|---|---|
| 1 | `Orders` | `UserId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 2 | `Enrollments` | `UserId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 3 | `LearningProgresses` | `UserId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 4 | `QuizAttempts` | `UserId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 5 | `Certificates` | `UserId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 6 | `Questions` | `CreatedBy` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 7 | `AIQuestionDrafts` | `CreatedBy` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 8 | `AIQuestionDrafts` | `ReviewerId` | `Users(UserId)` | **`NULL`** | `NO ACTION` |
| 9 | `AIRequestLogs` | `RequestedByUserId` | `Users(UserId)` | **`NULL`** | `SET NULL` |
| 10 | `AuditLogs` | `AdminId` | `Users(UserId)` | `NOT NULL` | `NO ACTION` |
| 11 | `CourseSections` | `CourseId` | `Courses(CourseId)` | `NOT NULL` | `NO ACTION` |
| 12 | `Orders` | `CourseId` | `Courses(CourseId)` | `NOT NULL` | `NO ACTION` |
| 13 | `Enrollments` | `CourseId` | `Courses(CourseId)` | `NOT NULL` | `NO ACTION` |
| 14 | `Quizzes` | `CourseId` | `Courses(CourseId)` | `NOT NULL` | `NO ACTION` |
| 15 | `Certificates` | `CourseId` | `Courses(CourseId)` | `NOT NULL` | `NO ACTION` |
| 16 | `Lessons` | `SectionId` | `CourseSections(SectionId)` | `NOT NULL` | `NO ACTION` |
| 17 | `LessonResources` | `LessonId` | `Lessons(LessonId)` | `NOT NULL` | `CASCADE` *(bảng lá)* |
| 18 | `LearningProgresses` | `LessonId` | `Lessons(LessonId)` | `NOT NULL` | `NO ACTION` |
| 19 | `Questions` | `SourceLessonId` | `Lessons(LessonId)` | **`NULL`** | `SET NULL` |
| 20 | `AIQuestionDrafts` | `SourceLessonId` | `Lessons(LessonId)` | **`NULL`** | `SET NULL` |
| 21 | `Quizzes` | `LessonId` | `Lessons(LessonId)` | **`NULL`** | `NO ACTION` |
| 22 | `PaymentTransactions` | `OrderId` | `Orders(OrderId)` | `NOT NULL` | `NO ACTION` |
| 23 | `Enrollments` | `OrderId` | `Orders(OrderId)` | **`NULL`** | `NO ACTION` |
| 24 | `Questions` | `ApprovedFromDraftId` | `AIQuestionDrafts(DraftId)` | **`NULL`** | `NO ACTION` |
| 25 | `QuizQuestions` | `QuizId` | `Quizzes(QuizId)` | `NOT NULL` | `CASCADE` *(bảng lá)* |
| 26 | `QuizQuestions` | `QuestionId` | `Questions(QuestionId)` | `NOT NULL` | `NO ACTION` |
| 27 | `QuizAttempts` | `QuizId` | `Quizzes(QuizId)` | `NOT NULL` | `NO ACTION` |
| 28 | `AttemptAnswers` | `AttemptId` | `QuizAttempts(AttemptId)` | `NOT NULL` | `NO ACTION` |
| 29 | `AttemptAnswers` | `QuestionId` | `Questions(QuestionId)` | `NOT NULL` | `NO ACTION` |

### 6.2. Tổng kiểm tra 12 Ràng buộc Unique & Filtered Unique Index (9 chuẩn + 3 Filtered)

| # | Bảng | Tên Index dự kiến | Cột & Điều kiện lọc (`Filter`) | Mục đích nghiệp vụ |
|---|---|---|---|---|
| 1 | `Users` | `UX_Users_Email` | `(Email)` | Email đăng nhập duy nhất (`BR-01`) |
| 2 | `Courses` | `UX_Courses_Slug` | `(Slug)` | Đường dẫn khóa học duy nhất |
| 3 | `Orders` | `UX_Orders_OrderCode` | `(OrderCode)` | Mã đơn hàng duy nhất (`BR-05`) |
| 4 | `PaymentTransactions` | `UX_PaymentTransactions_ProviderReference` | `(ProviderReference)` | Chống xử lý lặp cùng 1 mã giao dịch (`FR-ORD-07`) |
| 5 | `PaymentTransactions` | `UX_PaymentTransactions_OrderId_Success` | `(OrderId) WHERE [Status] = N'Success'` *(Filtered)* | 1 đơn hàng tối đa 1 giao dịch thành công |
| 6 | `Enrollments` | `UX_Enrollments_UserId_CourseId` | `(UserId, CourseId)` | Không cấp trùng quyền học cho cùng học viên & khóa |
| 7 | `Enrollments` | `UX_Enrollments_OrderId` | `(OrderId) WHERE [OrderId] IS NOT NULL` *(Filtered)* | 1 đơn hàng chỉ liên kết tối đa 1 `Enrollment` |
| 8 | `LearningProgresses` | `UX_LearningProgresses_UserId_LessonId` | `(UserId, LessonId)` | Mỗi cặp học viên – bài học đúng 1 bản ghi (`BR-06`) |
| 9 | `Questions` | `UX_Questions_ApprovedFromDraftId` | `(ApprovedFromDraftId) WHERE [ApprovedFromDraftId] IS NOT NULL` *(Filtered)* | 1 bản nháp AI chỉ chuyển thành 1 câu hỏi chính thức |
| 10 | `AttemptAnswers` | `UX_AttemptAnswers_AttemptId_QuestionId` | `(AttemptId, QuestionId)` | 1 câu hỏi chỉ có 1 dòng trả lời trong 1 lượt làm bài |
| 11 | `Certificates` | `UX_Certificates_CertificateCode` | `(CertificateCode)` | Mã chứng chỉ duy nhất để in PDF và tra cứu |
| 12 | `Certificates` | `UX_Certificates_UserId_CourseId` | `(UserId, CourseId)` | 1 học viên chỉ được cấp 1 chứng chỉ cho mỗi khóa |

### 6.3. Ràng buộc CHECK Constraint trên SQL Server 2022 (1 ràng buộc)

| # | Bảng | Tên Constraint | Biểu thức SQL Server 2022 | Mục đích |
|---|---|---|---|---|
| 1 | `Enrollments` | `CK_Enrollments_RequiredQuizIdsSnapshot_IsJson` | `ISJSON([RequiredQuizIdsSnapshot], ARRAY) = 1` | Bảo đảm cột `RequiredQuizIdsSnapshot` luôn là **JSON Array** hợp lệ (từ chối object `{}` hoặc scalar), an toàn cho truy vấn `OPENJSON` và `CertificateService` |

---

## 7. Thiết kế chi tiết 18 bảng CSDL SQL Server (`EnglishLabAIDB`)

### Nhóm A: Tài khoản & Phân quyền (1 bảng)

#### 1. Bảng `Users`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `UserId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã định danh người dùng |
| `FullName` | `NVARCHAR(150)` | `NOT NULL` | Họ và tên |
| `Email` | `NVARCHAR(255)` | `NOT NULL`, **UNIQUE** | Email đăng nhập duy nhất (`BR-01`) |
| `PasswordHash` | `NVARCHAR(500)` | `NOT NULL` | Mật khẩu đã băm PBKDF2 (`NFR-01`) |
| `Role` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Student'` | `'Admin'` \| `'Student'` |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Active'` | `'Active'` \| `'Locked'` |
| `PhoneNumber` | `NVARCHAR(20)` | `NULL` | Số điện thoại (hồ sơ cá nhân `FR-ACC-05`) |
| `AvatarUrl` | `NVARCHAR(500)` | `NULL` | Đường dẫn ảnh đại diện |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm đăng ký |
| `UpdatedAt` | `DATETIME2` | `NULL` | Thời điểm cập nhật gần nhất |

### Nhóm B: Khóa học, Chương, Bài học & Tài liệu (4 bảng)

#### 2. Bảng `Courses`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `CourseId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã khóa học |
| `Title` | `NVARCHAR(200)` | `NOT NULL` | Tên khóa học |
| `Slug` | `NVARCHAR(220)` | `NOT NULL`, **UNIQUE** | Đường dẫn thân thiện |
| `Description` | `NVARCHAR(MAX)` | `NULL` | Mô tả chi tiết khóa học |
| `Objectives` | `NVARCHAR(MAX)` | `NULL` | Mục tiêu khóa học (`FR-CRS-02`) |
| `Level` | `NVARCHAR(50)` | `NOT NULL` | Trình độ (`Beginner` / `Intermediate` / `Advanced`) |
| `Price` | `DECIMAL(18,2)` | `NOT NULL`, `DEFAULT 0` | Giá bán (VNĐ) |
| `ThumbnailUrl` | `NVARCHAR(500)` | `NULL` | Đường dẫn ảnh đại diện |
| `PreviewVideoUrl` | `NVARCHAR(500)` | `NULL` | Đường dẫn/URL video giới thiệu công khai (`BR-03`) |
| `PreviewVideoType` | `NVARCHAR(20)` | `NULL` | `'Upload'` \| `'YouTube'` \| `'ExternalUrl'` |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Draft'` | `'Draft'` \| `'Published'` \| `'Hidden'` (`BR-02`) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo |
| `UpdatedAt` | `DATETIME2` | `NULL` | Thời điểm cập nhật |

#### 3. Bảng `CourseSections`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `SectionId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã chương |
| `CourseId` | `INT` | `NOT NULL`, **FK** → `Courses(CourseId)` `NO ACTION` | Thuộc khóa học nào |
| `Title` | `NVARCHAR(200)` | `NOT NULL` | Tên chương |
| `SortOrder` | `INT` | `NOT NULL`, `DEFAULT 1` | Thứ tự sắp xếp (`FR-CRS-07`) |
| `IsActive` | `BIT` | `NOT NULL`, `DEFAULT 1` | `1` = hiển thị; `0` = ẩn với học viên mới (học viên cũ vẫn truy cập bài đã chốt trong chương) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo |

#### 4. Bảng `Lessons`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `LessonId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã bài học |
| `SectionId` | `INT` | `NOT NULL`, **FK** → `CourseSections(SectionId)` `NO ACTION` | Thuộc chương nào |
| `Title` | `NVARCHAR(200)` | `NOT NULL` | Tên bài học |
| `Description` | `NVARCHAR(MAX)` | `NULL` | Mô tả ngắn bài học |
| `TranscriptText` | `NVARCHAR(MAX)` | `NULL` | Nội dung bài giảng/phụ đề để AI sinh câu hỏi (`FR-AI-01`) |
| `VideoSourceType` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Upload'` | `'Upload'` \| `'YouTube'` \| `'ExternalUrl'` |
| `VideoUrl` | `NVARCHAR(500)` | `NULL` | Đường dẫn file MP4 cục bộ hoặc link nhúng (không lưu BLOB) |
| `DurationSeconds` | `INT` | `NOT NULL`, `DEFAULT 0` | Thời lượng video (giây) |
| `SortOrder` | `INT` | `NOT NULL`, `DEFAULT 1` | Thứ tự bài trong chương |
| `IsPreview` | `BIT` | `NOT NULL`, `DEFAULT 0` | `1` = cho phép khách xem trước (`FR-CRS-03`) |
| `IsCountedForProgress` | `BIT` | `NOT NULL`, `DEFAULT 1` | `1` = tính vào tổng tiến độ khóa học (`BR-07`) |
| `IsActive` | `BIT` | `NOT NULL`, `DEFAULT 1` | `1` = đang hoạt động; `0` = ẩn với học viên mới (học viên cũ vẫn học được nếu có trong `LearningProgresses`) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo |
| `UpdatedAt` | `DATETIME2` | `NULL` | Thời điểm cập nhật |

#### 5. Bảng `LessonResources`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `ResourceId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã tài liệu |
| `LessonId` | `INT` | `NOT NULL`, **FK** → `Lessons(LessonId)` `CASCADE` | Thuộc bài học |
| `FileName` | `NVARCHAR(255)` | `NOT NULL` | Tên hiển thị của tài liệu |
| `FileUrl` | `NVARCHAR(500)` | `NOT NULL` | Đường dẫn lưu file hoặc URL tài liệu |
| `ResourceType` | `NVARCHAR(30)` | `NOT NULL` | `'PDF'` \| `'DOCX'` \| `'Slide'` \| `'Link'` \| `'Other'` |
| `FileSizeBytes` | `BIGINT` | `NULL` | Dung lượng file (bytes) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tải lên |

### Nhóm C: Đơn hàng, Thanh toán, Quyền học & Tiến độ LMS (4 bảng)

#### 6. Bảng `Orders`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `OrderId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã khóa chính |
| `OrderCode` | `NVARCHAR(50)` | `NOT NULL`, **UNIQUE** | Mã đơn duy nhất (`BR-05`) |
| `UserId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Học viên đặt mua |
| `CourseId` | `INT` | `NOT NULL`, **FK** → `Courses(CourseId)` `NO ACTION` | Khóa học đăng ký (`FR-ORD-03`) |
| `TotalAmount` | `DECIMAL(18,2)` | `NOT NULL` | Số tiền khóa học tại thời điểm đặt |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Pending'` | `'Pending'` \| `'Paid'` \| `'Failed'` \| `'Cancelled'` \| `'Refunded'` |
| `PaymentMethod` | `NVARCHAR(30)` | `NOT NULL`, `DEFAULT 'QR_Sandbox'` | `'QR_Sandbox'` \| `'ManualAdmin'` |
| `Note` | `NVARCHAR(500)` | `NULL` | Ghi chú giao dịch / ghi chú Admin |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo đơn |
| `PaidAt` | `DATETIME2` | `NULL` | Thời điểm thanh toán thành công |

#### 7. Bảng `PaymentTransactions`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `TransactionId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã giao dịch nội bộ |
| `OrderId` | `INT` | `NOT NULL`, **FK** → `Orders(OrderId)` `NO ACTION` | Đơn hàng tương ứng |
| `Provider` | `NVARCHAR(50)` | `NOT NULL` | `'QR_Sandbox'` \| `'AdminManual'` |
| `ProviderReference` | `NVARCHAR(100)` | `NOT NULL`, **UNIQUE** | Mã tham chiếu duy nhất (Admin duyệt tay cũng sinh mã duy nhất) |
| `Amount` | `DECIMAL(18,2)` | `NOT NULL` | Số tiền giao dịch |
| `Status` | `NVARCHAR(20)` | `NOT NULL` | `'Pending'` \| `'Success'` \| `'Failed'` |
| `RawPayload` | `NVARCHAR(MAX)` | `NULL` | Dữ liệu JSON callback gốc |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm ghi nhận |
| `PaidAt` | `DATETIME2` | `NULL` | Thời điểm xác nhận thành công |
| **Filtered Unique** | `UNIQUE (OrderId) WHERE [Status] = N'Success'` | **Filtered Unique Index** | 1 đơn hàng tối đa 1 giao dịch thành công |

#### 8. Bảng `Enrollments`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `EnrollmentId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã quyền học |
| `UserId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Học viên |
| `CourseId` | `INT` | `NOT NULL`, **FK** → `Courses(CourseId)` `NO ACTION` | Khóa học |
| `OrderId` | `INT` | **`NULL`**, **FK** → `Orders(OrderId)` `NO ACTION` | Đơn hàng kích hoạt (`NULL` nếu Admin cấp trực tiếp) |
| `RequiredQuizIdsSnapshot` | `NVARCHAR(MAX)` | `NOT NULL`, `DEFAULT '[]'`, **CHECK `ISJSON(..., ARRAY) = 1`** | JSON Array các số nguyên dương `INT` không trùng lặp thuộc đúng `CourseId`, chốt khi kích hoạt lần đầu (không ghi đè khi tái kích hoạt) |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Active'` | `'Inactive'` \| `'Active'` \| `'Revoked'` \| `'Expired'` |
| `ActivatedAt` | `DATETIME2` | `NULL` | Thời điểm kích hoạt quyền học |
| `ExpiresAt` | `DATETIME2` | `NULL` | Thời điểm hết hạn (`NULL` = học trọn đời) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo bản ghi |
| **Unique Index** | `UNIQUE (UserId, CourseId)` | **Unique Index** | Chống kích hoạt trùng quyền học |
| **Filtered Unique** | `UNIQUE (OrderId) WHERE [OrderId] IS NOT NULL` | **Filtered Unique Index** | 1 đơn hàng chỉ liên kết với tối đa 1 `Enrollment` |
| **CHECK Constraint** | `ISJSON([RequiredQuizIdsSnapshot], ARRAY) = 1` | **CHECK Constraint** | Bảo đảm dữ liệu snapshot luôn là **JSON Array** hợp lệ trên SQL Server 2022 |

#### 9. Bảng `LearningProgresses`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `ProgressId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã bản ghi tiến độ |
| `UserId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Học viên |
| `LessonId` | `INT` | `NOT NULL`, **FK** → `Lessons(LessonId)` `NO ACTION` | Bài học (bảo toàn lịch sử & chương trình đã đăng ký) |
| `ProgressPercent` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 0` | Phần trăm hoàn thành (`0` → `100`) |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'NotStarted'` | `'NotStarted'` \| `'InProgress'` \| `'Completed'` |
| `LastPositionSeconds` | `INT` | `NOT NULL`, `DEFAULT 0` | Vị trí giây video đang xem dở (`FR-LMS-05`) |
| `FirstAccessedAt` | `DATETIME2` | **`NULL`** | Thời điểm mở bài lần đầu (`NULL` nếu mới khởi tạo khi đăng ký) |
| `CompletedAt` | `DATETIME2` | `NULL` | Thời điểm hoàn thành bài |
| `UpdatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm cập nhật gần nhất |
| **Unique Index** | `UNIQUE (UserId, LessonId)` | **Unique Index** | Mỗi cặp học viên – bài học đúng 1 bản ghi (`BR-06`) |

### Nhóm D: Ngân hàng câu hỏi, AI Sinh câu hỏi & Kiểm tra đánh giá (6 bảng)

#### 10. Bảng `Questions`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `QuestionId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã câu hỏi |
| `Topic` | `NVARCHAR(30)` | `NOT NULL` | `'Vocabulary'` \| `'Grammar'` \| `'Reading'` |
| `Content` | `NVARCHAR(MAX)` | `NOT NULL` | Nội dung câu hỏi (bị khóa chỉnh sửa nếu nằm trong Quiz bắt buộc đã chốt) |
| `OptionsJson` | `NVARCHAR(MAX)` | `NOT NULL` | JSON các phương án A/B/C/D (bị khóa chỉnh sửa nếu nằm trong Quiz bắt buộc đã chốt) |
| `CorrectAnswer` | `NVARCHAR(10)` | `NOT NULL` | Đáp án đúng `'A'`\|`'B'`\|`'C'`\|`'D'` (bị khóa chỉnh sửa nếu nằm trong Quiz bắt buộc đã chốt) |
| `Explanation` | `NVARCHAR(MAX)` | `NULL` | Giải thích tham khảo (bị khóa chỉnh sửa nếu câu hỏi đang thuộc Quiz bắt buộc đã chốt) |
| `SourceLessonId` | `INT` | **`NULL`**, **FK** → `Lessons(LessonId)` `SET NULL` | Bài học nguồn (`NULL` nếu soạn độc lập/thủ công) |
| `SourceType` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Manual'` | `'Manual'` \| `'AI_Approved'` |
| `ApprovedFromDraftId` | `INT` | **`NULL`**, **FK** → `AIQuestionDrafts(DraftId)` `NO ACTION` | Bản nháp AI gốc (`NULL` nếu câu hỏi thủ công) |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Active'` | `'Active'` \| `'Inactive'` |
| `CreatedBy` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Admin tạo / duyệt câu hỏi |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm đưa vào ngân hàng |
| `UpdatedAt` | `DATETIME2` | `NULL` | Thời điểm cập nhật |
| **Filtered Unique** | `UNIQUE (ApprovedFromDraftId) WHERE [ApprovedFromDraftId] IS NOT NULL` | **Filtered Unique Index** | 1 bản nháp AI chỉ chuyển thành 1 câu hỏi chính thức |

#### 11. Bảng `AIQuestionDrafts`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `DraftId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã bản nháp câu hỏi AI |
| `BatchId` | `UNIQUEIDENTIFIER` | `NOT NULL` | Mã đợt sinh |
| `SourceLessonId` | `INT` | **`NULL`**, **FK** → `Lessons(LessonId)` `SET NULL` | Bài học nguồn (`NULL` khi Admin nhập văn bản thủ công) |
| `Topic` | `NVARCHAR(30)` | `NOT NULL` | `'Vocabulary'` \| `'Grammar'` \| `'Reading'` |
| `SourceText` | `NVARCHAR(MAX)` | `NULL` | Văn bản nguồn gửi cho AI |
| `PromptConfigJson` | `NVARCHAR(MAX)` | `NULL` | Tham số prompt |
| `GeneratedContent` | `NVARCHAR(MAX)` | `NOT NULL` | Nội dung câu hỏi AI đề xuất |
| `OptionsJson` | `NVARCHAR(MAX)` | `NOT NULL` | JSON các phương án A–D |
| `SuggestedAnswer` | `NVARCHAR(10)` | `NOT NULL` | Đáp án dự kiến |
| `SuggestedExplanation` | `NVARCHAR(MAX)` | `NULL` | Giải thích tham khảo |
| `ReviewStatus` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Pending'` | `'Pending'` \| `'Approved'` \| `'Rejected'` \| `'NeedsEdit'` |
| `ValidationWarning` | `NVARCHAR(500)` | `NULL` | Cảnh báo lỗi định dạng từ AI |
| `ReviewerId` | `INT` | **`NULL`**, **FK** → `Users(UserId)` `NO ACTION` | Admin duyệt (`NULL` khi đang `Pending`) |
| `ReviewedAt` | `DATETIME2` | `NULL` | Thời điểm duyệt |
| `CreatedBy` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Admin yêu cầu sinh |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm sinh |

#### 12. Bảng `Quizzes`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `QuizId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã bài kiểm tra |
| `CourseId` | `INT` | `NOT NULL`, **FK** → `Courses(CourseId)` `NO ACTION` | Khóa học chứa bài kiểm tra (khóa đổi nếu `QuizId` nằm trong `RequiredQuizIdsSnapshot`) |
| `LessonId` | `INT` | **`NULL`**, **FK** → `Lessons(LessonId)` `NO ACTION` | Bài học gắn kèm (`NULL` nếu kiểm tra cuối khóa; phải thuộc đúng `CourseId`; khóa đổi nếu Quiz đã snapshot) |
| `Title` | `NVARCHAR(200)` | `NOT NULL` | Tên bài kiểm tra (vẫn cho phép sửa khi Quiz đã khóa nếu không đổi nội dung đánh giá) |
| `Description` | `NVARCHAR(MAX)` | `NULL` | Mô tả / hướng dẫn (vẫn cho phép sửa khi Quiz đã khóa) |
| `DurationMinutes` | `INT` | `NULL` | Thời lượng phút (`> 0` nếu có; `NULL` = không giới hạn; khóa đổi nếu Quiz đã snapshot) |
| `PassScore` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 70.00` | Điểm đạt thang 100 (`0 < PassScore <= 100`; khóa đổi nếu Quiz đã snapshot) |
| `IsRequiredForCertificate` | `BIT` | `NOT NULL`, `DEFAULT 1` | Bắt buộc đạt để cấp chứng chỉ (chỉ áp dụng cho `Enrollment` mới; `Enrollment` cũ luôn căn cứ `RequiredQuizIdsSnapshot`) |
| `ShowAnswersAfterSubmit` | `BIT` | `NOT NULL`, `DEFAULT 1` | Cho phép xem lại đáp án sau khi nộp (khóa đổi nếu `QuizId` đã nằm trong `RequiredQuizIdsSnapshot`) |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Published'` | `'Draft'` \| `'Published'` \| `'Hidden'` (vẫn cho phép ẩn với học viên mới khi bị khóa cấu hình) |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm tạo |
| `UpdatedAt` | `DATETIME2` | `NULL` | Thời điểm cập nhật |

#### 13. Bảng `QuizQuestions`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `QuizId` | `INT` | **PK**, `NOT NULL`, **FK** → `Quizzes(QuizId)` `CASCADE` | Mã bài kiểm tra (không thêm/xóa dòng nếu `QuizId` đã nằm trong `RequiredQuizIdsSnapshot`) |
| `QuestionId` | `INT` | **PK**, `NOT NULL`, **FK** → `Questions(QuestionId)` `NO ACTION` | Mã câu hỏi từ ngân hàng |
| `Score` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 1.00` | Trọng số điểm câu hỏi (bắt buộc `> 0`; khóa sửa nếu Quiz đã chốt) |
| `SortOrder` | `INT` | `NOT NULL`, `DEFAULT 1` | Thứ tự câu hỏi (khóa sửa nếu Quiz đã chốt trong `RequiredQuizIdsSnapshot`) |

#### 14. Bảng `QuizAttempts`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `AttemptId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã lượt làm bài |
| `UserId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Học viên làm bài |
| `QuizId` | `INT` | `NOT NULL`, **FK** → `Quizzes(QuizId)` `NO ACTION` | Bài kiểm tra |
| `QuizTitleSnapshot` | `NVARCHAR(200)` | `NOT NULL` | Bản sao bất biến tên bài kiểm tra tại thời điểm bắt đầu làm bài |
| `DurationMinutesSnapshot` | `INT` | `NULL` | Bản sao bất biến thời lượng (phút) lúc bắt đầu làm bài (`NULL` = không giới hạn) |
| `PassScoreSnapshot` | `DECIMAL(5,2)` | `NOT NULL` | Bản sao bất biến điểm đạt (%) lúc bắt đầu làm bài (dùng để xét `Passed`/`Failed`) |
| `ShowAnswersAfterSubmitSnapshot` | `BIT` | `NOT NULL` | Bản sao bất biến chính sách hiển thị đáp án sau khi nộp lúc bắt đầu làm bài |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'InProgress'` | `'InProgress'` \| `'Submitted'` |
| `StartedAt` | `DATETIME2` | `NOT NULL` | Thời điểm bắt đầu làm |
| `SubmittedAt` | `DATETIME2` | `NULL` | Thời điểm nộp bài |
| `TotalScore` | `DECIMAL(6,2)` | `NOT NULL`, `DEFAULT 0` | Tổng điểm đạt được |
| `MaxScore` | `DECIMAL(6,2)` | `NOT NULL`, `DEFAULT 0` | Tổng điểm tối đa tại thời điểm bắt đầu làm (bắt buộc `> 0`, bằng tổng `QuestionScoreSnapshot`) |
| `ScorePercent` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 0` | Điểm quy đổi `%` |
| `ResultStatus` | `NVARCHAR(20)` | `NULL` | `'Passed'` \| `'Failed'` |

#### 15. Bảng `AttemptAnswers`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `AnswerId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã câu trả lời |
| `AttemptId` | `INT` | `NOT NULL`, **FK** → `QuizAttempts(AttemptId)` `NO ACTION` | Thuộc lượt làm bài |
| `QuestionId` | `INT` | `NOT NULL`, **FK** → `Questions(QuestionId)` `NO ACTION` | Tham chiếu câu hỏi gốc |
| `QuestionContentSnapshot` | `NVARCHAR(MAX)` | `NOT NULL` | Bản sao bất biến nội dung câu hỏi lúc bắt đầu làm bài (không cập nhật ngược) |
| `OptionsJsonSnapshot` | `NVARCHAR(MAX)` | `NOT NULL` | Bản sao bất biến phương án A–D lúc bắt đầu làm bài (không cập nhật ngược) |
| `CorrectAnswerSnapshot` | `NVARCHAR(10)` | `NOT NULL` | Bản sao bất biến đáp án đúng lúc bắt đầu làm bài (chỉ xử lý phía Server trước khi nộp) |
| `ExplanationSnapshot` | `NVARCHAR(MAX)` | `NULL` | Bản sao bất biến giải thích tham khảo lúc bắt đầu làm bài (không cập nhật ngược) |
| `QuestionScoreSnapshot` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 1.00` | Bản sao bất biến trọng số điểm câu hỏi (`QuizQuestions.Score`) lúc bắt đầu làm bài |
| `SortOrderSnapshot` | `INT` | `NOT NULL`, `DEFAULT 1` | Bản sao bất biến thứ tự câu hỏi (`QuizQuestions.SortOrder`) lúc bắt đầu làm bài |
| `SelectedAnswer` | `NVARCHAR(10)` | `NULL` | Phương án học viên chọn |
| `IsCorrect` | `BIT` | `NOT NULL`, `DEFAULT 0` | Kết quả đúng/sai (đối chiếu với `CorrectAnswerSnapshot`) |
| `AwardedScore` | `DECIMAL(5,2)` | `NOT NULL`, `DEFAULT 0` | Điểm đạt được (`QuestionScoreSnapshot` nếu đúng, `0` nếu sai) |
| `AIExplanation` | `NVARCHAR(MAX)` | `NULL` | Lời giải thích lỗi sai do Gemini tạo |
| `AIExplanationStatus` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'NotRequired'` | `'NotRequired'` \| `'Pending'` \| `'Success'` \| `'Failed'` |
| **Unique Index** | `UNIQUE (AttemptId, QuestionId)` | **Unique Index** | Mỗi câu hỏi đúng 1 dòng trả lời trong 1 lượt thi |

### Nhóm E: Chứng chỉ & Nhật ký hệ thống (3 bảng)

#### 16. Bảng `Certificates`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `CertificateId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã khóa chính |
| `UserId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Học viên được cấp |
| `CourseId` | `INT` | `NOT NULL`, **FK** → `Courses(CourseId)` `NO ACTION` | Khóa học hoàn thành |
| `CertificateCode` | `NVARCHAR(50)` | `NOT NULL`, **UNIQUE** | Mã chứng chỉ duy nhất in PDF & tra cứu |
| `IssuedAt` | `DATETIME2` | `NOT NULL` | Thời điểm cấp |
| `Status` | `NVARCHAR(20)` | `NOT NULL`, `DEFAULT 'Valid'` | `'Valid'` \| `'Revoked'` |
| **Unique Index** | `UNIQUE (UserId, CourseId)` | **Unique Index** | 1 học viên chỉ có 1 chứng chỉ cho mỗi khóa |

#### 17. Bảng `AIRequestLogs`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `RequestId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã nhật ký |
| `RequestType` | `NVARCHAR(30)` | `NOT NULL` | `'GenerateQuestions'` \| `'ExplainWrongAnswer'` |
| `RelatedId` | `INT` | `NULL` | `LessonId` hoặc `AttemptId` liên quan |
| `RequestedByUserId` | `INT` | **`NULL`**, **FK** → `Users(UserId)` `SET NULL` | Người kích hoạt (`NULL` nếu tác vụ hệ thống) |
| `ModelName` | `NVARCHAR(100)` | `NULL` | Tên model Gemini đã gọi |
| `Status` | `NVARCHAR(20)` | `NOT NULL` | `'Success'` \| `'Failed'` \| `'Timeout'` \| `'InvalidFormat'` \| `'RateLimited'` |
| `HttpStatusCode` | `INT` | `NULL` | Mã HTTP trả về |
| `LatencyMs` | `INT` | `NULL` | Thời gian phản hồi (ms) |
| `ErrorMessage` | `NVARCHAR(1000)` | `NULL` | Chi tiết lỗi |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm gọi AI |

#### 18. Bảng `AuditLogs`
| Cột | Kiểu dữ liệu | NULL / Ràng buộc | Mô tả |
|---|---|---|---|
| `LogId` | `INT IDENTITY(1,1)` | **PK**, `NOT NULL` | Mã nhật ký |
| `AdminId` | `INT` | `NOT NULL`, **FK** → `Users(UserId)` `NO ACTION` | Tài khoản Admin thao tác |
| `Action` | `NVARCHAR(100)` | `NOT NULL` | Hành động (`ApproveAIQuestion`, `ConfirmOrder`, `RevokeEnrollment`, `ReactivateEnrollment`...) |
| `ObjectType` | `NVARCHAR(50)` | `NOT NULL` | Loại đối tượng (`AIQuestionDraft`, `Order`, `Enrollment`, `User`, `Course`, `Quiz`) |
| `ObjectId` | `INT` | `NULL` | Mã bản ghi bị tác động |
| `DetailJson` | `NVARCHAR(MAX)` | `NULL` | Chi tiết bổ sung |
| `CreatedAt` | `DATETIME2` | `NOT NULL` | Thời điểm thao tác |

---

## 8. Chiến lược bảo mật cấu hình (`NFR-10`)

- **SQL Server (`.\SQLEXPRESS`):** Chuỗi kết nối Windows Authentication trong `appsettings.json`, không lưu mật khẩu.
- **Google Gemini API Key:** Lưu trong **`.NET User Secrets`** (`dotnet user-secrets set "Gemini:ApiKey" "..."`) / biến môi trường, không hardcode trong mã nguồn.
- **Bảo vệ ứng dụng (`NFR-03`):** EF Core LINQ chống SQL Injection; `[ValidateAntiForgeryToken]` chống CSRF; Razor HTML-encode + kiểm tra whitelist phần mở rộng file upload chống XSS & file độc hại.
