using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class R81bVideoShape : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ExternalShape",
                schema: "media",
                table: "Assets",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_MediaAssets_ExternalShape",
                schema: "media",
                table: "Assets",
                sql: "\"ExternalShape\" IS NULL OR (\"Source\" = 'ExternalEmbed' AND \"ExternalShape\" IN ('Wide', 'Upright'))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_MediaAssets_ExternalShape",
                schema: "media",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "ExternalShape",
                schema: "media",
                table: "Assets");
        }
    }
}
