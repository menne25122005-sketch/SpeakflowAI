using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class PaymentTransactionConfiguration : IEntityTypeConfiguration<PaymentTransaction>
{
    public void Configure(EntityTypeBuilder<PaymentTransaction> builder)
    {
        builder.ToTable("PaymentTransactions");

        builder.HasKey(pt => pt.TransactionId);
        builder.Property(pt => pt.TransactionId).UseIdentityByDefaultColumn();

        builder.Property(pt => pt.OrderId)
            .IsRequired();

        builder.Property(pt => pt.Provider)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(pt => pt.ProviderReference)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(pt => pt.Amount)
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        // Không có SQL DEFAULT — Service phải gán trạng thái tường minh
        builder.Property(pt => pt.Status)
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(pt => pt.RawPayload)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(pt => pt.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        builder.Property(pt => pt.PaidAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        // Unique Index #4
        builder.HasIndex(pt => pt.ProviderReference)
            .IsUnique()
            .HasDatabaseName("UX_PaymentTransactions_ProviderReference");

        // Filtered Unique Index #5: 1 đơn hàng tối đa 1 giao dịch thành công
        builder.HasIndex(pt => pt.OrderId)
            .IsUnique()
            .HasFilter("\"Status\" = 'Success'")
            .HasDatabaseName("UX_PaymentTransactions_OrderId_Success");

        // FK22: PaymentTransactions.OrderId -> Orders.OrderId (NO ACTION)
        builder.HasOne(pt => pt.Order)
            .WithMany(o => o.PaymentTransactions)
            .HasForeignKey(pt => pt.OrderId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
