using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PickedMealPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "NutritionCalculationSnapshotId",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<decimal>(
                name: "TargetCalories",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "TargetCarbohydrateGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "TargetFatGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "TargetProteinGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientNutritionPlans_Targets",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                sql: "(\"NutritionCalculationSnapshotId\" IS NOT NULL AND \"TargetCalories\" IS NULL AND \"TargetProteinGrams\" IS NULL AND \"TargetCarbohydrateGrams\" IS NULL AND \"TargetFatGrams\" IS NULL) OR (\"NutritionCalculationSnapshotId\" IS NULL AND \"TargetCalories\" IS NOT NULL AND \"TargetCalories\" > 0 AND \"TargetProteinGrams\" IS NOT NULL AND \"TargetProteinGrams\" > 0 AND \"TargetCarbohydrateGrams\" IS NOT NULL AND \"TargetCarbohydrateGrams\" > 0 AND \"TargetFatGrams\" IS NOT NULL AND \"TargetFatGrams\" > 0)");

            // The plan stays a snapshot (NUT-006, NUT-021): a picked plan's own targets never change either, and the
            // calculation a picked plan lacks is compared with IS DISTINCT FROM, since NULL <> NULL is never true.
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

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Phase4NutritionPlanLifecycle's guard again, before the columns it no longer names go.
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
                        OR NEW."NutritionCalculationSnapshotId" <> OLD."NutritionCalculationSnapshotId"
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

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientNutritionPlans_Targets",
                schema: "nutrition",
                table: "ClientNutritionPlans");

            migrationBuilder.DropColumn(
                name: "TargetCalories",
                schema: "nutrition",
                table: "ClientNutritionPlans");

            migrationBuilder.DropColumn(
                name: "TargetCarbohydrateGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans");

            migrationBuilder.DropColumn(
                name: "TargetFatGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans");

            migrationBuilder.DropColumn(
                name: "TargetProteinGrams",
                schema: "nutrition",
                table: "ClientNutritionPlans");

            migrationBuilder.AlterColumn<Guid>(
                name: "NutritionCalculationSnapshotId",
                schema: "nutrition",
                table: "ClientNutritionPlans",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
