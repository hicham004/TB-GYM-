using System.Globalization;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX04 (TRN-019, ADR 0043) through its routes: the finish names the lines a workout started. A
/// first workout of a lift in a unit, or with no weight, is its starting line and marks nothing; the finish summary now
/// says those lines, each with its counted sets and its strongest set, and the past workout's read carries the same.
/// Another person's earlier sets in the same space never make a line old (the reader's client filter), nor does a set
/// of another space even when it carries the same lift and the same client (the tenant filter), and the finish still
/// asks the database for the earlier bests once. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task CX04ATraineesFirstWorkoutSaysItsStartingLinesAndTheNextOneItsRecord()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx04-lines", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var squat = library.Squat.Id;
        var hold = library.Hold.Id;

        // Another trainee of the same space lifted the same squat first, heavier: that is theirs, not Dalia's.
        using var rami = await N9a1TraineeAsync(
            house.TenantId, "cx04-lines-rami@example.test", "Rami", "Saleh", address: "203.0.113.231");
        await T12aFinishedOwnAsync(rami.Client, (squat, [(5, 140m)]), (hold, [(30, null)]));

        // Dalia's first workout: two squats in kilograms and two holds with no weight. Nothing is a record; both lines
        // start here, in the workout's order, each with its sets and its strongest set; and the finish asks the
        // database for the earlier bests once, in one grouped read.
        using var dalia = await N9a1TraineeAsync(house.TenantId, "cx04-lines-dalia@example.test", address: "203.0.113.232");
        var client = dalia.Client;
        var first = await CX04FinishedOwnCountedAsync(client, (squat, [(8, 60m), (6, 62.5m)]), (hold, [(10, null), (12, null)]));
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.EarlierBestTag).Commands,
            "The finish reads the earlier bests in one grouped read, the starting lines with them.");
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.RecentSetsTag).Commands);
        Assert.IsEmpty(first.PersonalRecords);
        var lines = "Back Squat Kilogram 2 8x60 | arch hold - 2 12x-";
        Assert.AreEqual(lines, CX04Lines(first.StartingLines), "60 × 8 (76.000) is stronger than 62.5 × 6 (75.000).");

        // The past workout's read says the same lines.
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        var firstId = history.Items.Single().WorkoutExecutionId;
        Assert.AreEqual(lines, CX04Lines((await T9bReadAsync(client, firstId)).Summary!.StartingLines));

        // A second workout an hour later, the same day, starts no line: its squat is a record against the first, its
        // hold ties.
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        var (second, _) = await T12aFinishedOwnAsync(client, (squat, [(8, 65m)]), (hold, [(12, null)]));
        Assert.IsEmpty(second.StartingLines);
        Assert.AreEqual("StrongestSet Back Squat 8x65 Kilogram -", T12aMarks(second.PersonalRecords));

        // Rami's own first workout was his starting line too, whatever Dalia lifted since.
        var ramiFirst = (await ReadSliceAsync<ClientWorkoutHistoryPage>(rami.Client, "/api/training/me/history")).Items.Single();
        Assert.AreEqual(
            "Back Squat Kilogram 1 5x140 | arch hold - 1 30x-",
            CX04Lines((await T9bReadAsync(rami.Client, ramiFirst.WorkoutExecutionId)).Summary!.StartingLines));
    }

    [TestMethod]
    public async Task CX04ACoachsClientsFirstProgramWorkoutListsItsLinesAndAnotherSpaceChangesNothing()
    {
        var today = R61aStartAtMidday();

        // Another coaching space, where another client already finished heavier squats.
        using var otherCoach = CreateClient();
        var otherTenant = await RegisterCoachAsync(otherCoach, "cx04-other-coach@example.test", "Coach", "Elsewhere");
        using var rana = CreateClient();
        var ranaId = await InviteAndAcceptAsync(otherCoach, rana, "cx04-other-rana@example.test", true);
        SetTenant(rana, otherTenant);
        var otherResources = await CreateTrainingResourcesAsync(otherCoach, ranaId, 4, 3, today);
        await AssignAsync(otherCoach, ranaId, otherResources, today);
        var ranas = await T12aProgramSetAsync(rana, 5, 150m);
        Assert.AreEqual("Scenario squat Kilogram 1 5x150", CX04Lines(ranas.Summary.StartingLines));

        // Maya's coach: her first program workout lists its line and no record; the next week's none and its record.
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "cx04-coached-coach@example.test", "Coach", "Strength");
        using var maya = CreateClient();
        var mayaId = await InviteAndAcceptAsync(coach, maya, "cx04-coached-maya@example.test", true);
        SetTenant(maya, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, mayaId, 4, 3, today);
        await AssignAsync(coach, mayaId, resources, today);

        // Each space has its own squat and its own client, so to see the tenant filter keep Rana's set out, her finished
        // squat is made to carry Maya's squat and Maya's profile, a state no route makes (triggers off), and is put back
        // after Maya's first finish. Read across spaces, its 5 × 150 (175.000) would be Maya's earlier best: no line.
        var forged = (Exercise: resources.Exercise.Id, Client: mayaId);
        var kept = (Exercise: otherResources.Exercise.Id, Client: ranaId);
        await CX04RanasSquatAsync(otherTenant, forged);
        var weekOne = await T12aProgramSetAsync(maya, 10, 100m);
        await CX04RanasSquatAsync(otherTenant, kept);
        Assert.IsEmpty(weekOne.Summary.PersonalRecords);
        Assert.AreEqual("Scenario squat Kilogram 1 10x100", CX04Lines(weekOne.Summary.StartingLines));
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        var weekTwo = await T12aProgramSetAsync(maya, 15, 110m);
        Assert.IsEmpty(weekTwo.Summary.StartingLines);
        Assert.AreEqual("StrongestSet Scenario squat 15x110 Kilogram 165.000", T12aMarks(weekTwo.Summary.PersonalRecords));
    }

    /// <summary>
    /// <see cref="T12aFinishedOwnAsync"/>, with the query counter reset just before the finish, so it counts the
    /// finish's commands alone.
    /// </summary>
    private async Task<WorkoutFinishSummaryView> CX04FinishedOwnCountedAsync(
        HttpClient client,
        params (Guid ExerciseId, (int Reps, decimal? Load)[] Sets)[] lifts)
    {
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        var id = workout.WorkoutExecutionId;
        var version = workout.Version;
        foreach (var (exerciseId, sets) in lifts)
        {
            workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, id, exerciseId, version));
            var performanceId = workout.Exercises[^1].PerformanceId;
            version = workout.Version;
            foreach (var (reps, load) in sets)
            {
                workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, id, performanceId, version));
                var setId = workout.Exercises.Single(item => item.PerformanceId == performanceId).Sets[^1].PerformanceId;
                var saved = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, id, setId, reps, load, null, workout.Version));
                version = saved.ExecutionVersion;
            }
        }

        RequiredTodayQueryCounter.Reset();
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, version));
        return finished.FinishSummary!;
    }

    /// <summary>
    /// Sets the one finished workout of <paramref name="tenantId"/> and its exercise holding the completed set to the given
    /// client and lift, with the ordinary triggers off (its checks still hold: an exercise not swapped is the one prescribed).
    /// </summary>
    private async Task CX04RanasSquatAsync(Guid tenantId, (Guid Exercise, Guid Client) to)
    {
        await N9d1bWithTriggersOffAsync($"""
            UPDATE training."WorkoutExercisePerformances"
            SET "PrescribedExerciseId" = '{to.Exercise}', "ActualExerciseId" = '{to.Exercise}'
            WHERE "TenantId" = '{tenantId}' AND "Id" IN (
                SELECT "WorkoutExercisePerformanceId" FROM training."WorkoutSetPerformances"
                WHERE "TenantId" = '{tenantId}' AND "IsCompleted")
            """);
        await N9d1bWithTriggersOffAsync($"""
            UPDATE training."WorkoutExecutions" SET "ClientProfileId" = '{to.Client}'
            WHERE "TenantId" = '{tenantId}' AND "CompletedAtUtc" IS NOT NULL
            """);
    }

    /// <summary>A workout's starting lines, each "exercise unit sets repsxload" in the summary's order.</summary>
    private static string CX04Lines(IEnumerable<WorkoutStartingLineView> lines) => string.Join(
        " | ",
        lines.Select(item => string.Create(
            CultureInfo.InvariantCulture,
            $"{item.ExerciseName} {item.Unit?.ToString() ?? "-"} {item.SetCount} {item.Repetitions}x{T12aLoad(item.Load)}")));
}
