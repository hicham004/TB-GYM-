using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX47a (TRN-053, the lead's calls L317 to L319), against PostgreSQL: on the staff's read of a
/// trainee's programs (`GET /api/training/clients/{clientProfileId}/program`) each block of the house says the day its
/// trainee stopped it (from Stop's own event, never a staff cancel in the same words or a Start closing a stranded block)
/// and whether its plan is closed, a plan-closed block's sessions never started from today on reading no state. Both are
/// read each time and stored nowhere; a coach's client reads neither; access is the private side's, as before. Every name
/// is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX47aSquat = "CX47a Back Squat";

    private const string CX47aStopWords = "Stopped by the trainee.";

    private static string CX47aProgramUrl(Guid clientProfileId) => $"/api/training/clients/{clientProfileId}/program";

    // ---------- 1. the day a trainee stopped a program ----------

    [TestMethod]
    public async Task CX47aTheStaffReadTheDayATraineeStoppedTheirProgramAndNoStopWhereTheStaffOrAStartClosedIt()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx47a-stop", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx47a-stop-talia@example.test", "Talia", "Wexford", address: "10.20.47.1");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx47a-stop-nour@example.test", "Nour", "Khoury", address: "10.20.47.2");
        using var omar = await N9a1TraineeAsync(space.House.TenantId, "cx47a-stop-omar@example.test", "Omar", "Aziz", address: "10.20.47.3");
        var plans = new Dictionary<Guid, Guid>();
        foreach (var trainee in new[] { talia, nour, omar })
        {
            plans[trainee.ProfileId] = (await N9c1AskAndBookAsync(space, trainee)).Outcome!.EnrollmentId!.Value;
        }

        var squat = await CreateExerciseAsync(owner, CX47aSquat, [], []);
        var strength = await PublishProgramAsync(owner, N9c3SProgram("CX47a Strength", squat.Id, [[0, 2], [0, 2]], N9c3SDirectSet(1)));
        var next = await PublishProgramAsync(owner, N9c3SProgram("CX47a Next", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        var listing = await N9c3SOfferAsync(owner, strength.TemplateId);
        var nextListing = await N9c3SOfferAsync(owner, next.TemplateId);
        var started = new Dictionary<Guid, HouseProgramStartedView>();
        foreach (var trainee in new[] { talia, nour, omar })
        {
            started[trainee.ProfileId] = await N9c3SStartedAsync(trainee.Client, await N9c3SListedAsync(trainee.Client, listing.ListingId));
        }

        // Talia stops hers: the house's Coach reads it cancelled, stopped today, its plan not closed.
        var running = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        await CX20SStoppedAsync(talia.Client, running.ProgramId, running.Version);
        Assert.AreEqual(
            (MesocycleStatus.Cancelled, (DateOnly?)today, false, CX47aStopWords),
            CX47aFacts(await CX47aBlockAsync(coach, talia.ProfileId, running.ProgramId)));

        // The house's Coach cancels Nour's typing Stop's own words: a staff cancel, no stop.
        var nours = await N9c3ABlockAsync(coach, started[nour.ProfileId].ProgramId);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync($"/api/training/mesocycles/{nours.Id}/cancel", new { reason = CX47aStopWords, version = nours.Version }),
            HttpStatusCode.OK);
        Assert.AreEqual(
            (MesocycleStatus.Cancelled, (DateOnly?)null, false, CX47aStopWords),
            CX47aFacts(await CX47aBlockAsync(coach, nour.ProfileId, nours.Id)));

        // Day 1: Talia's still reads the stop's day. Omar's plan is cancelled: his block reads plan-closed, then his next
        // Start closes it with its own reason under his account, which is no stop.
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.AreEqual((DateOnly?)today, (await CX47aBlockAsync(coach, talia.ProfileId, running.ProgramId)).StoppedOn);
        await N9c3SStatusAsync(owner, omar.ProfileId, plans[omar.ProfileId], "cancel");
        var omars = started[omar.ProfileId].ProgramId;
        var stranded = await CX47aBlockAsync(coach, omar.ProfileId, omars);
        Assert.AreEqual(
            (MesocycleStatus.Active, (DateOnly?)null, true),
            (stranded.Status, stranded.StoppedOn, stranded.PlanClosed));
        await N9c1AskAndBookAsync(space, omar);
        var then = await N9c3SStartedAsync(omar.Client, await N9c3SListedAsync(omar.Client, nextListing.ListingId));
        Assert.AreEqual(1L, await N9c1CountAsync(N9c3SClosedByStartSql, omars));
        Assert.AreEqual(
            (MesocycleStatus.Cancelled, (DateOnly?)null, false, N9c3SPassClosedReason),
            CX47aFacts(await CX47aBlockAsync(coach, omar.ProfileId, omars)));
        var after = await CX47aBlockAsync(coach, omar.ProfileId, then.ProgramId);
        Assert.AreEqual((MesocycleStatus.Active, (DateOnly?)null, false), (after.Status, after.StoppedOn, after.PlanClosed));
    }

    // ---------- 2. a plan closed with a workout left open ----------

    [TestMethod]
    public async Task CX47aAPlanCancelledWithAWorkoutOpenReadsPlanClosedWithItsLaterSessionsClosedAndItsEarlierOnesAsBefore()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx47a-closed", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx47a-closed-talia@example.test", "Talia", "Wexford", address: "10.20.47.11");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX47aSquat, [], []);
        var version = await PublishProgramAsync(
            owner, N9c3SProgram("CX47a Closed Block", squat.Id, [[0, 1, 2, 3, 5], [0, 2]], N9c3SDirectSet(1), N9c3SDirectSet(2)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, version.TemplateId)).ListingId));

        // Day 0's workout done; day 1's started, one set logged, left open; day 2's never started.
        var (first, firstDay) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, first.Id, firstDay.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, first.Version);
        await A3FinishAsync(talia.Client, first.Id, saved.ExecutionVersion);
        N9b1FSetHouseDay(today.AddDays(1));
        var (open, openDay) = await A3StartTodayAsync(talia.Client);
        await A3LogAsync(talia.Client, open.Id, openDay.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, open.Version);

        // Before: running, every session by the client's rule.
        N9b1FSetHouseDay(today.AddDays(3));
        var before = await CX47aBlockAsync(coach, talia.ProfileId, started.ProgramId);
        Assert.AreEqual((false, "Completed InProgress Missed Today Upcoming Upcoming Upcoming"), (before.PlanClosed, CX47aStates(before)));

        // Day 3, the staff cancel Pro: plan-closed. The open workout stays in progress and the earlier ones as they were;
        // today's and later sessions never started read no state; the week by dates; the counts by the states.
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "cancel");
        var closed = await CX47aBlockAsync(coach, talia.ProfileId, started.ProgramId);
        Assert.AreEqual(
            (MesocycleStatus.Active, (DateOnly?)null, true, (int?)1, 7, 1, 1),
            (closed.Status, closed.StoppedOn, closed.PlanClosed, closed.CurrentWeekNumber, closed.SessionCount, closed.CompletedCount,
                closed.MissedCount));
        Assert.AreEqual("Completed InProgress Missed - - - -", CX47aStates(closed));

        // Another plan booked beside it does not reopen it: the block's own plan decides (TRN-034), as the trainee's own
        // read says.
        await N9c1AskAndBookAsync(space, talia);
        Assert.IsTrue((await CX47aBlockAsync(coach, talia.ProfileId, started.ProgramId)).PlanClosed);
        Assert.IsTrue((await CX20FProgramAsync(talia.Client)).PlanClosed);

        // Past its last day, still active with sessions missed and its plan ended: plan-closed, every session before today
        // read as before, and no current week.
        N9b1FSetHouseDay(today.AddDays(15));
        var ended = await CX47aBlockAsync(coach, talia.ProfileId, started.ProgramId);
        Assert.AreEqual(
            (MesocycleStatus.Active, true, (int?)null, 5),
            (ended.Status, ended.PlanClosed, ended.CurrentWeekNumber, ended.MissedCount));
        Assert.AreEqual("Completed InProgress Missed Missed Missed Missed Missed", CX47aStates(ended));
    }

    [TestMethod]
    public async Task CX47aAPausedPlanResumedReopensItAndACompletedBlockIsNeverPlanClosed()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx47a-resume", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx47a-resume-talia@example.test", "Talia", "Wexford", address: "10.20.47.21");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx47a-resume-nour@example.test", "Nour", "Khoury", address: "10.20.47.22");
        var talias = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var nours = (await N9c1AskAndBookAsync(space, nour)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX47aSquat, [], []);
        var twoDays = await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, N9c3SProgram("CX47a Pause Block", squat.Id, [[0, 2]], N9c3SDirectSet(1)))).TemplateId);
        var oneDay = await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, N9c3SProgram("CX47a One Day", squat.Id, [[0]], N9c3SDirectSet(1)))).TemplateId);
        var paused = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, twoDays.ListingId));
        var done = await N9c3SStartedAsync(nour.Client, await N9c3SListedAsync(nour.Client, oneDay.ListingId));

        // Paused: plan-closed, today's session with no state; resumed: open again, today's session today's.
        await N9c3SStatusAsync(owner, talia.ProfileId, talias, "pause");
        var read = await CX47aBlockAsync(coach, talia.ProfileId, paused.ProgramId);
        Assert.AreEqual((true, "- -"), (read.PlanClosed, CX47aStates(read)));
        await N9c3SStatusAsync(owner, talia.ProfileId, talias, "resume");
        read = await CX47aBlockAsync(coach, talia.ProfileId, paused.ProgramId);
        Assert.AreEqual((false, "Today Upcoming"), (read.PlanClosed, CX47aStates(read)));

        // Nour finishes her one session, which completes the block; her plan cancelled after, the block is never closed.
        var (workout, day) = await A3StartTodayAsync(nour.Client);
        var saved = await A3LogAsync(nour.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);
        await A3FinishAsync(nour.Client, workout.Id, saved.ExecutionVersion);
        await N9c3SStatusAsync(owner, nour.ProfileId, nours, "cancel");
        read = await CX47aBlockAsync(coach, nour.ProfileId, done.ProgramId);
        Assert.AreEqual((MesocycleStatus.Completed, false, "Completed"), (read.Status, read.PlanClosed, CX47aStates(read)));
    }

    // ---------- 3. Max, and a coach's own space ----------

    [TestMethod]
    public async Task CX47aOnMaxACoachsProgramWhosePlanWasCancelledIsPlanClosedWithNoStop()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx47a-max-closed");
        var house = space.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx47a-max-closed-maya@example.test", "Maya", "Rahman");
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx47a-max-closed-farah@example.test", "Farah", "Saleh");
        var max = (await N9c5OnMaxAsync(space, maya)).Outcome!.EnrollmentId!.Value;
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 2, today);
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(max, today.AddDays(28), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
        };
        var block = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today);
        Assert.IsFalse((await CX47aBlockAsync(house.Coach!, maya.ProfileId, block.Id)).PlanClosed);

        await N9c3SStatusAsync(house.Owner, maya.ProfileId, max, "cancel");
        var read = await CX47aBlockAsync(house.Coach!, maya.ProfileId, block.Id);
        Assert.AreEqual((MesocycleStatus.Active, (DateOnly?)null, true, "- -"), (read.Status, read.StoppedOn, read.PlanClosed, CX47aStates(read)));
    }

    [TestMethod]
    public async Task CX47aACoachsClientInTheirOwnSpaceReadsNeitherFactWithACancelledBlockAndALapsedPlan()
    {
        var today = N9b1FStartAtMidday();
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx47a-own-zeina@example.test", "Zeina Aoun", "CX47a Own Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx47a-own-karim@example.test", true);

        // A week's plan with a week's program from today, and the next plan from day 7 with a program the coach cancels in
        // Stop's own words.
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 1, 1, today);
        var lapsing = await AssignAsync(coach, karimId, resources, today);
        var nextPlan = await CreateTrainingEnrollmentAsync(coach, karimId, today.AddDays(7), 8);
        var cancelled = await AssignAsync(coach, karimId, resources with { Enrollment = nextPlan }, today.AddDays(7));
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync($"/api/training/mesocycles/{cancelled.Id}/cancel", new { reason = CX47aStopWords, version = cancelled.Version }),
            HttpStatusCode.OK);

        // Day 8: the first plan lapsed with its session missed, the read open on the next plan. Neither fact is set, and the
        // states are as before: the missed session missed, the cancelled block's with none.
        N9b1FSetHouseDay(today.AddDays(8));
        var program = await ReadSliceAsync<CoachClientProgramView>(coach, CX47aProgramUrl(karimId));
        Assert.IsTrue(program.IsAllowed);
        var lapsed = program.Blocks.Single(item => item.Id == lapsing.Id);
        var gone = program.Blocks.Single(item => item.Id == cancelled.Id);
        Assert.AreEqual(
            (MesocycleStatus.Active, (DateOnly?)null, false, "Missed", (int?)null),
            (lapsed.Status, lapsed.StoppedOn, lapsed.PlanClosed, CX47aStates(lapsed), lapsed.CurrentWeekNumber));
        Assert.AreEqual(
            (MesocycleStatus.Cancelled, (DateOnly?)null, false, "-"),
            (gone.Status, gone.StoppedOn, gone.PlanClosed, CX47aStates(gone)));
    }

    // ---------- 4. who reads it, and that it writes nothing ----------

    [TestMethod]
    public async Task CX47aOnlyTheTraineesCoachReadsTheFactsTheReadWritesNothingAndATraineeWhoLeftAnswersAsBefore()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx47a-scope", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx47a-scope-talia@example.test", "Talia", "Wexford", address: "10.20.47.31");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX47aSquat, [], []);
        var version = await PublishProgramAsync(owner, N9c3SProgram("CX47a Scope Block", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, version.TemplateId)).ListingId));
        var running = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        await CX20SStoppedAsync(talia.Client, running.ProgramId, running.Version);
        using var lina = CreateClient();
        await JoinAsCoachAsync(owner, lina, "cx47a-scope-lina@example.test", "Lina Saad");

        // The trainee's coach reads the stop; reading it again writes nothing anywhere.
        var rows = await CX22EveryRowAsync();
        Assert.AreEqual((DateOnly?)today, (await CX47aBlockAsync(coach, talia.ProfileId, started.ProgramId)).StoppedOn);
        Assert.AreEqual(rows, await CX22EveryRowAsync());

        // Nobody signed out; the trainee on the staff's route; a member of another space sending the house's X-Tenant-Id.
        using var anonymous = CreateClient();
        SetTenant(anonymous, space.House.TenantId);
        await AssertStatusAsync(await anonymous.GetAsync(CX47aProgramUrl(talia.ProfileId)), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await talia.Client.GetAsync(CX47aProgramUrl(talia.ProfileId)), HttpStatusCode.Forbidden);
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "cx47a-scope-stranger@example.test", "Other Owner", "CX47a Elsewhere");
        SetTenant(stranger, space.House.TenantId);
        await AssertStatusAsync(await stranger.GetAsync(CX47aProgramUrl(talia.ProfileId)), HttpStatusCode.Forbidden);

        // Another Coach of the house, and the house's Owner, who is not her coach: 404, with nothing of the program.
        foreach (var (who, staff) in new[] { ("another coach", lina), ("the owner", owner) })
        {
            var refused = await staff.GetAsync(CX47aProgramUrl(talia.ProfileId));
            await AssertStatusAsync(refused, HttpStatusCode.NotFound);
            var body = await refused.Content.ReadAsStringAsync();
            Assert.IsFalse(body.Contains("CX47a Scope Block", StringComparison.Ordinal) || body.Contains("stoppedOn", StringComparison.Ordinal), who);
        }

        // A trainee who left: her coach's read answers as before (ADR 0027), with neither fact anywhere in it.
        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        var left = await coach.GetAsync(CX47aProgramUrl(talia.ProfileId));
        var answer = await left.Content.ReadAsStringAsync();
        Assert.AreEqual(HttpStatusCode.NotFound, left.StatusCode, answer);
        Assert.IsFalse(answer.Contains("stoppedOn", StringComparison.Ordinal) || answer.Contains("planClosed", StringComparison.Ordinal));
    }

    // ---------- helpers ----------

    /// <summary>One block of a client as the staff's read gives it.</summary>
    private static async Task<CoachProgramBlockView> CX47aBlockAsync(HttpClient staff, Guid clientProfileId, Guid blockId)
    {
        var program = await ReadSliceAsync<CoachClientProgramView>(staff, CX47aProgramUrl(clientProfileId));
        Assert.IsTrue(program.IsAllowed, program.AccessReason);
        return program.Blocks.Single(item => item.Id == blockId);
    }

    /// <summary>A block's status, the day it was stopped, whether its plan is closed and its last cancel's reason.</summary>
    private static (MesocycleStatus Status, DateOnly? StoppedOn, bool PlanClosed, string? Reason) CX47aFacts(CoachProgramBlockView block) =>
        (block.Status, block.StoppedOn, block.PlanClosed,
            block.Lifecycle.LastOrDefault(item => item.EventType == MesocycleLifecycleEventType.Cancelled)?.Reason);

    /// <summary>Every session's state in order, "-" for none.</summary>
    private static string CX47aStates(CoachProgramBlockView block) =>
        string.Join(' ', block.Weeks.OrderBy(week => week.WeekNumber)
            .SelectMany(week => week.Sessions)
            .Select(session => session.State?.ToString() ?? "-"));
}
