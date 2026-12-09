using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class QuizQuestionConfiguration : IEntityTypeConfiguration<QuizQuestion>
{
    public void Configure(EntityTypeBuilder<QuizQuestion> builder)
    {
        builder.ToTable("QuizQuestions");

        // Khóa chính phức hợp (QuizId, QuestionId)
        builder.HasKey(qq => new { qq.QuizId, qq.QuestionId });

        builder.Property(qq => qq.QuizId)
            .IsRequired();

        builder.Property(qq => qq.QuestionId)
            .IsRequired();

        builder.Property(qq => qq.Score)
            .HasColumnType("decimal(5,2)")
            .IsRequired()
            .HasDefaultValue(1.00m)
            .ValueGeneratedNever();

        builder.Property(qq => qq.SortOrder)
            .IsRequired()
            .HasDefaultValue(1)
            .ValueGeneratedNever();

        // FK25: QuizQuestions.QuizId -> Quizzes.QuizId (CASCADE - bảng lá)
        builder.HasOne(qq => qq.Quiz)
            .WithMany(q => q.QuizQuestions)
            .HasForeignKey(qq => qq.QuizId)
            .OnDelete(DeleteBehavior.Cascade);

        // FK26: QuizQuestions.QuestionId -> Questions.QuestionId (NO ACTION)
        builder.HasOne(qq => qq.Question)
            .WithMany(q => q.QuizQuestions)
            .HasForeignKey(qq => qq.QuestionId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
