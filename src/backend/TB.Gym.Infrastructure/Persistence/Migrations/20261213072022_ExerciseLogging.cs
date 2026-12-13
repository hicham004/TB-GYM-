using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// How a set of an exercise is logged (TRN-054, the trainee fix plan's CX36a1): every row reads Reps. The column is
    /// added with a constant default, which PostgreSQL stores without rewriting a row, so no exercise's version moves.
    /// </summary>
    public partial class ExerciseLogging : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Logging",
                schema: "exercise_library",
                table: "Exercises",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Reps");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Exercises_Logging",
                schema: "exercise_library",
                table: "Exercises",
                sql: "\"Logging\" IN ('Reps', 'Seconds', 'Minutes')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Exercises_Logging",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropColumn(
                name: "Logging",
                schema: "exercise_library",
                table: "Exercises");
        }
    }
}
