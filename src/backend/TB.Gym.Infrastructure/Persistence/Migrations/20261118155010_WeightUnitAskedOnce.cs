using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// T4: the account remembers that its weight unit was chosen (CLI-017), so the workout player can start on it
    /// instead of asking in every workout (TRN-016). Kilogram is the column's default, so only an account on pounds
    /// proves a choice: those are marked chosen as of this migration, and every other account is asked once. The
    /// database also refuses a logged load with no unit, which until now only the domain refused (TRN-016); no
    /// stored row breaks it, since every load ever written went through that guard.
    /// </summary>
    public partial class WeightUnitAskedOnce : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "WeightUnitChosenAtUtc",
                schema: "identity",
                table: "Users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.Sql(
                """UPDATE identity."Users" SET "WeightUnitChosenAtUtc" = now() WHERE "PreferredWeightUnit" = 'Pound';""");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutSetPerformances_ActualLoadHasUnit",
                schema: "training",
                table: "WorkoutSetPerformances",
                sql: "\"ActualLoad\" IS NULL OR \"ActualLoadUnit\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutSetPerformances_ActualLoadHasUnit",
                schema: "training",
                table: "WorkoutSetPerformances");

            migrationBuilder.DropColumn(
                name: "WeightUnitChosenAtUtc",
                schema: "identity",
                table: "Users");
        }
    }
}
