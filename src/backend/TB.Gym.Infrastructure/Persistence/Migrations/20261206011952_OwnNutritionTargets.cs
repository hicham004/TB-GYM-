using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OwnNutritionTargets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "OwnNutritionPreferences",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    NumbersOff = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OwnNutritionPreferences", x => x.Id);
                    table.UniqueConstraint("AK_OwnNutritionPreferences_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_OwnNutritionPreferences_ClientProfiles_TenantId_ClientProfi~",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OwnNutritionTargets",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sequence = table.Column<int>(type: "integer", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    MethodKey = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    MethodVersion = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    EffectiveOn = table.Column<DateOnly>(type: "date", nullable: false),
                    TargetCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    ShownCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    ProteinGrams = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    ProteinMissing = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    FloorCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    FloorKind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Guard = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Goal = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    PacePercent = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    ProteinGramsPerKilogram = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: true),
                    RestingCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    Pal = table.Column<decimal>(type: "numeric(6,3)", precision: 6, scale: 3, nullable: true),
                    BurnCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    Bmi = table.Column<decimal>(type: "numeric(12,6)", precision: 12, scale: 6, nullable: true),
                    GoalAdjustment = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    OverTargetId = table.Column<Guid>(type: "uuid", nullable: true),
                    Inputs = table.Column<string>(type: "jsonb", nullable: false),
                    IdempotencyKey = table.Column<Guid>(type: "uuid", nullable: false),
                    Fingerprint = table.Column<string>(type: "character(64)", fixedLength: true, maxLength: 64, nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OwnNutritionTargets", x => x.Id);
                    table.UniqueConstraint("AK_OwnNutritionTargets_TenantId_ClientProfileId_Id", x => new { x.TenantId, x.ClientProfileId, x.Id });
                    table.UniqueConstraint("AK_OwnNutritionTargets_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_OwnNutritionTargets_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_OwnNutritionTargets_Kind", "(\"Kind\" = 'WorkedOut' AND \"MethodKey\" = 'SelfServeTarget' AND \"OverTargetId\" IS NULL AND \"Goal\" IS NOT NULL AND \"ProteinGramsPerKilogram\" BETWEEN 1.6 AND 2.2 AND \"RestingCalories\" > 0 AND \"Pal\" BETWEEN 1.4 AND 2.4 AND \"BurnCalories\" > 0 AND \"Bmi\" > 0 AND \"GoalAdjustment\" IS NOT NULL AND (\"PacePercent\" IS NULL) = (\"Goal\" = 'Maintain') AND (\"PacePercent\" IS NULL OR \"PacePercent\" BETWEEN 0.25 AND 1)) OR (\"Kind\" = 'OwnNumber' AND \"MethodKey\" = 'PersonChosenTarget' AND \"OverTargetId\" IS NOT NULL AND \"Guard\" IS NULL AND \"Goal\" IS NULL AND \"PacePercent\" IS NULL AND \"ProteinGramsPerKilogram\" IS NULL AND \"RestingCalories\" IS NULL AND \"Pal\" IS NULL AND \"BurnCalories\" IS NULL AND \"Bmi\" IS NULL AND \"GoalAdjustment\" IS NULL AND \"TargetCalories\" = \"ShownCalories\" AND \"OverTargetId\" <> \"Id\")");
                    table.CheckConstraint("CK_OwnNutritionTargets_Numbers", "\"TargetCalories\" > 0 AND \"TargetCalories\" <= 20000 AND \"ShownCalories\" > 0 AND \"ShownCalories\" <= 20000 AND \"FloorCalories\" > 0 AND \"TargetCalories\" >= \"FloorCalories\" AND \"ShownCalories\" >= \"FloorCalories\" AND (\"ProteinGrams\" IS NULL) <> (\"ProteinMissing\" IS NULL) AND (\"ProteinGrams\" IS NULL OR \"ProteinGrams\" > 0)");
                    table.CheckConstraint("CK_OwnNutritionTargets_Sequence", "\"Sequence\" >= 1");
                    table.ForeignKey(
                        name: "FK_OwnNutritionTargets_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OwnNutritionTargets_OwnNutritionTargets_TenantId_ClientProf~",
                        columns: x => new { x.TenantId, x.ClientProfileId, x.OverTargetId },
                        principalSchema: "nutrition",
                        principalTable: "OwnNutritionTargets",
                        principalColumns: new[] { "TenantId", "ClientProfileId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_OwnNutritionPreferences_OnePerClient",
                schema: "nutrition",
                table: "OwnNutritionPreferences",
                columns: new[] { "TenantId", "ClientProfileId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OwnNutritionTargets_TenantId_ClientProfileId_OverTargetId",
                schema: "nutrition",
                table: "OwnNutritionTargets",
                columns: new[] { "TenantId", "ClientProfileId", "OverTargetId" });

            migrationBuilder.CreateIndex(
                name: "UX_OwnNutritionTargets_OnePerKey",
                schema: "nutrition",
                table: "OwnNutritionTargets",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_OwnNutritionTargets_OnePerSequence",
                schema: "nutrition",
                table: "OwnNutritionTargets",
                columns: new[] { "TenantId", "ClientProfileId", "Sequence" },
                unique: true);

            // A trainee's own numbers (NUT-017): a target worked out or chosen is never rewritten or deleted, and a target
            // and the numbers-off preference are only ever a self-directed trainee's, so they stay in TB Gym's own space (the
            // mark exists only in the house), as the calorie log's items do.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION nutrition.guard_own_numbers_row()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM clients."ClientProfiles"
                        WHERE "TenantId" = NEW."TenantId" AND "Id" = NEW."ClientProfileId" AND "IsSelfDirected") THEN
                        RAISE EXCEPTION 'Only a self-directed trainee of the house keeps their own numbers' USING ERRCODE = '23514';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_OwnNutritionTargets_Guard"
                BEFORE INSERT ON nutrition."OwnNutritionTargets"
                FOR EACH ROW EXECUTE FUNCTION nutrition.guard_own_numbers_row();

                CREATE TRIGGER "TR_OwnNutritionTargets_AppendOnly"
                BEFORE UPDATE OR DELETE ON nutrition."OwnNutritionTargets"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();

                CREATE TRIGGER "TR_OwnNutritionPreferences_Guard"
                BEFORE INSERT OR UPDATE OF "TenantId", "ClientProfileId" ON nutrition."OwnNutritionPreferences"
                FOR EACH ROW EXECUTE FUNCTION nutrition.guard_own_numbers_row();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once a trainee kept a target, it is their history: stop with a plain message instead of dropping it.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM nutrition."OwnNutritionTargets") THEN
                        RAISE EXCEPTION 'Trainees kept their own targets; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "OwnNutritionPreferences",
                schema: "nutrition");

            migrationBuilder.DropTable(
                name: "OwnNutritionTargets",
                schema: "nutrition");

            migrationBuilder.Sql("DROP FUNCTION IF EXISTS nutrition.guard_own_numbers_row();");
        }
    }
}
