using EnglishLabAI.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EnglishLabAI.Data.Configurations;

public class QuizConfiguration : IEntityTypeConfiguration<Quiz>
{
    public void Configure(EntityTypeBuilder<Quiz> builder)
    {
        builder.ToTable("Quizzes");

        builder.HasKey(q => q.QuizId);
        builder.Property(q => q.QuizId).UseIdentityColumn();

        builder.Property(q => q.CourseId)
            .IsRequired();

        builder.Property(q => q.LessonId)
            .IsRequired(false);

        builder.Property(q => q.Title)
            .HasColumnType("nvarchar(200)")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(q => q.Description)
            .HasColumnType("nvarchar(max)")
            .IsRequired(false);

        builder.Property(q => q.DurationMinutes)
            .IsRequired(false);

        builder.Property(q => q.PassScore)
            .HasColumnType("decimal(5,2)")
            .IsRequired()
            .HasDefaultValue(70.00m)
            .ValueGeneratedNever();

        builder.Property(q => q.IsRequiredForCertificate)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(q => q.ShowAnswersAfterSubmit)
            .IsRequired()
            .HasDefaultValue(true)
            .ValueGeneratedNever();

        builder.Property(q => q.Status)
            .HasColumnType("nvarchar(20)")
            .HasMaxLength(20)
            .IsRequired()
            .HasDefaultValue("Published")
            .ValueGeneratedNever();

        builder.Property(q => q.CreatedAt)
            .HasColumnType("datetime2")
            .IsRequired();

        builder.Property(q => q.UpdatedAt)
            .HasColumnType("datetime2")
            .IsRequired(false);

        // FK14: Quizzes.CourseId -> Courses.CourseId (NO ACTION)
        builder.HasOne(q => q.Course)
            .WithMany(c => c.Quizzes)
            .HasForeignKey(q => q.CourseId)
            .OnDelete(DeleteBehavior.NoAction);

        // FK21: Quizzes.LessonId -> Lessons.LessonId (NULL, NO ACTION)
        builder.HasOne(q => q.Lesson)
            .WithMany(l => l.Quizzes)
            .HasForeignKey(q => q.LessonId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
