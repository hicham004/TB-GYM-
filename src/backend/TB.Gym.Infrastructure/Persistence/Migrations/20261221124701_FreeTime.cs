using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FreeTime : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_NotificationOutboxItems_Vocabulary",
                schema: "notifications",
                table: "OutboxItems");

            migrationBuilder.AddColumn<bool>(
                name: "IsFreeTime",
                schema: "subscriptions",
                table: "ProductOffers",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "FreeTimeFollowsEnrollmentId",
                schema: "subscriptions",
                table: "ClientEnrollments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductOffers_FreeTime",
                schema: "subscriptions",
                table: "ProductOffers",
                sql: "NOT \"IsFreeTime\" OR (NOT \"IsActive\" AND \"PriceAmount\" = 0 AND \"SessionCount\" IS NULL AND ((\"DurationUnit\" = 'Day' AND \"DurationCount\" <= 28) OR (\"DurationUnit\" = 'Week' AND \"DurationCount\" <= 4)))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_NotificationOutboxItems_Vocabulary",
                schema: "notifications",
                table: "OutboxItems",
                sql: "\"Status\" IN ('Scheduled', 'Cancelled') AND \"Purpose\" = 'ServiceTransactional' AND \"Kind\" IN ('PaymentRequired', 'EnrollmentActivated', 'EnrollmentEndingSoon', 'EnrollmentExpired', 'EnrollmentRenewed', 'CoachDeparted', 'ClientLeft', 'CoachResigned', 'RenewalRequested', 'ProgramAssigned', 'WeeksShared', 'WeeksChanged', 'CoachWorkoutNote', 'ClientWorkoutNote', 'HousePlanAsked', 'HousePlanMoneySent', 'CoachAssigned', 'TraineeStaffChanged', 'HousePlanBooked', 'HousePlanAskClosed', 'HousePlanCancelled', 'FreeTimeGiven')");

            migrationBuilder.CreateIndex(
                name: "IX_ClientEnrollments_TenantId_FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments",
                columns: new[] { "TenantId", "FreeTimeGivenByUserId" });

            migrationBuilder.CreateIndex(
                name: "UX_ClientEnrollments_OneFreeTimeAfterAPlan",
                schema: "subscriptions",
                table: "ClientEnrollments",
                columns: new[] { "TenantId", "FreeTimeFollowsEnrollmentId" },
                unique: true,
                filter: "\"FreeTimeFollowsEnrollmentId\" IS NOT NULL AND \"Status\" <> 'Cancelled'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientEnrollments_FreeTime",
                schema: "subscriptions",
                table: "ClientEnrollments",
                sql: "(\"FreeTimeFollowsEnrollmentId\" IS NULL) = (\"FreeTimeGivenByUserId\" IS NULL) AND (\"FreeTimeFollowsEnrollmentId\" IS NULL OR (\"FreeTimeFollowsEnrollmentId\" <> \"Id\" AND \"PriceAmount\" = 0 AND \"SessionCountSnapshot\" IS NULL AND \"HouseTier\" IS NULL AND \"RenewedFromEnrollmentId\" IS NULL))");

            migrationBuilder.AddForeignKey(
                name: "FK_ClientEnrollments_ClientEnrollments_TenantId_FreeTimeFollow~",
                schema: "subscriptions",
                table: "ClientEnrollments",
                columns: new[] { "TenantId", "FreeTimeFollowsEnrollmentId" },
                principalSchema: "subscriptions",
                principalTable: "ClientEnrollments",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ClientEnrollments_Memberships_TenantId_FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments",
                columns: new[] { "TenantId", "FreeTimeGivenByUserId" },
                principalSchema: "tenancy",
                principalTable: "Memberships",
                principalColumns: new[] { "TenantId", "UserId" },
                onDelete: ReferentialAction.Restrict);

            // SUB-023 (ADR 0051). Whether an option is free time, and which plan a free time follows and who gave it,
            // are part of the snapshot no update may change. The guard holds against any writer what the service
            // checks: an enrollment is free time exactly when its option is, and it follows a coaching plan (not a
            // pack) of the same client and plan, from that plan's end.
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION subscriptions.protect_offer_terms()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NEW."ProductId" IS DISTINCT FROM OLD."ProductId"
                       OR NEW."Label" IS DISTINCT FROM OLD."Label"
                       OR NEW."BillingModel" IS DISTINCT FROM OLD."BillingModel"
                       OR NEW."DurationCount" IS DISTINCT FROM OLD."DurationCount"
                       OR NEW."DurationUnit" IS DISTINCT FROM OLD."DurationUnit"
                       OR NEW."PriceAmount" IS DISTINCT FROM OLD."PriceAmount"
                       OR NEW."PriceCurrency" IS DISTINCT FROM OLD."PriceCurrency"
                       OR NEW."SessionCount" IS DISTINCT FROM OLD."SessionCount"
                       OR NEW."IsFreeTime" IS DISTINCT FROM OLD."IsFreeTime"
                       OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId" THEN
                        RAISE EXCEPTION 'Published offer terms are immutable; create a new offer' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE OR REPLACE FUNCTION subscriptions.protect_enrollment_snapshot()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId"
                       OR NEW."ProductId" IS DISTINCT FROM OLD."ProductId"
                       OR NEW."OfferId" IS DISTINCT FROM OLD."OfferId"
                       OR NEW."ProductNameSnapshot" IS DISTINCT FROM OLD."ProductNameSnapshot"
                       OR NEW."OfferLabelSnapshot" IS DISTINCT FROM OLD."OfferLabelSnapshot"
                       OR NEW."PriceAmount" IS DISTINCT FROM OLD."PriceAmount"
                       OR NEW."PriceCurrency" IS DISTINCT FROM OLD."PriceCurrency"
                       OR NEW."SessionCountSnapshot" IS DISTINCT FROM OLD."SessionCountSnapshot"
                       OR NEW."StartDate" IS DISTINCT FROM OLD."StartDate"
                       OR NEW."EndDateExclusive" IS DISTINCT FROM OLD."EndDateExclusive"
                       OR NEW."AssignmentCommandId" IS DISTINCT FROM OLD."AssignmentCommandId"
                       OR NEW."RenewedFromEnrollmentId" IS DISTINCT FROM OLD."RenewedFromEnrollmentId"
                       OR NEW."FreeTimeFollowsEnrollmentId" IS DISTINCT FROM OLD."FreeTimeFollowsEnrollmentId"
                       OR NEW."FreeTimeGivenByUserId" IS DISTINCT FROM OLD."FreeTimeGivenByUserId"
                       OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId" THEN
                        RAISE EXCEPTION 'Enrollment commercial snapshots are immutable' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE OR REPLACE FUNCTION subscriptions.guard_enrollment_free_time()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                DECLARE
                    offer_is_free_time boolean;
                    followed_client uuid;
                    followed_product uuid;
                    followed_end date;
                    followed_sessions integer;
                BEGIN
                    SELECT "IsFreeTime" INTO offer_is_free_time
                    FROM subscriptions."ProductOffers"
                    WHERE "TenantId" = NEW."TenantId" AND "Id" = NEW."OfferId";
                    IF (NEW."FreeTimeFollowsEnrollmentId" IS NOT NULL) IS DISTINCT FROM COALESCE(offer_is_free_time, false) THEN
                        RAISE EXCEPTION 'Free time is the only enrollment on a free time option' USING ERRCODE = '23514';
                    END IF;
                    IF NEW."FreeTimeFollowsEnrollmentId" IS NULL THEN
                        RETURN NEW;
                    END IF;
                    SELECT "ClientProfileId", "ProductId", "EndDateExclusive", "SessionCountSnapshot"
                    INTO followed_client, followed_product, followed_end, followed_sessions
                    FROM subscriptions."ClientEnrollments"
                    WHERE "TenantId" = NEW."TenantId" AND "Id" = NEW."FreeTimeFollowsEnrollmentId";
                    IF followed_client IS NULL
                       OR followed_client <> NEW."ClientProfileId"
                       OR followed_product <> NEW."ProductId"
                       OR followed_sessions IS NOT NULL
                       OR NEW."StartDate" < followed_end THEN
                        RAISE EXCEPTION 'Free time follows a coaching plan of the same client and plan, from its end' USING ERRCODE = '23514';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_ClientEnrollments_FreeTime"
                BEFORE INSERT ON subscriptions."ClientEnrollments"
                FOR EACH ROW EXECUTE FUNCTION subscriptions.guard_enrollment_free_time();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Free time given, or a notice of it, is a fact the schema before this cannot hold, and both are a
            // client's history: stop with a plain message while any exists instead of deleting them.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM subscriptions."ProductOffers" WHERE "IsFreeTime")
                        OR EXISTS (SELECT 1 FROM subscriptions."ClientEnrollments" WHERE "FreeTimeFollowsEnrollmentId" IS NOT NULL)
                        OR EXISTS (SELECT 1 FROM notifications."OutboxItems" WHERE "Kind" = 'FreeTimeGiven') THEN
                        RAISE EXCEPTION 'Coaches gave free time; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.Sql("""
                DROP FUNCTION IF EXISTS subscriptions.guard_enrollment_free_time() CASCADE;

                CREATE OR REPLACE FUNCTION subscriptions.protect_offer_terms()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NEW."ProductId" IS DISTINCT FROM OLD."ProductId"
                       OR NEW."Label" IS DISTINCT FROM OLD."Label"
                       OR NEW."BillingModel" IS DISTINCT FROM OLD."BillingModel"
                       OR NEW."DurationCount" IS DISTINCT FROM OLD."DurationCount"
                       OR NEW."DurationUnit" IS DISTINCT FROM OLD."DurationUnit"
                       OR NEW."PriceAmount" IS DISTINCT FROM OLD."PriceAmount"
                       OR NEW."PriceCurrency" IS DISTINCT FROM OLD."PriceCurrency"
                       OR NEW."SessionCount" IS DISTINCT FROM OLD."SessionCount"
                       OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId" THEN
                        RAISE EXCEPTION 'Published offer terms are immutable; create a new offer' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;

                CREATE OR REPLACE FUNCTION subscriptions.protect_enrollment_snapshot()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                BEGIN
                    IF NEW."ClientProfileId" IS DISTINCT FROM OLD."ClientProfileId"
                       OR NEW."ProductId" IS DISTINCT FROM OLD."ProductId"
                       OR NEW."OfferId" IS DISTINCT FROM OLD."OfferId"
                       OR NEW."ProductNameSnapshot" IS DISTINCT FROM OLD."ProductNameSnapshot"
                       OR NEW."OfferLabelSnapshot" IS DISTINCT FROM OLD."OfferLabelSnapshot"
                       OR NEW."PriceAmount" IS DISTINCT FROM OLD."PriceAmount"
                       OR NEW."PriceCurrency" IS DISTINCT FROM OLD."PriceCurrency"
                       OR NEW."SessionCountSnapshot" IS DISTINCT FROM OLD."SessionCountSnapshot"
                       OR NEW."StartDate" IS DISTINCT FROM OLD."StartDate"
                       OR NEW."EndDateExclusive" IS DISTINCT FROM OLD."EndDateExclusive"
                       OR NEW."AssignmentCommandId" IS DISTINCT FROM OLD."AssignmentCommandId"
                       OR NEW."RenewedFromEnrollmentId" IS DISTINCT FROM OLD."RenewedFromEnrollmentId"
                       OR NEW."TenantId" IS DISTINCT FROM OLD."TenantId" THEN
                        RAISE EXCEPTION 'Enrollment commercial snapshots are immutable' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
                END;
                $function$;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_ClientEnrollments_ClientEnrollments_TenantId_FreeTimeFollow~",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropForeignKey(
                name: "FK_ClientEnrollments_Memberships_TenantId_FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductOffers_FreeTime",
                schema: "subscriptions",
                table: "ProductOffers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_NotificationOutboxItems_Vocabulary",
                schema: "notifications",
                table: "OutboxItems");

            migrationBuilder.DropIndex(
                name: "IX_ClientEnrollments_TenantId_FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropIndex(
                name: "UX_ClientEnrollments_OneFreeTimeAfterAPlan",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientEnrollments_FreeTime",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropColumn(
                name: "IsFreeTime",
                schema: "subscriptions",
                table: "ProductOffers");

            migrationBuilder.DropColumn(
                name: "FreeTimeFollowsEnrollmentId",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.DropColumn(
                name: "FreeTimeGivenByUserId",
                schema: "subscriptions",
                table: "ClientEnrollments");

            migrationBuilder.AddCheckConstraint(
                name: "CK_NotificationOutboxItems_Vocabulary",
                schema: "notifications",
                table: "OutboxItems",
                sql: "\"Status\" IN ('Scheduled', 'Cancelled') AND \"Purpose\" = 'ServiceTransactional' AND \"Kind\" IN ('PaymentRequired', 'EnrollmentActivated', 'EnrollmentEndingSoon', 'EnrollmentExpired', 'EnrollmentRenewed', 'CoachDeparted', 'ClientLeft', 'CoachResigned', 'RenewalRequested', 'ProgramAssigned', 'WeeksShared', 'WeeksChanged', 'CoachWorkoutNote', 'ClientWorkoutNote', 'HousePlanAsked', 'HousePlanMoneySent', 'CoachAssigned', 'TraineeStaffChanged', 'HousePlanBooked', 'HousePlanAskClosed', 'HousePlanCancelled')");
        }
    }
}
