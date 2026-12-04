using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Trainee plan CX19a: six optional facts on a house program's listing (a promise, minutes a session, a level, a
    /// place, Start here and the shelf's order), their checks, and one offered program starting here at each place. No
    /// row is rewritten. Down refuses once a listing holds a fact, since those are what the staff typed.
    /// </summary>
    public partial class HouseProgramListingFacts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Level",
                schema: "training",
                table: "HouseProgramListings",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MinutesPerSession",
                schema: "training",
                table: "HouseProgramListings",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Place",
                schema: "training",
                table: "HouseProgramListings",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Promise",
                schema: "training",
                table: "HouseProgramListings",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ShelfOrder",
                schema: "training",
                table: "HouseProgramListings",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "StartsHere",
                schema: "training",
                table: "HouseProgramListings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "UX_HouseProgramListings_OfferedStartHere",
                schema: "training",
                table: "HouseProgramListings",
                columns: new[] { "TenantId", "Place" },
                unique: true,
                filter: "\"IsOffered\" AND \"StartsHere\"");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_Level",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"Level\" IS NULL OR \"Level\" IN ('NewToTheGym', 'UsedABarbell')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_MinutesPerSession",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"MinutesPerSession\" IS NULL OR \"MinutesPerSession\" BETWEEN 10 AND 180");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_Place",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"Place\" IS NULL OR \"Place\" IN ('Gym', 'Home')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_Promise",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"Promise\" IS NULL OR length(btrim(\"Promise\")) > 0");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_ShelfOrder",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"ShelfOrder\" IS NULL OR (\"ShelfOrder\" BETWEEN 1 AND 99 AND (\"RunPosition\" IS NULL OR \"RunPosition\" = 1))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_StartsHere",
                schema: "training",
                table: "HouseProgramListings",
                sql: "NOT \"StartsHere\" OR (\"Level\" = 'NewToTheGym' AND \"Place\" IS NOT NULL AND \"RunKey\" IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM training."HouseProgramListings"
                        WHERE "Promise" IS NOT NULL OR "MinutesPerSession" IS NOT NULL OR "Level" IS NOT NULL
                            OR "Place" IS NOT NULL OR "StartsHere" OR "ShelfOrder" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some house programs hold facts for trainees; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropIndex(
                name: "UX_HouseProgramListings_OfferedStartHere",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_Level",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_MinutesPerSession",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_Place",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_Promise",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_ShelfOrder",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_StartsHere",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "Level",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "MinutesPerSession",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "Place",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "Promise",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "ShelfOrder",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "StartsHere",
                schema: "training",
                table: "HouseProgramListings");
        }
    }
}
