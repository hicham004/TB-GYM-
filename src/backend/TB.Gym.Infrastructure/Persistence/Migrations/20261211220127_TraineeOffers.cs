using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's CX21a (TRN-049, the lead's calls L255 and L256): a trainee's "Not interested" to one of TB Gym's
    /// offers is kept as a kind, a subject and the house's day, one row a day for each, with a composite key to the trainee's
    /// profile. Rows are the house's alone and append-only (triggers). Nothing is backfilled; Down refuses once a trainee
    /// has answered.
    /// </summary>
    public partial class TraineeOffers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TraineeOfferAnswers",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    SubjectId = table.Column<Guid>(type: "uuid", nullable: false),
                    AnsweredOn = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TraineeOfferAnswers", x => x.Id);
                    table.UniqueConstraint("AK_TraineeOfferAnswers_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_TraineeOfferAnswers_Kind", "\"Kind\" IN ('ProOn', 'AfterStarter', 'Stall')");
                    table.ForeignKey(
                        name: "FK_TraineeOfferAnswers_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_TraineeOfferAnswers_OneADay",
                schema: "training",
                table: "TraineeOfferAnswers",
                columns: new[] { "TenantId", "ClientProfileId", "Kind", "SubjectId", "AnsweredOn" },
                unique: true);

            migrationBuilder.Sql(
                """
                CREATE TRIGGER "TR_TraineeOfferAnswers_House"
                BEFORE INSERT ON training."TraineeOfferAnswers"
                FOR EACH ROW EXECUTE FUNCTION tenancy.assert_house_row();

                CREATE TRIGGER "TR_TraineeOfferAnswers_AppendOnly"
                BEFORE UPDATE OR DELETE ON training."TraineeOfferAnswers"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // An answer is a trainee's fact the schema before this cannot hold: stop with a plain message while any exists
            // instead of dropping it. The table takes its triggers with it.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."TraineeOfferAnswers") THEN
                        RAISE EXCEPTION 'Trainees answered TB Gym''s offers; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "TraineeOfferAnswers",
                schema: "training");
        }
    }
}
