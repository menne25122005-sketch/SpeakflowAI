using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class AttemptAnswerConfiguration : IEntityTypeConfiguration<AttemptAnswer>
{
    public void Configure(EntityTypeBuilder<AttemptAnswer> builder)
    {
        builder.ToTable("AttemptAnswers");

        builder.HasKey(aa => aa.AnswerId);
        builder.Property(aa => aa.AnswerId).UseIdentityColumn();

        builder.Property(aa => aa.AttemptId)
            .IsRequired();

        builder.Property(aa => aa.QuestionId)
            .IsRequired();

        builder.Property(aa => aa.QuestionContentSnapshot)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(aa => aa.OptionsJsonSnapshot)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(aa => aa.CorrectAnswerSnapshot)
            .HasColumnType("nvarchar(10)")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(aa => aa.ExplanationSnapshot)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(aa => aa.QuestionScoreSnapshot)
            .HasColumnType("decimal(5,2)")
            .IsRequired()
            .HasDefaultValue(1.00m)
            .ValueGeneratedNever();

        builder.Property(aa => aa.SortOrderSnapshot)
            .IsRequired()
            .HasDefaultValue(1)
            .ValueGeneratedNever();

        builder.Property(aa => aa.SelectedAnswer)
            .HasColumnType("nvarchar(10)")
            .HasMaxLength(10)
            .IsRequired(false);

        builder.Property(aa => aa.IsCorrect)
            .IsRequired()
            .HasDefaultValue(false)
            .ValueGeneratedNever();

        builder.Property(aa => aa.AwardedScore)
            .HasColumnType("decimal(5,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(aa => aa.AIExplanation)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(aa => aa.AIExplanationStatus)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("NotRequired")
            .ValueGeneratedNever();

        // Unique Index #10
        builder.HasIndex(aa => new { aa.AttemptId, aa.QuestionId })
            .IsUnique()
            .HasDatabaseName("UX_AttemptAnswers_AttemptId_QuestionId");

        // FK28: AttemptAnswers.AttemptId -> QuizAttempts.AttemptId (NO ACTION)
        builder.HasOne(aa => aa.Attempt)
            .WithMany(qa => qa.AttemptAnswers)
            .HasForeignKey(aa => aa.AttemptId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK29: AttemptAnswers.QuestionId -> Questions.QuestionId (NO ACTION)
        builder.HasOne(aa => aa.Question)
            .WithMany(q => q.AttemptAnswers)
            .HasForeignKey(aa => aa.QuestionId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
