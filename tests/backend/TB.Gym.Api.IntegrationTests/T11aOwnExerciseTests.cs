using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T11a (LIB-008, decision D4) through its routes: a trainee of the house adds an exercise of their
/// own, renames it, gives it another type until a set is logged on it, and removes it (archived once a workout names it,
/// deleted otherwise). It is logged in their own workouts and routines and counts for history, records and last time as
/// any exercise does; no staff read, pool read, program, loader or other trainee ever returns it. The house's setting
/// switches it on and caps how many are kept. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T11aUrl = "/api/exercise-library/me/own";

    private const string T11aSetting = "OwnExercisesPerTrainee";

    private static readonly string[] T11aRouteNames = ["GetOwnExercises", "AddOwnExercise", "ChangeOwnExercise", "RemoveOwnExercise"];

    private static readonly string[] T11aExerciseParameter = ["exerciseId"];

    private static readonly string[] T11aRaceKept = ["Exercise 1", "Exercise A"];

    private static readonly (string Code, string Message) T11aNameTaken =
        ("own_exercise_name_taken", "You already have an exercise of your own with that name.");

    private static readonly (string Code, string Message) T11aTypeLocked =
        ("own_exercise_type_locked", "Sets are logged on this exercise, so its type stays as it is.");

    private static readonly (string Code, string Message) T11aStale =
        ("concurrency_conflict", "The exercise was changed by another request.");

    private const string T11aNameWords = "Give the exercise a name of 2 to 80 characters.";

    [TestMethod]
    public async Task T11aAAddReadRenameRetypeAndRemoveAnExerciseOfOnesOwn()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-add", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-add-dalia@example.test", address: "203.0.113.230");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");

        var empty = await T11aListAsync(client);
        Assert.AreEqual(("", 7, 0, true), (T11aNames(empty), empty.Limit, empty.Used, empty.CanAdd));

        // A name of the library's is one's own too: the library's name is unique among the library's rows alone.
        var zercher = await T11aAddedAsync(client, "  Zercher carry ", "Conditioning");
        Assert.AreEqual(
            ("Zercher carry", ExerciseClassification.Conditioning, false),
            (zercher.Name, zercher.Type, zercher.IsLogged));
        Assert.AreEqual(T11aNameTaken, await A7ConflictAsync(await T11aAddAsync(client, "ZERCHER CARRY", "Strength")));
        Assert.AreEqual(T11aNameWords, await A7FieldErrorAsync(await T11aAddAsync(client, " a ", "Strength"), "name"));
        Assert.AreEqual(T11aNameWords, await A7FieldErrorAsync(await T11aAddAsync(client, new string('a', 81), "Strength"), "name"));
        Assert.AreEqual("Choose the exercise's type.", await A7FieldErrorAsync(await T11aAddAsync(client, "Sled push", null), "type"));

        var sled = await T11aAddedAsync(client, "Sled push", "Strength");
        var list = await T11aListAsync(client);
        Assert.AreEqual(("Sled push | Zercher carry", 7, 2, true), (T11aNames(list), list.Limit, list.Used, list.CanAdd));
        Assert.AreEqual(T11aRead(sled), T11aRead(list.Exercises[0]));

        // Renamed and given another type in one change while nothing is logged on it; what stands writes nothing.
        var dragged = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, sled.ExerciseId, new { name = " Sled drag ", type = "Conditioning", version = sled.Version }));
        Assert.AreEqual(("Sled drag", ExerciseClassification.Conditioning), (dragged.Name, dragged.Type));
        Assert.AreNotEqual(sled.Version, dragged.Version);
        var same = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled drag", version = 1u }));
        Assert.AreEqual(T11aRead(dragged), T11aRead(same));
        Assert.AreEqual(T11aStale, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled walk", version = sled.Version })));
        Assert.AreEqual(T11aNameTaken, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "zercher CARRY", version = dragged.Version })));
        Assert.AreEqual(T11aNameWords, await A7FieldErrorAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "", version = dragged.Version }), "name"));

        // Removed with nothing naming it: deleted outright. Again, or changed, it is missing; its name is free.
        Assert.AreEqual(T11aStale, await A7ConflictAsync(await T11aRemoveAsync(client, sled.ExerciseId, sled.Version)));
        await AssertStatusAsync(await T11aRemoveAsync(client, sled.ExerciseId, dragged.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(0L, await T11aRowsAsync(sled.ExerciseId));
        await AssertStatusAsync(await T11aRemoveAsync(client, sled.ExerciseId, dragged.Version), HttpStatusCode.NotFound);
        await AssertStatusAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Gone", version = dragged.Version }), HttpStatusCode.NotFound);
        await T11aAddedAsync(client, "SLED DRAG", "Power");
        list = await T11aListAsync(client);
        Assert.AreEqual(("SLED DRAG | Zercher carry", 2), (T11aNames(list), list.Used));
    }

    [TestMethod]
    public async Task T11aAnExerciseOfOnesOwnIsLoggedAndCountsForHistoryRecordsAndLastTime()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-log", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-log-dalia@example.test", address: "203.0.113.231");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var sled = await T11aAddedAsync(client, "Sled push", "Strength");

        var done = await T9bFinishedOwnAsync(
            client,
            new N9b2ALift(sled.ExerciseId, [new N9b2ADone(8, 120m), new N9b2ADone(6, 140m)]),
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var workoutId = done.Own!.WorkoutExecutionId;
        Assert.AreEqual("Sled push", done.Own.Exercises[0].ExerciseName);

        // Logged: its type stays, its name may still change, and the list says so.
        var logged = (await T11aListAsync(client)).Exercises.Single();
        Assert.IsTrue(logged.IsLogged);
        Assert.AreEqual(T11aTypeLocked, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled push", type = "Power", version = logged.Version })));
        var renamed = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, sled.ExerciseId, new { name = "Heavy sled push", type = "Strength", version = logged.Version }));
        Assert.AreEqual(("Heavy sled push", ExerciseClassification.Strength, true), (renamed.Name, renamed.Type, renamed.IsLogged));

        // History keeps the name as logged; the records name it as the trainee does now, for them and for TB Gym's coach.
        Assert.AreEqual("Sled push", (await T9bReadAsync(client, workoutId)).Own!.Exercises[0].ExerciseName);
        var mine = await ReadSliceAsync<ClientPersonalRecordsResult>(client, "/api/training/me/personal-records");
        // 140 × 6 (168.000) is both the strongest and the heaviest sled set: one standing record (T12a).
        Assert.AreEqual("Heavy sled push 6x140", T11aRecords(mine, sled.ExerciseId));
        Assert.AreEqual("Back Squat 5x100", T11aRecords(mine, library.Squat.Id));
        var coachReads = await ReadSliceAsync<ClientPersonalRecordsResult>(
            house.Coach!, $"/api/training/clients/{dalia.ProfileId}/personal-records");
        Assert.AreEqual(T11aRecords(mine, sled.ExerciseId), T11aRecords(coachReads, sled.ExerciseId));
        var history = await ReadSliceAsync<ExerciseHistoryPage>(
            house.Coach!, $"/api/training/clients/{dalia.ProfileId}/exercises/{sled.ExerciseId}/history");
        Assert.AreEqual(
            (2, "8x120, 6x140"),
            (history.Total, string.Join(", ", history.Items.OrderBy(item => item.Load).Select(item => $"{item.Repetitions}x{item.Load:0}"))));

        // Last time, the next day (last time reads earlier days alone), in the next workout that takes it.
        N9b1FSetHouseDay(today.AddDays(1));
        var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, next.WorkoutExecutionId, sled.ExerciseId, next.Version));
        var previous = next.Exercises[0].PreviousPerformance
            ?? throw new AssertFailedException("The sled push has no last time.");
        Assert.AreEqual(
            ("Heavy sled push", today, (decimal?)140m, "8x120, 6x140"),
            (next.Exercises[0].ExerciseName, previous.Date, previous.BestLoad,
                string.Join(", ", (previous.Sets ?? []).Select(set => $"{set.Repetitions}x{set.Load:0}"))));
        await AssertStatusAsync(await T9aDiscardAsync(client, next.WorkoutExecutionId, next.Version), HttpStatusCode.NoContent);
    }

    [TestMethod]
    public async Task T11aARoutineKeepsAnExerciseOfOnesOwnUntilItIsRemoved()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-routine", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-routine-dalia@example.test", address: "203.0.113.232");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var sled = await T11aAddedAsync(client, "Sled push", "Strength");
        var done = await T9bFinishedOwnAsync(
            client,
            new N9b2ALift(sled.ExerciseId, [new N9b2ADone(8, 120m), new N9b2ADone(8, 120m)]),
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var workoutId = done.Own!.WorkoutExecutionId;

        var routine = await T10aSavedAsync(client, "Push day", workoutId);
        Assert.AreEqual(("Sled push 2, Back Squat 1", true), (T10aSteps(routine), routine.Exercises.All(item => item.InUse)));
        R31Tick();
        var started = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, routine.RoutineId));
        Assert.AreEqual("Sled push, Back Squat", string.Join(", ", started.Exercises.Select(item => item.ExerciseName)));
        await AssertStatusAsync(await T9aDiscardAsync(client, started.WorkoutExecutionId, started.Version), HttpStatusCode.NoContent);
        var again = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client, workoutId));
        Assert.AreEqual("Sled push, Back Squat", string.Join(", ", again.Exercises.Select(item => item.ExerciseName)));
        await AssertStatusAsync(await T9aDiscardAsync(client, again.WorkoutExecutionId, again.Version), HttpStatusCode.NoContent);

        // Removed while workouts and a routine name it: archived, never deleted. It leaves the list and the count, history
        // keeps its name, the routine shows it out of use and a start leaves it out, as an archived library exercise.
        var kept = (await T11aListAsync(client)).Exercises.Single();
        await AssertStatusAsync(await T11aRemoveAsync(client, sled.ExerciseId, kept.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(1L, await T11aRowsAsync(sled.ExerciseId, archived: true));
        var list = await T11aListAsync(client);
        Assert.AreEqual(("", 0, true), (T11aNames(list), list.Used, list.CanAdd));
        Assert.AreEqual("Sled push", (await T9bReadAsync(client, workoutId)).Own!.Exercises[0].ExerciseName);
        var read = (await T10aListAsync(client)).Routines.Single();
        Assert.AreEqual(
            "Sled push 2 False, Back Squat 1 True",
            string.Join(", ", read.Exercises.OrderBy(item => item.Position).Select(item => $"{item.ExerciseName} {item.Sets} {item.InUse}")));
        R31Tick();
        var withoutIt = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, routine.RoutineId));
        Assert.AreEqual("Back Squat", string.Join(", ", withoutIt.Exercises.Select(item => item.ExerciseName)));
        await AssertStatusAsync(
            await N9b2AAddExerciseAsync(client, withoutIt.WorkoutExecutionId, sled.ExerciseId, withoutIt.Version),
            HttpStatusCode.NotFound);

        // Its name is free again: a new one under it is another exercise.
        var fresh = await T11aAddedAsync(client, "sled PUSH", "Strength");
        Assert.AreNotEqual(sled.ExerciseId, fresh.ExerciseId);
    }

    [TestMethod]
    public async Task T11aTheCapCountsTheExercisesKeptOnEveryPlanAndARemovedOneFreesItsPlace()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-cap", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-cap-dalia@example.test", address: "203.0.113.233");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "2");
        var first = await T11aAddedAsync(client, "Exercise 1", "Strength");
        await T11aAddedAsync(client, "Exercise 2", "Strength");
        var full = ("own_exercise_limit", "You can keep 2 exercises of your own. Remove one to add another.");
        Assert.AreEqual(full, await A7ConflictAsync(await T11aAddAsync(client, "Exercise 3", "Strength")));
        var list = await T11aListAsync(client);
        Assert.AreEqual((2, 2, false), (list.Limit, list.Used, list.CanAdd));

        // A removed one, logged and so archived, frees its place (L11).
        await T9bFinishedOwnAsync(client, new N9b2ALift(first.ExerciseId, [new N9b2ADone(5, 60m)]));
        await AssertStatusAsync(await T11aRemoveAsync(client, first.ExerciseId, first.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(1L, await T11aRowsAsync(first.ExerciseId, archived: true));
        await T11aAddedAsync(client, "Exercise 3", "Strength");

        // The same number on a paid plan (D4).
        var plan = await N9b1FProductAsync(house.Owner, "Pro+ Programs", 4, 45m, "ProPlus");
        var booked = await A7EnrollAsync(house.Owner, dalia.ProfileId, plan.Offers[0].Id, today);
        await A7PayAsync(house.Owner, booked.Id, 45m, today, Guid.NewGuid());
        Assert.AreEqual(full, await A7ConflictAsync(await T11aAddAsync(client, "Exercise 4", "Strength")));

        // Lowered below what she keeps: nothing is locked, each is renamed, only adding is refused.
        await N9a1SettingAsync(house.Admin, T11aSetting, "1");
        list = await T11aListAsync(client);
        Assert.AreEqual(("Exercise 2 | Exercise 3", 1, 2, false), (T11aNames(list), list.Limit, list.Used, list.CanAdd));
        await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, list.Exercises[0].ExerciseId, new { name = "Exercise two", version = list.Exercises[0].Version }));
        Assert.AreEqual(
            ("own_exercise_limit", "You can keep 1 exercise of your own. Remove it to add another."),
            await A7ConflictAsync(await T11aAddAsync(client, "Exercise 4", "Strength")));
    }

    [TestMethod]
    public async Task T11aTwoAddsAtOnceAtTheCapLeaveOne()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-race", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-race-dalia@example.test", address: "203.0.113.234");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "2");
        await T11aAddedAsync(client, "Exercise 1", "Strength");

        // The first add is held at its insert, past its count and holding the trainee's lock; the second, under another
        // name so the name's index cannot decide, waits on that lock and then counts two.
        HttpResponseMessage first;
        HttpResponseMessage second;
        await RefreshCsrfAsync(client);
        RequiredInsertBarrier.Arm("exercise_library.\"Exercises\"", 2);
        try
        {
            var a = client.PostAsJsonAsync(T11aUrl, new { name = "Exercise A", type = "Strength" });
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first add ended before its insert: {(await a).StatusCode}");
            }

            var b = client.PostAsJsonAsync(T11aUrl, new { name = "Exercise B", type = "Strength" });
            await N9b1FAwaitLockWaitAsync("own-exercises", b);
            RequiredInsertBarrier.Disarm();
            first = await a;
            second = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first add's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(first, HttpStatusCode.OK);
        Assert.AreEqual(
            ("own_exercise_limit", "You can keep 2 exercises of your own. Remove one to add another."),
            await A7ConflictAsync(second));
        CollectionAssert.AreEqual(T11aRaceKept, (await T11aListAsync(client)).Exercises.Select(item => item.Name).ToArray());
    }

    [TestMethod]
    public async Task T11aOnlyTheTraineeReachesTheirOwnExercises()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-scope", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-scope-dalia@example.test", address: "203.0.113.235");
        using var jad = await N9a1TraineeAsync(house.TenantId, "t11a-scope-jad@example.test", "Jad", "Saliba", address: "203.0.113.236");
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var sled = await T11aAddedAsync(dalia.Client, "Sled push", "Strength");

        async Task AssertReachAsync(HttpClient caller, HttpStatusCode status, string who, bool listToo = true)
        {
            if (listToo)
            {
                Assert.AreEqual(status, (await caller.GetAsync(T11aUrl)).StatusCode, who);
                Assert.AreEqual(status, (await T11aAddAsync(caller, "Taken", "Strength")).StatusCode, who);
            }

            Assert.AreEqual(status, (await T11aChangeAsync(caller, sled.ExerciseId, new { name = "Taken", version = sled.Version })).StatusCode, who);
            Assert.AreEqual(status, (await T11aRemoveAsync(caller, sled.ExerciseId, sled.Version)).StatusCode, who);
        }

        // Another trainee: hers is as if it did not exist, in his list, on its routes and in his workout; he keeps a
        // "Sled push" of his own beside hers.
        await AssertReachAsync(jad.Client, HttpStatusCode.NotFound, "another trainee", listToo: false);
        Assert.AreEqual(string.Empty, T11aNames(await T11aListAsync(jad.Client)));
        var his = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(jad.Client));
        await AssertStatusAsync(
            await N9b2AAddExerciseAsync(jad.Client, his.WorkoutExecutionId, sled.ExerciseId, his.Version),
            HttpStatusCode.NotFound);
        var jads = await T11aAddedAsync(jad.Client, " SLED push", "Power");
        Assert.AreEqual(("SLED push", "Sled push"), (jads.Name, T11aNames(await T11aListAsync(dalia.Client))));

        // The house's staff: no route here is theirs.
        await AssertReachAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertReachAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");

        // The same trainee as a coach's client in that coach's space: none there.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t11a-scope-zeina@example.test", "Zeina Rahme", "T11a Scope Gym");
        var daliaThere = await InviteAndAcceptAsync(zeina, dalia.Client, "t11a-scope-dalia@example.test", newAccount: false);
        await CreateFreeTrainingEnrollmentAsync(zeina, daliaThere, today);
        SetTenant(dalia.Client, zeinaSpace);
        await AssertReachAsync(dalia.Client, HttpStatusCode.NotFound, "the coach's space");
        SetTenant(dalia.Client, house.TenantId);

        // Blocked: Training is closed, and every route is refused.
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, true);
        await AssertReachAsync(dalia.Client, HttpStatusCode.Forbidden, "blocked");
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, false);

        // Signed out: nothing.
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(T11aUrl)).StatusCode);

        // Switched off: every route is missing and a workout takes none, yet each is kept; on again, there as it was.
        await N9a1SettingAsync(house.Admin, T11aSetting, null);
        await AssertReachAsync(dalia.Client, HttpStatusCode.NotFound, "switched off");
        var hers = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(dalia.Client));
        await AssertStatusAsync(
            await N9b2AAddExerciseAsync(dalia.Client, hers.WorkoutExecutionId, sled.ExerciseId, hers.Version),
            HttpStatusCode.NotFound);
        Assert.AreEqual(1L, await T11aRowsAsync(sled.ExerciseId));
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        Assert.AreEqual(T11aRead(sled), T11aRead((await T11aListAsync(dalia.Client)).Exercises.Single()));

        // Another workspace's exercise, with the setting on: as missing as with it off (N9b2), whatever the filters.
        var zeinas = await CreateExerciseAsync(zeina, "T11a Zeina Squat", [], []);
        await AssertStatusAsync(
            await N9b2AAddExerciseAsync(dalia.Client, hers.WorkoutExecutionId, zeinas.Id, hers.Version),
            HttpStatusCode.NotFound);
        await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(dalia.Client, hers.WorkoutExecutionId, sled.ExerciseId, hers.Version));
    }

    /// <summary>
    /// A removal racing an add of the same never-used exercise to a workout: the add holds the trainee's lock shared up
    /// to its commit, so the removal waits, then sees the workout name it and archives it instead of deleting it.
    /// </summary>
    [TestMethod]
    public async Task T11aARemovalWaitsForAnAddToAWorkoutAndThenArchives()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-remove-race", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-remove-race-dalia@example.test", address: "203.0.113.242");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var sled = await T11aAddedAsync(client, "Sled push", "Strength");
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));

        HttpResponseMessage added;
        HttpResponseMessage removed;
        await RefreshCsrfAsync(client);
        // Two, so the one add is held until disarmed: the barrier lets all go once that many arrive.
        RequiredInsertBarrier.Arm("training.\"WorkoutExercisePerformances\"", 2);
        try
        {
            var add = client.PostAsJsonAsync(
                $"{N9b2AWorkoutsUrl}/{workout.WorkoutExecutionId}/exercises",
                new { exerciseId = sled.ExerciseId, version = workout.Version });
            if (await Task.WhenAny(add, RequiredInsertBarrier.ArrivedAsync(1)) == add)
            {
                Assert.Fail($"The add ended before its insert: {(await add).StatusCode}");
            }

            using var request = new HttpRequestMessage(HttpMethod.Delete, $"{T11aUrl}/{sled.ExerciseId}")
            {
                Content = JsonContent.Create(new { version = sled.Version }),
            };
            var remove = client.SendAsync(request);
            await N9b1FAwaitLockWaitAsync("own-exercises", remove);
            RequiredInsertBarrier.Disarm();
            added = await add;
            removed = await remove;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the add's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(added, HttpStatusCode.OK);
        await AssertStatusAsync(removed, HttpStatusCode.NoContent);
        Assert.AreEqual(1L, await T11aRowsAsync(sled.ExerciseId, archived: true), "Named by the workout, it is archived.");
        Assert.AreEqual("Sled push", (await N9b2ACarryOnAsync(client)).Exercises.Single().ExerciseName);
        Assert.AreEqual(string.Empty, T11aNames(await T11aListAsync(client)));
    }

    /// <summary>
    /// LIB-008: no read of the library but the owner's returns an exercise of one's own: the staff's search, page,
    /// counts, edit and archive, the pool for its owner too, a program, a max, the house's count of exercises in use.
    /// </summary>
    [TestMethod]
    public async Task T11aNoReadButTheOwnersReturnsAnExerciseOfOnesOwn()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-apart", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-apart-dalia@example.test", address: "203.0.113.237");
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var coach = house.Coach!;
        var facets = await B9FacetsAsync(coach, "/api/exercises?facets=true");
        var zercher = await T11aAddedAsync(dalia.Client, "Zercher carry", "Conditioning");
        await T9bFinishedOwnAsync(dalia.Client, new N9b2ALift(zercher.ExerciseId, [new N9b2ADone(20, 60m)]));

        // The staff: their search finds the library's alone, by name or tag; the counts are as before; the page, the
        // edit and the archive find nothing.
        Assert.AreEqual("Zercher Carry", (await A13cSearchAsync(coach, "/api/exercises?query=zercher", patterns: false)).Names);
        Assert.AreEqual(
            "arch hold | Back Squat | Élévations latérales | Goblet Squat | Zercher Carry",
            (await A13cSearchAsync(coach, "/api/exercises?status=Both&take=100", patterns: false)).Names);
        Assert.AreEqual(facets, await B9FacetsAsync(coach, "/api/exercises?facets=true"));
        await AssertStatusAsync(await coach.GetAsync($"/api/exercises/{zercher.ExerciseId}"), HttpStatusCode.NotFound);
        await AssertStatusAsync(await N9b1PArchiveAsync(coach, zercher.ExerciseId, true, zercher.Version), HttpStatusCode.NotFound);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PutAsJsonAsync($"/api/exercises/{zercher.ExerciseId}", N9b1PBody(
                "Zercher carry", "Strength", "Barbell", "Carry", [("FullBody", "Primary")], null, [])),
            HttpStatusCode.NotFound);

        // The pool, its owner's read too: the library's exercises alone.
        Assert.AreEqual("Zercher Carry", N9b1PNames(await N9b1PPageAsync(dalia.Client, "?query=zercher")));
        await AssertStatusAsync(await dalia.Client.GetAsync($"{N9b1PPoolUrl}/{zercher.ExerciseId}"), HttpStatusCode.NotFound);

        // Never in a program, as a lift or a swap, never a library swap; the library's own pass each.
        await AssertStatusAsync(
            await PublishProgramContentAsync(coach, TemplateContent(library.Squat.Id, library.Raise.Id, 8m)),
            HttpStatusCode.OK);
        Assert.AreEqual(
            HttpStatusCode.BadRequest,
            (await PublishProgramContentAsync(coach, TemplateContent(zercher.ExerciseId, library.Squat.Id, 8m))).StatusCode);
        Assert.AreEqual(
            HttpStatusCode.BadRequest,
            (await PublishProgramContentAsync(coach, TemplateContent(library.Squat.Id, zercher.ExerciseId, 8m))).StatusCode);
        var swap = T11aWithVersion(
            N9b1PBody(
                "Back Squat", "Strength", "Barbell", "Squat", [("Quadriceps", "Primary")], null, [],
                alternatives: [(zercher.ExerciseId, "Never")]),
            library.Squat.Version);
        await RefreshCsrfAsync(coach);
        Assert.AreEqual(
            "Every alternative must be an active exercise in this workspace.",
            await A7FieldErrorAsync(await coach.PutAsJsonAsync($"/api/exercises/{library.Squat.Id}", swap), "exercise"));

        // The house's count of exercises in use, which keeps sign-up open (CLI-024 v2), is the library's alone.
        var read = await T4aHouseAsync(house.Admin);
        Assert.AreEqual(4, read.SignUp!.ExercisesInUse);
    }

    /// <summary>
    /// CLI-022 with LIB-008: a client the house invited (not self-directed, no plan of the house's tiers, no sign-up)
    /// who added an exercise of their own keeps the mark on the house, before their workouts are spoken of.
    /// </summary>
    [TestMethod]
    public async Task T11aTheHouseKeepsItsMarkWhileItHoldsAnExerciseOfOnesOwn()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-mark", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(house.Coach!, rana, house.TenantId, "t11a-mark-rana@example.test", "Rana", "Haddad");
        var training = await CreateTrainingResourcesAsync(house.Coach!, ranaId, 8, 1, today);
        await AssignAsync(house.Coach!, ranaId, training, today);
        var sled = await T11aAddedAsync(rana, "Sled push", "Strength");

        // Her coach records a max on the library's squat, never on her own exercise (LIB-008).
        await RecordWorkingMaxAsync(house.Coach!, ranaId, library.Squat.Id, 100m);
        await RefreshCsrfAsync(house.Coach!);
        await AssertStatusAsync(
            await house.Coach!.PostAsJsonAsync($"/api/strength/clients/{ranaId}/maxes", new
            {
                exerciseId = sled.ExerciseId, kind = "CoachWorkingMax", value = 100m, unit = "Kilogram",
                effectiveDate = today, source = "Manual", methodKey = (string?)null,
                methodVersion = (string?)null, sourceWorkoutExecutionId = (Guid?)null, note = (string?)null,
            }),
            HttpStatusCode.NotFound);

        var (code, said) = await N9a1HouseCommandAsync("clear");
        Assert.AreEqual(2, code, said);
        StringAssert.Contains(said, "holds exercises its clients added and keeps its mark.");

        // Removed, with nothing naming it, it is gone and no longer keeps the mark.
        await AssertStatusAsync(await T11aRemoveAsync(rana, sled.ExerciseId, sled.Version), HttpStatusCode.NoContent);
        (_, said) = await N9a1HouseCommandAsync("clear");
        Assert.DoesNotContain("holds exercises its clients added", said);
    }

    /// <summary>
    /// The house library's loader (N9b6) adds the library's exercise beside a trainee's own of the same name and never
    /// touches the trainee's: the library-only filter keeps its name lookup to the library.
    /// </summary>
    [TestMethod]
    public async Task T11aTheLoaderNeverTouchesAnExerciseOfOnesOwn()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-loader", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-loader-dalia@example.test", address: "203.0.113.238");
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        await N9a1SettingAsync(house.Admin, N9b5StorageSetting, "2");
        var bug = await T11aAddedAsync(dalia.Client, "Dead bug", "Mobility");

        var folder = N9b6Folder();
        N9b6WebM(folder, "dead-bug.webm", 1);
        var sheet = N9b6Sheet(
            folder,
            "Dead bug,Mobility and flexibility,No equipment,Rotation,Abdominals,\"Press your back into the floor, then reach.\",dead-bug.webm");
        var loaded = await N9b6RunAsync(await N9a1SlugAsync(house.Owner, house.TenantId), sheet);
        Assert.AreEqual(0, loaded.Code, loaded.Said);
        StringAssert.Contains(loaded.Said, "Added: 1");

        Assert.AreEqual(T11aRead(bug), T11aRead((await T11aListAsync(dalia.Client)).Exercises.Single()));
        var pool = await N9b1PPageAsync(dalia.Client, "?query=dead");
        Assert.AreEqual(("Dead bug", false), (N9b1PNames(pool), pool.Items.Single().Id == bug.ExerciseId));
    }

    [TestMethod]
    public void T11aTheRoutesAreAClientsAloneAndRoutineWrites()
    {
        var routes = A10bApiRoutes().Where(route => T11aRouteNames.Contains(A10bName(route))).ToArray();
        CollectionAssert.AreEquivalent(T11aRouteNames, routes.Select(A10bName).ToArray());
        foreach (var route in routes)
        {
            var name = A10bName(route);
            Assert.StartsWith(T11aUrl, route.RoutePattern.RawText!, name);
            CollectionAssert.AreEqual(
                N9b2ATenantClientPolicy,
                route.Metadata.GetOrderedMetadata<IAuthorizeData>().Select(data => data.Policy).OfType<string>().ToArray(),
                name);
            Assert.IsNull(route.Metadata.GetMetadata<IAllowAnonymous>(), name);
            Assert.IsNull(route.Metadata.GetMetadata<AllowedWhileWorkspaceReadOnly>(), name);
            var methods = route.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.ToArray() ?? [];
            var (method, parameters) = name switch
            {
                "GetOwnExercises" => ("GET", Array.Empty<string>()),
                "AddOwnExercise" => ("POST", Array.Empty<string>()),
                "ChangeOwnExercise" => ("PUT", T11aExerciseParameter),
                _ => ("DELETE", T11aExerciseParameter),
            };
            CollectionAssert.AreEqual(new[] { method }, methods, name);
            CollectionAssert.AreEqual(parameters, route.RoutePattern.Parameters.Select(parameter => parameter.Name).ToArray(), name);
            Assert.AreEqual(method == "GET" ? null : RateLimitPolicies.RoutineWrite, A10bPolicy(route), name);
        }
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> T11aAddAsync(HttpClient client, string name, string? type)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(T11aUrl, new { name, type });
    }

    private static Task<OwnExerciseView> T11aAddedAsync(HttpClient client, string name, string type) =>
        N9b2AOkAsync<OwnExerciseView>(T11aAddAsync(client, name, type));

    /// <summary>A change: <c>{ name, version }</c>, with <c>type</c> or without.</summary>
    private static async Task<HttpResponseMessage> T11aChangeAsync(HttpClient client, Guid exerciseId, object body)
    {
        await RefreshCsrfAsync(client);
        return await client.PutAsJsonAsync($"{T11aUrl}/{exerciseId}", body);
    }

    private static Task<HttpResponseMessage> T11aRemoveAsync(HttpClient client, Guid exerciseId, uint version) =>
        N9b2ADeleteAsync(client, $"{T11aUrl}/{exerciseId}", version);

    private static Task<OwnExercisesView> T11aListAsync(HttpClient client) =>
        ReadSliceAsync<OwnExercisesView>(client, T11aUrl);

    private static string T11aNames(OwnExercisesView list) => string.Join(" | ", list.Exercises.Select(item => item.Name));

    /// <summary>One exercise's records, each "name repsxload", by load.</summary>
    private static string T11aRecords(ClientPersonalRecordsResult records, Guid exerciseId) => string.Join(
        ", ",
        records.Items
            .Where(item => item.ExerciseId == exerciseId)
            .OrderByDescending(item => item.Load)
            .Select(item => $"{item.ExerciseName} {item.Repetitions}x{item.Load:0}"));

    /// <summary>An exercise of one's own as read, whole.</summary>
    private static string T11aRead(OwnExerciseView exercise) =>
        $"{exercise.ExerciseId} {exercise.Name} {exercise.Type} v{exercise.Version} {exercise.IsLogged}";

    /// <summary>How many rows of the exercise table hold this id, archived or not as asked.</summary>
    private Task<long> T11aRowsAsync(Guid exerciseId, bool archived = false) => Phase6CountAsync(
        RequiredDatabaseConnection,
        archived
            ? """SELECT count(*) FROM exercise_library."Exercises" WHERE "Id" = @id AND "IsArchived" """
            : """SELECT count(*) FROM exercise_library."Exercises" WHERE "Id" = @id""",
        exerciseId);

    /// <summary>The library page's body for an update: what it saves, with the version read.</summary>
    private static Dictionary<string, object?> T11aWithVersion(object body, uint version)
    {
        var fields = body.GetType().GetProperties().ToDictionary(property => property.Name, property => property.GetValue(body));
        fields["version"] = version;
        return fields;
    }
}
