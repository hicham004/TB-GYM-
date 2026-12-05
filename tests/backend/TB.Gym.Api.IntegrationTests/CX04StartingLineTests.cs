using System.Globalization;
using System.Net.Http.Json;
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
    /// The trainee fix plan's CX42a: each history row names the lines its workout started, as its finish did, from the
    /// fold the row's records already come from, so the page still reads the earlier bests once.
    /// </summary>
    [TestMethod]
    public async Task CX04CX42aAHistoryRowNamesTheLinesItsWorkoutStartedAsItsFinishDid()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx42a-history", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var squat = library.Squat.Id;
        var hold = library.Hold.Id;
        using var dalia = await N9a1TraineeAsync(house.TenantId, "cx42a-history-dalia@example.test", address: "203.0.113.243");
        var client = dalia.Client;

        // The same day: the first workout starts the squat in kilograms and the hold; the second starts nothing (a record
        // and a tie); the third logs the squat in pounds, a line of its own.
        var (first, _) = await T12aFinishedOwnAsync(client, (squat, [(8, 60m), (6, 62.5m)]), (hold, [(10, null), (12, null)]));
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        var (second, _) = await T12aFinishedOwnAsync(client, (squat, [(8, 65m)]), (hold, [(12, null)]));
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        var third = await CX42aFinishedInPoundsAsync(client, squat, 5, 135m);
        Assert.AreEqual("Back Squat Kilogram 2 8x60 | arch hold - 2 12x-", CX04Lines(first.StartingLines));
        Assert.IsEmpty(second.StartingLines);
        Assert.AreEqual("Back Squat Pound 1 5x135", CX04Lines(third.StartingLines), "Pounds are never compared with kilograms.");

        // The page, newest first: each row the lines its finish named, the second none, its records as before; one
        // grouped read of the earlier bests and one of the workouts since, as before CX42a.
        RequiredTodayQueryCounter.Reset();
        var page = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.EarlierBestTag).Commands);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.RecentSetsTag).Commands);
        CollectionAssert.AreEqual(
            new[] { CX04Lines(third.StartingLines), string.Empty, CX04Lines(first.StartingLines) },
            page.Items.Select(item => CX04Lines(item.StartingLines)).ToArray());
        Assert.AreEqual(T12aMarks(second.PersonalRecords), T12aMarks(page.Items[1].PersonalRecords));
        Assert.AreEqual("StrongestSet Back Squat 8x65 Kilogram -", T12aMarks(page.Items[1].PersonalRecords));

        // Each row and its past workout's read say the same lines.
        foreach (var row in page.Items)
        {
            Assert.AreEqual(
                CX04Lines((await T9bReadAsync(client, row.WorkoutExecutionId)).Summary!.StartingLines),
                CX04Lines(row.StartingLines));
        }
    }

    /// <summary>
    /// The trainee fix plan's CX14a (its CX14a2 half): a trainee's finish says what comes next. A coach's workout names its
    /// session's letter; a session done on its day did not come back, one done after its placed day did; next is the
    /// starter's next placed session or the program's next session from today on; a logger's workout of their own has no
    /// next. The past workout's read shares the summary without them, and a coach's client finishes as before.
    /// </summary>
    [TestMethod]
    public async Task CX04CX14aATraineesFinishSaysWhatComesNextAndWhetherItCameBackWhileOthersFinishAsBefore()
    {
        var today = N9b1FStartAtMidday();

        // A coach's client finishes as before: none of it.
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "cx04-cx14a2-coach@example.test", "Coach", "CX14a2 Finish");
        using var rana = CreateClient();
        var ranaId = await InviteAndAcceptAsync(coach, rana, "cx04-cx14a2-rana@example.test", true);
        SetTenant(rana, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, ranaId, 4, 3, today);
        await AssignAsync(coach, ranaId, resources, today);
        var ranas = await T12aProgramSetAsync(rana, 5, 100m);
        Assert.AreEqual(((string?)null, (bool?)null, (WorkoutFinishNextView?)null), CX14aWhatNext(ranas.Summary), "a coach's client");

        using var setup = await CX11a2HouseAsync("cx04-cx14a2");
        var house = setup.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);

        // A Pro program's Day A on its day: not back; next, its Day B two days on.
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx04-cx14a2-maya@example.test", "Maya", "Haddad", address: "198.51.100.180");
        await N9c1AskAndBookAsync(house.Space, maya);
        await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        var (workout, day) = await A3StartTodayAsync(maya.Client);
        var saved = await A3LogAsync(maya.Client, workout.Id, day.Exercises[0].Sets[0].PerformanceId!.Value, 5, 60m, null, workout.Version);
        Assert.AreEqual(
            ((string?)null, (bool?)false, (WorkoutFinishNextView?)new WorkoutFinishNextView(today.AddDays(2), "Day B", null)),
            CX14aWhatNext((await A3FinishAsync(maya.Client, workout.Id, saved.ExecutionVersion)).FinishSummary!),
            "a program's session");

        // A logger's workout of their own: no letter, not back, nothing next.
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx04-cx14a2-jad@example.test", "Jad", "Saliba", address: "198.51.100.181");
        var (own, _) = await T12aFinishedOwnAsync(jad.Client, (house.SquatId, [(5, 40m)]));
        Assert.AreEqual(((string?)null, (bool?)false, (WorkoutFinishNextView?)null), CX14aWhatNext(own), "a logger");

        // The starter, today and three days on chosen. Day A on its day: its letter, not back, Day B next.
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx04-cx14a2-talia@example.test", "Talia", "Wexford", address: "198.51.100.182");
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(3));
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var dayA = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[0]));
        Assert.AreEqual(
            ((string?)"A", (bool?)false, (WorkoutFinishNextView?)new WorkoutFinishNextView(today.AddDays(3), "Day B", "B")),
            CX14aWhatNext(dayA.FinishSummary!),
            "Day A");

        // Day B missed and done the day after: back at it; next, week 2's Day A on the next week's first chosen day.
        N9b1FSetHouseDay(today.AddDays(4));
        var dayB = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[1]));
        Assert.AreEqual(
            ((string?)"B", (bool?)true, (WorkoutFinishNextView?)new WorkoutFinishNextView(today.AddDays(7), "Day A", "A")),
            CX14aWhatNext(dayB.FinishSummary!),
            "Day B, late");

        // The past workout's read shares the summary, not what came next.
        Assert.AreEqual(
            ((string?)null, (bool?)null, (WorkoutFinishNextView?)null),
            CX14aWhatNext((await T9bReadAsync(talia.Client, dayA.Id)).Summary!),
            "the past workout's read");
    }

    /// <summary>What a finish says comes next: the starter's letter, whether it came back, and the next session.</summary>
    private static (string? Letter, bool? CameBack, WorkoutFinishNextView? Next) CX14aWhatNext(WorkoutFinishSummaryView summary) =>
        (summary.StarterLetter, summary.CameBack, summary.Next);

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

    /// <summary>A workout of one's own holding one set of the lift saved in pounds, finished: its finish summary.</summary>
    private static async Task<WorkoutFinishSummaryView> CX42aFinishedInPoundsAsync(
        HttpClient client,
        Guid exerciseId,
        int repetitions,
        decimal load)
    {
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        var id = workout.WorkoutExecutionId;
        workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, id, exerciseId, workout.Version));
        var performanceId = workout.Exercises[^1].PerformanceId;
        workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, id, performanceId, workout.Version));
        var setId = workout.Exercises.Single(item => item.PerformanceId == performanceId).Sets[^1].PerformanceId;
        await RefreshCsrfAsync(client);
        var saved = await N9b2AOkAsync<WorkoutSetSaveView>(client.PutAsJsonAsync($"{N9b2AWorkoutsUrl}/{id}/sets/{setId}", new
        {
            repetitions,
            load,
            loadUnit = "Pound",
            rpe = (decimal?)null,
            rir = (decimal?)null,
            isCompleted = true,
            clientNote = (string?)null,
            version = workout.Version,
        }));
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, saved.ExecutionVersion));
        return finished.FinishSummary!;
    }

    /// <summary>A workout's starting lines, each "exercise unit sets repsxload" in the summary's order.</summary>
    private static string CX04Lines(IEnumerable<WorkoutStartingLineView> lines) => string.Join(
        " | ",
        lines.Select(item => string.Create(
            CultureInfo.InvariantCulture,
            $"{item.ExerciseName} {item.Unit?.ToString() ?? "-"} {item.SetCount} {item.Repetitions}x{T12aLoad(item.Load)}")));
}
