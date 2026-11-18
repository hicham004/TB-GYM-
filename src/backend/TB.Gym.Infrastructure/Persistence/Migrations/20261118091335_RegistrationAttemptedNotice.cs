using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// T2c: the account queue carries a third notice with no token (RegistrationAttempted), sent when the coaches'
    /// registration form names a confirmed account. The mint guards and CK_AccountActionMailAttempts_NoticeMintsNothing
    /// already hold for it.
    /// </summary>
    public partial class RegistrationAttemptedNotice : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted', 'PasswordChanged', 'RegistrationAttempted') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted', 'PasswordChanged', 'RegistrationAttempted') AND \"Outcome\" IN ('Started', 'Succeeded', 'TransientFailure', 'PermanentFailure', 'Abandoned', 'Suppressed')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once a notice is queued, the earlier schema cannot hold it: roll forward instead.
            migrationBuilder.Sql(
                """
                DO $guard$
                BEGIN
                    IF EXISTS (SELECT 1 FROM identity."ActionMailRequests" WHERE "ActionKind" = 'RegistrationAttempted') THEN
                        RAISE EXCEPTION 'A registration-attempted notice was queued; roll forward instead of reverting RegistrationAttemptedNotice'
                            USING ERRCODE = '55000';
                    END IF;
                END
                $guard$;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted', 'PasswordChanged') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted', 'PasswordChanged') AND \"Outcome\" IN ('Started', 'Succeeded', 'TransientFailure', 'PermanentFailure', 'Abandoned', 'Suppressed')");
        }
    }
}
