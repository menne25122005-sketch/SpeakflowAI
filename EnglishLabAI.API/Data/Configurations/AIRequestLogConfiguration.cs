using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class AIRequestLogConfiguration : IEntityTypeConfiguration<AIRequestLog>
{
    public void Configure(EntityTypeBuilder<AIRequestLog> builder)
    {
        builder.ToTable("AIRequestLogs");

        builder.HasKey(l => l.RequestId);
        builder.Property(l => l.RequestId).UseIdentityByDefaultColumn();

        builder.Property(l => l.RequestType)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(l => l.RelatedId)
            .IsRequired(false);

        builder.Property(l => l.RequestedByUserId)
            .IsRequired(false);

        builder.Property(l => l.ModelName)
            .HasMaxLength(100)
            .IsRequired(false);

        builder.Property(l => l.Status)
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(l => l.HttpStatusCode)
            .IsRequired(false);

        builder.Property(l => l.LatencyMs)
            .IsRequired(false);

        builder.Property(l => l.ErrorMessage)
            .HasMaxLength(1000)
            .IsRequired(false);

        builder.Property(l => l.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        // FK09: AIRequestLogs.RequestedByUserId -> Users.UserId (NULL, SET NULL)
        builder.HasOne(l => l.RequestedByUser)
            .WithMany(u => u.AIRequestLogs)
            .HasForeignKey(l => l.RequestedByUserId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
