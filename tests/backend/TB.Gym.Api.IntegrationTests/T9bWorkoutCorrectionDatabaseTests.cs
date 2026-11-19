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
/// The trainee fix plan's T9b (ADR 0042) in the database, past the API: only a finished workout of one's own becomes
/// <c>Voided</c>, keeping when it was finished, and is then frozen with its children; only the four actual values of a
/// logged set of one change once it is finished, and the set's trigger writes the old ones into an append-only table;
/// a program's workout takes neither; the migration reverts until a workout is removed or a set corrected.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T9bDOwnFinishedWords = "Completed workout history is immutable";

    private const string T9bDVoidSql = """
        UPDATE training."WorkoutExecutions"
        SET "Status" = 'Voided', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1
        WHERE "Id" = @id
        """;

    private const string T9bDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class WHERE oid = to_regclass('training."WorkoutSetCorrections"'))
          + (SELECT count(*) FROM pg_trigger WHERE tgname IN ('TR_WorkoutSetPerformances_RecordCorrection', 'TR_WorkoutSetCorrections_AppendOnly'))
          + (SELECT count(*) FROM pg_proc WHERE proname = 'record_workout_set_correction')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_execution' AND prosrc LIKE '%Only a finished workout of one''''s own is removed%')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_set' AND prosrc LIKE '%is_correction := allowed IS NOT DISTINCT FROM NEW%')
          + (SELECT count(*) FROM pg_constraint WHERE conname = 'CK_WorkoutExecutions_Status' AND pg_get_constraintdef(oid) LIKE '%Voided%')
        """;

    [TestMethod]
    public async Task T9bDOnlyAFinishedWorkoutOfOnesOwnIsRemovedAndThenFrozenWithItsChildren()
    {
        using var shapes = await N9b2DBothShapesAsync("t9b-d-removed");
        var client = shapes.Trainee.Client;
        var own = shapes.Own;
        var id = own.WorkoutExecutionId;
        var squat = own.Exercises[0];

        // Running, a workout of one's own is discarded, never removed.
        await N9b2DAssertGuardRefusesAsync(T9bDVoidSql, id, "Only a finished workout of one's own is removed");

        // Finished, a program's workout takes no change at all, the sequence's alone included.
        var programVersion = (await N9b2ATodayAsync(client)).Workouts.Single().ExecutionVersion!.Value;
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, shapes.ProgramWorkoutId, programVersion));
        await N9b2DAssertGuardRefusesAsync(T9bDVoidSql, shapes.ProgramWorkoutId, T9bDOwnFinishedWords);
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            shapes.ProgramWorkoutId,
            T9bDOwnFinishedWords);

        // Finished, a workout of one's own: only Voided with its removal columns and a moved sequence, or the sequence alone.
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, own.Version));
        foreach (var change in new[]
                 {
                     """SET "Status" = 'Voided', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1, "CompletedAtUtc" = NULL""",
                     """SET "Status" = 'Voided', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1, "StartedOn" = "StartedOn" + 1""",
                     """SET "Status" = 'Voided', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid()""",
                     """SET "Status" = 'Discarded', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1""",
                     """SET "Status" = 'InProgress', "MutationSequence" = "MutationSequence" + 1, "CompletedAtUtc" = NULL""",
                     """SET "UpdatedAtUtc" = now()""",
                     """SET "SessionNameSnapshot" = 'Leg day', "MutationSequence" = "MutationSequence" + 1""",
                     """SET "CreatedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1""",
                 })
        {
            await N9b2DAssertGuardRefusesAsync($"""UPDATE training."WorkoutExecutions" {change} WHERE "Id" = @id""", id, T9bDOwnFinishedWords);
        }

        // Voided past the guard, its removal columns are the checks': set exactly when it is out.
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            """UPDATE training."WorkoutExecutions" SET "Status" = 'Voided', "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            ("id", id));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            """UPDATE training."WorkoutExecutions" SET "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid(), "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            ("id", id));
        // A row written whole, past the guard that has no insert branch: a removed program's workout, or one never finished.
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            N9b2DCopyWorkoutSql(
                shapes.ProgramWorkoutId,
                """r."Status" := 'Voided'; r."RemovedAtUtc" := now(); r."RemovedByUserId" := gen_random_uuid();"""));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutExecutions_Removal",
            N9b2DCopyWorkoutSql(
                id,
                """r."Status" := 'Voided'; r."RemovedAtUtc" := now(); r."RemovedByUserId" := gen_random_uuid(); r."CompletedAtUtc" := NULL;"""));

        // The two shapes it takes: the sequence alone (a set's correction), then Voided, when it was finished kept.
        await Phase6ExecuteAsync("""UPDATE training."WorkoutExecutions" SET "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""", ("id", id));
        await Phase6ExecuteAsync(T9bDVoidSql, ("id", id));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, id));

        // Removed, it is frozen: never back, never changed, never deleted, nor its exercises, sets or notes.
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "Status" = 'Completed', "RemovedAtUtc" = NULL, "RemovedByUserId" = NULL WHERE "Id" = @id""",
            id,
            T9aDRemovedWords);
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            id,
            T9aDRemovedWords);
        await N9b2DAssertGuardRefusesAsync(N9b2DDeleteWorkoutSql, id, "Workout executions cannot be deleted");
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExercisePerformances" SET "ActualExerciseName" = 'Front Squat' WHERE "Id" = @id""",
            squat.PerformanceId,
            "Workout exercise history is immutable");
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 5, "ActualLoad" = 80, "ActualLoadUnit" = 'Kilogram' WHERE "Id" = @id""",
            squat.Sets[0].PerformanceId,
            "Workout set history is immutable");
        await N9b2DAssertGuardRefusesAsync(N9b2DDeleteSetSql, squat.Sets[0].PerformanceId, "Workout set history is immutable");
        var note = await N9a1RefusedBySqlAsync(
            """
            INSERT INTO training."WorkoutNotes" ("Id", "TenantId", "WorkoutExecutionId", "AuthorUserId", "AuthorRole", "Text")
            SELECT gen_random_uuid(), "TenantId", "Id", @user, 'Client', 'Too late.' FROM training."WorkoutExecutions" WHERE "Id" = @id
            """,
            ("id", id),
            ("user", shapes.Trainee.UserId));
        Assert.AreEqual(("55000", "A removed workout takes no note"), (note.SqlState, note.MessageText));
        Assert.AreEqual((2L, 3L), await N9b2DRowsOfAsync(id));
        await AssertStatusAsync(await client.GetAsync($"{N9b2AWorkoutsUrl}/{id}"), HttpStatusCode.NotFound);
    }

    [TestMethod]
    public async Task T9bDOnlyTheFourActualsOfALoggedSetChangeOnAFinishedWorkoutOfOnesOwnAndTheOldOnesAreKept()
    {
        using var shapes = await N9b2DBothShapesAsync("t9b-d-correct");
        var client = shapes.Trainee.Client;
        var own = shapes.Own;
        var logged = own.Exercises[0].Sets[0].PerformanceId;
        var unlogged = own.Exercises[0].Sets[1].PerformanceId;

        // The program's set logged and finished; the workout of one's own with its first squat set logged and finished.
        var programVersion = (await N9b2ATodayAsync(client)).Workouts.Single().ExecutionVersion!.Value;
        var programSave = await A3LogAsync(client, shapes.ProgramWorkoutId, shapes.ProgramSetId, 5, 80m, 8m, programVersion);
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, shapes.ProgramWorkoutId, programSave.ExecutionVersion));
        var save = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, own.WorkoutExecutionId, logged, 5, 100m, 8m, own.Version));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, save.ExecutionVersion));

        // Anything but the four actual values, or a set never ticked, or a program's set, or a deletion: refused.
        foreach (var (sql, setId) in new[]
                 {
                     ("""UPDATE training."WorkoutSetPerformances" SET "IsCompleted" = false WHERE "Id" = @id""", logged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ClientNote" = 'Was heavy.' WHERE "Id" = @id""", logged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 6, "Position" = 9 WHERE "Id" = @id""", logged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 6, "CreatedByUserId" = gen_random_uuid() WHERE "Id" = @id""", logged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 6, "SetPrescriptionId" = gen_random_uuid() WHERE "Id" = @id""", logged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 5, "ActualLoad" = 60, "ActualLoadUnit" = 'Kilogram' WHERE "Id" = @id""", unlogged),
                     ("""UPDATE training."WorkoutSetPerformances" SET "ActualLoad" = 85 WHERE "Id" = @id""", shapes.ProgramSetId),
                     (N9b2DDeleteSetSql, logged),
                 })
        {
            await N9b2DAssertGuardRefusesAsync(sql, setId, "Workout set history is immutable");
        }

        var copied = await N9a1RefusedBySqlAsync(N6aCopySql("WorkoutSetPerformances", logged, 10, string.Empty));
        Assert.AreEqual(("55000", "Workout set history is immutable"), (copied.SqlState, copied.MessageText));

        // A correction keeps reps or a weight (T5a), and the set's limits hold as for any save.
        var emptied = await N9a1RefusedBySqlAsync(
            """UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = NULL, "ActualLoad" = NULL, "ActualLoadUnit" = NULL WHERE "Id" = @id""",
            ("id", logged));
        Assert.AreEqual(("23514", "A logged set of one's own holds reps or a weight"), (emptied.SqlState, emptied.MessageText));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutSetPerformances_ActualReps",
            """UPDATE training."WorkoutSetPerformances" SET "ActualRepetitions" = 201 WHERE "Id" = @id""",
            ("id", logged));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutSetPerformances_ActualLoadHasUnit",
            """UPDATE training."WorkoutSetPerformances" SET "ActualLoadUnit" = NULL WHERE "Id" = @id""",
            ("id", logged));
        await N10bAssertRefusedByAsync(
            "23514",
            "CK_WorkoutSetPerformances_ActualRpe",
            """UPDATE training."WorkoutSetPerformances" SET "ActualRpe" = 7.3 WHERE "Id" = @id""",
            ("id", logged));
        Assert.HasCount(0, await T9bCorrectionsAsync(logged));

        // The four values and the update stamps change; the trigger keeps the old ones, with who (the set's stamp) and when
        // (its new update stamp, set earlier than the clock here so the second correction, stamped now, sorts after it).
        await Phase6ExecuteAsync(
            """
            UPDATE training."WorkoutSetPerformances"
            SET "ActualRepetitions" = 6, "ActualLoad" = 80, "ActualLoadUnit" = 'Kilogram', "ActualRpe" = 7.5,
                "UpdatedAtUtc" = TIMESTAMPTZ '2026-01-01 10:00:00+00'
            WHERE "Id" = @id
            """,
            ("id", logged));
        CollectionAssert.AreEqual(
            new[] { $"5 100.000 Kilogram 8.0 {shapes.Trainee.UserId} 2026-01-01T10:00:00.0000000+00:00" },
            await T9bCorrectionsAsync(logged));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                $"""
                SELECT count(*) FROM training."WorkoutSetCorrections"
                WHERE "WorkoutSetPerformanceId" = @id AND "TenantId" = '{shapes.House.TenantId}' AND "WorkoutExecutionId" = '{own.WorkoutExecutionId}'
                """,
                logged));

        // Numbers that already stand (80 is 80.000) write nothing; the effort alone is a correction of its own.
        await Phase6ExecuteAsync(
            """UPDATE training."WorkoutSetPerformances" SET "ActualLoad" = 80.000, "ActualRepetitions" = 6 WHERE "Id" = @id""",
            ("id", logged));
        Assert.HasCount(1, await T9bCorrectionsAsync(logged));
        await Phase6ExecuteAsync("""UPDATE training."WorkoutSetPerformances" SET "ActualRpe" = NULL WHERE "Id" = @id""", ("id", logged));
        var corrections = await T9bCorrectionsAsync(logged);
        Assert.HasCount(2, corrections);
        StringAssert.StartsWith(corrections[1], "6 80.000 Kilogram 7.5 ");

        // The corrections are append-only.
        foreach (var sql in new[]
                 {
                     """UPDATE training."WorkoutSetCorrections" SET "PreviousLoad" = 100 WHERE "WorkoutSetPerformanceId" = @id""",
                     """DELETE FROM training."WorkoutSetCorrections" WHERE "WorkoutSetPerformanceId" = @id""",
                 })
        {
            await N9b2DAssertGuardRefusesAsync(sql, logged, "WorkoutSetCorrections is append-only");
        }

        // A running workout's sets change as they always did, and no correction is written for them.
        var running = await N9b2ABuildAsync(client, new N9b2ALift(own.Exercises[0].ExerciseId, [new N9b2ADone(5, 60m)]));
        var runningSet = running.Exercises[0].Sets[0].PerformanceId;
        await Phase6ExecuteAsync("""UPDATE training."WorkoutSetPerformances" SET "ActualLoad" = 65 WHERE "Id" = @id""", ("id", runningSet));
        Assert.HasCount(0, await T9bCorrectionsAsync(runningSet));
        Assert.AreEqual(((int?)6, (decimal?)80m, (string?)"Kilogram", (decimal?)null, true, (string?)null), await T5aSetAsync(logged));
    }

    /// <summary>
    /// The migration: reverted while nothing is removed or corrected, the table, its triggers, the new guard words and
    /// the Voided status go and T9a's guards are back; applied again, they return; once a workout is removed, or a set
    /// corrected, the revert refuses.
    /// </summary>
    [TestMethod]
    public async Task T9bDTheMigrationRevertsUntilAWorkoutIsRemovedOrASetCorrected()
    {
        using var shapes = await N9b2DBothShapesAsync("t9b-d-migration");
        var client = shapes.Trainee.Client;
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutRemoveAndCorrect", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_WorkoutDiscard", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();
        Assert.AreEqual((7L, 6L), (await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));

        // Reverted: T9a's guards and checks; the API is not asked.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual((0L, 6L), (await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
        await migrator.MigrateAsync(migration);
        Assert.AreEqual((7L, 6L), (await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
        await migrator.MigrateAsync();

        // A set corrected (past the API, on a finished workout of one's own): the revert refuses.
        var own = shapes.Own;
        var setId = own.Exercises[0].Sets[0].PerformanceId;
        var page = await T9bReadAsync(client, own.WorkoutExecutionId);
        var save = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, own.WorkoutExecutionId, setId, 5, 800m, null, page.Own!.Version));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, save.ExecutionVersion));
        var finished = await T9bReadAsync(client, own.WorkoutExecutionId);
        await N9b2AOkAsync<ClientWorkoutDetailResult>(T9bCorrectAsync(client, own.WorkoutExecutionId, setId, 5, 80m, finished.Own!.Version));
        await T9bDAssertRevertRefusedAsync(migrator, previous);

        // A workout removed too: still refused, and nothing is lost.
        var corrected = await T9bReadAsync(client, own.WorkoutExecutionId);
        await AssertStatusAsync(await T9bRemoveAsync(client, own.WorkoutExecutionId, corrected.Own!.Version), HttpStatusCode.NoContent);
        await T9bDAssertRevertRefusedAsync(migrator, previous);
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, own.WorkoutExecutionId));
        Assert.HasCount(1, await T9bCorrectionsAsync(setId));
        Assert.AreEqual((7L, 6L), (await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
    }

    /// <summary>A workout removed, with no set ever corrected, refuses the revert on its own.</summary>
    [TestMethod]
    public async Task T9bDTheMigrationRevertRefusesARemovedWorkoutWithNoCorrection()
    {
        using var shapes = await N9b2DBothShapesAsync("t9b-d-migration-removed");
        var client = shapes.Trainee.Client;
        var own = shapes.Own;
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, own.Version));
        var finished = await T9bReadAsync(client, own.WorkoutExecutionId);
        await AssertStatusAsync(await T9bRemoveAsync(client, own.WorkoutExecutionId, finished.Own!.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(0L, await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutSetCorrections" """));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutRemoveAndCorrect", StringComparison.Ordinal));
        await T9bDAssertRevertRefusedAsync(
            context.Database.GetInfrastructure().GetRequiredService<IMigrator>(),
            migrations[Array.IndexOf(migrations, migration) - 1]);
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, own.WorkoutExecutionId));
        Assert.AreEqual((7L, 6L), (await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
    }

    /// <summary>Asserts the revert to <paramref name="previous"/> refuses with "roll forward", then applies every migration again.</summary>
    private static async Task T9bDAssertRevertRefusedAsync(IMigrator migrator, string previous)
    {
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refusal = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"The revert failed for another reason: {thrown}");
        Assert.AreEqual(
            ("55000", "Some workouts were removed or corrected; roll forward instead of reverting this migration."),
            (refusal.SqlState, refusal.MessageText));
        await migrator.MigrateAsync();
    }
}
