using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OwnExercises : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Exercises of one's own (LIB-008, the trainee fix plan's T11a): a row of the exercise table with an owner, a
            // name of 2 to 80 characters and a type alone. The library's name is unique among the library's rows alone,
            // and a trainee's among their own still kept; the owner is a client of the same workspace.
            migrationBuilder.DropIndex(
                name: "IX_Exercises_TenantId_NormalizedName",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.AddColumn<Guid>(
                name: "OwnerClientProfileId",
                schema: "exercise_library",
                table: "Exercises",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Exercises_TenantId_NormalizedName",
                schema: "exercise_library",
                table: "Exercises",
                columns: new[] { "TenantId", "NormalizedName" },
                unique: true,
                filter: "\"OwnerClientProfileId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "UX_Exercises_OneOwnNamePerClient",
                schema: "exercise_library",
                table: "Exercises",
                columns: new[] { "TenantId", "OwnerClientProfileId", "NormalizedName" },
                unique: true,
                filter: "\"OwnerClientProfileId\" IS NOT NULL AND NOT \"IsArchived\"");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises",
                sql: "\"OwnerClientProfileId\" IS NULL OR (char_length(\"Name\") BETWEEN 2 AND 80 AND \"Name\" = btrim(\"Name\") AND \"TypeName\" IS NULL AND \"Instructions\" IS NULL AND \"Equipment\" = 'Other' AND \"MovementPattern\" = 'Other')");

            migrationBuilder.AddForeignKey(
                name: "FK_Exercises_ClientProfiles_TenantId_OwnerClientProfileId",
                schema: "exercise_library",
                table: "Exercises",
                columns: new[] { "TenantId", "OwnerClientProfileId" },
                principalSchema: "clients",
                principalTable: "ClientProfiles",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Dropping the owner would turn a trainee's private exercises into the library's: refused once one exists.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM exercise_library."Exercises" WHERE "OwnerClientProfileId" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some trainees added exercises of their own; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_Exercises_ClientProfiles_TenantId_OwnerClientProfileId",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropIndex(
                name: "IX_Exercises_TenantId_NormalizedName",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropIndex(
                name: "UX_Exercises_OneOwnNamePerClient",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropColumn(
                name: "OwnerClientProfileId",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.CreateIndex(
                name: "IX_Exercises_TenantId_NormalizedName",
                schema: "exercise_library",
                table: "Exercises",
                columns: new[] { "TenantId", "NormalizedName" },
                unique: true);
        }
    }
}
