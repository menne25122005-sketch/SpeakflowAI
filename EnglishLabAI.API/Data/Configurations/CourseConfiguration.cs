using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class CourseConfiguration : IEntityTypeConfiguration<Course>
{
    public void Configure(EntityTypeBuilder<Course> builder)
    {
        builder.ToTable("Courses");

        builder.HasKey(c => c.CourseId);
        builder.Property(c => c.CourseId).UseIdentityByDefaultColumn();

        builder.Property(c => c.Title)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(c => c.Slug)
            .HasMaxLength(220)
            .IsRequired();

        builder.Property(c => c.Description)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(c => c.Objectives)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(c => c.Level)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(c => c.Price)
            .HasColumnType("numeric(18,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(c => c.ThumbnailUrl)
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(c => c.PreviewVideoUrl)
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(c => c.PreviewVideoType)
            .HasMaxLength(20)
            .IsRequired(false);

        builder.Property(c => c.Status)
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Draft")
            .ValueGeneratedNever();

        builder.Property(c => c.CertificateEnabled)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(c => c.MinCompletionPercent)
            .IsRequired()
            .HasDefaultValue(100)
            .ValueGeneratedNever();

        builder.Property(c => c.RequireFinalQuizPass)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(c => c.CertificateTitle)
            .HasMaxLength(200)
            .IsRequired(false);

        builder.Property(c => c.CertificateTemplateUrl)
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(c => c.CertificateSignerName)
            .HasMaxLength(120)
            .IsRequired(false);

        builder.Property(c => c.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        builder.Property(c => c.UpdatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.HasIndex(c => c.Slug)
            .IsUnique()
            .HasDatabaseName("UX_Courses_Slug");

        builder.HasIndex(c => c.ProgramDetailId)
            .HasDatabaseName("IX_Courses_ProgramDetailId");

        builder.HasOne(c => c.ProgramDetail)
            .WithMany()
            .HasForeignKey(c => c.ProgramDetailId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
