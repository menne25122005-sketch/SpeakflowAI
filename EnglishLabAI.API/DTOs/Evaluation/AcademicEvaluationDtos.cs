namespace EnglishLabAI.DTOs.Evaluation;

public static class GraduationStatuses
{
    public const string Graduated = "Graduated";
    public const string InProgress = "InProgress";
    public const string NotPassed = "NotPassed";
}

public static class GradingScales
{
    public const string Scale100 = "Scale100";
    public const string Scale10 = "Scale10";
    public const string IeltsBand = "IeltsBand";
    public const string Toeic990 = "Toeic990";
    public const string PassFail = "PassFail";

    public static readonly string[] All =
    [
        Scale100,
        Scale10,
        IeltsBand,
        Toeic990,
        PassFail
    ];

    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return Scale100;
        return All.FirstOrDefault(s => string.Equals(s, value.Trim(), StringComparison.OrdinalIgnoreCase))
               ?? Scale100;
    }

    public static bool IsValid(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        return All.Any(s => string.Equals(s, value.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    public static decimal GetMaxScore(string scale) => Normalize(scale) switch
    {
        Scale10 => 10m,
        IeltsBand => 9m,
        Toeic990 => 990m,
        _ => 100m
    };

    public static string GetLabel(string scale) => Normalize(scale) switch
    {
        Scale10 => "Thang điểm 10",
        IeltsBand => "Thang Band IELTS (0.0 – 9.0)",
        Toeic990 => "Thang điểm TOEIC (0 – 990)",
        PassFail => "Đạt / Chưa đạt (Pass / Fail)",
        _ => "Thang điểm 100 (A, B, C, D)"
    };

    public static (decimal A, decimal B, decimal C, decimal D) GetDefaultThresholds(string scale) => Normalize(scale) switch
    {
        Scale10 => (8.5m, 7.5m, 6.5m, 5.0m),
        IeltsBand => (8.0m, 7.0m, 6.0m, 5.0m),
        Toeic990 => (850m, 750m, 600m, 450m),
        PassFail => (100m, 80m, 65m, 50m),
        _ => (85m, 75m, 65m, 50m)
    };

    public static decimal ConvertFromPercent(decimal normalizedPercent, string scale)
    {
        var clamped = Math.Clamp(normalizedPercent, 0m, 100m);
        return Normalize(scale) switch
        {
            Scale10 => Math.Round(clamped / 10m, 1, MidpointRounding.AwayFromZero),
            IeltsBand => Math.Clamp(Math.Round((clamped / 100m * 9m) * 2m, 0, MidpointRounding.AwayFromZero) / 2m, 0m, 9m),
            Toeic990 => Math.Clamp(Math.Round((clamped / 100m * 990m) / 5m, 0, MidpointRounding.AwayFromZero) * 5m, 0m, 990m),
            _ => Math.Round(clamped, 1, MidpointRounding.AwayFromZero)
        };
    }

    public static string FormatScaledScore(decimal scaledScore, string scale) => Normalize(scale) switch
    {
        Scale10 => $"{scaledScore:0.#}/10",
        IeltsBand => $"Band {scaledScore:0.0}/9.0",
        Toeic990 => $"{scaledScore:0}/990",
        PassFail => $"{scaledScore:0.#}%",
        _ => $"{scaledScore:0.#}/100"
    };
}

public sealed class CourseGradingConfigDto
{
    public const int DefaultProgressWeightPercent = 20;
    public const int DefaultProcessExamWeightPercent = 30;
    public const int DefaultFinalExamWeightPercent = 50;
    public const decimal DefaultGradeAMinScore = 85m;
    public const decimal DefaultGradeBMinScore = 75m;
    public const decimal DefaultGradeCMinScore = 65m;
    public const decimal DefaultGradeDMinScore = 50m;

    public string GradingScale { get; set; } = GradingScales.Scale100;
    public int ProgressWeightPercent { get; set; } = DefaultProgressWeightPercent;
    public int ProcessExamWeightPercent { get; set; } = DefaultProcessExamWeightPercent;
    public int FinalExamWeightPercent { get; set; } = DefaultFinalExamWeightPercent;
    public decimal GradeAMinScore { get; set; } = DefaultGradeAMinScore;
    public decimal GradeBMinScore { get; set; } = DefaultGradeBMinScore;
    public decimal GradeCMinScore { get; set; } = DefaultGradeCMinScore;
    public decimal GradeDMinScore { get; set; } = DefaultGradeDMinScore;
    public bool ShowGradeOnCertificate { get; set; } = true;

    public static CourseGradingConfigDto CreateDefault(string scale = GradingScales.Scale100)
    {
        var normalizedScale = GradingScales.Normalize(scale);
        var (a, b, c, d) = GradingScales.GetDefaultThresholds(normalizedScale);
        return new CourseGradingConfigDto
        {
            GradingScale = normalizedScale,
            ProgressWeightPercent = DefaultProgressWeightPercent,
            ProcessExamWeightPercent = DefaultProcessExamWeightPercent,
            FinalExamWeightPercent = DefaultFinalExamWeightPercent,
            GradeAMinScore = a,
            GradeBMinScore = b,
            GradeCMinScore = c,
            GradeDMinScore = d,
            ShowGradeOnCertificate = true
        };
    }
}

public sealed class AcademicEvaluationSummaryDto
{
    public int CourseId { get; set; }
    public int UserId { get; set; }

    /// <summary>Thang điểm đã chốt của khóa học: Scale100 | Scale10 | IeltsBand | Toeic990 | PassFail.</summary>
    public string GradingScale { get; set; } = GradingScales.Scale100;

    public string GradingScaleLabel { get; set; } = GradingScales.GetLabel(GradingScales.Scale100);

    /// <summary>Điểm tổng kết quy chuẩn theo thang 100 (dùng để thống kê/sắp xếp đồng nhất).</summary>
    public decimal FinalScore { get; set; }

    /// <summary>Điểm tổng kết đã quy đổi đúng theo thang điểm của khóa (VD: 8.7 trên thang 10, 7.5 IELTS, 855 TOEIC).</summary>
    public decimal ScaledFinalScore { get; set; }

    /// <summary>Điểm tối đa của thang đã chốt (100, 10, 9, 990).</summary>
    public decimal ScaleMaxScore { get; set; } = 100m;

    /// <summary>Chuỗi điểm hiển thị theo đúng thang khóa học (VD: "8.7/10", "Band 7.5/9.0", "855/990", "86.5/100").</summary>
    public string FormattedFinalScore { get; set; } = "0/100";

    /// <summary>Hạng chữ theo khung điểm: A, B, C, D, F (hoặc PASS / FAIL với PassFail).</summary>
    public string GradeLetter { get; set; } = "F";

    /// <summary>Tên xếp loại tiếng Việt: Xuất sắc, Giỏi, Khá, Trung bình, Đạt, Chưa đạt.</summary>
    public string GradeLabel { get; set; } = "Chưa đạt";

    /// <summary>Chuỗi hiển thị đầy đủ theo thang khóa học: VD "Xuất sắc (Loại A)", "Band 7.5 · Giỏi", "Đạt hoàn thành".</summary>
    public string GradeDisplay { get; set; } = "Chưa đạt";

    /// <summary>Hạng tốt nghiệp chính thức (chỉ có giá trị khi đã đủ điều kiện tốt nghiệp).</summary>
    public string? OfficialGradeLetter { get; set; }

    /// <summary>Trạng thái tốt nghiệp: Graduated | InProgress | NotPassed.</summary>
    public string GraduationStatus { get; set; } = GraduationStatuses.InProgress;

    public string GraduationStatusLabel { get; set; } = "Đang học";
    public bool IsGraduated { get; set; }

    // Chi tiết 3 thành phần điểm
    public decimal LessonProgressPercent { get; set; }
    public int CompletedLessons { get; set; }
    public int TotalLessons { get; set; }
    public int MinCompletionPercent { get; set; } = 100;
    public bool IsLessonsCompleted { get; set; }

    public decimal? ProcessExamAverageScore { get; set; }
    public int ProcessExamCount { get; set; }
    public int ProcessExamCompletedCount { get; set; }

    public decimal? FinalExamScore { get; set; }
    public int FinalExamCount { get; set; }
    public int FinalExamCompletedCount { get; set; }

    // Trọng số thực tế đã tự động chuẩn hóa về 100% theo số thành phần hiện có của khóa
    public decimal EffectiveProgressWeight { get; set; }
    public decimal EffectiveProcessWeight { get; set; }
    public decimal EffectiveFinalWeight { get; set; }

    public int PassedRequiredQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public bool IsAllRequiredQuizzesPassed { get; set; }
    public bool ShowGradeOnCertificate { get; set; } = true;

    public List<string> MissingRequirements { get; set; } = [];
    public CourseGradingConfigDto GradingConfig { get; set; } = CourseGradingConfigDto.CreateDefault();
}
