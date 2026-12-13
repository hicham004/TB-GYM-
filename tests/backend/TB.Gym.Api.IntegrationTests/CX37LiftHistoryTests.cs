using System.Globalization;
using System.Net;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX37a (STR-028, TRN-019, the lead's calls L373 to L377) through its routes: a trainee of TB Gym
/// reads one lift's sets over time, newest first in pages of 1 to 100, with that lift's standing records as the records
/// list gives them. A set counts under the lift done, so a swapped set is in the lift it was swapped to while the coach's
/// read keeps both; the estimate is `SetStrength` v1, never on Free (D10). Outside TB Gym's own space the read is not
/// found, staff and a trainee who left are refused, and Training closed answers its reason alone. The records list keeps
/// twelve lifts and says how many more there are; the person may ask for them all. Every name and address here is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task CX37aATraineeOnFreeReadsALiftsSetsNewestFirstWithItsRecordsAndNoEstimate()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx37a-free", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var bench = await N9b1PExerciseAsync(house.Coach!, N9b1PBody(
            "Bench Press", "Strength", "Barbell", "HorizontalPush", [("Chest", "Primary")], null, []));
        using var jana = await N9a1TraineeAsync(house.TenantId, "cx37a-free-jana@example.test", "Jana", "Karam", address: "203.0.113.171");
        var client = jana.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var sled = await T11aAddedAsync(client, "Sled push", "Strength");

        // Five workouts of bench press, a day apart; the squat, a carry and a sled push of Jana's own beside two of them.
        var days = Enumerable.Range(1, 5).Select(day => dayZero.AddDays(day)).ToArray();
        N9b1FSetHouseDay(days[0]);
        await T12aFinishedOwnAsync(client, (bench.Id, [(8, 60m), (8, 60m)]));
        N9b1FSetHouseDay(days[1]);
        await T12aFinishedOwnAsync(client, (bench.Id, [(5, 62.5m)]), (library.Squat.Id, [(5, 100m)]));
        N9b1FSetHouseDay(days[2]);
        await T12aFinishedOwnAsync(client, (bench.Id, [(6, 62.5m)]), (library.Carry.Id, [(20, 40m)]));
        N9b1FSetHouseDay(days[3]);
        await T12aFinishedOwnAsync(client, (bench.Id, [(3, 65m)]), (sled.ExerciseId, [(10, 80m)]));
        N9b1FSetHouseDay(days[4]);
        await T12aFinishedOwnAsync(client, (bench.Id, [(4, 65m), (6, 62.5m)]));

        // The whole lift: its sets newest first, by day and then by place; nothing else's; on Free no estimate anywhere.
        var page = await CX37aReadAsync(client, bench.Id);
        Assert.AreEqual(
            (true, bench.Id, "Bench Press", false, 7, 0, 50),
            (page.IsAllowed, page.ExerciseId, page.ExerciseName, page.IsOwnExercise, page.History.Total, page.History.Skip, page.History.Take));
        Assert.AreEqual(
            $"{N9a1Day(days[4])} 4x65 - - 260 | {N9a1Day(days[4])} 6x62.5 - - 375 | {N9a1Day(days[3])} 3x65 - - 195 | " +
            $"{N9a1Day(days[2])} 6x62.5 - - 375 | {N9a1Day(days[1])} 5x62.5 - - 312.5 | {N9a1Day(days[0])} 8x60 - - 480 | " +
            $"{N9a1Day(days[0])} 8x60 - - 480",
            CX37aItems(page.History));
        Assert.IsTrue(page.History.Items.All(item => item is { WasSubstituted: false, LoggedAs: SetLogging.Reps, LoadUnit: TrainingLoadUnit.Kilogram }));
        Assert.IsTrue(page.History.Items.All(item => item.PrescribedExerciseId == bench.Id && item.ActualExerciseId == bench.Id));

        // Its records are the records list's, PR and Heaviest weight (65 kg first lifted on day 4), with no number on Free.
        var list = await T9bRecordsAsync(client);
        Assert.AreEqual(T12aList(list, bench.Id), T12aList(page.Records, bench.Id));
        Assert.AreEqual(
            $"StrongestSet 8x60 Kilogram - {N9a1Day(days[0])} | HeaviestWeight 3x65 Kilogram - {N9a1Day(days[3])}",
            T12aList(page.Records, bench.Id));
        Assert.IsTrue(page.Records.All(item => item.ExerciseName == "Bench Press" && item.RuleKey == "StrengthRecords"));

        // Pages: three, three and one; a take above 100 is held to 100, one below 1 to 1, a skip below 0 to 0.
        var pages = new List<string>();
        for (var skip = 0; skip < 7; skip += 3)
        {
            var part = (await CX37aReadAsync(client, bench.Id, $"skip={skip}&take=3")).History;
            Assert.AreEqual((7, skip, 3), (part.Total, part.Skip, part.Take));
            pages.Add(CX37aItems(part));
        }

        Assert.AreEqual(CX37aItems(page.History), string.Join(" | ", pages));
        Assert.AreEqual((0, 100, 7), CX37aPage((await CX37aReadAsync(client, bench.Id, "take=500")).History));
        Assert.AreEqual((0, 1, 1), CX37aPage((await CX37aReadAsync(client, bench.Id, "take=0")).History));
        Assert.AreEqual((0, 2, 2), CX37aPage((await CX37aReadAsync(client, bench.Id, "skip=-5&take=2")).History));

        // An exercise of Jana's own: hers, with no exercise page, and its record.
        var own = await CX37aReadAsync(client, sled.ExerciseId);
        Assert.AreEqual(("Sled push", true, $"{N9a1Day(days[3])} 10x80 - - 800"), (own.ExerciseName, own.IsOwnExercise, CX37aItems(own.History)));
        Assert.AreEqual($"StrongestSet 10x80 Kilogram - {N9a1Day(days[3])}", T12aList(own.Records, sled.ExerciseId));

        // An exercise the library archived since keeps its sets and its name; one never logged answers an empty page.
        await B9ArchiveAsync(house.Coach!, library.Carry);
        var carry = await CX37aReadAsync(client, library.Carry.Id);
        Assert.AreEqual(("Zercher Carry", false, $"{N9a1Day(days[2])} 20x40 - - 800"), (carry.ExerciseName, carry.IsOwnExercise, CX37aItems(carry.History)));
        Assert.HasCount(1, carry.Records);
        var never = await CX37aReadAsync(client, library.Raise.Id);
        Assert.AreEqual((true, "Élévations latérales", 0, 0, 0), (never.IsAllowed, never.ExerciseName, never.History.Total, never.History.Items.Count, never.Records.Count));
        var goblet = await CX37aReadAsync(client, library.Goblet.Id);
        Assert.AreEqual((0, 0), (goblet.History.Total, goblet.Records.Count), "Archived and never logged.");

        // A set corrected reads at once with its new numbers, its records too: 62.5 kg × 7 is the PR now.
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        var newest = history.Items[0].WorkoutExecutionId;
        var read = await T9bReadAsync(client, newest);
        var lastSet = read.Own!.Exercises.Single().Sets[^1];
        await AssertStatusAsync(
            await CX36bCorrectAsync(client, newest, lastSet.PerformanceId, read.Own.Version, null, 7, 62.5m),
            HttpStatusCode.OK);
        var corrected = await CX37aReadAsync(client, bench.Id);
        StringAssert.StartsWith(CX37aItems(corrected.History), $"{N9a1Day(days[4])} 4x65 - - 260 | {N9a1Day(days[4])} 7x62.5 - - 437.5 |");
        Assert.AreEqual(
            $"StrongestSet 7x62.5 Kilogram - {N9a1Day(days[4])} | HeaviestWeight 3x65 Kilogram - {N9a1Day(days[3])}",
            T12aList(corrected.Records, bench.Id));

        // Removed, the workout leaves the history and the records together.
        await AssertStatusAsync(
            await T9bRemoveAsync(client, newest, (await T9bReadAsync(client, newest)).Own!.Version), HttpStatusCode.NoContent);
        var afterRemove = await CX37aReadAsync(client, bench.Id);
        Assert.AreEqual(5, afterRemove.History.Total);
        Assert.AreEqual(
            $"StrongestSet 8x60 Kilogram - {N9a1Day(days[0])} | HeaviestWeight 3x65 Kilogram - {N9a1Day(days[3])}",
            T12aList(afterRemove.Records, bench.Id));
        Assert.AreEqual(T12aList(await T9bRecordsAsync(client), bench.Id), T12aList(afterRemove.Records, bench.Id));

        // An unfinished workout's sets are not in it either.
        await N9b2ABuildAsync(client, new N9b2ALift(bench.Id, [new N9b2ADone(1, 90m)]));
        Assert.AreEqual(5, (await CX37aReadAsync(client, bench.Id)).History.Total);
    }

    [TestMethod]
    public async Task CX37aProMaxAndAClientTheHouseInvitedReadSetStrengthAndASwapCountsUnderTheLiftDone()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx37a-strength");
        var house = space.House;
        var library = await N9b1PLibraryAsync(house.Coach!);
        var plank = await CX36SavedAsync(await CX36CreateAsync(house.Coach!, "Plank", "Seconds"));
        var squat = library.Squat.Id;
        using var sami = await N9a1TraineeAsync(house.TenantId, "cx37a-strength-sami@example.test", "Sami", "Aziz", address: "203.0.113.172");
        var plan = await A7EnrollAsync(house.Owner, sami.ProfileId, space.Space.Plan.Offers[0].Id, today);
        await A7PayAsync(house.Owner, plan.Id, N9c1Price, today, Guid.NewGuid());
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx37a-strength-mira@example.test", "Mira", "Fares", address: "203.0.113.173");
        await N9c5OnMaxAsync(space, mira);
        using var jana = await N9a1TraineeAsync(house.TenantId, "cx37a-strength-jana@example.test", "Jana", "Karam", address: "203.0.113.174");
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx37a-strength-rita@example.test", true);
        var resources = await CreateTrainingResourcesAsync(house.Owner, ritaId, 4, 3, today);
        await AssignAsync(house.Owner, ritaId, resources, today);

        // A program's workout on Rita's day 0 and day 7: the approved alternative done in place of the squat prescribed,
        // 60 kg × 8 at RPE 8, then 65 kg × 6 with no RPE.
        await CX37aSwappedProgramSetAsync(rita, resources, 8, 60m, 8m);
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        await CX37aSwappedProgramSetAsync(rita, resources, 6, 65m, null);

        // Rita reads them in the lift done, by `SetStrength`: 60 × 8 is 76, 65 × 6 is 78; not in the lift prescribed.
        var done = await CX37aReadAsync(rita, resources.Alternative.Id);
        Assert.AreEqual(
            $"{N9a1Day(today.AddDays(7))} 6x65 78.000 SetStrength 390 | {N9a1Day(today)} 8x60 76.000 SetStrength 480",
            CX37aItems(done.History));
        Assert.IsTrue(done.History.Items.All(item => item.WasSubstituted && item.PrescribedExerciseId == resources.Exercise.Id));
        Assert.AreEqual(
            $"StrongestSet 6x65 Kilogram 78.000 {N9a1Day(today.AddDays(7))}",
            T12aList(done.Records, resources.Alternative.Id));
        var prescribed = await CX37aReadAsync(rita, resources.Exercise.Id);
        Assert.AreEqual(("Scenario squat", 0, 0), (prescribed.ExerciseName, prescribed.History.Total, prescribed.Records.Count));

        // The coach's read keeps its reading: both sets under both lifts, by the RTS chart and by Epley.
        foreach (var lift in new[] { resources.Exercise.Id, resources.Alternative.Id })
        {
            var coached = await ReadSliceAsync<ExerciseHistoryPage>(
                house.Owner, $"/api/training/clients/{ritaId}/exercises/{lift}/history");
            Assert.AreEqual(
                "6x65 78 Epley | 8x60 RpeChart",
                string.Join(" | ", coached.Items.Select(item =>
                    $"{item.Repetitions}x{T12aLoad(item.Load)} " +
                    (item.EstimateMethodKey == "Epley" ? $"{item.EstimatedOneRepMax:0.###} " : string.Empty) + item.EstimateMethodKey)));
        }

        // On day 7 each logs a workout of their own, a squat of four sets and a plank held 45 s with 10 kg. Pro, Max and
        // the client the house invited read the estimate; Free never does.
        foreach (var (who, caller) in new[] { ("Pro", sami.Client), ("Max", mira.Client), ("the invited client", rita), ("Free", jana.Client) })
        {
            var workout = await CX36bEmptyAsync(caller, (squat, 4), (plank.Id, 1));
            var (_, version) = await CX36bLogEachAsync(
                caller, workout,
                new CX36bSet(null, 6, 65m), new CX36bSet(null, 35, 20m), new CX36bSet(null, 1, 100m), new CX36bSet(null, 10),
                new CX36bSet(45, Load: 10m));
            await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(caller, workout.WorkoutExecutionId, version));

            var read = await CX37aReadAsync(caller, squat);
            var paid = who != "Free";
            Assert.AreEqual(
                paid
                    ? "6x65 78.000 SetStrength | 35x20 40.000 SetStrength | 1x100 100.000 SetStrength | 10x- - -"
                    : "6x65 - - | 35x20 - - | 1x100 - - | 10x- - -",
                string.Join(" | ", read.History.Items.Select(item =>
                    $"{item.Repetitions}x{T12aLoad(item.Load)} {T12aNumber(item.EstimatedOneRepMax)} {item.EstimateMethodKey ?? "-"}")),
                who);
            var day = (await ReadSliceAsync<ClientWorkoutHistoryPage>(caller, "/api/training/me/history")).Items[0].Date;
            Assert.AreEqual(
                $"StrongestSet 1x100 Kilogram {(paid ? "100.000" : "-")} {N9a1Day(day)} | MostReps 10x- - - {N9a1Day(day)}",
                T12aList(read.Records, squat),
                who);
            Assert.AreEqual(T12aList(await T9bRecordsAsync(caller), squat), T12aList(read.Records, squat), who);

            // The hold: its time and weight, no estimate, no volume and no record.
            var hold = await CX37aReadAsync(caller, plank.Id);
            Assert.AreEqual(
                "45 10 - - - Seconds",
                string.Join(" | ", hold.History.Items.Select(item =>
                    $"{item.DurationSeconds} {T12aLoad(item.Load)} {T12aNumber(item.EstimatedOneRepMax)} {item.EstimateMethodKey ?? "-"} " +
                    $"{T12aNumber(item.Volume)} {item.LoggedAs}")),
                who);
            Assert.IsEmpty(hold.Records, who);
        }
    }

    [TestMethod]
    public async Task CX37aOnlyATraineeOfTheHouseReadsTheirOwnLiftAndTrainingClosedAnswersItsReasonAlone()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx37a-who", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var squat = library.Squat.Id;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        const string email = "cx37a-who-lina@example.test";
        using var lina = await N9a1TraineeAsync(house.TenantId, email, "Lina", "Saad", address: "203.0.113.175");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx37a-who-jad@example.test", "Jad", "Saliba", address: "203.0.113.176");
        var sled = await T11aAddedAsync(lina.Client, "Sled push", "Strength");
        var jadsOwn = await T11aAddedAsync(jad.Client, "Jad's carry", "Strength");
        await T12aFinishedOwnAsync(lina.Client, (squat, [(5, 100m)]), (sled.ExerciseId, [(10, 80m)]));
        await T12aFinishedOwnAsync(jad.Client, (squat, [(5, 120m)]), (jadsOwn.ExerciseId, [(10, 30m)]));
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx37a-who-zeina@example.test", "Zeina Aoun", "CX37a Who Gym");
        var outsideLift = await CreateExerciseAsync(coach, "Outside squat", [], []);
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx37a-who-karim@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(coach, karimId, today);

        // Lina reads her squat and her sled push; Jad reads only his own.
        Assert.AreEqual(1, (await CX37aReadAsync(lina.Client, squat)).History.Total);
        Assert.AreEqual("5x120", string.Join(" | ", (await CX37aReadAsync(jad.Client, squat)).History.Items.Select(item => $"{item.Repetitions}x{T12aLoad(item.Load)}")));

        // Another trainee's exercise of their own, another space's exercise and none at all: not found.
        await CX37aAssertAsync(jad.Client, sled.ExerciseId, HttpStatusCode.NotFound, "another trainee's exercise of their own");
        await CX37aAssertAsync(lina.Client, outsideLift.Id, HttpStatusCode.NotFound, "another space's exercise");
        await CX37aAssertAsync(lina.Client, Guid.NewGuid(), HttpStatusCode.NotFound, "no exercise");

        // Signed out, the house's staff, a coach's client in their own space, and that client naming the house.
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await CX37aAssertAsync(stranger, squat, HttpStatusCode.Unauthorized, "signed out");
        await CX37aAssertAsync(house.Owner, squat, HttpStatusCode.Forbidden, "the owner");
        await CX37aAssertAsync(house.Coach!, squat, HttpStatusCode.Forbidden, "the coach");
        await CX37aAssertAsync(karim, outsideLift.Id, HttpStatusCode.NotFound, "a coach's client in their own space");
        await CX37aAssertAsync(karim, squat, HttpStatusCode.NotFound, "a coach's client asking for the house's exercise");
        SetTenant(karim, house.TenantId);
        await CX37aAssertAsync(karim, squat, HttpStatusCode.Forbidden, "a coach's client naming the house");
        SetTenant(lina.Client, outside);
        await CX37aAssertAsync(lina.Client, squat, HttpStatusCode.Forbidden, "the trainee naming another space");
        SetTenant(lina.Client, house.TenantId);

        // Blocked, Training is closed: the reason and the name, no records and no sets.
        await N9c1RelationshipAsync(house.Owner, lina.ProfileId, "block");
        var closed = await CX37aReadAsync(lina.Client, squat);
        Assert.AreEqual(
            (false, "RelationshipBlocked", squat, "Back Squat", false, 0, 0, 0),
            (closed.IsAllowed, closed.AccessReason, closed.ExerciseId, closed.ExerciseName, closed.IsOwnExercise, closed.Records.Count,
                closed.History.Total, closed.History.Items.Count));
        await CX37aAssertAsync(lina.Client, jadsOwn.ExerciseId, HttpStatusCode.NotFound, "blocked, another trainee's exercise");
        await N9c1RelationshipAsync(house.Owner, lina.ProfileId, "unblock");
        Assert.IsTrue((await CX37aReadAsync(lina.Client, squat)).IsAllowed);

        // She leaves: refused at the workspace's door.
        await N9a1LeaveAsync(lina.Client, "Trying it alone");
        await CX37aAssertAsync(lina.Client, squat, HttpStatusCode.Forbidden, "a trainee who left");

        // Back the next house week on a new record: the old record's sets are not hers to read here, nor its own exercise.
        N9b1PNextHouseWeek();
        await AssertStatusAsync(await N9a1SignUpAsync(lina.Client, email, "Lina", "Saad"), HttpStatusCode.OK);
        var back = await CX37aReadAsync(lina.Client, squat);
        Assert.AreEqual((true, 0, 0), (back.IsAllowed, back.History.Total, back.Records.Count));
        await CX37aAssertAsync(lina.Client, sled.ExerciseId, HttpStatusCode.NotFound, "the old record's exercise of her own");
        Assert.AreEqual(1, (await CX37aReadAsync(jad.Client, squat)).History.Total, "Jad's never moved.");
    }

    [TestMethod]
    public async Task CX37aTheRecordsListKeepsTwelveLiftsAndSaysHowManyMoreAndThePersonMayAskForThemAll()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx37a-thirteen", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        await N9a1SettingAsync(house.Admin, T11aSetting, "10");
        using var sami = await N9a1TraineeAsync(house.TenantId, "cx37a-thirteen-sami@example.test", "Sami", "Aziz", address: "203.0.113.177");
        var client = sami.Client;
        var own = new List<Guid>();
        for (var index = 1; index <= 9; index++)
        {
            own.Add((await T11aAddedAsync(client, $"Own lift {index}", "Strength")).ExerciseId);
        }

        // Day 0: the lateral raise alone. Day 1: twelve other lifts, the hold among them with no weight.
        await T12aFinishedOwnAsync(client, (library.Raise.Id, [(12, 8m)]));
        N9b1FSetHouseDay(dayZero.AddDays(1));
        await T12aFinishedOwnAsync(
            client,
            [(library.Squat.Id, [(5, 100m)]), (library.Hold.Id, [(10, null)]), (library.Carry.Id, [(20, 40m)]),
                .. own.Select(id => (id, new (int, decimal?)[] { (8, 20m) }))]);

        // Twelve lifts and one more: the raise, the oldest, is left out, for Sami and for TB Gym's coach.
        var twelve = await CX37aRecordsAsync(client);
        Assert.AreEqual((12, 1, false), (CX37aLifts(twelve).Length, twelve.MoreExercises, twelve.StartingLineOnly));
        CollectionAssert.DoesNotContain(CX37aLifts(twelve), library.Raise.Id);
        var staff = await ReadSliceAsync<ClientPersonalRecordsResult>(house.Coach!, $"/api/training/clients/{sami.ProfileId}/personal-records");
        Assert.AreEqual((12, 1), (CX37aLifts(staff).Length, staff.MoreExercises));
        CollectionAssert.AreEqual(CX37aLifts(twelve), CX37aLifts(staff));

        // Asked for all, the thirteen in the list's order, the raise last, and none more; the coach's read takes no `all`.
        var all = await CX37aRecordsAsync(client, "?all=true");
        Assert.AreEqual((13, 0, false), (CX37aLifts(all).Length, all.MoreExercises, all.StartingLineOnly));
        CollectionAssert.AreEqual(CX37aLifts(twelve), CX37aLifts(all).Take(12).ToArray());
        Assert.AreEqual(library.Raise.Id, CX37aLifts(all)[^1]);
        CollectionAssert.AreEqual(twelve.Items.ToArray(), all.Items.Take(twelve.Items.Count).ToArray());
        var staffAll = await ReadSliceAsync<ClientPersonalRecordsResult>(
            house.Coach!, $"/api/training/clients/{sami.ProfileId}/personal-records?all=true");
        Assert.AreEqual((12, 1), (CX37aLifts(staffAll).Length, staffAll.MoreExercises));
        var unasked = await CX37aRecordsAsync(client, "?all=false");
        Assert.AreEqual((12, 1), (CX37aLifts(unasked).Length, unasked.MoreExercises));

        // An exercise of Sami's own opens from the list as its lift.
        var first = await CX37aReadAsync(client, own[0]);
        Assert.AreEqual(("Own lift 1", true, 1), (first.ExerciseName, first.IsOwnExercise, first.History.Total));
    }

    // ---------- helpers ----------

    private static Task<MyExerciseHistoryResult> CX37aReadAsync(HttpClient client, Guid exerciseId, string? query = null) =>
        ReadSliceAsync<MyExerciseHistoryResult>(
            client, $"/api/training/me/exercises/{exerciseId}/history{(query is null ? string.Empty : $"?{query}")}");

    private static async Task CX37aAssertAsync(HttpClient client, Guid exerciseId, HttpStatusCode status, string who) =>
        Assert.AreEqual(status, (await client.GetAsync($"/api/training/me/exercises/{exerciseId}/history")).StatusCode, who);

    private static Task<ClientPersonalRecordsResult> CX37aRecordsAsync(HttpClient client, string query = "") =>
        ReadSliceAsync<ClientPersonalRecordsResult>(client, $"/api/training/me/personal-records{query}");

    /// <summary>The records list's exercises, each once, in its order.</summary>
    private static Guid[] CX37aLifts(ClientPersonalRecordsResult records) =>
        records.Items.Select(item => item.ExerciseId).Distinct().ToArray();

    private static (int Skip, int Take, int Items) CX37aPage(ExerciseHistoryPage page) => (page.Skip, page.Take, page.Items.Count);

    /// <summary>A lift's sets as listed, each "day repsxload estimate method volume".</summary>
    private static string CX37aItems(ExerciseHistoryPage page) => string.Join(
        " | ",
        page.Items.Select(item =>
            $"{N9a1Day(item.Date)} {item.Repetitions}x{T12aLoad(item.Load)} {T12aNumber(item.EstimatedOneRepMax)} " +
            $"{item.EstimateMethodKey ?? "-"} {item.Volume?.ToString("0.###", CultureInfo.InvariantCulture) ?? "-"}"));

    /// <summary>Starts today's session of the program, swaps to the approved alternative, logs its set, and finishes.</summary>
    private static async Task CX37aSwappedProgramSetAsync(
        HttpClient client,
        TrainingResources resources,
        int repetitions,
        decimal load,
        decimal? rpe)
    {
        var (workout, day) = await A3StartTodayAsync(client);
        var exercise = day.Exercises.Single();
        var swapped = await A3SwapAsync(client, workout.Id, exercise.PerformanceId!.Value, resources.Alternative.Id, workout.Version);
        await AssertStatusAsync(swapped, HttpStatusCode.OK);
        var afterSwap = await ReadSlicePayloadAsync<WorkoutExecutionView>(swapped);
        var logged = await A3LogAsync(
            client, workout.Id, exercise.Sets.Single().PerformanceId!.Value, repetitions, load, rpe, afterSwap.Version);
        await A3FinishAsync(client, workout.Id, logged.ExecutionVersion);
    }
}
