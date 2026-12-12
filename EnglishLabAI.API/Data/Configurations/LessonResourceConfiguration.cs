using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class LessonResourceConfiguration : IEntityTypeConfiguration<LessonResource>
{
    public void Configure(EntityTypeBuilder<LessonResource> builder)
    {
        builder.ToTable("LessonResources");

        builder.HasKey(lr => lr.ResourceId);
        builder.Property(lr => lr.ResourceId).UseIdentityByDefaultColumn();

        builder.Property(lr => lr.LessonId)
            .IsRequired();

        builder.Property(lr => lr.FileName)
            .HasMaxLength(255)
            .IsRequired();

        builder.Property(lr => lr.FileUrl)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(lr => lr.ResourceType)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(lr => lr.FileSizeBytes)
            .HasColumnType("bigint")
            .IsRequired(false);

        builder.Property(lr => lr.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        // FK17: LessonResources.LessonId -> Lessons.LessonId (CASCADE - bảng lá)
        builder.HasOne(lr => lr.Lesson)
            .WithMany(l => l.Resources)
            .HasForeignKey(lr => lr.LessonId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
