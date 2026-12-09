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
        builder.Property(c => c.CourseId).UseIdentityColumn();

        builder.Property(c => c.Title)
            .HasColumnType("nvarchar(200)")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(c => c.Slug)
            .HasColumnType("nvarchar(220)")
            .HasMaxLength(220)
            .IsRequired();

        builder.Property(c => c.Description)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(c => c.Objectives)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(c => c.Level)
            .HasColumnType("nvarchar(50)")
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(c => c.Price)
            .HasColumnType("decimal(18,2)")
            .IsRequired()
            .HasDefaultValue(0m)
            .ValueGeneratedNever();

        builder.Property(c => c.ThumbnailUrl)
            .HasColumnType("nvarchar(500)")
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(c => c.PreviewVideoUrl)
            .HasColumnType("nvarchar(500)")
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(c => c.PreviewVideoType)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired(false);

        builder.Property(c => c.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Draft")
            .ValueGeneratedNever();

        builder.Property(c => c.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(c => c.UpdatedAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        builder.HasIndex(c => c.Slug)
            .IsUnique()
            .HasDatabaseName("UX_Courses_Slug");
    }
}
