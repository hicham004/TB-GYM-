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
/// The trainee fix plan's T10a (TRN-036) in the database, past the API: a running workout's routine never changes and
/// its own name changes only in the change that finishes a workout of one's own; a finished one keeps both; only a
/// workout of one's own carries either. A routine's places and sets are checked, its name is once per client, its rows
/// stay in its workspace and go with it. The migration reverts until a routine is saved or a workout named.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T10aDNamedOnlyAtTheFinish = "A workout of one's own is named only as it is finished";

    private const string T10aDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class
             WHERE oid IN (to_regclass('training."WorkoutRoutines"'), to_regclass('training."WorkoutRoutineExercises"')))
          + (SELECT count(*) FROM information_schema.columns
             WHERE table_schema = 'training' AND table_name = 'WorkoutExecutions' AND column_name IN ('OwnName', 'SourceRoutineId'))
          + (SELECT count(*) FROM pg_constraint WHERE conname = 'CK_WorkoutExecutions_OwnName')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_execution' AND prosrc LIKE '%named only as it is finished%')
        """;

    [TestMethod]
    public async Task T10aDTheGuardKeepsARoutineFromTheStartAndANameForTheFinish()
    {
        using var shapes = await N9b2DBothShapesAsync("t10a-d-guard");
        var own = shapes.Own.WorkoutExecutionId;

        // Running: the routine it came from never changes, and no change but the finish names it.
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "SourceRoutineId" = gen_random_uuid() WHERE "Id" = @id""",
            own,
            "Workout prescription snapshots are immutable");
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExecutions" SET "OwnName" = 'Leg day' WHERE "Id" = @id""",
            own,
            T10aDNamedOnlyAtTheFinish);
        await N9b2DAssertGuardRefusesAsync(
            """
            UPDATE training."WorkoutExecutions"
            SET "OwnName" = 'Leg day', "Status" = 'Discarded', "RemovedAtUtc" = now(), "RemovedByUserId" = gen_random_uuid()
            WHERE "Id" = @id
            """,
            own,
            T10aDNamedOnlyAtTheFinish);

        // A program's workout is never named, finished or not.
        await N9b2DAssertGuardRefusesAsync(
            """
            UPDATE training."WorkoutExecutions"
            SET "OwnName" = 'Leg day', "Status" = 'Completed', "CompletedAtUtc" = now(), "MutationSequence" = "MutationSequence" + 1
            WHERE "Id" = @id
            """,
            shapes.ProgramWorkoutId,
            T10aDNamedOnlyAtTheFinish);

        // The finish names a workout of one's own in the same change.
        await Phase6ExecuteAsync(
            """
            UPDATE training."WorkoutExecutions"
            SET "OwnName" = 'Leg day', "Status" = 'Completed', "CompletedAtUtc" = now(), "MutationSequence" = "MutationSequence" + 1
            WHERE "Id" = @id
            """,
            ("id", own));
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "OwnName" = 'Leg day' AND "Status" = 'Completed'""",
            own));

        // Finished: both stay as they were, removed or not.
        foreach (var change in new[]
                 {
                     "\"OwnName\" = 'Push day'",
                     "\"OwnName\" = NULL",
                     "\"SourceRoutineId\" = gen_random_uuid()",
                     "\"OwnName\" = 'Push day', \"Status\" = 'Voided', \"RemovedAtUtc\" = now(), \"RemovedByUserId\" = gen_random_uuid()",
                 })
        {
            await N9b2DAssertGuardRefusesAsync(
                $"""UPDATE training."WorkoutExecutions" SET {change}, "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
                own,
                "Completed workout history is immutable");
        }
    }

    [TestMethod]
    public async Task T10aDOnlyAWorkoutOfOnesOwnCarriesANameOrARoutineAndItsNameIsTrimmed()
    {
        using var shapes = await N9b2DBothShapesAsync("t10a-d-checks");
        foreach (var change in new[] { "r.\"OwnName\" := 'Leg day';", "r.\"SourceRoutineId\" := gen_random_uuid();" })
        {
            await N10bAssertRefusedByAsync(
                "23514",
                "CK_WorkoutExecutions_OwnName",
                N9b2DCopyWorkoutSql(shapes.ProgramWorkoutId, change));
        }

        // A name of one's own is trimmed and never empty (a check runs before the indexes a copy would also break).
        foreach (var name in new[] { " Leg day", "Leg day ", "" })
        {
            await N10bAssertRefusedByAsync(
                "23514",
                "CK_WorkoutExecutions_OwnName",
                N9b2DCopyWorkoutSql(shapes.Own.WorkoutExecutionId, $"r.\"OwnName\" := '{name}';"));
        }
    }

    [TestMethod]
    public async Task T10aDARoutinesPlacesAreCheckedItsNameIsOncePerClientAndItsRowsStayInItsWorkspace()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-d-routine", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-d-routine-dalia@example.test", address: "203.0.113.218");
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var done = await T9bFinishedOwnAsync(
            dalia.Client,
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]),
            new N9b2ALift(library.Raise.Id, [new N9b2ADone(12, 8m)]));
        var routine = await T10aSavedAsync(dalia.Client, "Leg day", done.Own!.WorkoutExecutionId);
        var id = routine.RoutineId;

        foreach (var (change, constraint) in new[]
                 {
                     ("\"SetCount\" = 0", "CK_WorkoutRoutineExercises_SetCount"),
                     ("\"SetCount\" = 21", "CK_WorkoutRoutineExercises_SetCount"),
                     ("\"Position\" = 0", "CK_WorkoutRoutineExercises_Position"),
                     ("\"Position\" = 41", "CK_WorkoutRoutineExercises_Position"),
                 })
        {
            await N10bAssertRefusedByAsync(
                "23514",
                constraint,
                $"""UPDATE training."WorkoutRoutineExercises" SET {change} WHERE "RoutineId" = @id AND "Position" = 2""",
                ("id", id));
        }

        foreach (var name in new[] { " Leg day", "" })
        {
            await N10bAssertRefusedByAsync(
                "23514",
                "CK_WorkoutRoutines_Name",
                $"""UPDATE training."WorkoutRoutines" SET "Name" = '{name}' WHERE "Id" = @id""",
                ("id", id));
        }

        // One place per position, and one name per client whatever its case.
        await N10bAssertRefusedByAsync(
            "23505",
            "IX_WorkoutRoutineExercises_TenantId_RoutineId_Position",
            """UPDATE training."WorkoutRoutineExercises" SET "Position" = 1 WHERE "RoutineId" = @id AND "Position" = 2""",
            ("id", id));
        await N10bAssertRefusedByAsync(
            "23505",
            "UX_WorkoutRoutines_OneNamePerClient",
            """
            INSERT INTO training."WorkoutRoutines" ("Id", "TenantId", "ClientProfileId", "Name", "NormalizedName", "MutationSequence")
            SELECT gen_random_uuid(), "TenantId", "ClientProfileId", 'leg DAY', 'LEG DAY', 0 FROM training."WorkoutRoutines" WHERE "Id" = @id
            """,
            ("id", id));

        // A place written into another workspace names neither this routine nor this library's exercise.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t10a-d-routine-zeina@example.test", "Zeina Rahme", "T10a Routine Gym");
        var refused = await A7RefusedAsync(
            $"""
            INSERT INTO training."WorkoutRoutineExercises" ("Id", "TenantId", "RoutineId", "Position", "ExerciseId", "SetCount")
            VALUES (gen_random_uuid(), '{zeinaSpace}', '{id}', 3, '{library.Squat.Id}', 1)
            """);
        Assert.AreEqual("23503", refused.SqlState, refused.MessageText);

        // A routine is a template: deleted outright, its places with it.
        await Phase6ExecuteAsync("""DELETE FROM training."WorkoutRoutines" WHERE "Id" = @id""", ("id", id));
        Assert.AreEqual(0L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutineExercises" WHERE "RoutineId" = @id""",
            id));
    }

    /// <summary>
    /// The migration: reverted while no routine is saved and no workout named, the tables, the columns, the check and
    /// the guard's new words go and T9b's guard is back; applied again, they return; once a routine is saved, the
    /// revert refuses.
    /// </summary>
    [TestMethod]
    public async Task T10aDTheMigrationRevertsUntilARoutineIsSaved()
    {
        using var shapes = await N9b2DBothShapesAsync("t10a-d-migration");
        var client = shapes.Trainee.Client;
        await N9a1SettingAsync(shapes.House.Admin, T10aSetting, "3");
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutRoutines", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_WorkoutRemoveAndCorrect", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();
        Assert.AreEqual((6L, 7L, 6L), (await A7ScalarAsync(T10aDSchemaSql), await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));

        // Reverted: T9b's guard and checks; the API is not asked.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual((0L, 7L, 6L), (await A7ScalarAsync(T10aDSchemaSql), await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
        await migrator.MigrateAsync(migration);
        Assert.AreEqual((6L, 7L, 6L), (await A7ScalarAsync(T10aDSchemaSql), await A7ScalarAsync(T9bDSchemaSql), await A7ScalarAsync(T9aDSchemaSql)));
        await migrator.MigrateAsync();

        // A routine saved from a finished workout left unnamed: the revert refuses, and nothing is lost.
        var own = shapes.Own;
        var page = await T9bReadAsync(client, own.WorkoutExecutionId);
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, page.Own!.Version));
        var routine = await T10aSavedAsync(client, "Leg day", own.WorkoutExecutionId);
        Assert.AreEqual(0L, await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "OwnName" IS NOT NULL"""));
        await T10aDAssertRevertRefusedAsync(migrator, previous);
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutines" WHERE "Id" = @id""",
            routine.RoutineId));
        Assert.AreEqual((6L, 7L), (await A7ScalarAsync(T10aDSchemaSql), await A7ScalarAsync(T9bDSchemaSql)));
    }

    /// <summary>A workout named at its finish, with no routine ever saved, refuses the revert on its own.</summary>
    [TestMethod]
    public async Task T10aDTheMigrationRevertRefusesANamedWorkoutWithNoRoutine()
    {
        using var shapes = await N9b2DBothShapesAsync("t10a-d-migration-named");
        var client = shapes.Trainee.Client;
        var own = shapes.Own;
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(client, own.WorkoutExecutionId, own.Version, "Leg day"));
        Assert.AreEqual(0L, await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutRoutines" """));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutRoutines", StringComparison.Ordinal));
        await T10aDAssertRevertRefusedAsync(
            context.Database.GetInfrastructure().GetRequiredService<IMigrator>(),
            migrations[Array.IndexOf(migrations, migration) - 1]);
        Assert.AreEqual("Leg day", (await T9bReadAsync(client, own.WorkoutExecutionId)).Own!.Name);
        Assert.AreEqual(6L, await A7ScalarAsync(T10aDSchemaSql));
    }

    /// <summary>Asserts the revert to <paramref name="previous"/> refuses with "roll forward", then applies every migration again.</summary>
    private static async Task T10aDAssertRevertRefusedAsync(IMigrator migrator, string previous)
    {
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refusal = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"The revert failed for another reason: {thrown}");
        Assert.AreEqual(
            ("55000", "Some routines were saved or workouts named; roll forward instead of reverting this migration."),
            (refusal.SqlState, refusal.MessageText));
        await migrator.MigrateAsync();
    }
}
