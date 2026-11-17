using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// T2a1: the password and the documents are chosen once the email is proven, so a waiting sign-up still unproven
    /// may take the latest name and date of birth; and the account queue carries a notice with no token
    /// (SignUpAttempted), which records no mint and is materialized without one.
    /// </summary>
    public partial class PasswordAfterTheEmailIsProven : Migration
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
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailAttempts_NoticeMintsNothing",
                schema: "identity",
                table: "ActionMailAttempts",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword') OR \"TokenMintedAtUtc\" IS NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword', 'SignUpAttempted') AND \"Outcome\" IN ('Started', 'Succeeded', 'TransientFailure', 'PermanentFailure', 'Abandoned', 'Suppressed')");

            // The mint guards hold for the two kinds that carry a token; a notice carries none, and
            // CK_AccountActionMailAttempts_NoticeMintsNothing refuses a mint recorded for one.
            migrationBuilder.Sql(MintGuards(
                "AND OLD.\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword')",
                "AND NEW.\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword')"));

            // An unproven waiting sign-up may take new details (T2a): the form sent again for the same address, whose
            // mailbox's owner is the one who will open the link. A proven one, and one with its place, still never
            // change what was typed, and the form's moment stays as first written.
            migrationBuilder.Sql(SignUpGuard(
                """
                OR (NEW."ConfirmedAtUtc" IS NULL AND (
                            OLD."EmailConfirmedAtUtc" IS NOT NULL
                            OR NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId"
                            OR (NEW."EmailConfirmedAtUtc" IS NOT NULL AND (
                                NEW."FirstName" IS DISTINCT FROM OLD."FirstName"
                                OR NEW."LastName" IS DISTINCT FROM OLD."LastName"
                                OR NEW."BirthDate" IS DISTINCT FROM OLD."BirthDate"))))
                """));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once a notice is queued, the earlier schema cannot hold it: roll forward instead.
            migrationBuilder.Sql(
                """
                DO $guard$
                BEGIN
                    IF EXISTS (SELECT 1 FROM identity."ActionMailRequests" WHERE "ActionKind" = 'SignUpAttempted') THEN
                        RAISE EXCEPTION 'A sign-up notice was queued; roll forward instead of reverting PasswordAfterTheEmailIsProven'
                            USING ERRCODE = '55000';
                    END IF;
                END
                $guard$;
                """);

            migrationBuilder.Sql(SignUpGuard(
                """
                OR (NEW."ConfirmedAtUtc" IS NULL AND (
                            OLD."EmailConfirmedAtUtc" IS NOT NULL
                            OR NEW."EmailConfirmedAtUtc" IS NULL
                            OR NEW."FirstName" IS DISTINCT FROM OLD."FirstName"
                            OR NEW."LastName" IS DISTINCT FROM OLD."LastName"
                            OR NEW."BirthDate" IS DISTINCT FROM OLD."BirthDate"
                            OR NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId"))
                """));

            migrationBuilder.Sql(MintGuards(string.Empty, string.Empty));

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailAttempts_NoticeMintsNothing",
                schema: "identity",
                table: "ActionMailAttempts");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailRequests_Vocabulary",
                schema: "identity",
                table: "ActionMailRequests",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccountActionMailAttempts_Vocabulary",
                schema: "identity",
                table: "ActionMailAttempts",
                sql: "\"ActionKind\" IN ('ConfirmEmail', 'ResetPassword') AND \"Outcome\" IN ('Started', 'Succeeded', 'TransientFailure', 'PermanentFailure', 'Abandoned', 'Suppressed')");
        }

        /// <summary>
        /// The two mint guards of Phase6B3BCorrectiveEvidenceGuards, with a condition on the kind added to each (empty
        /// gives them back as first written).
        /// </summary>
        private static string MintGuards(string requestKind, string attemptKind) =>
            $$"""
            CREATE OR REPLACE FUNCTION identity.assert_account_action_mail_token_minted()
            RETURNS trigger LANGUAGE plpgsql AS $function$
            BEGIN
                IF OLD."Status" = 'Processing' AND NEW."Status" = 'Materialized'
                   {{requestKind}}
                   AND NOT EXISTS (
                       SELECT 1 FROM identity."ActionMailAttempts" a
                       WHERE a."RequestId" = OLD."Id"
                         AND a."ClaimToken" = OLD."ClaimToken"
                         AND a."AttemptNumber" = NEW."AttemptCount"
                         AND a."TokenMintedAtUtc" IS NOT NULL) THEN
                    RAISE EXCEPTION 'An account action mail request cannot be materialized before its token mint is recorded' USING ERRCODE = '23514';
                END IF;
                RETURN NEW;
            END;
            $function$;

            CREATE OR REPLACE FUNCTION identity.assert_successful_account_action_mail_attempt_minted()
            RETURNS trigger LANGUAGE plpgsql AS $function$
            BEGIN
                IF OLD."Outcome" = 'Started' AND NEW."Outcome" = 'Succeeded'
                   {{attemptKind}}
                   AND NEW."TokenMintedAtUtc" IS NULL THEN
                    RAISE EXCEPTION 'A successful account action mail attempt must record its token mint first' USING ERRCODE = '23514';
                END IF;
                RETURN NEW;
            END;
            $function$;
            """;

        /// <summary>The sign-up guard of TraineeSignUpWaitingLine, with its last clause, the waiting row's, given.</summary>
        private static string SignUpGuard(string waitingClause) =>
            $$"""
            CREATE OR REPLACE FUNCTION tenancy.protect_trainee_sign_up()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $function$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    IF OLD."ConfirmedAtUtc" IS NOT NULL THEN
                        RAISE EXCEPTION 'A confirmed sign-up is never deleted' USING ERRCODE = '55000';
                    END IF;
                    RETURN OLD;
                END IF;
                -- A waiting sign-up changes in three ways at most: while its email is unproven it may take new details
                -- (T2a), its email is proven (EmailConfirmedAtUtc, once) and it takes its place (ConfirmedAtUtc, once).
                -- One proven, or with its place, never changes what was typed, and one with its place never changes.
                IF OLD."ConfirmedAtUtc" IS NOT NULL
                    OR NEW."Id" IS DISTINCT FROM OLD."Id"
                    OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId"
                    OR NEW."UserId" IS DISTINCT FROM OLD."UserId"
                    OR NEW."RequestedAtUtc" IS DISTINCT FROM OLD."RequestedAtUtc"
                    OR NEW."CreatedAtUtc" IS DISTINCT FROM OLD."CreatedAtUtc"
                    OR NEW."CreatedByUserId" IS DISTINCT FROM OLD."CreatedByUserId"
                    OR (OLD."EmailConfirmedAtUtc" IS NOT NULL
                        AND NEW."EmailConfirmedAtUtc" IS DISTINCT FROM OLD."EmailConfirmedAtUtc")
                    {{waitingClause}} THEN
                    RAISE EXCEPTION 'A sign-up can only be confirmed, once' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $function$;
            """;
    }
}
