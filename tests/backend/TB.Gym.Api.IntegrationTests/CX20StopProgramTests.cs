using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a3, against PostgreSQL: a trainee stops a program they started from the house's list, so
/// its days are free at once (TRN-041, the lead's calls L12, L157 and L163), in Stop's order of refusals; `running` names
/// the program's list entry and version (L162); a stopped block never opens its run's next block, by its cancel time
/// against its plan's (L159); and three starts a house day at most, stopped ones included (L158). Coaches' spaces and a
/// coach's program on Max do not change: Stop answers 404 for them. Every name is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20SSquat = "CX20S Back Squat";

    private const string CX20SStopReason = "Stopped by the trainee.";

    private const string CX20SDailyLimit =
        "You have started 3 programs today, the most one day holds. Start the next one tomorrow.";

    /// <summary>A program (@id) stopped by its trainee: cancelled, holding no days, with one Cancelled event giving Stop's reason.</summary>
    private const string CX20SStoppedSql =
        $"""
        SELECT count(*) FROM training."Mesocycles" block
        JOIN training."MesocycleLifecycleEvents" event_ ON event_."MesocycleId" = block."Id"
        WHERE block."Id" = @id AND block."Status" = 'Cancelled' AND NOT block."BlocksPrimaryOverlap"
          AND event_."EventType" = 'Cancelled' AND event_."ToStatus" = 'Cancelled' AND event_."Reason" = '{CX20SStopReason}'
          AND (SELECT count(*) FROM training."MesocycleLifecycleEvents" other WHERE other."MesocycleId" = block."Id" AND other."EventType" = 'Cancelled') = 1
        """;

    private const string CX20SCancelledEventsSql =
        """
        SELECT count(*) FROM training."MesocycleLifecycleEvents"
        WHERE "MesocycleId" = @id AND "EventType" = 'Cancelled'
        """;

    /// <summary>A trainee's (@id) programs holding their days.</summary>
    private const string CX20SHoldingSql =
        """
        SELECT count(*) FROM training."Mesocycles"
        WHERE "ClientProfileId" = @id AND "Status" <> 'Cancelled' AND "BlocksPrimaryOverlap"
        """;

    /// <summary>A trainee's (@id) plans and the receipts written against them.</summary>
    private const string CX20SMoneyRowsSql =
        """
        SELECT (SELECT count(*) FROM subscriptions."ClientEnrollments" WHERE "ClientProfileId" = @id)
             + (SELECT count(*) FROM subscriptions."PaymentRecords" receipt
                JOIN subscriptions."ClientEnrollments" plan ON plan."Id" = receipt."EnrollmentId"
                WHERE plan."ClientProfileId" = @id)
        """;

    // ---------- 1. Stop frees the days ----------

    [TestMethod]
    public async Task CX20a3StopFreesARunningProgramsDaysKeepsWhatWasDoneAndTheSameProgramStartsAgainFromWeekOne()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-stop");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-stop-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20S Strength", squat.Id, [[0, 2], [0, 2]], N9c3SPercentSet(1)));
        var listing = await N9c3SOfferAsync(owner, block.TemplateId);
        await N9c3STypeMaxAsync(talia.Client, squat.Id, 100m);
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listing.ListingId));

        // Day 0's workout done.
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 75m, null, workout.Version);
        await A3FinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);

        // The shelf names the program's list entry and its version, the program's own.
        var running = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        Assert.AreEqual(
            new HouseProgramRunningView(started.ProgramId, "CX20S Strength", today, today.AddDays(14), ListingId: listing.ListingId),
            CX20SUnversioned(running));
        Assert.AreEqual(await CX20SVersionOfAsync(started.ProgramId), (long)running.Version);
        var moneyRows = await N9c1CountAsync(CX20SMoneyRowsSql, talia.ProfileId);

        // Stopped: its id, name and the house's day, cancelled with Stop's reason; nothing runs.
        Assert.AreEqual(
            new HouseProgramStoppedView(started.ProgramId, "CX20S Strength", today),
            await CX20SStoppedAsync(talia.Client, started.ProgramId, running.Version));
        Assert.AreEqual(1L, await N9c1CountAsync(CX20SStoppedSql, started.ProgramId));
        var read = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(((HouseProgramRunningView?)null, (HouseProgramFinishedView?)null), (read.Running, read.Finished));

        // What was done stays in history.
        var history = await ReadSliceAsync<ClientWorkoutHistoryPage>(talia.Client, "/api/training/me/history");
        Assert.AreEqual("CX20S Strength", history.Items.Single(item => item.WorkoutExecutionId == workout.Id).ProgramName);

        // The same program starts again the same day, from week 1, its typed max still picked.
        var again = read.Programs.Single(item => item.ListingId == listing.ListingId);
        Assert.AreEqual(
            (true, (decimal?)100m, (HouseProgramMaxSource?)HouseProgramMaxSource.Typed),
            (again.CanStart, again.Maxes.Single().Value, again.Maxes.Single().From));
        var restarted = await N9c3SStartedAsync(talia.Client, again);
        Assert.AreEqual((today, today.AddDays(14)), (restarted.StartDate, restarted.EndDateExclusive));
        Assert.AreNotEqual(started.ProgramId, restarted.ProgramId);
        Assert.AreEqual(today, (await N9c3SSessionsAsync(talia.Client))[0].ScheduledDate);

        // No plan or receipt was written, and the plan still ends on its day.
        Assert.AreEqual(moneyRows, await N9c1CountAsync(CX20SMoneyRowsSql, talia.ProfileId));
        Assert.AreEqual(1L, await N9c1CountAsync(CX20SHoldingSql, talia.ProfileId));
    }

    [TestMethod]
    public async Task CX20a3StopAgainAnswersTheDayItWasStoppedWithOneEventWhateverTheVersion()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-again");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-again-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20S Again", squat.Id, [[0, 2], [0, 2]], N9c3SDirectSet(1)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var running = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        await CX20SStoppedAsync(talia.Client, started.ProgramId, running.Version);

        // Two days on, with a version that was never the program's: the same answer, nothing more written.
        N9b1FSetHouseDay(today.AddDays(2));
        Assert.AreEqual(
            new HouseProgramStoppedView(started.ProgramId, "CX20S Again", today),
            await CX20SStoppedAsync(talia.Client, started.ProgramId, running.Version + 7));
        Assert.AreEqual(1L, await N9c1CountAsync(CX20SCancelledEventsSql, started.ProgramId));
        Assert.AreEqual(1L, await N9c1CountAsync(CX20SStoppedSql, started.ProgramId));
    }

    // ---------- 2. what holds a Stop ----------

    [TestMethod]
    public async Task CX20a3AWorkoutInProgressHoldsStopBeforeTheVersionAndAfterTheFinishAStaleVersionIsRefused()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-open");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-open-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20S Open", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var before = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;

        // A workout started: the version read before it is stale, yet the workout is what Stop says (L163).
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var open = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        Assert.AreNotEqual(before.Version, open.Version, "Starting a workout changes the program's version.");
        foreach (var version in new[] { before.Version, open.Version })
        {
            Assert.AreEqual(
                (HouseProgramCodes.WorkoutOpen, "Finish the workout you started first."),
                await A7ConflictAsync(await CX20SStopAsync(talia.Client, started.ProgramId, version)));
        }

        Assert.AreEqual(1L, await N9c1CountAsync(N9c3SStillHoldingSql, started.ProgramId), "Nothing changed.");

        // Finished: a stale version is refused in the service's words, the version read now stops it.
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);
        await A3FinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        Assert.AreEqual(
            ("concurrency_conflict", "Training data was changed by another request."),
            await A7ConflictAsync(await CX20SStopAsync(talia.Client, started.ProgramId, open.Version)));
        Assert.AreEqual(1L, await N9c1CountAsync(N9c3SStillHoldingSql, started.ProgramId));
        var after = (await N9c3SHouseProgramsAsync(talia.Client)).Running!;
        Assert.AreEqual(
            new HouseProgramStoppedView(started.ProgramId, "CX20S Open", today),
            await CX20SStoppedAsync(talia.Client, started.ProgramId, after.Version));
    }

    [TestMethod]
    public async Task CX20a3AFinishedProgramAndOneWhoseLastDayHasPassedHaveNothingToStop()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-done");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-done-talia@example.test", "Talia", "Wexford", address: "10.20.4.1");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20s-done-nour@example.test", "Nour", "Khoury", address: "10.20.4.2");
        await N9c1AskAndBookAsync(space, talia);
        await N9c1AskAndBookAsync(space, nour);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var once = await PublishProgramAsync(owner, N9c3SProgram("CX20S Once", squat.Id, [[0]], N9c3SDirectSet(1)));
        var twice = await PublishProgramAsync(owner, N9c3SProgram("CX20S Twice", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        var finished = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, once.TemplateId)).ListingId));
        var unfinished = await N9c3SStartedAsync(nour.Client, await N9c3SListedAsync(nour.Client, (await N9c3SOfferAsync(owner, twice.TemplateId)).ListingId));
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);
        await A3FinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);

        // Finished, it keeps its days (TRN-013): nothing to stop.
        var finishedVersion = (uint)await CX20SVersionOfAsync(finished.ProgramId);
        Assert.AreEqual(
            ("lifecycle_conflict",
             $"You finished this program, so there is nothing to stop. It keeps its days until {HouseProgramRules.Day(today.AddDays(6))}."),
            await A7ConflictAsync(await CX20SStopAsync(talia.Client, finished.ProgramId, finishedVersion)));
        var unfinishedVersion = (await N9c3SHouseProgramsAsync(nour.Client)).Running!.Version;

        // The day after their last day, finished or not: ended.
        N9b1FSetHouseDay(today.AddDays(7));
        foreach (var (trainee, program, version) in new[] { (talia, finished, finishedVersion), (nour, unfinished, unfinishedVersion) })
        {
            Assert.AreEqual(
                ("lifecycle_conflict", "This program has ended, so there is nothing to stop."),
                await A7ConflictAsync(await CX20SStopAsync(trainee.Client, program.ProgramId, version)),
                program.Name);
            Assert.AreEqual(0L, await N9c1CountAsync(CX20SCancelledEventsSql, program.ProgramId), program.Name);
        }
    }

    [TestMethod]
    public async Task CX20a3UnderACancelledPlanWithNoWorkoutOpenStopFreesTheDaysAsTheNextStartWould()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-cancelled");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-cancelled-talia@example.test", "Talia", "Wexford");
        var firstPlan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20S Stranded", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        var next = await PublishProgramAsync(owner, CX20Program("CX20S After", squat.Id, 1));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var nextListing = await N9c3SOfferAsync(owner, next.TemplateId);
        var version = (await N9c3SHouseProgramsAsync(talia.Client)).Running!.Version;

        // Day 1: the staff cancel Pro and book it again. The block holds nothing with no workout open; Stop closes it with
        // its own reason, never Start's.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, firstPlan, "cancel");
        await N9c1AskAndBookAsync(space, talia);
        Assert.AreEqual(
            new HouseProgramStoppedView(started.ProgramId, "CX20S Stranded", today.AddDays(1)),
            await CX20SStoppedAsync(talia.Client, started.ProgramId, version));
        Assert.AreEqual((1L, 0L), (await N9c1CountAsync(CX20SStoppedSql, started.ProgramId), await N9c1CountAsync(N9c3SClosedByStartSql, started.ProgramId)));

        // The next program starts that day.
        var then = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, nextListing.ListingId));
        Assert.AreEqual(today.AddDays(1), then.StartDate);
    }

    // ---------- 3. Stop and Start queue on one lock ----------

    [TestMethod]
    public async Task CX20a3StopAndStartAtOnceLeaveOneProgramAtMostAndTwoStopsAtOnceWriteOneEvent()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-race");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-race-talia@example.test", "Talia", "Wexford", address: "10.20.5.1");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20s-race-nour@example.test", "Nour", "Khoury", address: "10.20.5.2");
        await N9c1AskAndBookAsync(space, talia);
        await N9c1AskAndBookAsync(space, nour);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var first = await PublishProgramAsync(owner, CX20Program("CX20S First", squat.Id, 1));
        var second = await PublishProgramAsync(owner, CX20Program("CX20S Second", squat.Id, 1));
        var firstListing = await N9c3SOfferAsync(owner, first.TemplateId);
        var secondListing = await N9c3SOfferAsync(owner, second.TemplateId);
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, firstListing.ListingId));
        var version = (await N9c3SHouseProgramsAsync(talia.Client)).Running!.Version;

        // A Stop and a Start of another program at once: the Stop goes through, and the Start either waited for it or
        // was refused before it. One program at most holds the days.
        await RefreshCsrfAsync(talia.Client);
        var both = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(CX20SStopUrl(started.ProgramId), new { version }),
            talia.Client.PostAsJsonAsync(
                $"{N9c3SHouseProgramsUrl}/{secondListing.ListingId}/start",
                new { templateVersionId = second.Id, idempotencyKey = Guid.NewGuid() }));
        await AssertStatusAsync(both[0], HttpStatusCode.OK);
        Assert.IsTrue(both[1].StatusCode is HttpStatusCode.OK or HttpStatusCode.Conflict, both[1].StatusCode.ToString());
        Assert.AreEqual(both[1].StatusCode == HttpStatusCode.OK ? 1L : 0L, await N9c1CountAsync(CX20SHoldingSql, talia.ProfileId));

        // Two Stops at once: both answered as stopped, one event.
        var nours = await N9c3SStartedAsync(nour.Client, await N9c3SListedAsync(nour.Client, firstListing.ListingId));
        var nourVersion = (await N9c3SHouseProgramsAsync(nour.Client)).Running!.Version;
        await RefreshCsrfAsync(nour.Client);
        var stops = await Task.WhenAll(
            nour.Client.PostAsJsonAsync(CX20SStopUrl(nours.ProgramId), new { version = nourVersion }),
            nour.Client.PostAsJsonAsync(CX20SStopUrl(nours.ProgramId), new { version = nourVersion }));
        foreach (var stop in stops)
        {
            await AssertStatusAsync(stop, HttpStatusCode.OK);
            Assert.AreEqual(
                new HouseProgramStoppedView(nours.ProgramId, "CX20S First", today),
                await ReadSlicePayloadAsync<HouseProgramStoppedView>(stop));
        }

        Assert.AreEqual(1L, await N9c1CountAsync(CX20SCancelledEventsSql, nours.ProgramId));
    }

    // ---------- 4. a stopped block and its run ----------

    [TestMethod]
    public async Task CX20a3ABlockStoppedOrCancelledWhileItsPlanRanNeverOpensTheNextAndOneWhosePlanWasCancelledFirstDoes()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-run", withCoach: true);
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-run-talia@example.test", "Talia", "Wexford", address: "10.20.6.1");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20s-run-nour@example.test", "Nour", "Khoury", address: "10.20.6.2");
        using var omar = await N9a1TraineeAsync(space.House.TenantId, "cx20s-run-omar@example.test", "Omar", "Aziz", address: "10.20.6.3");
        var plans = new Dictionary<Guid, Guid>();
        foreach (var trainee in new[] { talia, nour, omar })
        {
            plans[trainee.ProfileId] = (await N9c1AskAndBookAsync(space, trainee)).Outcome!.EnrollmentId!.Value;
        }

        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var one = await PublishProgramAsync(owner, CX20Program("CX20S Base One", squat.Id, 2));
        var two = await PublishProgramAsync(owner, CX20Program("CX20S Base Two", squat.Id, 1));
        var blockOne = await N9c3SOfferAsync(owner, one.TemplateId, "CX20S Base", 1);
        var blockTwo = await N9c3SOfferAsync(owner, two.TemplateId, "CX20S Base", 2);
        var started = new Dictionary<Guid, HouseProgramStartedView>();
        var versions = new Dictionary<Guid, uint>();
        foreach (var trainee in new[] { talia, nour, omar })
        {
            started[trainee.ProfileId] = await N9c3SStartedAsync(trainee.Client, await N9c3SListedAsync(trainee.Client, blockOne.ListingId));
            versions[trainee.ProfileId] = (await N9c3SHouseProgramsAsync(trainee.Client)).Running!.Version;
        }

        const string startBlockOneFirst = "This is block 2 of CX20S Base. Start block 1 first.";
        async Task AssertBlockTwoWaitsAsync(N9a1Trainee trainee, string why)
        {
            var read = await N9c3SHouseProgramsAsync(trainee.Client);
            Assert.AreEqual((false, (string?)HouseProgramCodes.BlockNotOpen, (DateOnly?)null), N9c3SVerdict(read, blockTwo.ListingId), why);
            Assert.AreEqual(
                (HouseProgramCodes.BlockNotOpen, startBlockOneFirst),
                await A7ConflictAsync(await N9c3SStartAsync(trainee.Client, read.Programs.Single(item => item.ListingId == blockTwo.ListingId))),
                why);
        }

        // Day 0: Talia stops block 1; the house's Coach cancels Nour's. Neither opens block 2, and Stop answers Nour's as
        // it stands, with the day the staff cancelled it.
        await CX20SStoppedAsync(talia.Client, started[talia.ProfileId].ProgramId, versions[talia.ProfileId]);
        var nours = await N9c3ABlockAsync(space.House.Coach!, started[nour.ProfileId].ProgramId);
        await RefreshCsrfAsync(space.House.Coach!);
        await AssertStatusAsync(
            await space.House.Coach!.PostAsJsonAsync(
                $"/api/training/mesocycles/{nours.Id}/cancel",
                new { reason = "CX20S picked the wrong block", version = nours.Version }),
            HttpStatusCode.OK);
        Assert.AreEqual(
            new HouseProgramStoppedView(nours.Id, "CX20S Base One", today),
            await CX20SStoppedAsync(nour.Client, nours.Id, 0));
        await AssertBlockTwoWaitsAsync(talia, "stopped");
        await AssertBlockTwoWaitsAsync(nour, "cancelled by the staff");

        // Day 1: every plan cancelled, and booked again. A block cancelled while its plan ran still opens nothing (L159);
        // Omar's, cancelled by its plan first, counts as ended on that day, and stopping it after does not change that.
        N9b1FSetHouseDay(today.AddDays(1));
        foreach (var trainee in new[] { talia, nour, omar })
        {
            await N9c3SStatusAsync(owner, trainee.ProfileId, plans[trainee.ProfileId], "cancel");
            await N9c1AskAndBookAsync(space, trainee);
        }

        await AssertBlockTwoWaitsAsync(talia, "stopped, its plan cancelled later");
        await AssertBlockTwoWaitsAsync(nour, "cancelled by the staff, its plan cancelled later");
        Assert.AreEqual((true, (string?)null, (DateOnly?)null), N9c3SVerdict(await N9c3SHouseProgramsAsync(omar.Client), blockTwo.ListingId));
        await CX20SStoppedAsync(omar.Client, started[omar.ProfileId].ProgramId, versions[omar.ProfileId]);
        var read = await N9c3SHouseProgramsAsync(omar.Client);
        Assert.AreEqual((true, (string?)null, (DateOnly?)null), N9c3SVerdict(read, blockTwo.ListingId));
        var next = await N9c3SStartedAsync(omar.Client, read.Programs.Single(item => item.ListingId == blockTwo.ListingId));
        Assert.AreEqual((today.AddDays(1), today.AddDays(8)), (next.StartDate, next.EndDateExclusive));
    }

    // ---------- 5. three starts a house day ----------

    [TestMethod]
    public async Task CX20a3ATraineeStartsThreeProgramsAHouseDayStoppedOnesIncludedAndTheFourthTheNextDay()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-cap");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20s-cap-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20SSquat, [], []);
        var listings = new List<HouseProgramListingView>();
        for (var number = 1; number <= 4; number++)
        {
            listings.Add(await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, CX20Program($"CX20S Day {number}", squat.Id, 1))).TemplateId));
        }

        // The first under a key of its own; it and the second stopped, the third left running.
        var firstRead = await N9c3SListedAsync(talia.Client, listings[0].ListingId);
        var firstKey = Guid.NewGuid();
        var first = await N9c3AStartedAsync(talia.Client, firstRead.ListingId, firstRead.TemplateVersionId, firstKey);
        await CX20SStoppedAsync(talia.Client, first.ProgramId, (await N9c3SHouseProgramsAsync(talia.Client)).Running!.Version);
        var second = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listings[1].ListingId));
        await CX20SStoppedAsync(talia.Client, second.ProgramId, (await N9c3SHouseProgramsAsync(talia.Client)).Running!.Version);
        var third = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listings[2].ListingId));

        // While the third runs, the others read the overlap: the limit is said only where nothing else stands in the way.
        var running = await N9c3SHouseProgramsAsync(talia.Client);
        foreach (var listing in new[] { listings[0], listings[3] })
        {
            Assert.AreEqual((false, (string?)HouseProgramCodes.Overlap, (DateOnly?)today.AddDays(7)), N9c3SVerdict(running, listing.ListingId));
        }

        // The third stopped: every other program reads the limit, opening tomorrow, and Start says it.
        await CX20SStoppedAsync(talia.Client, third.ProgramId, running.Running!.Version);
        var limited = await N9c3SHouseProgramsAsync(talia.Client);
        foreach (var listing in listings)
        {
            Assert.AreEqual(
                (false, (string?)HouseProgramCodes.DailyLimit, (DateOnly?)today.AddDays(1)),
                N9c3SVerdict(limited, listing.ListingId),
                listing.TemplateName);
        }

        Assert.AreEqual(
            (HouseProgramCodes.DailyLimit, CX20SDailyLimit),
            await A7ConflictAsync(await N9c3SStartAsync(talia.Client, limited.Programs.Single(item => item.ListingId == listings[3].ListingId))));

        // The first key still answers its program, and is no fourth start.
        Assert.AreEqual(
            first.ProgramId,
            (await N9c3AStartedAsync(talia.Client, firstRead.ListingId, firstRead.TemplateVersionId, firstKey)).ProgramId);
        Assert.AreEqual(3L, await N9c3SStartsOfAsync(talia.ProfileId));

        // The next house day it starts.
        N9b1FSetHouseDay(today.AddDays(1));
        var fourth = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listings[3].ListingId));
        Assert.AreEqual(today.AddDays(1), fourth.StartDate);
    }

    // ---------- 6. who may stop ----------

    [TestMethod]
    public async Task CX20a3OnlyTheHousesOwnTraineeStopsAProgramTheyStartedFromTheList()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20s-who", withCoach: true);
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20s-who-talia@example.test", "Talia", "Wexford", address: "10.20.7.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx20s-who-nour@example.test", "Nour", "Khoury", address: "10.20.7.2");
        await N9c1AskAndBookAsync(space, talia);
        await N9c1AskAndBookAsync(space, nour);
        var squat = await CreateExerciseAsync(house.Owner, CX20SSquat, [], []);
        var block = await PublishProgramAsync(house.Owner, CX20Program("CX20S Who", squat.Id, 1));
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(house.Owner, block.TemplateId)).ListingId));
        var version = (await N9c3SHouseProgramsAsync(talia.Client)).Running!.Version;
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx20s-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx20s-who-zeina@example.test", "Zeina Aoun", "CX20S Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx20s-who-karim@example.test", true);
        SetTenant(karim, outside);

        async Task AssertRefusedAsync(HttpClient caller, HttpStatusCode status, string who) =>
            Assert.AreEqual(status, (await CX20SStopAsync(caller, started.ProgramId, version)).StatusCode, who);

        // Another trainee, a client the house invited and a coach's client in their own space: as if nothing were there;
        // and an id of nothing.
        await AssertRefusedAsync(nour.Client, HttpStatusCode.NotFound, "another trainee");
        await AssertRefusedAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertRefusedAsync(karim, HttpStatusCode.NotFound, "a coach's client");
        Assert.AreEqual(HttpStatusCode.NotFound, (await CX20SStopAsync(talia.Client, Guid.NewGuid(), version)).StatusCode, "an id of nothing");

        // The house's staff; someone signed out; the coach's client naming the house.
        await AssertRefusedAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertRefusedAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PostAsJsonAsync(CX20SStopUrl(started.ProgramId), new { version })).StatusCode);
        SetTenant(karim, house.TenantId);
        await AssertRefusedAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Without the antiforgery token: refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PostAsJsonAsync(CX20SStopUrl(started.ProgramId), new { version }),
                HttpStatusCode.BadRequest));

        // Training closed: forbidden; nothing was written for anyone.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        await AssertRefusedAsync(talia.Client, HttpStatusCode.Forbidden, "blocked");
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");
        Assert.AreEqual(1L, await N9c1CountAsync(N9c3SStillHoldingSql, started.ProgramId));

        // Once she leaves, her membership is gone: refused at the workspace.
        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        await AssertRefusedAsync(talia.Client, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(0L, await N9c1CountAsync(CX20SStoppedSql, started.ProgramId), "No Stop went through.");
    }

    [TestMethod]
    public async Task CX20a3OnMaxACoachsProgramNamesNoListEntryAndStopAnswersNotFound()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20s-max");
        var house = max.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx20s-max-maya@example.test", "Maya", "Rahman", address: "10.20.8.1");
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx20s-max-farah@example.test", "Farah", "Saleh", address: "10.20.8.2");
        var onMax = (await N9c5OnMaxAsync(max, maya)).Outcome!.EnrollmentId!.Value;

        // The house's Coach gives Maya a program on Max (built on Farah's plan, as N9c5's do).
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 1, today);
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(onMax, today.AddDays(28), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
        };
        var block = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today);

        // The shelf names it as running with no list entry; Stop is the coach's to give, never the trainee's.
        var running = (await N9c3SHouseProgramsAsync(maya.Client)).Running!;
        Assert.AreEqual((block.Id, (Guid?)null), (running.ProgramId, running.ListingId));
        Assert.AreEqual(HttpStatusCode.NotFound, (await CX20SStopAsync(maya.Client, block.Id, running.Version)).StatusCode);
        Assert.AreEqual(0L, await N9c1CountAsync(CX20SCancelledEventsSql, block.Id));
    }

    // ---------- helpers ----------

    private static string CX20SStopUrl(Guid programId) => $"{N9c3SHouseProgramsUrl}/started/{programId}/stop";

    /// <summary>The trainee asks to stop the program at the version given.</summary>
    private static async Task<HttpResponseMessage> CX20SStopAsync(HttpClient trainee, Guid programId, uint version)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX20SStopUrl(programId), new { version });
    }

    /// <summary>The trainee stops the program at the version given: what the answer says.</summary>
    private static async Task<HouseProgramStoppedView> CX20SStoppedAsync(HttpClient trainee, Guid programId, uint version)
    {
        var response = await CX20SStopAsync(trainee, programId, version);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<HouseProgramStoppedView>(response);
    }

    /// <summary>`running` with its version left out, which only the database knows beforehand (CX20a3).</summary>
    private static HouseProgramRunningView? CX20SUnversioned(HouseProgramRunningView? running) =>
        running is null ? null : running with { Version = 0 };

    /// <summary>A program's row version as PostgreSQL keeps it.</summary>
    private Task<long> CX20SVersionOfAsync(Guid programId) =>
        A7ScalarAsync($"""SELECT xmin::text::bigint FROM training."Mesocycles" WHERE "Id" = '{programId}'""");
}
