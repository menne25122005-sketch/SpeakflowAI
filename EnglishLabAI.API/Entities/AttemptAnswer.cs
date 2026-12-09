using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class AttemptAnswer
{
    public int AnswerId { get; set; }

    public int AttemptId { get; set; }

    public int QuestionId { get; set; }

    public string QuestionContentSnapshot { get; set; } = string.Empty;

    public string OptionsJsonSnapshot { get; set; } = string.Empty;

    [MaxLength(10)]
    public string CorrectAnswerSnapshot { get; set; } = string.Empty;

    public string? ExplanationSnapshot { get; set; }

    public decimal QuestionScoreSnapshot { get; set; } = 1.00m;

    public int SortOrderSnapshot { get; set; } = 1;

    [MaxLength(10)]
    public string? SelectedAnswer { get; set; }

    public bool IsCorrect { get; set; } = false;

    public decimal AwardedScore { get; set; } = 0m;

    public string? AIExplanation { get; set; }

    [MaxLength(20)]
    public string AIExplanationStatus { get; set; } = "NotRequired";

    // Navigation properties
    public QuizAttempt Attempt { get; set; } = null!;
    public Question Question { get; set; } = null!;
}
