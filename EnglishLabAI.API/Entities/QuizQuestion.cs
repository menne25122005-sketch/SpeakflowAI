namespace EnglishLabAI.Entities;

public class QuizQuestion
{
    public int QuizId { get; set; }

    public int QuestionId { get; set; }

    public decimal Score { get; set; } = 1.00m;

    public int SortOrder { get; set; } = 1;

    // Navigation properties
    public Quiz Quiz { get; set; } = null!;
    public Question Question { get; set; } = null!;
}
