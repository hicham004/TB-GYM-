using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Trainee plan CX20a3 (TRN-042): what the house writes for trainees about a program, on its listing, optional, up to
    /// 600 characters and never blank. Nothing is backfilled. Down refuses once a listing holds one, since the staff
    /// typed it.
    /// </summary>
    public partial class HouseProgramAbout : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "About",
                schema: "training",
                table: "HouseProgramListings",
                type: "character varying(600)",
                maxLength: 600,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_HouseProgramListings_About",
                schema: "training",
                table: "HouseProgramListings",
                sql: "\"About\" IS NULL OR length(btrim(\"About\")) > 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."HouseProgramListings" WHERE "About" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some house programs hold what trainees read about them; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_HouseProgramListings_About",
                schema: "training",
                table: "HouseProgramListings");

            migrationBuilder.DropColumn(
                name: "About",
                schema: "training",
                table: "HouseProgramListings");
        }
    }
}
