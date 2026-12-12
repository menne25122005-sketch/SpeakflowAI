using System.Text.Encodings.Web;
using System.Text.Json;

namespace EnglishLabAI.Common;

public static class QuestionOptionsHelper
{
    public static readonly string[] ValidOptionKeys = ["A", "B", "C", "D"];

    public static readonly string[] ValidTopics = ["Vocabulary", "Grammar", "Reading"];

    public static readonly string[] ValidDifficulties = ["Easy", "Medium", "Hard"];

    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        PropertyNameCaseInsensitive = true
    };

    public static Dictionary<string, string> ParseOptions(string? optionsJson)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["A"] = string.Empty,
            ["B"] = string.Empty,
            ["C"] = string.Empty,
            ["D"] = string.Empty
        };

        if (string.IsNullOrWhiteSpace(optionsJson))
        {
            return new Dictionary<string, string>(result, StringComparer.Ordinal);
        }

        try
        {
            using var doc = JsonDocument.Parse(optionsJson);
            if (doc.RootElement.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in doc.RootElement.EnumerateObject())
                {
                    var key = NormalizeAnswerKey(prop.Name);
                    if (key is not null)
                    {
                        result[key] = prop.Value.GetString()?.Trim() ?? string.Empty;
                    }
                }
            }
            else if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                var idx = 0;
                foreach (var element in doc.RootElement.EnumerateArray())
                {
                    if (element.ValueKind == JsonValueKind.String && idx < ValidOptionKeys.Length)
                    {
                        result[ValidOptionKeys[idx]] = element.GetString()?.Trim() ?? string.Empty;
                        idx++;
                    }
                    else if (element.ValueKind == JsonValueKind.Object)
                    {
                        string? key = null;
                        string text = string.Empty;
                        if (element.TryGetProperty("key", out var keyProp) || element.TryGetProperty("Key", out keyProp))
                        {
                            key = NormalizeAnswerKey(keyProp.GetString());
                        }
                        if (element.TryGetProperty("text", out var textProp) || element.TryGetProperty("Text", out textProp))
                        {
                            text = textProp.GetString()?.Trim() ?? string.Empty;
                        }
                        if (key is not null)
                        {
                            result[key] = text;
                        }
                    }
                }
            }
        }
        catch
        {
            // Giữ giá trị mặc định nếu JSON cũ không đúng định dạng
        }

        return new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["A"] = result["A"],
            ["B"] = result["B"],
            ["C"] = result["C"],
            ["D"] = result["D"]
        };
    }

    public static string SerializeOptions(IReadOnlyDictionary<string, string> options)
    {
        var normalized = NormalizeOptions(options);
        return JsonSerializer.Serialize(normalized, SerializerOptions);
    }

    public static Dictionary<string, string> NormalizeOptions(IReadOnlyDictionary<string, string>? options)
    {
        var normalized = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["A"] = string.Empty,
            ["B"] = string.Empty,
            ["C"] = string.Empty,
            ["D"] = string.Empty
        };

        if (options is null)
        {
            return normalized;
        }

        foreach (var pair in options)
        {
            var key = NormalizeAnswerKey(pair.Key);
            if (key is not null)
            {
                normalized[key] = pair.Value?.Trim() ?? string.Empty;
            }
        }

        return normalized;
    }

    public static string? NormalizeAnswerKey(string? answer)
    {
        if (string.IsNullOrWhiteSpace(answer))
        {
            return null;
        }

        var trimmed = answer.Trim().ToUpperInvariant();
        if (trimmed.Length > 1 && trimmed[1] is '.' or ')' or ':')
        {
            trimmed = trimmed[..1];
        }

        return ValidOptionKeys.Contains(trimmed, StringComparer.Ordinal) ? trimmed : null;
    }

    public static string? NormalizeTopic(string? topic)
    {
        if (string.IsNullOrWhiteSpace(topic))
        {
            return null;
        }

        var trimmed = topic.Trim();
        var standard = ValidTopics.FirstOrDefault(t => string.Equals(t, trimmed, StringComparison.OrdinalIgnoreCase));
        if (standard is not null)
        {
            return standard;
        }

        return trimmed.Length <= 30 ? trimmed : null;
    }

    public static string NormalizeDifficulty(string? difficulty)
    {
        if (string.IsNullOrWhiteSpace(difficulty))
        {
            return "Medium";
        }

        var trimmed = difficulty.Trim();
        var standard = ValidDifficulties.FirstOrDefault(d => string.Equals(d, trimmed, StringComparison.OrdinalIgnoreCase));
        if (standard is not null)
        {
            return standard;
        }

        return trimmed.Length <= 30 ? trimmed : "Medium";
    }

    public static string? ValidateQuestionFields(
        string? topic,
        string? content,
        IReadOnlyDictionary<string, string>? options,
        string? correctAnswer)
    {
        if (NormalizeTopic(topic) is null)
        {
            return "Chủ đề câu hỏi không hợp lệ (không được để trống và tối đa 30 ký tự).";
        }

        if (string.IsNullOrWhiteSpace(content) || content.Trim().Length < 5)
        {
            return "Nội dung câu hỏi phải có ít nhất 5 ký tự.";
        }

        var normalizedOptions = NormalizeOptions(options);
        foreach (var key in ValidOptionKeys)
        {
            if (string.IsNullOrWhiteSpace(normalizedOptions[key]))
            {
                return $"Vui lòng nhập đầy đủ nội dung cho phương án {key}.";
            }
        }

        if (NormalizeAnswerKey(correctAnswer) is null)
        {
            return "Đáp án đúng không hợp lệ. Chỉ chấp nhận A, B, C hoặc D.";
        }

        return null;
    }
}
