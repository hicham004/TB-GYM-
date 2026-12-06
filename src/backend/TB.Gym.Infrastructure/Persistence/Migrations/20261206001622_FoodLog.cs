using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FoodLog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FoodLogEntries",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Name = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    FoodItemVersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    Amount = table.Column<decimal>(type: "numeric(12,6)", precision: 12, scale: 6, nullable: true),
                    Unit = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Calories = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    ProteinGrams = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    CarbohydrateGrams = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    FatGrams = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    CorrectsEntryId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FoodLogEntries", x => x.Id);
                    table.UniqueConstraint("AK_FoodLogEntries_TenantId_ClientProfileId_Date_Id", x => new { x.TenantId, x.ClientProfileId, x.Date, x.Id });
                    table.UniqueConstraint("AK_FoodLogEntries_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_FoodLogEntries_Amount", "(\"Amount\" IS NULL) = (\"Unit\" IS NULL) AND (\"Amount\" IS NULL OR (\"Amount\" > 0 AND \"Amount\" <= 100000)) AND (\"FoodItemVersionId\" IS NULL OR \"Amount\" IS NOT NULL)");
                    table.CheckConstraint("CK_FoodLogEntries_Calories", "\"Calories\" >= 0 AND \"Calories\" <= 20000");
                    table.CheckConstraint("CK_FoodLogEntries_Correction", "\"CorrectsEntryId\" IS NULL OR \"CorrectsEntryId\" <> \"Id\"");
                    table.CheckConstraint("CK_FoodLogEntries_Macros", "(\"ProteinGrams\" IS NULL) = (\"CarbohydrateGrams\" IS NULL) AND (\"ProteinGrams\" IS NULL) = (\"FatGrams\" IS NULL) AND (\"ProteinGrams\" IS NULL OR (\"ProteinGrams\" BETWEEN 0 AND 10000 AND \"CarbohydrateGrams\" BETWEEN 0 AND 10000 AND \"FatGrams\" BETWEEN 0 AND 10000)) AND (\"FoodItemVersionId\" IS NULL OR \"ProteinGrams\" IS NOT NULL)");
                    table.CheckConstraint("CK_FoodLogEntries_Name", "char_length(\"Name\") BETWEEN 1 AND 300 AND (\"FoodItemVersionId\" IS NOT NULL OR char_length(\"Name\") <= 200)");
                    table.ForeignKey(
                        name: "FK_FoodLogEntries_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FoodLogEntries_FoodItemVersions_TenantId_FoodItemVersionId",
                        columns: x => new { x.TenantId, x.FoodItemVersionId },
                        principalSchema: "nutrition",
                        principalTable: "FoodItemVersions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FoodLogEntries_FoodLogEntries_TenantId_ClientProfileId_Date~",
                        columns: x => new { x.TenantId, x.ClientProfileId, x.Date, x.CorrectsEntryId },
                        principalSchema: "nutrition",
                        principalTable: "FoodLogEntries",
                        principalColumns: new[] { "TenantId", "ClientProfileId", "Date", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FoodLogCommands",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    IdempotencyKey = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    Fingerprint = table.Column<string>(type: "character(64)", fixedLength: true, maxLength: 64, nullable: false),
                    FoodLogEntryId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FoodLogCommands", x => x.Id);
                    table.UniqueConstraint("AK_FoodLogCommands_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_FoodLogCommands_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'");
                    table.ForeignKey(
                        name: "FK_FoodLogCommands_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FoodLogCommands_FoodLogEntries_TenantId_FoodLogEntryId",
                        columns: x => new { x.TenantId, x.FoodLogEntryId },
                        principalSchema: "nutrition",
                        principalTable: "FoodLogEntries",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FoodLogEntryRemovals",
                schema: "nutrition",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    FoodLogEntryId = table.Column<Guid>(type: "uuid", nullable: false),
                    Reason = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    ActorUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    OccurredAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FoodLogEntryRemovals", x => x.Id);
                    table.UniqueConstraint("AK_FoodLogEntryRemovals_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_FoodLogEntryRemovals_FoodLogEntries_TenantId_FoodLogEntryId",
                        columns: x => new { x.TenantId, x.FoodLogEntryId },
                        principalSchema: "nutrition",
                        principalTable: "FoodLogEntries",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FoodLogCommands_TenantId_ClientProfileId",
                schema: "nutrition",
                table: "FoodLogCommands",
                columns: new[] { "TenantId", "ClientProfileId" });

            migrationBuilder.CreateIndex(
                name: "IX_FoodLogCommands_TenantId_FoodLogEntryId",
                schema: "nutrition",
                table: "FoodLogCommands",
                columns: new[] { "TenantId", "FoodLogEntryId" });

            migrationBuilder.CreateIndex(
                name: "UX_FoodLogCommands_OneCommandPerKey",
                schema: "nutrition",
                table: "FoodLogCommands",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FoodLogEntries_TenantId_ClientProfileId_Date_CorrectsEntryId",
                schema: "nutrition",
                table: "FoodLogEntries",
                columns: new[] { "TenantId", "ClientProfileId", "Date", "CorrectsEntryId" });

            migrationBuilder.CreateIndex(
                name: "IX_FoodLogEntries_TenantId_FoodItemVersionId",
                schema: "nutrition",
                table: "FoodLogEntries",
                columns: new[] { "TenantId", "FoodItemVersionId" });

            migrationBuilder.CreateIndex(
                name: "UX_FoodLogEntries_OneCorrectionPerEntry",
                schema: "nutrition",
                table: "FoodLogEntries",
                columns: new[] { "TenantId", "CorrectsEntryId" },
                unique: true,
                filter: "\"CorrectsEntryId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UX_FoodLogEntryRemovals_OneEndPerEntry",
                schema: "nutrition",
                table: "FoodLogEntryRemovals",
                columns: new[] { "TenantId", "FoodLogEntryId" },
                unique: true);

            // The calorie log is a trainee's own history (NUT-016): an item, its end and the key of each write are never
            // rewritten or deleted, and an item is only ever a self-directed trainee's, so it stays in TB Gym's own space
            // (the mark exists only in the house), as an ask for the house's plans does.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION nutrition.guard_food_log_entry()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM clients."ClientProfiles"
                        WHERE "TenantId" = NEW."TenantId" AND "Id" = NEW."ClientProfileId" AND "IsSelfDirected") THEN
                        RAISE EXCEPTION 'Only a self-directed trainee of the house keeps a calorie log' USING ERRCODE = '23514';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_FoodLogEntries_Guard"
                BEFORE INSERT ON nutrition."FoodLogEntries"
                FOR EACH ROW EXECUTE FUNCTION nutrition.guard_food_log_entry();

                CREATE TRIGGER "TR_FoodLogEntries_AppendOnly"
                BEFORE UPDATE OR DELETE ON nutrition."FoodLogEntries"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();

                CREATE TRIGGER "TR_FoodLogEntryRemovals_AppendOnly"
                BEFORE UPDATE OR DELETE ON nutrition."FoodLogEntryRemovals"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();

                CREATE TRIGGER "TR_FoodLogCommands_AppendOnly"
                BEFORE UPDATE OR DELETE ON nutrition."FoodLogCommands"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once a trainee kept an item, the log is their history: stop with a plain message instead of dropping it.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM nutrition."FoodLogEntries") THEN
                        RAISE EXCEPTION 'Trainees kept a calorie log; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "FoodLogCommands",
                schema: "nutrition");

            migrationBuilder.DropTable(
                name: "FoodLogEntryRemovals",
                schema: "nutrition");

            migrationBuilder.DropTable(
                name: "FoodLogEntries",
                schema: "nutrition");

            migrationBuilder.Sql("DROP FUNCTION IF EXISTS nutrition.guard_food_log_entry();");
        }
    }
}
