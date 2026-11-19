using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T9a (ADR 0042) at the database: only an unfinished workout of one's own becomes
/// <c>Discarded</c>, with who and when, and a discarded one is frozen, its exercises, sets and notes with it; the checks
/// refuse every other shape a crafted row could take; and the migration reverts cleanly until a workout is discarded,
/// then refuses. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T9aDDiscardSql = """
        UPDATE training."WorkoutExecutions"
        SET "Status" = 'Discarded', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid()
        WHERE "Id" = @id
        """;

    private const string T9aDRemovedWords = "Removed workout history is immutable";

    private const string T9aDOnlyOwnWords = "Only an unfinished workout of one's own is discarded";

    private const string T9aDColumnsSql = """
        SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'training' AND table_name = 'WorkoutExecutions' AND column_name IN ('RemovedAtUtc', 'RemovedByUserId')
        """;

    private const string T9aDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_constraint WHERE conname IN ('CK_WorkoutExecutions_Status', 'CK_WorkoutExecutions_Removal'))
          + (SELECT count(*) FROM pg_trigger WHERE tgname = 'TR_WorkoutNotes_NotOnRemovedWorkout')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_execution' AND prosrc LIKE '%Removed workout history is immutable%')
          + (SELECT count(*) FROM pg_proc WHERE proname IN ('protect_workout_exercise', 'protect_workout_set')
                 AND prosrc LIKE '%execution_status <> ''InProgress'' THEN%')
        """;

    [TestMethod]
    public async Task T9aDADiscardedWorkoutIsFrozenWithItsExercisesSetsAndNotes()
    {
        using var shapes = await N9b2DBothShapesAsync("t9a-d-frozen");
        var own = shapes.Own;
        var squat = own.Exercises[0];
        var set = squat.Sets[0];
        await AssertStatusAsync(await T9aDiscardAsync(shapes.Trainee.Client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);

        // The workout row: never back, never changed, never deleted.
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "Status" = 'InProgress', "RemovedAtUtc" = NULL, "RemovedByUserId" = NULL WHERE "Id" = @id""",
            own.WorkoutExecutionId,
            T9aDRemovedWords);
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            own.WorkoutExecutionId,
            T9aDRemovedWords);
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "RemovedAtUtc" = "RemovedAtUtc" + INTERVAL '1 day' WHERE "Id" = @id""",
            own.WorkoutExecutionId,
            T9aDRemovedWords);
        await N9b2DAssertGuardRefusesAsync(N9b2DDeleteWorkoutSql, own.WorkoutExecutionId, "Workout executions cannot be deleted");

        // Its exercises and sets: no change, no new row, no row gone.
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExercisePerformances" SET "ActualExerciseName" = 'Front Squat' WHERE "Id" = @id""",
            squat.PerformanceId,
            "Workout exercise history is immutable");
        await N9b2DAssertGuardRefusesAsync(N9b2DDeleteExerciseSql, squat.PerformanceId, "Workout exercise history is immutable");
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 5, "ClientNote" = 'Late.' WHERE "Id" = @id""",
            set.PerformanceId,
            "Workout set history is immutable");
        await N9b2DAssertGuardRefusesAsync(N9b2DDeleteSetSql, set.PerformanceId, "Workout set history is immutable");
        var copiedSet = await N9a1RefusedBySqlAsync(N6aCopySql("WorkoutSetPerformances", set.PerformanceId, 10, string.Empty));
        Assert.AreEqual(("55000", "Workout set history is immutable"), (copiedSet.SqlState, copiedSet.MessageText));
        var copiedExercise = await N9a1RefusedBySqlAsync(N6aCopySql("WorkoutExercisePerformances", squat.PerformanceId, 10, string.Empty));
        Assert.AreEqual(("55000", "Workout exercise history is immutable"), (copiedExercise.SqlState, copiedExercise.MessageText));

        // And no note.
        var note = await N9a1RefusedBySqlAsync(
            """
            INSERT INTO training."WorkoutNotes" ("Id", "TenantId", "WorkoutExecutionId", "AuthorUserId", "AuthorRole", "Text")
            SELECT gen_random_uuid(), "TenantId", "Id", @user, 'Client', 'Too late.' FROM training."WorkoutExecutions" WHERE "Id" = @id
            """,
            ("id", own.WorkoutExecutionId),
            ("user", shapes.Trainee.UserId));
        Assert.AreEqual(("55000", "A removed workout takes no note"), (note.SqlState, note.MessageText));
        Assert.AreEqual((2L, 3L), await N9b2DRowsOfAsync(own.WorkoutExecutionId));

        // The program's workout, running beside it, still takes every change it took before.
        await Phase6ExecuteAsync(
            """UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 5 WHERE "Id" = @id""",
            ("id", shapes.ProgramSetId));
        await Phase6ExecuteAsync(
            """
            INSERT INTO training."WorkoutNotes" ("Id", "TenantId", "WorkoutExecutionId", "AuthorUserId", "AuthorRole", "Text")
            SELECT gen_random_uuid(), "TenantId", "Id", @user, 'Client', 'Still open.' FROM training."WorkoutExecutions" WHERE "Id" = @id
            """,
            ("id", shapes.ProgramWorkoutId),
            ("user", shapes.Trainee.UserId));
    }

    [TestMethod]
    public async Task T9aDOnlyAnUnfinishedWorkoutOfOnesOwnBecomesDiscarded()
    {
        var today = N9b1FStartAtMidday();
        using var shapes = await N9b2DBothShapesAsync("t9a-d-shape");
        var own = shapes.Own;
        using var program = await N9b2DProgramWorkoutAsync("t9a-d-shape-program", today);

        // A program's workout, in the house or a coach's space: the guard refuses it, whatever the columns say.
        await N9b2DAssertGuardRefusesAsync(T9aDDiscardSql, shapes.ProgramWorkoutId, T9aDOnlyOwnWords);
        await N9b2DAssertGuardRefusesAsync(T9aDDiscardSql, program.WorkoutId, T9aDOnlyOwnWords);

        // A workout of one's own: never with its removal half stamped, never stamped while still running, never after
        // a finish, and only with a status the table knows.
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            """UPDATE training."WorkoutExecutions" SET "Status" = 'Discarded' WHERE "Id" = @id""",
            ("id", own.WorkoutExecutionId));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            """UPDATE training."WorkoutExecutions" SET "Status" = 'Discarded', "RemovedAtUtc" = now() WHERE "Id" = @id""",
            ("id", own.WorkoutExecutionId));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            """UPDATE training."WorkoutExecutions" SET "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid() WHERE "Id" = @id""",
            ("id", own.WorkoutExecutionId));
        await N9b2DAssertGuardRefusesAsync(
            """
            UPDATE training."WorkoutExecutions"
            SET "Status" = 'Discarded', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "CompletedAtUtc" = now()
            WHERE "Id" = @id
            """,
            own.WorkoutExecutionId,
            T9aDOnlyOwnWords);
        // A status no workout takes: the check (T9b made Voided one, for a finished workout of one's own alone).
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Status",
            """UPDATE training."WorkoutExecutions" SET "Status" = 'Abandoned' WHERE "Id" = @id""",
            ("id", own.WorkoutExecutionId));

        // A row written whole as a discarded program's workout, past the guard that has no insert branch: the check.
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            N9b2DCopyWorkoutSql(
                program.WorkoutId,
                """r."Status" := 'Discarded'; r."RemovedAtUtc" := now(); r."RemovedByUserId" := gen_random_uuid();"""));

        // The one shape it takes: the next start is then free, as the partial index no longer holds the old one.
        await Phase6ExecuteAsync(T9aDDiscardSql, ("id", own.WorkoutExecutionId));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, own.WorkoutExecutionId));
        await AssertStatusAsync(await N9b2AStartAsync(shapes.Trainee.Client), HttpStatusCode.OK);

        // Finished, a workout of one's own is history.
        var next = await N9b2ACarryOnAsync(shapes.Trainee.Client);
        await AssertStatusAsync(await N9b2AFinishAsync(shapes.Trainee.Client, next.WorkoutExecutionId, next.Version), HttpStatusCode.OK);
        await N9b2DAssertGuardRefusesAsync(T9aDDiscardSql, next.WorkoutExecutionId, "Completed workout history is immutable");
    }

    /// <summary>
    /// The migration: reverted while nothing is discarded, the columns, checks, note guard and new guard words go and
    /// the earlier guards are back; applied again, they return; once a workout is discarded, the revert refuses.
    /// </summary>
    [TestMethod]
    public async Task T9aDTheMigrationRevertsUntilAWorkoutIsDiscarded()
    {
        using var shapes = await N9b2DBothShapesAsync("t9a-d-migration");
        var client = shapes.Trainee.Client;
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutDiscard", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_WorkoutDayStartedOn", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();
        Assert.AreEqual((2L, 6L), (await A7ScalarAsync(T9aDColumnsSql), await A7ScalarAsync(T9aDSchemaSql)));

        // Reverted: T8's guard and N9b2's child guards, which freeze a finished workout alone; the API is not asked.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual((0L, 0L), (await A7ScalarAsync(T9aDColumnsSql), await A7ScalarAsync(T9aDSchemaSql)));
        Assert.AreEqual(
            (1L, 2L, 0L),
            (await A7ScalarAsync("""SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_execution' AND prosrc LIKE '%"StartedOn"%'"""),
                await A7ScalarAsync(
                    """
                    SELECT count(*) FROM pg_proc WHERE proname IN ('protect_workout_exercise', 'protect_workout_set')
                    AND prosrc LIKE '%IF execution_status = ''Completed'' THEN%' AND prosrc LIKE '%23514%' AND prosrc LIKE '%RETURN OLD%'
                    """),
                await A7ScalarAsync("""SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_note'""")));
        await migrator.MigrateAsync(migration);
        Assert.AreEqual((2L, 6L), (await A7ScalarAsync(T9aDColumnsSql), await A7ScalarAsync(T9aDSchemaSql)));
        await migrator.MigrateAsync();

        // Once a workout is discarded (its version read again: the migrations rewrote every row), the revert refuses.
        var own = await N9b2ACarryOnAsync(client);
        await AssertStatusAsync(await T9aDiscardAsync(client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refusal = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"The revert failed for another reason: {thrown}");
        Assert.AreEqual(
            ("55000", "Some workouts were discarded; roll forward instead of reverting this migration."),
            (refusal.SqlState, refusal.MessageText));
        await migrator.MigrateAsync();
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, own.WorkoutExecutionId));
        Assert.AreEqual((2L, 6L), (await A7ScalarAsync(T9aDColumnsSql), await A7ScalarAsync(T9aDSchemaSql)));
        Assert.IsNull((await N9b2ATodayAsync(client)).OwnWorkout);
    }
}
