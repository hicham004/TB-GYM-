using System.Net;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a2, against PostgreSQL: a program's workout left open when its own plan stops is listed on
/// Upcoming finish-only, whatever its day and with no deadline (TRN-040, D2 and the lead's calls L13 and L152); the shelf's
/// `running` says its plan ended, whether it was cancelled and which workout is open (L153, L156); the Training read says
/// `planClosed`; under a cancelled plan the last finish leaves a block the trainee started open, so the next Start closes it
/// (E2, L154); and Start's 409 says T16b's words (L155). Coaches' spaces do not change. Every name is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20FSquat = "CX20F Back Squat";

    private const string CX20FUpcomingUrl = "/api/training/me/upcoming";

    private const string CX20FCompletedEventsSql =
        """
        SELECT count(*) FROM training."MesocycleLifecycleEvents"
        WHERE "MesocycleId" = @id AND "EventType" = 'Completed'
        """;

    private const string CX20FStatusIsSql =
        """SELECT count(*) FROM training."Mesocycles" WHERE "Id" = @id AND "Status" = """;

    // ---------- 1. a plan cancelled with a workout open ----------

    [TestMethod]
    public async Task CX20a2APlanCancelledWithAWorkoutOpenListsItFinishOnlyFirstUntilTheTraineeFinishesIt()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-cancel");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-cancel-talia@example.test", "Talia", "Wexford");
        var firstPlan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var open = await PublishProgramAsync(
            owner, N9c3SProgram("CX20F Open Block", squat.Id, [[0, 2]], N9c3SDirectSet(1), N9c3SDirectSet(2)));
        var next = await PublishProgramAsync(owner, CX20Program("CX20F Next Block", squat.Id, 1));
        var openListing = await N9c3SOfferAsync(owner, open.TemplateId);
        var nextListing = await N9c3SOfferAsync(owner, next.TemplateId);
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, openListing.ListingId));

        // Day 0's workout: started, its first set logged, left open.
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var lift = day.Exercises.Single();
        var saved = await A3LogAsync(talia.Client, workout.Id, lift.Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);

        // Day 1: the staff cancel Pro and book it again.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, firstPlan, "cancel");
        await N9c1AskAndBookAsync(space, talia);

        // Upcoming lists the workout first, finish-only, with its program's name; the program is no longer had, Today
        // still leaves it out, and the Training read says its plan closed.
        var upcoming = await CX20FUpcomingAsync(talia.Client);
        Assert.AreEqual((true, false, (int?)null), (upcoming.IsAllowed, upcoming.HasAssignedProgram, upcoming.NextSkip));
        Assert.AreEqual($"{workout.Id}:finish-only:CX20F Open Block", CX20FListed(upcoming));
        Assert.AreEqual(today, upcoming.UnfinishedWorkouts.Single().Date);
        Assert.IsEmpty((await N9b2ATodayAsync(talia.Client)).Workouts);
        Assert.IsTrue((await CX20FProgramAsync(talia.Client)).PlanClosed);

        // The shelf: the block runs while its workout is open, its plan ended and cancelled, naming the workout's session;
        // Start says T16b's words and gives no day, since it waits for the workout, not a date.
        var shelf = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(
            new HouseProgramRunningView(started.ProgramId, "CX20F Open Block", today, today.AddDays(7), true, true, day.SessionId, openListing.ListingId),
            CX20SUnversioned(shelf.Running));
        Assert.AreEqual((false, (string?)HouseProgramCodes.Overlap, (DateOnly?)null), N9c3SVerdict(shelf, nextListing.ListingId));
        Assert.AreEqual(
            (HouseProgramCodes.Overlap, CX20FFinishFirst("CX20F Open Block")),
            await A7ConflictAsync(await N9c3SStartAsync(talia.Client, shelf.Programs.Single(item => item.ListingId == nextListing.ListingId))));

        // It takes no more sets; the finish keeps the set logged and the other empty.
        Assert.AreEqual(
            (HouseProgramCodes.PlanClosed, N9c3SClosedMessage),
            await A7ConflictAsync(await N9b2ALogAsync(talia.Client, workout.Id, lift.Sets[1].PerformanceId!.Value, 5, 40m, null, saved.ExecutionVersion)));
        var finished = await N9b2AFinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        await AssertStatusAsync(finished, HttpStatusCode.OK);
        Assert.AreEqual(WorkoutExecutionStatus.Completed, (await ReadSlicePayloadAsync<WorkoutExecutionView>(finished)).Status);
        Assert.AreEqual((1L, 1L), (await N9c1CountAsync(N9c3SDoneSetsSql, workout.Id), await N9c1CountAsync(N9c3SEmptySetsSql, workout.Id)));

        // Then nothing is listed, nothing runs, and the next program starts.
        Assert.IsEmpty((await CX20FUpcomingAsync(talia.Client)).UnfinishedWorkouts);
        var freed = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.IsNull(freed.Running);
        await N9c3SStartedAsync(talia.Client, freed.Programs.Single(item => item.ListingId == nextListing.ListingId));
    }

    // ---------- 2. a plan paused, then resumed ----------

    [TestMethod]
    public async Task CX20a2APausedPlanListsItsWorkoutFinishOnlyAndTheResumeClearsIt()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-pause");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-pause-talia@example.test", "Talia", "Wexford");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var block = await PublishProgramAsync(
            owner, N9c3SProgram("CX20F Pause Block", squat.Id, [[0, 2]], N9c3SDirectSet(1), N9c3SDirectSet(2)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var lift = day.Exercises.Single();
        var saved = await A3LogAsync(talia.Client, workout.Id, lift.Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);

        // Day 1, paused: listed finish-only; its plan ended, not cancelled, so finishing it frees nothing.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "pause");
        Assert.AreEqual($"{workout.Id}:finish-only:CX20F Pause Block", CX20FListed(await CX20FUpcomingAsync(talia.Client)));
        Assert.AreEqual(
            new HouseProgramRunningView(started.ProgramId, "CX20F Pause Block", today, today.AddDays(7), true, false, day.SessionId, started.ListingId),
            CX20SUnversioned((await N9c3SHouseProgramsAsync(talia.Client)).Running));
        Assert.IsTrue((await CX20FProgramAsync(talia.Client)).PlanClosed);
        Assert.AreEqual(
            HouseProgramCodes.PlanClosed,
            (await A7ConflictAsync(await N9b2ALogAsync(talia.Client, workout.Id, lift.Sets[1].PerformanceId!.Value, 5, 40m, null, saved.ExecutionVersion))).Code);

        // Resumed, nothing stored is left: the workout is an ordinary unfinished one again (yesterday's, its plan granting),
        // the running program names it with its plan open, and a set saves.
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "resume");
        Assert.AreEqual($"{workout.Id}:open:-", CX20FListed(await CX20FUpcomingAsync(talia.Client)));
        Assert.AreEqual(
            new HouseProgramRunningView(started.ProgramId, "CX20F Pause Block", today, today.AddDays(7), false, false, day.SessionId, started.ListingId),
            CX20SUnversioned((await N9c3SHouseProgramsAsync(talia.Client)).Running));
        Assert.IsFalse((await CX20FProgramAsync(talia.Client)).PlanClosed);
        await AssertStatusAsync(
            await N9b2ALogAsync(talia.Client, workout.Id, lift.Sets[1].PerformanceId!.Value, 5, 40m, null, saved.ExecutionVersion),
            HttpStatusCode.OK);
    }

    // ---------- 3. a plan ended by its date ----------

    [TestMethod]
    public async Task CX20a2AWorkoutStartedOnAPlansLastDayIsListedFinishOnlyTheDayAfterAndHoldsNoStart()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-ended");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-ended-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var last = await PublishProgramAsync(owner, N9c3SProgram("CX20F Last Week", squat.Id, [[0, 6]], N9c3SDirectSet(1)));
        var after = await PublishProgramAsync(owner, CX20Program("CX20F After", squat.Id, 1));
        var lastListing = await N9c3SOfferAsync(owner, last.TemplateId);
        var afterListing = await N9c3SOfferAsync(owner, after.TemplateId);

        // Pro's four weeks: the one-week program starts on day 21, the last day it fits, and its second session falls on
        // day 27, the plan's last day, where it is started and a set logged.
        N9b1FSetHouseDay(today.AddDays(21));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, lastListing.ListingId));
        Assert.AreEqual(today.AddDays(28), started.EndDateExclusive);
        N9b1FSetHouseDay(today.AddDays(27));
        var lastDay = (await N9c3SSessionsAsync(talia.Client)).Single(item => item.ScheduledDate == today.AddDays(27));
        var (workoutId, version) = await CX20FOpenAsync(talia.Client, lastDay.SessionId);

        // The day after: the plan and the block have ended, so nothing runs, and the workout is listed finish-only.
        N9b1FSetHouseDay(today.AddDays(28));
        Assert.AreEqual($"{workoutId}:finish-only:CX20F Last Week", CX20FListed(await CX20FUpcomingAsync(talia.Client)));
        Assert.IsNull((await N9c3SHouseProgramsAsync(talia.Client)).Running);

        // The next plan's Start is not held by it, and it still finishes.
        await N9c1AskAndBookAsync(space, talia);
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, afterListing.ListingId));
        await AssertStatusAsync(await N9b2AFinishAsync(talia.Client, workoutId, version), HttpStatusCode.OK);
        Assert.IsEmpty((await CX20FUpcomingAsync(talia.Client)).UnfinishedWorkouts);
    }

    // ---------- 4. whatever their day, five at a time ----------

    [TestMethod]
    public async Task CX20a2SixLeftOpenListTheOldestFiveWhateverTheirDayAndTheRestFollowAsThoseAreFinished()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-six");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-six-talia@example.test", "Talia", "Wexford");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20F Six Days", squat.Id, [[0, 1, 2, 3, 4, 5]], N9c3SDirectSet(1)));
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));

        // Day 0: today's session and the five later ones of the week, started early, all left open; then Pro is cancelled.
        var workouts = new List<WorkoutExecutionView>();
        foreach (var session in await N9c3SSessionsAsync(talia.Client))
        {
            var start = await N9c3SSessionAsync(talia.Client, session.SessionId);
            await AssertStatusAsync(start, HttpStatusCode.OK);
            workouts.Add(await ReadSlicePayloadAsync<WorkoutExecutionView>(start));
        }

        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "cancel");

        // The oldest five, by the day planned, four of them later this week: listed, whatever their day.
        var first = await CX20FUpcomingAsync(talia.Client);
        Assert.AreEqual(CX20FFinishOnly(workouts.Take(5), "CX20F Six Days"), CX20FListed(first));
        CollectionAssert.AreEqual(
            Enumerable.Range(0, 5).Select(offset => today.AddDays(offset)).ToArray(),
            first.UnfinishedWorkouts.Select(item => item.Date).ToArray());
        Assert.IsNull(first.NextSkip);

        // Day 6: the six are past days now. The cursor is the ordinary list's, which passes over the six it drops, and
        // the second page carries no finish-only workout.
        N9b1FSetHouseDay(today.AddDays(6));
        var sixth = await CX20FUpcomingAsync(talia.Client);
        Assert.AreEqual((CX20FFinishOnly(workouts.Take(5), "CX20F Six Days"), (int?)5), (CX20FListed(sixth), sixth.NextSkip));
        var second = await ReadSliceAsync<ClientTrainingUpcomingView>(talia.Client, $"{CX20FUpcomingUrl}?skip=5");
        Assert.AreEqual((0, (int?)null), (second.UnfinishedWorkouts.Count, second.NextSkip));

        // The oldest finished: the sixth follows.
        await AssertStatusAsync(await N9b2AFinishAsync(talia.Client, workouts[0].Id, workouts[0].Version), HttpStatusCode.OK);
        Assert.AreEqual(CX20FFinishOnly(workouts.Skip(1), "CX20F Six Days"), CX20FListed(await CX20FUpcomingAsync(talia.Client)));
    }

    // ---------- 5. the last finish under a stopped plan (E2) ----------

    [TestMethod]
    public async Task CX20a2UnderACancelledPlanTheLastFinishLeavesTheBlockOpenAndTheNextStartClosesItTheSameDay()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-last");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-last-talia@example.test", "Talia", "Wexford");
        var firstPlan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var once = await PublishProgramAsync(owner, N9c3SProgram("CX20F One Session", squat.Id, [[0]], N9c3SDirectSet(1)));
        var next = await PublishProgramAsync(owner, CX20Program("CX20F Then", squat.Id, 1));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, once.TemplateId)).ListingId));
        var nextListing = await N9c3SOfferAsync(owner, next.TemplateId);
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);

        // Day 1: Pro cancelled and booked again; the one session's workout finished.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, firstPlan, "cancel");
        await N9c1AskAndBookAsync(space, talia);
        var finishing = await N9b2AFinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        await AssertStatusAsync(finishing, HttpStatusCode.OK);

        // Every session is done, yet the block is not completed: no finished program in the answer, no Completed event,
        // the block still Planned. It holds no days, so nothing runs or is finished for the shelf.
        Assert.IsNull((await ReadSlicePayloadAsync<WorkoutExecutionView>(finishing)).FinishSummary?.FinishedProgram);
        Assert.AreEqual(
            (0L, 1L),
            (await N9c1CountAsync(CX20FCompletedEventsSql, started.ProgramId),
             await N9c1CountAsync(CX20FStatusIsSql + "'Planned'", started.ProgramId)));
        var shelf = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(((HouseProgramRunningView?)null, (HouseProgramFinishedView?)null), (shelf.Running, shelf.Finished));
        Assert.AreEqual((true, (string?)null, (DateOnly?)null), N9c3SVerdict(shelf, nextListing.ListingId));

        // The next program starts the same day, and the old block is closed with Start's reason.
        var then = await N9c3SStartedAsync(talia.Client, shelf.Programs.Single(item => item.ListingId == nextListing.ListingId));
        Assert.AreEqual((today.AddDays(1), today.AddDays(8)), (then.StartDate, then.EndDateExclusive));
        Assert.AreEqual(1L, await N9c1CountAsync(N9c3SClosedByStartSql, started.ProgramId));
    }

    [TestMethod]
    public async Task CX20a2UnderAPausedPlanTheLastFinishCompletesTheBlockAsBefore()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-paused-last");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-paused-last-talia@example.test", "Talia", "Wexford");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var once = await PublishProgramAsync(owner, N9c3SProgram("CX20F Paused Session", squat.Id, [[0]], N9c3SDirectSet(1)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, once.TemplateId)).ListingId));
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);

        // A paused plan's block keeps its days whatever happens, so its last finish completes it as before.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "pause");
        var finishing = await N9b2AFinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        await AssertStatusAsync(finishing, HttpStatusCode.OK);
        Assert.AreEqual(
            (string?)"CX20F Paused Session",
            (await ReadSlicePayloadAsync<WorkoutExecutionView>(finishing)).FinishSummary?.FinishedProgram?.Name);
        Assert.AreEqual(
            (1L, 1L),
            (await N9c1CountAsync(CX20FCompletedEventsSql, started.ProgramId),
             await N9c1CountAsync(CX20FStatusIsSql + "'Completed'", started.ProgramId)));
    }

    // ---------- 6. who reads it ----------

    [TestMethod]
    public async Task CX20a2NoOtherPersonReadsAFinishOnlyWorkoutAndACoachsSpaceAsksNothingMore()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20f-who", withCoach: true);
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20f-who-talia@example.test", "Talia", "Wexford", address: "10.20.2.1");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20f-who-nour@example.test", "Nour", "Khoury", address: "10.20.2.2");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20FSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20F Who Block", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var (workout, _) = await A3StartTodayAsync(talia.Client);
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "cancel");

        // The trainee's first page asks once; a later page never asks.
        RequiredTodayQueryCounter.Reset();
        Assert.AreEqual($"{workout.Id}:finish-only:CX20F Who Block", CX20FListed(await CX20FUpcomingAsync(talia.Client)));
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.FinishOnlyTag).Commands);
        RequiredTodayQueryCounter.Reset();
        Assert.IsEmpty((await ReadSliceAsync<ClientTrainingUpcomingView>(talia.Client, $"{CX20FUpcomingUrl}?skip=5")).UnfinishedWorkouts);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.FinishOnlyTag).Commands);

        // Another trainee of the house reads nothing of it.
        Assert.IsEmpty((await CX20FUpcomingAsync(nour.Client)).UnfinishedWorkouts);
        Assert.IsNull((await N9c3SHouseProgramsAsync(nour.Client)).Running);

        // A client the house's Coach invited, with a program still to begin under a later plan: that plan does not grant
        // today, yet the program is not closed.
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(space.House.Coach!, rita, "cx20f-who-rita@example.test", true);
        await N9c3SLaterProgramAsync(owner, space.House.Coach!, rita, ritaId, today.AddDays(1), today.AddDays(29), "CX20F Later");
        var later = await CX20FProgramAsync(rita);
        Assert.AreEqual((ClientProgramPhase.Upcoming, false), (later.Phase, later.PlanClosed));

        // A coach's own space: a workout left open on a past day is listed as before, never finish-only, with no query
        // more; the Training read says no plan closed. Once its plan is cancelled Training closes, and Upcoming answers
        // closed as before.
        using var coach = CreateClient();
        var coachSpace = await RegisterCoachAsync(coach, "cx20f-who-coach@example.test", "CX20F Coach", "CX20F Coach Space");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx20f-who-karim@example.test", true);
        SetTenant(karim, coachSpace);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 4, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        var karims = (await N9c3SSessionsAsync(karim)).Single();
        await AssertStatusAsync(await N9c3SSessionAsync(karim, karims.SessionId), HttpStatusCode.OK);
        var karimsWorkout = (await N9c3SSessionsAsync(karim)).Single().WorkoutExecutionId!.Value;
        RequiredTodayQueryCounter.Reset();
        Assert.AreEqual($"{karimsWorkout}:open:-", CX20FListed(await CX20FUpcomingAsync(karim)));
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.FinishOnlyTag).Commands);
        Assert.IsFalse((await CX20FProgramAsync(karim)).PlanClosed);
        await N9c3SStatusAsync(coach, karimId, resources.Enrollment.Id, "cancel");
        var closed = await CX20FUpcomingAsync(karim);
        Assert.AreEqual((false, 0), (closed.IsAllowed, closed.UnfinishedWorkouts.Count));
    }

    // ---------- 7. Max ----------

    [TestMethod]
    public async Task CX20a2OnMaxACoachsProgramWhosePlanWasCancelledIsFinishOnlyNeverClosedByAStartAndItsLastFinishCompletesIt()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20f-max");
        var house = max.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx20f-max-maya@example.test", "Maya", "Rahman", address: "10.20.3.1");
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx20f-max-farah@example.test", "Farah", "Saleh", address: "10.20.3.2");
        var onMax = (await N9c5OnMaxAsync(max, maya)).Outcome!.EnrollmentId!.Value;

        // The house's Coach gives Maya a one-week program of one session on Max (built on Farah's plan, as N9c5's do).
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 1, today);
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(onMax, today.AddDays(28), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
        };
        var block = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today);
        var name = (await CX20FProgramAsync(maya.Client)).Name;
        var (workout, day) = await A3StartTodayAsync(maya.Client);

        // Max cancelled with the workout open: listed finish-only; the shelf's running program is the coach's, its plan
        // ended but not one a Start closes.
        await N9c3SStatusAsync(house.Owner, maya.ProfileId, onMax, "cancel");
        Assert.AreEqual($"{workout.Id}:finish-only:{name}", CX20FListed(await CX20FUpcomingAsync(maya.Client)));
        Assert.AreEqual(
            new HouseProgramRunningView(block.Id, name, today, block.EndDateExclusive, true, false, day.SessionId),
            CX20SUnversioned((await N9c3SHouseProgramsAsync(maya.Client)).Running),
            "A coach's program names no list entry (CX20a3).");

        // Its last finish completes the block, as a coach's program always did.
        var finishing = await N9b2AFinishAsync(maya.Client, workout.Id, workout.Version);
        await AssertStatusAsync(finishing, HttpStatusCode.OK);
        Assert.IsNotNull((await ReadSlicePayloadAsync<WorkoutExecutionView>(finishing)).FinishSummary?.FinishedProgram);
        Assert.AreEqual((1L, 1L), (await N9c1CountAsync(CX20FCompletedEventsSql, block.Id), await N9c1CountAsync(CX20FStatusIsSql + "'Completed'", block.Id)));
        Assert.IsEmpty((await CX20FUpcomingAsync(maya.Client)).UnfinishedWorkouts);
    }

    // ---------- helpers ----------

    /// <summary>T16b's words for a workout left open under a cancelled plan (the lead's call L155: straight quotes).</summary>
    private static string CX20FFinishFirst(string program) =>
        $"Finish the workout you started in \"{program}\" first. Then you can start another program.";

    private static Task<ClientTrainingUpcomingView> CX20FUpcomingAsync(HttpClient client) =>
        ReadSliceAsync<ClientTrainingUpcomingView>(client, CX20FUpcomingUrl);

    /// <summary>The program the client's Training page describes.</summary>
    private static async Task<ClientProgramView> CX20FProgramAsync(HttpClient client) =>
        (await ReadSliceAsync<ClientTrainingProgramView>(client, N9c3SProgramUrl)).Program
        ?? throw new AssertFailedException("The Training page describes no program.");

    /// <summary>"{id}:finish-only:{program} {id}:open:-": Upcoming's unfinished workouts, in order.</summary>
    private static string CX20FListed(ClientTrainingUpcomingView upcoming) =>
        string.Join(' ', upcoming.UnfinishedWorkouts.Select(item =>
            $"{item.Workout.WorkoutExecutionId}:{(item.FinishOnly ? "finish-only" : "open")}:{item.ProgramName ?? "-"}"));

    private static string CX20FFinishOnly(IEnumerable<WorkoutExecutionView> workouts, string program) =>
        string.Join(' ', workouts.Select(item => $"{item.Id}:finish-only:{program}"));

    /// <summary>The session started and its first set logged at 40 kg for 5: the workout and its version.</summary>
    private static async Task<(Guid WorkoutId, uint Version)> CX20FOpenAsync(HttpClient trainee, Guid sessionId)
    {
        var start = await N9c3SSessionAsync(trainee, sessionId);
        await AssertStatusAsync(start, HttpStatusCode.OK);
        var workout = await ReadSlicePayloadAsync<WorkoutExecutionView>(start);
        var page = await ReadSliceAsync<ClientWorkoutDetailResult>(trainee, $"/api/training/me/workouts/{workout.Id}");
        var set = page.Program!.Exercises.Single().Sets[0].PerformanceId!.Value;
        var saved = await A3LogAsync(trainee, workout.Id, set, 5, 40m, null, workout.Version);
        return (workout.Id, saved.ExecutionVersion);
    }
}
