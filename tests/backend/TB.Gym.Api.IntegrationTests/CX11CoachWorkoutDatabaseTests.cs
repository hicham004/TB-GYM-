using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX11a2 at the database (TRN-038), with crafted SQL copying a real workout's row: the check ties
/// a coach's workout's session and program together, a follow only with them, and none on a program's workout or one
/// from a routine; the guard at insert keeps the row in the house, its session a published version's of its program, a
/// follow the trainee's own live follow of that version, and a try Day A of week 1; a session is held once a follow while
/// running or finished and a try once a program whatever its status; the source columns never change, nor a workout
/// exercise's; an exercise names one of its own session, of the same lift; and the migration, which reverts while no
/// workout names a house source and then refuses. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    /// <summary>A copy of the workout <c>@id</c> under the changes <c>@changes</c> (a JSON object, its new id included).</summary>
    private const string CX11a2DCopySql =
        """
        INSERT INTO training."WorkoutExecutions"
        SELECT (jsonb_populate_record(NULL::training."WorkoutExecutions", to_jsonb(workout) || @changes::jsonb)).*
        FROM training."WorkoutExecutions" workout
        WHERE workout."Id" = @id
        """;

    /// <summary>A copy of the workout exercise <c>@id</c> under the changes <c>@changes</c>.</summary>
    private const string CX11a2DCopyExerciseSql =
        """
        INSERT INTO training."WorkoutExercisePerformances"
        SELECT (jsonb_populate_record(NULL::training."WorkoutExercisePerformances", to_jsonb(exercise) || @changes::jsonb)).*
        FROM training."WorkoutExercisePerformances" exercise
        WHERE exercise."Id" = @id
        """;

    private const string CX11a2DNotFollowed = "A starter's session names the trainee's live follow of its version";

    private const string CX11a2DNotOfItsSession = "A coach's workout's exercise names an exercise of its session, of the same lift";

    [TestMethod]
    public async Task CX11a2DTheCheckAndTheGuardTakeOnlyAHouseSessionOfAPublishedVersionByItsFollowOrATryOfDayA()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("d-insert");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a2-d-insert-talia@example.test", "Talia", "Wexford", address: "198.51.100.211");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a2-d-insert-jad@example.test", "Jad", "Saliba", address: "198.51.100.212");
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a2-d-insert-zeina@example.test", "Zeina Aoun", "CX11a2 Insert Gym");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var jadFollow = await CX11aFollowedAsync(jad.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);
        var plain = await CX11a2SessionsAsync(setup.Plain.Id);
        var running = await CX11a2StartedAsync(talia.Client, starter[0]);
        var id = running.WorkoutExecutionId;
        var before = await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutExecutions" """);
        var discarded = $"\"Status\": \"Discarded\", \"RemovedAtUtc\": \"2026-12-04T10:00:00+00:00\", \"RemovedByUserId\": \"{talia.UserId}\"";

        // An unpublished version of the starter holding a copy of its Day A, as a draft would.
        var draftSession = Guid.NewGuid();
        await Phase6ExecuteAsync(
            """
            INSERT INTO training."ProgramTemplateVersions"
            SELECT (jsonb_populate_record(
                NULL::training."ProgramTemplateVersions",
                to_jsonb(version) || jsonb_build_object('Id', @draft, 'VersionNumber', version."VersionNumber" + 100, 'IsPublished', false))).*
            FROM training."ProgramTemplateVersions" version
            WHERE version."Id" = @version;
            INSERT INTO training."ProgramTemplateWeeks"
            SELECT (jsonb_populate_record(NULL::training."ProgramTemplateWeeks", to_jsonb(week) || jsonb_build_object('Id', @week, 'TemplateVersionId', @draft))).*
            FROM training."ProgramTemplateWeeks" week
            WHERE week."Id" = (SELECT "TemplateWeekId" FROM training."ProgramTemplateSessions" WHERE "Id" = @session);
            INSERT INTO training."ProgramTemplateSessions"
            SELECT (jsonb_populate_record(NULL::training."ProgramTemplateSessions", to_jsonb(session) || jsonb_build_object('Id', @draftSession, 'TemplateWeekId', @week))).*
            FROM training."ProgramTemplateSessions" session
            WHERE session."Id" = @session
            """,
            ("draft", Guid.NewGuid()),
            ("version", setup.Starter.Id),
            ("week", Guid.NewGuid()),
            ("draftSession", draftSession),
            ("session", starter[0]));

        async Task<PostgresException> CopyRefusedAsync(string changes) =>
            await CX11aDRefusedAsync(CX11a2DCopySql, ("id", id), ("changes", CX11a2DChanges(changes)));

        // The check (where the guard lets the row through or is not asked): a session and its program together, a follow
        // only with them, and none on a program's workout or one started from a routine. Checks are judged by name, so
        // the program's workout's is this one's before CK_WorkoutExecutions_ProgramOrOwn's.
        foreach (var changes in new[]
        {
            "\"SourceTemplateSessionId\": null, \"StarterFollowId\": null",
            "\"SourceTemplateSessionId\": null, \"SourceTemplateId\": null",
            $"\"SourceRoutineId\": \"{Guid.NewGuid()}\"",
            $"\"TrainingSessionId\": \"{Guid.NewGuid()}\"",
        })
        {
            var refused = await CopyRefusedAsync(changes);
            Assert.AreEqual(("23514", (string?)"CK_WorkoutExecutions_HouseSource"), (refused.SqlState, refused.ConstraintName), changes);
        }

        // The guard, each refusal in its words and naming it: a coach's space; a session of another program or none; another
        // trainee's follow, a follow of another version; a try of a session other than Day A of week 1; a session of an unpublished version. A session without its
        // program never reaches the check: the guard finds no such session first.
        foreach (var (words, changes) in new[]
        {
            ("A coach's workout names a session of a published version of its program", "\"SourceTemplateId\": null"),
            ("A coach's workout belongs to the house alone", $"\"TenantId\": \"{outside}\""),
            ("A coach's workout names a session of a published version of its program", $"\"SourceTemplateSessionId\": \"{plain[0]}\""),
            ("A coach's workout names a session of a published version of its program", $"\"SourceTemplateSessionId\": \"{Guid.NewGuid()}\""),
            ("A coach's workout names a session of a published version of its program", $"\"SourceTemplateSessionId\": \"{draftSession}\""),
            (CX11a2DNotFollowed, $"\"StarterFollowId\": \"{jadFollow.FollowId}\""),
            (CX11a2DNotFollowed, $"\"SourceTemplateSessionId\": \"{plain[0]}\", \"SourceTemplateId\": \"{setup.Plain.TemplateId}\""),
            ("A try names the first session of week 1", $"\"SourceTemplateSessionId\": \"{plain[1]}\", \"SourceTemplateId\": \"{setup.Plain.TemplateId}\", \"StarterFollowId\": null"),
            ("A try names the first session of week 1", $"\"SourceTemplateSessionId\": \"{plain[2]}\", \"SourceTemplateId\": \"{setup.Plain.TemplateId}\", \"StarterFollowId\": null"),
        })
        {
            var refused = await CopyRefusedAsync(changes);
            Assert.AreEqual(("23514", words, (string?)DatabaseConstraintNames.WorkoutHouseSourceGuard), (refused.SqlState, refused.MessageText, refused.ConstraintName), changes);
        }

        Assert.AreEqual(before, await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutExecutions" """), "Nothing was kept.");

        // A session of a follow is held once while running or finished: a finished copy is refused by its index, a
        // discarded one is kept.
        var finished = await CopyRefusedAsync("\"Status\": \"Completed\", \"CompletedAtUtc\": \"2099-01-01T00:00:00+00:00\"");
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneStarterSessionWorkout), (finished.SqlState, finished.ConstraintName));
        await Phase6ExecuteAsync(CX11a2DCopySql, ("id", id), ("changes", CX11a2DChanges(discarded)));

        // A try is held once a program, whatever its status: the first, discarded, is kept; a second, discarded too, is not.
        var tryChanges = $"\"SourceTemplateSessionId\": \"{plain[0]}\", \"SourceTemplateId\": \"{setup.Plain.TemplateId}\", \"StarterFollowId\": null, {discarded}";
        await Phase6ExecuteAsync(CX11a2DCopySql, ("id", id), ("changes", CX11a2DChanges(tryChanges)));
        var second = await CopyRefusedAsync(tryChanges);
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneTryPerProgram), (second.SqlState, second.ConstraintName));
        Assert.AreEqual(before + 2, await A7ScalarAsync("""SELECT count(*) FROM training."WorkoutExecutions" """));

        // Once the follow is stopped, its session is no longer the trainee's.
        await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        var stopped = await CopyRefusedAsync(discarded);
        Assert.AreEqual(("23514", CX11a2DNotFollowed), (stopped.SqlState, stopped.MessageText));
    }

    [TestMethod]
    public async Task CX11a2DTheSourceNeverChangesAndAnExerciseNamesOneOfItsSessionOfTheSameLift()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("d-update");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a2-d-update-talia@example.test", "Talia", "Wexford", address: "198.51.100.213");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a2-d-update-jad@example.test", "Jad", "Saliba", address: "198.51.100.214");
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);
        var plain = await CX11a2SessionsAsync(setup.Plain.Id);
        var running = await CX11a2StartedAsync(talia.Client, starter[0]);
        var finished = await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, plain[0]));
        (string Name, object Value)[] byRunning = [("id", running.WorkoutExecutionId)];

        // A running workout's source never changes, nor a finished one's.
        foreach (var change in new[]
        {
            $"\"SourceTemplateSessionId\" = '{starter[1]}'",
            $"\"SourceTemplateId\" = '{setup.Plain.TemplateId}'",
            "\"StarterFollowId\" = NULL",
        })
        {
            var refused = await CX11aDRefusedAsync($"""UPDATE training."WorkoutExecutions" SET {change} WHERE "Id" = @id""", byRunning);
            Assert.AreEqual(("55000", "Workout prescription snapshots are immutable"), (refused.SqlState, refused.MessageText), change);
        }

        var history = await CX11aDRefusedAsync(
            """UPDATE training."WorkoutExecutions" SET "SourceTemplateSessionId" = NULL, "SourceTemplateId" = NULL, "MutationSequence" = "MutationSequence" + 1 WHERE "Id" = @id""",
            ("id", finished.Id));
        Assert.AreEqual(("55000", "Completed workout history is immutable"), (history.SqlState, history.MessageText));

        // A workout exercise's source never changes.
        var exercises = await CX11a2DIdsAsync(
            """SELECT "Id" FROM training."WorkoutExercisePerformances" WHERE "WorkoutExecutionId" = @id ORDER BY "Position" """,
            running.WorkoutExecutionId);
        var dayA = await CX11a2DIdsAsync(
            """SELECT "Id" FROM training."ProgramTemplateExercises" WHERE "TemplateSessionId" = @id ORDER BY "Position" """,
            starter[0]);
        var otherDayA = await CX11a2DIdsAsync(
            """SELECT "Id" FROM training."ProgramTemplateExercises" WHERE "TemplateSessionId" = @id ORDER BY "Position" """,
            plain[0]);
        var frozen = await CX11aDRefusedAsync(
            """UPDATE training."WorkoutExercisePerformances" SET "SourceTemplateExerciseId" = NULL WHERE "Id" = @id""",
            ("id", exercises[0]));
        Assert.AreEqual(("55000", "Workout exercise prescription snapshots are immutable"), (frozen.SqlState, frozen.MessageText));

        // An exercise added naming another session's exercise, or its own session's of another lift: refused in words.
        foreach (var source in new[] { otherDayA[0], dayA[1] })
        {
            var refused = await CX11aDRefusedAsync(
                CX11a2DCopyExerciseSql,
                ("id", exercises[0]),
                ("changes", CX11a2DChanges($"\"Position\": 9, \"SourceTemplateExerciseId\": \"{source}\"")));
            Assert.AreEqual(("23514", CX11a2DNotOfItsSession), (refused.SqlState, refused.MessageText), $"{source}");
        }

        // A workout of one's own names no session's exercise.
        var own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(jad.Client));
        own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(jad.Client, own.WorkoutExecutionId, house.SquatId, own.Version));
        var ownRefused = await CX11aDRefusedAsync(
            CX11a2DCopyExerciseSql,
            ("id", own.Exercises.Single().PerformanceId),
            ("changes", CX11a2DChanges($"\"Position\": 9, \"SourceTemplateExerciseId\": \"{otherDayA[0]}\"")));
        Assert.AreEqual(("23514", CX11a2DNotOfItsSession), (ownRefused.SqlState, ownRefused.MessageText));

        // Its own session's exercise of the same lift is taken.
        await Phase6ExecuteAsync(
            CX11a2DCopyExerciseSql,
            ("id", exercises[0]),
            ("changes", CX11a2DChanges("\"Position\": 9")));
        Assert.AreEqual(
            1L,
            await N9c3ACountAsync(
                $"""SELECT count(*) FROM training."WorkoutExercisePerformances" WHERE "WorkoutExecutionId" = @id AND "Position" = 9 AND "SourceTemplateExerciseId" = '{dayA[0]}'""",
                running.WorkoutExecutionId));
    }

    [TestMethod]
    public async Task CX11a2DTheCoachWorkoutsMigrationRevertsWhileNoWorkoutNamesAHouseSourceAndThenStops()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM information_schema.columns
                    WHERE table_schema = 'training'
                      AND ((table_name = 'WorkoutExecutions' AND column_name IN ('SourceTemplateSessionId', 'SourceTemplateId', 'StarterFollowId'))
                        OR (table_name = 'WorkoutExercisePerformances' AND column_name = 'SourceTemplateExerciseId')))
                 + (SELECT count(*) FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'training' AND p.proname = 'guard_workout_house_source')
                 + (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname = 'TR_WorkoutExecutions_HouseSource')
                 + (SELECT count(*) FROM pg_constraint
                    WHERE conname IN ('CK_WorkoutExecutions_HouseSource', 'CK_WorkoutExercisePerformances_SourceIsOwn'))
                 + (SELECT count(*) FROM pg_indexes
                    WHERE schemaname = 'training' AND indexname IN ('UX_WorkoutExecutions_StarterSessionOnce', 'UX_WorkoutExecutions_OneTryPerProgram'))
                 + (SELECT count(*) FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'training'
                      AND ((p.proname = 'protect_workout_execution' AND p.prosrc LIKE '%StarterFollowId%')
                        OR (p.proname = 'protect_workout_exercise' AND p.prosrc LIKE '%SourceTemplateExerciseId%')))
            """;
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("d-migration");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-d-migration-talia@example.test", "Talia", "Wexford", address: "198.51.100.215");
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var plainOwn = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        plainOwn = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(talia.Client, plainOwn.WorkoutExecutionId, setup.House.RowId, plainOwn.Version));
        plainOwn = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(talia.Client, plainOwn.WorkoutExecutionId, plainOwn.Exercises[0].PerformanceId, plainOwn.Version));
        var own = await CX11a2DoneAsync(talia.Client, plainOwn);
        Assert.AreEqual(12L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_CoachWorkouts", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With no coach's workout: back to the schema before it, T10a's and T9a's guards as they were, the follow and the
        // workout of one's own kept; then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(
            (1L, 1L),
            (await A7ScalarAsync("""SELECT count(*) FROM training."StarterFollows" """),
                await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id""", own.Id)));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(12L, await A7ScalarAsync(schemaSql));

        // Once a workout names a house session, the way back stops with a plain message and the migration stays.
        var started = await CX11a2StartedAsync(talia.Client, (await CX11a2SessionsAsync(setup.Starter.Id))[0]);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(12L, await A7ScalarAsync(schemaSql));
        // A refused way back still reverted the later migrations, each in its own transaction: up again before the app
        // is used (trainee plan CX13a1's TraineeAnswers is one of them).
        await migrator.MigrateAsync();
        Assert.AreEqual(started.Source, (await N9b2ACarryOnAsync(talia.Client)).Source);
    }

    /// <summary>The JSON object of a crafted copy: a new id with <paramref name="changes"/>, a JSON object's members.</summary>
    private static string CX11a2DChanges(string changes) => $$"""{"Id": "{{Guid.NewGuid()}}", {{changes}}}""";

    /// <summary>The ids <paramref name="sql"/> reads for <c>@id</c>, in its order.</summary>
    private async Task<Guid[]> CX11a2DIdsAsync(string sql, Guid id)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.Parameters.AddWithValue("id", id);
        var ids = new List<Guid>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            ids.Add(reader.GetGuid(0));
        }

        return [.. ids];
    }
}
