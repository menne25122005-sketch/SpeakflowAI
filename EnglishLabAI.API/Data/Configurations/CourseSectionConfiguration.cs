using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class CourseSectionConfiguration : IEntityTypeConfiguration<CourseSection>
{
    public void Configure(EntityTypeBuilder<CourseSection> builder)
    {
        builder.ToTable("CourseSections");

        builder.HasKey(cs => cs.SectionId);
        builder.Property(cs => cs.SectionId).UseIdentityColumn();

        builder.Property(cs => cs.CourseId)
            .IsRequired();

        builder.Property(cs => cs.Title)
            .HasColumnType("nvarchar(200)")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(cs => cs.SortOrder)
            .IsRequired()
            .HasDefaultValue(1)
            .ValueGeneratedNever();

        builder.Property(cs => cs.IsActive)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(cs => cs.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        // FK11: CourseSections.CourseId -> Courses.CourseId (NO ACTION)
        builder.HasOne(cs => cs.Course)
            .WithMany(c => c.Sections)
            .HasForeignKey(cs => cs.CourseId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
