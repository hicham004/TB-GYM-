using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TraineeSignUpWaitingLine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_NoticeMailRequests_Vocabulary",
                schema: "tenancy",
                table: "NoticeMailRequests");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "EmailConfirmedAtUtc",
                schema: "tenancy",
                table: "TraineeSignUps",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_TraineeSignUps_EmailConfirmed",
                schema: "tenancy",
                table: "TraineeSignUps",
                sql: "\"EmailConfirmedAtUtc\" IS NULL OR (\"EmailConfirmedAtUtc\" >= \"RequestedAtUtc\" AND (\"ConfirmedAtUtc\" IS NULL OR \"EmailConfirmedAtUtc\" <= \"ConfirmedAtUtc\"))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_NoticeMailRequests_Vocabulary",
                schema: "tenancy",
                table: "NoticeMailRequests",
                sql: "\"Kind\" IN ('ClientReleased', 'CoachDeparted', 'InvoiceIssued', 'InvoiceDueSoon', 'InvoiceOverdue', 'PlaceOpened') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");

            // A house trainee keeps a date of birth until their account is closed (T1a, CLI-024). NOT VALID, so a
            // row blanked before this does not stop the migration; every later write of such a row is held to it.
            migrationBuilder.Sql(
                """
                ALTER TABLE clients."ClientProfiles"
                    ADD CONSTRAINT "CK_ClientProfiles_TraineeBirthDate"
                    CHECK (NOT "IsSelfDirected" OR "AnonymisedAtUtc" IS NOT NULL OR "BirthDate" IS NOT NULL) NOT VALID;
                """);

            // A waiting sign-up may now be marked once with the moment its email was proven (T1a, D13), before
            // or as it takes its place; everything else the trigger guarded stays guarded.
            migrationBuilder.Sql(
                """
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
                    -- A waiting sign-up changes twice at most: its email is proven (EmailConfirmedAtUtc, once) and it
                    -- takes its place (ConfirmedAtUtc, once). Nothing typed is edited, and one with its place never changes.
                    IF OLD."ConfirmedAtUtc" IS NOT NULL
                        OR NEW."Id" IS DISTINCT FROM OLD."Id"
                        OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId"
                        OR NEW."UserId" IS DISTINCT FROM OLD."UserId"
                        OR NEW."RequestedAtUtc" IS DISTINCT FROM OLD."RequestedAtUtc"
                        OR NEW."CreatedAtUtc" IS DISTINCT FROM OLD."CreatedAtUtc"
                        OR NEW."CreatedByUserId" IS DISTINCT FROM OLD."CreatedByUserId"
                        OR (OLD."EmailConfirmedAtUtc" IS NOT NULL
                            AND NEW."EmailConfirmedAtUtc" IS DISTINCT FROM OLD."EmailConfirmedAtUtc")
                        OR (NEW."ConfirmedAtUtc" IS NULL AND (
                            OLD."EmailConfirmedAtUtc" IS NOT NULL
                            OR NEW."EmailConfirmedAtUtc" IS NULL
                            OR NEW."FirstName" IS DISTINCT FROM OLD."FirstName"
                            OR NEW."LastName" IS DISTINCT FROM OLD."LastName"
                            OR NEW."BirthDate" IS DISTINCT FROM OLD."BirthDate"
                            OR NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId")) THEN
                        RAISE EXCEPTION 'A sign-up can only be confirmed, once' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Once the Worker has let somebody in, the earlier schema cannot hold that notice: roll forward instead.
            migrationBuilder.Sql(
                """
                DO $guard$
                BEGIN
                    IF EXISTS (SELECT 1 FROM tenancy."NoticeMailRequests" WHERE "Kind" = 'PlaceOpened') THEN
                        RAISE EXCEPTION 'A place has opened for a waiting sign-up; roll forward instead of reverting TraineeSignUpWaitingLine'
                            USING ERRCODE = '55000';
                    END IF;
                END
                $guard$;
                """);

            // The guard as it stood before, which never reads the column dropped below.
            migrationBuilder.Sql(
                """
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
                    IF OLD."ConfirmedAtUtc" IS NOT NULL
                        OR NEW."ConfirmedAtUtc" IS NULL
                        OR NEW."Id" IS DISTINCT FROM OLD."Id"
                        OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId"
                        OR NEW."UserId" IS DISTINCT FROM OLD."UserId"
                        OR NEW."RequestedAtUtc" IS DISTINCT FROM OLD."RequestedAtUtc"
                        OR NEW."CreatedAtUtc" IS DISTINCT FROM OLD."CreatedAtUtc"
                        OR NEW."CreatedByUserId" IS DISTINCT FROM OLD."CreatedByUserId" THEN
                        RAISE EXCEPTION 'A sign-up can only be confirmed, once' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_TraineeSignUps_EmailConfirmed",
                schema: "tenancy",
                table: "TraineeSignUps");

            migrationBuilder.DropCheckConstraint(
                name: "CK_NoticeMailRequests_Vocabulary",
                schema: "tenancy",
                table: "NoticeMailRequests");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_TraineeBirthDate",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "EmailConfirmedAtUtc",
                schema: "tenancy",
                table: "TraineeSignUps");

            migrationBuilder.AddCheckConstraint(
                name: "CK_NoticeMailRequests_Vocabulary",
                schema: "tenancy",
                table: "NoticeMailRequests",
                sql: "\"Kind\" IN ('ClientReleased', 'CoachDeparted', 'InvoiceIssued', 'InvoiceDueSoon', 'InvoiceOverdue') AND \"Status\" IN ('Pending', 'Processing', 'Materialized', 'Suppressed', 'DeadLettered')");
        }
    }
}
