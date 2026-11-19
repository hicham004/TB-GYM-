using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's T8: a workout keeps the day it was done (`WorkoutDay` v1, TRN-035), the day its start fell
    /// on in its program's snapshotted zone, or the house's for a workout of one's own, where that day is already its
    /// <c>ScheduledDateSnapshot</c>. Every workout is backfilled from what it holds, so Down loses nothing Up does not
    /// rebuild; the history trigger then keeps the day as it keeps the start.
    /// </summary>
    public partial class WorkoutDayStartedOn : Migration
    {
        private const string GuardWithStartedOn = """
            CREATE OR REPLACE FUNCTION training.protect_workout_execution()
            RETURNS trigger AS $body$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Workout executions cannot be deleted' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" = 'Completed' THEN
                    RAISE EXCEPTION 'Completed workout history is immutable' USING ERRCODE = '55000';
                END IF;
                IF OLD."TenantId" IS DISTINCT FROM NEW."TenantId"
                   OR OLD."ClientProfileId" IS DISTINCT FROM NEW."ClientProfileId"
                   OR OLD."MesocycleId" IS DISTINCT FROM NEW."MesocycleId"
                   OR OLD."TrainingSessionId" IS DISTINCT FROM NEW."TrainingSessionId"
                   OR OLD."ScheduledDateSnapshot" IS DISTINCT FROM NEW."ScheduledDateSnapshot"
                   OR OLD."SessionNameSnapshot" IS DISTINCT FROM NEW."SessionNameSnapshot"
                   OR OLD."SessionCoachNotesSnapshot" IS DISTINCT FROM NEW."SessionCoachNotesSnapshot"
                   OR OLD."PrescriptionVersionSnapshot" IS DISTINCT FROM NEW."PrescriptionVersionSnapshot"
                   OR OLD."StartedAtUtc" IS DISTINCT FROM NEW."StartedAtUtc"
                   OR OLD."StartedOn" IS DISTINCT FROM NEW."StartedOn" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // Phase 3's guard, as it stood before this migration.
        private const string GuardBefore = """
            CREATE OR REPLACE FUNCTION training.protect_workout_execution()
            RETURNS trigger AS $body$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Workout executions cannot be deleted' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" = 'Completed' THEN
                    RAISE EXCEPTION 'Completed workout history is immutable' USING ERRCODE = '55000';
                END IF;
                IF OLD."TenantId" IS DISTINCT FROM NEW."TenantId"
                   OR OLD."ClientProfileId" IS DISTINCT FROM NEW."ClientProfileId"
                   OR OLD."MesocycleId" IS DISTINCT FROM NEW."MesocycleId"
                   OR OLD."TrainingSessionId" IS DISTINCT FROM NEW."TrainingSessionId"
                   OR OLD."ScheduledDateSnapshot" IS DISTINCT FROM NEW."ScheduledDateSnapshot"
                   OR OLD."SessionNameSnapshot" IS DISTINCT FROM NEW."SessionNameSnapshot"
                   OR OLD."SessionCoachNotesSnapshot" IS DISTINCT FROM NEW."SessionCoachNotesSnapshot"
                   OR OLD."PrescriptionVersionSnapshot" IS DISTINCT FROM NEW."PrescriptionVersionSnapshot"
                   OR OLD."StartedAtUtc" IS DISTINCT FROM NEW."StartedAtUtc" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "StartedOn",
                schema: "training",
                table: "WorkoutExecutions",
                type: "date",
                nullable: false,
                defaultValue: new DateOnly(1, 1, 1));

            // A finished workout refuses every update, so its guard steps aside for these two statements, inside the
            // migration's transaction. A program's workout takes the day its start fell on in the program's own zone
            // (the zone it was given in, kept on the program); a workout of one's own keeps the house's day it was
            // counted on. Every row is rewritten, so an open player meets one 409 and reads its workout again (TRN-017).
            migrationBuilder.Sql("""
                ALTER TABLE training."WorkoutExecutions" DISABLE TRIGGER "TR_WorkoutExecutions_ProtectHistory";
                UPDATE training."WorkoutExecutions" AS workout
                SET "StartedOn" = (workout."StartedAtUtc" AT TIME ZONE mesocycle."TimeZoneId")::date
                FROM training."Mesocycles" AS mesocycle
                WHERE mesocycle."TenantId" = workout."TenantId" AND mesocycle."Id" = workout."MesocycleId";
                UPDATE training."WorkoutExecutions"
                SET "StartedOn" = "ScheduledDateSnapshot"
                WHERE "MesocycleId" IS NULL;
                ALTER TABLE training."WorkoutExecutions" ENABLE TRIGGER "TR_WorkoutExecutions_ProtectHistory";
                ALTER TABLE training."WorkoutExecutions" ALTER COLUMN "StartedOn" DROP DEFAULT;
                """);
            migrationBuilder.Sql(GuardWithStartedOn);

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutExecutions_TenantId_ClientProfileId_StartedOn",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "ClientProfileId", "StartedOn" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_OwnWorkoutDay",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "\"TrainingSessionId\" IS NOT NULL OR \"StartedOn\" = \"ScheduledDateSnapshot\"");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The guard forgets the column before it goes, or any later update would ask for a field no row has.
            migrationBuilder.Sql(GuardBefore);

            migrationBuilder.DropIndex(
                name: "IX_WorkoutExecutions_TenantId_ClientProfileId_StartedOn",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_OwnWorkoutDay",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "StartedOn",
                schema: "training",
                table: "WorkoutExecutions");
        }
    }
}
