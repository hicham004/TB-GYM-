using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX36a2 (TRN-055, ADR 0049) in the database, past the API: a workout's exercise keeps the way it
/// was added with, and only an exercise of a workout of one's own logs other than reps; a set's time is the checks' and
/// the set guard's by that way; a correction of a time keeps the old one in the append-only table; and the migration
/// reverts until a set holds a time or an exercise a way other than reps.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX36DSchemaSql = """
        SELECT
            (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'training'
                AND ((table_name = 'WorkoutSetPerformances' AND column_name = 'ActualDurationSeconds')
                  OR (table_name = 'WorkoutSetCorrections' AND column_name = 'PreviousDurationSeconds')
                  OR (table_name = 'WorkoutExercisePerformances' AND column_name = 'LoggedAs')))
          + (SELECT count(*) FROM pg_constraint WHERE conname IN ('CK_WorkoutExercisePerformances_LoggedAs', 'CK_WorkoutSetPerformances_ActualDuration'))
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_set' AND prosrc LIKE '%exercise_logged_as%')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_exercise' AND prosrc LIKE '%LoggedAs%')
          + (SELECT count(*) FROM pg_proc WHERE proname = 'record_workout_set_correction' AND prosrc LIKE '%PreviousDurationSeconds%')
          + (SELECT count(*) FROM pg_trigger WHERE tgname = 'TR_WorkoutSetPerformances_RecordCorrection'
                AND pg_get_triggerdef(oid) LIKE '%ActualDurationSeconds%')
        """;

    private const string CX36DExerciseFrozen = "Workout exercise prescription snapshots are immutable";

    [TestMethod]
    public async Task CX36DAWayAndATimeAreTheChecksAndTheSetGuardsByTheWayTheExerciseWasAddedWith()
    {
        using var shapes = await N9b2DBothShapesAsync("cx36-d-checks");
        var own = await CX36DTimedAsync(shapes);
        var squatSet = own.Exercises[0].Sets[0].PerformanceId;
        var plank = own.Exercises.Single(item => item.LoggedAs == SetLogging.Seconds);
        var walk = own.Exercises.Single(item => item.LoggedAs == SetLogging.Minutes);
        var hold = plank.Sets[0].PerformanceId;
        var walkSet = walk.Sets[0].PerformanceId;
        Assert.AreEqual(
            "Reps Reps Seconds Minutes",
            string.Join(" ", await CX36DWaysAsync(own.WorkoutExecutionId)),
            "The workout's exercises keep the way each was added with.");
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutExercisePerformances" WHERE "Id" = @id AND "LoggedAs" = 'Reps'""",
                shapes.ProgramExerciseId));

        // The set guard, by the way: no time on reps, a program's set included; a hold to an hour and no reps alone;
        // cardio in whole minutes from one, alone.
        foreach (var (change, setId, words) in new[]
                 {
                     ("\"ActualDurationSeconds\" = 30", squatSet, "A set logged in reps holds no time"),
                     ("\"ActualDurationSeconds\" = 30", shapes.ProgramSetId, "A set logged in reps holds no time"),
                     ("\"ActualDurationSeconds\" = 3601", hold, "A hold lasts 1 second to 60 minutes"),
                     ("\"ActualRepetitions\" = 5", hold, "A hold holds no reps"),
                     ("\"ActualDurationSeconds\" = 90", walkSet, "Cardio lasts 1 to 600 whole minutes"),
                     ("\"ActualDurationSeconds\" = 30", walkSet, "Cardio lasts 1 to 600 whole minutes"),
                     ("\"ActualDurationSeconds\" = 1500, \"ActualLoad\" = 10, \"ActualLoadUnit\" = 'Kilogram'", walkSet, "Cardio holds its minutes alone"),
                     ("\"ActualDurationSeconds\" = 1500, \"ActualRpe\" = 8", walkSet, "Cardio holds its minutes alone"),
                     ("\"ActualDurationSeconds\" = 1500, \"ActualRepetitions\" = 3", walkSet, "Cardio holds its minutes alone"),
                 })
        {
            var refused = await N9a1RefusedBySqlAsync(CX36DSetSql(change), ("id", setId));
            Assert.AreEqual(("23514", words), (refused.SqlState, refused.MessageText), change);
        }

        // Past the guard, the check: a time never beside reps, from 1 to 36,000 seconds.
        await N10bAssertRefusedByAsync(
            "23514", "CK_WorkoutSetPerformances_ActualDuration", CX36DSetSql("\"ActualDurationSeconds\" = 30, \"ActualRepetitions\" = 5"), ("id", hold));
        await N10bAssertRefusedByAsync(
            "23514", "CK_WorkoutSetPerformances_ActualDuration", CX36DSetSql("\"ActualDurationSeconds\" = 0"), ("id", hold));
        await N10bAssertRefusedByAsync(
            "23514", "CK_WorkoutSetPerformances_ActualDuration", CX36DSetSql("\"ActualDurationSeconds\" = 36060"), ("id", walkSet));

        // With the triggers off, the checks alone: 36,001 seconds, a time on a prescribed set, and a way other than reps on
        // a program's exercise or on one naming a session's exercise (a coach's workout's), or a way that is none.
        await CX36DAssertCheckAsync(
            "CK_WorkoutSetPerformances_ActualDuration",
            $"""UPDATE training."WorkoutSetPerformances" SET "ActualDurationSeconds" = 36001 WHERE "Id" = '{hold}'""");
        await CX36DAssertCheckAsync(
            "CK_WorkoutSetPerformances_ActualDuration",
            $"""UPDATE training."WorkoutSetPerformances" SET "ActualDurationSeconds" = 30 WHERE "Id" = '{shapes.ProgramSetId}'""");
        await CX36DAssertCheckAsync(
            "CK_WorkoutExercisePerformances_LoggedAs",
            $"""UPDATE training."WorkoutExercisePerformances" SET "LoggedAs" = 'Seconds' WHERE "Id" = '{shapes.ProgramExerciseId}'""");
        await CX36DAssertCheckAsync(
            "CK_WorkoutExercisePerformances_LoggedAs",
            $"""UPDATE training."WorkoutExercisePerformances" SET "SourceTemplateExerciseId" = gen_random_uuid() WHERE "Id" = '{plank.PerformanceId}'""");
        await CX36DAssertCheckAsync(
            "CK_WorkoutExercisePerformances_LoggedAs",
            $"""UPDATE training."WorkoutExercisePerformances" SET "LoggedAs" = 'Hold' WHERE "Id" = '{plank.PerformanceId}'""");

        // The exercise guard: the way never changes, on a running workout too.
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExercisePerformances" SET "LoggedAs" = 'Reps' WHERE "Id" = @id""", plank.PerformanceId, CX36DExerciseFrozen);
        await N9b2DAssertGuardRefusesAsync(
            """UPDATE training."WorkoutExercisePerformances" SET "LoggedAs" = 'Seconds' WHERE "Id" = @id""", own.Exercises[0].PerformanceId, CX36DExerciseFrozen);

        // Within its way's limits a set takes its time: a weighted hold of an hour with an effort, cardio of 600 minutes.
        await Phase6ExecuteAsync(
            CX36DSetSql("\"ActualDurationSeconds\" = 3600, \"ActualLoad\" = 10, \"ActualLoadUnit\" = 'Kilogram', \"ActualRpe\" = 8"), ("id", hold));
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualDurationSeconds\" = 36000"), ("id", walkSet));
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualDurationSeconds\" = 1"), ("id", hold));
        Assert.AreEqual(
            "1 10.000 Kilogram 8.0 | 36000",
            string.Join(" | ", await CX36DTimesAsync(hold, walkSet)));
    }

    [TestMethod]
    public async Task CX36DACorrectionOfATimeKeepsTheOldOneAndACorrectedSetKeepsItsWaysValue()
    {
        using var shapes = await N9b2DBothShapesAsync("cx36-d-correct");
        var client = shapes.Trainee.Client;
        var own = await CX36DTimedAsync(shapes);
        var squatSet = own.Exercises[0].Sets[0].PerformanceId;
        var hold = own.Exercises.Single(item => item.LoggedAs == SetLogging.Seconds).Sets[0].PerformanceId;
        var walkSet = own.Exercises.Single(item => item.LoggedAs == SetLogging.Minutes).Sets[0].PerformanceId;

        // Logged through the API, and finished: 5 × 100 kg, a hold of 60 s with 10 kg, a walk of 25 minutes.
        var version = (await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, own.WorkoutExecutionId, squatSet, 5, 100m, null, own.Version))).ExecutionVersion;
        version = (await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, own.WorkoutExecutionId, hold, version, 60, load: 10m))).ExecutionVersion;
        version = (await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, own.WorkoutExecutionId, walkSet, version, 1500))).ExecutionVersion;
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, version));

        // A corrected set keeps its way's value, and the way's limits hold as for any save.
        foreach (var (change, setId, words) in new[]
                 {
                     ("\"ActualDurationSeconds\" = NULL", hold, "A logged hold or cardio set of one's own holds its time"),
                     ("\"ActualDurationSeconds\" = NULL", walkSet, "A logged hold or cardio set of one's own holds its time"),
                     ("\"ActualDurationSeconds\" = 3601", hold, "A hold lasts 1 second to 60 minutes"),
                     ("\"ActualDurationSeconds\" = 1530", walkSet, "Cardio lasts 1 to 600 whole minutes"),
                     ("\"ActualLoad\" = 5, \"ActualLoadUnit\" = 'Kilogram'", walkSet, "Cardio holds its minutes alone"),
                     ("\"ActualDurationSeconds\" = 30", squatSet, "A set logged in reps holds no time"),
                     ("\"ActualRepetitions\" = NULL, \"ActualLoad\" = NULL, \"ActualLoadUnit\" = NULL", squatSet, "A logged set of one's own holds reps or a weight"),
                 })
        {
            var refused = await N9a1RefusedBySqlAsync(CX36DSetSql(change), ("id", setId));
            Assert.AreEqual(("23514", words), (refused.SqlState, refused.MessageText), change);
        }

        // Anything but the five values still refused: the tick, the note.
        await N9b2DAssertGuardRefusesAsync(CX36DSetSql("\"ActualDurationSeconds\" = 75, \"ClientNote\" = 'Shaky.'"), hold, "Workout set history is immutable");
        await N9b2DAssertGuardRefusesAsync(CX36DSetSql("\"IsCompleted\" = false"), walkSet, "Workout set history is immutable");
        Assert.HasCount(0, await CX36DCorrectionsAsync(hold));

        // A time alone is a correction: the trigger keeps the old one with the other old values; a time that stands writes nothing.
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualDurationSeconds\" = 75"), ("id", hold));
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualDurationSeconds\" = 75, \"ActualLoad\" = 10.000"), ("id", hold));
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualDurationSeconds\" = 1800"), ("id", walkSet));
        Assert.AreEqual("10.000 Kilogram 60", string.Join(" | ", await CX36DCorrectionsAsync(hold)));
        Assert.AreEqual("1500", string.Join(" | ", await CX36DCorrectionsAsync(walkSet)));
        await Phase6ExecuteAsync(CX36DSetSql("\"ActualLoad\" = NULL, \"ActualLoadUnit\" = NULL"), ("id", hold));
        Assert.AreEqual("10.000 Kilogram 60 | 10.000 Kilogram 75", string.Join(" | ", await CX36DCorrectionsAsync(hold)));
        Assert.AreEqual("75 | 1800", string.Join(" | ", await CX36DTimesAsync(hold, walkSet)));

        // The corrections stay append-only.
        foreach (var sql in new[]
                 {
                     """UPDATE training."WorkoutSetCorrections" SET "PreviousDurationSeconds" = 1 WHERE "WorkoutSetPerformanceId" = @id""",
                     """DELETE FROM training."WorkoutSetCorrections" WHERE "WorkoutSetPerformanceId" = @id""",
                 })
        {
            await N9b2DAssertGuardRefusesAsync(sql, hold, "WorkoutSetCorrections is append-only");
        }

        Assert.HasCount(2, await CX36DCorrectionsAsync(hold));
    }

    /// <summary>
    /// The migration: reverted while nothing holds a time or a way other than reps, its columns, checks and widened
    /// functions go and T9b's are back; applied again, they return; an exercise added in seconds, or a set holding a
    /// time, refuses the revert.
    /// </summary>
    [TestMethod]
    public async Task CX36DTheMigrationRevertsUntilAnExerciseLogsOtherThanRepsOrASetHoldsATime()
    {
        using var shapes = await N9b2DBothShapesAsync("cx36-d-migration");
        var client = shapes.Trainee.Client;
        var plank = await CX36SavedAsync(await CX36CreateAsync(shapes.House.Coach!, "Plank", "Seconds"));
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_HoldsAndCardio", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_ExerciseLogging", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();
        Assert.AreEqual((9L, 7L), (await A7ScalarAsync(CX36DSchemaSql), await A7ScalarAsync(T9bDSchemaSql)));

        // Reverted: T9b's set guard and trigger and CX11a2's exercise guard; the API is not asked.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual((0L, 7L), (await A7ScalarAsync(CX36DSchemaSql), await A7ScalarAsync(T9bDSchemaSql)));
        await migrator.MigrateAsync(migration);
        Assert.AreEqual((9L, 7L), (await A7ScalarAsync(CX36DSchemaSql), await A7ScalarAsync(T9bDSchemaSql)));
        await migrator.MigrateAsync();

        // The plank added to the running workout, in seconds, nothing logged: refused.
        var own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, shapes.Own.WorkoutExecutionId, plank.Id, shapes.Own.Version));
        own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, own.WorkoutExecutionId, own.Exercises[^1].PerformanceId, own.Version));
        await CX36DAssertRevertRefusedAsync(migrator, previous);

        // A hold logged: still refused, and nothing is lost.
        var hold = own.Exercises[^1].Sets[0].PerformanceId;
        await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, own.WorkoutExecutionId, hold, own.Version, 45));
        await CX36DAssertRevertRefusedAsync(migrator, previous);
        Assert.AreEqual("45", string.Join(" | ", await CX36DTimesAsync(hold)));
        Assert.AreEqual((9L, 7L), (await A7ScalarAsync(CX36DSchemaSql), await A7ScalarAsync(T9bDSchemaSql)));
    }

    // ---------- helpers ----------

    /// <summary>
    /// The shapes' running workout of one's own with two exercises more, added through the API: the house library's
    /// Plank, held in seconds, and the trainee's own Incline walk, in minutes, one empty set each.
    /// </summary>
    private static async Task<OwnWorkoutView> CX36DTimedAsync(N9b2DShapes shapes)
    {
        var client = shapes.Trainee.Client;
        var plank = await CX36SavedAsync(await CX36CreateAsync(shapes.House.Coach!, "Plank", "Seconds"));
        await N9a1SettingAsync(shapes.House.Admin, T11aSetting, "7");
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Incline walk", "Conditioning", "Minutes"));
        var own = shapes.Own;
        foreach (var exerciseId in new[] { plank.Id, walk.ExerciseId })
        {
            own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, own.WorkoutExecutionId, exerciseId, own.Version));
            own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, own.WorkoutExecutionId, own.Exercises[^1].PerformanceId, own.Version));
        }

        return own;
    }

    private static string CX36DSetSql(string change) =>
        $"""UPDATE training."WorkoutSetPerformances" SET {change} WHERE "Id" = @id""";

    /// <summary>Asserts the statement, run with the triggers off, is refused by this check.</summary>
    private async Task CX36DAssertCheckAsync(string constraint, string sql)
    {
        var failure = await Assert.ThrowsExactlyAsync<PostgresException>(() => CX20PWithTriggersOffAsync(sql));
        Assert.AreEqual(("23514", constraint), (failure.SqlState, failure.ConstraintName), failure.MessageText);
    }

    /// <summary>A workout's exercises' ways, in order.</summary>
    private async Task<List<string>> CX36DWaysAsync(Guid workoutId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """SELECT "LoggedAs" FROM training."WorkoutExercisePerformances" WHERE "WorkoutExecutionId" = @id ORDER BY "Position" """,
            connection);
        command.Parameters.AddWithValue("id", workoutId);
        await using var reader = await command.ExecuteReaderAsync();
        var ways = new List<string>();
        while (await reader.ReadAsync())
        {
            ways.Add(reader.GetString(0));
        }

        return ways;
    }

    /// <summary>Each set's time, then its weight, unit and effort where it holds them, as the row stores them.</summary>
    private async Task<List<string>> CX36DTimesAsync(params Guid[] setIds)
    {
        var times = new List<string>();
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        foreach (var setId in setIds)
        {
            await using var command = new NpgsqlCommand(
                """
                SELECT concat_ws(' ', "ActualDurationSeconds", "ActualRepetitions", "ActualLoad", "ActualLoadUnit", "ActualRpe")
                FROM training."WorkoutSetPerformances" WHERE "Id" = @id
                """,
                connection);
            command.Parameters.AddWithValue("id", setId);
            times.Add((string)(await command.ExecuteScalarAsync())!);
        }

        return times;
    }

    /// <summary>A set's corrections, oldest first: the old values each kept, the time last.</summary>
    private async Task<List<string>> CX36DCorrectionsAsync(Guid setId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT concat_ws(' ', "PreviousRepetitions", "PreviousLoad", "PreviousLoadUnit", "PreviousRpe", "PreviousDurationSeconds")
            FROM training."WorkoutSetCorrections" WHERE "WorkoutSetPerformanceId" = @id
            ORDER BY "CreatedAtUtc", "Id"
            """,
            connection);
        command.Parameters.AddWithValue("id", setId);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<string>();
        while (await reader.ReadAsync())
        {
            rows.Add(reader.GetString(0));
        }

        return rows;
    }

    /// <summary>Asserts the revert to <paramref name="previous"/> refuses with "roll forward", then applies every migration again.</summary>
    private static async Task CX36DAssertRevertRefusedAsync(IMigrator migrator, string previous)
    {
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refusal = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"The revert failed for another reason: {thrown}");
        Assert.AreEqual(
            ("55000", "Some sets hold a time; roll forward instead of reverting this migration."),
            (refusal.SqlState, refusal.MessageText));
        await migrator.MigrateAsync();
    }
}
