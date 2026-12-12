using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class LessonConfiguration : IEntityTypeConfiguration<Lesson>
{
    public void Configure(EntityTypeBuilder<Lesson> builder)
    {
        builder.ToTable("Lessons");

        builder.HasKey(l => l.LessonId);
        builder.Property(l => l.LessonId).UseIdentityByDefaultColumn();

        builder.Property(l => l.SectionId)
            .IsRequired();

        builder.Property(l => l.Title)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(l => l.Description)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(l => l.Objectives)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(l => l.TranscriptText)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(l => l.VideoSourceType)
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Upload")
            .ValueGeneratedNever();

        builder.Property(l => l.VideoUrl)
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(l => l.DurationSeconds)
            .IsRequired()
            .HasDefaultValue(0)
            .ValueGeneratedNever();

        builder.Property(l => l.SortOrder)
            .IsRequired()
            .HasDefaultValue(1)
            .ValueGeneratedNever();

        builder.Property(l => l.IsPreview)
            .IsRequired()
            .HasDefaultValue(false)
            .ValueGeneratedNever();

        builder.Property(l => l.IsCountedForProgress)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(l => l.IsActive)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(l => l.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        builder.Property(l => l.UpdatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        // FK16: Lessons.SectionId -> CourseSections.SectionId (NO ACTION)
        builder.HasOne(l => l.Section)
            .WithMany(cs => cs.Lessons)
            .HasForeignKey(l => l.SectionId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
