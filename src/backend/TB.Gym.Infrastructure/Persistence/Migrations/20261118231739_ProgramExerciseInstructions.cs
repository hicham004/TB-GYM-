using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// T7 (TRN-012): a program keeps how to do each of its exercises, prescribed or an approved swap, copied from the
    /// library once per program and exercise. Rows are append-only, so the first copy wins and a later library edit never
    /// reaches an assigned program; an exercise with no instructions keeps a row with none. Programs running or still to
    /// come (stored Planned, ending after today in their own calendar) are backfilled with the library's words as they are
    /// now, which no client has seen before; a finished, stopped or ended program gets none, and shows none. Down refuses
    /// while a copy exists that Up would not rebuild as it is (ADR 0040: a rollback is a forward fix).
    /// </summary>
    public partial class ProgramExerciseInstructions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ProgramExerciseInstructions",
                schema: "training",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    MesocycleId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExerciseId = table.Column<Guid>(type: "uuid", nullable: false),
                    Text = table.Column<string>(type: "character varying(8000)", maxLength: 8000, nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProgramExerciseInstructions", x => x.Id);
                    table.UniqueConstraint("AK_ProgramExerciseInstructions_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_ProgramExerciseInstructions_Text", "\"Text\" IS NULL OR length(btrim(\"Text\")) > 0");
                    table.ForeignKey(
                        name: "FK_ProgramExerciseInstructions_Exercises_TenantId_ExerciseId",
                        columns: x => new { x.TenantId, x.ExerciseId },
                        principalSchema: "exercise_library",
                        principalTable: "Exercises",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ProgramExerciseInstructions_Mesocycles_TenantId_MesocycleId",
                        columns: x => new { x.TenantId, x.MesocycleId },
                        principalSchema: "training",
                        principalTable: "Mesocycles",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProgramExerciseInstructions_TenantId_ExerciseId",
                schema: "training",
                table: "ProgramExerciseInstructions",
                columns: new[] { "TenantId", "ExerciseId" });

            migrationBuilder.CreateIndex(
                name: "IX_ProgramExerciseInstructions_TenantId_MesocycleId_ExerciseId",
                schema: "training",
                table: "ProgramExerciseInstructions",
                columns: new[] { "TenantId", "MesocycleId", "ExerciseId" },
                unique: true);

            migrationBuilder.Sql(
                """
                INSERT INTO training."ProgramExerciseInstructions" ("Id", "TenantId", "MesocycleId", "ExerciseId", "Text")
                SELECT uuidv7(), lift."TenantId", lift."MesocycleId", lift."ExerciseId", exercise."Instructions"
                FROM (
                    SELECT prescription."TenantId", week."MesocycleId", prescription."ExerciseId"
                    FROM training."ExercisePrescriptions" prescription
                    JOIN training."Sessions" training_session
                        ON training_session."TenantId" = prescription."TenantId" AND training_session."Id" = prescription."TrainingSessionId"
                    JOIN training."MesocycleWeeks" week
                        ON week."TenantId" = training_session."TenantId" AND week."Id" = training_session."MesocycleWeekId"
                    UNION
                    SELECT alternative."TenantId", week."MesocycleId", alternative."ExerciseId"
                    FROM training."ExercisePrescriptionAlternatives" alternative
                    JOIN training."ExercisePrescriptions" prescription
                        ON prescription."TenantId" = alternative."TenantId"
                       AND prescription."Id" = alternative."ExercisePrescriptionId"
                    JOIN training."Sessions" training_session
                        ON training_session."TenantId" = prescription."TenantId" AND training_session."Id" = prescription."TrainingSessionId"
                    JOIN training."MesocycleWeeks" week
                        ON week."TenantId" = training_session."TenantId" AND week."Id" = training_session."MesocycleWeekId"
                ) lift
                JOIN training."Mesocycles" mesocycle
                    ON mesocycle."TenantId" = lift."TenantId" AND mesocycle."Id" = lift."MesocycleId"
                JOIN exercise_library."Exercises" exercise
                    ON exercise."TenantId" = lift."TenantId" AND exercise."Id" = lift."ExerciseId"
                WHERE mesocycle."Status" = 'Planned'
                  AND mesocycle."EndDateExclusive" > (now() AT TIME ZONE mesocycle."TimeZoneId")::date;
                """);

            // A program's copy is a fact about what a client was given: never rewritten, never deleted.
            migrationBuilder.Sql(
                """
                CREATE TRIGGER "TR_ProgramExerciseInstructions_AppendOnly"
                BEFORE UPDATE OR DELETE ON training."ProgramExerciseInstructions"
                FOR EACH ROW EXECUTE FUNCTION platform.reject_append_only_mutation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A copy is history kept append-only, so going back is a forward fix (ADR 0036, ADR 0040). Up rebuilds only
            // running and coming programs, from the library as it reads then: stop with a plain message while any copy
            // exists that it would not rebuild as it is (a program finished, stopped or ended, a lift no longer in its
            // program, or words the library has changed since), instead of losing it or letting a later edit in.
            migrationBuilder.Sql(
                """
                DO $migration$
                BEGIN
                    IF EXISTS (
                        SELECT 1
                        FROM training."ProgramExerciseInstructions" kept
                        JOIN training."Mesocycles" mesocycle
                            ON mesocycle."TenantId" = kept."TenantId" AND mesocycle."Id" = kept."MesocycleId"
                        JOIN exercise_library."Exercises" exercise
                            ON exercise."TenantId" = kept."TenantId" AND exercise."Id" = kept."ExerciseId"
                        WHERE mesocycle."Status" <> 'Planned'
                           OR mesocycle."EndDateExclusive" <= (now() AT TIME ZONE mesocycle."TimeZoneId")::date
                           OR kept."Text" IS DISTINCT FROM exercise."Instructions"
                           OR NOT EXISTS (
                               SELECT 1
                               FROM training."MesocycleWeeks" week
                               JOIN training."Sessions" training_session
                                   ON training_session."TenantId" = week."TenantId"
                                  AND training_session."MesocycleWeekId" = week."Id"
                               JOIN training."ExercisePrescriptions" prescription
                                   ON prescription."TenantId" = training_session."TenantId"
                                  AND prescription."TrainingSessionId" = training_session."Id"
                               LEFT JOIN training."ExercisePrescriptionAlternatives" alternative
                                   ON alternative."TenantId" = prescription."TenantId"
                                  AND alternative."ExercisePrescriptionId" = prescription."Id"
                               WHERE week."TenantId" = kept."TenantId"
                                 AND week."MesocycleId" = kept."MesocycleId"
                                 AND kept."ExerciseId" IN (prescription."ExerciseId", alternative."ExerciseId")))
                    THEN
                        RAISE EXCEPTION 'Programs keep how to do their exercises as they were given; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;
                """);

            migrationBuilder.Sql(
                """
                DROP TRIGGER IF EXISTS "TR_ProgramExerciseInstructions_AppendOnly" ON training."ProgramExerciseInstructions";
                """);

            migrationBuilder.DropTable(
                name: "ProgramExerciseInstructions",
                schema: "training");
        }
    }
}
