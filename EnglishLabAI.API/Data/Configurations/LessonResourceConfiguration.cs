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
        builder.Property(lr => lr.ResourceId).UseIdentityColumn();

        builder.Property(lr => lr.LessonId)
            .IsRequired();

        builder.Property(lr => lr.FileName)
            .HasColumnType("nvarchar(255)")
            .HasMaxLength(255)
            .IsRequired();

        builder.Property(lr => lr.FileUrl)
            .HasColumnType("nvarchar(500)")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(lr => lr.ResourceType)
            .HasColumnType("nvarchar(30)")
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(lr => lr.FileSizeBytes)
            .HasColumnType("bigint")
            .IsRequired(false);

        builder.Property(lr => lr.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        // FK17: LessonResources.LessonId -> Lessons.LessonId (CASCADE - bảng lá)
        builder.HasOne(lr => lr.Lesson)
            .WithMany(l => l.Resources)
            .HasForeignKey(lr => lr.LessonId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
