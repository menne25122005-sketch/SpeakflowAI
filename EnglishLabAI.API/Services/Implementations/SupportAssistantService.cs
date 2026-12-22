using System.Globalization;
using System.Text;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Support;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class SupportAssistantService : ISupportAssistantService
{
    private const int MaxMessageLength = 500;
    private const int MaxHistoryTurns = 6;

    private static readonly string[] ExamCheatingKeywords =
    [
        "giải hộ", "giai ho", "làm hộ bài thi", "lam ho bai thi", "đáp án bài kiểm tra",
        "dap an bai kiem tra", "đáp án đề thi", "dap an de thi", "chọn đáp án nào",
        "chon dap an nao", "câu này chọn a", "cau nay chon a", "giải giúp câu trắc nghiệm",
        "giai giup cau trac nghiem", "tiết lộ đáp án", "tiet lo dap an"
    ];

    private static readonly string[] EscalationKeywords =
    [
        "chuyển khoản rồi", "chuyen khoan roi", "đã thanh toán nhưng chưa mở",
        "da thanh toan nhung chua mo", "bị khóa tài khoản", "bi khoa tai khoan",
        "hoàn tiền", "hoan tien", "lỗi giao dịch", "loi giao dich", "không xem được video",
        "khong xem duoc video", "gặp admin", "gap admin", "liên hệ admin", "lien he admin",
        "hỗ trợ kỹ thuật", "ho tro ky thuat", "lỗi tài khoản", "loi tai khoan", "mất đơn hàng"
    ];

    private readonly ApplicationDbContext _dbContext;
    private readonly IGeminiAIService _geminiService;
    private readonly ILogger<SupportAssistantService> _logger;

    public SupportAssistantService(
        ApplicationDbContext dbContext,
        IGeminiAIService geminiService,
        ILogger<SupportAssistantService> logger)
    {
        _dbContext = dbContext;
        _geminiService = geminiService;
        _logger = logger;
    }

    public async Task<SupportAiChatResponse> ChatAsync(
        SupportAiChatRequest request,
        int? currentUserId,
        CancellationToken cancellationToken = default)
    {
        var rawMessage = (request.Message ?? string.Empty).Trim();
        var safeMessage = rawMessage.Length > MaxMessageLength
            ? rawMessage[..MaxMessageLength]
            : rawMessage;

        var normalizedLower = safeMessage.ToLowerInvariant();

        // Chặn cứng yêu cầu giải hộ / tiết lộ đáp án bài kiểm tra (BR-09)
        if (ContainsAny(normalizedLower, ExamCheatingKeywords))
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Trợ lý English Lab AI không thể giải hộ hoặc tiết lộ đáp án câu hỏi trong bài kiểm tra trắc nghiệm để đảm bảo tính công bằng học tập.\n" +
                    "Bạn hãy tự hoàn thành và nộp bài thi — ngay sau khi nộp, hệ thống sẽ chấm điểm tự động và English Lab AI sẽ giải thích chi tiết từng câu làm sai theo 3 ý rõ ràng (vì sao sai, vì sao đúng và mẹo ghi nhớ).",
                SuggestedCourses = [],
                ShouldEscalateToTicket = false,
                IsFallback = false
            };
        }

        // Chỉ truy vấn khóa học công khai (Status == Published) — tuyệt đối không đưa Draft/Hidden (BR-02)
        var publishedCourses = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => c.Status == "Published")
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new GeminiSupportCourseContextItem
            {
                Id = c.CourseId,
                Slug = c.Slug,
                Title = c.Title,
                Level = c.Level,
                Price = c.Price,
                ShortSummary = c.Description ?? c.Objectives
            })
            .Take(40)
            .ToListAsync(cancellationToken);

        var safeHistory = (request.History ?? [])
            .Where(h => !string.IsNullOrWhiteSpace(h.Content))
            .TakeLast(MaxHistoryTurns)
            .Select(h => new GeminiSupportHistoryTurn
            {
                Role = string.Equals(h.Role, "assistant", StringComparison.OrdinalIgnoreCase) ? "assistant" : "user",
                Content = h.Content.Trim().Length > 400 ? h.Content.Trim()[..400] : h.Content.Trim()
            })
            .ToList();

        try
        {
            var aiResult = await _geminiService.SupportAssistantChatAsync(
                new GeminiSupportChatInput
                {
                    UserMessage = safeMessage,
                    History = safeHistory,
                    PublishedCourses = publishedCourses,
                    RequestedByUserId = currentUserId
                },
                cancellationToken);

            if (aiResult.Succeeded && !string.IsNullOrWhiteSpace(aiResult.Reply))
            {
                var courseLookup = publishedCourses.ToDictionary(c => c.Id);
                var suggested = aiResult.SuggestedCourseIds
                    .Where(id => courseLookup.ContainsKey(id))
                    .Distinct()
                    .Take(3)
                    .Select(id => ToSuggestedDto(courseLookup[id]))
                    .ToList();

                var shouldEscalate = aiResult.ShouldEscalateToTicket || ContainsAny(normalizedLower, EscalationKeywords);

                return new SupportAiChatResponse
                {
                    Reply = aiResult.Reply.Trim(),
                    SuggestedCourses = suggested,
                    ShouldEscalateToTicket = shouldEscalate,
                    IsFallback = false
                };
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "SupportAssistantChat gặp lỗi ngoại lệ, chuyển sang cơ chế dự phòng.");
        }

        // Cơ chế dự phòng (NFR-05): không bao giờ trả 500
        return BuildFallbackResponse(safeMessage, publishedCourses);
    }

    private static SupportAiChatResponse BuildFallbackResponse(
        string message,
        List<GeminiSupportCourseContextItem> publishedCourses)
    {
        var lower = message.ToLowerInvariant();
        var shouldEscalate = ContainsAny(lower, EscalationKeywords);
        var matchedCourses = MatchCoursesByKeywords(message, publishedCourses);

        if (shouldEscalate)
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Trợ lý AI hiện tạm gián đoạn kết nối, tuy nhiên vấn đề bạn mô tả cần Quản trị viên kiểm tra trực tiếp trên hệ thống.\n" +
                    "Bạn vui lòng bấm nút \"Tạo phiếu hỗ trợ cho Admin\" bên dưới (kèm mã đơn hàng hoặc tên khóa học nếu có) để đội ngũ English Lab AI xử lý sớm nhất.",
                SuggestedCourses = [],
                ShouldEscalateToTicket = true,
                IsFallback = true
            };
        }

        if (ContainsAny(lower, ["thanh toán", "thanh toan", "qr", "mua khóa", "mua khoa", "đơn hàng", "don hang", "mở khóa", "mo khoa"]))
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Để đăng ký và mở khóa học trên English Lab AI:\n" +
                    "1. Chọn khóa học bạn muốn và bấm \"Mua khóa học ngay\" (hoặc \"Đăng ký học miễn phí ngay\" với khóa 0 đ).\n" +
                    "2. Tại trang đơn hàng, quét mã QR hoặc bấm \"Giả lập thanh toán thành công\" (chế độ Sandbox) để kích hoạt ngay.\n" +
                    "Nếu đã thanh toán mà chưa mở khóa, bạn hãy mở mục Câu hỏi thường gặp (FAQ) hoặc gửi phiếu hỗ trợ cho Admin.",
                SuggestedCourses = matchedCourses,
                ShouldEscalateToTicket = false,
                IsFallback = true
            };
        }

        if (ContainsAny(lower, ["chứng chỉ", "chung chi", "pdf", "certificate", "qr xác thực"]))
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Để nhận chứng chỉ hoàn thành PDF A4 trên English Lab AI:\n" +
                    "1. Hoàn thành đủ tỷ lệ bài học video quy định của khóa (mặc định 100%, xem từ 85% thời lượng bài trở lên).\n" +
                    "2. Đạt toàn bộ các bài kiểm tra bắt buộc của khóa học.\n" +
                    "Sau đó bạn vào mục \"Chứng chỉ của tôi\" để yêu cầu cấp và tải/in PDF kèm mã QR xác thực công khai.",
                SuggestedCourses = [],
                ShouldEscalateToTicket = false,
                IsFallback = true
            };
        }

        if (ContainsAny(lower, ["kiểm tra", "kiem tra", "quiz", "giải thích", "giai thich", "câu sai", "cau sai", "ôn luyện", "on luyen"]))
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Bạn có thể làm bài kiểm tra trong tab \"Bài kiểm tra\" của phòng học hoặc truy cập mục \"Thi & Ôn luyện\" (/my-exams).\n" +
                    "Sau khi nộp bài, hệ thống tự động chấm điểm và English Lab AI sẽ giải thích chi tiết từng câu làm sai theo 3 ý (vì sao sai, vì sao đúng và mẹo ghi nhớ).\n" +
                    "Nếu AI tạm bận lúc nộp bài, bạn luôn có thể bấm nút \"Tạo lại giải thích AI\" ngay trên màn hình kết quả.",
                SuggestedCourses = [],
                ShouldEscalateToTicket = false,
                IsFallback = true
            };
        }

        if (ContainsAny(lower, ["tiến độ", "tien do", "video", "lịch sử", "lich su", "học tiếp", "hoc tiep"]))
        {
            return new SupportAiChatResponse
            {
                Reply =
                    "Hệ thống tự động lưu vị trí xem video mỗi 10 giây và khi tạm dừng để bạn học tiếp đúng đoạn đang dở.\n" +
                    "Mỗi bài học được tính hoàn thành khi bạn xem từ 85% thời lượng trở lên hoặc bấm \"Đánh dấu đã hoàn thành\".\n" +
                    "Bạn có thể theo dõi tổng quan tại \"Khóa học của tôi\" hoặc \"Lịch sử học tập\".",
                SuggestedCourses = [],
                ShouldEscalateToTicket = false,
                IsFallback = true
            };
        }

        if (matchedCourses.Count > 0)
        {
            var sb = new StringBuilder();
            sb.AppendLine("Trợ lý AI hiện tạm gián đoạn kết nối, nhưng mình đã tìm được một số khóa học công khai phù hợp trên English Lab AI:");
            foreach (var c in matchedCourses)
            {
                var priceLabel = c.Price <= 0m
                    ? "Miễn phí"
                    : string.Format(CultureInfo.GetCultureInfo("vi-VN"), "{0:N0} đ", c.Price);
                sb.AppendLine($"• {c.Title} ({c.Level} — {priceLabel})");
            }
            sb.Append("Bạn có thể bấm trực tiếp vào thẻ khóa học bên dưới để xem chi tiết, hoặc ghé Trung tâm Trợ giúp / tạo phiếu hỗ trợ nếu cần tư vấn thêm.");

            return new SupportAiChatResponse
            {
                Reply = sb.ToString(),
                SuggestedCourses = matchedCourses,
                ShouldEscalateToTicket = false,
                IsFallback = true
            };
        }

        return new SupportAiChatResponse
        {
            Reply =
                "Trợ lý AI tạm thời chưa kết nối được tới Google Gemini. Bạn vẫn có thể tham khảo ngay các hướng dẫn nhanh tại Trung tâm FAQ (/support) về thanh toán QR, tiến độ video, bài kiểm tra AI và chứng chỉ PDF.\n" +
                "Nếu cần tư vấn lộ trình chi tiết hoặc hỗ trợ kỹ thuật, hãy bấm \"Tạo phiếu hỗ trợ cho Admin\" bên dưới nhé.",
            SuggestedCourses = publishedCourses.Take(2).Select(ToSuggestedDto).ToList(),
            ShouldEscalateToTicket = true,
            IsFallback = true
        };
    }

    private static List<SuggestedCourseDto> MatchCoursesByKeywords(
        string message,
        List<GeminiSupportCourseContextItem> publishedCourses)
    {
        if (publishedCourses.Count == 0)
        {
            return [];
        }

        var lower = message.ToLowerInvariant();
        var scored = new List<(GeminiSupportCourseContextItem Course, int Score)>();

        var isBeginnerIntent = ContainsAny(lower, ["mất gốc", "mat goc", "cơ bản", "co ban", "mới bắt đầu", "moi bat dau", "nền tảng", "nen tang", "beginner", "a1", "a2", "phát âm", "phat am"]);
        var isIeltsIntent = ContainsAny(lower, ["ielts", "học thuật", "hoc thuat", "writing", "speaking", "6.5", "7.0"]);
        var isToeicIntent = ContainsAny(lower, ["toeic", "nghe đọc", "nghe doc"]);
        var isCommIntent = ContainsAny(lower, ["giao tiếp", "giao tiep", "phản xạ", "phan xa", "nói", "noi", "communication", "công sở", "cong so", "business"]);
        var isFreeIntent = ContainsAny(lower, ["miễn phí", "mien phi", "free", "0 đồng", "0d"]);
        var isCourseAsk = ContainsAny(lower, ["khóa", "khoa", "lộ trình", "lo trinh", "học gì", "hoc gi", "nên học", "nen hoc", "tư vấn", "tu van"]);

        var tokens = lower
            .Split([' ', ',', '.', '?', '!', '-', '/', '(', ')'], StringSplitOptions.RemoveEmptyEntries)
            .Where(t => t.Length >= 3)
            .Distinct()
            .ToArray();

        foreach (var course in publishedCourses)
        {
            var haystack = $"{course.Title} {course.Level} {course.ShortSummary}".ToLowerInvariant();
            var score = 0;

            if (isBeginnerIntent && ContainsAny(haystack, ["beginner", "nền tảng", "cơ bản", "mất gốc", "phát âm", "a1", "a2"]))
                score += 6;
            if (isIeltsIntent && haystack.Contains("ielts"))
                score += 6;
            if (isToeicIntent && haystack.Contains("toeic"))
                score += 6;
            if (isCommIntent && ContainsAny(haystack, ["giao tiếp", "communication", "công sở", "business", "phản xạ"]))
                score += 5;
            if (isFreeIntent && course.Price <= 0m)
                score += 5;

            foreach (var token in tokens)
            {
                if (haystack.Contains(token))
                {
                    score += 1;
                }
            }

            if (score > 0)
            {
                scored.Add((course, score));
            }
        }

        if (scored.Count > 0)
        {
            return scored
                .OrderByDescending(x => x.Score)
                .Take(3)
                .Select(x => ToSuggestedDto(x.Course))
                .ToList();
        }

        if (isCourseAsk)
        {
            return publishedCourses.Take(3).Select(ToSuggestedDto).ToList();
        }

        return [];
    }

    private static SuggestedCourseDto ToSuggestedDto(GeminiSupportCourseContextItem item) => new()
    {
        Id = item.Id,
        Slug = item.Slug,
        Title = item.Title,
        Level = item.Level,
        Price = item.Price
    };

    private static bool ContainsAny(string text, IEnumerable<string> keywords)
    {
        foreach (var kw in keywords)
        {
            if (text.Contains(kw, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }
}
