using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX11a2, coach's workouts (TRN-038), against PostgreSQL: a self-directed trainee starts a workout
/// of their own from a session of their live follow of the starter, any week, named after it, its moves those still in the
/// library with the session's sets, empty, and <see cref="SessionGuide"/> v1 read live beside them on every read; a
/// session is done once a follow (a discarded or removed one counts nothing); Day A of an offered program not marked Start
/// here is tried once a program, whatever became of it; a session outside both is not found and a start-here program's
/// is refused until followed; a follow whose every session is done is followed again; the history and the workout's page
/// name the program; the guide costs two reads whatever the workout holds, and nothing for another workout; nothing is
/// written as money; and only the house's own trainee reaches it. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX11a2Starter = "CX11a2 Gym Starter";

    private const string CX11a2Plain = "CX11a2 Strength Base 1";

    private const string CX11a2InProgress = "You have a workout you have not finished. Carry on with it, or finish it first.";

    // ---------- 1. a starter's session: named after it, its guide beside it, done once a follow ----------

    [TestMethod]
    public async Task CX11a2AStarterSessionStartsNamedAfterItWithItsGuideAndIsDoneOnceAFollow()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("starter");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-starter-talia@example.test", "Talia", "Wexford", address: "198.51.100.201");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        Assert.HasCount(4, sessions);
        var (dayA1, dayA2, dayB2) = (sessions[0], sessions[2], sessions[3]);
        var money = await CX11aMoneyRowsAsync();

        // Day A of week 1: named after it, its moves in the session's order with its sets, empty, and its guide beside them.
        var started = await CX11a2StartedAsync(talia.Client, dayA1);
        var source = new CoachWorkoutSourceView(CoachWorkoutKind.Starter, dayA1, "Day A", "Go steady.", CX11a2Starter, 1, follow.FollowId, "SessionGuide", 1);
        Assert.AreEqual(
            ("Day A", WorkoutExecutionStatus.InProgress, (Guid?)null, source),
            (started.Name, started.Status, started.SourceRoutineId, started.Source));
        CollectionAssert.AreEqual(
            new[] { (N9c3ASquat, 3), (N9c3ARow, 1) },
            started.Exercises.Select(item => (item.ExerciseName, item.Sets.Count)).ToArray());
        Assert.IsTrue(started.Exercises.SelectMany(item => item.Sets).All(set => !set.IsCompleted && set.ActualRepetitions is null && set.ActualLoad is null));
        CX11a2AssertDayA(started, "the start's answer");

        // One unfinished at a time: neither the session again, another of it nor a workout of one's own starts beside it.
        foreach (var (what, sending) in new (string, Func<Task<HttpResponseMessage>>)[]
        {
            ("the same session", () => CX11a2StartAsync(talia.Client, dayA1)),
            ("week 2's Day A", () => CX11a2StartAsync(talia.Client, dayA2)),
            ("a workout of one's own", () => N9b2AStartAsync(talia.Client)),
        })
        {
            Assert.AreEqual(("own_workout_in_progress", CX11a2InProgress), await A7ConflictAsync(await sending()), what);
        }

        // A set logged and a set added: the guide still beside them; Today carries on with it, guide and all.
        var squat = started.Exercises[0];
        var saved = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(talia.Client, started.WorkoutExecutionId, squat.Sets[1].PerformanceId, 5, 60m, 8m, started.Version));
        var changed = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddSetAsync(talia.Client, started.WorkoutExecutionId, started.Exercises[1].PerformanceId, saved.ExecutionVersion));
        Assert.AreEqual((source, 2), (changed.Source, changed.Exercises[1].Sets.Count));
        CX11a2AssertDayA(changed, "a change's answer");
        var carryOn = await N9b2ACarryOnAsync(talia.Client);
        Assert.AreEqual((started.WorkoutExecutionId, source), (carryOn.WorkoutExecutionId, carryOn.Source));
        CX11a2AssertDayA(carryOn, "Today");

        // Mid-way, the starter is not followed again.
        Assert.AreEqual(
            ("starter_followed", $"You've started {CX11a2Starter} already. Carry on with it, or stop it to start again from week 1."),
            await A7ConflictAsync(await CX11aFollowAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid())));

        // Finished, Day A of week 1 is done: refused, naming the next one not done.
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(talia.Client, started.WorkoutExecutionId, changed.Version));
        Assert.AreEqual(
            ("starter_session_done", "You did Day A of week 1 already. Your next one is Day B of week 1."),
            await A7ConflictAsync(await CX11a2StartAsync(talia.Client, dayA1)));

        // Week 2's Day B before week 1's: started; discarded, it counts nothing and starts again; finished and removed,
        // again nothing; finished, it is done.
        var later = await CX11a2StartedAsync(talia.Client, dayB2);
        Assert.AreEqual(("Day B", 2, (Guid?)follow.FollowId), (later.Name, later.Source!.WeekNumber, later.Source.FollowId));
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, later.WorkoutExecutionId, later.Version), HttpStatusCode.NoContent);
        var removed = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, dayB2));
        await AssertStatusAsync(await T9bRemoveAsync(talia.Client, removed.Id, removed.Version), HttpStatusCode.NoContent);
        var done = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, dayB2));
        Assert.AreEqual(
            ("starter_session_done", "You did Day B of week 2 already. Your next one is Day B of week 1."),
            await A7ConflictAsync(await CX11a2StartAsync(talia.Client, dayB2)));
        Assert.AreEqual(
            4L,
            await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "StarterFollowId" = @id""", follow.FollowId));

        // The workout's page and the history name the program; the page reads the guide too.
        var page = await T9bReadAsync(talia.Client, started.WorkoutExecutionId);
        Assert.AreEqual((CX11a2Starter, source), (page.ProgramName, page.Own!.Source));
        CX11a2AssertDayA(page.Own, "the page");
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(talia.Client, "/api/training/me/history");
        CollectionAssert.AreEquivalent(
            new[] { (started.WorkoutExecutionId, "Day A", CX11a2Starter, true), (done.Id, "Day B", CX11a2Starter, true) },
            history.Items.Select(item => (item.WorkoutExecutionId, item.Name, item.ProgramName, item.IsOwnWorkout)).ToArray());

        // Nothing of it is money.
        Assert.AreEqual(money, await CX11aMoneyRowsAsync());
    }

    // ---------- 2. outside the follow and Day A: not found; a start-here program followed first ----------

    [TestMethod]
    public async Task CX11a2ASessionOutsideTheFollowOrATryIsNotFoundAndAStarterIsFollowedFirst()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("where");
        var owner = setup.House.Owner;
        var home = await PublishProgramAsync(owner, CX11a2Program("CX11a2 Home Starter", 1, setup.House.SquatId, setup.House.RowId));
        await CX19aOfferedAsync(owner, home.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-where-talia@example.test", "Talia", "Wexford", address: "198.51.100.202");
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);
        var plain = await CX11a2SessionsAsync(setup.Plain.Id);
        var homeSessions = await CX11a2SessionsAsync(home.Id);

        async Task AssertNotFollowedAsync(Guid sessionId, string program, string what) =>
            Assert.AreEqual(
                ("starter_not_followed", $"Start {program} from its card first."),
                await A7ConflictAsync(await CX11a2StartAsync(talia.Client, sessionId)),
                what);

        async Task AssertNotFoundAsync(Guid sessionId, string what) =>
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX11a2StartAsync(talia.Client, sessionId)).StatusCode, what);

        // Unfollowed, a start-here program's sessions are refused in plain words, any week.
        await AssertNotFollowedAsync(starter[0], CX11a2Starter, "the starter's Day A");
        await AssertNotFollowedAsync(starter[3], CX11a2Starter, "the starter's last session");

        // A program not marked Start here: its other sessions, and a session that does not exist, are not found.
        await AssertNotFoundAsync(plain[1], "Day B of week 1");
        await AssertNotFoundAsync(plain[2], "Day A of week 2");
        await AssertNotFoundAsync(Guid.NewGuid(), "no session");

        // One source at a time.
        foreach (var (fromWorkoutId, fromRoutineId) in new[] { ((Guid?)Guid.NewGuid(), (Guid?)null), (null, Guid.NewGuid()) })
        {
            Assert.AreEqual(
                "Start from one thing at a time.",
                await A7FieldErrorAsync(await CX11a2StartAsync(talia.Client, plain[0], fromWorkoutId, fromRoutineId), "fromHouseSessionId"));
        }

        // Following the gym's starter: the home one is still refused.
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        await AssertNotFollowedAsync(homeSessions[0], "CX11a2 Home Starter", "the other place's starter");

        // A newer version of the starter: the follow keeps its own version's sessions, and the newer one's are refused.
        var newer = await PublishProgramAsync(owner, CX11a2Program(CX11a2Starter, 2, setup.House.SquatId, setup.House.RowId), setup.Starter, 1);
        await AssertNotFollowedAsync((await CX11a2SessionsAsync(newer.Id))[0], CX11a2Starter, "the newer version's Day A");
        var kept = await CX11a2StartedAsync(talia.Client, starter[3]);
        Assert.AreEqual((CoachWorkoutKind.Starter, (Guid?)follow.FollowId, 2), (kept.Source!.Kind, kept.Source.FollowId, kept.Source.WeekNumber));
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, kept.WorkoutExecutionId, kept.Version), HttpStatusCode.NoContent);

        // A program's Day A once a newer version is out, archived, withdrawn: not found; nothing tried.
        var plainTwo = await PublishProgramAsync(owner, CX11a2Program(CX11a2Plain, 2, setup.House.SquatId, setup.House.RowId), setup.Plain, 1);
        await AssertNotFoundAsync(plain[0], "an older version's Day A");
        var plainTwoDayA = (await CX11a2SessionsAsync(plainTwo.Id))[0];
        await Phase6ExecuteAsync("""UPDATE training."ProgramTemplates" SET "IsArchived" = true WHERE "Id" = @id""", ("id", setup.Plain.TemplateId));
        await AssertNotFoundAsync(plainTwoDayA, "archived");
        await Phase6ExecuteAsync("""UPDATE training."ProgramTemplates" SET "IsArchived" = false WHERE "Id" = @id""", ("id", setup.Plain.TemplateId));
        await N9c3AWithdrawnAsync(
            owner,
            setup.Plain.TemplateId,
            (await N9c3AListingsAsync(owner)).Single(item => item.ListingId == setup.PlainListing.ListingId).Version);
        await AssertNotFoundAsync(plainTwoDayA, "withdrawn");
        Assert.AreEqual(
            0L,
            await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "SourceTemplateId" = @id""", setup.Plain.TemplateId));
    }

    // ---------- 3. a try: Day A of an offered program, once a program ----------

    [TestMethod]
    public async Task CX11a2ATryIsDayAOfAnOfferedProgramOnceAProgramWhateverBecameOfIt()
    {
        N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("try");
        var owner = setup.House.Owner;
        var other = await PublishProgramAsync(owner, CX11a2Program("CX11a2 Strength Base 2", 1, setup.House.SquatId, setup.House.RowId));
        await N9c3AOfferedAsync(owner, other.TemplateId, "Lifters past the basics");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-try-talia@example.test", "Talia", "Wexford", address: "198.51.100.203");
        using var jad = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-try-jad@example.test", "Jad", "Saliba", address: "198.51.100.204");
        var dayA = (await CX11a2SessionsAsync(setup.Plain.Id))[0];
        var used = ("try_day_used", $"You tried Day A of {CX11a2Plain} already. The whole program comes with Pro.");
        var money = await CX11aMoneyRowsAsync();

        // Tried: named after Day A, with its guide, no follow.
        var tried = await CX11a2StartedAsync(talia.Client, dayA);
        Assert.AreEqual(
            ("Day A", new CoachWorkoutSourceView(CoachWorkoutKind.Try, dayA, "Day A", "Go steady.", CX11a2Plain, 1, null, "SessionGuide", 1)),
            (tried.Name, tried.Source));
        CX11a2AssertDayA(tried, "a try");

        // Discarded, it still counts: refused.
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, tried.WorkoutExecutionId, tried.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(used, await A7ConflictAsync(await CX11a2StartAsync(talia.Client, dayA)));

        // Finished and removed, it still counts: refused. Another program's Day A is tried still.
        var finished = await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, dayA));
        await AssertStatusAsync(await T9bRemoveAsync(jad.Client, finished.Id, finished.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(used, await A7ConflictAsync(await CX11a2StartAsync(jad.Client, dayA)));
        var second = await CX11a2StartedAsync(jad.Client, (await CX11a2SessionsAsync(other.Id))[0]);
        Assert.AreEqual(("CX11a2 Strength Base 2", CoachWorkoutKind.Try), (second.Source!.ProgramName, second.Source.Kind));

        // A try writes no money row, and opens no program.
        Assert.AreEqual(money, await CX11aMoneyRowsAsync());
        Assert.AreEqual((0L, 0L), (await N9c3AProgramsOfAsync(talia.ProfileId), await N9c3AProgramsOfAsync(jad.ProfileId)));
    }

    // ---------- 4. two tries at once ----------

    [TestMethod]
    public async Task CX11a2TwoTriesAtOnceLeaveOne()
    {
        N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("race");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-race-talia@example.test", "Talia", "Wexford", address: "198.51.100.205");
        var dayA = (await CX11a2SessionsAsync(setup.Plain.Id))[0];

        // Both pass every check and meet at their inserts: one is kept, the other refused by the database's index.
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("training.\"WorkoutExecutions\"", 2);
        HttpResponseMessage[] starts;
        try
        {
            starts = await Task.WhenAll(
                talia.Client.PostAsJsonAsync(N9b2AWorkoutsUrl, new { fromHouseSessionId = dayA }),
                talia.Client.PostAsJsonAsync(N9b2AWorkoutsUrl, new { fromHouseSessionId = dayA }));
            Assert.AreEqual(2, RequiredInsertBarrier.Arrived, "The two tries never raced.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        CollectionAssert.AreEquivalent(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, starts.Select(item => item.StatusCode).ToArray());
        var (code, _) = await A7ConflictAsync(starts.Single(item => item.StatusCode == HttpStatusCode.Conflict));
        Assert.IsTrue(code is "own_workout_in_progress" or "try_day_used", code);
        Assert.AreEqual(
            1L,
            await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""", talia.ProfileId));
    }

    // ---------- 5. the library, and a workout of one's own's limits ----------

    [TestMethod]
    public async Task CX11a2AStartTakesTheMovesInTheLibraryAndCountsInTheDaysTen()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("library");
        var house = setup.House;
        await CreateExerciseAsync(house.Owner, "CX11a2 Plank", [], []);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a2-library-talia@example.test", "Talia", "Wexford", address: "198.51.100.206");
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);

        // A workout of one's own running refuses a coach's workout.
        var own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        Assert.AreEqual(("own_workout_in_progress", CX11a2InProgress), await A7ConflictAsync(await CX11a2StartAsync(talia.Client, starter[0])));
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);

        // The squat archived: left out, the row kept with its guide.
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = true WHERE "Id" = @id""", ("id", house.SquatId));
        var rowOnly = await CX11a2StartedAsync(talia.Client, starter[0]);
        Assert.AreEqual(
            (N9c3ARow, 1, (int?)8, (int?)12),
            (rowOnly.Exercises.Single().ExerciseName, rowOnly.Exercises.Single().Sets.Count, rowOnly.Exercises.Single().Guide!.RepetitionsLow,
                rowOnly.Exercises.Single().Guide!.RepetitionsHigh));
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, rowOnly.WorkoutExecutionId, rowOnly.Version), HttpStatusCode.NoContent);

        // The row archived too: Day B holds nothing in use, refused in plain words and nothing stored.
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = true WHERE "Id" = @id""", ("id", house.RowId));
        var before = await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""", talia.ProfileId);
        Assert.AreEqual(
            ("house_session_empty", "None of Day B's moves is in TB Gym's exercise library now, so there is nothing to start."),
            await A7ConflictAsync(await CX11a2StartAsync(talia.Client, starter[1])));
        Assert.AreEqual(
            before,
            await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""", talia.ProfileId));

        // A coach's workout counts in the day's ten, which answers before the empty session.
        for (var started = 2; started < OwnWorkoutRule.MaximumStartedPerDay; started++)
        {
            var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
            await AssertStatusAsync(await T9aDiscardAsync(talia.Client, next.WorkoutExecutionId, next.Version), HttpStatusCode.NoContent);
        }

        var limit = ("own_workout_daily_limit", "You have started 10 workouts today, the most one day holds. Start the next one tomorrow.");
        Assert.AreEqual(limit, await A7ConflictAsync(await CX11a2StartAsync(talia.Client, starter[1])));
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = false WHERE "Id" = @id""", ("id", house.RowId));
        Assert.AreEqual(limit, await A7ConflictAsync(await CX11a2StartAsync(talia.Client, starter[1])));
    }

    // ---------- 6. the guide's reads ----------

    [TestMethod]
    public async Task CX11a2TheGuideCostsTwoReadsWhateverTheWorkoutHoldsAndNothingForAnotherWorkout()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("reads");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-reads-talia@example.test", "Talia", "Wexford", address: "198.51.100.207");
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);

        async Task<(int Source, int Guide)> TodaysReadsAsync()
        {
            RequiredTodayQueryCounter.Reset();
            await N9b2ACarryOnAsync(talia.Client);
            return (
                RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.CoachWorkoutSourceTag).Commands,
                RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.CoachWorkoutGuideTag).Commands);
        }

        // A workout of one's own with an exercise: no read of a guide.
        var own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AAddExerciseAsync(talia.Client, own.WorkoutExecutionId, setup.House.RowId, own.Version));
        Assert.AreEqual((0, 0), await TodaysReadsAsync());
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);

        // Day A's two exercises and Day B's one: one read of the session and one of its exercises with their sets.
        foreach (var (session, exercises) in new[] { (starter[0], 2), (starter[1], 1) })
        {
            var workout = await CX11a2StartedAsync(talia.Client, session);
            Assert.HasCount(exercises, workout.Exercises);
            Assert.AreEqual((1, 1), await TodaysReadsAsync(), $"{exercises} exercises");
            await AssertStatusAsync(await T9aDiscardAsync(talia.Client, workout.WorkoutExecutionId, workout.Version), HttpStatusCode.NoContent);
        }
    }

    // ---------- 7. following again ----------

    [TestMethod]
    public async Task CX11a2AFollowWhoseEverySessionIsDoneIsFollowedAgain()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("cx11a2-again");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a2-again-talia@example.test", "Talia", "Wexford", address: "198.51.100.208");
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        var pull = (await CX11aWeekOneSessionsAsync(gym.Id)).Single();
        var money = await CX11aMoneyRowsAsync();
        var followed = ("starter_followed", $"You've started {CX11aGymStarter} already. Carry on with it, or stop it to start again from week 1.");

        // Its one session started, not finished: neither starter is followed again.
        var first = await CX11a2StartedAsync(talia.Client, pull);
        Assert.AreEqual(("Pull", CoachWorkoutKind.Starter, (Guid?)follow.FollowId), (first.Name, first.Source!.Kind, first.Source.FollowId));
        foreach (var (listingId, versionId) in new[] { (gymListing.ListingId, gym.Id), (homeListing.ListingId, home.Id) })
        {
            Assert.AreEqual(followed, await A7ConflictAsync(await CX11aFollowAsync(talia.Client, listingId, versionId, today, Guid.NewGuid())));
        }

        // Finished, every session is done: the same starter is followed again, ending the first as followed again.
        await CX11a2DoneAsync(talia.Client, first);
        var again = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today.AddDays(1), Guid.NewGuid());
        Assert.AreNotEqual(follow.FollowId, again.FollowId);
        var ended = await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        Assert.AreEqual((Guid?)again.FollowId, ended.Follow?.FollowId, "A stop of the ended follow answers the read, the new one live.");
        var end = await CX11aEndOfAsync(follow.FollowId);
        Assert.AreEqual(
            ((DateTimeOffset?)RequiredTestClock.UtcNow, (StarterFollowEndReason?)StarterFollowEndReason.FollowedAgain),
            (end.EndedAtUtc, end.EndReason));
        Assert.AreEqual((2L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));

        // Its session counts again under the new follow: started, finished; then the home starter is followed, ending it.
        var second = await CX11a2StartedAsync(talia.Client, pull);
        Assert.AreEqual((Guid?)again.FollowId, second.Source!.FollowId);
        await CX11a2DoneAsync(talia.Client, second);
        var homeFollow = await CX11aFollowedAsync(talia.Client, homeListing.ListingId, home.Id, today, Guid.NewGuid());
        Assert.AreEqual((Guid?)homeFollow.FollowId, (await CX11aStoppedAsync(talia.Client, again.FollowId, again.Version)).Follow?.FollowId);
        Assert.AreEqual((StarterFollowEndReason?)StarterFollowEndReason.FollowedAgain, (await CX11aEndOfAsync(again.FollowId)).EndReason);

        // The gym's session is no longer theirs; the home one's is.
        Assert.AreEqual(
            ("starter_not_followed", $"Start {CX11aGymStarter} from its card first."),
            await A7ConflictAsync(await CX11a2StartAsync(talia.Client, pull)));
        var homePull = await CX11a2StartedAsync(talia.Client, (await CX11aWeekOneSessionsAsync(home.Id)).Single());
        Assert.AreEqual((CX11aHomeStarter, (Guid?)homeFollow.FollowId), (homePull.Source!.ProgramName, homePull.Source.FollowId));
        Assert.AreEqual(money, await CX11aMoneyRowsAsync());
    }

    // ---------- 8. the house's own trainee alone ----------

    [TestMethod]
    public async Task CX11a2OnlyTheHousesOwnTraineeStartsFromAHouseSession()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("who");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a2-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.209");
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var starterDayA = (await CX11a2SessionsAsync(setup.Starter.Id))[0];
        var plainDayA = (await CX11a2SessionsAsync(setup.Plain.Id))[0];
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx11a2-who-rita@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(house.Owner, ritaId, N9a1HouseToday());
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a2-who-zeina@example.test", "Zeina Aoun", "CX11a2 Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx11a2-who-karim@example.test", true);

        async Task AssertBothAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(status, (await CX11a2StartAsync(caller, starterDayA)).StatusCode, $"{who}: a starter's session");
            Assert.AreEqual(status, (await CX11a2StartAsync(caller, plainDayA)).StatusCode, $"{who}: a try");
        }

        // A client the house invited, Training open to her, and a coach's client in their own space: as if nothing were there.
        await AssertBothAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertBothAsync(karim, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff, and someone signed out.
        await AssertBothAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertBothAsync(house.House.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await AssertBothAsync(stranger, HttpStatusCode.Unauthorized, "signed out");

        // The trainee naming the coach's space, and the coach's client naming the house: refused where they are nobody.
        SetTenant(talia.Client, outside);
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertBothAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Blocked: Training is closed.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "blocked");
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");

        // Nothing was written for anyone; then hers starts.
        foreach (var profileId in new[] { talia.ProfileId, ritaId, karimId })
        {
            Assert.AreEqual(
                0L,
                await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""", profileId));
        }

        Assert.AreEqual(CoachWorkoutKind.Starter, (await CX11a2StartedAsync(talia.Client, starterDayA)).Source!.Kind);
    }

    // ---------- 9. corrected, and saved as a routine ----------

    [TestMethod]
    public async Task CX11a2ACoachsWorkoutIsCorrectedAndSavedAsARoutineWhoseStartHasNoSource()
    {
        N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("routine");
        await N9a1SettingAsync(setup.House.House.Admin, T10aSetting, "3");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a2-routine-talia@example.test", "Talia", "Wexford", address: "198.51.100.216");
        var tried = await CX11a2StartedAsync(talia.Client, (await CX11a2SessionsAsync(setup.Plain.Id))[0]);
        var done = await CX11a2DoneAsync(talia.Client, tried);

        // A typo corrected: the page keeps its source and its guide.
        var setId = tried.Exercises[0].Sets[0].PerformanceId;
        var corrected = await N9b2AOkAsync<ClientWorkoutDetailResult>(T9bCorrectAsync(talia.Client, tried.WorkoutExecutionId, setId, 6, 62.5m, done.Version));
        Assert.AreEqual((CX11a2Plain, tried.Source), (corrected.ProgramName, corrected.Own!.Source));
        Assert.AreEqual(((int?)6, (decimal?)62.5m), (corrected.Own.Exercises[0].Sets[0].ActualRepetitions, corrected.Own.Exercises[0].Sets[0].ActualLoad));
        CX11a2AssertDayA(corrected.Own, "a correction's answer");

        // Saved as a routine, its moves are kept; a workout started from the routine is one of one's own with no source.
        var routine = await T10aSavedAsync(talia.Client, "Day A at home", tried.WorkoutExecutionId);
        var fromRoutine = await N9b2AOkAsync<OwnWorkoutView>(T10aStartAsync(talia.Client, routine.RoutineId));
        Assert.AreEqual(((Guid?)routine.RoutineId, (CoachWorkoutSourceView?)null), (fromRoutine.SourceRoutineId, fromRoutine.Source));
        CollectionAssert.AreEqual(new[] { N9c3ASquat, N9c3ARow }, fromRoutine.Exercises.Select(item => item.ExerciseName).ToArray());
        Assert.IsTrue(fromRoutine.Exercises.All(item => item.Guide is null));

        // Started again from history, it carries its moves and set counts alone, and no source either.
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, fromRoutine.WorkoutExecutionId, fromRoutine.Version), HttpStatusCode.NoContent);
        var again = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client, tried.WorkoutExecutionId));
        Assert.AreEqual(((Guid?)null, (CoachWorkoutSourceView?)null), (again.SourceRoutineId, again.Source));
        Assert.IsTrue(again.Exercises.All(item => item.Guide is null));
    }

    // ---------- helpers ----------

    /// <summary>
    /// The house of N9c3 with <see cref="CX11a2Starter"/> offered as the gym's start-here program and
    /// <see cref="CX11a2Plain"/> offered to try, each two weeks of <see cref="CX11a2Program"/>.
    /// </summary>
    private async Task<CX11a2House> CX11a2HouseAsync(string tag)
    {
        var house = await N9c3AOpenAsync($"cx11a2-{tag}", withCoach: true);
        var starter = await PublishProgramAsync(house.Owner, CX11a2Program(CX11a2Starter, 2, house.SquatId, house.RowId));
        var plain = await PublishProgramAsync(house.Owner, CX11a2Program(CX11a2Plain, 2, house.SquatId, house.RowId));
        var starterListing = await CX19aOfferedAsync(house.Owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var plainListing = await CX19aOfferedAsync(house.Owner, plain.TemplateId, level: "NewToTheGym", place: "Gym");
        return new CX11a2House(house, starter, starterListing, plain, plainListing);
    }

    /// <summary>
    /// A program of <paramref name="weeks"/> weeks needing no max: Day A ("Go steady.") squats a warm-up of 40 kg × 8 then
    /// two sets of 5 at 60 kg at RPE 8 resting 2 minutes ("Keep your chest up."), then rows 30 kg for 8 to 12; Day B two days
    /// on rows 30 kg for 10, twice.
    /// </summary>
    private static object CX11a2Program(string name, int weeks, Guid squatId, Guid rowId) => new
    {
        name,
        description = (string?)null,
        weeks = Enumerable.Range(1, weeks).Select(number => new
        {
            label = $"Week {number}",
            isPublished = true,
            sessions = new[]
            {
                new
                {
                    name = "Day A",
                    dayOffset = 0,
                    coachNotes = (string?)"Go steady.",
                    exercises = new[]
                    {
                        CX11a2Lift(
                            squatId,
                            1,
                            "Keep your chest up.",
                            CX11a2Set(1, 8, 8, 40m, warmUp: true),
                            CX11a2Set(2, 5, 5, 60m, rpe: 8m, rest: 120),
                            CX11a2Set(3, 5, 5, 60m, rpe: 8m, rest: 120)),
                        CX11a2Lift(rowId, 2, null, CX11a2Set(1, 8, 12, 30m)),
                    },
                },
                new
                {
                    name = "Day B",
                    dayOffset = 2,
                    coachNotes = (string?)null,
                    exercises = new[] { CX11a2Lift(rowId, 1, null, CX11a2Set(1, 10, 10, 30m), CX11a2Set(2, 10, 10, 30m)) },
                },
            },
        }).ToArray(),
    };

    private static object CX11a2Lift(Guid exerciseId, int position, string? coachNotes, params object[] sets) => new
    {
        exerciseId,
        position,
        isMainLift = false,
        modificationPolicy = "CoachApprovedSwap",
        coachNotes,
        approvedAlternativeExerciseIds = Array.Empty<Guid>(),
        sets,
    };

    /// <summary>A set at a typed weight in kilograms.</summary>
    private static object CX11a2Set(int position, int min, int max, decimal weight, bool warmUp = false, decimal? rpe = null, int? rest = null) => new
    {
        position,
        setType = warmUp ? "WarmUp" : "Normal",
        repetitionsMinimum = min,
        repetitionsMaximum = max,
        loadStrategy = "Direct",
        directLoad = weight,
        loadUnit = "Kilogram",
        percentageWorkingMax = (decimal?)null,
        targetRpe = rpe,
        targetRir = (decimal?)null,
        exertionDisplayPreference = "Rpe",
        restSeconds = rest,
        tempo = (string?)null,
        coachNotes = (string?)null,
        manualLoadOverride = (decimal?)null,
    };

    /// <summary>Day A's moves and guide as <see cref="CX11a2Program"/> writes them, the guide v1 reads them.</summary>
    private static void CX11a2AssertDayA(OwnWorkoutView workout, string what)
    {
        CollectionAssert.AreEqual(new[] { N9c3ASquat, N9c3ARow }, workout.Exercises.Select(item => item.ExerciseName).ToArray(), what);
        var squat = workout.Exercises[0].Guide ?? throw new AssertFailedException($"{what}: the squat has no guide.");
        Assert.AreEqual(
            ("Keep your chest up.", 2, 1, (int?)5, (int?)5, (int?)120, (decimal?)60m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (int?)7),
            (squat.Note, squat.WorkingSetCount, squat.WarmUpSetCount, squat.RepetitionsLow, squat.RepetitionsHigh, squat.RestSeconds,
                squat.Weight, squat.WeightUnit, squat.CouldLiftAbout),
            what);
        CollectionAssert.AreEqual(
            new (int, bool, int?, decimal?, decimal?, decimal?, int?)[]
            {
                (1, true, 8, 40m, null, null, null),
                (2, false, 5, 60m, 8m, 2m, 120),
                (3, false, 5, 60m, 8m, 2m, 120),
            },
            squat.Sets.Select(set => (set.Position, set.IsWarmUp, set.RepetitionsMaximum, set.Weight, set.Rpe, set.RepsLeft, set.RestSeconds)).ToArray(),
            what);
        var row = workout.Exercises[1].Guide ?? throw new AssertFailedException($"{what}: the row has no guide.");
        Assert.AreEqual(
            (1, 0, (int?)8, (int?)12, (int?)null, (decimal?)30m, (int?)null),
            (row.WorkingSetCount, row.WarmUpSetCount, row.RepetitionsLow, row.RepetitionsHigh, row.RestSeconds, row.Weight, row.CouldLiftAbout),
            what);
    }

    private static async Task<HttpResponseMessage> CX11a2StartAsync(
        HttpClient client,
        Guid fromHouseSessionId,
        Guid? fromWorkoutId = null,
        Guid? fromRoutineId = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(N9b2AWorkoutsUrl, new { fromHouseSessionId, fromWorkoutId, fromRoutineId });
    }

    private static Task<OwnWorkoutView> CX11a2StartedAsync(HttpClient client, Guid fromHouseSessionId) =>
        N9b2AOkAsync<OwnWorkoutView>(CX11a2StartAsync(client, fromHouseSessionId));

    /// <summary>Logs the workout's first set as 5 × 60 kg and finishes it.</summary>
    private static async Task<WorkoutExecutionView> CX11a2DoneAsync(HttpClient client, OwnWorkoutView workout)
    {
        var saved = await N9b2AOkAsync<WorkoutSetSaveView>(
            N9b2ALogAsync(client, workout.WorkoutExecutionId, workout.Exercises[0].Sets[0].PerformanceId, 5, 60m, null, workout.Version));
        return await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, workout.WorkoutExecutionId, saved.ExecutionVersion));
    }

    /// <summary>The ids of a version's sessions, by week and then place in the week.</summary>
    private async Task<Guid[]> CX11a2SessionsAsync(Guid templateVersionId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT session."Id"
            FROM training."ProgramTemplateSessions" session
            JOIN training."ProgramTemplateWeeks" week
                ON week."TenantId" = session."TenantId" AND week."Id" = session."TemplateWeekId"
            WHERE week."TemplateVersionId" = @id
            ORDER BY week."WeekNumber", session."Position"
            """;
        command.Parameters.AddWithValue("id", templateVersionId);
        var ids = new List<Guid>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            ids.Add(reader.GetGuid(0));
        }

        return [.. ids];
    }

    private sealed record CX11a2House(
        N9c3AHouse House,
        TemplateVersion Starter,
        HouseProgramListingView StarterListing,
        TemplateVersion Plain,
        HouseProgramListingView PlainListing) : IDisposable
    {
        public void Dispose() => House.Dispose();
    }
}
