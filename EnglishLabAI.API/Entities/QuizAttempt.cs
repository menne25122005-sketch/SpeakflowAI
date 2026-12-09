using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class QuizAttempt
{
    public int AttemptId { get; set; }

    public int UserId { get; set; }

    public int QuizId { get; set; }

    [MaxLength(200)]
    public string QuizTitleSnapshot { get; set; } = string.Empty;

    public int? DurationMinutesSnapshot { get; set; }

    public decimal PassScoreSnapshot { get; set; }

    public bool ShowAnswersAfterSubmitSnapshot { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = "InProgress";

    public DateTime StartedAt { get; set; }

    public DateTime? SubmittedAt { get; set; }

    public decimal TotalScore { get; set; } = 0m;

    public decimal MaxScore { get; set; } = 0m;

    public decimal ScorePercent { get; set; } = 0m;

    [MaxLength(20)]
    public string? ResultStatus { get; set; }

    // Navigation properties
    public User User { get; set; } = null!;
    public Quiz Quiz { get; set; } = null!;
    public ICollection<AttemptAnswer> AttemptAnswers { get; set; } = new List<AttemptAnswer>();
}
