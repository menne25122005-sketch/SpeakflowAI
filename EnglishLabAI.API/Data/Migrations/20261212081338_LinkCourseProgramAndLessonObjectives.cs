using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EnglishLabAI.Data.Migrations
{
    /// <inheritdoc />
    public partial class LinkCourseProgramAndLessonObjectives : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Objectives",
                table: "Lessons",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ProgramDetailId",
                table: "Courses",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Courses_ProgramDetailId",
                table: "Courses",
                column: "ProgramDetailId");

            migrationBuilder.AddForeignKey(
                name: "FK_Courses_CategoryDetails_ProgramDetailId",
                table: "Courses",
                column: "ProgramDetailId",
                principalTable: "CategoryDetails",
                principalColumn: "CategoryDetailId",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Courses_CategoryDetails_ProgramDetailId",
                table: "Courses");

            migrationBuilder.DropIndex(
                name: "IX_Courses_ProgramDetailId",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "Objectives",
                table: "Lessons");

            migrationBuilder.DropColumn(
                name: "ProgramDetailId",
                table: "Courses");
        }
    }
}
