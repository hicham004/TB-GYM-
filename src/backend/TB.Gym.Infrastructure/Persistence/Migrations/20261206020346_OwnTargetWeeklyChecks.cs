using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OwnTargetWeeklyChecks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "OwnTargetWeeklyChecks",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnNutritionTargetId = table.Column<Guid>(type: "uuid", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "date", nullable: false),
                    Outcome = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    StoppedAtFloor = table.Column<bool>(type: "boolean", nullable: false),
                    Guard = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    BeforeCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    AfterCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    ShownCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    MoveCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    FloorCalories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    MethodKey = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    MethodVersion = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Facts = table.Column<string>(type: "jsonb", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OwnTargetWeeklyChecks", x => x.Id);
                    table.UniqueConstraint("AK_OwnTargetWeeklyChecks_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_OwnTargetWeeklyChecks_Guard", "(\"Outcome\" IN ('PausedWeighIns', 'PausedFood') AND \"Guard\" IS NULL AND NOT \"StoppedAtFloor\") OR (\"Outcome\" = 'AtFloor' AND COALESCE(\"Guard\", '') IN ('SexFloor', 'RestingFloor') AND NOT \"StoppedAtFloor\") OR (\"Outcome\" IN ('Moved', 'Held') AND (NOT \"StoppedAtFloor\" OR COALESCE(\"Guard\", '') IN ('SexFloor', 'RestingFloor')))");
                    table.CheckConstraint("CK_OwnTargetWeeklyChecks_Method", "\"MethodKey\" = 'SelfServeWeeklyMove'");
                    table.CheckConstraint("CK_OwnTargetWeeklyChecks_Numbers", "\"FloorCalories\" > 0 AND \"BeforeCalories\" >= \"FloorCalories\" AND \"AfterCalories\" >= \"FloorCalories\" AND \"ShownCalories\" >= \"FloorCalories\" AND \"BeforeCalories\" <= 20000 AND \"AfterCalories\" <= 20000 AND \"ShownCalories\" <= 20000 AND \"AfterCalories\" = \"BeforeCalories\" + \"MoveCalories\"");
                    table.CheckConstraint("CK_OwnTargetWeeklyChecks_Outcome", "(\"Outcome\" = 'Moved' AND abs(\"MoveCalories\") BETWEEN 50 AND 150) OR (\"Outcome\" IN ('Held', 'AtFloor', 'PausedWeighIns', 'PausedFood') AND \"MoveCalories\" = 0)");
                    table.ForeignKey(
                        name: "FK_OwnTargetWeeklyChecks_OwnNutritionTargets_TenantId_ClientPr~",
                        columns: x => new { x.TenantId, x.ClientProfileId, x.OwnNutritionTargetId },
                        principalSchema: "nutrition",
                        principalTable: "OwnNutritionTargets",
                        principalColumns: new[] { "TenantId", "ClientProfileId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_OwnTargetWeeklyChecks_OnePerWeek",
                schema: "nutrition",
                table: "OwnTargetWeeklyChecks",
                columns: new[] { "TenantId", "ClientProfileId", "OwnNutritionTargetId", "WeekStart" },
                unique: true);

            // A trainee's weekly moves (NUT-018): a week weighed is never rewritten or deleted, and is only ever a week of a
            // worked-out target of a self-directed trainee, from 14 days after that target took effect.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION nutrition.guard_own_target_weekly_check()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM nutrition."OwnNutritionTargets" AS target
                        JOIN clients."ClientProfiles" AS profile
                            ON profile."TenantId" = target."TenantId" AND profile."Id" = target."ClientProfileId"
                        WHERE target."TenantId" = NEW."TenantId" AND target."ClientProfileId" = NEW."ClientProfileId"
                            AND target."Id" = NEW."OwnNutritionTargetId" AND target."Kind" = 'WorkedOut'
                            AND NEW."WeekStart" >= target."EffectiveOn" + 14 AND profile."IsSelfDirected") THEN
                        RAISE EXCEPTION 'Only a worked-out target of a self-directed trainee is weighed, from 14 days after it took effect'
                            USING ERRCODE = '23514';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_OwnTargetWeeklyChecks_Guard"
                BEFORE INSERT ON nutrition."OwnTargetWeeklyChecks"
                FOR EACH ROW EXECUTE FUNCTION nutrition.guard_own_target_weekly_check();

                CREATE TRIGGER "TR_OwnTargetWeeklyChecks_AppendOnly"
                BEFORE UPDATE OR DELETE ON nutrition."OwnTargetWeeklyChecks"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once a week was weighed, it is the trainee's history: stop with a plain message instead of dropping it.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM nutrition."OwnTargetWeeklyChecks") THEN
                        RAISE EXCEPTION 'Trainees kept weekly checks of their targets; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "OwnTargetWeeklyChecks",
                schema: "nutrition");

            migrationBuilder.Sql("DROP FUNCTION IF EXISTS nutrition.guard_own_target_weekly_check();");
        }
    }
}
