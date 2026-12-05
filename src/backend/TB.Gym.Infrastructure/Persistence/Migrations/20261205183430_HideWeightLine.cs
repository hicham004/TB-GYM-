using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// CX42a: "Hide my weight line" is kept on the account (PRG-016, CLI-017, the lead's call L98), false for every
    /// account until the person says otherwise. It hides nothing stored. The way back drops the wish, so it stops while
    /// any account holds it: a safety switch must not come back on by a revert.
    /// </summary>
    public partial class HideWeightLine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "HidesWeightLine",
                schema: "identity",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM identity."Users" WHERE "HidesWeightLine") THEN
                        RAISE EXCEPTION 'Some people have hidden their weight line; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropColumn(
                name: "HidesWeightLine",
                schema: "identity",
                table: "Users");
        }
    }
}
