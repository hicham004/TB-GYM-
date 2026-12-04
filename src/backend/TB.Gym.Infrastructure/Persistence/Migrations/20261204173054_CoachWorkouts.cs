using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's CX11a2 (TRN-038; D1 as the coachless plan's default 2, with its R13 and R15): a coach's
    /// workout is a workout of one's own started from a session of TB Gym's program. <c>training."WorkoutExecutions"</c>
    /// gains the session, its program and the follow of the starter it is a session of, and each workout exercise the
    /// program's exercise it came from, all composite keys; a check sets the session and program together, a follow only
    /// with them, and only on a workout of one's own with no routine. A guard at insert keeps the session a published
    /// version's of its program, a follow the trainee's own, live and of that version, a try the first session of week 1,
    /// and the row in the house. The history triggers freeze the new columns. A session of a follow is done once while its
    /// workout runs or is finished; a try is once a program, whatever became of it. Nothing is backfilled; Down refuses
    /// once anyone started a workout from a house session.
    /// </summary>
    public partial class CoachWorkouts : Migration
    {
        // T10a's guard (20261119101410_WorkoutRoutines) with CX11a2's: a running workout's house session, program and
        // follow never change. A finished workout's row is compared whole, so they stay as it was finished.
        private const string GuardWithHouseSource = """
            CREATE OR REPLACE FUNCTION training.protect_workout_execution()
            RETURNS trigger AS $body$
            DECLARE allowed training."WorkoutExecutions";
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Workout executions cannot be deleted' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" = 'Completed' THEN
                    -- What may change: the status to Voided with the removal columns, the sequence, the audit stamps.
                    allowed := OLD;
                    allowed."Status" := NEW."Status";
                    allowed."RemovedAtUtc" := NEW."RemovedAtUtc";
                    allowed."RemovedByUserId" := NEW."RemovedByUserId";
                    allowed."MutationSequence" := NEW."MutationSequence";
                    allowed."UpdatedAtUtc" := NEW."UpdatedAtUtc";
                    allowed."UpdatedByUserId" := NEW."UpdatedByUserId";
                    IF OLD."TrainingSessionId" IS NOT NULL
                       OR NEW."Status" NOT IN ('Completed', 'Voided')
                       OR NEW."MutationSequence" <= OLD."MutationSequence"
                       OR allowed IS DISTINCT FROM NEW THEN
                        RAISE EXCEPTION 'Completed workout history is immutable' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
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
                   OR OLD."StartedOn" IS DISTINCT FROM NEW."StartedOn"
                   OR OLD."SourceRoutineId" IS DISTINCT FROM NEW."SourceRoutineId"
                   OR OLD."SourceTemplateSessionId" IS DISTINCT FROM NEW."SourceTemplateSessionId"
                   OR OLD."SourceTemplateId" IS DISTINCT FROM NEW."SourceTemplateId"
                   OR OLD."StarterFollowId" IS DISTINCT FROM NEW."StarterFollowId" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                IF OLD."OwnName" IS DISTINCT FROM NEW."OwnName"
                   AND (NEW."Status" <> 'Completed' OR OLD."TrainingSessionId" IS NOT NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own is named only as it is finished' USING ERRCODE = '55000';
                END IF;
                IF NEW."Status" = 'Discarded'
                   AND (OLD."TrainingSessionId" IS NOT NULL OR NEW."CompletedAtUtc" IS NOT NULL) THEN
                    RAISE EXCEPTION 'Only an unfinished workout of one''s own is discarded' USING ERRCODE = '55000';
                END IF;
                IF NEW."Status" = 'Voided' THEN
                    RAISE EXCEPTION 'Only a finished workout of one''s own is removed' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // T10a's guard again for Down, word for word (20261119101410_WorkoutRoutines).
        private const string GuardWithRoutines = """
            CREATE OR REPLACE FUNCTION training.protect_workout_execution()
            RETURNS trigger AS $body$
            DECLARE allowed training."WorkoutExecutions";
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Workout executions cannot be deleted' USING ERRCODE = '55000';
                END IF;
                IF OLD."Status" = 'Completed' THEN
                    -- What may change: the status to Voided with the removal columns, the sequence, the audit stamps.
                    allowed := OLD;
                    allowed."Status" := NEW."Status";
                    allowed."RemovedAtUtc" := NEW."RemovedAtUtc";
                    allowed."RemovedByUserId" := NEW."RemovedByUserId";
                    allowed."MutationSequence" := NEW."MutationSequence";
                    allowed."UpdatedAtUtc" := NEW."UpdatedAtUtc";
                    allowed."UpdatedByUserId" := NEW."UpdatedByUserId";
                    IF OLD."TrainingSessionId" IS NOT NULL
                       OR NEW."Status" NOT IN ('Completed', 'Voided')
                       OR NEW."MutationSequence" <= OLD."MutationSequence"
                       OR allowed IS DISTINCT FROM NEW THEN
                        RAISE EXCEPTION 'Completed workout history is immutable' USING ERRCODE = '55000';
                    END IF;
                    RETURN NEW;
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
                   OR OLD."StartedOn" IS DISTINCT FROM NEW."StartedOn"
                   OR OLD."SourceRoutineId" IS DISTINCT FROM NEW."SourceRoutineId" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                IF OLD."OwnName" IS DISTINCT FROM NEW."OwnName"
                   AND (NEW."Status" <> 'Completed' OR OLD."TrainingSessionId" IS NOT NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own is named only as it is finished' USING ERRCODE = '55000';
                END IF;
                IF NEW."Status" = 'Discarded'
                   AND (OLD."TrainingSessionId" IS NOT NULL OR NEW."CompletedAtUtc" IS NOT NULL) THEN
                    RAISE EXCEPTION 'Only an unfinished workout of one''s own is discarded' USING ERRCODE = '55000';
                END IF;
                IF NEW."Status" = 'Voided' THEN
                    RAISE EXCEPTION 'Only a finished workout of one''s own is removed' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // T9a's exercise guard (20261119041810_WorkoutDiscard) with CX11a2's: an exercise inserted naming a house session's
        // exercise must sit in a coach's workout, be of that workout's session and be the same lift; and it never changes.
        private const string ExerciseGuardWithSource = """
            CREATE OR REPLACE FUNCTION training.protect_workout_exercise()
            RETURNS trigger AS $body$
            DECLARE execution_status text;
            DECLARE execution_session uuid;
            DECLARE execution_source uuid;
            DECLARE execution_found boolean;
            BEGIN
                SELECT w."Status", w."TrainingSessionId", w."SourceTemplateSessionId", true
                INTO execution_status, execution_session, execution_source, execution_found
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
                IF execution_status <> 'InProgress' THEN
                    RAISE EXCEPTION 'Workout exercise history is immutable' USING ERRCODE = '55000';
                END IF;
                IF TG_OP = 'INSERT'
                   AND (execution_session IS NULL) IS DISTINCT FROM (NEW."ExercisePrescriptionId" IS NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own takes only exercises of its own, and a program''s workout only prescribed ones'
                        USING ERRCODE = '23514';
                END IF;
                IF TG_OP = 'INSERT' AND NEW."SourceTemplateExerciseId" IS NOT NULL
                   AND (execution_source IS NULL OR NOT EXISTS (
                       SELECT 1 FROM training."ProgramTemplateExercises" source
                       WHERE source."TenantId" = NEW."TenantId" AND source."Id" = NEW."SourceTemplateExerciseId"
                         AND source."TemplateSessionId" = execution_source
                         AND source."ExerciseId" = NEW."PrescribedExerciseId")) THEN
                    RAISE EXCEPTION 'A coach''s workout''s exercise names an exercise of its session, of the same lift'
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
                    OR OLD."CoachNotesSnapshot" IS DISTINCT FROM NEW."CoachNotesSnapshot"
                    OR OLD."SourceTemplateExerciseId" IS DISTINCT FROM NEW."SourceTemplateExerciseId") THEN
                    RAISE EXCEPTION 'Workout exercise prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // T9a's exercise guard again for Down, as T9a's Up made it (20261119041810_WorkoutDiscard).
        private const string ExerciseGuardBefore = """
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
                IF execution_status <> 'InProgress' THEN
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

        // A coach's workout's source at its insert: the house's alone; a session of a published version of its program; with
        // a follow, the trainee's own live follow of that version (held while this inserts, so a stop waits or wins); with
        // none, a try of the first session of week 1. Each refusal names the guard.
        private const string HouseSourceGuard = """
            CREATE OR REPLACE FUNCTION training.guard_workout_house_source()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $function$
            DECLARE session_version uuid;
            DECLARE session_week integer;
            DECLARE session_week_id uuid;
            DECLARE session_position integer;
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM tenancy."Tenants"
                    WHERE "Id" = NEW."TenantId" AND "IsHouse"
                    FOR SHARE) THEN
                    RAISE EXCEPTION 'A coach''s workout belongs to the house alone'
                        USING ERRCODE = '23514', CONSTRAINT = 'guard_workout_house_source';
                END IF;
                SELECT version."Id", week."WeekNumber", week."Id", session."Position"
                INTO session_version, session_week, session_week_id, session_position
                FROM training."ProgramTemplateSessions" session
                JOIN training."ProgramTemplateWeeks" week
                  ON week."TenantId" = session."TenantId" AND week."Id" = session."TemplateWeekId"
                JOIN training."ProgramTemplateVersions" version
                  ON version."TenantId" = week."TenantId" AND version."Id" = week."TemplateVersionId"
                WHERE session."TenantId" = NEW."TenantId" AND session."Id" = NEW."SourceTemplateSessionId"
                  AND version."TemplateId" = NEW."SourceTemplateId" AND version."IsPublished";
                IF session_version IS NULL THEN
                    RAISE EXCEPTION 'A coach''s workout names a session of a published version of its program'
                        USING ERRCODE = '23514', CONSTRAINT = 'guard_workout_house_source';
                END IF;
                IF NEW."StarterFollowId" IS NOT NULL THEN
                    IF NOT EXISTS (
                        SELECT 1 FROM training."StarterFollows" follow
                        WHERE follow."TenantId" = NEW."TenantId" AND follow."Id" = NEW."StarterFollowId"
                          AND follow."ClientProfileId" = NEW."ClientProfileId" AND follow."EndedAtUtc" IS NULL
                          AND follow."TemplateVersionId" = session_version
                        FOR SHARE) THEN
                        RAISE EXCEPTION 'A starter''s session names the trainee''s live follow of its version'
                            USING ERRCODE = '23514', CONSTRAINT = 'guard_workout_house_source';
                    END IF;
                ELSIF session_week <> 1 OR session_position <> (
                    SELECT min(other."Position") FROM training."ProgramTemplateSessions" other
                    WHERE other."TenantId" = NEW."TenantId" AND other."TemplateWeekId" = session_week_id) THEN
                    RAISE EXCEPTION 'A try names the first session of week 1'
                        USING ERRCODE = '23514', CONSTRAINT = 'guard_workout_house_source';
                END IF;
                RETURN NEW;
            END;
            $function$;

            CREATE TRIGGER "TR_WorkoutExecutions_HouseSource"
            BEFORE INSERT ON training."WorkoutExecutions"
            FOR EACH ROW WHEN (NEW."SourceTemplateSessionId" IS NOT NULL)
            EXECUTE FUNCTION training.guard_workout_house_source();
            """;
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "SourceTemplateExerciseId",
                schema: "training",
                table: "WorkoutExercisePerformances",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SourceTemplateSessionId",
                schema: "training",
                table: "WorkoutExecutions",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "StarterFollowId",
                schema: "training",
                table: "WorkoutExecutions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutExercisePerformances_TenantId_SourceTemplateExercise~",
                schema: "training",
                table: "WorkoutExercisePerformances",
                columns: new[] { "TenantId", "SourceTemplateExerciseId" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExercisePerformances_SourceIsOwn",
                schema: "training",
                table: "WorkoutExercisePerformances",
                sql: "\"SourceTemplateExerciseId\" IS NULL OR \"ExercisePrescriptionId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutExecutions_TenantId_SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "SourceTemplateId" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutExecutions_TenantId_SourceTemplateSessionId",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "SourceTemplateSessionId" });

            migrationBuilder.CreateIndex(
                name: "UX_WorkoutExecutions_OneTryPerProgram",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "ClientProfileId", "SourceTemplateId" },
                unique: true,
                filter: "\"SourceTemplateSessionId\" IS NOT NULL AND \"StarterFollowId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "UX_WorkoutExecutions_StarterSessionOnce",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "StarterFollowId", "SourceTemplateSessionId" },
                unique: true,
                filter: "\"StarterFollowId\" IS NOT NULL AND \"Status\" IN ('InProgress', 'Completed')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_HouseSource",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "(\"SourceTemplateSessionId\" IS NULL) = (\"SourceTemplateId\" IS NULL) AND (\"StarterFollowId\" IS NULL OR \"SourceTemplateSessionId\" IS NOT NULL) AND (\"SourceTemplateSessionId\" IS NULL OR (\"TrainingSessionId\" IS NULL AND \"SourceRoutineId\" IS NULL))");

            migrationBuilder.AddForeignKey(
                name: "FK_WorkoutExecutions_ProgramTemplateSessions_TenantId_SourceTe~",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "SourceTemplateSessionId" },
                principalSchema: "training",
                principalTable: "ProgramTemplateSessions",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_WorkoutExecutions_ProgramTemplates_TenantId_SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "SourceTemplateId" },
                principalSchema: "training",
                principalTable: "ProgramTemplates",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_WorkoutExecutions_StarterFollows_TenantId_StarterFollowId",
                schema: "training",
                table: "WorkoutExecutions",
                columns: new[] { "TenantId", "StarterFollowId" },
                principalSchema: "training",
                principalTable: "StarterFollows",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_WorkoutExercisePerformances_ProgramTemplateExercises_Tenant~",
                schema: "training",
                table: "WorkoutExercisePerformances",
                columns: new[] { "TenantId", "SourceTemplateExerciseId" },
                principalSchema: "training",
                principalTable: "ProgramTemplateExercises",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            // After the columns, so each guard reads the row as it now stands.
            migrationBuilder.Sql(GuardWithHouseSource);
            migrationBuilder.Sql(ExerciseGuardWithSource);
            migrationBuilder.Sql(HouseSourceGuard);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A coach's workout is a trainee's record the schema before this cannot hold: stop with a plain message while
            // any workout or exercise names a house source, instead of dropping it.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (
                           SELECT 1 FROM training."WorkoutExecutions"
                           WHERE "SourceTemplateSessionId" IS NOT NULL OR "SourceTemplateId" IS NOT NULL
                              OR "StarterFollowId" IS NOT NULL)
                       OR EXISTS (
                           SELECT 1 FROM training."WorkoutExercisePerformances" WHERE "SourceTemplateExerciseId" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some workouts were started from TB Gym''s sessions; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.Sql("""
                DROP TRIGGER IF EXISTS "TR_WorkoutExecutions_HouseSource" ON training."WorkoutExecutions";
                DROP FUNCTION IF EXISTS training.guard_workout_house_source();
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_WorkoutExecutions_ProgramTemplateSessions_TenantId_SourceTe~",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropForeignKey(
                name: "FK_WorkoutExecutions_ProgramTemplates_TenantId_SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropForeignKey(
                name: "FK_WorkoutExecutions_StarterFollows_TenantId_StarterFollowId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropForeignKey(
                name: "FK_WorkoutExercisePerformances_ProgramTemplateExercises_Tenant~",
                schema: "training",
                table: "WorkoutExercisePerformances");

            migrationBuilder.DropIndex(
                name: "IX_WorkoutExercisePerformances_TenantId_SourceTemplateExercise~",
                schema: "training",
                table: "WorkoutExercisePerformances");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExercisePerformances_SourceIsOwn",
                schema: "training",
                table: "WorkoutExercisePerformances");

            migrationBuilder.DropIndex(
                name: "IX_WorkoutExecutions_TenantId_SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropIndex(
                name: "IX_WorkoutExecutions_TenantId_SourceTemplateSessionId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropIndex(
                name: "UX_WorkoutExecutions_OneTryPerProgram",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropIndex(
                name: "UX_WorkoutExecutions_StarterSessionOnce",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_HouseSource",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "SourceTemplateExerciseId",
                schema: "training",
                table: "WorkoutExercisePerformances");

            migrationBuilder.DropColumn(
                name: "SourceTemplateId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "SourceTemplateSessionId",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "StarterFollowId",
                schema: "training",
                table: "WorkoutExecutions");

            // T10a's and T9a's guards again, made after the columns are gone so they read the rows as they stood before.
            migrationBuilder.Sql(GuardWithRoutines);
            migrationBuilder.Sql(ExerciseGuardBefore);
        }
    }
}
