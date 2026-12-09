using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("Orders");

        builder.HasKey(o => o.OrderId);
        builder.Property(o => o.OrderId).UseIdentityColumn();

        builder.Property(o => o.OrderCode)
            .HasColumnType("nvarchar(50)")
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(o => o.UserId)
            .IsRequired();

        builder.Property(o => o.CourseId)
            .IsRequired();

        builder.Property(o => o.TotalAmount)
            .HasColumnType("decimal(18,2)")
            .IsRequired();

        builder.Property(o => o.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Pending")
            .ValueGeneratedNever();

        builder.Property(o => o.PaymentMethod)
            .HasColumnType("nvarchar(30)")
            .HasMaxLength(30)
            .IsRequired()
            .HasDefaultValue("QR_Sandbox")
            .ValueGeneratedNever();

        builder.Property(o => o.Note)
            .HasColumnType("nvarchar(500)")
            .HasMaxLength(500)
            .IsRequired(false);

        builder.Property(o => o.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(o => o.PaidAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        builder.HasIndex(o => o.OrderCode)
            .IsUnique()
            .HasDatabaseName("UX_Orders_OrderCode");

        // FK01: Orders.UserId -> Users.UserId (NO ACTION)
        builder.HasOne(o => o.User)
            .WithMany(u => u.Orders)
            .HasForeignKey(o => o.UserId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK12: Orders.CourseId -> Courses.CourseId (NO ACTION)
        builder.HasOne(o => o.Course)
            .WithMany(c => c.Orders)
            .HasForeignKey(o => o.CourseId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
