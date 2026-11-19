using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's T9b (ADR 0042, decision D5): a client removes a finished workout of their own, or corrects
    /// a logged set of one. A removed workout becomes <c>Voided</c> with who and when, its rows kept and when it was
    /// finished too; a correction changes a logged set's four actual values, and the set's trigger keeps the old ones,
    /// with who and when, in the append-only <c>training."WorkoutSetCorrections"</c>. A program's workout stays frozen.
    /// Down refuses once a workout is removed or a set corrected, since the code before it cannot read a removed workout
    /// and the old numbers live only in the table it would drop.
    /// </summary>
    public partial class WorkoutRemoveAndCorrect : Migration
    {
        private const string CorrectionTrigger = "TR_WorkoutSetPerformances_RecordCorrection";

        private const string CorrectionsAppendOnlyTrigger = "TR_WorkoutSetCorrections_AppendOnly";

        // T9a's guard with T9b's: a finished workout of one's own is removed (Voided, with who and when), or its sequence
        // moves with a set's correction, and nothing else about it changes; a program's finished workout never changes.
        private const string GuardWithRemoval = """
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
                   OR OLD."StartedOn" IS DISTINCT FROM NEW."StartedOn" THEN
                    RAISE EXCEPTION 'Workout prescription snapshots are immutable' USING ERRCODE = '55000';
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

        // T9a's guard (20261119041810_WorkoutDiscard), as it stood before this migration.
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

        // The set's trigger keeps the old numbers of every correction (ADR 0042): only after the set guard let it through,
        // so only on a finished workout of one's own, and only when a number really changed. Who and when are the set's
        // own update stamps, which every save writes.
        private const string RecordCorrection = $$"""
            CREATE FUNCTION training.record_workout_set_correction()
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
            CREATE TRIGGER "{{CorrectionTrigger}}"
            AFTER UPDATE OF "ActualRepetitions", "ActualLoad", "ActualLoadUnit", "ActualRpe" ON training."WorkoutSetPerformances"
            FOR EACH ROW
            WHEN (OLD."ActualRepetitions" IS DISTINCT FROM NEW."ActualRepetitions"
               OR OLD."ActualLoad" IS DISTINCT FROM NEW."ActualLoad"
               OR OLD."ActualLoadUnit" IS DISTINCT FROM NEW."ActualLoadUnit"
               OR OLD."ActualRpe" IS DISTINCT FROM NEW."ActualRpe")
            EXECUTE FUNCTION training.record_workout_set_correction();
            CREATE TRIGGER "{{CorrectionsAppendOnlyTrigger}}"
            BEFORE UPDATE OR DELETE ON training."WorkoutSetCorrections"
            FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Removal",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Status",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.CreateTable(
                name: "WorkoutSetCorrections",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkoutExecutionId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkoutSetPerformanceId = table.Column<Guid>(type: "uuid", nullable: false),
                    PreviousRepetitions = table.Column<int>(type: "integer", nullable: true),
                    PreviousLoad = table.Column<decimal>(type: "numeric(8,3)", precision: 8, scale: 3, nullable: true),
                    PreviousLoadUnit = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    PreviousRpe = table.Column<decimal>(type: "numeric(3,1)", precision: 3, scale: 1, nullable: true),
                    CorrectedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CorrectedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkoutSetCorrections", x => x.Id);
                    table.UniqueConstraint("AK_WorkoutSetCorrections_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_WorkoutSetCorrections_WorkoutExecutions_TenantId_WorkoutExe~",
                        columns: x => new { x.TenantId, x.WorkoutExecutionId },
                        principalSchema: "training",
                        principalTable: "WorkoutExecutions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WorkoutSetCorrections_WorkoutSetPerformances_TenantId_Worko~",
                        columns: x => new { x.TenantId, x.WorkoutSetPerformanceId },
                        principalSchema: "training",
                        principalTable: "WorkoutSetPerformances",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_Removal",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "(\"Status\" IN ('Discarded', 'Voided')) = (\"RemovedAtUtc\" IS NOT NULL) AND (\"RemovedAtUtc\" IS NULL) = (\"RemovedByUserId\" IS NULL) AND (\"RemovedAtUtc\" IS NULL OR \"TrainingSessionId\" IS NULL) AND (\"Status\" <> 'Discarded' OR \"CompletedAtUtc\" IS NULL) AND (\"Status\" <> 'Voided' OR \"CompletedAtUtc\" IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_Status",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "\"Status\" IN ('InProgress', 'Completed', 'Discarded', 'Voided')");

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutSetCorrections_TenantId_WorkoutExecutionId",
                schema: "training",
                table: "WorkoutSetCorrections",
                columns: new[] { "TenantId", "WorkoutExecutionId" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutSetCorrections_TenantId_WorkoutSetPerformanceId_Corr~",
                schema: "training",
                table: "WorkoutSetCorrections",
                columns: new[] { "TenantId", "WorkoutSetPerformanceId", "CorrectedAtUtc" });

            migrationBuilder.Sql(GuardWithRemoval);
            migrationBuilder.Sql(SetGuard(corrected: true));
            migrationBuilder.Sql(RecordCorrection);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The code before this migration cannot read a removed workout, and the old numbers of a correction live only
            // in the table this would drop.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."WorkoutExecutions" WHERE "Status" = 'Voided')
                       OR EXISTS (SELECT 1 FROM training."WorkoutSetCorrections") THEN
                        RAISE EXCEPTION 'Some workouts were removed or corrected; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);
            migrationBuilder.Sql($"""
                DROP TRIGGER "{CorrectionTrigger}" ON training."WorkoutSetPerformances";
                DROP FUNCTION training.record_workout_set_correction();
                """);
            migrationBuilder.Sql(GuardWithDiscard);
            migrationBuilder.Sql(SetGuard(corrected: false));

            // The table goes with its append-only trigger.
            migrationBuilder.DropTable(
                name: "WorkoutSetCorrections",
                schema: "training");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Removal",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_Status",
                schema: "training",
                table: "WorkoutExecutions");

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
        }

        // T9a's set guard (20261119041810_WorkoutDiscard), and with corrected, T9b's: a logged set of a finished workout of
        // one's own changes its four actual values (and its update stamps) and nothing else, and keeps reps or a weight.
        private static string SetGuard(bool corrected) => $$"""
            CREATE OR REPLACE FUNCTION training.protect_workout_set()
            RETURNS trigger AS $body$
            DECLARE execution_status text;
            DECLARE execution_session uuid;
            DECLARE exercise_prescription uuid;
            DECLARE exercise_found boolean;
            DECLARE allowed training."WorkoutSetPerformances";
            DECLARE is_correction boolean := false;
            BEGIN
                SELECT w."Status", w."TrainingSessionId", e."ExercisePrescriptionId", true
                INTO execution_status, execution_session, exercise_prescription, exercise_found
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
            {{(corrected ? CorrectionBranch : string.Empty)}}
                IF NOT is_correction AND execution_status <> 'InProgress' THEN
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

        // T9b's correction (ADR 0042): a set ticked done, on a finished workout of one's own, whose row changes only in its
        // four actual values and update stamps, and still holds reps or a weight (T5a's rule).
        private const string CorrectionBranch = """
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
    }
}
