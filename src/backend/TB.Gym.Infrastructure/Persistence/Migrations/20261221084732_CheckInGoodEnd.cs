using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CheckInGoodEnd : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Every question written before F9 says neither end is good. A constant default fills the existing rows
            // without updating them, so the trigger that freezes a published version's questions is not touched.
            migrationBuilder.AddColumn<string>(
                name: "GoodEnd",
                schema: "checkins",
                table: "CheckInQuestions",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Neither");

            migrationBuilder.AddCheckConstraint(
                name: "CK_CheckInQuestions_GoodEnd",
                schema: "checkins",
                table: "CheckInQuestions",
                sql: "\"GoodEnd\" IN ('Neither', 'Higher', 'Lower') AND (\"GoodEnd\" = 'Neither' OR \"QuestionType\" = 'NumericScale')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_CheckInQuestions_GoodEnd",
                schema: "checkins",
                table: "CheckInQuestions");

            migrationBuilder.DropColumn(
                name: "GoodEnd",
                schema: "checkins",
                table: "CheckInQuestions");
        }
    }
}
