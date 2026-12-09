using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class AIQuestionDraftConfiguration : IEntityTypeConfiguration<AIQuestionDraft>
{
    public void Configure(EntityTypeBuilder<AIQuestionDraft> builder)
    {
        builder.ToTable("AIQuestionDrafts");

        builder.HasKey(d => d.DraftId);
        builder.Property(d => d.DraftId).UseIdentityColumn();

        builder.Property(d => d.BatchId)
            .HasColumnType("uniqueidentifier")
            .IsRequired();

        builder.Property(d => d.SourceLessonId)
            .IsRequired(false);

        builder.Property(d => d.Topic)
            .HasColumnType("nvarchar(30)")
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(d => d.SourceText)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(d => d.PromptConfigJson)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(d => d.GeneratedContent)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(d => d.OptionsJson)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(d => d.SuggestedAnswer)
            .HasColumnType("nvarchar(10)")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(d => d.SuggestedExplanation)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(d => d.ReviewStatus)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Pending")
            .ValueGeneratedNever();

        builder.Property(d => d.ValidationWarning)
            .HasColumnType("nvarchar(500)")
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(d => d.ReviewerId)
            .IsRequired(false);

        builder.Property(d => d.ReviewedAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        builder.Property(d => d.CreatedBy)
            .IsRequired();

        builder.Property(d => d.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        // FK20: AIQuestionDrafts.SourceLessonId -> Lessons.LessonId (NULL, SET NULL)
        builder.HasOne(d => d.SourceLesson)
            .WithMany(l => l.SourceAIQuestionDrafts)
            .HasForeignKey(d => d.SourceLessonId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.SetNull);

        // FK08: AIQuestionDrafts.ReviewerId -> Users.UserId (NULL, NO ACTION)
        builder.HasOne(d => d.Reviewer)
            .WithMany(u => u.ReviewedAIQuestionDrafts)
            .HasForeignKey(d => d.ReviewerId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.NoAction);

        // FK07: AIQuestionDrafts.CreatedBy -> Users.UserId (NO ACTION)
        builder.HasOne(d => d.Creator)
            .WithMany(u => u.CreatedAIQuestionDrafts)
            .HasForeignKey(d => d.CreatedBy)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
