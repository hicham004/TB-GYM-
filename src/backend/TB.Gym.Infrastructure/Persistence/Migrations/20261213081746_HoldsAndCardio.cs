using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's CX36a2 (TRN-055, STR-025, ADR 0049): a set of a workout of one's own may hold a time. A
    /// workout's exercise keeps the way it was added with (<c>"LoggedAs"</c>, reps on every existing row and on every
    /// program's and coach's workout's exercise); a set holds <c>"ActualDurationSeconds"</c>, a hold's seconds or cardio's
    /// whole minutes, never beside reps and never on a prescribed set; a correction keeps the old time. The exercise guard
    /// freezes the way; the set guard reads it to refuse a time on reps, a time outside its way's limits and a weight or an
    /// effort on cardio, and lets a correction change the time with the four values, keeping each way's value; the
    /// correction trigger watches the time too. Every column is added with a constant default or none, so no row is
    /// rewritten and no trigger runs. Down refuses once a set holds a time, an exercise logs otherwise than reps or a
    /// correction keeps a time.
    /// </summary>
    public partial class HoldsAndCardio : Migration
    {
        private const string CorrectionTrigger = "TR_WorkoutSetPerformances_RecordCorrection";

        // CX11a2's exercise guard (20261204173054_CoachWorkouts) with CX36a2's: the way an exercise is logged never changes.
        private const string ExerciseGuardWithLogging = """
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
                    OR OLD."SourceTemplateExerciseId" IS DISTINCT FROM NEW."SourceTemplateExerciseId"
                    OR OLD."LoggedAs" IS DISTINCT FROM NEW."LoggedAs") THEN
                    RAISE EXCEPTION 'Workout exercise prescription snapshots are immutable' USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $body$ LANGUAGE plpgsql;
            """;

        // CX11a2's exercise guard again for Down, word for word (20261204173054_CoachWorkouts).
        private const string ExerciseGuardBefore = """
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

        // T9b's correction (20261119063452_WorkoutRemoveAndCorrect) with CX36a2's: the time changes with the four values, and
        // a corrected set keeps its way's value: reps or a weight, else its time.
        private const string CorrectionBranchWithTime = """
                IF TG_OP = 'UPDATE' AND execution_status = 'Completed' AND execution_session IS NULL AND OLD."IsCompleted" THEN
                    allowed := OLD;
                    allowed."ActualRepetitions" := NEW."ActualRepetitions";
                    allowed."ActualLoad" := NEW."ActualLoad";
                    allowed."ActualLoadUnit" := NEW."ActualLoadUnit";
                    allowed."ActualRpe" := NEW."ActualRpe";
                    allowed."ActualDurationSeconds" := NEW."ActualDurationSeconds";
                    allowed."UpdatedAtUtc" := NEW."UpdatedAtUtc";
                    allowed."UpdatedByUserId" := NEW."UpdatedByUserId";
                    is_correction := allowed IS NOT DISTINCT FROM NEW;
                END IF;
                IF is_correction AND exercise_logged_as = 'Reps'
                   AND NEW."ActualRepetitions" IS NULL AND NEW."ActualLoad" IS NULL THEN
                    RAISE EXCEPTION 'A logged set of one''s own holds reps or a weight' USING ERRCODE = '23514';
                END IF;
                IF is_correction AND exercise_logged_as <> 'Reps' AND NEW."ActualDurationSeconds" IS NULL THEN
                    RAISE EXCEPTION 'A logged hold or cardio set of one''s own holds its time' USING ERRCODE = '23514';
                END IF;
            """;

        // T9b's correction again for Down, word for word.
        private const string CorrectionBranchBefore = """
                IF TG_OP = 'UPDATE' AND execution_status = 'Completed' AND execution_session IS NULL AND OLD."IsCompleted" THEN
                    allowed := OLD;
                    allowed."ActualRepetitions" := NEW."ActualRepetitions";
                    allowed."ActualLoad" := NEW."ActualLoad";
                    allowed."ActualLoadUnit" := NEW."ActualLoadUnit";
                    allowed."ActualRpe" := NEW."ActualRpe";
                    allowed."UpdatedAtUtc" := NEW."UpdatedAtUtc";
                    allowed."UpdatedByUserId" := NEW."UpdatedByUserId";
                    is_correction := allowed IS NOT DISTINCT FROM NEW;
                END IF;
                IF is_correction AND NEW."ActualRepetitions" IS NULL AND NEW."ActualLoad" IS NULL THEN
                    RAISE EXCEPTION 'A logged set of one''s own holds reps or a weight' USING ERRCODE = '23514';
                END IF;
            """;

        // CX36a2's checks by the exercise's way (TRN-055), on every insert and update the guard lets through: a time only on
        // a hold or cardio, a hold up to 3,600 seconds, cardio in whole minutes from 1 (the check bounds both at 36,000),
        // cardio alone, and no reps on a hold or cardio with no time (with one, the check refuses them).
        private const string TimeByWay = """
                IF exercise_logged_as = 'Reps' AND NEW."ActualDurationSeconds" IS NOT NULL THEN
                    RAISE EXCEPTION 'A set logged in reps holds no time' USING ERRCODE = '23514';
                END IF;
                IF exercise_logged_as = 'Seconds' AND NEW."ActualDurationSeconds" > 3600 THEN
                    RAISE EXCEPTION 'A hold lasts 1 second to 60 minutes' USING ERRCODE = '23514';
                END IF;
                IF exercise_logged_as = 'Minutes'
                   AND (NEW."ActualDurationSeconds" < 60 OR NEW."ActualDurationSeconds" % 60 <> 0) THEN
                    RAISE EXCEPTION 'Cardio lasts 1 to 600 whole minutes' USING ERRCODE = '23514';
                END IF;
                IF exercise_logged_as = 'Minutes'
                   AND (NEW."ActualRepetitions" IS NOT NULL OR NEW."ActualLoad" IS NOT NULL OR NEW."ActualRpe" IS NOT NULL) THEN
                    RAISE EXCEPTION 'Cardio holds its minutes alone' USING ERRCODE = '23514';
                END IF;
                IF exercise_logged_as = 'Seconds'
                   AND NEW."ActualRepetitions" IS NOT NULL AND NEW."ActualDurationSeconds" IS NULL THEN
                    RAISE EXCEPTION 'A hold holds no reps' USING ERRCODE = '23514';
                END IF;
            """;

        // T9b's correction trigger with CX36a2's: it watches the time too and keeps the old one.
        private const string CorrectionWithTime = $$"""
            CREATE OR REPLACE FUNCTION training.record_workout_set_correction()
            RETURNS trigger AS $body$
            DECLARE execution_id uuid;
            BEGIN
                SELECT w."Id" INTO execution_id
                FROM training."WorkoutExercisePerformances" e
                JOIN training."WorkoutExecutions" w
                  ON w."TenantId" = e."TenantId" AND w."Id" = e."WorkoutExecutionId"
                WHERE e."TenantId" = NEW."TenantId"
                  AND e."Id" = NEW."WorkoutExercisePerformanceId"
                  AND w."Status" = 'Completed'
                  AND w."TrainingSessionId" IS NULL;
                IF FOUND THEN
                    INSERT INTO training."WorkoutSetCorrections"
                        ("Id", "TenantId", "WorkoutExecutionId", "WorkoutSetPerformanceId",
                         "PreviousRepetitions", "PreviousLoad", "PreviousLoadUnit", "PreviousRpe", "PreviousDurationSeconds",
                         "CorrectedAtUtc", "CorrectedByUserId", "CreatedByUserId", "UpdatedByUserId")
                    VALUES (
                        uuidv7(), NEW."TenantId", execution_id, NEW."Id",
                        OLD."ActualRepetitions", OLD."ActualLoad", OLD."ActualLoadUnit", OLD."ActualRpe", OLD."ActualDurationSeconds",
                        CASE WHEN NEW."UpdatedAtUtc" IS DISTINCT FROM OLD."UpdatedAtUtc" THEN NEW."UpdatedAtUtc" ELSE now() END,
                        NEW."UpdatedByUserId", NEW."UpdatedByUserId", NEW."UpdatedByUserId");
                END IF;
                RETURN NULL;
            END;
            $body$ LANGUAGE plpgsql;
            DROP TRIGGER "{{CorrectionTrigger}}" ON training."WorkoutSetPerformances";
            CREATE TRIGGER "{{CorrectionTrigger}}"
            AFTER UPDATE OF "ActualRepetitions", "ActualLoad", "ActualLoadUnit", "ActualRpe", "ActualDurationSeconds" ON training."WorkoutSetPerformances"
            FOR EACH ROW
            WHEN (OLD."ActualRepetitions" IS DISTINCT FROM NEW."ActualRepetitions"
               OR OLD."ActualLoad" IS DISTINCT FROM NEW."ActualLoad"
               OR OLD."ActualLoadUnit" IS DISTINCT FROM NEW."ActualLoadUnit"
               OR OLD."ActualRpe" IS DISTINCT FROM NEW."ActualRpe"
               OR OLD."ActualDurationSeconds" IS DISTINCT FROM NEW."ActualDurationSeconds")
            EXECUTE FUNCTION training.record_workout_set_correction();
            """;

        // T9b's correction trigger again for Down, word for word.
        private const string CorrectionBefore = $$"""
            CREATE OR REPLACE FUNCTION training.record_workout_set_correction()
            RETURNS trigger AS $body$
            DECLARE execution_id uuid;
            BEGIN
                SELECT w."Id" INTO execution_id
                FROM training."WorkoutExercisePerformances" e
                JOIN training."WorkoutExecutions" w
                  ON w."TenantId" = e."TenantId" AND w."Id" = e."WorkoutExecutionId"
                WHERE e."TenantId" = NEW."TenantId"
                  AND e."Id" = NEW."WorkoutExercisePerformanceId"
                  AND w."Status" = 'Completed'
                  AND w."TrainingSessionId" IS NULL;
                IF FOUND THEN
                    INSERT INTO training."WorkoutSetCorrections"
                        ("Id", "TenantId", "WorkoutExecutionId", "WorkoutSetPerformanceId",
                         "PreviousRepetitions", "PreviousLoad", "PreviousLoadUnit", "PreviousRpe",
                         "CorrectedAtUtc", "CorrectedByUserId", "CreatedByUserId", "UpdatedByUserId")
                    VALUES (
                        uuidv7(), NEW."TenantId", execution_id, NEW."Id",
                        OLD."ActualRepetitions", OLD."ActualLoad", OLD."ActualLoadUnit", OLD."ActualRpe",
                        CASE WHEN NEW."UpdatedAtUtc" IS DISTINCT FROM OLD."UpdatedAtUtc" THEN NEW."UpdatedAtUtc" ELSE now() END,
                        NEW."UpdatedByUserId", NEW."UpdatedByUserId", NEW."UpdatedByUserId");
                END IF;
                RETURN NULL;
            END;
            $body$ LANGUAGE plpgsql;
            DROP TRIGGER "{{CorrectionTrigger}}" ON training."WorkoutSetPerformances";
            CREATE TRIGGER "{{CorrectionTrigger}}"
            AFTER UPDATE OF "ActualRepetitions", "ActualLoad", "ActualLoadUnit", "ActualRpe" ON training."WorkoutSetPerformances"
            FOR EACH ROW
            WHEN (OLD."ActualRepetitions" IS DISTINCT FROM NEW."ActualRepetitions"
               OR OLD."ActualLoad" IS DISTINCT FROM NEW."ActualLoad"
               OR OLD."ActualLoadUnit" IS DISTINCT FROM NEW."ActualLoadUnit"
               OR OLD."ActualRpe" IS DISTINCT FROM NEW."ActualRpe")
            EXECUTE FUNCTION training.record_workout_set_correction();
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ActualDurationSeconds",
                schema: "training",
                table: "WorkoutSetPerformances",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "PreviousDurationSeconds",
                schema: "training",
                table: "WorkoutSetCorrections",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LoggedAs",
                schema: "training",
                table: "WorkoutExercisePerformances",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Reps");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutSetPerformances_ActualDuration",
                schema: "training",
                table: "WorkoutSetPerformances",
                sql: "\"ActualDurationSeconds\" IS NULL OR (\"ActualDurationSeconds\" >= 1 AND \"ActualDurationSeconds\" <= 36000 AND \"SetPrescriptionId\" IS NULL AND \"ActualRepetitions\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExercisePerformances_LoggedAs",
                schema: "training",
                table: "WorkoutExercisePerformances",
                sql: "\"LoggedAs\" IN ('Reps', 'Seconds', 'Minutes') AND (\"LoggedAs\" = 'Reps' OR (\"ExercisePrescriptionId\" IS NULL AND \"SourceTemplateExerciseId\" IS NULL))");

            migrationBuilder.Sql(ExerciseGuardWithLogging);
            migrationBuilder.Sql(SetGuard(withTime: true));
            migrationBuilder.Sql(CorrectionWithTime);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The code before this migration cannot read a time, and a correction's old time lives only in the column this
            // would drop.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."WorkoutSetPerformances" WHERE "ActualDurationSeconds" IS NOT NULL)
                       OR EXISTS (SELECT 1 FROM training."WorkoutExercisePerformances" WHERE "LoggedAs" <> 'Reps')
                       OR EXISTS (SELECT 1 FROM training."WorkoutSetCorrections" WHERE "PreviousDurationSeconds" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some sets hold a time; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);
            migrationBuilder.Sql(CorrectionBefore);
            migrationBuilder.Sql(SetGuard(withTime: false));
            migrationBuilder.Sql(ExerciseGuardBefore);

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutSetPerformances_ActualDuration",
                schema: "training",
                table: "WorkoutSetPerformances");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExercisePerformances_LoggedAs",
                schema: "training",
                table: "WorkoutExercisePerformances");

            migrationBuilder.DropColumn(
                name: "ActualDurationSeconds",
                schema: "training",
                table: "WorkoutSetPerformances");

            migrationBuilder.DropColumn(
                name: "PreviousDurationSeconds",
                schema: "training",
                table: "WorkoutSetCorrections");

            migrationBuilder.DropColumn(
                name: "LoggedAs",
                schema: "training",
                table: "WorkoutExercisePerformances");
        }

        // T9b's set guard (20261119063452_WorkoutRemoveAndCorrect, with its correction) and, with withTime, CX36a2's: the
        // exercise's way read with its status, the time corrected with the four values, and the checks by way.
        private static string SetGuard(bool withTime) => $$"""
            CREATE OR REPLACE FUNCTION training.protect_workout_set()
            RETURNS trigger AS $body$
            DECLARE execution_status text;
            DECLARE execution_session uuid;
            DECLARE exercise_prescription uuid;
            {{(withTime ? "DECLARE exercise_logged_as text;" : string.Empty)}}
            DECLARE exercise_found boolean;
            DECLARE allowed training."WorkoutSetPerformances";
            DECLARE is_correction boolean := false;
            BEGIN
                SELECT w."Status", w."TrainingSessionId", e."ExercisePrescriptionId", {{(withTime ? "e.\"LoggedAs\", " : string.Empty)}}true
                INTO execution_status, execution_session, exercise_prescription, {{(withTime ? "exercise_logged_as, " : string.Empty)}}exercise_found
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
            {{(withTime ? CorrectionBranchWithTime : CorrectionBranchBefore)}}
                IF NOT is_correction AND execution_status <> 'InProgress' THEN
                    RAISE EXCEPTION 'Workout set history is immutable' USING ERRCODE = '55000';
                END IF;
                IF TG_OP = 'INSERT'
                   AND (exercise_prescription IS NULL) IS DISTINCT FROM (NEW."SetPrescriptionId" IS NULL) THEN
                    RAISE EXCEPTION 'A workout of one''s own takes only sets of its own, and a program''s workout only prescribed ones'
                        USING ERRCODE = '23514';
                END IF;
            {{(withTime ? TimeByWay : string.Empty)}}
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
