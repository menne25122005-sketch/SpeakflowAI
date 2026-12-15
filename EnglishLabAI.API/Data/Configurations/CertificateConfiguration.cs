using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class CertificateConfiguration : IEntityTypeConfiguration<Certificate>
{
    public void Configure(EntityTypeBuilder<Certificate> builder)
    {
        builder.ToTable("Certificates");

        builder.HasKey(c => c.CertificateId);
        builder.Property(c => c.CertificateId).UseIdentityByDefaultColumn();

        builder.Property(c => c.UserId)
            .IsRequired();

        builder.Property(c => c.CourseId)
            .IsRequired();

        builder.Property(c => c.CertificateCode)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(c => c.IssuedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        builder.Property(c => c.Status)
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Valid")
            .ValueGeneratedNever();

        builder.Property(c => c.RevokeReason)
            .HasMaxLength(500)
            .IsRequired(false);

        // Unique Index #11
        builder.HasIndex(c => c.CertificateCode)
            .IsUnique()
            .HasDatabaseName("UX_Certificates_CertificateCode");

        // Unique Index #12
        builder.HasIndex(c => new { c.UserId, c.CourseId })
            .IsUnique()
            .HasDatabaseName("UX_Certificates_UserId_CourseId");

        // FK05: Certificates.UserId -> Users.UserId (NO ACTION)
        builder.HasOne(c => c.User)
            .WithMany(u => u.Certificates)
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK15: Certificates.CourseId -> Courses.CourseId (NO ACTION)
        builder.HasOne(c => c.Course)
            .WithMany(co => co.Certificates)
            .HasForeignKey(c => c.CourseId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
