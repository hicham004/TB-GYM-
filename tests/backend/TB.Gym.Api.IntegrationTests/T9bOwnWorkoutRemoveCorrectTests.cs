using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Npgsql;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T9b (ADR 0042, decision D5) through its routes: a trainee removes a finished workout of their
/// own, which leaves history, records, last time, the week, Progress, the share facts and the coach's reads while its
/// rows stay; and corrects a logged set of one, whose old numbers the database keeps while every read follows the new
/// ones. A program's workout stays as it was logged. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private static readonly string[] T9bRouteNames = ["RemoveMyOwnWorkout", "CorrectMyOwnWorkoutSet"];

    private static readonly string[] T9bPutOnly = ["PUT"];

    private static readonly string[] T9bRemoveParameters = ["workoutExecutionId"];

    private static readonly string[] T9bCorrectParameters = ["workoutExecutionId", "setPerformanceId"];

    private static readonly (string Code, string Message) T9bNotOwnRemove =
        ("own_workout_only", "Only a workout of your own can be removed. A program's workout stays in your history.");

    private static readonly (string Code, string Message) T9bNotOwnCorrect =
        ("own_workout_only", "Only a set in a workout of your own can be corrected. A program's workout stays as you logged it.");

    private const string T9bVoidedRowSql = """
        SELECT count(*) FROM training."WorkoutExecutions"
        WHERE "Id" = @id AND "Status" = 'Voided' AND "RemovedAtUtc" IS NOT NULL AND "CompletedAtUtc" IS NOT NULL
        """;

    [TestMethod]
    public async Task T9bARemoveLeavesEveryReadKeepsEveryRowAndAnswersAsDoneAgain()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-remove", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-remove-dalia@example.test", address: "203.0.113.203");
        var client = dalia.Client;

        // Day 0: 5 × 100 kg. Day 1: 5 × 800 kg, a typo for 80, with a note.
        var kept = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var dayOne = dayZero.AddDays(1);
        N9b1FSetHouseDay(dayOne);
        var typo = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 800m), null]));
        var id = typo.WorkoutExecutionId;
        await AssertStatusAsync(await N9b2ANoteAsync(client, id, null, "Felt easy."), HttpStatusCode.OK);
        typo = await N9b2ACarryOnAsync(client);
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, typo.Version));
        var page = await T9bReadAsync(client, id);
        Assert.AreEqual(new ClientWorkoutActionsView(false, false, false, true, true), page.Actions);
        Assert.AreEqual(800m, (await T9bRecordsAsync(client)).Single().Load);
        Assert.HasCount(2, (await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items);
        Assert.AreEqual((1, 1), await T9bWeekDayAsync(client, dayOne));
        Assert.AreEqual((2, 2), await T9bOwnProgressAsync(client));
        Assert.AreEqual((1L, 2L), await N9b2ARowsAsync(id));

        // Removed with the version it was read at; asked again, with that version or a stale one, it answers as done.
        await AssertStatusAsync(await T9bRemoveAsync(client, id, page.Own!.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T9bRemoveAsync(client, id, page.Own.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T9bRemoveAsync(client, id, 0), HttpStatusCode.NoContent);

        // Nothing is erased: the rows, the note, when it was finished, who removed it.
        Assert.AreEqual((1L, 2L), await N9b2ARowsAsync(id));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, id));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                $"""SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "RemovedByUserId" = '{dalia.UserId}'""",
                id));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = @id""", id));

        // Every read leaves it: the 800 goes from the records, the workout from history, the week and Progress.
        var record = (await T9bRecordsAsync(client)).Single();
        Assert.AreEqual((100m, dayZero), (record.Load, record.Date));
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        Assert.AreEqual(kept.Own!.WorkoutExecutionId, history.Items.Single().WorkoutExecutionId);
        Assert.AreEqual((0, 0), await T9bWeekDayAsync(client, dayOne));
        Assert.AreEqual((1, 1), await T9bOwnProgressAsync(client));
        await AssertStatusAsync(await client.GetAsync($"{N9b2AWorkoutsUrl}/{id}"), HttpStatusCode.NotFound);

        // Every other route answers as for a missing workout: a note, a start from it, a correction, a discard, the player's.
        await AssertStatusAsync(await N9b2ANoteAsync(client, id, null, "Again."), HttpStatusCode.NotFound);
        await AssertStatusAsync(await N9b2AStartAsync(client, id), HttpStatusCode.NotFound);
        var setId = typo.Exercises[0].Sets[0].PerformanceId;
        await AssertStatusAsync(await T9bCorrectAsync(client, id, setId, 5, 80m, page.Own.Version), HttpStatusCode.NotFound);
        await AssertStatusAsync(await T9aDiscardAsync(client, id, page.Own.Version), HttpStatusCode.NotFound);
        foreach (var (route, response) in await N9b2AChangesAsync(
                     client, id, library.Raise.Id, typo.Exercises[0].PerformanceId, typo.Exercises[0].Sets[^1].PerformanceId, page.Own.Version))
        {
            Assert.AreEqual(HttpStatusCode.NotFound, response.StatusCode, route);
        }

        // Last time, the next day, reads day 0's 100, as if the 800 had never been logged.
        N9b1FSetHouseDay(dayOne.AddDays(1));
        var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, next.WorkoutExecutionId, library.Squat.Id, next.Version));
        Assert.AreEqual($"{N9a1Day(dayZero)} best 5x100 Kilogram: 1 5x100 Kilogram", N9b2ALastTime(next.Exercises[0].PreviousPerformance));
        Assert.AreEqual((1L, 2L), await N9b2ARowsAsync(id));
    }

    [TestMethod]
    public async Task T9bACorrectionKeepsTheOldNumbersAndRecordsAndLastTimeFollowTheNewOnes()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-correct", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-correct-dalia@example.test", address: "203.0.113.204");
        var client = dalia.Client;

        // Day 0: 5 × 100 kg. Day 1: 5 × 800 kg at RPE 8, a typo for 80, then 3 × 90 kg.
        await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var dayOne = dayZero.AddDays(1);
        N9b1FSetHouseDay(dayOne);
        var typo = await T9bFinishedOwnAsync(
            client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 800m, 8m), new N9b2ADone(3, 90m)]));
        var id = typo.Own!.WorkoutExecutionId;
        var setId = typo.Own.Exercises[0].Sets[0].PerformanceId;
        Assert.AreEqual(800m, (await T9bRecordsAsync(client)).Single(item => item.Repetitions == 5).Load);

        // Day 2: last time reads day 1, the 800 with it.
        N9b1FSetHouseDay(dayOne.AddDays(1));
        var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(client, next.WorkoutExecutionId, library.Squat.Id, next.Version));
        StringAssert.Contains(N9b2ALastTime(next.Exercises[0].PreviousPerformance), "1 5x800 Kilogram @8");

        // Corrected to 5 × 80 kg with 2 reps in reserve: the page answers, the set says so, the version moves.
        var corrected = await N9b2AOkAsync<ClientWorkoutDetailResult>(T9bCorrectAsync(client, id, setId, 5, 80m, typo.Own.Version, rir: 2m));
        var sets = corrected.Own!.Exercises[0].Sets;
        Assert.AreEqual(
            ((int?)5, (decimal?)80m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (decimal?)8m, (decimal?)2m, true, true),
            (sets[0].ActualRepetitions, sets[0].ActualLoad, sets[0].ActualLoadUnit, sets[0].ActualRpe, sets[0].ActualRir,
                sets[0].IsCompleted, sets[0].IsCorrected));
        Assert.IsFalse(sets[1].IsCorrected);
        Assert.AreNotEqual(typo.Own.Version, corrected.Own.Version);
        Assert.AreEqual((WorkoutExecutionStatus.Completed, new ClientWorkoutActionsView(false, false, false, true, true)),
            (corrected.Own.Status, corrected.Actions));
        Assert.AreEqual(((int?)5, (decimal?)80m, (string?)"Kilogram", (decimal?)8m, true, (string?)null), await T5aSetAsync(setId));

        // The database kept what it held, who changed it and when.
        CollectionAssert.AreEqual(
            new[] { $"5 800.000 Kilogram 8.0 {dalia.UserId} {RequiredTestClock.UtcNow:O}" },
            await T9bCorrectionsAsync(setId));

        // Records follow: day 0's 100 is the best 5 again, and day 1's history no longer holds the 800.
        var record = (await T9bRecordsAsync(client)).Single(item => item.Repetitions == 5);
        Assert.AreEqual((100m, dayZero), (record.Load, record.Date));
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");
        Assert.IsFalse(A13cRecords(history.Items.Single(item => item.WorkoutExecutionId == id)).Contains("800", StringComparison.Ordinal));
        Assert.IsFalse(corrected.Summary!.PersonalRecords.Any(item => item.Load == 800m));

        // Last time follows too.
        var carried = await N9b2ACarryOnAsync(client);
        StringAssert.Contains(N9b2ALastTime(carried.Exercises[0].PreviousPerformance), "1 5x80 Kilogram @8");

        // The same numbers again (RPE 8 is 2 in reserve) write nothing and answer the page as it stands, whatever version.
        var again = await N9b2AOkAsync<ClientWorkoutDetailResult>(T9bCorrectAsync(client, id, setId, 5, 80.000m, 0, rpe: 8m));
        Assert.AreEqual(corrected.Own.Version, again.Own!.Version);
        Assert.HasCount(1, await T9bCorrectionsAsync(setId));

        // A second correction keeps the first one's numbers in turn; a weight in pounds is never turned into kilograms.
        var pounds = await N9b2AOkAsync<ClientWorkoutDetailResult>(
            T9bCorrectAsync(client, id, setId, 5, 175m, corrected.Own.Version, unit: "Pound"));
        var inPounds = await T5aSetAsync(setId);
        Assert.AreEqual(((decimal?)175m, (string?)"Pound", (decimal?)null), (inPounds.Load, inPounds.Unit, inPounds.Rpe));
        Assert.HasCount(2, await T9bCorrectionsAsync(setId));
        StringAssert.StartsWith((await T9bCorrectionsAsync(setId))[1], "5 80.000 Kilogram 8.0 ");
        Assert.AreNotEqual(corrected.Own.Version, pounds.Own!.Version);
    }

    [TestMethod]
    public async Task T9bACorrectionIsRefusedAsTheSetRouteRefusesAndChangesNothing()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-refused", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-refused-dalia@example.test", address: "203.0.113.205");
        var client = dalia.Client;
        var finished = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m, 8m), null]));
        var id = finished.Own!.WorkoutExecutionId;
        var version = finished.Own.Version;
        var logged = finished.Own.Exercises[0].Sets[0].PerformanceId;
        var empty = finished.Own.Exercises[0].Sets[1].PerformanceId;

        // Nothing typed, as the player's tick answers it (T5a); then each of a set's limits.
        var nothing = await T9bCorrectAsync(client, id, logged, null, null, version);
        await AssertStatusAsync(nothing, HttpStatusCode.BadRequest);
        Assert.AreEqual(OwnWorkoutRule.NothingTypedRefusal, (await B7bErrorsAsync(nothing))["set"].Single());
        foreach (var refused in new[]
                 {
                     await T9bCorrectAsync(client, id, logged, 201, 100m, version),
                     await T9bCorrectAsync(client, id, logged, 5, 2_001m, version),
                     await T9bCorrectAsync(client, id, logged, 5, 100m, version, rpe: 10.5m),
                     await T9bCorrectAsync(client, id, logged, 5, 100m, version, rir: 5.5m),
                     await T9bCorrectAsync(client, id, logged, 5, 100m, version, rpe: 8m, rir: 2m),
                     await T9bCorrectAsync(client, id, logged, 5, 100m, version, unit: null),
                 })
        {
            await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
            Assert.IsTrue((await B7bErrorsAsync(refused)).ContainsKey("set"));
        }

        // A set never ticked done, and a set that is not this workout's.
        Assert.AreEqual(
            ("set_not_logged", "Only a set you logged can be corrected."),
            await A7ConflictAsync(await T9bCorrectAsync(client, id, empty, 5, 60m, version)));
        await AssertStatusAsync(await T9bCorrectAsync(client, id, Guid.NewGuid(), 5, 80m, version), HttpStatusCode.NotFound);

        // A stale version: another tab corrected the set since this one read the workout.
        await N9b2AOkAsync<ClientWorkoutDetailResult>(T9bCorrectAsync(client, id, logged, 5, 102.5m, version, rpe: 8m));
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await T9bCorrectAsync(client, id, logged, 5, 90m, version)));
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await T9bRemoveAsync(client, id, version)));
        Assert.AreEqual(((int?)5, (decimal?)102.5m, (string?)"Kilogram", (decimal?)8m, true, (string?)null), await T5aSetAsync(logged));
        Assert.HasCount(1, await T9bCorrectionsAsync(logged));
        Assert.HasCount(0, await T9bCorrectionsAsync(empty));

        // A workout of one's own still running is changed in the player, or discarded, never corrected or removed.
        var running = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 70m)]));
        var runningSet = running.Exercises[0].Sets[0].PerformanceId;
        Assert.AreEqual(
            ("own_workout_not_finished", "This workout isn't finished yet. Change the set in the workout itself."),
            await A7ConflictAsync(await T9bCorrectAsync(client, running.WorkoutExecutionId, runningSet, 5, 75m, running.Version)));
        Assert.AreEqual(
            ("own_workout_not_finished", "Only a finished workout can be removed. Discard a workout you are still doing."),
            await A7ConflictAsync(await T9bRemoveAsync(client, running.WorkoutExecutionId, running.Version)));
        Assert.AreEqual(((int?)5, (decimal?)70m, (string?)"Kilogram", (decimal?)null, true, (string?)null), await T5aSetAsync(runningSet));
        Assert.AreEqual(running.Version, (await N9b2ACarryOnAsync(client)).Version);
        Assert.HasCount(0, await T9bCorrectionsAsync(runningSet));
    }

    [TestMethod]
    public async Task T9bAProgramsWorkoutIsNeverRemovedOrCorrectedAndADiscardedOneIsMissing()
    {
        using var shapes = await N9b2DBothShapesAsync("t9b-shapes");
        var client = shapes.Trainee.Client;

        // A program's workout, finished, in the house; and a coach's client's in their coach's space, a set logged in it.
        var programVersion = (await N9b2ATodayAsync(client)).Workouts.Single().ExecutionVersion!.Value;
        var finishedProgram = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, shapes.ProgramWorkoutId, programVersion));
        Assert.AreEqual(T9bNotOwnRemove, await A7ConflictAsync(await T9bRemoveAsync(client, shapes.ProgramWorkoutId, finishedProgram.Version)));
        Assert.AreEqual(
            T9bNotOwnCorrect,
            await A7ConflictAsync(await T9bCorrectAsync(client, shapes.ProgramWorkoutId, shapes.ProgramSetId, 5, 80m, finishedProgram.Version)));
        using var coached = await N9b2DProgramWorkoutAsync("t9b-coached", N9b1FStartAtMidday());
        var coachedFinished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(coached.Client, coached.WorkoutId, coached.Version));
        Assert.AreEqual(T9bNotOwnRemove, await A7ConflictAsync(await T9bRemoveAsync(coached.Client, coached.WorkoutId, coachedFinished.Version)));
        Assert.AreEqual(
            T9bNotOwnCorrect,
            await A7ConflictAsync(await T9bCorrectAsync(coached.Client, coached.WorkoutId, coached.SetId, 5, 85m, coachedFinished.Version)));
        Assert.AreEqual(((int?)5, (decimal?)80m, (string?)"Kilogram", (decimal?)8m, true, (string?)null), await T5aSetAsync(coached.SetId));
        Assert.AreEqual(
            (1L, 1L),
            (await Phase6CountAsync(
                    RequiredDatabaseConnection,
                    """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'Completed' AND "RemovedAtUtc" IS NULL""",
                    shapes.ProgramWorkoutId),
                await Phase6CountAsync(
                    RequiredDatabaseConnection,
                    """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'Completed' AND "RemovedAtUtc" IS NULL""",
                    coached.WorkoutId)));
        Assert.HasCount(0, await T9bCorrectionsAsync(coached.SetId));

        // A discarded workout of one's own is out of the record: neither route finds it.
        var own = shapes.Own;
        await AssertStatusAsync(await T9aDiscardAsync(client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T9bRemoveAsync(client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NotFound);
        await AssertStatusAsync(
            await T9bCorrectAsync(client, own.WorkoutExecutionId, own.Exercises[0].Sets[0].PerformanceId, 5, 80m, own.Version),
            HttpStatusCode.NotFound);
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, own.WorkoutExecutionId));
    }

    [TestMethod]
    public async Task T9bAOnlyTheTraineeRemovesOrCorrectsTheirWorkout()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-scope", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-scope-dalia@example.test", address: "203.0.113.206");
        using var jad = await N9a1TraineeAsync(house.TenantId, "t9b-scope-jad@example.test", "Jad", "Saliba", address: "203.0.113.207");
        var finished = await T9bFinishedOwnAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 70m)]));
        var id = finished.Own!.WorkoutExecutionId;
        var setId = finished.Own.Exercises[0].Sets[0].PerformanceId;
        var version = finished.Own.Version;

        async Task AssertBothAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(status, (await T9bRemoveAsync(caller, id, version)).StatusCode, who);
            Assert.AreEqual(status, (await T9bCorrectAsync(caller, id, setId, 5, 75m, version)).StatusCode, who);
        }

        // Another trainee: as if it did not exist. The house's staff: no client route is theirs.
        await AssertBothAsync(jad.Client, HttpStatusCode.NotFound, "another trainee");
        await AssertBothAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertBothAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");

        // The same trainee under a coach's header: that space holds no such workout.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t9b-scope-zeina@example.test", "Zeina Rahme", "T9b Scope Gym");
        var daliaThere = await InviteAndAcceptAsync(zeina, dalia.Client, "t9b-scope-dalia@example.test", newAccount: false);
        await CreateFreeTrainingEnrollmentAsync(zeina, daliaThere, today);
        SetTenant(dalia.Client, zeinaSpace);
        await AssertBothAsync(dalia.Client, HttpStatusCode.NotFound, "the coach's header");
        SetTenant(dalia.Client, house.TenantId);

        // Blocked: the page offers nothing and both are refused.
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, true);
        Assert.AreEqual(ClientWorkoutActionsView.None, (await T9bReadAsync(dalia.Client, id)).Actions);
        await AssertBothAsync(dalia.Client, HttpStatusCode.Forbidden, "blocked");
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, false);

        // Still hers, finished and as logged.
        Assert.AreEqual(((int?)5, (decimal?)70m, (string?)"Kilogram", (decimal?)null, true, (string?)null), await T5aSetAsync(setId));
        Assert.AreEqual(version, (await T9bReadAsync(dalia.Client, id)).Own!.Version);

        // Once she leaves, her record is read-only (ADR 0027): her membership is gone, so the house answers 403.
        await N9a1LeaveAsync(dalia.Client, "Training at home for now");
        await AssertBothAsync(dalia.Client, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(((int?)5, (decimal?)70m, (string?)"Kilogram", (decimal?)null, true, (string?)null), await T5aSetAsync(setId));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'Completed' AND "RemovedAtUtc" IS NULL""",
                id));
        Assert.HasCount(0, await T9bCorrectionsAsync(setId));
    }

    /// <summary>
    /// A client the house's Coach invited and gave a program: their own 5 × 800 typo before the program's 5 × 100 hides the
    /// program's record, in the share facts, Coach Today, the coach's records and history of the lift; corrected, the
    /// record comes back everywhere; removed, the workout leaves the coach's reads and the client page's last workout,
    /// the program's workout becomes the lift's starting line, so its record goes with it (T12a), and a max the coach
    /// recorded from it keeps its own record (STR-017).
    /// </summary>
    [TestMethod]
    public async Task T9bAShareFactsCoachTodayAndTheCoachsReadsFollowACorrectionAndARemoval()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-coached", withCoach: true);
        var coach = house.Coach!;
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(coach, rana, house.TenantId, "t9b-coached-rana@example.test", "Rana", "Haddad");
        var resources = await CreateTrainingResourcesAsync(coach, ranaId, 8, 1, today);
        var block = await AssignAsync(coach, ranaId, resources, today);
        var lift = resources.Exercise.Id;

        var own = await T9bFinishedOwnAsync(rana, new N9b2ALift(lift, [new N9b2ADone(5, 800m)]));
        var ownId = own.Own!.WorkoutExecutionId;
        var maxes = $"/api/strength/clients/{ranaId}/maxes";
        await AssertStatusAsync(await T9bRecordMaxAsync(coach, ranaId, lift, ownId), HttpStatusCode.OK);
        var maxesBefore = await coach.GetStringAsync(maxes);
        R31Tick();
        var finish = await R61aFinishTodaysWorkoutAsync(rana, 100m);
        Assert.IsEmpty(finish.PersonalRecords, "The 800 hides the program's 100.");
        Assert.AreEqual(0, (await ReadSliceAsync<ClientProgramSummaryResult>(rana, R61aSummaryUrl(block.Id))).Program!.PersonalRecordCount);
        var programId = (await ReadSliceAsync<ClientWorkoutHistoryPage>(rana, "/api/training/me/history")).Items
            .Single(item => !item.IsOwnWorkout).WorkoutExecutionId;
        Assert.AreEqual("none | none", await T9bCoachFeedAsync(coach, programId, ownId), "The 800 was the lift's starting line.");
        Assert.AreEqual(800m, (await T9bCoachRecordsAsync(coach, ranaId)).Single().Load);

        // Corrected to 80: the program's 100 is a record in the share facts, Coach Today, history and the coach's records.
        await N9b2AOkAsync<ClientWorkoutDetailResult>(
            T9bCorrectAsync(rana, ownId, own.Own.Exercises[0].Sets[0].PerformanceId, 5, 80m, own.Own.Version));
        Assert.AreEqual(1, (await ReadSliceAsync<ClientProgramSummaryResult>(rana, R61aSummaryUrl(block.Id))).Program!.PersonalRecordCount);
        Assert.AreEqual("100 Kilogram | none", await T9bCoachFeedAsync(coach, programId, ownId));
        Assert.AreEqual(100m, (await T9bCoachRecordsAsync(coach, ranaId)).Single().Load);
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(rana, "/api/training/me/history");
        Assert.AreEqual("100 Kilogram", A13cRecords(history.Items.Single(item => item.WorkoutExecutionId == programId)));
        var liftHistory = $"/api/training/clients/{ranaId}/exercises/{lift}/history";
        var corrected = await ReadSliceAsync<ExerciseHistoryPage>(coach, liftHistory);
        Assert.AreEqual((2, (decimal?)80m), (corrected.Total, corrected.Items.Single(item => item.WorkoutExecutionId == ownId).Load));
        Assert.AreEqual(maxesBefore, await coach.GetStringAsync(maxes), "A max keeps its own numbers.");

        // Removed: it leaves the coach's history of the lift, Coach Today and the client page. The program's workout is now
        // the lift's first, its starting line, so it marks no record; 100 stands as the strongest set so far.
        await AssertStatusAsync(await T9bRemoveAsync(rana, ownId, (await T9bReadAsync(rana, ownId)).Own!.Version), HttpStatusCode.NoContent);
        Assert.AreEqual("none", await T9bCoachFeedAsync(coach, programId, ownId));
        Assert.AreEqual(1, (await ReadSliceAsync<ExerciseHistoryPage>(coach, liftHistory)).Total);
        Assert.AreEqual(100m, (await T9bCoachRecordsAsync(coach, ranaId)).Single().Load);
        Assert.AreEqual(0, (await ReadSliceAsync<ClientProgramSummaryResult>(rana, R61aSummaryUrl(block.Id))).Program!.PersonalRecordCount);
        var overview = await ReadSliceAsync<ClientProfileOverviewView>(coach, $"/api/clients/{ranaId}/overview");
        Assert.AreEqual(programId, overview.LastWorkout!.SubjectId);
        Assert.AreEqual(programId, (await ReadSliceAsync<ClientWorkoutHistoryPage>(rana, "/api/training/me/history")).Items.Single().WorkoutExecutionId);

        // The max recorded from it stays; no new one names it.
        Assert.AreEqual(maxesBefore, await coach.GetStringAsync(maxes));
        Assert.AreEqual(
            "The source workout does not belong to this client.",
            await A7FieldErrorAsync(await T9bRecordMaxAsync(coach, ranaId, lift, ownId), "sourceWorkoutExecutionId"));

        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, ownId));

        // A later workout of one's own is the client page's last workout until it is removed.
        R31Tick();
        var later = await T9bFinishedOwnAsync(rana, new N9b2ALift(lift, [new N9b2ADone(5, 50m)]));
        var laterId = later.Own!.WorkoutExecutionId;
        Assert.AreEqual(laterId, (await ReadSliceAsync<ClientProfileOverviewView>(coach, $"/api/clients/{ranaId}/overview")).LastWorkout!.SubjectId);
        await AssertStatusAsync(await T9bRemoveAsync(rana, laterId, later.Own.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(programId, (await ReadSliceAsync<ClientProfileOverviewView>(coach, $"/api/clients/{ranaId}/overview")).LastWorkout!.SubjectId);
    }

    [TestMethod]
    public async Task T9bATwoRemovesAtOnceBothAnswerDoneAndOneWrites()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-twice", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-twice-dalia@example.test", address: "203.0.113.208");
        var finished = await T9bFinishedOwnAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 60m)]));
        var id = finished.Own!.WorkoutExecutionId;
        await RefreshCsrfAsync(dalia.Client);
        HttpResponseMessage[] answers;
        RequiredInsertBarrier.Arm("UPDATE training.\"WorkoutExecutions\"", 2, "UPDATE");
        try
        {
            answers = await Task.WhenAll(
                T9bRemoveAsIsAsync(dalia.Client, id, finished.Own.Version),
                T9bRemoveAsIsAsync(dalia.Client, id, finished.Own.Version));
            Assert.IsGreaterThanOrEqualTo(2, RequiredInsertBarrier.Arrived, "The two removes never raced.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        foreach (var answer in answers)
        {
            await AssertStatusAsync(answer, HttpStatusCode.NoContent);
        }

        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, id));
        Assert.IsEmpty((await ReadSliceAsync<ClientWorkoutHistoryPage>(dalia.Client, "/api/training/me/history")).Items);
    }

    [TestMethod]
    public async Task T9bATwoCorrectionsAtOnceWriteOneAndARemovalBeatsAWaitingCorrection()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9b-race", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9b-race-dalia@example.test", address: "203.0.113.209");
        var client = dalia.Client;
        var finished = await T9bFinishedOwnAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 800m)]));
        var id = finished.Own!.WorkoutExecutionId;
        var setId = finished.Own.Exercises[0].Sets[0].PerformanceId;

        // Two tabs correct the same set from the same read: one is kept, the other is stale.
        await RefreshCsrfAsync(client);
        HttpResponseMessage[] answers;
        RequiredInsertBarrier.Arm("UPDATE training.\"WorkoutSetPerformances\"", 2, "UPDATE");
        try
        {
            answers = await Task.WhenAll(
                T9bCorrectAsIsAsync(client, id, setId, 5, 80m, finished.Own.Version, null, null, "Kilogram"),
                T9bCorrectAsIsAsync(client, id, setId, 5, 85m, finished.Own.Version, null, null, "Kilogram"));
            Assert.IsGreaterThanOrEqualTo(2, RequiredInsertBarrier.Arrived, "The two corrections never raced.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        var statuses = answers.Select(answer => answer.StatusCode).Order().ToArray();
        CollectionAssert.AreEqual(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, statuses);
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(answers.Single(answer => answer.StatusCode == HttpStatusCode.Conflict)));
        Assert.HasCount(1, await T9bCorrectionsAsync(setId));
        var kept = (await T5aSetAsync(setId)).Load;
        Assert.IsTrue(kept is 80m or 85m, $"The set holds {kept}.");

        // A correction that read the workout and waits before its write, while the workout is removed: it writes nothing.
        var page = await T9bReadAsync(client, id);
        Task<HttpResponseMessage> correction;
        RequiredInsertBarrier.Arm("UPDATE training.\"WorkoutSetPerformances\"", 2, "UPDATE");
        try
        {
            correction = T9bCorrectAsync(client, id, setId, 5, 90m, page.Own!.Version);
            Assert.AreNotSame(correction, await Task.WhenAny(correction, RequiredInsertBarrier.ArrivedAsync(1)), "The correction answered before its write.");
            await AssertStatusAsync(await T9bRemoveAsync(client, id, page.Own.Version), HttpStatusCode.NoContent);
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await correction));
        Assert.AreEqual(kept, (await T5aSetAsync(setId)).Load);
        Assert.HasCount(1, await T9bCorrectionsAsync(setId));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9bVoidedRowSql, id));
    }

    [TestMethod]
    public void T9bATheTwoRoutesAreAClientsAloneAndRoutineWrites()
    {
        var routes = A10bApiRoutes().Where(route => T9bRouteNames.Contains(A10bName(route))).ToArray();
        CollectionAssert.AreEquivalent(T9bRouteNames, routes.Select(A10bName).ToArray());
        foreach (var route in routes)
        {
            var name = A10bName(route);
            Assert.StartsWith(N9b2AWorkoutsUrl + "/{workoutExecutionId:guid}", route.RoutePattern.RawText!, name);
            CollectionAssert.AreEqual(
                N9b2ATenantClientPolicy,
                route.Metadata.GetOrderedMetadata<IAuthorizeData>().Select(data => data.Policy).OfType<string>().ToArray(),
                name);
            Assert.IsNull(route.Metadata.GetMetadata<IAllowAnonymous>(), name);
            Assert.IsNull(route.Metadata.GetMetadata<AllowedWhileWorkspaceReadOnly>(), name);
            Assert.AreEqual(RateLimitPolicies.RoutineWrite, A10bPolicy(route), name);
            var remove = name == "RemoveMyOwnWorkout";
            CollectionAssert.AreEqual(
                remove ? T9bRemoveParameters : T9bCorrectParameters,
                route.RoutePattern.Parameters.Select(parameter => parameter.Name).ToArray(),
                name);
            CollectionAssert.AreEqual(
                remove ? N9b2APostOnly : T9bPutOnly,
                route.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.ToArray(),
                name);
        }
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> T9bRemoveAsync(HttpClient client, Guid workoutId, uint version)
    {
        await RefreshCsrfAsync(client);
        return await T9bRemoveAsIsAsync(client, workoutId, version);
    }

    /// <summary>The remove with the token the client holds now, for two sent at once.</summary>
    private static Task<HttpResponseMessage> T9bRemoveAsIsAsync(HttpClient client, Guid workoutId, uint version) =>
        client.PostAsJsonAsync($"{N9b2AWorkoutsUrl}/{workoutId}/remove", new { version });

    /// <summary>Corrects a set to these numbers, the weight in <paramref name="unit"/> (none with no weight).</summary>
    private static async Task<HttpResponseMessage> T9bCorrectAsync(
        HttpClient client,
        Guid workoutId,
        Guid setId,
        int? repetitions,
        decimal? load,
        uint version,
        decimal? rpe = null,
        decimal? rir = null,
        string? unit = "Kilogram")
    {
        await RefreshCsrfAsync(client);
        return await T9bCorrectAsIsAsync(client, workoutId, setId, repetitions, load, version, rpe, rir, unit);
    }

    private static Task<HttpResponseMessage> T9bCorrectAsIsAsync(
        HttpClient client,
        Guid workoutId,
        Guid setId,
        int? repetitions,
        decimal? load,
        uint version,
        decimal? rpe,
        decimal? rir,
        string? unit) =>
        client.PutAsJsonAsync(
            $"{N9b2AWorkoutsUrl}/{workoutId}/sets/{setId}/correction",
            new { repetitions, load, loadUnit = load is null ? null : unit, rpe, rir, version });

    private static Task<ClientWorkoutDetailResult> T9bReadAsync(HttpClient client, Guid workoutId) =>
        ReadSliceAsync<ClientWorkoutDetailResult>(client, $"{N9b2AWorkoutsUrl}/{workoutId}");

    /// <summary>Builds a workout of one's own as its player does, finishes it, and reads its page.</summary>
    private static async Task<ClientWorkoutDetailResult> T9bFinishedOwnAsync(HttpClient client, params N9b2ALift[] lifts)
    {
        var built = await N9b2ABuildAsync(client, lifts);
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, built.WorkoutExecutionId, built.Version));
        return await T9bReadAsync(client, built.WorkoutExecutionId);
    }

    private static async Task<IReadOnlyList<ClientPersonalRecordView>> T9bRecordsAsync(HttpClient client) =>
        (await ReadSliceAsync<ClientPersonalRecordsResult>(client, "/api/training/me/personal-records")).Items;

    private static async Task<IReadOnlyList<ClientPersonalRecordView>> T9bCoachRecordsAsync(HttpClient coach, Guid clientId) =>
        (await ReadSliceAsync<ClientPersonalRecordsResult>(coach, $"/api/training/clients/{clientId}/personal-records")).Items;

    /// <summary>The week's day: the workouts of one's own finished on it, and the workouts done on it.</summary>
    private static async Task<(int Trained, int OwnCompleted)> T9bWeekDayAsync(HttpClient client, DateOnly day)
    {
        var week = await ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week");
        var found = week.Days.SingleOrDefault(item => item.Date == day);
        return found is null ? (-1, -1) : (found.Trained, found.OwnCompleted);
    }

    /// <summary>Progress's count of workouts of one's own finished: in its recent days and in its window.</summary>
    private static async Task<(int Recent, int Window)> T9bOwnProgressAsync(HttpClient client)
    {
        var training = (await ReadSliceAsync<ProgressDashboardView>(client, N9b5DashboardUrl)).Training.Context!;
        return (training.RecentOwnCompletedWorkoutCount, training.WindowOwnCompletedWorkoutCount);
    }

    /// <summary>Coach Today's records for these workouts, newest first, each workout's records or "none" (an hour on).</summary>
    private async Task<string> T9bCoachFeedAsync(HttpClient coach, params Guid[] workoutIds)
    {
        var feed = (await A13cReadCoachTodayAsync(coach)).View.Activity
            .Where(item => item.Kind == CoachActivityKind.WorkoutCompleted && workoutIds.Contains(item.SubjectId))
            .ToArray();
        return string.Join(" | ", feed.Select(item => A13cRecords(item) is { Length: > 0 } records ? records : "none"));
    }

    /// <summary>The coach records a working max of 100 kg today for the client, naming the workout it came from.</summary>
    private async Task<HttpResponseMessage> T9bRecordMaxAsync(HttpClient coach, Guid clientId, Guid exerciseId, Guid sourceWorkoutId)
    {
        await RefreshCsrfAsync(coach);
        return await coach.PostAsJsonAsync($"/api/strength/clients/{clientId}/maxes", new
        {
            exerciseId,
            kind = "CoachWorkingMax",
            value = 100m,
            unit = "Kilogram",
            effectiveDate = N9a1HouseToday(),
            source = "Manual",
            methodKey = (string?)null,
            methodVersion = (string?)null,
            sourceWorkoutExecutionId = sourceWorkoutId,
            note = (string?)null,
        });
    }

    /// <summary>
    /// A set's corrections in the order they were written (the row's own insert time: the frozen test clock may stand
    /// after the database's), each as "reps load unit rpe who when" from what the set held before (the database's own
    /// text for numbers, ISO 8601 for the time).
    /// </summary>
    private async Task<List<string>> T9bCorrectionsAsync(Guid setId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT concat_ws(' ', "PreviousRepetitions", "PreviousLoad", "PreviousLoadUnit", "PreviousRpe", "CorrectedByUserId"),
                   "CorrectedAtUtc"
            FROM training."WorkoutSetCorrections" WHERE "WorkoutSetPerformanceId" = @id
            ORDER BY "CreatedAtUtc", "Id"
            """;
        command.Parameters.AddWithValue("id", setId);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<string>();
        while (await reader.ReadAsync())
        {
            rows.Add($"{reader.GetString(0)} {reader.GetFieldValue<DateTimeOffset>(1).ToUniversalTime():O}");
        }

        return rows;
    }
}
