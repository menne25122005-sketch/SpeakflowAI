namespace EnglishLabAI.Common;

public static class PostgreSqlSearchHelper
{
    public const string EscapeChar = "\\";

    /// <summary>
    /// Chuyển từ khóa tìm kiếm thành mẫu ILIKE dạng "%keyword%" đã escape các ký tự đại diện (%, _, \).
    /// </summary>
    public static string ToContainsPattern(string term)
    {
        var escaped = term
            .Replace("\\", "\\\\")
            .Replace("%", "\\%")
            .Replace("_", "\\_");

        return $"%{escaped}%";
    }
}
