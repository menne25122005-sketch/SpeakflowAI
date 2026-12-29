using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using EnglishLabAI.Common;
using EnglishLabAI.Data;
using EnglishLabAI.Entities;
using EnglishLabAI.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace EnglishLabAI.Services.Implementations;

public class GeminiAIService : IGeminiAIService
{
    public const string HttpClientName = "GeminiAI";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IOptions<GeminiAIOptions> _options;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<GeminiAIService> _logger;

    public GeminiAIService(
        IHttpClientFactory httpClientFactory,
        IOptions<GeminiAIOptions> options,
        IServiceScopeFactory scopeFactory,
        ILogger<GeminiAIService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _options = options;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public GeminiConfigStatusResult GetConfigStatus()
    {
        var opts = _options.Value;
        var apiKey = opts.ApiKey?.Trim() ?? string.Empty;
        var model = string.IsNullOrWhiteSpace(opts.Model) ? "gemini-3.5-flash-lite" : opts.Model.Trim();
        var baseUrl = string.IsNullOrWhiteSpace(opts.BaseUrl)
            ? "https://generativelanguage.googleapis.com/v1beta"
            : opts.BaseUrl.Trim().TrimEnd('/');
        var timeoutSeconds = opts.TimeoutSeconds is >= 5 and <= 180 ? opts.TimeoutSeconds : 45;

        return new GeminiConfigStatusResult
        {
            ApiKeyConfigured = !string.IsNullOrWhiteSpace(apiKey),
            MaskedApiKey = MaskApiKey(apiKey),
            ModelName = model,
            BaseUrl = baseUrl,
            TimeoutSeconds = timeoutSeconds
        };
    }

    public async Task<GeminiConnectionTestResult> TestConnectionAsync(
        int? requestedByUserId = null,
        CancellationToken cancellationToken = default)
    {
        var status = GetConfigStatus();
        var checkedAt = DateTime.UtcNow;

        if (!status.ApiKeyConfigured)
        {
            const string missingKeyMsg = "Chưa cấu hình GeminiAI:ApiKey trong appsettings.json hoặc biến môi trường.";
            await RecordLogAsync("ConnectionTest", null, requestedByUserId, status.ModelName, "Skipped", null, 0, missingKeyMsg, cancellationToken);
            return new GeminiConnectionTestResult
            {
                Connected = false,
                ApiKeyConfigured = false,
                MaskedApiKey = status.MaskedApiKey,
                ModelName = status.ModelName,
                BaseUrl = status.BaseUrl,
                TimeoutSeconds = status.TimeoutSeconds,
                Message = missingKeyMsg,
                CheckedAtUtc = checkedAt
            };
        }

        const string pingPrompt = """
Bạn đang kiểm tra kết nối API cho hệ thống English Lab AI.
Hãy trả về đúng JSON hợp lệ sau, không kèm văn bản bên ngoài:
{"status":"ok","reply":"Kết nối Google Gemini API hoạt động bình thường."}
""";

        var callResult = await InvokeGenerateContentAsync(
            requestType: "ConnectionTest",
            relatedId: null,
            requestedByUserId: requestedByUserId,
            prompt: pingPrompt,
            temperature: 0,
            cancellationToken: cancellationToken);

        string? sampleReply = null;
        if (callResult.Succeeded && !string.IsNullOrWhiteSpace(callResult.RawJsonText))
        {
            try
            {
                using var doc = JsonDocument.Parse(callResult.RawJsonText);
                sampleReply = GetStringProperty(doc.RootElement, "reply", "message", "status");
            }
            catch
            {
                sampleReply = Truncate(callResult.RawJsonText, 160);
            }
        }

        return new GeminiConnectionTestResult
        {
            Connected = callResult.Succeeded,
            ApiKeyConfigured = true,
            MaskedApiKey = status.MaskedApiKey,
            ModelName = callResult.ModelName ?? status.ModelName,
            BaseUrl = status.BaseUrl,
            TimeoutSeconds = status.TimeoutSeconds,
            HttpStatusCode = callResult.HttpStatusCode,
            LatencyMs = callResult.LatencyMs,
            Message = callResult.Succeeded
                ? "Kết nối Google Gemini API thành công và sẵn sàng sinh câu hỏi / giải thích bài thi."
                : (callResult.ErrorMessage ?? "Không thể kết nối tới Google Gemini API."),
            SampleReply = sampleReply,
            CheckedAtUtc = DateTime.UtcNow
        };
    }

    public async Task<GeminiGenerateQuestionsResult> GenerateQuestionsAsync(
        GeminiGenerateQuestionsInput input,
        CancellationToken cancellationToken = default)
    {
        var opts = _options.Value;
        var model = string.IsNullOrWhiteSpace(opts.Model) ? "gemini-3.5-flash-lite" : opts.Model.Trim();

        if (string.IsNullOrWhiteSpace(opts.ApiKey))
        {
            const string missingKeyMsg = "Chưa cấu hình GeminiAI:ApiKey trong appsettings.json hoặc User Secrets.";
            await RecordLogAsync("GenerateQuestions", input.RelatedLessonId, input.RequestedByUserId, model, "Skipped", null, 0, missingKeyMsg, cancellationToken);
            return new GeminiGenerateQuestionsResult
            {
                Succeeded = false,
                ModelName = model,
                ErrorMessage = missingKeyMsg
            };
        }

        var prompt = BuildGenerateQuestionsPrompt(input);
        var callResult = await InvokeGenerateContentAsync(
            requestType: "GenerateQuestions",
            relatedId: input.RelatedLessonId,
            requestedByUserId: input.RequestedByUserId,
            prompt: prompt,
            temperature: 0.4,
            cancellationToken: cancellationToken);

        if (!callResult.Succeeded || string.IsNullOrWhiteSpace(callResult.RawJsonText))
        {
            return new GeminiGenerateQuestionsResult
            {
                Succeeded = false,
                ModelName = callResult.ModelName,
                LatencyMs = callResult.LatencyMs,
                ErrorMessage = callResult.ErrorMessage ?? "Không thể nhận dữ liệu câu hỏi từ Google Gemini."
            };
        }

        var parsed = ParseGeneratedQuestions(callResult.RawJsonText);
        if (parsed.Count == 0)
        {
            return new GeminiGenerateQuestionsResult
            {
                Succeeded = false,
                ModelName = callResult.ModelName,
                LatencyMs = callResult.LatencyMs,
                ErrorMessage = "Gemini trả về định dạng JSON không chứa câu hỏi hợp lệ. Vui lòng thử lại."
            };
        }

        return new GeminiGenerateQuestionsResult
        {
            Succeeded = true,
            ModelName = callResult.ModelName,
            LatencyMs = callResult.LatencyMs,
            Questions = parsed
        };
    }

    public async Task<GeminiExplainWrongAnswersResult> ExplainWrongAnswersAsync(
        GeminiExplainWrongAnswersInput input,
        CancellationToken cancellationToken = default)
    {
        if (input.WrongAnswers.Count == 0)
        {
            return new GeminiExplainWrongAnswersResult
            {
                Succeeded = true,
                Status = "NotRequired"
            };
        }

        var opts = _options.Value;
        var model = string.IsNullOrWhiteSpace(opts.Model) ? "gemini-3.5-flash-lite" : opts.Model.Trim();

        if (string.IsNullOrWhiteSpace(opts.ApiKey))
        {
            const string msg = "Giải thích lỗi sai từ English Lab AI tạm thời chưa khả dụng (chưa cấu hình GeminiAI:ApiKey).";
            await RecordLogAsync("ExplainWrongAnswers", input.AttemptId, input.StudentUserId, model, "Skipped", null, 0, msg, cancellationToken);
            return new GeminiExplainWrongAnswersResult
            {
                Succeeded = false,
                Status = "Unavailable",
                Notice = msg
            };
        }

        try
        {
            const int maxBatchSize = 5;
            var allExplanations = new Dictionary<int, string>();
            var batches = input.WrongAnswers
                .Take(30)
                .Chunk(maxBatchSize)
                .ToList();

            var systemInstruction = BuildExplainWrongAnswersSystemInstruction();
            var responseSchema = BuildExplainWrongAnswersResponseSchema();

            foreach (var batch in batches)
            {
                var prompt = BuildExplainWrongAnswersPrompt(batch);
                var callResult = await InvokeGenerateContentAsync(
                    requestType: "ExplainWrongAnswers",
                    relatedId: input.AttemptId,
                    requestedByUserId: input.StudentUserId,
                    prompt: prompt,
                    temperature: 0.2,
                    cancellationToken: cancellationToken,
                    systemInstruction: systemInstruction,
                    responseSchema: responseSchema,
                    maxOutputTokens: 6144);

                // Fallback tự động nếu model/endpoint không hỗ trợ responseSchema (HTTP 400)
                if (!callResult.Succeeded && callResult.HttpStatusCode == StatusCodes.Status400BadRequest)
                {
                    callResult = await InvokeGenerateContentAsync(
                        requestType: "ExplainWrongAnswers",
                        relatedId: input.AttemptId,
                        requestedByUserId: input.StudentUserId,
                        prompt: prompt,
                        temperature: 0.2,
                        cancellationToken: cancellationToken,
                        systemInstruction: systemInstruction,
                        responseSchema: null,
                        maxOutputTokens: 6144);
                }

                if (!callResult.Succeeded || string.IsNullOrWhiteSpace(callResult.RawJsonText))
                {
                    continue;
                }

                var batchParsed = ParseWrongAnswerExplanations(callResult.RawJsonText);
                foreach (var kv in batchParsed)
                {
                    allExplanations[kv.Key] = kv.Value;
                }
            }

            if (allExplanations.Count == 0)
            {
                return new GeminiExplainWrongAnswersResult
                {
                    Succeeded = false,
                    Status = "Unavailable",
                    Notice = "Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng — bạn có thể bấm \"Tạo lại giải thích AI\" sau ít phút."
                };
            }

            return new GeminiExplainWrongAnswersResult
            {
                Succeeded = true,
                Status = "Success",
                ExplanationsByQuestionId = allExplanations
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallback giải thích lỗi sai AI cho AttemptId={AttemptId}", input.AttemptId);
            await RecordLogAsync("ExplainWrongAnswers", input.AttemptId, input.StudentUserId, model, "Failed", null, null, ex.Message, CancellationToken.None);
            return new GeminiExplainWrongAnswersResult
            {
                Succeeded = false,
                Status = "Unavailable",
                Notice = "Giải thích lỗi sai từ English Lab AI tạm thời chưa khả dụng do sự cố kết nối."
            };
        }
    }

    public async Task<GeminiSupportChatResult> SupportAssistantChatAsync(
        GeminiSupportChatInput input,
        CancellationToken cancellationToken = default)
    {
        var opts = _options.Value;
        var model = string.IsNullOrWhiteSpace(opts.Model) ? "gemini-3.5-flash-lite" : opts.Model.Trim();

        if (string.IsNullOrWhiteSpace(opts.ApiKey))
        {
            const string missingKeyMsg = "Chưa cấu hình GeminiAI:ApiKey cho Trợ lý tư vấn.";
            await RecordLogAsync("SupportAssistantChat", null, input.RequestedByUserId, model, "Skipped", null, 0, missingKeyMsg, cancellationToken);
            return new GeminiSupportChatResult
            {
                Succeeded = false,
                ErrorMessage = missingKeyMsg
            };
        }

        try
        {
            var prompt = BuildSupportAssistantChatPrompt(input);
            var callResult = await InvokeGenerateContentAsync(
                requestType: "SupportAssistantChat",
                relatedId: null,
                requestedByUserId: input.RequestedByUserId,
                prompt: prompt,
                temperature: 0.35,
                cancellationToken: cancellationToken);

            if (!callResult.Succeeded || string.IsNullOrWhiteSpace(callResult.RawJsonText))
            {
                return new GeminiSupportChatResult
                {
                    Succeeded = false,
                    ErrorMessage = callResult.ErrorMessage ?? "Không nhận được phản hồi từ Google Gemini."
                };
            }

            var parsed = ParseSupportChatResponse(callResult.RawJsonText);
            if (string.IsNullOrWhiteSpace(parsed.Reply))
            {
                return new GeminiSupportChatResult
                {
                    Succeeded = false,
                    ErrorMessage = "Phản hồi JSON từ Gemini không hợp lệ."
                };
            }

            return new GeminiSupportChatResult
            {
                Succeeded = true,
                Reply = parsed.Reply,
                SuggestedCourseIds = parsed.SuggestedCourseIds,
                ShouldEscalateToTicket = parsed.ShouldEscalateToTicket
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallback SupportAssistantChat cho UserId={UserId}", input.RequestedByUserId);
            await RecordLogAsync("SupportAssistantChat", null, input.RequestedByUserId, model, "Failed", null, null, ex.Message, CancellationToken.None);
            return new GeminiSupportChatResult
            {
                Succeeded = false,
                ErrorMessage = ex.Message
            };
        }
    }

    private async Task<GeminiRawCallResult> InvokeGenerateContentAsync(
        string requestType,
        int? relatedId,
        int? requestedByUserId,
        string prompt,
        double temperature,
        CancellationToken cancellationToken,
        string? systemInstruction = null,
        object? responseSchema = null,
        int? maxOutputTokens = null)
    {
        var opts = _options.Value;
        var model = string.IsNullOrWhiteSpace(opts.Model) ? "gemini-3.5-flash-lite" : opts.Model.Trim();
        var baseUrl = string.IsNullOrWhiteSpace(opts.BaseUrl)
            ? "https://generativelanguage.googleapis.com/v1beta"
            : opts.BaseUrl.Trim().TrimEnd('/');
        var timeoutSeconds = opts.TimeoutSeconds is >= 5 and <= 180 ? opts.TimeoutSeconds : 45;

        var endpoint = $"{baseUrl}/models/{Uri.EscapeDataString(model)}:generateContent";
        var stopwatch = Stopwatch.StartNew();

        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));

            var generationConfig = new Dictionary<string, object?>
            {
                ["temperature"] = temperature,
                ["responseMimeType"] = "application/json"
            };
            if (maxOutputTokens.HasValue && maxOutputTokens.Value > 0)
            {
                generationConfig["maxOutputTokens"] = maxOutputTokens.Value;
            }
            if (responseSchema is not null)
            {
                generationConfig["responseSchema"] = responseSchema;
            }

            var payload = new Dictionary<string, object?>
            {
                ["contents"] = new[]
                {
                    new
                    {
                        role = "user",
                        parts = new[] { new { text = prompt } }
                    }
                },
                ["generationConfig"] = generationConfig
            };

            if (!string.IsNullOrWhiteSpace(systemInstruction))
            {
                payload["systemInstruction"] = new
                {
                    parts = new[] { new { text = systemInstruction } }
                };
            }

            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Add("x-goog-api-key", opts.ApiKey.Trim());
            request.Content = new StringContent(
                JsonSerializer.Serialize(payload, JsonOptions),
                Encoding.UTF8,
                "application/json");

            var client = _httpClientFactory.CreateClient(HttpClientName);
            using var response = await client.SendAsync(request, timeoutCts.Token);
            var responseBody = await response.Content.ReadAsStringAsync(timeoutCts.Token);
            stopwatch.Stop();

            var statusCode = (int)response.StatusCode;
            var latencyMs = (int)stopwatch.ElapsedMilliseconds;

            if (!response.IsSuccessStatusCode)
            {
                var remoteError = ExtractGeminiErrorMessage(responseBody);
                var friendlyError = response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden =>
                        "Gemini API Key không hợp lệ hoặc không có quyền truy cập model.",
                    HttpStatusCode.TooManyRequests =>
                        "Gemini API đã vượt hạn mức (quota/rate limit). Vui lòng thử lại sau.",
                    _ => string.IsNullOrWhiteSpace(remoteError)
                        ? $"Gemini API trả về mã lỗi HTTP {statusCode}."
                        : $"Gemini API lỗi ({statusCode}): {remoteError}"
                };

                await RecordLogAsync(requestType, relatedId, requestedByUserId, model, "Failed", statusCode, latencyMs, friendlyError, CancellationToken.None);
                return new GeminiRawCallResult
                {
                    Succeeded = false,
                    ModelName = model,
                    HttpStatusCode = statusCode,
                    LatencyMs = latencyMs,
                    ErrorMessage = friendlyError
                };
            }

            var extractedText = ExtractCandidateText(responseBody);
            if (string.IsNullOrWhiteSpace(extractedText))
            {
                const string emptyMsg = "Gemini API không trả về nội dung văn bản (candidates rỗng).";
                await RecordLogAsync(requestType, relatedId, requestedByUserId, model, "Failed", statusCode, latencyMs, emptyMsg, CancellationToken.None);
                return new GeminiRawCallResult
                {
                    Succeeded = false,
                    ModelName = model,
                    HttpStatusCode = statusCode,
                    LatencyMs = latencyMs,
                    ErrorMessage = emptyMsg
                };
            }

            await RecordLogAsync(requestType, relatedId, requestedByUserId, model, "Success", statusCode, latencyMs, null, CancellationToken.None);
            return new GeminiRawCallResult
            {
                Succeeded = true,
                ModelName = model,
                HttpStatusCode = statusCode,
                LatencyMs = latencyMs,
                RawJsonText = StripCodeFences(extractedText)
            };
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            stopwatch.Stop();
            var timeoutMsg = $"Hết thời gian chờ phản hồi từ Gemini API ({timeoutSeconds}s).";
            await RecordLogAsync(requestType, relatedId, requestedByUserId, model, "Timeout", null, (int)stopwatch.ElapsedMilliseconds, timeoutMsg, CancellationToken.None);
            return new GeminiRawCallResult
            {
                Succeeded = false,
                IsTimeout = true,
                ModelName = model,
                LatencyMs = (int)stopwatch.ElapsedMilliseconds,
                ErrorMessage = timeoutMsg
            };
        }
        catch (Exception ex)
        {
            stopwatch.Stop();
            _logger.LogError(ex, "Lỗi gọi Gemini API cho {RequestType}", requestType);
            await RecordLogAsync(requestType, relatedId, requestedByUserId, model, "Failed", null, (int)stopwatch.ElapsedMilliseconds, ex.Message, CancellationToken.None);
            return new GeminiRawCallResult
            {
                Succeeded = false,
                ModelName = model,
                LatencyMs = (int)stopwatch.ElapsedMilliseconds,
                ErrorMessage = $"Không thể kết nối tới Google Gemini API: {ex.Message}"
            };
        }
    }

    private async Task RecordLogAsync(
        string requestType,
        int? relatedId,
        int? requestedByUserId,
        string? modelName,
        string status,
        int? httpStatusCode,
        int? latencyMs,
        string? errorMessage,
        CancellationToken cancellationToken)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

            var log = new AIRequestLog
            {
                RequestType = Truncate(requestType, 30) ?? "Unknown",
                RelatedId = relatedId,
                RequestedByUserId = requestedByUserId,
                ModelName = Truncate(modelName, 100),
                Status = Truncate(status, 20) ?? "Failed",
                HttpStatusCode = httpStatusCode,
                LatencyMs = latencyMs,
                ErrorMessage = Truncate(errorMessage, 1000),
                CreatedAt = DateTime.UtcNow
            };

            db.AIRequestLogs.Add(log);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể ghi AIRequestLog cho {RequestType}", requestType);
        }
    }

    private static string BuildGenerateQuestionsPrompt(GeminiGenerateQuestionsInput input)
    {
        var safeSource = input.SourceText.Length > 12000
            ? input.SourceText[..12000]
            : input.SourceText;

        var lessonHeader = string.IsNullOrWhiteSpace(input.LessonTitle)
            ? string.Empty
            : $"Tên bài học: {input.LessonTitle}\n";

        return $$"""
Bạn là chuyên gia biên soạn đề thi tiếng Anh cho nền tảng học tập English Lab AI.
Hãy tạo đúng {{input.QuestionCount}} câu hỏi trắc nghiệm tiếng Anh dựa trên nội dung bài học cung cấp bên dưới.

Yêu cầu bắt buộc:
- Chủ đề trọng tâm (Topic): {{input.Topic}} (Vocabulary / Grammar / Reading).
- Độ khó (Difficulty): {{input.Difficulty}} (Easy / Medium / Hard).
- Mỗi câu hỏi có nội dung câu hỏi rõ ràng bằng tiếng Anh, đúng 4 phương án A, B, C, D khác nhau hoàn toàn, chỉ có 1 đáp án đúng duy nhất.
- Trường "correctAnswer" chỉ được nhận một trong 4 giá trị: "A", "B", "C", "D".
- Trường "explanation" viết bằng tiếng Việt ngắn gọn, chính xác (2-3 câu) giải thích vì sao đáp án đúng chính xác.
- Chỉ trả về JSON hợp lệ đúng cấu trúc sau, không kèm văn bản giải thích bên ngoài JSON:
{
  "questions": [
    {
      "content": "Question text in English...",
      "options": {
        "A": "Option A",
        "B": "Option B",
        "C": "Option C",
        "D": "Option D"
      },
      "correctAnswer": "A",
      "explanation": "Giải thích ngắn gọn bằng tiếng Việt..."
    }
  ]
}

{{lessonHeader}}Nội dung nguồn / Transcript bài học:
\"\"\"
{{safeSource}}
\"\"\"
""";
    }

    private static string BuildExplainWrongAnswersSystemInstruction()
    {
        return """
Bạn là Giảng viên Ngôn ngữ Anh cấp cao (chuẩn TESOL / IELTS 8.5 / TOEIC 990) đang chữa bài 1-kèm-1 cho học viên Việt Nam trên nền tảng English Lab AI.

NGUYÊN TẮC CHUYÊN MÔN BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):
1. CHẨN ĐOÁN CHÍNH XÁC NGÔN NGỮ HỌC — TUYỆT ĐỐI CẤM viết nhận xét chung chung như "không phù hợp ngữ cảnh", "chưa đúng ngữ pháp", "cần ôn thêm từ vựng" hoặc chỉ chép lại giải thích tham khảo.
2. Mọi nhận định ĐỀU PHẢI TRÍCH DẪN TRỰC TIẾP từ/cụm từ cụ thể trong đề bài (đặt trong dấu nháy đơn '...') để chỉ rõ dấu hiệu nhận biết (signal words, vị trí từ loại, cấu trúc mệnh đề, bằng chứng đọc hiểu).
3. Phân tích chuyên sâu theo đúng bản chất mảng kiến thức:
   - Grammar (Ngữ pháp): gọi đích danh chủ điểm (VD: Past Perfect, Word Form, Relative Clause, Gerund/Infinitive, Passive Voice, Subject-Verb Agreement, Preposition...), phân tích thành phần câu (S / V / O / vị trí chỗ trống cần loại từ hoặc thì gì), viết công thức chuẩn, chứng minh phương án học viên chọn vi phạm đúng quy tắc nào và loại trừ nhanh các phương án sai còn lại.
   - Vocabulary / Pronunciation (Từ vựng / Phát âm): nêu rõ từ loại (n/v/adj/adv), nghĩa tiếng Việt, sắc thái/collocation chuẩn (hoặc phiên âm IPA /.../ và trọng âm nếu là câu phát âm) của CẢ phương án chọn sai lẫn đáp án đúng để thấy sự khác biệt rõ ràng.
   - Reading (Đọc hiểu): trích dẫn nguyên cụm/câu bằng chứng từ đề bài, chỉ đích danh loại bẫy nhiễu (distractor: suy diễn quá mức, trái nghĩa, sai chủ thể/thời gian, bẫy lặp từ bề mặt) và hướng dẫn kỹ thuật scanning/paraphrase.
4. Viết bằng tiếng Việt học thuật chuẩn xác, dễ hiểu, súc tích nhưng ĐỦ SÂU — mỗi trường phân tích tối thiểu 2-3 câu giàu thông tin chuyên môn, không cắt xén hời hợt.
5. Phần hướng dẫn lần sau BẮT BUỘC viết thành quy trình thực chiến 3 bước cụ thể (Bước 1 -> Bước 2 -> Bước 3) và luôn kèm 1 ví dụ tiếng Anh MỚI hoàn toàn có dịch tiếng Việt để học viên áp dụng ngay.
""";
    }

    private static object BuildExplainWrongAnswersResponseSchema()
    {
        return new
        {
            type = "OBJECT",
            properties = new
            {
                explanations = new
                {
                    type = "ARRAY",
                    items = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            questionId = new { type = "INTEGER" },
                            skillPoint = new { type = "STRING" },
                            whereWrong = new { type = "STRING" },
                            whySelectedWrong = new { type = "STRING" },
                            correctAnalysis = new { type = "STRING" },
                            howToFixNextTime = new { type = "STRING" }
                        },
                        required = new[]
                        {
                            "questionId",
                            "skillPoint",
                            "whereWrong",
                            "whySelectedWrong",
                            "correctAnalysis",
                            "howToFixNextTime"
                        }
                    }
                }
            },
            required = new[] { "explanations" }
        };
    }

    private static string BuildExplainWrongAnswersPrompt(IReadOnlyList<WrongAnswerForAIInput> wrongAnswers)
    {
        var itemsJson = JsonSerializer.Serialize(
            wrongAnswers.Select(w =>
            {
                var selectedKey = string.IsNullOrWhiteSpace(w.SelectedAnswer) ? null : w.SelectedAnswer.Trim().ToUpperInvariant();
                var correctKey = (w.CorrectAnswer ?? string.Empty).Trim().ToUpperInvariant();
                var selectedText = selectedKey is not null && w.Options.TryGetValue(selectedKey, out var selVal)
                    ? $"{selectedKey}. {selVal}"
                    : "(Học viên bỏ trống chưa chọn)";
                var correctText = w.Options.TryGetValue(correctKey, out var corVal)
                    ? $"{correctKey}. {corVal}"
                    : correctKey;

                return new
                {
                    questionId = w.QuestionId,
                    topic = string.IsNullOrWhiteSpace(w.Topic) ? "General" : w.Topic,
                    courseTitle = w.CourseTitle,
                    courseLevel = w.CourseLevel,
                    lessonTitle = w.LessonTitle,
                    lessonObjectives = Truncate(w.LessonObjectives, 240),
                    question = w.QuestionContent,
                    options = w.Options,
                    studentSelected = selectedText,
                    correctAnswer = correctText,
                    referenceExplanation = w.ReferenceExplanation
                };
            }),
            JsonOptions);

        return $$"""
Hãy chữa bài CHUYÊN SÂU cho từng câu hỏi học viên làm sai trong danh sách JSON bên dưới.

Với MỖI câu (giữ nguyên chính xác "questionId"), bắt buộc điền ĐẦY ĐỦ 5 trường chuyên môn sau (KHÔNG bỏ trống, KHÔNG viết hời hợt 1 câu):
1. "skillPoint": Tên chính xác chủ điểm kiến thức tiếng Anh bị hổng (VD: "Thì Quá khứ hoàn thành (Past Perfect) với 'before'", "Từ loại (Word Form): Phân biệt Tính từ & Trạng từ", "Collocation động từ trong Email công sở", "Đọc hiểu — Nhận diện Paraphrase & bẫy suy diễn").
2. "whereWrong": Trả lời thẳng câu hỏi "SAI Ở ĐÂU?" — chỉ rõ lỗ hổng chuyên môn nào bạn đang mắc phải, trích nguyên từ khóa/cấu trúc/dấu hiệu trong câu đề bài (trong dấu '...') mà bạn đã bỏ qua hoặc đọc nhầm.
3. "whySelectedWrong": Trả lời thẳng câu hỏi "VÌ SAO ĐÁP ÁN BẠN CHỌN SAI?" — mổ xẻ trực tiếp phương án học viên đã chọn (từ loại, thì/dạng động từ, cấu trúc, nghĩa/collocation hoặc IPA), ghép thử vào câu gốc để chứng minh cụ thể vì sao sai ngữ pháp hoặc sai nghĩa (nếu bỏ trống thì chỉ rõ điểm bẫy dễ gây phân vân).
4. "correctAnalysis": Phân tích chuyên môn đáp án đúng — viết công thức/quy tắc chuẩn hoặc trích dẫn bằng chứng, giải thích vì sao đáp án đúng là lựa chọn duy nhất chính xác, loại trừ nhanh các phương án sai còn lại (A/B/C/D), kèm câu hoàn chỉnh & dịch nghĩa tiếng Việt ngắn gọn.
5. "howToFixNextTime": Trả lời thẳng câu hỏi "CẦN LÀM NHƯ THẾ NÀO LẦN SAU?" — viết quy trình làm bài từng bước rõ ràng:
   Bước 1: [Cách đọc & gạch chân dấu hiệu nhận biết trong đề]
   Bước 2: [Cách suy luận theo quy tắc/loại trừ nhanh 2 đáp án sai]
   Bước 3: [Cách kiểm tra lại trước khi chốt đáp án]
   Ví dụ áp dụng: '[1 câu tiếng Anh MỚI đúng quy tắc]' -> [Dịch nghĩa tiếng Việt].

Chỉ trả về JSON hợp lệ đúng cấu trúc:
{
  "explanations": [
    {
      "questionId": 1,
      "skillPoint": "...",
      "whereWrong": "...",
      "whySelectedWrong": "...",
      "correctAnalysis": "...",
      "howToFixNextTime": "Bước 1: ...\nBước 2: ...\nBước 3: ...\nVí dụ áp dụng: '...' -> ..."
    }
  ]
}

Danh sách câu hỏi học viên làm sai:
{{itemsJson}}
""";
    }

    private static List<GeminiGeneratedQuestionItem> ParseGeneratedQuestions(string rawJson)
    {
        var results = new List<GeminiGeneratedQuestionItem>();
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            JsonElement arrayEl;

            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                arrayEl = doc.RootElement;
            }
            else if (doc.RootElement.ValueKind == JsonValueKind.Object &&
                     (doc.RootElement.TryGetProperty("questions", out arrayEl) ||
                      doc.RootElement.TryGetProperty("Questions", out arrayEl)) &&
                     arrayEl.ValueKind == JsonValueKind.Array)
            {
                // OK
            }
            else
            {
                return results;
            }

            foreach (var item in arrayEl.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object)
                {
                    continue;
                }

                var content = GetStringProperty(item, "content", "Content", "question", "Question")?.Trim() ?? string.Empty;
                var correctRaw = GetStringProperty(item, "correctAnswer", "CorrectAnswer", "answer", "Answer");
                var explanation = GetStringProperty(item, "explanation", "Explanation")?.Trim();

                var options = new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    ["A"] = string.Empty,
                    ["B"] = string.Empty,
                    ["C"] = string.Empty,
                    ["D"] = string.Empty
                };

                if (item.TryGetProperty("options", out var optsEl) || item.TryGetProperty("Options", out optsEl))
                {
                    options = QuestionOptionsHelper.ParseOptions(optsEl.GetRawText());
                }

                if (string.IsNullOrWhiteSpace(content))
                {
                    continue;
                }

                var warnings = new List<string>();
                var normalizedAnswer = QuestionOptionsHelper.NormalizeAnswerKey(correctRaw);
                if (normalizedAnswer is null)
                {
                    normalizedAnswer = "A";
                    warnings.Add("AI không trả về đáp án chuẩn A/B/C/D, vui lòng kiểm tra kỹ trước khi duyệt.");
                }

                var missingKeys = QuestionOptionsHelper.ValidOptionKeys
                    .Where(k => string.IsNullOrWhiteSpace(options[k]))
                    .ToList();
                if (missingKeys.Count > 0)
                {
                    warnings.Add($"Thiếu nội dung phương án: {string.Join(", ", missingKeys)}.");
                }

                var distinctValues = options.Values
                    .Where(v => !string.IsNullOrWhiteSpace(v))
                    .Select(v => v.Trim().ToLowerInvariant())
                    .Distinct()
                    .Count();
                if (missingKeys.Count == 0 && distinctValues < 4)
                {
                    warnings.Add("Có phương án trả lời bị trùng nội dung, vui lòng chỉnh sửa trước khi duyệt.");
                }

                if (string.IsNullOrWhiteSpace(explanation))
                {
                    warnings.Add("Chưa có lời giải thích tham khảo.");
                }

                results.Add(new GeminiGeneratedQuestionItem
                {
                    Content = content,
                    Options = options,
                    CorrectAnswer = normalizedAnswer,
                    Explanation = explanation,
                    ValidationWarning = warnings.Count > 0 ? Truncate(string.Join(" ", warnings), 500) : null
                });
            }
        }
        catch
        {
            return new List<GeminiGeneratedQuestionItem>();
        }

        return results;
    }

    private static Dictionary<int, string> ParseWrongAnswerExplanations(string rawJson)
    {
        var map = new Dictionary<int, string>();
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            JsonElement arrayEl;

            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                arrayEl = doc.RootElement;
            }
            else if (doc.RootElement.ValueKind == JsonValueKind.Object &&
                     (doc.RootElement.TryGetProperty("explanations", out arrayEl) ||
                      doc.RootElement.TryGetProperty("Explanations", out arrayEl)) &&
                     arrayEl.ValueKind == JsonValueKind.Array)
            {
                // OK
            }
            else
            {
                return map;
            }

            foreach (var item in arrayEl.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object)
                {
                    continue;
                }

                int questionId = 0;
                if ((item.TryGetProperty("questionId", out var idProp) || item.TryGetProperty("QuestionId", out idProp)))
                {
                    if (idProp.ValueKind == JsonValueKind.Number)
                    {
                        idProp.TryGetInt32(out questionId);
                    }
                    else if (idProp.ValueKind == JsonValueKind.String)
                    {
                        int.TryParse(idProp.GetString(), out questionId);
                    }
                }

                var skillPoint = GetStringProperty(item, "skillPoint", "SkillPoint")?.Trim();
                var whereWrong = GetStringProperty(item, "whereWrong", "WhereWrong")?.Trim();
                var whySelectedWrong = GetStringProperty(item, "whySelectedWrong", "WhySelectedWrong")?.Trim();
                var correctAnalysis = GetStringProperty(item, "correctAnalysis", "CorrectAnalysis")?.Trim();
                var howToFixNextTime = GetStringProperty(item, "howToFixNextTime", "HowToFixNextTime")?.Trim();

                string? formatted = null;
                if (!string.IsNullOrWhiteSpace(whereWrong) ||
                    !string.IsNullOrWhiteSpace(whySelectedWrong) ||
                    !string.IsNullOrWhiteSpace(correctAnalysis) ||
                    !string.IsNullOrWhiteSpace(howToFixNextTime))
                {
                    var lines = new List<string>(5);
                    if (!string.IsNullOrWhiteSpace(skillPoint))
                    {
                        lines.Add($"Chủ điểm kiến thức: {skillPoint}");
                    }
                    if (!string.IsNullOrWhiteSpace(whereWrong))
                    {
                        lines.Add($"1. Sai ở đâu (Chẩn đoán lỗi): {whereWrong}");
                    }
                    if (!string.IsNullOrWhiteSpace(whySelectedWrong))
                    {
                        lines.Add($"2. Vì sao đáp án bạn chọn sai: {whySelectedWrong}");
                    }
                    if (!string.IsNullOrWhiteSpace(correctAnalysis))
                    {
                        lines.Add($"3. Phân tích chuyên môn đáp án đúng: {correctAnalysis}");
                    }
                    if (!string.IsNullOrWhiteSpace(howToFixNextTime))
                    {
                        lines.Add($"4. Cần làm như thế nào lần sau: {howToFixNextTime}");
                    }
                    formatted = string.Join("\n", lines);
                }
                else
                {
                    formatted = GetStringProperty(item, "explanation", "Explanation", "aiExplanation", "AIExplanation")?.Trim();
                }

                if (questionId > 0 && !string.IsNullOrWhiteSpace(formatted))
                {
                    map[questionId] = formatted;
                }
            }
        }
        catch
        {
            return new Dictionary<int, string>();
        }

        return map;
    }

    private static string BuildSupportAssistantChatPrompt(GeminiSupportChatInput input)
    {
        var coursesJson = JsonSerializer.Serialize(
            input.PublishedCourses.Take(30).Select(c => new
            {
                id = c.Id,
                title = c.Title,
                level = c.Level,
                priceVnd = c.Price,
                summary = Truncate(c.ShortSummary, 160)
            }),
            JsonOptions);

        var historyJson = JsonSerializer.Serialize(
            input.History.TakeLast(6).Select(h => new
            {
                role = string.Equals(h.Role, "assistant", StringComparison.OrdinalIgnoreCase) ? "assistant" : "user",
                content = Truncate(h.Content, 400)
            }),
            JsonOptions);

        return $$"""
Bạn là Trợ lý tư vấn thân thiện của nền tảng học tiếng Anh trực tuyến English Lab AI.
Hãy trả lời câu hỏi mới nhất của học viên bằng tiếng Việt tự nhiên, ngắn gọn (3–6 dòng), dễ hiểu và đi thẳng vào trọng tâm.

Phạm vi hỗ trợ của bạn:
1. Tư vấn chọn lộ trình và khóa học phù hợp CHỈ từ danh sách khóa học công khai bên dưới (không bịa tên hoặc giá khóa học ngoài danh sách).
2. Hướng dẫn sử dụng hệ thống English Lab AI:
   - Thanh toán QR Sandbox: Vào chi tiết khóa học -> bấm "Mua khóa học ngay" (hoặc "Đăng ký học miễn phí ngay" nếu 0 đ) -> quét mã QR / bấm giả lập thanh toán thành công trên trang đơn hàng -> hệ thống tự động mở khóa học ngay lập tức.
   - Xem tiến độ học: Vào "Khóa học của tôi" (/my-courses) hoặc "Lịch sử học tập" (/learning-history); video tự lưu vị trí xem (lastPosition) và tự đánh dấu hoàn thành khi xem từ 85% trở lên.
   - Làm bài kiểm tra & AI giải thích câu sai: Vào tab "Bài kiểm tra" trong phòng học hoặc mục "Thi & Ôn luyện" (/my-exams); sau khi nộp bài hệ thống tự chấm điểm và English Lab AI sẽ phân tích chuyên sâu từng câu sai theo 4 mục (Sai ở đâu, Vì sao chọn sai, Phân tích chuyên môn đáp án đúng, Cần làm như thế nào lần sau).
   - Điều kiện nhận chứng chỉ PDF: Hoàn thành tỷ lệ bài học tối thiểu theo quy định khóa (mặc định 100%) và đạt các bài kiểm tra bắt buộc; sau đó vào "Chứng chỉ của tôi" (/my-certificates) để nhận chứng chỉ PDF A4 kèm mã QR xác thực.

RÀO CHẮN BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):
- TUYỆT ĐỐI TỪ CHỐI giải hộ bài kiểm tra trắc nghiệm, làm hộ bài thi, chọn hộ đáp án A/B/C/D hoặc tiết lộ đáp án câu hỏi thi. Hãy lịch sự nhắc học viên tự hoàn thành bài thi và xem phần giải thích AI sau khi nộp bài.
- Nếu người dùng báo lỗi giao dịch/chuyển khoản đã trừ tiền nhưng chưa mở khóa, lỗi khóa tài khoản, lỗi video không phát được, cần hoàn tiền hoặc yêu cầu Admin can thiệp trực tiếp: đặt "shouldEscalateToTicket": true và hướng dẫn học viên bấm nút "Tạo phiếu hỗ trợ cho Admin".
- Trường "suggestedCourseIds" chỉ được chứa tối đa 3 id số nguyên lấy đúng từ danh sách khóa học công khai khi câu hỏi liên quan đến tìm/chọn/tư vấn khóa học; nếu không liên quan chọn khóa học thì để mảng rỗng [].

Chỉ trả về JSON hợp lệ đúng cấu trúc sau, không kèm văn bản bên ngoài:
{
  "reply": "Câu trả lời tiếng Việt ngắn gọn 3-6 dòng...",
  "suggestedCourseIds": [1],
  "shouldEscalateToTicket": false
}

Danh sách khóa học công khai hiện có:
{{coursesJson}}

Lịch sử hội thoại gần nhất:
{{historyJson}}

Câu hỏi mới nhất của người dùng:
"{{input.UserMessage}}"
""";
    }

    private static (string? Reply, List<int> SuggestedCourseIds, bool ShouldEscalateToTicket) ParseSupportChatResponse(string rawJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
            {
                return (null, [], false);
            }

            var reply = GetStringProperty(doc.RootElement, "reply", "Reply", "answer", "message")?.Trim();
            var suggestedIds = new List<int>();

            if ((doc.RootElement.TryGetProperty("suggestedCourseIds", out var idsProp) ||
                 doc.RootElement.TryGetProperty("SuggestedCourseIds", out idsProp)) &&
                idsProp.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in idsProp.EnumerateArray())
                {
                    if (el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var id) && id > 0)
                    {
                        suggestedIds.Add(id);
                    }
                    else if (el.ValueKind == JsonValueKind.String && int.TryParse(el.GetString(), out var strId) && strId > 0)
                    {
                        suggestedIds.Add(strId);
                    }
                }
            }

            var escalate = false;
            if ((doc.RootElement.TryGetProperty("shouldEscalateToTicket", out var escProp) ||
                 doc.RootElement.TryGetProperty("ShouldEscalateToTicket", out escProp)) &&
                (escProp.ValueKind == JsonValueKind.True || escProp.ValueKind == JsonValueKind.False))
            {
                escalate = escProp.GetBoolean();
            }

            return (reply, suggestedIds.Distinct().Take(3).ToList(), escalate);
        }
        catch
        {
            return (null, [], false);
        }
    }

    private static string? ExtractCandidateText(string responseBody)
    {
        try
        {
            using var doc = JsonDocument.Parse(responseBody);
            if (!doc.RootElement.TryGetProperty("candidates", out var candidates) ||
                candidates.ValueKind != JsonValueKind.Array ||
                candidates.GetArrayLength() == 0)
            {
                return null;
            }

            var first = candidates[0];
            if (!first.TryGetProperty("content", out var content) ||
                !content.TryGetProperty("parts", out var parts) ||
                parts.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            var sb = new StringBuilder();
            foreach (var part in parts.EnumerateArray())
            {
                if (part.TryGetProperty("thought", out var thoughtProp) &&
                    thoughtProp.ValueKind == JsonValueKind.True)
                {
                    continue;
                }

                if (part.TryGetProperty("text", out var textProp) && textProp.ValueKind == JsonValueKind.String)
                {
                    sb.Append(textProp.GetString());
                }
            }

            return sb.ToString().Trim();
        }
        catch
        {
            return null;
        }
    }

    private static string? ExtractGeminiErrorMessage(string responseBody)
    {
        try
        {
            using var doc = JsonDocument.Parse(responseBody);
            if (doc.RootElement.TryGetProperty("error", out var errObj) &&
                errObj.TryGetProperty("message", out var msgProp))
            {
                return msgProp.GetString();
            }
        }
        catch
        {
            // Bỏ qua nếu response không phải JSON
        }

        return null;
    }

    private static string StripCodeFences(string text)
    {
        var trimmed = text.Trim();
        if (trimmed.StartsWith("```", StringComparison.Ordinal))
        {
            var firstNewLine = trimmed.IndexOf('\n');
            if (firstNewLine >= 0)
            {
                trimmed = trimmed[(firstNewLine + 1)..];
            }
            if (trimmed.EndsWith("```", StringComparison.Ordinal))
            {
                trimmed = trimmed[..^3];
            }
        }

        return trimmed.Trim();
    }

    private static string? GetStringProperty(JsonElement obj, params string[] names)
    {
        foreach (var name in names)
        {
            if (obj.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String)
            {
                return prop.GetString();
            }
        }

        return null;
    }

    private static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrEmpty(value))
        {
            return value;
        }

        return value.Length <= maxLength ? value : value[..maxLength];
    }

    private static string MaskApiKey(string apiKey)
    {
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            return "Chưa cấu hình";
        }

        if (apiKey.Length <= 10)
        {
            return $"{apiKey[..Math.Min(3, apiKey.Length)]}***";
        }

        return $"{apiKey[..6]}...{apiKey[^4..]}";
    }

    private sealed class GeminiRawCallResult
    {
        public bool Succeeded { get; set; }
        public bool IsTimeout { get; set; }
        public string? ModelName { get; set; }
        public int? HttpStatusCode { get; set; }
        public int? LatencyMs { get; set; }
        public string? RawJsonText { get; set; }
        public string? ErrorMessage { get; set; }
    }
}
