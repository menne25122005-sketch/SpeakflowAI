using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class CategoryDetailConfiguration : IEntityTypeConfiguration<CategoryDetail>
{
    public void Configure(EntityTypeBuilder<CategoryDetail> builder)
    {
        builder.ToTable("CategoryDetails");

        builder.HasKey(d => d.CategoryDetailId);
        builder.Property(d => d.CategoryDetailId).UseIdentityByDefaultColumn();

        builder.Property(d => d.CategoryId)
            .IsRequired();

        builder.Property(d => d.Code)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(d => d.Name)
            .HasMaxLength(150)
            .IsRequired();

        builder.Property(d => d.Value)
            .HasMaxLength(200)
            .IsRequired(false);

        builder.Property(d => d.Description)
            .HasColumnType("text")
            .IsRequired(false);

        builder.Property(d => d.SortOrder)
            .IsRequired()
            .HasDefaultValue(0)
            .ValueGeneratedNever();

        builder.Property(d => d.IsActive)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(d => d.CreatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired();

        builder.Property(d => d.UpdatedAt)
            .HasColumnType("timestamp with time zone")
            .IsRequired(false);

        builder.HasIndex(d => new { d.CategoryId, d.Code })
            .IsUnique()
            .HasDatabaseName("UX_CategoryDetails_CategoryId_Code");

        builder.HasIndex(d => new { d.CategoryId, d.SortOrder })
            .HasDatabaseName("IX_CategoryDetails_CategoryId_SortOrder");

        builder.HasOne(d => d.Category)
            .WithMany(c => c.Details)
            .HasForeignKey(d => d.CategoryId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
