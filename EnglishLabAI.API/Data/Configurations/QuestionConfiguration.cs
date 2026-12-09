using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class QuestionConfiguration : IEntityTypeConfiguration<Question>
{
    public void Configure(EntityTypeBuilder<Question> builder)
    {
        builder.ToTable("Questions");

        builder.HasKey(q => q.QuestionId);
        builder.Property(q => q.QuestionId).UseIdentityColumn();

        builder.Property(q => q.Topic)
            .HasColumnType("nvarchar(30)")
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(q => q.Content)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(q => q.OptionsJson)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.Property(q => q.CorrectAnswer)
            .HasColumnType("nvarchar(10)")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(q => q.Explanation)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(q => q.SourceLessonId)
            .IsRequired(false);

        builder.Property(q => q.SourceType)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Manual")
            .ValueGeneratedNever();

        builder.Property(q => q.ApprovedFromDraftId)
            .IsRequired(false);

        builder.Property(q => q.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Active")
            .ValueGeneratedNever();

        builder.Property(q => q.CreatedBy)
            .IsRequired();

        builder.Property(q => q.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(q => q.UpdatedAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        // Filtered Unique Index #9: 1 bản nháp AI chỉ chuyển thành 1 câu hỏi chính thức
        builder.HasIndex(q => q.ApprovedFromDraftId)
            .IsUnique()
            .HasFilter("[ApprovedFromDraftId] IS NOT NULL")
            .HasDatabaseName("UX_Questions_ApprovedFromDraftId");

        // FK19: Questions.SourceLessonId -> Lessons.LessonId (NULL, SET NULL)
        builder.HasOne(q => q.SourceLesson)
            .WithMany(l => l.SourceQuestions)
            .HasForeignKey(q => q.SourceLessonId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.SetNull);

        // FK24: Questions.ApprovedFromDraftId -> AIQuestionDrafts.DraftId (NULL, NO ACTION, 0..1 - 0..1)
        builder.HasOne(q => q.ApprovedFromDraft)
            .WithOne(d => d.ApprovedQuestion)
            .HasForeignKey<Question>(q => q.ApprovedFromDraftId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.NoAction);

        // FK06: Questions.CreatedBy -> Users.UserId (NO ACTION)
        builder.HasOne(q => q.Creator)
            .WithMany(u => u.CreatedQuestions)
            .HasForeignKey(q => q.CreatedBy)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
