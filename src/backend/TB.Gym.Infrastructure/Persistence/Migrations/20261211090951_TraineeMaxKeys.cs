using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Trainee plan CX20a4 (STR-022, the lead's call L165): a trainee's own max is written under an idempotency key, a
    /// column of the max's own row, unique in a space where set and never the empty id; null on every max that exists and
    /// on every max a coach records. The append-only trigger is untouched: a key is set at the insert. Down drops the
    /// three; a key guards a retry alone, so no recorded max changes.
    /// </summary>
    public partial class TraineeMaxKeys : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "IdempotencyKey",
                schema: "strength",
                table: "MaxHistory",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "UX_StrengthMaxHistory_Key",
                schema: "strength",
                table: "MaxHistory",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true,
                filter: "\"IdempotencyKey\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_StrengthMaxHistory_Key",
                schema: "strength",
                table: "MaxHistory",
                sql: "\"IdempotencyKey\" IS NULL OR \"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'::uuid");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_StrengthMaxHistory_Key",
                schema: "strength",
                table: "MaxHistory");

            migrationBuilder.DropCheckConstraint(
                name: "CK_StrengthMaxHistory_Key",
                schema: "strength",
                table: "MaxHistory");

            migrationBuilder.DropColumn(
                name: "IdempotencyKey",
                schema: "strength",
                table: "MaxHistory");
        }
    }
}
