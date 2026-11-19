using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T9a (ADR 0042, decision D5) through its routes: a trainee discards a workout of their own
/// started by mistake, which leaves every read and frees the next start while its rows stay, and opens any of their
/// workouts, running or finished, a program's or their own, on one read that says what they may do with it now. Every
/// name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private static readonly string[] T9aRouteNames = ["DiscardMyOwnWorkout", "GetMyWorkout"];

    private static readonly (string Code, string Message) T9aNotOwn =
        ("own_workout_only", "Only a workout of your own can be discarded. Finish a program's workout with what you logged.");

    private static readonly string[] T9aGetOnly = ["GET"];

    private static readonly string[] T9aRouteParameters = ["workoutExecutionId"];

    private const string T9aRemovedRowSql = """
        SELECT count(*) FROM training."WorkoutExecutions"
        WHERE "Id" = @id AND "Status" = 'Discarded' AND "RemovedAtUtc" IS NOT NULL AND "CompletedAtUtc" IS NULL
        """;

    [TestMethod]
    public async Task T9aADiscardFreesTheNextStartKeepsEveryRowAndLeavesEveryRead()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-discard", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-discard-dalia@example.test", address: "203.0.113.193");
        var client = dalia.Client;

        // One finished workout of her own at 100 kg, then one started by mistake at 200 kg.
        var kept = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        await AssertStatusAsync(await N9b2AFinishAsync(client, kept.WorkoutExecutionId, kept.Version), HttpStatusCode.OK);
        var mistake = await N9b2ABuildAsync(
            client,
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 200m), null]),
            new N9b2ALift(library.Hold.Id, [null]));
        var id = mistake.WorkoutExecutionId;
        await AssertStatusAsync(await N9b2ANoteAsync(client, id, null, "Wrong day."), HttpStatusCode.OK);
        mistake = await N9b2ACarryOnAsync(client);
        var history = await client.GetStringAsync("/api/training/me/history");
        var records = await client.GetStringAsync("/api/training/me/personal-records");
        var week = await client.GetStringAsync("/api/training/me/week");
        Assert.AreEqual((2L, 3L), await N9b2ARowsAsync(id));

        // Discarded with the version it was read at; asked again with a stale one, it answers as done.
        await AssertStatusAsync(await T9aDiscardAsync(client, id, mistake.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T9aDiscardAsync(client, id, mistake.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await T9aDiscardAsync(client, id, 0), HttpStatusCode.NoContent);

        // Nothing is erased: the rows, the note, who discarded it.
        Assert.AreEqual((2L, 3L), await N9b2ARowsAsync(id));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, id));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                $"""SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "RemovedByUserId" = '{dalia.UserId}'""",
                id));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = @id""", id));

        // Every read leaves it: Today offers nothing to carry on with, history, records and the week read as before.
        Assert.IsNull((await N9b2ATodayAsync(client)).OwnWorkout);
        Assert.AreEqual(history, await client.GetStringAsync("/api/training/me/history"));
        Assert.AreEqual(records, await client.GetStringAsync("/api/training/me/personal-records"));
        Assert.AreEqual(week, await client.GetStringAsync("/api/training/me/week"));
        Assert.AreEqual(100m, (await ReadSliceAsync<ClientPersonalRecordsResult>(client, "/api/training/me/personal-records")).Items.Single().Load);
        await AssertStatusAsync(await client.GetAsync($"{N9b2AWorkoutsUrl}/{id}"), HttpStatusCode.NotFound);

        // Every write answers as for a missing workout, a note and a start from it too.
        var squat = mistake.Exercises[0];
        foreach (var (route, response) in await N9b2AChangesAsync(
                     client, id, library.Raise.Id, squat.PerformanceId, squat.Sets[^1].PerformanceId, mistake.Version))
        {
            Assert.AreEqual(HttpStatusCode.NotFound, response.StatusCode, route);
        }

        await AssertStatusAsync(await N9b2ANoteAsync(client, id, null, "Again."), HttpStatusCode.NotFound);
        await AssertStatusAsync(await N9b2AStartAsync(client, id), HttpStatusCode.NotFound);
        Assert.AreEqual((2L, 3L), await N9b2ARowsAsync(id));

        // The next start is free.
        var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(client));
        Assert.AreNotEqual(id, next.WorkoutExecutionId);
        Assert.AreEqual(today, next.Date);
    }

    [TestMethod]
    public async Task T9aADiscardedWorkoutsStillCountInTheTenADayAndKeepTheHousesMark()
    {
        // A client the house invited (no sign-up, so nothing else keeps the house's mark), as N9b2R's test has her.
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-ten", withCoach: true);
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(house.Coach!, rana, house.TenantId, "t9a-ten-rana@example.test", "Rana", "Haddad");
        var training = await CreateTrainingResourcesAsync(house.Coach!, ranaId, 8, 1, today);
        await AssignAsync(house.Coach!, ranaId, training, today);
        for (var count = 0; count < OwnWorkoutRule.MaximumStartedPerDay; count++)
        {
            var started = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(rana));
            await AssertStatusAsync(
                await T9aDiscardAsync(rana, started.WorkoutExecutionId, started.Version),
                HttpStatusCode.NoContent);
        }

        Assert.AreEqual(
            ("own_workout_daily_limit", "You have started 10 workouts today, the most one day holds. Start the next one tomorrow."),
            await A7ConflictAsync(await N9b2AStartAsync(rana)));
        Assert.AreEqual(
            10L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id AND "Status" = 'Discarded'""",
                ranaId));
        var (code, said) = await N9a1HouseCommandAsync("clear");
        Assert.AreEqual(2, code, said);
        StringAssert.Contains(said, "holds workouts its clients logged on their own and keeps its mark.");
    }

    [TestMethod]
    public async Task T9aATwoDiscardsAtOnceBothAnswerDoneAndOneWrites()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-twice", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-twice-dalia@example.test", address: "203.0.113.195");
        var workout = await N9b2ABuildAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 60m)]));
        await RefreshCsrfAsync(dalia.Client);
        HttpResponseMessage[] answers;
        RequiredInsertBarrier.Arm("UPDATE training.\"WorkoutExecutions\"", 2, "UPDATE");
        try
        {
            answers = await Task.WhenAll(
                T9aDiscardAsIsAsync(dalia.Client, workout.WorkoutExecutionId, workout.Version),
                T9aDiscardAsIsAsync(dalia.Client, workout.WorkoutExecutionId, workout.Version));
            Assert.IsGreaterThanOrEqualTo(2, RequiredInsertBarrier.Arrived, "The two discards never raced.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        foreach (var answer in answers)
        {
            await AssertStatusAsync(answer, HttpStatusCode.NoContent);
        }

        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, workout.WorkoutExecutionId));
        Assert.IsNull((await N9b2ATodayAsync(dalia.Client)).OwnWorkout);
    }

    [TestMethod]
    public async Task T9aADiscardRacingASetSaveLeavesTheSetAsItWas()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-race", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-race-dalia@example.test", address: "203.0.113.196");
        var workout = await N9b2ABuildAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [null]));
        var setId = workout.Exercises.Single().Sets.Single().PerformanceId;
        Task<HttpResponseMessage> save;
        RequiredInsertBarrier.Arm("UPDATE training.\"WorkoutSetPerformances\"", 2, "UPDATE");
        try
        {
            // The save has read the workout running and waits just before its write; the discard goes first.
            save = N9b2ALogAsync(dalia.Client, workout.WorkoutExecutionId, setId, 5, 90m, null, workout.Version);
            Assert.AreNotSame(save, await Task.WhenAny(save, RequiredInsertBarrier.ArrivedAsync(1)), "The save answered before its write.");
            await AssertStatusAsync(
                await T9aDiscardAsync(dalia.Client, workout.WorkoutExecutionId, workout.Version),
                HttpStatusCode.NoContent);
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await save));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """
                SELECT count(*) FROM training."WorkoutSetPerformances"
                WHERE "Id" = @id AND "ActualLoad" IS NULL AND "ActualRepetitions" IS NULL AND NOT "IsCompleted"
                """,
                setId));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, T9aRemovedRowSql, workout.WorkoutExecutionId));
        await AssertStatusAsync(
            await N9b2ALogAsync(dalia.Client, workout.WorkoutExecutionId, setId, 5, 90m, null, workout.Version),
            HttpStatusCode.NotFound);
    }

    [TestMethod]
    public async Task T9aAProgramsWorkoutAndAFinishedOneAreNeverDiscarded()
    {
        using var shapes = await N9b2DBothShapesAsync("t9a-shapes");
        var client = shapes.Trainee.Client;
        var programVersion = (await N9b2ATodayAsync(client)).Workouts.Single().ExecutionVersion!.Value;

        // A program's workout, running, in the house; and a coach's client's in their coach's space.
        Assert.AreEqual(T9aNotOwn, await A7ConflictAsync(await T9aDiscardAsync(client, shapes.ProgramWorkoutId, programVersion)));
        using var program = await N9b2DProgramWorkoutAsync("t9a-coached", N9b1FStartAtMidday());
        Assert.AreEqual(T9aNotOwn, await A7ConflictAsync(await T9aDiscardAsync(program.Client, program.WorkoutId, program.Version)));
        Assert.AreEqual(
            (1L, 1L),
            (await Phase6CountAsync(
                    RequiredDatabaseConnection,
                    """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'InProgress' AND "RemovedAtUtc" IS NULL""",
                    shapes.ProgramWorkoutId),
                await Phase6CountAsync(
                    RequiredDatabaseConnection,
                    """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'InProgress' AND "RemovedAtUtc" IS NULL""",
                    program.WorkoutId)));

        // A finished workout of one's own is history: discard refuses it as every other change does.
        var own = shapes.Own;
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, own.WorkoutExecutionId, own.Version));
        Assert.AreEqual(N9b2AImmutable, await A7ConflictAsync(await T9aDiscardAsync(client, own.WorkoutExecutionId, finished.Version)));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutExecutions" WHERE "Id" = @id AND "Status" = 'Completed' AND "RemovedAtUtc" IS NULL""",
                own.WorkoutExecutionId));
    }

    [TestMethod]
    public async Task T9aAOnlyTheTraineeReadsOrDiscardsTheirWorkout()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-scope", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-scope-dalia@example.test", address: "203.0.113.197");
        using var jad = await N9a1TraineeAsync(house.TenantId, "t9a-scope-jad@example.test", "Jad", "Saliba", address: "203.0.113.198");
        var workout = await N9b2ABuildAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 70m)]));
        var id = workout.WorkoutExecutionId;
        var read = $"{N9b2AWorkoutsUrl}/{id}";

        // Another trainee: as if it did not exist.
        await AssertStatusAsync(await jad.Client.GetAsync(read), HttpStatusCode.NotFound);
        await AssertStatusAsync(await T9aDiscardAsync(jad.Client, id, workout.Version), HttpStatusCode.NotFound);

        // The house's staff: no client route is theirs.
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await AssertStatusAsync(await staff.GetAsync(read), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await T9aDiscardAsync(staff, id, workout.Version), HttpStatusCode.Forbidden);
        }

        // Signed out.
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await anonymous.GetAsync(read), HttpStatusCode.Unauthorized);

        // The same trainee under a coach's header: that space holds no such workout.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t9a-scope-zeina@example.test", "Zeina Rahme", "T9a Scope Gym");
        var daliaThere = await InviteAndAcceptAsync(zeina, dalia.Client, "t9a-scope-dalia@example.test", newAccount: false);
        await CreateFreeTrainingEnrollmentAsync(zeina, daliaThere, today);
        SetTenant(dalia.Client, zeinaSpace);
        await AssertStatusAsync(await dalia.Client.GetAsync(read), HttpStatusCode.NotFound);
        await AssertStatusAsync(await T9aDiscardAsync(dalia.Client, id, workout.Version), HttpStatusCode.NotFound);
        SetTenant(dalia.Client, house.TenantId);

        // Blocked: the read says why and carries no workout; the discard is refused.
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, true);
        var closed = await ReadSliceAsync<ClientWorkoutDetailResult>(dalia.Client, read);
        Assert.AreEqual(
            (false, "RelationshipBlocked", (OwnWorkoutView?)null, (ClientWorkoutView?)null, (WorkoutFinishSummaryView?)null),
            (closed.IsAllowed, closed.AccessReason, closed.Own, closed.Program, closed.Summary));
        Assert.AreEqual(ClientWorkoutActionsView.None, closed.Actions);
        await AssertStatusAsync(await T9aDiscardAsync(dalia.Client, id, workout.Version), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, dalia.ProfileId, false);

        // Still hers, still running.
        Assert.AreEqual(id, (await N9b2ACarryOnAsync(dalia.Client)).WorkoutExecutionId);
    }

    [TestMethod]
    public async Task T9aAWorkoutOfOnesOwnReadsRunningAndFinished()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-own-read", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-own-read-dalia@example.test", address: "203.0.113.199");
        var client = dalia.Client;
        var workout = await N9b2ABuildAsync(
            client,
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m), new N9b2ADone(3, 110m, 8m)]),
            new N9b2ALift(library.Hold.Id, [null]));
        await AssertStatusAsync(await N9b2ANoteAsync(client, workout.WorkoutExecutionId, null, "Felt strong."), HttpStatusCode.OK);
        workout = await N9b2ACarryOnAsync(client);

        // Running: the player's own view, its version, the day done, and every action but those T9b builds.
        var running = await ReadSliceAsync<ClientWorkoutDetailResult>(client, $"{N9b2AWorkoutsUrl}/{workout.WorkoutExecutionId}");
        Assert.AreEqual((true, "Granted"), (running.IsAllowed, running.AccessReason));
        Assert.IsNull(running.Program);
        Assert.AreEqual(N9b2ALine(workout), N9b2ALine(running.Own!));
        Assert.AreEqual((workout.Version, WorkoutExecutionStatus.InProgress), (running.Own!.Version, running.Own.Status));
        Assert.AreEqual("Felt strong.", running.Own.Notes.Single().Text);
        Assert.AreEqual(((string?)null, (DateOnly?)today, (DateOnly?)null, (int?)null),
            (running.ProgramName, running.StartedOn, running.PlannedOn, running.NextNotesSkip));
        Assert.AreEqual(new ClientWorkoutActionsView(true, true, true, false, false), running.Actions);
        Assert.AreEqual((2, 3), (running.Summary!.CompletedSetCount, running.Summary.TotalSetCount));

        // Finished: the finish screen's summary; it is removed or its sets corrected now (T9b), no longer logged.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(42));
        var finish = await N9b2AFinishAsync(client, workout.WorkoutExecutionId, workout.Version);
        await AssertStatusAsync(finish, HttpStatusCode.OK);
        var summary = (await ReadSlicePayloadAsync<WorkoutExecutionView>(finish)).FinishSummary!;
        var finished = await ReadSliceAsync<ClientWorkoutDetailResult>(client, $"{N9b2AWorkoutsUrl}/{workout.WorkoutExecutionId}");
        Assert.AreEqual(WorkoutExecutionStatus.Completed, finished.Own!.Status);
        Assert.AreEqual(new ClientWorkoutActionsView(false, false, false, true, true), finished.Actions);
        Assert.AreEqual(
            (summary.DurationSeconds, summary.CompletedSetCount, summary.TotalSetCount),
            (finished.Summary!.DurationSeconds, finished.Summary.CompletedSetCount, finished.Summary.TotalSetCount));
        CollectionAssert.AreEqual(summary.Volume.ToArray(), finished.Summary.Volume.ToArray());
        CollectionAssert.AreEqual(summary.PersonalRecords.ToArray(), finished.Summary.PersonalRecords.ToArray());
        Assert.AreEqual(42 * 60, finished.Summary.DurationSeconds);
    }

    [TestMethod]
    public async Task T9aAProgramsWorkoutReadsAsThePlayerDidAndACoachsClientOnlyReadsIt()
    {
        var today = N9b1FStartAtMidday();

        // In the house: a running program's workout is logged and finished from its page, never discarded.
        using var shapes = await N9b2DBothShapesAsync("t9a-program-read");
        var client = shapes.Trainee.Client;
        var player = (await N9b2ATodayAsync(client)).Workouts.Single();
        var read = await ReadSliceAsync<ClientWorkoutDetailResult>(client, $"{N9b2AWorkoutsUrl}/{shapes.ProgramWorkoutId}");
        Assert.IsNull(read.Own);
        Assert.AreEqual(player.ExecutionVersion, read.Program!.ExecutionVersion);
        Assert.AreEqual((player.Name, player.CoachNotes), (read.Program.Name, read.Program.CoachNotes));
        Assert.AreEqual(
            player.Exercises.Single().Sets.Single().PrescribedRepetitionsMinimum,
            read.Program.Exercises.Single().Sets.Single().PrescribedRepetitionsMinimum);
        Assert.AreEqual(((DateOnly?)today, (DateOnly?)today), (read.StartedOn, read.PlannedOn));
        Assert.IsFalse(string.IsNullOrEmpty(read.ProgramName));
        Assert.AreEqual(new ClientWorkoutActionsView(true, true, false, false, false), read.Actions);

        // A coach's client reads theirs, running and finished, and is offered nothing on the page.
        using var program = await N9b2DProgramWorkoutAsync("t9a-program-coached", today);
        var url = $"{N9b2AWorkoutsUrl}/{program.WorkoutId}";
        var coached = await ReadSliceAsync<ClientWorkoutDetailResult>(program.Client, url);
        Assert.AreEqual(program.Version, coached.Program!.ExecutionVersion);
        Assert.AreEqual(ClientWorkoutActionsView.None, coached.Actions);
        Assert.AreEqual(5, coached.Program.Exercises.Single().Sets.Single().ActualRepetitions);
        Assert.AreEqual(1, coached.Summary!.CompletedSetCount);
        await AssertStatusAsync(await N9b2AFinishAsync(program.Client, program.WorkoutId, program.Version), HttpStatusCode.OK);
        var done = await ReadSliceAsync<ClientWorkoutDetailResult>(program.Client, url);
        Assert.AreEqual(WorkoutExecutionStatus.Completed, done.Program!.Status);
        Assert.IsNotNull(done.Program.DurationSeconds);
        Assert.AreEqual(ClientWorkoutActionsView.None, done.Actions);

        // The coach still opens it on the coach's page; the client's read is the client's alone.
        await AssertStatusAsync(await program.Coach.GetAsync(url), HttpStatusCode.Forbidden);
    }

    [TestMethod]
    public async Task T9aAFinishedProgramKeptBackShowsWhatWasDoneAlone()
    {
        var today = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t9a-kept-coach@example.test", "Karim Haddad", "T9a Kept");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t9a-kept-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 1, today);
        await AssignAsync(coach, clientId, resources, today);
        var id = await R25bFinishTodaysWorkoutAsync(client, 80m);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync($"/api/training/workouts/{id}/notes", new { text = "Good depth today." }),
            HttpStatusCode.OK);
        var url = $"{N9b2AWorkoutsUrl}/{id}";

        // Shown by default: what the coach wrote is on the page.
        var shown = await ReadSliceAsync<ClientWorkoutDetailResult>(client, url);
        var lift = shown.Program!.Exercises.Single();
        var set = lift.Sets.Single();
        Assert.AreEqual(
            ("Brace before every rep.", "Controlled technique.", "Crisp reps", "3-1-1", (int?)5),
            (shown.Program.CoachNotes, lift.CoachNotes, set.CoachNotes, set.Tempo, set.PrescribedRepetitionsMinimum));
        Assert.IsNotEmpty(lift.Alternatives);
        Assert.AreEqual("Use controlled technique.", lift.Instructions, "The program's own copy of how to do the lift (T7).");

        // Kept back: what was done, the notes and the program's name stay; nothing the coach wrote into it is sent.
        var off = await B19SetAsync(coach, clientId, false, 0);
        var body = await client.GetStringAsync(url);
        foreach (var written in new[]
                 {
                     "Brace before every rep.", "Controlled technique.", "Use controlled technique.", "Crisp reps", "3-1-1",
                     "Scenario alternative",
                 })
        {
            Assert.DoesNotContain(written, body, StringComparison.OrdinalIgnoreCase);
        }

        var kept = await ReadSliceAsync<ClientWorkoutDetailResult>(client, url);
        var keptLift = kept.Program!.Exercises.Single();
        var keptSet = keptLift.Sets.Single();
        Assert.AreEqual(
            ((string?)null, (string?)null, (string?)null, (int?)null, (int?)null, (decimal?)null, (int?)null),
            (kept.Program.CoachNotes, keptLift.CoachNotes, keptSet.CoachNotes, keptSet.PrescribedRepetitionsMinimum,
             keptSet.PrescribedRepetitionsMaximum, keptSet.PrescribedTargetRpe, keptSet.RestSeconds));
        Assert.AreEqual(((TrainingLoadStrategy?)null, (decimal?)null, (TrainingLoadUnit?)null), (keptSet.LoadStrategy, keptSet.PrescribedLoad, keptSet.PrescribedLoadUnit));
        Assert.IsEmpty(keptLift.Alternatives);
        Assert.IsNull(keptLift.Instructions);
        Assert.AreEqual(((int?)5, (decimal?)80m, true), (keptSet.ActualRepetitions, keptSet.ActualLoad, keptSet.IsCompleted));
        Assert.AreEqual("Good depth today.", kept.Program.Notes.Single().Text);
        Assert.AreEqual(shown.ProgramName, kept.ProgramName);
        Assert.AreEqual(shown.Summary!.CompletedSetCount, kept.Summary!.CompletedSetCount);

        // On again: all of it is back.
        await B19SetAsync(coach, clientId, true, off.Version);
        Assert.AreEqual("Crisp reps", (await ReadSliceAsync<ClientWorkoutDetailResult>(client, url)).Program!.Exercises.Single().Sets.Single().CoachNotes);
    }

    [TestMethod]
    public async Task T9aAHouseProgramWhosePlanClosedIsFinishedFromItsPageNotLogged()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("t9a-closed");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "t9a-closed-talia@example.test", "Talia", "Wexford");
        var pass = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(house.Owner, "T9a Closed Squat", [], []);
        var version = await PublishProgramAsync(
            house.Owner,
            N9c3SProgram("T9a Closed Block", squat.Id, [[0, 2], [0, 2]], N9c3SDirectSet(1), N9c3SDirectSet(2)));
        var listing = await N9c3SOfferAsync(house.Owner, version.TemplateId);
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listing.ListingId));
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var url = $"{N9b2AWorkoutsUrl}/{workout.Id}";
        Assert.AreEqual(
            new ClientWorkoutActionsView(true, true, false, false, false),
            (await ReadSliceAsync<ClientWorkoutDetailResult>(talia.Client, url)).Actions);

        // The plan stops: the workout is still finished from its page, never logged.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(house.Owner, talia.ProfileId, pass, "cancel");
        var closed = await ReadSliceAsync<ClientWorkoutDetailResult>(talia.Client, url);
        Assert.AreEqual(new ClientWorkoutActionsView(false, true, false, false, false), closed.Actions);
        Assert.AreEqual(today, closed.StartedOn);
        var setId = day.Exercises.Single().Sets[0].PerformanceId!.Value;
        Assert.AreEqual(
            HouseProgramCodes.PlanClosed,
            (await A7ConflictAsync(await N9b2ALogAsync(talia.Client, workout.Id, setId, 5, 40m, null, closed.Program!.ExecutionVersion!.Value))).Code);
        await AssertStatusAsync(
            await N9b2AFinishAsync(talia.Client, workout.Id, closed.Program.ExecutionVersion!.Value),
            HttpStatusCode.OK);
        Assert.AreEqual(ClientWorkoutActionsView.None, (await ReadSliceAsync<ClientWorkoutDetailResult>(talia.Client, url)).Actions);
    }

    [TestMethod]
    public async Task T9aANotesComeSixtyAtATimeNewestFirstShownOldestFirst()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-notes", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-notes-dalia@example.test", address: "203.0.113.200");
        var own = await N9b2ABuildAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 50m)]));
        await AssertStatusAsync(await N9b2AFinishAsync(dalia.Client, own.WorkoutExecutionId, own.Version), HttpStatusCode.OK);
        await T9aSeedNotesAsync(own.WorkoutExecutionId, 65);
        var url = $"{N9b2AWorkoutsUrl}/{own.WorkoutExecutionId}";
        var first = await ReadSliceAsync<ClientWorkoutDetailResult>(dalia.Client, url);
        CollectionAssert.AreEqual(
            Enumerable.Range(6, 60).Select(number => $"Note {number}").ToArray(),
            first.Own!.Notes.Select(note => note.Text).ToArray());
        Assert.AreEqual(60, first.NextNotesSkip);
        var older = await ReadSliceAsync<ClientWorkoutDetailResult>(dalia.Client, $"{url}?notesSkip=60");
        CollectionAssert.AreEqual(
            Enumerable.Range(1, 5).Select(number => $"Note {number}").ToArray(),
            older.Own!.Notes.Select(note => note.Text).ToArray());
        Assert.IsNull(older.NextNotesSkip);
        Assert.HasCount(60, (await ReadSliceAsync<ClientWorkoutDetailResult>(dalia.Client, $"{url}?notesSkip=-5")).Own!.Notes);

        // A program's workout pages the same way.
        using var program = await N9b2DProgramWorkoutAsync("t9a-notes-program", N9b1FStartAtMidday());
        await T9aSeedNotesAsync(program.WorkoutId, 61);
        var programUrl = $"{N9b2AWorkoutsUrl}/{program.WorkoutId}";
        var page = await ReadSliceAsync<ClientWorkoutDetailResult>(program.Client, programUrl);
        Assert.AreEqual((60, (int?)60, "Note 2"), (page.Program!.Notes.Count, page.NextNotesSkip, page.Program.Notes[0].Text));
        var last = await ReadSliceAsync<ClientWorkoutDetailResult>(program.Client, $"{programUrl}?notesSkip=60");
        Assert.AreEqual((1, (int?)null, "Note 1"), (last.Program!.Notes.Count, last.NextNotesSkip, last.Program.Notes[0].Text));
    }

    [TestMethod]
    public async Task T9aAMaxNamesNoDiscardedWorkoutAsItsSource()
    {
        using var shapes = await N9b2DBothShapesAsync("t9a-max");
        var own = shapes.Own;
        await AssertStatusAsync(
            await T9aDiscardAsync(shapes.Trainee.Client, own.WorkoutExecutionId, own.Version),
            HttpStatusCode.NoContent);
        var coach = shapes.House.Coach!;
        await RefreshCsrfAsync(coach);
        var response = await coach.PostAsJsonAsync($"/api/strength/clients/{shapes.Trainee.ProfileId}/maxes", new
        {
            exerciseId = shapes.House.Exercise?.Id ?? own.Exercises[0].ExerciseId,
            kind = "CoachWorkingMax",
            value = 100m,
            unit = "Kilogram",
            effectiveDate = N9a1HouseToday(),
            source = "Manual",
            methodKey = (string?)null,
            methodVersion = (string?)null,
            sourceWorkoutExecutionId = own.WorkoutExecutionId,
            note = (string?)null,
        });
        Assert.AreEqual(
            "The source workout does not belong to this client.",
            await A7FieldErrorAsync(response, "sourceWorkoutExecutionId"));
    }

    [TestMethod]
    public void T9aATheTwoRoutesAreAClientsAloneAndTheDiscardIsARoutineWrite()
    {
        var routes = A10bApiRoutes().Where(route => T9aRouteNames.Contains(A10bName(route))).ToArray();
        CollectionAssert.AreEquivalent(T9aRouteNames, routes.Select(A10bName).ToArray());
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
            CollectionAssert.AreEqual(
                T9aRouteParameters,
                route.RoutePattern.Parameters.Select(parameter => parameter.Name).ToArray(),
                name);
            var methods = route.Metadata.GetMetadata<IHttpMethodMetadata>();
            if (name == "GetMyWorkout")
            {
                CollectionAssert.AreEqual(T9aGetOnly, methods?.HttpMethods.ToArray(), name);
                Assert.IsFalse(WriteRateLimiting.IsStateChanging(methods), name);
            }
            else
            {
                CollectionAssert.AreEqual(N9b2APostOnly, methods?.HttpMethods.ToArray(), name);
                Assert.AreEqual(RateLimitPolicies.RoutineWrite, A10bPolicy(route), name);
            }
        }
    }

    [TestMethod]
    public async Task T9aAStaleDiscardIsRefusedAndTheWorkoutRunsOn()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-stale", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-stale-dalia@example.test", address: "203.0.113.201");
        var started = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(dalia.Client));
        var id = started.WorkoutExecutionId;

        // Another tab added an exercise since this one read the workout.
        var moved = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(dalia.Client, id, library.Squat.Id, started.Version));
        Assert.AreEqual(N9b2AStale, await A7ConflictAsync(await T9aDiscardAsync(dalia.Client, id, started.Version)));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """
                SELECT count(*) FROM training."WorkoutExecutions"
                WHERE "Id" = @id AND "Status" = 'InProgress' AND "RemovedAtUtc" IS NULL AND "RemovedByUserId" IS NULL
                """,
                id));
        var still = await N9b2ACarryOnAsync(dalia.Client);
        Assert.AreEqual((id, moved.Version, 1), (still.WorkoutExecutionId, still.Version, still.Exercises.Count));

        // Read again, it goes.
        await AssertStatusAsync(await T9aDiscardAsync(dalia.Client, id, still.Version), HttpStatusCode.NoContent);
        Assert.IsNull((await N9b2ATodayAsync(dalia.Client)).OwnWorkout);
    }

    /// <summary>
    /// A note that passed its first check while the workout ran, then waited for the workout's lock while it was
    /// discarded: under the lock it reads the workout again and answers as for a missing one, writing nothing.
    /// </summary>
    [TestMethod]
    public async Task T9aANoteThatWaitedForTheLockWhileTheWorkoutWasDiscardedWritesNothing()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-note-race", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t9a-note-race-dalia@example.test", address: "203.0.113.202");
        var workout = await N9b2ABuildAsync(dalia.Client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 60m)]));
        await RefreshCsrfAsync(dalia.Client);
        Task<HttpResponseMessage> note;
        RequiredInsertBarrier.Arm("/* workout-note */", 2, "FOR UPDATE");
        try
        {
            note = dalia.Client.PostAsJsonAsync(
                $"/api/training/workouts/{workout.WorkoutExecutionId}/notes",
                new { exercisePerformanceId = (Guid?)null, text = "Late." });
            Assert.AreNotSame(note, await Task.WhenAny(note, RequiredInsertBarrier.ArrivedAsync(1)), "The note answered before its lock.");
            await AssertStatusAsync(
                await T9aDiscardAsync(dalia.Client, workout.WorkoutExecutionId, workout.Version),
                HttpStatusCode.NoContent);
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(await note, HttpStatusCode.NotFound);
        Assert.AreEqual(1, RequiredInsertBarrier.Arrived);
        Assert.AreEqual(
            0L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = @id""",
                workout.WorkoutExecutionId));
    }

    /// <summary>
    /// The coach's Today counts sessions missed since the client's last workout: a workout of their own they started
    /// and discarded is none, so the missed sessions stay; one they finished is, and they go.
    /// </summary>
    [TestMethod]
    public async Task T9aACoachTodayDoesNotTakeADiscardedWorkoutForTheLastOne()
    {
        var start = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t9a-missed", withCoach: true);
        var coach = house.Coach!;
        using var rana = CreateClient();
        var ranaId = await R31InviteAsync(coach, rana, house.TenantId, "t9a-missed-rana@example.test", "Rana", "Haddad");
        var resources = await CreateTrainingResourcesAsync(coach, ranaId, 3, 3, start);
        await AssignAsync(coach, ranaId, resources, start);

        // Day 12: the sessions of days 0 and 7 passed untouched.
        RequiredTestClock.Advance(TimeSpan.FromDays(12));
        async Task<int?> MissedAsync() =>
            (await ReadSliceAsync<CoachTodayView>(coach, "/api/coach-today")).Attention
                .SingleOrDefault(item => item.Kind == CoachAttentionKind.MissedSessions && item.Client.ClientProfileId == ranaId)
                ?.Count;
        Assert.AreEqual(2, await MissedAsync());

        var mistake = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(rana));
        await AssertStatusAsync(await T9aDiscardAsync(rana, mistake.WorkoutExecutionId, mistake.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(2, await MissedAsync(), "A discarded workout is no last workout.");

        var done = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(rana));
        await AssertStatusAsync(await N9b2AFinishAsync(rana, done.WorkoutExecutionId, done.Version), HttpStatusCode.OK);
        Assert.IsNull(await MissedAsync(), "A finished one is.");
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> T9aDiscardAsync(HttpClient client, Guid workoutId, uint version)
    {
        await RefreshCsrfAsync(client);
        return await T9aDiscardAsIsAsync(client, workoutId, version);
    }

    /// <summary>The discard with the token the client holds now, for two sent at once.</summary>
    private static Task<HttpResponseMessage> T9aDiscardAsIsAsync(HttpClient client, Guid workoutId, uint version) =>
        client.PostAsJsonAsync($"{N9b2AWorkoutsUrl}/{workoutId}/discard", new { version });

    /// <summary>
    /// Writes <paramref name="count"/> notes of the workout's client straight into the table, a second apart, "Note 1"
    /// the oldest: past the cap of 30 a side, as an older workout can hold.
    /// </summary>
    private async Task T9aSeedNotesAsync(Guid workoutId, int count) =>
        await Phase6ExecuteAsync(
            """
            INSERT INTO training."WorkoutNotes"
                ("Id", "TenantId", "WorkoutExecutionId", "WorkoutExercisePerformanceId", "AuthorUserId", "AuthorRole", "Text",
                 "CreatedAtUtc", "UpdatedAtUtc")
            SELECT gen_random_uuid(), w."TenantId", w."Id", NULL, p."UserId", 'Client', 'Note ' || n,
                   TIMESTAMPTZ '2026-01-01 00:00:00+00' + n * INTERVAL '1 second',
                   TIMESTAMPTZ '2026-01-01 00:00:00+00' + n * INTERVAL '1 second'
            FROM training."WorkoutExecutions" AS w
            JOIN clients."ClientProfiles" AS p ON p."TenantId" = w."TenantId" AND p."Id" = w."ClientProfileId",
                 generate_series(1, @count) AS n
            WHERE w."Id" = @id
            """,
            ("id", workoutId),
            ("count", count));
}
