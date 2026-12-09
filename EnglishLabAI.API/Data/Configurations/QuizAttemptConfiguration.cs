using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class QuizAttemptConfiguration : IEntityTypeConfiguration<QuizAttempt>
{
    public void Configure(EntityTypeBuilder<QuizAttempt> builder)
    {
        builder.ToTable("QuizAttempts");

        builder.HasKey(qa => qa.AttemptId);
        builder.Property(qa => qa.AttemptId).UseIdentityColumn();

        builder.Property(qa => qa.UserId)
            .IsRequired();

        builder.Property(qa => qa.QuizId)
            .IsRequired();

        builder.Property(qa => qa.QuizTitleSnapshot)
            .HasColumnType("nvarchar(200)")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(qa => qa.DurationMinutesSnapshot)
            .IsRequired(false);

        builder.Property(qa => qa.PassScoreSnapshot)
            .HasColumnType("decimal(5,2)")
            .IsRequired();

        builder.Property(qa => qa.ShowAnswersAfterSubmitSnapshot)
            .IsRequired();

        builder.Property(qa => qa.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("InProgress")
            .ValueGeneratedNever();

        builder.Property(qa => qa.StartedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(qa => qa.SubmittedAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        builder.Property(qa => qa.TotalScore)
            .HasColumnType("decimal(6,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(qa => qa.MaxScore)
            .HasColumnType("decimal(6,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(qa => qa.ScorePercent)
            .HasColumnType("decimal(5,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(qa => qa.ResultStatus)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired(false);

        // FK04: QuizAttempts.UserId -> Users.UserId (NO ACTION)
        builder.HasOne(qa => qa.User)
            .WithMany(u => u.QuizAttempts)
            .HasForeignKey(qa => qa.UserId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK27: QuizAttempts.QuizId -> Quizzes.QuizId (NO ACTION)
        builder.HasOne(qa => qa.Quiz)
            .WithMany(q => q.QuizAttempts)
            .HasForeignKey(qa => qa.QuizId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
