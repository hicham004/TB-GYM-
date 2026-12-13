using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The set routes' spent keys (TRN-058, ADR 0050, the trainee fix plan's CX34a): one row a keyed set write, added set or
    /// removed set, one key a workspace, written with its command and never changed or deleted.
    /// </summary>
    public partial class WorkoutSetCommands : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "WorkoutSetCommands",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    IdempotencyKey = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkoutExecutionId = table.Column<Guid>(type: "uuid", nullable: false),
                    SetPerformanceId = table.Column<Guid>(type: "uuid", nullable: false),
                    Fingerprint = table.Column<string>(type: "character(64)", fixedLength: true, maxLength: 64, nullable: false),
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
                    table.PrimaryKey("PK_WorkoutSetCommands", x => x.Id);
                    table.UniqueConstraint("AK_WorkoutSetCommands_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_WorkoutSetCommands_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'");
                    table.ForeignKey(
                        name: "FK_WorkoutSetCommands_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WorkoutSetCommands_WorkoutExecutions_TenantId_WorkoutExecut~",
                        columns: x => new { x.TenantId, x.WorkoutExecutionId },
                        principalSchema: "training",
                        principalTable: "WorkoutExecutions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutSetCommands_TenantId_ClientProfileId",
                schema: "training",
                table: "WorkoutSetCommands",
                columns: new[] { "TenantId", "ClientProfileId" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutSetCommands_TenantId_WorkoutExecutionId",
                schema: "training",
                table: "WorkoutSetCommands",
                columns: new[] { "TenantId", "WorkoutExecutionId" });

            migrationBuilder.CreateIndex(
                name: "UX_WorkoutSetCommands_OneCommandPerKey",
                schema: "training",
                table: "WorkoutSetCommands",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.Sql(
                """
                CREATE TRIGGER "TR_WorkoutSetCommands_AppendOnly"
                BEFORE UPDATE OR DELETE ON training."WorkoutSetCommands"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "WorkoutSetCommands",
                schema: "training");
        }
    }
}
