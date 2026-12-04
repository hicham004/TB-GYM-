using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class StarterFollows : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "StarterFollows",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    ListingId = table.Column<Guid>(type: "uuid", nullable: false),
                    TemplateId = table.Column<Guid>(type: "uuid", nullable: false),
                    TemplateVersionId = table.Column<Guid>(type: "uuid", nullable: false),
                    StartsOn = table.Column<DateOnly>(type: "date", nullable: false),
                    EndedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    EndReason = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    IdempotencyKey = table.Column<Guid>(type: "uuid", nullable: false),
                    MutationSequence = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StarterFollows", x => x.Id);
                    table.UniqueConstraint("AK_StarterFollows_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_StarterFollows_End", "(\"EndedAtUtc\" IS NULL AND \"EndReason\" IS NULL) OR (\"EndedAtUtc\" IS NOT NULL AND \"EndReason\" IS NOT NULL AND \"EndReason\" IN ('Stopped', 'FollowedAgain'))");
                    table.CheckConstraint("CK_StarterFollows_MutationSequence", "\"MutationSequence\" >= 0");
                    table.ForeignKey(
                        name: "FK_StarterFollows_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StarterFollows_HouseProgramListings_TenantId_ListingId",
                        columns: x => new { x.TenantId, x.ListingId },
                        principalSchema: "training",
                        principalTable: "HouseProgramListings",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StarterFollows_ProgramTemplateVersions_TenantId_TemplateVer~",
                        columns: x => new { x.TenantId, x.TemplateVersionId },
                        principalSchema: "training",
                        principalTable: "ProgramTemplateVersions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StarterFollows_ProgramTemplates_TenantId_TemplateId",
                        columns: x => new { x.TenantId, x.TemplateId },
                        principalSchema: "training",
                        principalTable: "ProgramTemplates",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_StarterFollows_TenantId_ListingId",
                schema: "training",
                table: "StarterFollows",
                columns: new[] { "TenantId", "ListingId" });

            migrationBuilder.CreateIndex(
                name: "IX_StarterFollows_TenantId_TemplateId",
                schema: "training",
                table: "StarterFollows",
                columns: new[] { "TenantId", "TemplateId" });

            migrationBuilder.CreateIndex(
                name: "IX_StarterFollows_TenantId_TemplateVersionId",
                schema: "training",
                table: "StarterFollows",
                columns: new[] { "TenantId", "TemplateVersionId" });

            migrationBuilder.CreateIndex(
                name: "UX_StarterFollows_Key",
                schema: "training",
                table: "StarterFollows",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_StarterFollows_OneLive",
                schema: "training",
                table: "StarterFollows",
                columns: new[] { "TenantId", "ClientProfileId" },
                unique: true,
                filter: "\"EndedAtUtc\" IS NULL");

            // The house's alone (TRN-038, trainee plan CX11a1). A follow begins live and names a self-directed profile, an
            // offered listing marked Start here and a published version of that listing's program. A live follow changes
            // only its first day (CX11a3), its end, its sequence and its update stamps; an ended one changes nothing; none
            // is deleted. The house trigger is named to fire first.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION training.guard_starter_follow()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        RAISE EXCEPTION 'A follow of the starter is never deleted' USING ERRCODE = '23514';
                    END IF;
                    IF TG_OP = 'INSERT' THEN
                        IF NEW."EndedAtUtc" IS NOT NULL OR NEW."EndReason" IS NOT NULL THEN
                            RAISE EXCEPTION 'A follow of the starter begins live' USING ERRCODE = '23514';
                        END IF;
                        IF NOT EXISTS (
                            SELECT 1 FROM clients."ClientProfiles" profile
                            WHERE profile."TenantId" = NEW."TenantId" AND profile."Id" = NEW."ClientProfileId"
                                AND profile."IsSelfDirected") THEN
                            RAISE EXCEPTION 'A self-directed trainee follows the starter' USING ERRCODE = '23514';
                        END IF;
                        IF NOT EXISTS (
                            SELECT 1 FROM training."HouseProgramListings" listing
                            WHERE listing."TenantId" = NEW."TenantId" AND listing."Id" = NEW."ListingId"
                                AND listing."TemplateId" = NEW."TemplateId"
                                AND listing."IsOffered" AND listing."StartsHere") THEN
                            RAISE EXCEPTION 'A follow names an offered listing marked Start here, of its program' USING ERRCODE = '23514';
                        END IF;
                        IF NOT EXISTS (
                            SELECT 1 FROM training."ProgramTemplateVersions" version
                            WHERE version."TenantId" = NEW."TenantId" AND version."Id" = NEW."TemplateVersionId"
                                AND version."TemplateId" = NEW."TemplateId" AND version."IsPublished") THEN
                            RAISE EXCEPTION 'A follow names a published version of its program' USING ERRCODE = '23514';
                        END IF;
                        RETURN NEW;
                    END IF;
                    IF OLD."EndedAtUtc" IS NOT NULL THEN
                        RAISE EXCEPTION 'An ended follow of the starter never changes' USING ERRCODE = '23514';
                    END IF;
                    IF NEW."Id" IS DISTINCT FROM OLD."Id"
                        OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId"
                        OR NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId"
                        OR NEW."ListingId" IS DISTINCT FROM OLD."ListingId"
                        OR NEW."TemplateId" IS DISTINCT FROM OLD."TemplateId"
                        OR NEW."TemplateVersionId" IS DISTINCT FROM OLD."TemplateVersionId"
                        OR NEW."IdempotencyKey" IS DISTINCT FROM OLD."IdempotencyKey"
                        OR NEW."CreatedAtUtc" IS DISTINCT FROM OLD."CreatedAtUtc"
                        OR NEW."CreatedByUserId" IS DISTINCT FROM OLD."CreatedByUserId" THEN
                        RAISE EXCEPTION 'A live follow of the starter changes only its first day and its end' USING ERRCODE = '23514';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_StarterFollows_House"
                BEFORE INSERT ON training."StarterFollows"
                FOR EACH ROW EXECUTE FUNCTION tenancy.assert_house_row();

                CREATE TRIGGER "TR_StarterFollows_Protect"
                BEFORE INSERT OR UPDATE OR DELETE ON training."StarterFollows"
                FOR EACH ROW EXECUTE FUNCTION training.guard_starter_follow();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A follow is a trainee's fact the schema before this cannot hold: stop with a plain message while any exists
            // instead of dropping it. The table takes its triggers with it; the guard goes after it.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."StarterFollows") THEN
                        RAISE EXCEPTION 'Trainees followed TB Gym''s starter; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "StarterFollows",
                schema: "training");

            migrationBuilder.Sql("DROP FUNCTION IF EXISTS training.guard_starter_follow();");
        }
    }
}
