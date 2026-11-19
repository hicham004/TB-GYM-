using System.Globalization;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T12a (decision D10, ADR 0043) through its routes: records by strength. The owner's example,
/// 110 kg × 15 after 100 kg × 10 and then 120 kg × 5, marks a PR and then a Heaviest weight in the set save, the finish
/// summary, history, the past workout's page and the records lists; a set with no weight marks Most reps. A PR's
/// estimate reaches staff and a coach's client always, a trainee only while a paid plan of the house grants the day.
/// History reads grouped bests, so the rows it reads stay the same however long the history. Every name and address
/// here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task T12aATraineeOnFreeSeesEveryMarkAndNoEstimateUntilAPaidPlanGrantsTheDay()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t12a-free", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t12a-free-dalia@example.test", address: "203.0.113.221");
        var client = dalia.Client;
        var squat = library.Squat.Id;
        var hold = library.Hold.Id;

        // Day 0 is the starting line of both lifts: 100 kg × 10, and 8 holds with no weight. Nothing is a record.
        var (first, firstSaves) = await T12aFinishedOwnAsync(client, (squat, [(10, 100m)]), (hold, [(8, null)]));
        Assert.AreEqual("- | -", string.Join(" | ", firstSaves.Select(T12aSave)));
        Assert.IsEmpty(first.PersonalRecords);

        // Day 1: 110 × 15 is a PR, 120 × 5 only the heaviest weight, 10 holds the most reps; on Free, no number.
        var dayOne = dayZero.AddDays(1);
        N9b1FSetHouseDay(dayOne);
        var (summary, saves) = await T12aFinishedOwnAsync(client, (squat, [(15, 110m), (5, 120m)]), (hold, [(10, null)]));
        Assert.AreEqual(
            "StrongestSet - | HeaviestWeight - | MostReps -",
            string.Join(" | ", saves.Select(T12aSave)));
        var marks = "StrongestSet Back Squat 15x110 Kilogram - | HeaviestWeight Back Squat 5x120 Kilogram - | MostReps arch hold 10x- - -";
        Assert.AreEqual(marks, T12aMarks(summary.PersonalRecords));
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        Assert.AreEqual(("StrengthRecords", 2), (history.PersonalRecordRuleKey, history.PersonalRecordRuleVersion));
        var workoutId = history.Items[0].WorkoutExecutionId;
        Assert.AreEqual(marks, T12aMarks(history.Items[0].PersonalRecords));
        Assert.AreEqual(marks, T12aMarks((await T9bReadAsync(client, workoutId)).Summary!.PersonalRecords));

        // The records list: the PR, the heavier set beside it, the most holds; the same marks for TB Gym's coach, who
        // also reads the PR's estimate.
        var squatList = $"StrongestSet 15x110 Kilogram - {N9a1Day(dayOne)} | HeaviestWeight 5x120 Kilogram - {N9a1Day(dayOne)}";
        Assert.AreEqual(squatList, T12aList(await T9bRecordsAsync(client), squat));
        Assert.AreEqual($"MostReps 10x- - - {N9a1Day(dayOne)}", T12aList(await T9bRecordsAsync(client), hold));
        Assert.AreEqual(
            $"StrongestSet 15x110 Kilogram 165.000 {N9a1Day(dayOne)} | HeaviestWeight 5x120 Kilogram - {N9a1Day(dayOne)}",
            T12aList(await T9bCoachRecordsAsync(house.Coach!, dalia.ProfileId), squat));

        // A Pro+ plan booked and not yet paid grants nothing: still no number.
        var proPlus = await N9b1FProductAsync(house.Owner, "Pro+ Programs", 4, 45m, "ProPlus");
        var plan = await A7EnrollAsync(house.Owner, dalia.ProfileId, proPlus.Offers[0].Id, dayOne);
        Assert.AreEqual(squatList, T12aList(await T9bRecordsAsync(client), squat));

        // Paid, the plan grants the day: every read carries the PR's estimate, a new set save too.
        await A7PayAsync(house.Owner, plan.Id, 45m, dayOne, Guid.NewGuid());
        var paidMarks = marks.Replace("15x110 Kilogram -", "15x110 Kilogram 165.000", StringComparison.Ordinal);
        Assert.AreEqual(paidMarks, T12aMarks((await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items[0].PersonalRecords));
        Assert.AreEqual(paidMarks, T12aMarks((await T9bReadAsync(client, workoutId)).Summary!.PersonalRecords));
        Assert.AreEqual(
            $"StrongestSet 15x110 Kilogram 165.000 {N9a1Day(dayOne)} | HeaviestWeight 5x120 Kilogram - {N9a1Day(dayOne)}",
            T12aList(await T9bRecordsAsync(client), squat));
        var dayTwo = dayOne.AddDays(1);
        N9b1FSetHouseDay(dayTwo);
        var (paidSummary, paidSaves) = await T12aFinishedOwnAsync(client, (squat, [(16, 110m)]));
        Assert.AreEqual("StrongestSet 168.667", T12aSave(paidSaves.Single()), "110 × 16 is 168.667.");
        Assert.AreEqual("StrongestSet Back Squat 16x110 Kilogram 168.667", T12aMarks(paidSummary.PersonalRecords));

        // The plan over, Free again: the marks stay, the number goes.
        N9b1FSetHouseDay(dayOne.AddDays(28));
        Assert.AreEqual(
            $"StrongestSet 16x110 Kilogram - {N9a1Day(dayTwo)} | HeaviestWeight 5x120 Kilogram - {N9a1Day(dayOne)}",
            T12aList(await T9bRecordsAsync(client), squat));
    }

    [TestMethod]
    public async Task T12aACoachsClientReadsTheEstimateAndTheirCoachReadsTheSameRecords()
    {
        var today = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t12a-coached-coach@example.test", "Coach", "Strength");
        using var maya = CreateClient();
        var mayaId = await InviteAndAcceptAsync(coach, maya, "t12a-coached-maya@example.test", true);
        SetTenant(maya, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, mayaId, 4, 3, today);
        await AssignAsync(coach, mayaId, resources, today);

        // Week 1: 100 × 10, the lift's starting line. Week 2: 110 × 15, a PR with its estimate. Week 3: 120 × 5, heavier only.
        var weekOne = await T12aProgramSetAsync(maya, 10, 100m);
        Assert.AreEqual("-", T12aSave(weekOne.Save));
        Assert.IsEmpty(weekOne.Summary.PersonalRecords);
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        var weekTwo = await T12aProgramSetAsync(maya, 15, 110m);
        Assert.AreEqual("StrongestSet 165.000", T12aSave(weekTwo.Save));
        Assert.AreEqual("StrongestSet Scenario squat 15x110 Kilogram 165.000", T12aMarks(weekTwo.Summary.PersonalRecords));
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        var weekThree = await T12aProgramSetAsync(maya, 5, 120m);
        Assert.AreEqual("HeaviestWeight -", T12aSave(weekThree.Save));
        Assert.AreEqual("HeaviestWeight Scenario squat 5x120 Kilogram -", T12aMarks(weekThree.Summary.PersonalRecords));

        // The client and the coach read one list, the estimate in both.
        var lift = resources.Exercise.Id;
        var expected =
            $"StrongestSet 15x110 Kilogram 165.000 {N9a1Day(today.AddDays(7))} | HeaviestWeight 5x120 Kilogram - {N9a1Day(today.AddDays(14))}";
        var own = await T9bRecordsAsync(maya);
        Assert.AreEqual(expected, T12aList(own, lift));
        CollectionAssert.AreEqual(own.ToArray(), (await T9bCoachRecordsAsync(coach, mayaId)).ToArray());

        // Coach Today and the client page name the week's record by its kind.
        var feed = (await A13cReadCoachTodayAsync(coach)).View.Activity.Single(item => item.Kind == CoachActivityKind.WorkoutCompleted);
        var record = feed.PersonalRecords.Single();
        Assert.AreEqual(
            (CoachActivityRecordKind.HeaviestWeight, 5, (decimal?)120m, (CoachActivityLoadUnit?)CoachActivityLoadUnit.Kilogram, (decimal?)null),
            (record.Kind, record.Repetitions, record.Load, record.Unit, record.EstimatedMax));
        var overview = await ReadSliceAsync<ClientProfileOverviewView>(coach, $"/api/clients/{mayaId}/overview");
        Assert.AreEqual(record, overview.LastWorkout!.PersonalRecords.Single());
    }

    [TestMethod]
    public async Task T12aHistoryReadsTheSameRowsForItsRecordsHoweverLongTheHistory()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t12a-rows", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t12a-rows-dalia@example.test", address: "203.0.113.222");
        var client = dalia.Client;
        var reads = new Dictionary<int, T12aHistoryReads>();
        for (var day = 1; day <= 22; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 60m + day)]));
            if (day is 11 or 22)
            {
                RequiredTodayQueryCounter.Reset();
                var page = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
                Assert.HasCount(10, page.Items);
                Assert.IsTrue(page.Items.All(item => item.PersonalRecords.Single().Kind == WorkoutRecordKind.StrongestSet));
                reads[day] = new T12aHistoryReads(
                    RequiredTodayQueryCounter.Count,
                    RequiredTodayQueryCounter.ReadsTagged(string.Empty),
                    RequiredTodayQueryCounter.ReadsTagged("\"WorkoutSetPerformances\""),
                    RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.EarlierBestTag),
                    RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.RecentSetsTag));
            }
        }

        // Before T12a, page one read 10 rows of the set table after 11 workouts and 21 after 22 (every earlier set of the
        // lift, E28), 47 and 58 rows in all, in 16 commands each time.
        Console.WriteLine(string.Create(
            CultureInfo.InvariantCulture,
            $"T12a history AFTER: after 11: {reads[11]}; after 22: {reads[22]}"));
        Assert.AreEqual((1, 2), (reads[11].Best.Commands, reads[11].Best.Reads), "One grouped row: the squat's 5s before the page.");
        Assert.AreEqual((1, 11), (reads[11].Recent.Commands, reads[11].Recent.Reads), "One grouped row for each workout shown.");
        Assert.AreEqual(reads[11], reads[22], "Eleven more earlier workouts must not add a command or a row.");
    }

    // ---------- helpers ----------

    /// <summary>History's reads: commands, and (commands, reads) in all, on the set table and by the two grouped reads.</summary>
    private sealed record T12aHistoryReads(
        int Commands,
        (int Commands, int Reads) All,
        (int Commands, int Reads) SetTable,
        (int Commands, int Reads) Best,
        (int Commands, int Reads) Recent);

    /// <summary>
    /// Builds a workout of one's own as its player does, one exercise after another, each set added and saved as typed
    /// (a null load is a set with no weight), finishes it, and returns its finish summary and each set save's answer.
    /// </summary>
    private static async Task<(WorkoutFinishSummaryView Summary, WorkoutSetSaveView[] Saves)> T12aFinishedOwnAsync(
        HttpClient client,
        params (Guid ExerciseId, (int Reps, decimal? Load)[] Sets)[] lifts)
    {
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        var id = workout.WorkoutExecutionId;
        var version = workout.Version;
        var saves = new List<WorkoutSetSaveView>();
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
                saves.Add(saved);
                version = saved.ExecutionVersion;
            }
        }

        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, version));
        return (finished.FinishSummary!, saves.ToArray());
    }

    /// <summary>Starts today's single session of the program, logs its one set as typed in kilograms, and finishes it.</summary>
    private static async Task<(WorkoutSetSaveView Save, WorkoutFinishSummaryView Summary)> T12aProgramSetAsync(
        HttpClient client,
        int repetitions,
        decimal load)
    {
        var (workout, day) = await A3StartTodayAsync(client);
        var saved = await A3LogAsync(
            client, workout.Id, day.Exercises.Single().Sets.Single().PerformanceId!.Value, repetitions, load, null, workout.Version);
        var finished = await A3FinishAsync(client, workout.Id, saved.ExecutionVersion);
        return (saved, finished.FinishSummary!);
    }

    /// <summary>A set save's record: its kind and the PR's estimate, or "-" when it set none.</summary>
    private static string T12aSave(WorkoutSetSaveView save) =>
        save.RecordKind is { } kind
            ? $"{kind} {T12aNumber(save.EstimatedMax)}"
            : save.IsPersonalRecord ? "a record with no kind" : "-";

    /// <summary>A workout's records, each "kind exercise repsxload unit estimate".</summary>
    private static string T12aMarks(IEnumerable<WorkoutPersonalRecordView> records) => string.Join(
        " | ",
        records.Select(item =>
            $"{item.Kind} {item.ExerciseName} {item.Repetitions}x{T12aLoad(item.Load)} {item.Unit?.ToString() ?? "-"} {T12aNumber(item.EstimatedMax)}"));

    /// <summary>One exercise's records on a records list, each "kind repsxload unit estimate day", in the list's order.</summary>
    private static string T12aList(IEnumerable<ClientPersonalRecordView> records, Guid exerciseId) => string.Join(
        " | ",
        records.Where(item => item.ExerciseId == exerciseId).Select(item =>
            $"{item.Kind} {item.Repetitions}x{T12aLoad(item.Load)} {item.Unit?.ToString() ?? "-"} {T12aNumber(item.EstimatedMax)} {N9a1Day(item.Date)}"));

    private static string T12aLoad(decimal? load) =>
        load is { } value ? value.ToString("0.###", CultureInfo.InvariantCulture) : "-";

    private static string T12aNumber(decimal? number) =>
        number is { } value ? value.ToString("0.000", CultureInfo.InvariantCulture) : "-";
}
