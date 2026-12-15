using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EnglishLabAI.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCourseCertificateSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CertificateEnabled",
                table: "Courses",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "CertificateSignerName",
                table: "Courses",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CertificateTemplateUrl",
                table: "Courses",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CertificateTitle",
                table: "Courses",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MinCompletionPercent",
                table: "Courses",
                type: "integer",
                nullable: false,
                defaultValue: 100);

            migrationBuilder.AddColumn<bool>(
                name: "RequireFinalQuizPass",
                table: "Courses",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "RevokeReason",
                table: "Certificates",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CertificateEnabled",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "CertificateSignerName",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "CertificateTemplateUrl",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "CertificateTitle",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "MinCompletionPercent",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "RequireFinalQuizPass",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "RevokeReason",
                table: "Certificates");
        }
    }
}
