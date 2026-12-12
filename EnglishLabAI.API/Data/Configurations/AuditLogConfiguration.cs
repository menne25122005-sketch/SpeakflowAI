using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("AuditLogs");

        builder.HasKey(a => a.LogId);
        builder.Property(a => a.LogId).UseIdentityByDefaultColumn();

        builder.Property(a => a.AdminId)
            .IsRequired();

        builder.Property(a => a.Action)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(a => a.ObjectType)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(a => a.ObjectId)
            .IsRequired(false);

        builder.Property(a => a.DetailJson)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(a => a.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        // FK10: AuditLogs.AdminId -> Users.UserId (NO ACTION)
        builder.HasOne(a => a.Admin)
            .WithMany(u => u.AuditLogs)
            .HasForeignKey(a => a.AdminId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
