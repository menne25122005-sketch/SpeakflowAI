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
        builder.Property(pt => pt.TransactionId).UseIdentityColumn();

        builder.Property(pt => pt.OrderId)
            .IsRequired();

        builder.Property(pt => pt.Provider)
            .HasColumnType("nvarchar(50)")
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(pt => pt.ProviderReference)
            .HasColumnType("nvarchar(100)")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(pt => pt.Amount)
            .HasColumnType("decimal(18,2)")
            .IsRequired();

        // Không có SQL DEFAULT — Service phải gán trạng thái tường minh
        builder.Property(pt => pt.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(pt => pt.RawPayload)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(pt => pt.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(pt => pt.PaidAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        // Unique Index #4
        builder.HasIndex(pt => pt.ProviderReference)
            .IsUnique()
            .HasDatabaseName("UX_PaymentTransactions_ProviderReference");

        // Filtered Unique Index #5: 1 đơn hàng tối đa 1 giao dịch thành công
        builder.HasIndex(pt => pt.OrderId)
            .IsUnique()
            .HasFilter("[Status] = N'Success'")
            .HasDatabaseName("UX_PaymentTransactions_OrderId_Success");

        // FK22: PaymentTransactions.OrderId -> Orders.OrderId (NO ACTION)
        builder.HasOne(pt => pt.Order)
            .WithMany(o => o.PaymentTransactions)
            .HasForeignKey(pt => pt.OrderId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
