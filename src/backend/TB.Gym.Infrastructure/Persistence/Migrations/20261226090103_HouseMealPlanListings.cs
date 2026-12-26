using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class HouseMealPlanListings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "HouseMealPlanListings",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    MealPlanTemplateId = table.Column<Guid>(type: "uuid", nullable: false),
                    Suits = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ShelfOrder = table.Column<int>(type: "integer", nullable: true),
                    IsOffered = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HouseMealPlanListings", x => x.Id);
                    table.UniqueConstraint("AK_HouseMealPlanListings_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_HouseMealPlanListings_ShelfOrder", "\"ShelfOrder\" IS NULL OR \"ShelfOrder\" BETWEEN 1 AND 99");
                    table.CheckConstraint("CK_HouseMealPlanListings_Suits", "length(btrim(\"Suits\")) > 0 AND length(\"Suits\") <= 200");
                    table.ForeignKey(
                        name: "FK_HouseMealPlanListings_MealPlanTemplates_TenantId_MealPlanTe~",
                        columns: x => new { x.TenantId, x.MealPlanTemplateId },
                        principalSchema: "nutrition",
                        principalTable: "MealPlanTemplates",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_HouseMealPlanListings_Plan",
                schema: "nutrition",
                table: "HouseMealPlanListings",
                columns: new[] { "TenantId", "MealPlanTemplateId" },
                unique: true);

            // The house's alone (NUT-020), as its programs for trainees: a listing in any other space is refused.
            migrationBuilder.Sql(
                """
                CREATE TRIGGER "TR_HouseMealPlanListings_House"
                BEFORE INSERT ON nutrition."HouseMealPlanListings"
                FOR EACH ROW EXECUTE FUNCTION tenancy.assert_house_row();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HouseMealPlanListings",
                schema: "nutrition");
        }
    }
}
