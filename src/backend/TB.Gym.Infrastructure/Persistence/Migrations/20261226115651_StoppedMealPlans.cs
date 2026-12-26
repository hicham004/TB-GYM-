using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class StoppedMealPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A plan the client picked may end earlier while it stays active (NUT-021, MP4d): its end moves to the first day it
            // frees, which the exclusion constraint then releases, and never past a day one of its daily logs names. Every
            // other column of the snapshot, and a coach's plan's dates, stay as they were written.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION nutrition.protect_client_plan()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        RAISE EXCEPTION 'Assigned nutrition plans cannot be deleted' USING ERRCODE = '23514';
                    END IF;

                    IF NEW."TenantId" <> OLD."TenantId"
                        OR NEW."ClientProfileId" <> OLD."ClientProfileId"
                        OR NEW."EnrollmentId" <> OLD."EnrollmentId"
                        OR NEW."SourceMealPlanTemplateVersionId" <> OLD."SourceMealPlanTemplateVersionId"
                        OR NEW."NutritionCalculationSnapshotId" IS DISTINCT FROM OLD."NutritionCalculationSnapshotId"
                        OR NEW."TargetCalories" IS DISTINCT FROM OLD."TargetCalories"
                        OR NEW."TargetProteinGrams" IS DISTINCT FROM OLD."TargetProteinGrams"
                        OR NEW."TargetCarbohydrateGrams" IS DISTINCT FROM OLD."TargetCarbohydrateGrams"
                        OR NEW."TargetFatGrams" IS DISTINCT FROM OLD."TargetFatGrams"
                        OR NEW."StartDate" <> OLD."StartDate"
                        OR NEW."CreatedAtUtc" <> OLD."CreatedAtUtc" THEN
                        RAISE EXCEPTION 'Assigned nutrition plan snapshots are immutable' USING ERRCODE = '23514';
                    END IF;

                    IF NEW."EndDateExclusive" <> OLD."EndDateExclusive" THEN
                        IF OLD."NutritionCalculationSnapshotId" IS NOT NULL
                            OR NEW."EndDateExclusive" > OLD."EndDateExclusive"
                            OR OLD."Status" <> 'Active'
                            OR NEW."Status" <> 'Active' THEN
                            RAISE EXCEPTION 'Assigned nutrition plan snapshots are immutable' USING ERRCODE = '23514';
                        END IF;

                        IF EXISTS (
                            SELECT 1 FROM nutrition."DailyNutritionLogs" daily_log
                            WHERE daily_log."TenantId" = NEW."TenantId"
                              AND daily_log."ClientNutritionPlanId" = NEW."Id"
                              AND daily_log."Date" >= NEW."EndDateExclusive") THEN
                            RAISE EXCEPTION 'A meal plan keeps every day its daily logs name'
                                USING ERRCODE = '23514', CONSTRAINT = 'CK_ClientNutritionPlans_KeepsLoggedDays';
                        END IF;
                    END IF;

                    IF NEW."Status" <> OLD."Status"
                        AND NOT (OLD."Status" = 'Active' AND NEW."Status" = 'Cancelled') THEN
                        RAISE EXCEPTION 'Only an active nutrition plan may be cancelled' USING ERRCODE = '23514';
                    END IF;

                    RETURN NEW;
                END;
                $function$;
                """);

            // A daily log falls on a day its client's plan holds. It first waits on the client's profile row, which a Stop
            // holds while it ends a plan, so a log that comes in meanwhile reads the plan's days as the Stop left them.
            migrationBuilder.Sql(
                """
                CREATE OR REPLACE FUNCTION nutrition.require_log_inside_plan()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    PERFORM 1 FROM clients."ClientProfiles" client_profile
                    WHERE client_profile."TenantId" = NEW."TenantId" AND client_profile."Id" = NEW."ClientProfileId"
                    FOR KEY SHARE;

                    IF NOT EXISTS (
                        SELECT 1 FROM nutrition."ClientNutritionPlans" client_plan
                        WHERE client_plan."TenantId" = NEW."TenantId"
                          AND client_plan."Id" = NEW."ClientNutritionPlanId"
                          AND client_plan."ClientProfileId" = NEW."ClientProfileId"
                          AND NEW."Date" >= client_plan."StartDate"
                          AND NEW."Date" < client_plan."EndDateExclusive") THEN
                        RAISE EXCEPTION 'A daily nutrition log falls on a day its meal plan holds'
                            USING ERRCODE = '23514', CONSTRAINT = 'CK_DailyNutritionLogs_InsidePlan';
                    END IF;

                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER "TR_DailyNutritionLogs_InsidePlan"
                    BEFORE INSERT ON nutrition."DailyNutritionLogs"
                    FOR EACH ROW EXECUTE FUNCTION nutrition.require_log_inside_plan();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // PickedMealPlans' guard again: a plan's dates never change.
            migrationBuilder.Sql(
                """
                DROP TRIGGER "TR_DailyNutritionLogs_InsidePlan" ON nutrition."DailyNutritionLogs";
                DROP FUNCTION nutrition.require_log_inside_plan();

                CREATE OR REPLACE FUNCTION nutrition.protect_client_plan()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        RAISE EXCEPTION 'Assigned nutrition plans cannot be deleted' USING ERRCODE = '23514';
                    END IF;

                    IF NEW."TenantId" <> OLD."TenantId"
                        OR NEW."ClientProfileId" <> OLD."ClientProfileId"
                        OR NEW."EnrollmentId" <> OLD."EnrollmentId"
                        OR NEW."SourceMealPlanTemplateVersionId" <> OLD."SourceMealPlanTemplateVersionId"
                        OR NEW."NutritionCalculationSnapshotId" IS DISTINCT FROM OLD."NutritionCalculationSnapshotId"
                        OR NEW."TargetCalories" IS DISTINCT FROM OLD."TargetCalories"
                        OR NEW."TargetProteinGrams" IS DISTINCT FROM OLD."TargetProteinGrams"
                        OR NEW."TargetCarbohydrateGrams" IS DISTINCT FROM OLD."TargetCarbohydrateGrams"
                        OR NEW."TargetFatGrams" IS DISTINCT FROM OLD."TargetFatGrams"
                        OR NEW."StartDate" <> OLD."StartDate"
                        OR NEW."EndDateExclusive" <> OLD."EndDateExclusive"
                        OR NEW."CreatedAtUtc" <> OLD."CreatedAtUtc" THEN
                        RAISE EXCEPTION 'Assigned nutrition plan snapshots are immutable' USING ERRCODE = '23514';
                    END IF;

                    IF NEW."Status" <> OLD."Status"
                        AND NOT (OLD."Status" = 'Active' AND NEW."Status" = 'Cancelled') THEN
                        RAISE EXCEPTION 'Only an active nutrition plan may be cancelled' USING ERRCODE = '23514';
                    END IF;

                    RETURN NEW;
                END;
                $function$;
                """);
        }
    }
}
