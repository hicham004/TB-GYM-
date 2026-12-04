using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's CX11a3 (TRN-038; the coachless plan's default 10): a follow of TB Gym's starter keeps its paused
    /// house weeks and its moved sessions as dates alone, with no reason, one a week and one a session, each a composite key
    /// to the follow (and to the program's session). They are the house's alone, a moved session is one of the follow's
    /// version, and once the follow ends nothing of them is written, changed or deleted (a trigger). Nothing is backfilled;
    /// Down refuses once a trainee paused a week or moved a day.
    /// </summary>
    public partial class StarterDays : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "StarterFollowMoves",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    StarterFollowId = table.Column<Guid>(type: "uuid", nullable: false),
                    TemplateSessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    MovedTo = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StarterFollowMoves", x => x.Id);
                    table.UniqueConstraint("AK_StarterFollowMoves_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_StarterFollowMoves_ProgramTemplateSessions_TenantId_Templat~",
                        columns: x => new { x.TenantId, x.TemplateSessionId },
                        principalSchema: "training",
                        principalTable: "ProgramTemplateSessions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StarterFollowMoves_StarterFollows_TenantId_StarterFollowId",
                        columns: x => new { x.TenantId, x.StarterFollowId },
                        principalSchema: "training",
                        principalTable: "StarterFollows",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "StarterFollowPauses",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    StarterFollowId = table.Column<Guid>(type: "uuid", nullable: false),
                    WeekOf = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StarterFollowPauses", x => x.Id);
                    table.UniqueConstraint("AK_StarterFollowPauses_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_StarterFollowPauses_StarterFollows_TenantId_StarterFollowId",
                        columns: x => new { x.TenantId, x.StarterFollowId },
                        principalSchema: "training",
                        principalTable: "StarterFollows",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_StarterFollowMoves_TenantId_TemplateSessionId",
                schema: "training",
                table: "StarterFollowMoves",
                columns: new[] { "TenantId", "TemplateSessionId" });

            migrationBuilder.CreateIndex(
                name: "UX_StarterFollowMoves_OneASession",
                schema: "training",
                table: "StarterFollowMoves",
                columns: new[] { "TenantId", "StarterFollowId", "TemplateSessionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_StarterFollowPauses_OneAWeek",
                schema: "training",
                table: "StarterFollowPauses",
                columns: new[] { "TenantId", "StarterFollowId", "WeekOf" },
                unique: true);

            // The house's alone, named to fire first. Under a live follow a row is written and deleted, and a moved day
            // changes only its day and its update stamps; under an ended one nothing of either is written, changed or
            // deleted. A moved session is one of the follow's version. Refusals name the guard, so the API reads them.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION training.guard_starter_follow_day()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                DECLARE
                    target_tenant uuid;
                    target_follow uuid;
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        target_tenant := OLD."TenantId";
                        target_follow := OLD."StarterFollowId";
                    ELSE
                        target_tenant := NEW."TenantId";
                        target_follow := NEW."StarterFollowId";
                    END IF;
                    IF TG_OP = 'UPDATE'
                        AND (to_jsonb(NEW) - 'MovedTo' - 'UpdatedAtUtc' - 'UpdatedByUserId')
                            IS DISTINCT FROM (to_jsonb(OLD) - 'MovedTo' - 'UpdatedAtUtc' - 'UpdatedByUserId') THEN
                        RAISE EXCEPTION 'A paused week keeps its week and a moved day its session; only the day moves'
                            USING ERRCODE = '23514', CONSTRAINT = 'guard_starter_follow_day';
                    END IF;
                    IF EXISTS (
                        SELECT 1 FROM training."StarterFollows" follow
                        WHERE follow."TenantId" = target_tenant AND follow."Id" = target_follow
                            AND follow."EndedAtUtc" IS NOT NULL) THEN
                        RAISE EXCEPTION 'The days of an ended follow of the starter stay as they were'
                            USING ERRCODE = '23514', CONSTRAINT = 'guard_starter_follow_day';
                    END IF;
                    -- Nested, so the pauses' table never reads a column only a moved day has.
                    IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'StarterFollowMoves' THEN
                        IF NOT EXISTS (
                            SELECT 1
                            FROM training."StarterFollows" follow
                            JOIN training."ProgramTemplateWeeks" week
                                ON week."TenantId" = follow."TenantId" AND week."TemplateVersionId" = follow."TemplateVersionId"
                            JOIN training."ProgramTemplateSessions" session
                                ON session."TenantId" = week."TenantId" AND session."TemplateWeekId" = week."Id"
                            WHERE follow."TenantId" = target_tenant AND follow."Id" = target_follow
                                AND session."Id" = NEW."TemplateSessionId") THEN
                            RAISE EXCEPTION 'A moved day names a session of the version its follow follows'
                                USING ERRCODE = '23514', CONSTRAINT = 'guard_starter_follow_day';
                        END IF;
                    END IF;
                    IF TG_OP = 'DELETE' THEN
                        RETURN OLD;
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_StarterFollowPauses_House"
                BEFORE INSERT ON training."StarterFollowPauses"
                FOR EACH ROW EXECUTE FUNCTION tenancy.assert_house_row();

                CREATE TRIGGER "TR_StarterFollowPauses_Protect"
                BEFORE INSERT OR UPDATE OR DELETE ON training."StarterFollowPauses"
                FOR EACH ROW EXECUTE FUNCTION training.guard_starter_follow_day();

                CREATE TRIGGER "TR_StarterFollowMoves_House"
                BEFORE INSERT ON training."StarterFollowMoves"
                FOR EACH ROW EXECUTE FUNCTION tenancy.assert_house_row();

                CREATE TRIGGER "TR_StarterFollowMoves_Protect"
                BEFORE INSERT OR UPDATE OR DELETE ON training."StarterFollowMoves"
                FOR EACH ROW EXECUTE FUNCTION training.guard_starter_follow_day();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A paused week or a moved day is a trainee's fact the schema before this cannot hold: stop with a plain
            // message while any exists instead of dropping it. The tables take their triggers with them; the guard goes
            // after them.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."StarterFollowPauses")
                        OR EXISTS (SELECT 1 FROM training."StarterFollowMoves") THEN
                        RAISE EXCEPTION 'Trainees paused weeks or moved days of TB Gym''s starter; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "StarterFollowMoves",
                schema: "training");

            migrationBuilder.DropTable(
                name: "StarterFollowPauses",
                schema: "training");

            migrationBuilder.Sql("DROP FUNCTION IF EXISTS training.guard_starter_follow_day();");
        }
    }
}
