using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T10a (TRN-036, decision D9) through its routes: a trainee of the house saves a finished
/// workout of their own as a routine, renames it, gives it another workout's exercises, deletes it and starts a workout
/// from it, which takes its name; a workout of one's own takes a name at its finish. The house's setting switches
/// routines on and caps them on Free; under a paid plan the ceiling is 50, and when it ends every routine stays. Since
/// CX21a the read says what Pro keeps and each routine's best set, in one grouped query. Every name and address here is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T10aRoutinesUrl = "/api/training/me/routines";

    private const string T10aSetting = "RoutinesOnFree";

    private static readonly string[] T10aRouteNames = ["GetMyRoutines", "SaveMyRoutine", "ChangeMyRoutine", "RemoveMyRoutine"];

    private static readonly string[] T10aRoutineParameters = ["routineId"];

    private static readonly string[] T10aRaceKept = ["Routine 1", "Routine A"];

    private static readonly (string Code, string Message) T10aNameTaken =
        ("routine_name_taken", "You already have a routine with this name. Choose another name.");

    private static readonly (string Code, string Message) T10aNothingToStart =
        ("routine_empty", "None of this routine's exercises is in the exercise library now, so there is nothing to start.");

    private static readonly (string Code, string Message) T10aNothingToSave =
        ("routine_empty", "That workout has no exercises in the exercise library now, so there is nothing to save.");

    [TestMethod]
    public async Task T10aASaveReadRenameReplaceAndRemoveARoutine()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-save", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-save-dalia@example.test", address: "203.0.113.210");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");

        // Two sets of the squat done and a third left empty; the raise added and never logged.
        var legs = await T9bFinishedOwnAsync(
            client,
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m), new N9b2ADone(5, 100m), null]),
            new N9b2ALift(library.Raise.Id, [null]));
        var saved = await T10aSavedAsync(client, "  Leg day ", legs.Own!.WorkoutExecutionId);
        Assert.AreEqual(("Leg day", "Back Squat 2, Élévations latérales 1", (DateOnly?)null), (saved.Name, T10aSteps(saved), saved.LastStartedOn));
        Assert.IsTrue(saved.Exercises.All(item => item.InUse));
        var list = await T10aListAsync(client);
        Assert.AreEqual((1, 3, true, true), (list.Routines.Count, list.Limit, list.IsFreeLimit, list.CanSave));
        Assert.AreEqual(T10aRead(saved), T10aRead(list.Routines.Single()));

        // One name per trainee, whatever its case or the spaces around it; a name is needed and at most 60 characters.
        Assert.AreEqual(T10aNameTaken, await A7ConflictAsync(await T10aSaveAsync(client, " LEG DAY ", legs.Own.WorkoutExecutionId)));
        Assert.AreEqual("Give the routine a name.", await A7FieldErrorAsync(await T10aSaveAsync(client, "  ", legs.Own.WorkoutExecutionId), "name"));
        Assert.AreEqual(
            "A routine's name is at most 60 characters.",
            await A7FieldErrorAsync(await T10aSaveAsync(client, new string('a', 61), legs.Own.WorkoutExecutionId), "name"));
        Assert.AreEqual(
            "Choose the finished workout to save as a routine.",
            await A7FieldErrorAsync(await T10aSaveAsync(client, "Nothing", null), "fromWorkoutId"));

        // The same name again writes nothing, whatever version comes; a new one takes the version read.
        var same = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(client, saved.RoutineId, new { name = " Leg day", version = 1u }));
        Assert.AreEqual(T10aRead(saved), T10aRead(same));
        var renamed = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(client, saved.RoutineId, new { name = "leg DAY", version = saved.Version }));
        Assert.AreEqual(("leg DAY", "Back Squat 2, Élévations latérales 1"), (renamed.Name, T10aSteps(renamed)));
        Assert.AreNotEqual(saved.Version, renamed.Version);
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await T10aChangeAsync(client, saved.RoutineId, new { name = "Legs", version = saved.Version })));
        Assert.AreEqual(
            "Send a new name, or the workout to take the routine's exercises from.",
            await A7FieldErrorAsync(await T10aChangeAsync(client, saved.RoutineId, new { version = renamed.Version }), "name"));
        Assert.AreEqual(
            "Give the routine a name.",
            await A7FieldErrorAsync(await T10aChangeAsync(client, saved.RoutineId, new { name = "", version = renamed.Version }), "name"));

        // Another routine's name is taken.
        var carry = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Carry.Id, [new N9b2ADone(20, 60m), new N9b2ADone(20, 60m), new N9b2ADone(20, 60m)]));
        var other = await T10aSavedAsync(client, "Carry day", carry.Own!.WorkoutExecutionId);
        Assert.AreEqual(T10aNameTaken, await A7ConflictAsync(await T10aChangeAsync(client, other.RoutineId, new { name = "LEG day", version = other.Version })));

        // Replaced by another workout's exercises, renamed in the same change.
        var replaced = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(
            client, saved.RoutineId, new { name = "Carry and more", fromWorkoutId = carry.Own.WorkoutExecutionId, version = renamed.Version }));
        Assert.AreEqual(("Carry and more", "Zercher Carry 3"), (replaced.Name, T10aSteps(replaced)));
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutineExercises" WHERE "RoutineId" = @id""",
            saved.RoutineId));
        // Back again: the place it had is kept and a new one added.
        var back = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(
            client, saved.RoutineId, new { fromWorkoutId = legs.Own.WorkoutExecutionId, version = replaced.Version }));
        Assert.AreEqual(("Carry and more", "Back Squat 2, Élévations latérales 1"), (back.Name, T10aSteps(back)));

        // Removed outright, with its exercises; a stale version is refused first, and a second removal finds nothing.
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await T10aRemoveAsync(client, saved.RoutineId, replaced.Version)));
        await AssertStatusAsync(await T10aRemoveAsync(client, saved.RoutineId, back.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T10aRemoveAsync(client, saved.RoutineId, back.Version), HttpStatusCode.NotFound);
        await AssertStatusAsync(
            await T10aChangeAsync(client, saved.RoutineId, new { name = "Gone", version = back.Version }),
            HttpStatusCode.NotFound);
        Assert.AreEqual(
            (0L, 0L),
            (await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM training."WorkoutRoutines" WHERE "Id" = @id""", saved.RoutineId),
                await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM training."WorkoutRoutineExercises" WHERE "RoutineId" = @id""", saved.RoutineId)));
        list = await T10aListAsync(client);
        Assert.AreEqual(("Carry day", 3, true), (list.Routines.Single().Name, list.Limit, list.CanSave));
    }

    [TestMethod]
    public async Task T10aAWorkoutStartedFromARoutineTakesItsNameAndExercisesAndIsRefusedAndCountedAsAnyStart()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-start", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-start-dalia@example.test", address: "203.0.113.211");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var done = await T9bFinishedOwnAsync(
            client,
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m), new N9b2ADone(5, 100m)]),
            new N9b2ALift(library.Raise.Id, [null]));
        var routine = await T10aSavedAsync(client, "Push day", done.Own!.WorkoutExecutionId);

        // Both at once is not a start.
        Assert.AreEqual(
            "Start from a workout or from a routine, not both.",
            await A7FieldErrorAsync(await T10aStartAsync(client, routine.RoutineId, done.Own.WorkoutExecutionId), "fromRoutineId"));

        var started = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, routine.RoutineId));
        Assert.AreEqual(("Push day", (Guid?)routine.RoutineId, today), (started.Name, started.SourceRoutineId, started.Date));
        Assert.AreEqual(
            "Back Squat 2, Élévations latérales 1",
            string.Join(", ", started.Exercises.Select(item => $"{item.ExerciseName} {item.Sets.Count}")));
        Assert.IsTrue(started.Exercises.SelectMany(item => item.Sets).All(set => !set.IsCompleted && set.ActualLoad is null));
        var carryOn = await N9b2ACarryOnAsync(client);
        Assert.AreEqual(
            (started.WorkoutExecutionId, started.Version, "Push day", (Guid?)routine.RoutineId),
            (carryOn.WorkoutExecutionId, carryOn.Version, carryOn.Name, carryOn.SourceRoutineId));

        // One unfinished at a time, as any start.
        Assert.AreEqual(N9b2AInProgress, await A7ConflictAsync(await T10aStartAsync(client, routine.RoutineId)));

        // Finished with nothing typed for a name: it keeps the routine's, in history and on its page.
        var squatSet = started.Exercises[0].Sets[0].PerformanceId;
        var save = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, started.WorkoutExecutionId, squatSet, 5, 105m, null, started.Version));
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(client, started.WorkoutExecutionId, save.ExecutionVersion, "  "));
        Assert.AreEqual("Push day", (await T8HistoryAsync(client)).Items.Single(item => item.WorkoutExecutionId == started.WorkoutExecutionId).Name);
        Assert.AreEqual(today, (await T10aListAsync(client)).Routines.Single().LastStartedOn);

        // Deleted: the workout keeps its name and rows; a start from it finds nothing.
        var listed = (await T10aListAsync(client)).Routines.Single();
        await AssertStatusAsync(await T10aRemoveAsync(client, routine.RoutineId, listed.Version), HttpStatusCode.NoContent);
        var page = await T9bReadAsync(client, started.WorkoutExecutionId);
        Assert.AreEqual(("Push day", (Guid?)routine.RoutineId), (page.Own!.Name, page.Own.SourceRoutineId));
        Assert.AreEqual("Push day", (await T8HistoryAsync(client)).Items.Single(item => item.WorkoutExecutionId == started.WorkoutExecutionId).Name);
        await AssertStatusAsync(await T10aStartAsync(client, routine.RoutineId), HttpStatusCode.NotFound);

        // A start from a routine counts in the ten a day, as any start does.
        var again = await T10aSavedAsync(client, "Push day", done.Own.WorkoutExecutionId);
        var starts = await A7ScalarAsync(
            $"""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = '{dalia.ProfileId}' AND "TrainingSessionId" IS NULL""");
        for (var count = starts; count < OwnWorkoutRule.MaximumStartedPerDay; count++)
        {
            var empty = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
            await AssertStatusAsync(await T9aDiscardAsync(client, empty.WorkoutExecutionId, empty.Version), HttpStatusCode.NoContent);
        }

        Assert.AreEqual("own_workout_daily_limit", (await A7ConflictAsync(await T10aStartAsync(client, again.RoutineId))).Code);
        N9b1FSetHouseDay(today.AddDays(1));
        var tomorrow = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, again.RoutineId));
        Assert.AreEqual(("Push day", today.AddDays(1)), (tomorrow.Name, tomorrow.Date));

        // A discarded workout started from a routine is not when it was last started.
        await AssertStatusAsync(await T9aDiscardAsync(client, tomorrow.WorkoutExecutionId, tomorrow.Version), HttpStatusCode.NoContent);
        Assert.IsNull((await T10aListAsync(client)).Routines.Single().LastStartedOn);
    }

    [TestMethod]
    public async Task T10aAnExerciseTakenOutOfTheLibraryIsLeftOutAndARoutineWithNoneLeftIsRefused()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-archived", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-archived-dalia@example.test", address: "203.0.113.212");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var done = await T9bFinishedOwnAsync(
            client,
            new N9b2ALift(library.Raise.Id, [new N9b2ADone(12, 8m)]),
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m), new N9b2ADone(5, 100m), new N9b2ADone(5, 100m)]));
        var routine = await T10aSavedAsync(client, "Shoulders and legs", done.Own!.WorkoutExecutionId);

        // The raise leaves the library: the routine still names it, and a start leaves it out.
        await B9ArchiveAsync(house.Coach!, library.Raise);
        var read = (await T10aListAsync(client)).Routines.Single();
        Assert.AreEqual(
            "Élévations latérales 1 False, Back Squat 3 True",
            string.Join(", ", read.Exercises.Select(item => $"{item.ExerciseName} {item.Sets} {item.InUse}")));
        var started = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, routine.RoutineId));
        Assert.AreEqual(
            "Back Squat 3",
            string.Join(", ", started.Exercises.Select(item => $"{item.ExerciseName} {item.Sets.Count}")));
        await AssertStatusAsync(await T9aDiscardAsync(client, started.WorkoutExecutionId, started.Version), HttpStatusCode.NoContent);

        // A routine saved now from that workout keeps only the squat.
        var squatOnly = await T10aSavedAsync(client, "Legs only", done.Own.WorkoutExecutionId);
        Assert.AreEqual("Back Squat 3", T10aSteps(squatOnly));

        // The squat leaves too: nothing to start, nothing stored, and nothing to save.
        await B9ArchiveAsync(house.Coach!, library.Squat);
        var before = await N9b2AOwnRowsAsync(dalia.ProfileId);
        Assert.AreEqual(T10aNothingToStart, await A7ConflictAsync(await T10aStartAsync(client, routine.RoutineId)));
        Assert.AreEqual(before, await N9b2AOwnRowsAsync(dalia.ProfileId));
        Assert.AreEqual(T10aNothingToSave, await A7ConflictAsync(await T10aSaveAsync(client, "Nothing left", done.Own.WorkoutExecutionId)));
        Assert.HasCount(2, (await T10aListAsync(client)).Routines);
    }

    [TestMethod]
    public async Task T10aAOnlyAFinishedWorkoutOfOnesOwnIsSavedAndOnlyItTakesANameAtItsFinish()
    {
        using var shapes = await N9b2DBothShapesAsync("t10a-shapes");
        var client = shapes.Trainee.Client;
        await N9a1SettingAsync(shapes.House.Admin, T10aSetting, "3");
        var own = shapes.Own;

        // A program's workout is never a routine; a workout of one's own still running is finished first.
        Assert.AreEqual(
            ("own_workout_only", "Only a workout of your own can be saved as a routine. A program's workout stays with its program."),
            await A7ConflictAsync(await T10aSaveAsync(client, "Program", shapes.ProgramWorkoutId)));
        Assert.AreEqual(
            ("own_workout_not_finished", "Finish this workout before you save it as a routine."),
            await A7ConflictAsync(await T10aSaveAsync(client, "Running", own.WorkoutExecutionId)));
        await AssertStatusAsync(await T10aSaveAsync(client, "Nobody's", Guid.NewGuid()), HttpStatusCode.NotFound);

        // A program's workout keeps its session's name: a name is refused, nothing typed is not.
        var programVersion = (await N9b2ATodayAsync(client)).Workouts.Single().ExecutionVersion!.Value;
        Assert.AreEqual(
            ("own_workout_only", "Only a workout of your own takes a name. A program's workout keeps its session's name."),
            await A7ConflictAsync(await T10aFinishAsync(client, shapes.ProgramWorkoutId, programVersion, "Leg day")));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'InProgress' AND "OwnName" IS NULL""",
                shapes.ProgramWorkoutId));
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(client, shapes.ProgramWorkoutId, programVersion, " "));

        // A workout of one's own: too long a name is refused with nothing changed; a name is trimmed and kept.
        Assert.AreEqual(
            "A workout's name is at most 60 characters.",
            await A7FieldErrorAsync(await T10aFinishAsync(client, own.WorkoutExecutionId, own.Version, new string('n', 61)), "name"));
        Assert.AreEqual(own.Version, (await T9bReadAsync(client, own.WorkoutExecutionId)).Own!.Version);
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(client, own.WorkoutExecutionId, own.Version, "  Heavy day "));
        var history = (await T8HistoryAsync(client)).Items;
        Assert.AreEqual("Heavy day", history.Single(item => item.WorkoutExecutionId == own.WorkoutExecutionId).Name);
        Assert.AreNotEqual("Heavy day", history.Single(item => item.WorkoutExecutionId == shapes.ProgramWorkoutId).Name);
        Assert.AreEqual("Heavy day", (await T9bReadAsync(client, own.WorkoutExecutionId)).Own!.Name);

        // Saved now, the routine is named as the trainee types, not after the workout.
        var routine = await T10aSavedAsync(client, "From heavy day", own.WorkoutExecutionId);
        Assert.AreEqual(("From heavy day", "Back Squat 1, arch hold 1"), (routine.Name, T10aSteps(routine)));

        // Removed, the workout is gone for a routine as for every read.
        var finished = await T9bReadAsync(client, own.WorkoutExecutionId);
        await AssertStatusAsync(await T9bRemoveAsync(client, own.WorkoutExecutionId, finished.Own!.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T10aSaveAsync(client, "Removed", own.WorkoutExecutionId), HttpStatusCode.NotFound);
    }

    [TestMethod]
    public async Task T10aAFreeKeepsTheHousesNumberAPaidPlanFiftyAndFreeAgainKeepsAndStartsEveryRoutine()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-cap", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-cap-dalia@example.test", address: "203.0.113.213");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "2");
        var done = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var from = done.Own!.WorkoutExecutionId;
        await T10aSavedAsync(client, "Routine 1", from);
        await T10aSavedAsync(client, "Routine 2", from);

        // On Free, the third is refused in Free's words and nothing is stored.
        var freeFull = ("routine_limit", "Free keeps 2 routines. Remove one to save another. Pro keeps 50.");
        Assert.AreEqual(freeFull, await A7ConflictAsync(await T10aSaveAsync(client, "Routine 3", from)));
        var list = await T10aListAsync(client);
        Assert.AreEqual((2, 2, true, false, 50), (list.Routines.Count, list.Limit, list.IsFreeLimit, list.CanSave, list.PaidLimit));

        // A Pro+ plan booked and not yet paid leaves the trainee on Free.
        var proPlus = await N9b1FProductAsync(house.Owner, "Pro+ Programs", 4, 45m, "ProPlus");
        var plan = await A7EnrollAsync(house.Owner, dalia.ProfileId, proPlus.Offers[0].Id, today);
        Assert.AreEqual(freeFull, await A7ConflictAsync(await T10aSaveAsync(client, "Routine 3", from)));

        // Paid: the ceiling is fifty, and past it the plain limit is refused.
        await A7PayAsync(house.Owner, plan.Id, 45m, today, Guid.NewGuid());
        list = await T10aListAsync(client);
        Assert.AreEqual((50, false, true, 50), (list.Limit, list.IsFreeLimit, list.CanSave, list.PaidLimit));
        for (var number = 3;number <= WorkoutRoutineRule.MaximumPerTrainee; number++)
        {
            await T10aSavedAsync(client, $"Routine {number}", from);
        }

        Assert.AreEqual(
            ("routine_limit", "You can keep 50 routines. Remove one to save another."),
            await A7ConflictAsync(await T10aSaveAsync(client, "Routine 51", from)));

        // The plan ends: Free again. Every routine stays, is renamed, replaced and started; only a new one is refused.
        N9b1FSetHouseDay(today.AddDays(28));
        list = await T10aListAsync(client);
        Assert.AreEqual((50, 2, true, false), (list.Routines.Count, list.Limit, list.IsFreeLimit, list.CanSave));
        CollectionAssert.AreEqual(
            Enumerable.Range(1, 50).Select(number => $"Routine {number}").ToArray(),
            list.Routines.Select(item => item.Name).ToArray(),
            "In the order they were saved.");
        var last = list.Routines[^1];
        var renamed = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(client, last.RoutineId, new { name = "Kept", version = last.Version }));
        var carry = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Carry.Id, [new N9b2ADone(20, 60m)]));
        var replaced = await N9b2AOkAsync<WorkoutRoutineView>(T10aChangeAsync(
            client, last.RoutineId, new { fromWorkoutId = carry.Own!.WorkoutExecutionId, version = renamed.Version }));
        Assert.AreEqual(("Kept", "Zercher Carry 1"), (replaced.Name, T10aSteps(replaced)));
        Assert.AreEqual("Kept", (await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(client, last.RoutineId))).Name);
        Assert.AreEqual(freeFull, await A7ConflictAsync(await T10aSaveAsync(client, "Routine 51", from)));

        // Removing one leaves 49, still past Free's two; the house's number of one reads in the singular.
        await AssertStatusAsync(await T10aRemoveAsync(client, list.Routines[0].RoutineId, list.Routines[0].Version), HttpStatusCode.NoContent);
        await N9a1SettingAsync(house.Admin, T10aSetting, "1");
        Assert.AreEqual(
            ("routine_limit", "Free keeps 1 routine. Remove it to save another. Pro keeps 50."),
            await A7ConflictAsync(await T10aSaveAsync(client, "Routine 51", from)));
        Assert.AreEqual(49L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutines" WHERE "ClientProfileId" = @id""",
            dalia.ProfileId));
    }

    [TestMethod]
    public async Task T10aAnEmptySettingKeepsRoutinesOffAndKeepsTheRoutinesSaved()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-off", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-off-dalia@example.test", address: "203.0.113.214");
        var client = dalia.Client;
        var done = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));

        async Task AssertOffAsync(Guid routineId, string when)
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await client.GetAsync(T10aRoutinesUrl)).StatusCode, when);
            Assert.AreEqual(HttpStatusCode.NotFound, (await T10aSaveAsync(client, "Leg day", done.Own!.WorkoutExecutionId)).StatusCode, when);
            Assert.AreEqual(HttpStatusCode.NotFound, (await T10aChangeAsync(client, routineId, new { name = "Legs", version = 0u })).StatusCode, when);
            Assert.AreEqual(HttpStatusCode.NotFound, (await T10aRemoveAsync(client, routineId, 0)).StatusCode, when);
            Assert.AreEqual(HttpStatusCode.NotFound, (await T10aStartAsync(client, routineId)).StatusCode, when);
        }

        // Empty from the start: as if routines did not exist.
        await AssertOffAsync(Guid.NewGuid(), "never set");
        Assert.IsNull((await N9b2ATodayAsync(client)).OwnWorkout, "Nothing was started.");

        // The admin's bounds, in the setting's own sentence.
        foreach (var value in new[] { "0", "51", "two" })
        {
            await RefreshCsrfAsync(house.Admin);
            var refused = await house.Admin.PutAsJsonAsync($"{N9a1HouseUrl}/settings/{T10aSetting}", new { value, expectedVersion = 0 });
            Assert.AreEqual(HttpStatusCode.BadRequest, refused.StatusCode, value);
            var errors = (await RequiredJsonAsync<JsonElement>(refused)).GetProperty("errors");
            Assert.AreEqual(
                "Enter a whole number of routines from 1 to 50, or leave it empty. Empty keeps routines switched off.",
                errors.GetProperty("value")[0].GetString(),
                value);
        }

        // Switched on, a routine is saved; switched off again, it is kept and nothing reaches it.
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var routine = await T10aSavedAsync(client, "Leg day", done.Own!.WorkoutExecutionId);
        await N9a1SettingAsync(house.Admin, T10aSetting, null);
        await AssertOffAsync(routine.RoutineId, "emptied");
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutines" WHERE "Id" = @id AND "Name" = 'Leg day'""",
            routine.RoutineId));

        // A name at the finish is the workout's own and needs no routine.
        var plain = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(client, plain.WorkoutExecutionId, plain.Version, "Monday legs"));
        Assert.AreEqual("Monday legs", (await T8HistoryAsync(client)).Items.Single(item => item.WorkoutExecutionId == plain.WorkoutExecutionId).Name);

        // On again, the kept routine is there as it was.
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        Assert.AreEqual(T10aRead(routine), T10aRead((await T10aListAsync(client)).Routines.Single()));
    }

    [TestMethod]
    public async Task T10aAOnlyTheTraineeReachesTheirRoutines()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-scope", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-scope-dalia@example.test", address: "203.0.113.215");
        using var jad = await N9a1TraineeAsync(house.TenantId, "t10a-scope-jad@example.test", "Jad", "Saliba", address: "203.0.113.216");
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        var done = await T9bFinishedOwnAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 70m)]));
        var routine = await T10aSavedAsync(dalia.Client, "Leg day", done.Own!.WorkoutExecutionId);

        async Task AssertReachAsync(HttpClient caller, HttpStatusCode status, string who, bool listToo = true)
        {
            if (listToo)
            {
                Assert.AreEqual(status, (await caller.GetAsync(T10aRoutinesUrl)).StatusCode, who);
            }

            Assert.AreEqual(status, (await T10aSaveAsync(caller, "Taken", done.Own.WorkoutExecutionId)).StatusCode, who);
            Assert.AreEqual(status, (await T10aChangeAsync(caller, routine.RoutineId, new { name = "Taken", version = routine.Version })).StatusCode, who);
            Assert.AreEqual(status, (await T10aRemoveAsync(caller, routine.RoutineId, routine.Version)).StatusCode, who);
            Assert.AreEqual(status, (await T10aStartAsync(caller, routine.RoutineId)).StatusCode, who);
        }

        // Another trainee: her routine and her workout are as if they did not exist; his own list is empty.
        await AssertReachAsync(jad.Client, HttpStatusCode.NotFound, "another trainee", listToo: false);
        Assert.HasCount(0, (await T10aListAsync(jad.Client)).Routines);

        // A name is once per trainee, not once per house: he keeps a "Leg day" of his own beside hers.
        var his = await T9bFinishedOwnAsync(jad.Client, new N9b2ALift(library.Carry.Id, [new N9b2ADone(20, 60m)]));
        var jads = await T10aSavedAsync(jad.Client, " LEG day", his.Own!.WorkoutExecutionId);
        Assert.AreEqual(
            ("LEG day", "Zercher Carry 1", "Leg day"),
            (jads.Name, T10aSteps(jads), (await T10aListAsync(dalia.Client)).Routines.Single().Name));
        Assert.AreEqual(jads.RoutineId, (await T10aListAsync(jad.Client)).Routines.Single().RoutineId);

        // The house's staff: no client route is theirs.
        await AssertReachAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertReachAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");

        // The same trainee as a coach's client in that coach's space: no routine there.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t10a-scope-zeina@example.test", "Zeina Rahme", "T10a Scope Gym");
        var daliaThere = await InviteAndAcceptAsync(zeina, dalia.Client, "t10a-scope-dalia@example.test", newAccount: false);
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
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(T10aRoutinesUrl)).StatusCode);

        // Still hers, as saved.
        Assert.AreEqual(T10aRead(routine), T10aRead((await T10aListAsync(dalia.Client)).Routines.Single()));

        // Once she leaves, her membership is gone: refused, and the routine is kept.
        await N9a1LeaveAsync(dalia.Client, "Training at home for now");
        await AssertReachAsync(dalia.Client, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM training."WorkoutRoutines" WHERE "Id" = @id""",
            routine.RoutineId));
    }

    [TestMethod]
    public async Task T10aATwoSavesAtOnceAtTheCapLeaveOne()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-race", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-race-dalia@example.test", address: "203.0.113.217");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "2");
        var done = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var from = done.Own!.WorkoutExecutionId;
        await T10aSavedAsync(client, "Routine 1", from);

        // The first save is held at its insert, past its count and holding the trainee's lock; the second, under
        // another name so the name's index cannot decide, waits on that lock and then counts two.
        HttpResponseMessage first;
        HttpResponseMessage second;
        await RefreshCsrfAsync(client);
        RequiredInsertBarrier.Arm("training.\"WorkoutRoutines\"", 2);
        try
        {
            var a = client.PostAsJsonAsync(T10aRoutinesUrl, new { name = "Routine A", fromWorkoutId = from });
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first save ended before its insert: {(await a).StatusCode}");
            }

            var b = client.PostAsJsonAsync(T10aRoutinesUrl, new { name = "Routine B", fromWorkoutId = from });
            await N9b1FAwaitLockWaitAsync("workout-routines", b);
            RequiredInsertBarrier.Disarm();
            first = await a;
            second = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first save's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(first, HttpStatusCode.OK);
        Assert.AreEqual(
            ("routine_limit", "Free keeps 2 routines. Remove one to save another. Pro keeps 50."),
            await A7ConflictAsync(second));
        CollectionAssert.AreEqual(
            T10aRaceKept,
            (await T10aListAsync(client)).Routines.Select(item => item.Name).ToArray());
    }

    /// <summary>
    /// CLI-022 with TRN-036: a client the house invited (not self-directed, no plan of the house's tiers, no sign-up)
    /// who saved a routine keeps the mark on the house; `house clear` says so before it speaks of their workouts.
    /// </summary>
    [TestMethod]
    public async Task T10aATheHouseKeepsItsMarkWhileItHoldsARoutine()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-mark", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(house.Coach!, rana, house.TenantId, "t10a-mark-rana@example.test", "Rana", "Haddad");
        var training = await CreateTrainingResourcesAsync(house.Coach!, ranaId, 8, 1, today);
        await AssignAsync(house.Coach!, ranaId, training, today);
        var done = await T9bFinishedOwnAsync(rana, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var routine = await T10aSavedAsync(rana, "Leg day", done.Own!.WorkoutExecutionId);

        // On no tier of the house's, she is not held to Free: a paid plan's ceiling.
        var hers = await T10aListAsync(rana);
        Assert.AreEqual((50, false), (hers.Limit, hers.IsFreeLimit));

        var (code, said) = await N9a1HouseCommandAsync("clear");
        Assert.AreEqual(2, code, said);
        StringAssert.Contains(said, "holds routines its clients saved and keeps its mark.");
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM tenancy."Tenants" WHERE "Id" = @id AND "IsHouse" """,
            house.TenantId));

        // The routine gone, the workout she logged keeps the mark in its own words.
        await AssertStatusAsync(await T10aRemoveAsync(rana, routine.RoutineId, routine.Version), HttpStatusCode.NoContent);
        (code, said) = await N9a1HouseCommandAsync("clear");
        Assert.AreEqual(2, code, said);
        StringAssert.Contains(said, "holds workouts its clients logged on their own and keeps its mark.");
    }

    /// <summary>
    /// Free's number holds for whoever the tier read puts on Free while no paid plan of the house covers the day: a plan
    /// the house's staff made without a tier lifts it once paid in full, as it lifts Free's Progress window (PRG-015).
    /// </summary>
    [TestMethod]
    public async Task T10aAPlanWithoutATierPaidInFullLiftsFreesNumberAndPartOfItDoesNot()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-untiered", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-untiered-dalia@example.test", address: "203.0.113.219");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "1");
        var done = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var from = done.Own!.WorkoutExecutionId;
        await T10aSavedAsync(client, "Routine 1", from);
        var freeFull = ("routine_limit", "Free keeps 1 routine. Remove it to save another. Pro keeps 50.");

        // Booked and part paid: still Free (SUB-008).
        var untiered = await N9b1FProductAsync(house.Owner, "Strength Coaching", 4, 30m, houseTier: null);
        var booked = await A7EnrollAsync(house.Owner, dalia.ProfileId, untiered.Offers[0].Id, today);
        await A7PayAsync(house.Owner, booked.Id, 29m, today, Guid.NewGuid());
        var list = await T10aListAsync(client);
        Assert.AreEqual((1, true, false), (list.Limit, list.IsFreeLimit, list.CanSave));
        Assert.AreEqual(freeFull, await A7ConflictAsync(await T10aSaveAsync(client, "Routine 2", from)));

        // Paid in full: a paid plan's ceiling.
        await A7PayAsync(house.Owner, booked.Id, 1m, today, Guid.NewGuid());
        list = await T10aListAsync(client);
        Assert.AreEqual((50, false, true), (list.Limit, list.IsFreeLimit, list.CanSave));
        await T10aSavedAsync(client, "Routine 2", from);

        // From the plan's exclusive end, Free's number again, and both routines kept.
        N9b1FSetHouseDay(today.AddDays(28));
        list = await T10aListAsync(client);
        Assert.AreEqual((2, 1, true, false), (list.Routines.Count, list.Limit, list.IsFreeLimit, list.CanSave));
        Assert.AreEqual(freeFull, await A7ConflictAsync(await T10aSaveAsync(client, "Routine 3", from)));
    }

    /// <summary>
    /// The coach of a client of the house reads a workout of the client's own under its own name, as the client does:
    /// in Coach Today's feed, on the client page and on the clients list (TRN-036).
    /// </summary>
    [TestMethod]
    public async Task T10aACoachesReadAWorkoutOfOnesOwnUnderItsOwnName()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-coach", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        await N9a1SettingAsync(house.Admin, T10aSetting, "3");
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(house.Coach!, rana, house.TenantId, "t10a-coach-rana@example.test", "Rana", "Haddad");
        var training = await CreateTrainingResourcesAsync(house.Coach!, ranaId, 8, 1, today);
        await AssignAsync(house.Coach!, ranaId, training, today);
        var first = await T9bFinishedOwnAsync(rana, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var routine = await T10aSavedAsync(rana, "Leg day", first.Own!.WorkoutExecutionId);

        // One started from her routine, finished with nothing typed; then one named as she finishes it.
        R31Tick();
        var fromRoutine = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(rana, routine.RoutineId));
        var set = fromRoutine.Exercises[0].Sets[0].PerformanceId;
        var saved = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(rana, fromRoutine.WorkoutExecutionId, set, 5, 105m, null, fromRoutine.Version));
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(rana, fromRoutine.WorkoutExecutionId, saved.ExecutionVersion, null));
        R31Tick();
        var heavy = await N9b2ABuildAsync(rana, new N9b2ALift(library.Squat.Id, [new N9b2ADone(3, 110m)]));
        await N9b2AOkAsync<WorkoutExecutionView>(T10aFinishAsync(rana, heavy.WorkoutExecutionId, heavy.Version, " Heavy day "));

        var feed = (await A13cReadCoachTodayAsync(house.Coach!)).View.Activity
            .Where(item => item.Kind == CoachActivityKind.WorkoutCompleted)
            .ToDictionary(item => item.SubjectId, item => item.Title);
        Assert.AreEqual(
            ("Workout", "Leg day", "Heavy day"),
            (feed[first.Own.WorkoutExecutionId], feed[fromRoutine.WorkoutExecutionId], feed[heavy.WorkoutExecutionId]));
        var overview = await ReadSliceAsync<ClientProfileOverviewView>(house.Coach!, $"/api/clients/{ranaId}/overview");
        Assert.AreEqual((heavy.WorkoutExecutionId, "Heavy day"), (overview.LastWorkout!.SubjectId, overview.LastWorkout.Title));
        var row = await B4aRowAsync(house.Coach!, ranaId);
        Assert.AreEqual((CoachActivityKind.WorkoutCompleted, "Heavy day"), (row.LastActivityKind, row.LastActivityTitle));
    }

    [TestMethod]
    public async Task CX21aEachRoutineCarriesTheBestSetOfItsFirstLiftedExerciseInOneQuery()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t10a-best", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t10a-best-dalia@example.test", address: "203.0.113.231");
        using var omar = await N9a1TraineeAsync(house.TenantId, "t10a-best-omar@example.test", "Omar", "Aziz", address: "203.0.113.232");
        var client = dalia.Client;
        await N9a1SettingAsync(house.Admin, T10aSetting, "5");

        // The hold with no weight first, then the squat: 100 kg × 5 is stronger than 90 kg × 8 (SetStrength 1).
        N9b1FSetHouseDay(dayZero.AddDays(1));
        await T12aFinishedOwnAsync(client, (library.Hold.Id, [(30, null)]), (library.Squat.Id, [(8, 90m), (5, 100m)]));
        var squatRoutine = await T10aSavedAsync(client, "Hold then squat", await CX21aNewestWorkoutAsync(client));

        // Nothing lifted with a weight: no best.
        N9b1FSetHouseDay(dayZero.AddDays(2));
        await T12aFinishedOwnAsync(client, (library.Hold.Id, [(40, null)]));
        var holdRoutine = await T10aSavedAsync(client, "Hold", await CX21aNewestWorkoutAsync(client));

        // The raise in kilograms, then in pounds: the best is read in pounds, the unit lifted last.
        N9b1FSetHouseDay(dayZero.AddDays(3));
        await T12aFinishedOwnAsync(client, (library.Raise.Id, [(12, 10m)]));
        N9b1FSetHouseDay(dayZero.AddDays(4));
        await CX42aFinishedInPoundsAsync(client, library.Raise.Id, 10, 20m);
        var raiseRoutine = await T10aSavedAsync(client, "Raise", await CX21aNewestWorkoutAsync(client));

        // Another trainee's heavier squat never counts.
        await T12aFinishedOwnAsync(omar.Client, (library.Squat.Id, [(5, 200m)]));

        RequiredTodayQueryCounter.Reset();
        var list = await T10aListAsync(client);
        Assert.AreEqual(
            (1, 0),
            (RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.BestsTag).Commands, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.RecentSetsTag).Commands),
            "One grouped query for the three routines' bests.");
        Assert.AreEqual(50, list.PaidLimit);
        var bests = list.Routines.ToDictionary(item => item.RoutineId, item => item.Best);
        Assert.AreEqual(
            new WorkoutRoutineBestView(library.Squat.Id, "Back Squat", 5, 100m, TrainingLoadUnit.Kilogram),
            bests[squatRoutine.RoutineId]);
        Assert.IsNull(bests[holdRoutine.RoutineId]);
        Assert.AreEqual(
            new WorkoutRoutineBestView(library.Raise.Id, "Élévations latérales", 10, 20m, TrainingLoadUnit.Pound),
            bests[raiseRoutine.RoutineId]);

        // A save answers with its best too; with one routine left, still one query.
        Assert.AreEqual(bests[squatRoutine.RoutineId], squatRoutine.Best);
        foreach (var removed in new[] { holdRoutine, raiseRoutine })
        {
            await AssertStatusAsync(await T10aRemoveAsync(client, removed.RoutineId, removed.Version), HttpStatusCode.NoContent);
        }

        RequiredTodayQueryCounter.Reset();
        var one = await T10aListAsync(client);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.BestsTag).Commands);
        Assert.AreEqual(bests[squatRoutine.RoutineId], one.Routines.Single().Best);

        // No routine: no query.
        RequiredTodayQueryCounter.Reset();
        Assert.IsEmpty((await T10aListAsync(omar.Client)).Routines);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.BestsTag).Commands);
    }

    [TestMethod]
    public void T10aTheRoutineRoutesAreAClientsAloneAndRoutineWrites()
    {
        var routes = A10bApiRoutes().Where(route => T10aRouteNames.Contains(A10bName(route))).ToArray();
        CollectionAssert.AreEquivalent(T10aRouteNames, routes.Select(A10bName).ToArray());
        foreach (var route in routes)
        {
            var name = A10bName(route);
            Assert.StartsWith(T10aRoutinesUrl, route.RoutePattern.RawText!, name);
            CollectionAssert.AreEqual(
                N9b2ATenantClientPolicy,
                route.Metadata.GetOrderedMetadata<IAuthorizeData>().Select(data => data.Policy).OfType<string>().ToArray(),
                name);
            Assert.IsNull(route.Metadata.GetMetadata<IAllowAnonymous>(), name);
            Assert.IsNull(route.Metadata.GetMetadata<AllowedWhileWorkspaceReadOnly>(), name);
            var methods = route.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.ToArray() ?? [];
            var (method, parameters) = name switch
            {
                "GetMyRoutines" => ("GET", Array.Empty<string>()),
                "SaveMyRoutine" => ("POST", Array.Empty<string>()),
                "ChangeMyRoutine" => ("PUT", T10aRoutineParameters),
                _ => ("DELETE", T10aRoutineParameters),
            };
            CollectionAssert.AreEqual(new[] { method }, methods, name);
            CollectionAssert.AreEqual(parameters, route.RoutePattern.Parameters.Select(parameter => parameter.Name).ToArray(), name);
            Assert.AreEqual(method == "GET" ? null : RateLimitPolicies.RoutineWrite, A10bPolicy(route), name);
        }
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> T10aSaveAsync(HttpClient client, string name, Guid? fromWorkoutId)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(T10aRoutinesUrl, new { name, fromWorkoutId });
    }

    private static Task<WorkoutRoutineView> T10aSavedAsync(HttpClient client, string name, Guid fromWorkoutId) =>
        N9b2AOkAsync<WorkoutRoutineView>(T10aSaveAsync(client, name, fromWorkoutId));

    /// <summary>A change: <c>{ name, version }</c>, <c>{ fromWorkoutId, version }</c> or both.</summary>
    private static async Task<HttpResponseMessage> T10aChangeAsync(HttpClient client, Guid routineId, object body)
    {
        await RefreshCsrfAsync(client);
        return await client.PutAsJsonAsync($"{T10aRoutinesUrl}/{routineId}", body);
    }

    private static Task<HttpResponseMessage> T10aRemoveAsync(HttpClient client, Guid routineId, uint version) =>
        N9b2ADeleteAsync(client, $"{T10aRoutinesUrl}/{routineId}", version);

    private static async Task<HttpResponseMessage> T10aStartAsync(HttpClient client, Guid fromRoutineId, Guid? fromWorkoutId = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(N9b2AWorkoutsUrl, new { fromRoutineId, fromWorkoutId });
    }

    private static async Task<HttpResponseMessage> T10aFinishAsync(HttpClient client, Guid workoutId, uint version, string? name)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync($"{N9b2AWorkoutsUrl}/{workoutId}/complete", new { version, name });
    }

    private static Task<WorkoutRoutinesView> T10aListAsync(HttpClient client) =>
        ReadSliceAsync<WorkoutRoutinesView>(client, T10aRoutinesUrl);

    /// <summary>The id of the newest workout on history's first page.</summary>
    private static async Task<Guid> CX21aNewestWorkoutAsync(HttpClient client) =>
        (await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items[0].WorkoutExecutionId;

    /// <summary>A routine as read, whole: its id, name, version, exercises and the day it was last started.</summary>
    private static string T10aRead(WorkoutRoutineView routine) =>
        $"{routine.RoutineId} {routine.Name} v{routine.Version} [" +
        string.Join(", ", routine.Exercises.OrderBy(item => item.Position).Select(
            item => $"{item.Position} {item.ExerciseId} {item.ExerciseName} {item.Sets} {item.InUse}")) +
        $"] {routine.LastStartedOn}";

    /// <summary>A routine's exercises in order, each with its sets: "Back Squat 2, Zercher Carry 1".</summary>
    private static string T10aSteps(WorkoutRoutineView routine) =>
        string.Join(", ", routine.Exercises.OrderBy(item => item.Position).Select(item => $"{item.ExerciseName} {item.Sets}"));
}
