using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The trainee fix plan's T10a (TRN-036, decision D9): a client of the house saves a finished workout of their own as
    /// a routine to start again. Two tenant-owned tables hold the routines and their exercises; a workout of one's own
    /// gains its own name (<c>OwnName</c>, its routine's or the one given by the change that finishes it) and the
    /// routine it was started from (<c>SourceRoutineId</c>, a plain id, since a routine is deleted outright). The history
    /// trigger keeps the routine's id from its start and lets the name change only as the workout is finished; a
    /// finished workout's whole row was already frozen. Down refuses once a routine is saved or a workout named, since
    /// both are what a person typed and the schema before it cannot hold them.
    /// </summary>
    public partial class WorkoutRoutines : Migration
    {
        // T9b's guard with T10a's: a running workout's routine never changes, and its own name changes only in the
        // change that finishes a workout of one's own. A finished workout's row is compared whole, so both stay as they
        // were finished.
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

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "OwnName",
                schema: "training",
                table: "WorkoutExecutions",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SourceRoutineId",
                schema: "training",
                table: "WorkoutExecutions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "WorkoutRoutines",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientProfileId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    MutationSequence = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkoutRoutines", x => x.Id);
                    table.UniqueConstraint("AK_WorkoutRoutines_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_WorkoutRoutines_MutationSequence", "\"MutationSequence\" >= 0");
                    table.CheckConstraint("CK_WorkoutRoutines_Name", "char_length(\"Name\") BETWEEN 1 AND 60 AND \"Name\" = btrim(\"Name\") AND \"NormalizedName\" <> ''");
                    table.ForeignKey(
                        name: "FK_WorkoutRoutines_ClientProfiles_TenantId_ClientProfileId",
                        columns: x => new { x.TenantId, x.ClientProfileId },
                        principalSchema: "clients",
                        principalTable: "ClientProfiles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "WorkoutRoutineExercises",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RoutineId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    ExerciseId = table.Column<Guid>(type: "uuid", nullable: false),
                    SetCount = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkoutRoutineExercises", x => x.Id);
                    table.UniqueConstraint("AK_WorkoutRoutineExercises_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_WorkoutRoutineExercises_Position", "\"Position\" BETWEEN 1 AND 40");
                    table.CheckConstraint("CK_WorkoutRoutineExercises_SetCount", "\"SetCount\" BETWEEN 1 AND 20");
                    table.ForeignKey(
                        name: "FK_WorkoutRoutineExercises_Exercises_TenantId_ExerciseId",
                        columns: x => new { x.TenantId, x.ExerciseId },
                        principalSchema: "exercise_library",
                        principalTable: "Exercises",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WorkoutRoutineExercises_WorkoutRoutines_TenantId_RoutineId",
                        columns: x => new { x.TenantId, x.RoutineId },
                        principalSchema: "training",
                        principalTable: "WorkoutRoutines",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_WorkoutExecutions_OwnName",
                schema: "training",
                table: "WorkoutExecutions",
                sql: "(\"TrainingSessionId\" IS NULL OR (\"OwnName\" IS NULL AND \"SourceRoutineId\" IS NULL)) AND (\"OwnName\" IS NULL OR (char_length(\"OwnName\") BETWEEN 1 AND 60 AND \"OwnName\" = btrim(\"OwnName\")))");

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutRoutineExercises_TenantId_ExerciseId",
                schema: "training",
                table: "WorkoutRoutineExercises",
                columns: new[] { "TenantId", "ExerciseId" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutRoutineExercises_TenantId_RoutineId_Position",
                schema: "training",
                table: "WorkoutRoutineExercises",
                columns: new[] { "TenantId", "RoutineId", "Position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_WorkoutRoutines_OneNamePerClient",
                schema: "training",
                table: "WorkoutRoutines",
                columns: new[] { "TenantId", "ClientProfileId", "NormalizedName" },
                unique: true);

            // After the columns, so the guard reads the row as it now stands.
            migrationBuilder.Sql(GuardWithRoutines);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (SELECT 1 FROM training."WorkoutRoutines")
                       OR EXISTS (
                           SELECT 1 FROM training."WorkoutExecutions"
                           WHERE "OwnName" IS NOT NULL OR "SourceRoutineId" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some routines were saved or workouts named; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.DropTable(
                name: "WorkoutRoutineExercises",
                schema: "training");

            migrationBuilder.DropTable(
                name: "WorkoutRoutines",
                schema: "training");

            migrationBuilder.DropCheckConstraint(
                name: "CK_WorkoutExecutions_OwnName",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "OwnName",
                schema: "training",
                table: "WorkoutExecutions");

            migrationBuilder.DropColumn(
                name: "SourceRoutineId",
                schema: "training",
                table: "WorkoutExecutions");

            // T9b's guard again, made after the columns are gone so it reads the row as it stood before.
            migrationBuilder.Sql(GuardWithRemoval);
        }
    }
}
