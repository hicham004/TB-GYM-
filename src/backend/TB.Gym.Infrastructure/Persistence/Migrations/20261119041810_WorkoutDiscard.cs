using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's T9a (ADR 0042, decision D5): a client discards a workout of their own started by mistake.
    /// Its row stays, with who discarded it and when, in two new columns; the workout guard lets an unfinished workout of
    /// one's own become <c>Discarded</c> and then freezes it, the exercise and set guards freeze on any status but
    /// <c>InProgress</c>, and a note is refused on a workout out of the record. Down refuses while a discarded workout
    /// exists, since the code before it cannot read one.
    /// </summary>
    public partial class WorkoutDiscard : Migration
    {
        private const string RemovedNoteTrigger = "TR_WorkoutNotes_NotOnRemovedWorkout";

        // T8's guard and the trainee fix plan's T9a: a workout out of progress is frozen, and only an unfinished workout
        // of one's own, never finished, becomes Discarded.
        private const string GuardWithDiscard = """
            CREATE OR REPLACE FUNCTION training.protect_workout_execution()
            RETURNS trigger AS $body$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Workout executions cannot be deleted' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" = 'Completed' THEN
                    RAISE EXCEPTION 'Completed workout history is immutable' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" <> 'InProgress' THEN
                    RAISE EXCEPTION 'Removed workout history is immutable' USING ERRCODE = '55000';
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
                IF NEW."Status" = 'Discarded'
                   AND (OLD."TrainingSessionId" IS NOT NULL OR NEW."CompletedAtUtc" IS NOT NULL) THEN
                    RAISE EXCEPTION 'Only an unfinished workout of one''s own is discarded' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // T8's guard, as it stood before this migration.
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
                   OR OLD."StartedAtUtc" IS DISTINCT FROM NEW."StartedAtUtc"
                   OR OLD."StartedOn" IS DISTINCT FROM NEW."StartedOn" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // A note is append-only and may come after a workout is finished (TRN-009), never on one out of the record.
        private const string NoteGuard = $$"""
            CREATE FUNCTION training.protect_workout_note()
            RETURNS trigger AS $body$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM training."WorkoutExecutions" w
                    WHERE w."TenantId" = NEW."TenantId"
                      AND w."Id" = NEW."WorkoutExecutionId"
                      AND w."RemovedAtUtc" IS NOT NULL) THEN
                    RAISE EXCEPTION 'A removed workout takes no note' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            CREATE TRIGGER "{{RemovedNoteTrigger}}"
            BEFORE INSERT ON training."WorkoutNotes"
            FOR EACH ROW EXECUTE FUNCTION training.protect_workout_note();
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RemovedAtUtc",
                schema: "training",
                table: "WorkoutExecutions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RemovedByUserId",
                schema: "training",
                table: "WorkoutExecutions",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_Removal",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "(\"Status\" = 'Discarded') = (\"RemovedAtUtc\" IS NOT NULL) AND (\"RemovedAtUtc\" IS NULL) = (\"RemovedByUserId\" IS NULL) AND (\"RemovedAtUtc\" IS NULL OR \"TrainingSessionId\" IS NULL) AND (\"Status\" <> 'Discarded' OR \"CompletedAtUtc\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_Status",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "\"Status\" IN ('InProgress', 'Completed', 'Discarded')");

            migrationBuilder.Sql(GuardWithDiscard);
            // An exercise or a set changes only while its workout is in progress: finished or discarded, it is frozen.
            migrationBuilder.Sql(ExerciseGuard("execution_status <> 'InProgress'"));
            migrationBuilder.Sql(SetGuard("execution_status <> 'InProgress'"));
            migrationBuilder.Sql(NoteGuard);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The code before this migration cannot read a discarded workout, and its guards would let one change.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM training."WorkoutExecutions"
                        WHERE "Status" = 'Discarded' OR "RemovedAtUtc" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some workouts were discarded; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.Sql($"""
                DROP TRIGGER "{RemovedNoteTrigger}" ON training."WorkoutNotes";
                DROP FUNCTION training.protect_workout_note();
                """);
            migrationBuilder.Sql(GuardBefore);
            migrationBuilder.Sql(ExerciseGuard("execution_status = 'Completed'"));
            migrationBuilder.Sql(SetGuard("execution_status = 'Completed'"));

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Removal",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Status",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "RemovedAtUtc",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "RemovedByUserId",
                schema: "training",
                table: "WorkoutExecutions");
        }

        // The notes plan's N9b2 exercise guard (20261113015017_OwnWorkouts) with the status that freezes a row as given.
        private static string ExerciseGuard(string frozen) => $$"""
            CREATE OR REPLACE FUNCTION training.protect_workout_exercise()
            RETURNS trigger AS $body$
            DECLARE execution_status text;
            DECLARE execution_session uuid;
            DECLARE execution_found boolean;
            BEGIN
                SELECT w."Status", w."TrainingSessionId", true
                INTO execution_status, execution_session, execution_found
                FROM training."WorkoutExecutions" w
                WHERE w."TenantId" = COALESCE(NEW."TenantId", OLD."TenantId")
                  AND w."Id" = COALESCE(NEW."WorkoutExecutionId", OLD."WorkoutExecutionId");
                IF TG_OP = 'DELETE' THEN
                    IF execution_found AND execution_session IS NULL AND execution_status = 'InProgress'
                       AND OLD."ExercisePrescriptionId" IS NULL THEN
                        RETURN OLD;
                    END IF;
                    RAISE EXCEPTION 'Workout exercise history is immutable' USING ERRCODE = '55000';
                END IF;
                IF {{frozen}} THEN
                    RAISE EXCEPTION 'Workout exercise history is immutable' USING ERRCODE = '55000';
                END IF;
                IF TG_OP = 'INSERT'
                   AND (execution_session IS NULL) IS DISTINCT FROM (NEW."ExercisePrescriptionId" IS NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own takes only exercises of its own, and a program''s workout only prescribed ones'
                        USING ERRCODE = '23514';
                END IF;
                IF TG_OP = 'UPDATE' AND
                   (OLD."TenantId" IS DISTINCT FROM NEW."TenantId"
                    OR OLD."WorkoutExecutionId" IS DISTINCT FROM NEW."WorkoutExecutionId"
                    OR OLD."ExercisePrescriptionId" IS DISTINCT FROM NEW."ExercisePrescriptionId"
                    OR OLD."PrescribedExerciseId" IS DISTINCT FROM NEW."PrescribedExerciseId"
                    OR OLD."PrescribedExerciseName" IS DISTINCT FROM NEW."PrescribedExerciseName"
                    OR OLD."Position" IS DISTINCT FROM NEW."Position"
                    OR OLD."ModificationPolicySnapshot" IS DISTINCT FROM NEW."ModificationPolicySnapshot"
                    OR OLD."IsMainLiftSnapshot" IS DISTINCT FROM NEW."IsMainLiftSnapshot"
                    OR OLD."CoachNotesSnapshot" IS DISTINCT FROM NEW."CoachNotesSnapshot") THEN
                    RAISE EXCEPTION 'Workout exercise prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // The notes plan's N9b2 set guard (20261113015017_OwnWorkouts) with the status that freezes a row as given. A set
        // whose exercise the cascade no longer finds reads no status, so the frozen test passes it as before.
        private static string SetGuard(string frozen) => $$"""
            CREATE OR REPLACE FUNCTION training.protect_workout_set()
            RETURNS trigger AS $body$
            DECLARE execution_status text;
            DECLARE exercise_prescription uuid;
            DECLARE exercise_found boolean;
            BEGIN
                SELECT w."Status", e."ExercisePrescriptionId", true
                INTO execution_status, exercise_prescription, exercise_found
                FROM training."WorkoutExercisePerformances" e
                JOIN training."WorkoutExecutions" w
                  ON w."TenantId" = e."TenantId" AND w."Id" = e."WorkoutExecutionId"
                WHERE e."TenantId" = COALESCE(NEW."TenantId", OLD."TenantId")
                  AND e."Id" = COALESCE(NEW."WorkoutExercisePerformanceId", OLD."WorkoutExercisePerformanceId");
                IF TG_OP = 'DELETE' THEN
                    IF OLD."SetPrescriptionId" IS NULL
                       AND (execution_status = 'InProgress' OR exercise_found IS NULL) THEN
                        RETURN OLD;
                    END IF;
                    RAISE EXCEPTION 'Workout set history is immutable' USING ERRCODE = '55000';
                END IF;
                IF {{frozen}} THEN
                    RAISE EXCEPTION 'Workout set history is immutable' USING ERRCODE = '55000';
                END IF;
                IF TG_OP = 'INSERT'
                   AND (exercise_prescription IS NULL) IS DISTINCT FROM (NEW."SetPrescriptionId" IS NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own takes only sets of its own, and a program''s workout only prescribed ones'
                        USING ERRCODE = '23514';
                END IF;
                IF TG_OP = 'UPDATE' AND
                   (OLD."TenantId" IS DISTINCT FROM NEW."TenantId"
                    OR OLD."WorkoutExercisePerformanceId" IS DISTINCT FROM NEW."WorkoutExercisePerformanceId"
                    OR OLD."SetPrescriptionId" IS DISTINCT FROM NEW."SetPrescriptionId"
                    OR OLD."Position" IS DISTINCT FROM NEW."Position"
                    OR OLD."SetTypeSnapshot" IS DISTINCT FROM NEW."SetTypeSnapshot"
                    OR OLD."PrescribedRepetitionsMinimum" IS DISTINCT FROM NEW."PrescribedRepetitionsMinimum"
                    OR OLD."PrescribedRepetitionsMaximum" IS DISTINCT FROM NEW."PrescribedRepetitionsMaximum"
                    OR OLD."PrescribedLoad" IS DISTINCT FROM NEW."PrescribedLoad"
                    OR OLD."PrescribedLoadUnit" IS DISTINCT FROM NEW."PrescribedLoadUnit"
                    OR OLD."LoadStrategySnapshot" IS DISTINCT FROM NEW."LoadStrategySnapshot"
                    OR OLD."PrescribedLoadStep" IS DISTINCT FROM NEW."PrescribedLoadStep"
                    OR OLD."PrescribedTargetRpe" IS DISTINCT FROM NEW."PrescribedTargetRpe"
                    OR OLD."PrescribedRestSeconds" IS DISTINCT FROM NEW."PrescribedRestSeconds"
                    OR OLD."PrescribedTempo" IS DISTINCT FROM NEW."PrescribedTempo"
                    OR OLD."CoachNotesSnapshot" IS DISTINCT FROM NEW."CoachNotesSnapshot"
                    OR OLD."CalculationStrategyKeySnapshot" IS DISTINCT FROM NEW."CalculationStrategyKeySnapshot"
                    OR OLD."CalculationStrategyVersionSnapshot" IS DISTINCT FROM NEW."CalculationStrategyVersionSnapshot"
                    OR OLD."UnroundedRecommendedLoadSnapshot" IS DISTINCT FROM NEW."UnroundedRecommendedLoadSnapshot") THEN
                    RAISE EXCEPTION 'Workout set prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;
    }
}
