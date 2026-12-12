using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class LearningProgressConfiguration : IEntityTypeConfiguration<LearningProgress>
{
    public void Configure(EntityTypeBuilder<LearningProgress> builder)
    {
        builder.ToTable("LearningProgresses");

        builder.HasKey(lp => lp.ProgressId);
        builder.Property(lp => lp.ProgressId).UseIdentityByDefaultColumn();

        builder.Property(lp => lp.UserId)
            .IsRequired();

        builder.Property(lp => lp.LessonId)
            .IsRequired();

        builder.Property(lp => lp.ProgressPercent)
            .HasColumnType("numeric(5,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(lp => lp.Status)
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("NotStarted")
            .ValueGeneratedNever();

        builder.Property(lp => lp.LastPositionSeconds)
            .IsRequired()
            .HasDefaultValue(0)
            .ValueGeneratedNever();

        builder.Property(lp => lp.FirstAccessedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.Property(lp => lp.CompletedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.Property(lp => lp.UpdatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        // Unique Index #8
        builder.HasIndex(lp => new { lp.UserId, lp.LessonId })
            .IsUnique()
            .HasDatabaseName("UX_LearningProgresses_UserId_LessonId");

        // FK03: LearningProgresses.UserId -> Users.UserId (NO ACTION)
        builder.HasOne(lp => lp.User)
            .WithMany(u => u.LearningProgresses)
            .HasForeignKey(lp => lp.UserId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK18: LearningProgresses.LessonId -> Lessons.LessonId (NO ACTION)
        builder.HasOne(lp => lp.Lesson)
            .WithMany(l => l.LearningProgresses)
            .HasForeignKey(lp => lp.LessonId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
