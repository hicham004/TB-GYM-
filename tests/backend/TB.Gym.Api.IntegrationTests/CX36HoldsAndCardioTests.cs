using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX36a2, a set's time (TRN-055, STR-025), through its routes and against PostgreSQL: a set of a
/// workout of one's own holds seconds (a hold, with or without a weight) or minutes (cardio) by the way its exercise was
/// added with; the set and correction routes carry the time and refuse it in words outside its way; last time keys by the
/// lift and its way, a timed lift's best its longest; the staff's lift history lists a timed set with no estimate; a time
/// ranks nothing; a workout of one walk counts as a workout done; and only the trainee reaches their sets. Every name and
/// address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX36bRepsOnly = "This exercise is logged in reps and weight.";

    private const string CX36bHoldRange = "A hold lasts 1 second to 60 minutes.";

    private const string CX36bCardioRange = "Cardio lasts 1 to 600 minutes.";

    private const string CX36bCardioAlone = "Cardio is logged in minutes alone.";

    // ---------- logged, read back, corrected; ranking nothing ----------

    [TestMethod]
    public async Task CX36bAHoldAWeightedHoldAndAWalkAreLoggedReadBackCorrectedAndRankNothing()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36b-log", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var plank = await CX36SavedAsync(await CX36CreateAsync(house.Coach!, "Plank", "Seconds"));
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var dalia = await N9a1TraineeAsync(house.TenantId, "cx36b-log-dalia@example.test", "Dalia", "Haddad", address: "192.0.2.41");
        var client = dalia.Client;
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Incline walk", "Conditioning", "Minutes"));

        // Day 0: each exercise added with its way, and the facts the player reads beside it: Plates on the squat alone, the
        // plank bodyweight. A hold of 30 s with 5 kg, a walk of 20 minutes, 5 × 100 kg: the squat's starting line alone.
        var first = await CX36bEmptyAsync(client, (plank.Id, 1), (walk.ExerciseId, 1), (library.Squat.Id, 1));
        Assert.AreEqual(
            "Plank Seconds False True | Incline walk Minutes False False | Back Squat Reps True False",
            string.Join(" | ", first.Exercises.Select(item => $"{item.ExerciseName} {item.LoggedAs} {item.TakesPlates} {item.Bodyweight}")));
        var (firstSaves, firstVersion) = await CX36bLogEachAsync(
            client, first, new CX36bSet(30, Load: 5m), new CX36bSet(1200), new CX36bSet(null, 5, 100m));
        Assert.AreEqual("30 s 5 Kilogram - | 1200 s - | 5 reps 100 Kilogram -", string.Join(" | ", firstSaves.Select(CX36bSave)));
        var firstSummary = (await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, first.WorkoutExecutionId, firstVersion))).FinishSummary!;
        Assert.AreEqual("Back Squat", string.Join(", ", firstSummary.StartingLines.Select(line => line.ExerciseName)));
        Assert.AreEqual((0, "500 Kilogram"), (firstSummary.PersonalRecords.Count, N9b2AVolume(firstSummary.Volume)));

        // Day 1: a hold of 60 s with 10 kg at RPE 8 and one of 90 s, a walk of 25 minutes, and 5 × 110 kg. The squat's is a
        // PR; the heavier hold, the longer one and the walk are no record of any kind, on the save or anywhere after.
        var dayOne = dayZero.AddDays(1);
        N9b1FSetHouseDay(dayOne);
        var second = await CX36bEmptyAsync(client, (plank.Id, 2), (walk.ExerciseId, 1), (library.Squat.Id, 1));
        var id = second.WorkoutExecutionId;
        var (saves, version) = await CX36bLogEachAsync(
            client, second, new CX36bSet(60, Load: 10m, Rpe: 8m), new CX36bSet(90), new CX36bSet(1500), new CX36bSet(null, 5, 110m));
        Assert.AreEqual(
            "60 s 10 Kilogram @8 - | 90 s - | 1500 s - | 5 reps 110 Kilogram StrongestSet",
            string.Join(" | ", saves.Select(CX36bSave)));
        const string logged = "Plank: 1 60 s 10 Kilogram @8, 2 90 s | Incline walk: 1 1500 s | Back Squat: 1 5 reps 110 Kilogram";
        var carryOn = await N9b2ACarryOnAsync(client);
        Assert.AreEqual((logged, version), (CX36bLine(carryOn), carryOn.Version));
        Assert.AreEqual(logged, CX36bLine((await T9bReadAsync(client, id)).Own!));

        var summary = (await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, version))).FinishSummary!;
        Assert.AreEqual("StrongestSet Back Squat", string.Join(", ", summary.PersonalRecords.Select(item => $"{item.Kind} {item.ExerciseName}")));
        Assert.AreEqual((4, 4, "550 Kilogram", 0), (summary.CompletedSetCount, summary.TotalSetCount, N9b2AVolume(summary.Volume), summary.StartingLines.Count));
        var row = (await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items[0];
        Assert.AreEqual((id, 4, 4, "550 Kilogram"), (row.WorkoutExecutionId, row.CompletedSetCount, row.TotalSetCount, N9b2AVolume(row.Volume)));
        Assert.AreEqual("StrongestSet Back Squat", string.Join(", ", row.PersonalRecords.Select(item => $"{item.Kind} {item.ExerciseName}")));
        Assert.AreEqual("Back Squat", string.Join(", ", (await T9bRecordsAsync(client)).Select(item => item.ExerciseName).Distinct()));

        // Corrected: the hold's seconds with its weight and effort sent back, the walk's minutes; the old values are kept.
        var page = await T9bReadAsync(client, id);
        var sets = page.Own!.Exercises.SelectMany(item => item.Sets).Select(item => item.PerformanceId).ToArray();
        page = await N9b2AOkAsync<ClientWorkoutDetailResult>(CX36bCorrectAsync(client, id, sets[0], page.Own.Version, 75, load: 10m, rpe: 8m));
        page = await N9b2AOkAsync<ClientWorkoutDetailResult>(CX36bCorrectAsync(client, id, sets[2], page.Own!.Version, 1800));
        var corrected = page.Own!;
        Assert.AreEqual(
            "Plank: 1 75 s 10 Kilogram @8 (corrected), 2 90 s | Incline walk: 1 1800 s (corrected) | Back Squat: 1 5 reps 110 Kilogram",
            CX36bLine(corrected));
        Assert.AreEqual("10.000 Kilogram 8.0 60", string.Join(" | ", await CX36DCorrectionsAsync(sets[0])));
        Assert.AreEqual("1500", string.Join(" | ", await CX36DCorrectionsAsync(sets[2])));

        // A correction replaces five values: a hold's sent with no time, a walk's with a weight, a squat's with a time.
        foreach (var (what, response, words) in new[]
                 {
                     ("a hold's with no time", await CX36bCorrectAsync(client, id, sets[1], corrected.Version, null, load: 10m), "Type the seconds before logging this set."),
                     ("a walk's with no time", await CX36bCorrectAsync(client, id, sets[2], corrected.Version, null), "Type the minutes before logging this set."),
                     ("a walk's with a weight", await CX36bCorrectAsync(client, id, sets[2], corrected.Version, 1800, load: 5m), CX36bCardioAlone),
                     ("a squat's with a time", await CX36bCorrectAsync(client, id, sets[3], corrected.Version, 30, 5, 110m), CX36bRepsOnly),
                 })
        {
            Assert.AreEqual(words, (await B7bErrorsAsync(response))["set"].Single(), what);
        }

        Assert.AreEqual(corrected.Version, (await T9bReadAsync(client, id)).Own!.Version);

        // The house's coach reads the hold in the lift history with its seconds, and the walk with its minutes: no estimate,
        // no volume, each with the way it was logged.
        Assert.AreEqual(
            $"{N9a1Day(dayOne)} 75 s 10 Kilogram @8 Seconds - - | {N9a1Day(dayOne)} 90 s Seconds - - | {N9a1Day(dayZero)} 30 s 5 Kilogram Seconds - -",
            await CX36bHistoryAsync(house.Coach!, dalia.ProfileId, plank.Id));
        Assert.AreEqual(
            $"{N9a1Day(dayOne)} 1800 s Minutes - - | {N9a1Day(dayZero)} 1200 s Minutes - -",
            await CX36bHistoryAsync(house.Coach!, dalia.ProfileId, walk.ExerciseId));
    }

    // ---------- the refusals ----------

    [TestMethod]
    public async Task CX36bEachWayRefusesWhatItDoesNotHoldInWordsAndKeepsWhatIsTypedWithinItsLimits()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36b-refused", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var plank = await CX36SavedAsync(await CX36CreateAsync(house.Coach!, "Plank", "Seconds"));
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx36b-refused-omar@example.test", "Omar", "Khalil", address: "192.0.2.42");
        var client = omar.Client;
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Incline walk", "Conditioning", "Minutes"));
        var workout = await CX36bEmptyAsync(client, (plank.Id, 1), (walk.ExerciseId, 1), (library.Squat.Id, 1));
        var id = workout.WorkoutExecutionId;
        var version = workout.Version;
        var (hold, walkSet, squatSet) = (
            workout.Exercises[0].Sets[0].PerformanceId,
            workout.Exercises[1].Sets[0].PerformanceId,
            workout.Exercises[2].Sets[0].PerformanceId);

        // Each refusal answers 400 on `set` with its words, ticked or not, and changes nothing.
        foreach (var (what, response, words) in new[]
                 {
                     ("reps on a hold", await CX36bLogAsync(client, id, hold, version, 30, repetitions: 10), "A hold is logged in seconds, not reps."),
                     ("a hold ticked with no seconds", await CX36bLogAsync(client, id, hold, version, null, load: 10m), "Type the seconds before logging this set."),
                     ("a hold of no second", await CX36bLogAsync(client, id, hold, version, 0), CX36bHoldRange),
                     ("a hold of an hour and a second", await CX36bLogAsync(client, id, hold, version, 3_601), CX36bHoldRange),
                     ("the same, not ticked", await CX36bLogAsync(client, id, hold, version, 3_601, isCompleted: false), CX36bHoldRange),
                     ("reps on cardio", await CX36bLogAsync(client, id, walkSet, version, 1_500, repetitions: 10), CX36bCardioAlone),
                     ("a weight on cardio", await CX36bLogAsync(client, id, walkSet, version, 1_500, load: 10m), CX36bCardioAlone),
                     ("an effort on cardio", await CX36bLogAsync(client, id, walkSet, version, 1_500, rpe: 8m), CX36bCardioAlone),
                     ("cardio ticked with no minutes", await CX36bLogAsync(client, id, walkSet, version, null), "Type the minutes before logging this set."),
                     ("59 seconds of cardio", await CX36bLogAsync(client, id, walkSet, version, 59), CX36bCardioRange),
                     ("a minute and a half of cardio", await CX36bLogAsync(client, id, walkSet, version, 90), CX36bCardioRange),
                     ("601 minutes of cardio", await CX36bLogAsync(client, id, walkSet, version, 36_060), CX36bCardioRange),
                     ("a time on a lift in reps", await CX36bLogAsync(client, id, squatSet, version, 30, 5, 100m), CX36bRepsOnly),
                 })
        {
            Assert.AreEqual(words, (await B7bErrorsAsync(response))["set"].Single(), what);
        }

        var unchanged = await N9b2ACarryOnAsync(client);
        Assert.AreEqual(
            (version, "Plank: 1 empty | Incline walk: 1 empty | Back Squat: 1 empty"),
            (unchanged.Version, CX36bLine(unchanged)));

        // At their edges each way takes its time: 1 second and an hour with a weight and an effort; 1 minute and 600. A
        // unit sent with no weight on cardio is not kept; a hold typed and not ticked keeps what was typed.
        foreach (var (setId, seconds, load, rpe) in new (Guid, int, decimal?, decimal?)[]
                 {
                     (hold, 1, null, null),
                     (hold, 3_600, 10m, 8m),
                     (walkSet, 60, null, null),
                     (walkSet, 36_000, null, null),
                 })
        {
            version = (await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, id, setId, version, seconds, load: load, rpe: rpe))).ExecutionVersion;
        }

        var unit = await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, id, walkSet, version, 1_500, unit: "Kilogram"));
        Assert.AreEqual(((int?)1500, (TrainingLoadUnit?)null), (unit.ActualDurationSeconds, unit.ActualLoadUnit));
        version = (await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, id, hold, unit.ExecutionVersion, 45, isCompleted: false))).ExecutionVersion;
        var typed = await N9b2ACarryOnAsync(client);
        Assert.AreEqual(
            (version, "Plank: 1 45 s (not done) | Incline walk: 1 1500 s | Back Squat: 1 empty"),
            (typed.Version, CX36bLine(typed)));
    }

    // ---------- last time ----------

    [TestMethod]
    public async Task CX36bLastTimeKeysByTheLiftAndItsWayReadsEarlierDaysAndATimedLiftsBestIsItsLongest()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36b-last", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var plank = await CX36SavedAsync(await CX36CreateAsync(house.Coach!, "Plank", null));
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx36b-last-lina@example.test", "Lina", "Saad", address: "192.0.2.43");
        var client = lina.Client;

        // Day 0: the plank in reps, as it was logged before its way changed, beside the squat.
        var first = await CX36bEmptyAsync(client, (plank.Id, 1), (library.Squat.Id, 1));
        Assert.AreEqual(SetLogging.Reps, first.Exercises[0].LoggedAs);
        var (_, firstVersion) = await CX36bLogEachAsync(client, first, new CX36bSet(null, 20), new CX36bSet(null, 5, 100m));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, first.WorkoutExecutionId, firstVersion));

        // The house's staff hold the plank in seconds from now. Day 1: a start from day 0's workout brings the plank in
        // seconds with its one set, and the plank in reps is no last time of it; the squat's last time is as before.
        await CX36SavedAsync(await CX36UpdateAsync(house.Coach!, plank.Id, "Plank", "Seconds", plank.Version));
        var dayOne = dayZero.AddDays(1);
        N9b1FSetHouseDay(dayOne);
        var again = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client, first.WorkoutExecutionId));
        Assert.AreEqual(
            $"Plank Seconds 1 none | Back Squat Reps 1 {N9a1Day(dayZero)} best 5 reps 100 Kilogram: 1 5 reps 100 Kilogram",
            string.Join(" | ", again.Exercises.Select(item => $"{item.ExerciseName} {item.LoggedAs} {item.Sets.Count} {CX36bLastTime(item.PreviousPerformance)}")));
        foreach (var _ in Enumerable.Range(0, 2))
        {
            again = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, again.WorkoutExecutionId, again.Exercises[0].PerformanceId, again.Version));
        }

        var (_, againVersion) = await CX36bLogEachAsync(
            client, again, new CX36bSet(45), new CX36bSet(90), new CX36bSet(60, Load: 10m), new CX36bSet(null, 5, 105m));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, again.WorkoutExecutionId, againVersion));

        // Later on day 1, another workout's plank has no last time yet: only earlier days count. It is discarded.
        var sameDay = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        sameDay = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, sameDay.WorkoutExecutionId, plank.Id, sameDay.Version));
        Assert.AreEqual("none", CX36bLastTime(sameDay.Exercises.Single().PreviousPerformance));
        await AssertStatusAsync(await T9aDiscardAsync(client, sameDay.WorkoutExecutionId, sameDay.Version), HttpStatusCode.NoContent);

        // Day 2: last time is day 1's, each set with its time; its best is the longest hold, not the heavier one.
        N9b1FSetHouseDay(dayOne.AddDays(1));
        var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, next.WorkoutExecutionId, plank.Id, next.Version));
        var previous = next.Exercises.Single().PreviousPerformance;
        Assert.AreEqual($"{N9a1Day(dayOne)} best 90 s: 1 45 s, 2 90 s, 3 60 s 10 Kilogram", CX36bLastTime(previous));
        Assert.AreEqual(((int?)90, (decimal?)null, (int?)null), (previous!.DurationSeconds, previous.BestLoad, previous.Repetitions));
    }

    // ---------- a walk counts ----------

    [TestMethod]
    public async Task CX36bAWorkoutOfOneWalkCountsOnceAsAWorkoutDoneWithOneSetAndNoVolume()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36b-walk", withCoach: true);
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx36b-walk-nour@example.test", "Nour", "Fares", address: "192.0.2.44");
        var client = nour.Client;
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Incline walk", "Conditioning", "Minutes"));

        var workout = await CX36bEmptyAsync(client, (walk.ExerciseId, 1));
        var (_, version) = await CX36bLogEachAsync(client, workout, new CX36bSet(1_500));
        var summary = (await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, workout.WorkoutExecutionId, version))).FinishSummary!;
        Assert.AreEqual(
            (1, 1, 0, 0, 0),
            (summary.CompletedSetCount, summary.TotalSetCount, summary.Volume.Count, summary.PersonalRecords.Count, summary.StartingLines.Count));

        // Today's plate, the week's standing (the logger's own), the week's day, Progress and the history: one workout.
        Assert.AreEqual(1, (await N9b2ATodayAsync(client)).Week!.TrainedToday);
        var week = await ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week");
        Assert.AreEqual((WeekStandingKind.Logger, 1), (week.Standing!.Kind, week.Standing.Done));
        Assert.AreEqual((1, 1), await T9bWeekDayAsync(client, today));
        Assert.AreEqual((1, 1), await T9bOwnProgressAsync(client));
        var row = (await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items.Single();
        Assert.AreEqual(
            (workout.WorkoutExecutionId, 1, 1, 0, 0),
            (row.WorkoutExecutionId, row.CompletedSetCount, row.TotalSetCount, row.Volume.Count, row.PersonalRecords.Count));
        Assert.IsEmpty(await T9bRecordsAsync(client));
    }

    // ---------- who reaches a set ----------

    [TestMethod]
    public async Task CX36bOnlyTheTraineeReachesTheirTimedSetsAndTwoSavesUnderOneVersionKeepOne()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx36b-reach");
        var house = max.House;
        var plank = await CX36SavedAsync(await CX36CreateAsync(house.Coach!, "Plank", "Seconds"));
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        const string email = "cx36b-reach-lina@example.test";
        using var lina = await N9a1TraineeAsync(house.TenantId, email, "Lina", "Saad", address: "192.0.2.45");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx36b-reach-jad@example.test", "Jad", "Saliba", address: "192.0.2.46");
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(lina.Client, "Incline walk", "Conditioning", "Minutes"));
        var workout = await CX36bEmptyAsync(lina.Client, (plank.Id, 1), (walk.ExerciseId, 1));
        var id = workout.WorkoutExecutionId;
        var (hold, walkSet) = (workout.Exercises[0].Sets[0].PerformanceId, workout.Exercises[1].Sets[0].PerformanceId);

        // Signed out: 401. The house's staff: 403. Another trainee: missing. A member of another space sending the
        // house's X-Tenant-Id: refused before any code.
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await CX36bLogAsync(anonymous, id, hold, workout.Version, 45), HttpStatusCode.Unauthorized);
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await AssertStatusAsync(await CX36bLogAsync(staff, id, hold, workout.Version, 45), HttpStatusCode.Forbidden);
        }

        await AssertStatusAsync(await CX36bLogAsync(jad.Client, id, hold, workout.Version, 45), HttpStatusCode.NotFound);
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "cx36b-reach-zeina@example.test", "Zeina Rahme", "CX36b Reach Gym");
        SetTenant(zeina, house.TenantId);
        await AssertStatusAsync(await CX36bLogAsync(zeina, id, hold, workout.Version, 45), HttpStatusCode.Forbidden);
        SetTenant(zeina, zeinaSpace);

        // A trainee of the house who is also that coach's client: in the coach's space, their house workout is missing.
        const string nourEmail = "cx36b-reach-nour@example.test";
        using var nour = await N9a1TraineeAsync(house.TenantId, nourEmail, "Nour", "Fares", address: "192.0.2.47");
        var nours = await CX36bEmptyAsync(nour.Client, (plank.Id, 1));
        var nourThere = await InviteAndAcceptAsync(zeina, nour.Client, nourEmail, newAccount: false);
        await CreateFreeTrainingEnrollmentAsync(zeina, nourThere, today);
        SetTenant(nour.Client, zeinaSpace);
        await AssertStatusAsync(
            await CX36bLogAsync(nour.Client, nours.WorkoutExecutionId, nours.Exercises[0].Sets[0].PerformanceId, nours.Version, 45),
            HttpStatusCode.NotFound);
        SetTenant(nour.Client, house.TenantId);
        Assert.AreEqual("Plank: 1 empty", CX36bLine(await N9b2ACarryOnAsync(nour.Client)));

        // Training closed (the house blocks her): 403; open again, the set is as it was.
        await B4aSetBlockedAsync(house.Owner, lina.ProfileId, blocked: true);
        await AssertStatusAsync(await CX36bLogAsync(lina.Client, id, hold, workout.Version, 45), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, lina.ProfileId, blocked: false);
        Assert.AreEqual("Plank: 1 empty | Incline walk: 1 empty", CX36bLine(await N9b2ACarryOnAsync(lina.Client)));

        // Two saves of one set under one version: one is kept, the other told the workout changed.
        await RefreshCsrfAsync(lina.Client);
        var answers = await Task.WhenAll(
            lina.Client.PutAsJsonAsync($"{N9b2AWorkoutsUrl}/{id}/sets/{hold}", CX36bBody(workout.Version, 45)),
            lina.Client.PutAsJsonAsync($"{N9b2AWorkoutsUrl}/{id}/sets/{hold}", CX36bBody(workout.Version, 50)));
        CollectionAssert.AreEquivalent(
            new[] { HttpStatusCode.OK, HttpStatusCode.Conflict },
            answers.Select(answer => answer.StatusCode).ToArray());
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(answers.Single(answer => answer.StatusCode == HttpStatusCode.Conflict)));
        var kept = await N9b2ACarryOnAsync(lina.Client);
        Assert.IsTrue(
            CX36bLine(kept) is "Plank: 1 45 s | Incline walk: 1 empty" or "Plank: 1 50 s | Incline walk: 1 empty",
            CX36bLine(kept));
        var walked = await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(lina.Client, id, walkSet, kept.Version, 1_500));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(lina.Client, id, walked.ExecutionVersion));

        // A trainee Max coaches logs a hold and a walk in a workout of their own.
        await N9c5OnMaxAsync(max, jad);
        var jadsWalk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(jad.Client, "Treadmill walk", "Conditioning", "Minutes"));
        var jads = await CX36bEmptyAsync(jad.Client, (plank.Id, 1), (jadsWalk.ExerciseId, 1));
        var (jadSaves, jadVersion) = await CX36bLogEachAsync(jad.Client, jads, new CX36bSet(45, Load: 20m), new CX36bSet(1_800));
        Assert.AreEqual("45 s 20 Kilogram - | 1800 s -", string.Join(" | ", jadSaves.Select(CX36bSave)));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(jad.Client, jads.WorkoutExecutionId, jadVersion));

        // A trainee who left is refused before any code; back on a new record, the old record's workout is missing.
        var finished = await T9bReadAsync(lina.Client, id);
        await N9a1LeaveAsync(lina.Client, "Trying it alone");
        await AssertStatusAsync(await CX36bCorrectAsync(lina.Client, id, walkSet, finished.Own!.Version, 1_800), HttpStatusCode.Forbidden);
        N9b1PNextHouseWeek();
        var back = await N9a1SignUpAsync(lina.Client, email, "Lina", "Saad");
        await AssertStatusAsync(back, HttpStatusCode.OK);
        await AssertStatusAsync(await CX36bCorrectAsync(lina.Client, id, walkSet, finished.Own.Version, 1_800), HttpStatusCode.NotFound);
        await AssertStatusAsync(await lina.Client.GetAsync($"{N9b2AWorkoutsUrl}/{id}"), HttpStatusCode.NotFound);
    }

    // ---------- the way a running workout keeps ----------

    [TestMethod]
    public async Task CX36bARunningWorkoutKeepsTheWayItsExerciseWasAddedWithAndTheNextAddTakesTheNewOne()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36b-kept", withCoach: true);
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var rima = await N9a1TraineeAsync(house.TenantId, "cx36b-kept-rima@example.test", "Rima", "Khoury", address: "192.0.2.48");
        var client = rima.Client;
        var wall = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Wall sit", "Strength", "Seconds"));
        var workout = await CX36bEmptyAsync(client, (wall.ExerciseId, 1));
        var id = workout.WorkoutExecutionId;

        // The way changes while no set of it is logged; the running workout keeps seconds, and takes a hold's 45 s.
        var minutes = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, wall.ExerciseId, new { name = "Wall sit", version = wall.Version, logging = "Minutes" }));
        Assert.AreEqual(ExerciseLogging.Minutes, minutes.Logging);
        var kept = await N9b2ACarryOnAsync(client);
        Assert.AreEqual(SetLogging.Seconds, kept.Exercises.Single().LoggedAs);
        var typed = await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, id, kept.Exercises[0].Sets[0].PerformanceId, kept.Version, 45, isCompleted: false));

        // Taken away and added again, it comes in minutes: 45 s is no cardio, 20 minutes is.
        var removed = await N9b2AOkAsync<OwnWorkoutView>(N9b2ARemoveExerciseAsync(client, id, kept.Exercises[0].PerformanceId, typed.ExecutionVersion));
        var again = await CX36bAddAsync(client, removed, wall.ExerciseId, 1);
        Assert.AreEqual(SetLogging.Minutes, again.Exercises.Single().LoggedAs);
        var set = again.Exercises[0].Sets[0].PerformanceId;
        Assert.AreEqual(CX36bCardioRange, (await B7bErrorsAsync(await CX36bLogAsync(client, id, set, again.Version, 45)))["set"].Single());
        await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(client, id, set, again.Version, 1_200));
        Assert.AreEqual("Wall sit: 1 1200 s", CX36bLine(await N9b2ACarryOnAsync(client)));
    }

    // ---------- helpers ----------

    /// <summary>A set's save as the player sends it, with the time as <c>durationSeconds</c>; a unit only with a weight unless given.</summary>
    private static object CX36bBody(
        uint version,
        int? seconds,
        int? repetitions = null,
        decimal? load = null,
        decimal? rpe = null,
        bool isCompleted = true,
        string? unit = null) => new
        {
            repetitions,
            load,
            loadUnit = unit ?? (load is null ? null : "Kilogram"),
            rpe,
            rir = (decimal?)null,
            isCompleted,
            clientNote = (string?)null,
            version,
            durationSeconds = seconds,
        };

    private static async Task<HttpResponseMessage> CX36bLogAsync(
        HttpClient client,
        Guid workoutId,
        Guid setId,
        uint version,
        int? seconds,
        int? repetitions = null,
        decimal? load = null,
        decimal? rpe = null,
        bool isCompleted = true,
        string? unit = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PutAsJsonAsync(
            $"{N9b2AWorkoutsUrl}/{workoutId}/sets/{setId}",
            CX36bBody(version, seconds, repetitions, load, rpe, isCompleted, unit));
    }

    /// <summary>A correction as the correction sheet sends it: the five values, what is not sent cleared.</summary>
    private static async Task<HttpResponseMessage> CX36bCorrectAsync(
        HttpClient client,
        Guid workoutId,
        Guid setId,
        uint version,
        int? seconds,
        int? repetitions = null,
        decimal? load = null,
        decimal? rpe = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PutAsJsonAsync(
            $"{N9b2AWorkoutsUrl}/{workoutId}/sets/{setId}/correction",
            new { repetitions, load, loadUnit = load is null ? null : "Kilogram", rpe, rir = (decimal?)null, version, durationSeconds = seconds });
    }

    /// <summary>Adds an exercise to a running workout of one's own with this many empty sets.</summary>
    private static async Task<OwnWorkoutView> CX36bAddAsync(HttpClient client, OwnWorkoutView workout, Guid exerciseId, int sets)
    {
        workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, workout.WorkoutExecutionId, exerciseId, workout.Version));
        var performanceId = workout.Exercises[^1].PerformanceId;
        foreach (var _ in Enumerable.Range(0, sets))
        {
            workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(client, workout.WorkoutExecutionId, performanceId, workout.Version));
        }

        return workout;
    }

    /// <summary>Starts a workout of one's own and adds each exercise with this many empty sets, in order.</summary>
    private static async Task<OwnWorkoutView> CX36bEmptyAsync(HttpClient client, params (Guid ExerciseId, int Sets)[] lifts)
    {
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        foreach (var (exerciseId, sets) in lifts)
        {
            workout = await CX36bAddAsync(client, workout, exerciseId, sets);
        }

        return workout;
    }

    /// <summary>Saves every set of the workout in order, ticked, as typed; each save, and the version after the last.</summary>
    private static async Task<(List<WorkoutSetSaveView> Saves, uint Version)> CX36bLogEachAsync(
        HttpClient client,
        OwnWorkoutView workout,
        params CX36bSet[] typed)
    {
        var sets = workout.Exercises.SelectMany(item => item.Sets).ToArray();
        Assert.HasCount(sets.Length, typed);
        var saves = new List<WorkoutSetSaveView>();
        var version = workout.Version;
        for (var index = 0; index < sets.Length; index++)
        {
            var set = typed[index];
            var save = await N9b2AOkAsync<WorkoutSetSaveView>(CX36bLogAsync(
                client, workout.WorkoutExecutionId, sets[index].PerformanceId, version, set.Seconds, set.Repetitions, set.Load, set.Rpe));
            saves.Add(save);
            version = save.ExecutionVersion;
        }

        return (saves, version);
    }

    /// <summary>The staff's read of a client's lift history, one "day set way estimate volume" per set, as listed.</summary>
    private static async Task<string> CX36bHistoryAsync(HttpClient staff, Guid clientProfileId, Guid exerciseId)
    {
        var history = await ReadSliceAsync<ExerciseHistoryPage>(
            staff, $"/api/training/clients/{clientProfileId}/exercises/{exerciseId}/history");
        return string.Join(" | ", history.Items.Select(item =>
            $"{N9a1Day(item.Date)} {CX36bTyped(item.DurationSeconds, item.Repetitions, item.Load, item.LoadUnit, item.Rpe)} {item.LoggedAs} " +
            $"{item.EstimatedOneRepMax?.ToString(CultureInfo.InvariantCulture) ?? "-"} {item.Volume?.ToString(CultureInfo.InvariantCulture) ?? "-"}"));
    }

    /// <summary>A workout of one's own on one line: each exercise, then each set as typed.</summary>
    private static string CX36bLine(OwnWorkoutView workout) => string.Join(" | ", workout.Exercises.Select(exercise =>
        $"{exercise.ExerciseName}: " + string.Join(", ", exercise.Sets.Select(set =>
            $"{set.Position} {CX36bTyped(set.ActualDurationSeconds, set.ActualRepetitions, set.ActualLoad, set.ActualLoadUnit, set.ActualRpe)}" +
            (set.IsCompleted || (set.ActualDurationSeconds is null && set.ActualRepetitions is null && set.ActualLoad is null) ? string.Empty : " (not done)") +
            (set.IsCorrected ? " (corrected)" : string.Empty)))));

    /// <summary>A save as typed, then its record's kind or "-".</summary>
    private static string CX36bSave(WorkoutSetSaveView save) =>
        $"{CX36bTyped(save.ActualDurationSeconds, save.ActualRepetitions, save.ActualLoad, save.ActualLoadUnit, save.ActualRpe)} " +
        (save.RecordKind?.ToString() ?? (save.IsPersonalRecord ? "a record with no kind" : "-"));

    /// <summary>Last time on one line: its day and best set, then each set, or "none".</summary>
    private static string CX36bLastTime(PreviousExercisePerformanceView? previous) => previous is null
        ? "none"
        : $"{N9a1Day(previous.Date)} best {CX36bTyped(previous.DurationSeconds, previous.Repetitions, previous.BestLoad, previous.Unit, previous.Rpe)}: " +
          string.Join(", ", (previous.Sets ?? []).Select(set =>
              $"{set.Position} {CX36bTyped(set.DurationSeconds, set.Repetitions, set.Load, set.LoadUnit, set.Rpe)}"));

    /// <summary>A set as typed: "60 s 10 Kilogram @8", "5 reps 100 Kilogram", "1500 s", or "empty".</summary>
    private static string CX36bTyped(int? seconds, int? repetitions, decimal? load, TrainingLoadUnit? unit, decimal? rpe)
    {
        var parts = new List<string>();
        if (seconds is { } time)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"{time} s"));
        }

        if (repetitions is { } reps)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"{reps} reps"));
        }

        if (load is { } weight)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"{weight:0.##} {unit}"));
        }

        if (rpe is { } effort)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"@{effort:0.#}"));
        }

        return parts.Count == 0 ? "empty" : string.Join(" ", parts);
    }

    /// <summary>A set as the trainee types it: a time in seconds, or reps and a weight in kilograms, with an effort.</summary>
    private sealed record CX36bSet(int? Seconds, int? Repetitions = null, decimal? Load = null, decimal? Rpe = null);
}
