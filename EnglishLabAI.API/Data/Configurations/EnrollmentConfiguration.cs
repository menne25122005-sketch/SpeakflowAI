using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class EnrollmentConfiguration : IEntityTypeConfiguration<Enrollment>
{
    public void Configure(EntityTypeBuilder<Enrollment> builder)
    {
        builder.ToTable("Enrollments", t =>
        {
            t.HasCheckConstraint(
                "CK_Enrollments_RequiredQuizIdsSnapshot_IsJson",
                "jsonb_typeof(\"RequiredQuizIdsSnapshot\") = 'array'");
        });

        builder.HasKey(e => e.EnrollmentId);
        builder.Property(e => e.EnrollmentId).UseIdentityByDefaultColumn();

        builder.Property(e => e.UserId)
            .IsRequired();

        builder.Property(e => e.CourseId)
            .IsRequired();

        builder.Property(e => e.OrderId)
            .IsRequired(false);

        builder.Property(e => e.RequiredQuizIdsSnapshot)
            .HasColumnType("jsonb")
            .IsRequired()
            .HasDefaultValue("[]")
            .ValueGeneratedNever();

        builder.Property(e => e.Status)
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Active")
            .ValueGeneratedNever();

        builder.Property(e => e.ActivatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.Property(e => e.ExpiresAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.Property(e => e.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        // Unique Index #6
        builder.HasIndex(e => new { e.UserId, e.CourseId })
            .IsUnique()
            .HasDatabaseName("UX_Enrollments_UserId_CourseId");

        // Filtered Unique Index #7: 1 đơn hàng tối đa 1 Enrollment
        builder.HasIndex(e => e.OrderId)
            .IsUnique()
            .HasFilter("\"OrderId\" IS NOT NULL")
            .HasDatabaseName("UX_Enrollments_OrderId");

        // FK02: Enrollments.UserId -> Users.UserId (NO ACTION)
        builder.HasOne(e => e.User)
            .WithMany(u => u.Enrollments)
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK13: Enrollments.CourseId -> Courses.CourseId (NO ACTION)
        builder.HasOne(e => e.Course)
            .WithMany(c => c.Enrollments)
            .HasForeignKey(e => e.CourseId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK23: Enrollments.OrderId -> Orders.OrderId (NULL, NO ACTION, 0..1 - 0..1)
        builder.HasOne(e => e.Order)
            .WithOne(o => o.Enrollment)
            .HasForeignKey<Enrollment>(e => e.OrderId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
