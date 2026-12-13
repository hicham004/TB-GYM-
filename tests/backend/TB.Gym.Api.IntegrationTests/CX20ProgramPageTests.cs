using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a5, a program's page (TRN-043), against PostgreSQL: one read by listing for a current
/// self-directed trainee of the house holds the shelf's own item for that program, field for field, with the shelf's
/// pass, running and finished program; week 1 in full, each move as the page before a session reads it (Day B of a paid
/// program too, whose own session read stays 404); <see cref="HouseProgramLaterWeeks"/> 1.0's word on the later weeks;
/// and Day A's try, whatever became of it. With Training closed it answers the reason alone; a listing the shelf leaves
/// out is not found; coaches' spaces never reach it; and it costs the same number of queries whatever the program holds.
/// Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20PSquat = "CX20P Back Squat";

    private const string CX20PBench = "CX20P Bench Press";

    private const string CX20PRow = "CX20P Barbell Row";

    private const string CX20PThrust = "CX20P Hip Thrust";

    private const string CX20PWords = "Use controlled technique.";

    private static readonly decimal[] CX47aOneWeek = [60m];

    private static readonly decimal[] CX47aLighterLast = [60m, 62.5m, 65m, 55m];

    private static readonly decimal[] CX47aRising = [60m, 62.5m, 65m, 67.5m];

    // ---------- 1. the shelf's own item and week 1 in full ----------

    [TestMethod]
    public async Task CX20a5AProTraineeReadsAPaidProgramsPageAsTheShelfAndThePageBeforeASessionReadIt()
    {
        var yesterday = N9b1FStartAtMidday();
        var today = yesterday.AddDays(1);
        using var space = await N9c1OpenAsync("cx20p-page");
        var owner = space.House.Owner;
        await Phase6ExecuteAsync(
            """UPDATE tenancy."Tenants" SET "WeekStartsOn" = 'Saturday' WHERE "Id" = @id""",
            ("id", space.House.TenantId));
        var squat = await CreateExerciseAsync(owner, CX20PSquat, [], [(await UploadJpegAsync(owner)).Id]);
        var bench = await CreateExerciseAsync(owner, CX20PBench, [], []);
        var row = await CreateExerciseAsync(owner, CX20PRow, [], [], instructions: null);
        var thrust = await CreateExerciseAsync(owner, CX20PThrust, [], [(await UploadJpegAsync(owner)).Id]);
        var block = await PublishProgramAsync(owner, CX20PProgram("CX20P Strength", 4, squat.Id, bench.Id, row.Id, thrust.Id));
        var listing = await CX19aOfferedAsync(
            owner,
            block.TemplateId,
            promise: "Stronger in four weeks.",
            minutes: 45,
            level: "UsedABarbell",
            place: "Gym",
            about: "Four weeks of squats.\nRest a day between.");
        var sessions = await CX11a2SessionsAsync(block.Id);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20p-page-talia@example.test", "Talia", "Wexford", address: "10.20.9.1");
        await N9c1AskAndBookAsync(space, talia);
        await N9c3STypeMaxAsync(talia.Client, squat.Id, 100m);

        // Yesterday a workout of her own held the squat, 5 × 60 kg; today another, 5 × 80 kg, which last time never reads.
        await CX20PFinishedOwnAsync(talia.Client, squat.Id, 60m);
        N9b1FSetHouseDay(today);
        await CX20PFinishedOwnAsync(talia.Client, squat.Id, 80m);
        await N9c3AArchiveAsync(owner, thrust);

        // The shelf's own item, pass, running and finished program, field for field; the house's day and week start. The
        // Pro plan began yesterday, so four weeks no longer fit inside it: the page refuses as the shelf does.
        await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, "on Pro");
        var page = await CX20PPageAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(
            (true, (DateOnly?)today, (DayOfWeek?)DayOfWeek.Saturday, "Four weeks of squats.\nRest a day between.", false,
                (string?)HouseProgramCodes.DoesNotFit),
            (page.IsAllowed, page.Today, page.WeekStartsOn, page.Program!.Description, page.Program.CanStart, page.Program.Refusal));
        Assert.AreEqual(
            ((HouseProgramLaterWeeksAnswer?)HouseProgramLaterWeeksAnswer.SameLiftsHeavier, "SessionGuide", (int?)1),
            (page.LaterWeeks, page.GuideRule, page.GuideVersion));

        // Week 1, every session in order with its note and day.
        CollectionAssert.AreEqual(
            new[] { (sessions[0], "Day A", (string?)"Go steady.", 0), (sessions[1], "Day B", (string?)null, 2) },
            page.WeekOne.Select(item => (item.SessionId, item.Name, item.Note, item.DayOffset)).ToArray());

        // Day A's moves are the page before a session's, word for word; Day B reads in full while its own read is 404.
        var pageJson = await CX20PJsonAsync(talia.Client, CX20PPageUrl(listing.ListingId));
        var dayA = await CX20PJsonAsync(talia.Client, CX11a3SessionUrl(sessions[0]));
        Assert.AreEqual(dayA.GetProperty("exercises").GetRawText(), pageJson.GetProperty("weekOne")[0].GetProperty("exercises").GetRawText());
        Assert.AreEqual(dayA.GetProperty("accessReason").GetString(), page.AccessReason);
        Assert.AreEqual(HttpStatusCode.NotFound, (await talia.Client.GetAsync(CX11a3SessionUrl(sessions[1]))).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await talia.Client.GetAsync(CX11a3SessionUrl(sessions[2]))).StatusCode);

        // A move with a demo lists it with its words; one with none reads none; the archived lift reads out, under the
        // program's name, with no demo and no words. Last time is yesterday's, never today's.
        var moves = page.WeekOne.SelectMany(item => item.Exercises).ToArray();
        CollectionAssert.AreEqual(
            new[]
            {
                (squat.Id, CX20PSquat, true, 1, (string?)CX20PWords),
                (bench.Id, CX20PBench, true, 0, (string?)CX20PWords),
                (row.Id, CX20PRow, true, 0, (string?)null),
                (thrust.Id, CX20PThrust, false, 0, (string?)null),
            },
            moves.Select(item => (item.ExerciseId, item.Name, item.InUse, item.MediaAssetIds.Count, item.Instructions)).ToArray());
        Assert.AreEqual(
            ((DateOnly?)yesterday, (decimal?)60m, (int?)5),
            (moves[0].PreviousPerformance?.Date, moves[0].PreviousPerformance?.BestLoad, moves[0].PreviousPerformance?.Repetitions));
        Assert.IsTrue(moves.Skip(1).All(item => item.PreviousPerformance is null));
        Assert.AreEqual(
            ("Keep your chest up.", 2, 1, (decimal?)null),
            (moves[0].Guide.Note, moves[0].Guide.WorkingSetCount, moves[0].Guide.WarmUpSetCount, moves[0].Guide.Weight));

        // Before a try: Day A, never tried. Reading writes nothing.
        Assert.AreEqual(new HouseProgramTryView(sessions[0], "Day A", null, null), page.TryDay);
        var rows = await CX20PRowsOfAsync(talia.ProfileId);
        await CX20PPageAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(rows, await CX20PRowsOfAsync(talia.ProfileId));
    }

    // ---------- 2. Day A's try, the later weeks and a start-here program ----------

    [TestMethod]
    public async Task CX20a5DayAsTryReadsTheDayItWasTriedAndItsWorkoutWhateverBecameOfIt()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx20p-try");
        var owner = setup.House.Owner;
        var once = await PublishProgramAsync(owner, N9c3ADirectProgram("CX20P Once", 1, setup.House.RowId));
        var onceListing = await N9c3SOfferAsync(owner, once.TemplateId);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx20p-try-talia@example.test", "Talia", "Wexford", address: "10.20.9.11");
        using var nour = await N9a1TraineeAsync(setup.House.TenantId, "cx20p-try-nour@example.test", "Nour", "Khoury", address: "10.20.9.12");
        var plain = await CX11a2SessionsAsync(setup.Plain.Id);
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);
        var listingId = setup.PlainListing.ListingId;

        // Free, before a try: Day A with no day and no workout; the same lifts at the same weights every week.
        var before = await CX20PPageAsync(talia.Client, listingId);
        Assert.AreEqual(new HouseProgramTryView(plain[0], "Day A", null, null), before.TryDay);
        Assert.AreEqual((HouseProgramLaterWeeksAnswer?)HouseProgramLaterWeeksAnswer.SameLifts, before.LaterWeeks);

        // Tried: in progress, then finished, with its day and its workout as the page before a session reads it.
        var tried = await CX11a2StartedAsync(talia.Client, plain[0]);
        var running = new HouseSessionWorkoutView(tried.WorkoutExecutionId, WorkoutExecutionStatus.InProgress, today);
        Assert.AreEqual(new HouseProgramTryView(plain[0], "Day A", today, running), (await CX20PPageAsync(talia.Client, listingId)).TryDay);
        Assert.AreEqual(running, (await CX11a3SessionAsync(talia.Client, plain[0])).Workout);
        var done = await CX11a2DoneAsync(talia.Client, tried);
        N9b1FSetHouseDay(today.AddDays(2));
        Assert.AreEqual(
            new HouseProgramTryView(plain[0], "Day A", today, new HouseSessionWorkoutView(done.Id, WorkoutExecutionStatus.Completed, today)),
            (await CX20PPageAsync(talia.Client, listingId)).TryDay);

        // Discarded, it keeps its day and reads no workout.
        var discarded = await CX11a2StartedAsync(nour.Client, plain[0]);
        await AssertStatusAsync(await T9aDiscardAsync(nour.Client, discarded.WorkoutExecutionId, discarded.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(
            new HouseProgramTryView(plain[0], "Day A", today.AddDays(2), null),
            (await CX20PPageAsync(nour.Client, listingId)).TryDay);

        // A newer version: its Day A is the one a try starts from, and the try made under the earlier one still counts.
        var newer = await PublishProgramAsync(owner, CX11a2Program(CX11a2Plain, 2, setup.House.SquatId, setup.House.RowId), setup.Plain, 1);
        var newerDayA = (await CX11a2SessionsAsync(newer.Id))[0];
        var after = await CX20PPageAsync(talia.Client, listingId);
        Assert.AreEqual(
            (newer.Id, new HouseProgramTryView(newerDayA, "Day A", today, new HouseSessionWorkoutView(done.Id, WorkoutExecutionStatus.Completed, today))),
            (after.Program!.TemplateVersionId, after.TryDay));
        Assert.AreEqual(newerDayA, after.WeekOne[0].SessionId);

        // A start-here program: 200 with its week in full, the starter's refusal as on the shelf, and no try.
        var starterPage = await CX20PPageAsync(talia.Client, setup.StarterListing.ListingId);
        Assert.AreEqual(
            (true, StarterFollowRule.StarterCode, (HouseProgramTryView?)null),
            (starterPage.Program!.StartsHere, starterPage.Program.Refusal, starterPage.TryDay));
        CollectionAssert.AreEqual(new[] { starter[0], starter[1] }, starterPage.WeekOne.Select(item => item.SessionId).ToArray());
        CollectionAssert.AreEqual(
            new[] { (N9c3ASquat, 3), (N9c3ARow, 1) },
            starterPage.WeekOne[0].Exercises.Select(item => (item.Name, item.Guide.Sets.Count)).ToArray());
        await CX20PAssertAsTheShelfAsync(talia.Client, setup.StarterListing.ListingId, "a start-here program");

        // A program of one week has no later weeks.
        var onePage = await CX20PPageAsync(talia.Client, onceListing.ListingId);
        Assert.AreEqual(((HouseProgramLaterWeeksAnswer?)null, 1), (onePage.LaterWeeks, onePage.WeekOne.Count));
    }

    /// <summary>
    /// CX47a (TRN-043, the lead's call L316): the shelf's item carries the page's own word on the later weeks, so the shelf,
    /// the page's <c>program</c> and the page's <c>laterWeeks</c> agree for every answer.
    /// </summary>
    [TestMethod]
    public async Task CX47aTheShelfsItemThePagesProgramAndThePagesLaterWeeksAgreeForEveryAnswer()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx47a-later");
        var owner = space.House.Owner;
        var row = await CreateExerciseAsync(owner, CX20PRow, [], []);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx47a-later-talia@example.test", "Talia", "Wexford", address: "10.20.9.47");
        var cases = new (string Name, object Program, HouseProgramLaterWeeksAnswer? Expected)[]
        {
            ("one week", CX47aLoadsProgram("CX47a One Week", row.Id, CX47aOneWeek), null),
            ("lighter in week 4", CX47aLoadsProgram("CX47a Lighter Last", row.Id, CX47aLighterLast), HouseProgramLaterWeeksAnswer.SameLifts),
            ("rising", CX47aLoadsProgram("CX47a Rising", row.Id, CX47aRising), HouseProgramLaterWeeksAnswer.SameLiftsHeavier),
            ("a changed week", N9c3SProgram("CX47a Changing", row.Id, [[0, 2], [0]], N9c3SDirectSet(1)), HouseProgramLaterWeeksAnswer.Changes),
        };
        foreach (var (name, body, expected) in cases)
        {
            var listing = await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, body)).TemplateId);
            var item = (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single(program => program.ListingId == listing.ListingId);
            var page = await CX20PPageAsync(talia.Client, listing.ListingId);
            Assert.AreEqual((expected, expected, expected), (item.LaterWeeks, page.Program!.LaterWeeks, page.LaterWeeks), name);
            await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, name);
        }
    }

    // ---------- 3. Free, a running program and a finished one ----------

    [TestMethod]
    public async Task CX20a5OnFreeUnderARunningProgramAndOnceItIsFinishedThePageSaysWhatTheShelfSays()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20p-states");
        var owner = space.House.Owner;
        var squat = await CreateExerciseAsync(owner, CX20PSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20P Once", squat.Id, [[0]], N9c3SDirectSet(1)));
        var other = await PublishProgramAsync(owner, N9c3SProgram("CX20P Other", squat.Id, [[0, 2], [0, 2]], N9c3SPercentSet(1)));
        var listing = await N9c3SOfferAsync(owner, block.TemplateId);
        var otherListing = await N9c3SOfferAsync(owner, other.TemplateId);
        using var fadi = await N9a1TraineeAsync(space.House.TenantId, "cx20p-states-fadi@example.test", "Fadi", "Nassar", address: "10.20.9.21");
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20p-states-talia@example.test", "Talia", "Wexford", address: "10.20.9.22");

        // Free: no plan, Start's refusal, and the days the shortest Pro option leaves.
        var free = await CX20PPageAsync(fadi.Client, otherListing.ListingId);
        Assert.AreEqual(
            ((HouseProgramPassView?)null, HouseProgramCodes.NeedsPass, (int?)HouseProgramRules.StartDays(28, 2)),
            (free.Pass, free.Program!.Refusal, free.Program.StartDays));
        Assert.IsNotNull(free.StartDaysOfferId);
        await CX20PAssertAsTheShelfAsync(fadi.Client, otherListing.ListingId, "on Free");

        // Under a running program: running names this listing, with CX20a2's and CX20a3's fields, on both pages.
        await N9c1AskAndBookAsync(space, talia);
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, listing.ListingId));
        var running = await CX20PPageAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(
            (started.ProgramId, (Guid?)listing.ListingId, false, false, (Guid?)null),
            (running.Running!.ProgramId, running.Running.ListingId, running.Running.PlanEnded, running.Running.PlanCancelled,
                running.Running.OpenWorkoutSessionId));
        Assert.IsNotNull(running.Pass);
        await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, "running");
        await CX20PAssertAsTheShelfAsync(talia.Client, otherListing.ListingId, "another program while one runs");
        Assert.AreEqual(HouseProgramCodes.Overlap, (await CX20PPageAsync(talia.Client, otherListing.ListingId)).Program!.Refusal);

        // A workout of it open: named on the page as on the shelf.
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        Assert.AreEqual((Guid?)day.SessionId, (await CX20PPageAsync(talia.Client, listing.ListingId)).Running!.OpenWorkoutSessionId);
        await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, "a workout open");

        // Every session done: finished, never running.
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);
        await A3FinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        var finished = await CX20PPageAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(
            ((HouseProgramRunningView?)null, new HouseProgramFinishedView(started.ProgramId, "CX20P Once", today.AddDays(7))),
            (finished.Running, finished.Finished));
        await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, "finished");
    }

    // ---------- 4. Training closed, and what is not found ----------

    [TestMethod]
    public async Task CX20a5TrainingClosedAnswersTheReasonAloneAndAListingTheShelfLeavesOutIsNotFound()
    {
        N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx20p-gone");
        var owner = setup.House.Owner;
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20p-gone-talia@example.test", "Talia", "Wexford", address: "10.20.9.31");
        var archived = await PublishProgramAsync(owner, N9c3ADirectProgram("CX20P Archived", 1, house.RowId));
        var archivedListing = await N9c3SOfferAsync(owner, archived.TemplateId);
        var withdrawn = await PublishProgramAsync(owner, N9c3ADirectProgram("CX20P Withdrawn", 1, house.RowId));
        var withdrawnListing = await N9c3SOfferAsync(owner, withdrawn.TemplateId);
        foreach (var listingId in new[] { archivedListing.ListingId, withdrawnListing.ListingId })
        {
            Assert.AreEqual(HttpStatusCode.OK, (await talia.Client.GetAsync(CX20PPageUrl(listingId))).StatusCode);
        }

        // Withdrawn, its program archived, never published, of another space, of nothing: not found, as the shelf leaves
        // them out.
        await N9c3AWithdrawnAsync(owner, withdrawn.TemplateId, withdrawnListing.Version);
        await Phase6ExecuteAsync("""UPDATE training."ProgramTemplates" SET "IsArchived" = true WHERE "Id" = @id""", ("id", archived.TemplateId));
        var neverPublished = Guid.NewGuid();
        await CX20PWithTriggersOffAsync(
            $"""
            INSERT INTO training."ProgramTemplates" ("Id", "TenantId", "Name", "CurrentVersionNumber", "IsArchived", "CreatedAtUtc", "UpdatedAtUtc")
            VALUES ('{neverPublished}', '{house.TenantId}', 'CX20P Never Published', 1, false, now(), now())
            """,
            N9c3SListingSql(house.TenantId, neverPublished, null, null, null, 2.5m, true));
        using var coach = CreateClient();
        var coachSpace = await RegisterCoachAsync(coach, "cx20p-gone-zeina@example.test", "Zeina Aoun", "CX20P Gone Gym");
        var coachSquat = await CreateExerciseAsync(coach, "CX20P Coach Squat", [], []);
        var coachProgram = await PublishProgramAsync(coach, N9c3SProgram("CX20P Coach Block", coachSquat.Id, [[0]], N9c3SDirectSet(1)));
        await CX20PWithTriggersOffAsync(N9c3SListingSql(coachSpace, coachProgram.TemplateId, null, null, null, 2.5m, true));
        var listingIds = await CX20PListingIdsAsync();
        var shelf = (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Select(item => item.ListingId).ToArray();
        foreach (var (what, listingId) in new[]
        {
            ("withdrawn", withdrawnListing.ListingId),
            ("archived", archivedListing.ListingId),
            ("never published", listingIds[neverPublished]),
            ("of another space", listingIds[coachProgram.TemplateId]),
            ("of nothing", Guid.NewGuid()),
        })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await talia.Client.GetAsync(CX20PPageUrl(listingId))).StatusCode, what);
            CollectionAssert.DoesNotContain(shelf, listingId, what);
        }

        // Training closed: the reason and nothing else; a listing not offered is still not found.
        await N9c1RelationshipAsync(owner, talia.ProfileId, "block");
        var closed = await CX20PJsonAsync(talia.Client, CX20PPageUrl(setup.PlainListing.ListingId));
        Assert.AreEqual(
            """{"isAllowed":false,"accessReason":"RelationshipBlocked","today":null,"weekStartsOn":null,"pass":null,"running":null,"finished":null,"startDaysOfferId":null,"program":null,"weekOne":[],"laterWeeks":null,"guideRule":null,"guideVersion":null,"tryDay":null}""",
            closed.GetRawText());
        Assert.AreEqual(HttpStatusCode.NotFound, (await talia.Client.GetAsync(CX20PPageUrl(withdrawnListing.ListingId))).StatusCode);
        await N9c1RelationshipAsync(owner, talia.ProfileId, "unblock");
        Assert.IsTrue((await CX20PPageAsync(talia.Client, setup.PlainListing.ListingId)).IsAllowed);
    }

    // ---------- 5. who reads it ----------

    [TestMethod]
    public async Task CX20a5OnlyTheHousesCurrentTraineeReadsAProgramsPageAndOnMaxItAnswersAsTheShelf()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20p-who");
        var house = max.House;
        var owner = house.Owner;
        var squat = await CreateExerciseAsync(owner, CX20PSquat, [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX20P Who", squat.Id, [[0, 2], [0, 2]], N9c3SDirectSet(1)));
        var listing = await N9c3SOfferAsync(owner, block.TemplateId);
        var dayA = (await CX11a2SessionsAsync(block.Id))[0];
        var url = CX20PPageUrl(listing.ListingId);
        const string taliaEmail = "cx20p-who-talia@example.test";
        using var talia = await N9a1TraineeAsync(house.TenantId, taliaEmail, "Talia", "Wexford", address: "10.20.9.41");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx20p-who-maya@example.test", "Maya", "Rahman", address: "10.20.9.42");
        await N9c5OnMaxAsync(max, maya);
        using var rita = CreateClient();
        await InviteAndAcceptAsync(owner, rita, "cx20p-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx20p-who-zeina@example.test", "Zeina Aoun", "CX20P Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx20p-who-karim@example.test", true);
        SetTenant(karim, outside);

        // A client the house invited, and a coach's client in their own space: as if nothing were there.
        Assert.AreEqual(HttpStatusCode.NotFound, (await rita.GetAsync(url)).StatusCode, "a client the house invited");
        Assert.AreEqual(HttpStatusCode.NotFound, (await karim.GetAsync(url)).StatusCode, "a coach's client");

        // The house's staff; someone signed out; the coach's client naming the house; the trainee naming another space.
        Assert.AreEqual(HttpStatusCode.Forbidden, (await owner.GetAsync(url)).StatusCode, "the owner");
        Assert.AreEqual(HttpStatusCode.Forbidden, (await house.Coach!.GetAsync(url)).StatusCode, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(url)).StatusCode, "signed out");
        SetTenant(karim, house.TenantId);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await karim.GetAsync(url)).StatusCode, "a coach's client naming the house");
        SetTenant(talia.Client, outside);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(url)).StatusCode, "the trainee naming another space");
        SetTenant(talia.Client, house.TenantId);

        // On Max: 200, as the shelf answers.
        Assert.AreEqual(HttpStatusCode.OK, (await maya.Client.GetAsync(url)).StatusCode);
        await CX20PAssertAsTheShelfAsync(maya.Client, listing.ListingId, "on Max");

        // Tried, she leaves: refused at the workspace. Back on a new profile the next house week (one sign-up a week),
        // her try is the old profile's.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, dayA));
        Assert.AreEqual((DateOnly?)today, (await CX20PPageAsync(talia.Client, listing.ListingId)).TryDay!.TriedOn);
        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(url)).StatusCode, "left");
        N9b1FSetHouseDay(today.AddDays(8));
        var again = await N9a1SignUpAsync(talia.Client, taliaEmail, "Talia", "Wexford");
        await AssertStatusAsync(again, HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<N9a1Answer>(again)).Joined);
        Assert.AreEqual(new HouseProgramTryView(dayA, "Week 1 day 0", null, null), (await CX20PPageAsync(talia.Client, listing.ListingId)).TryDay);
    }

    // ---------- 6. the cost ----------

    [TestMethod]
    public async Task CX20a5TheReadCostsTheSameWhateverTheWeekHoldsOrHowManyWeeks()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20p-cost");
        var owner = space.House.Owner;
        var lifts = new List<Guid>();
        for (var index = 0; index < 6; index++)
        {
            lifts.Add((await CreateExerciseAsync(owner, $"CX20P Cost Lift {index + 1}", [], [(await UploadJpegAsync(owner)).Id])).Id);
        }

        var row = await CreateExerciseAsync(owner, CX20PRow, [], []);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20p-cost-talia@example.test", "Talia", "Wexford", address: "10.20.9.51");
        await N9c1AskAndBookAsync(space, talia);
        foreach (var lift in lifts)
        {
            await N9c3STypeMaxAsync(talia.Client, lift, 100m);
        }

        // A workout of her own holds every lift, so last time has something to read.
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(
            talia.Client,
            (await N9b2ABuildAsync(talia.Client, [.. lifts.Select(lift => new N9b2ALift(lift, [new N9b2ADone(5, 60m)]))])).WorkoutExecutionId,
            (await N9b2ACarryOnAsync(talia.Client)).Version));

        async Task<(int All, int Page, int Try, int Moves)> CostAsync(string name, int weeks, int sessions)
        {
            var version = await PublishProgramAsync(owner, CX20PWideProgram(name, weeks, [.. lifts.Take(sessions)], row.Id));
            var listing = await N9c3SOfferAsync(owner, version.TemplateId);
            await CX20PPageAsync(talia.Client, listing.ListingId);
            RequiredTodayQueryCounter.Reset();
            var page = await CX20PPageAsync(talia.Client, listing.ListingId);
            Assert.AreEqual((sessions, weeks), (page.WeekOne.Count, page.Program!.Weeks), name);
            return (
                RequiredTodayQueryCounter.Count,
                RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.HouseProgramPageTag).Commands,
                RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.HouseProgramTryTag).Commands,
                RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.HouseSessionMovesTag).Commands);
        }

        var two = await CostAsync("CX20P Two Days", 4, 2);
        Assert.AreEqual((1, 2, 1), (two.Page, two.Try, two.Moves));
        Assert.AreEqual(two, await CostAsync("CX20P Six Days", 4, 6), "six sessions a week");
        Assert.AreEqual(two, await CostAsync("CX20P Twelve Weeks", 12, 2), "twelve weeks");
    }

    // ---------- helpers ----------

    private static string CX20PPageUrl(Guid listingId) => $"{N9c3SHouseProgramsUrl}/{listingId}";

    private static Task<HouseProgramPageView> CX20PPageAsync(HttpClient trainee, Guid listingId) =>
        ReadSliceAsync<HouseProgramPageView>(trainee, CX20PPageUrl(listingId));

    private static async Task<JsonElement> CX20PJsonAsync(HttpClient client, string url)
    {
        var response = await client.GetAsync(url);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<JsonElement>(response);
    }

    /// <summary>
    /// The page's `program` is the shelf's item for the listing, and its `pass`, `running`, `finished`,
    /// `startDaysOfferId` and `today` the shelf's, as the server wrote them.
    /// </summary>
    private static async Task CX20PAssertAsTheShelfAsync(HttpClient trainee, Guid listingId, string what)
    {
        var page = await CX20PJsonAsync(trainee, CX20PPageUrl(listingId));
        var shelf = await CX20PJsonAsync(trainee, N9c3SHouseProgramsUrl);
        Assert.AreEqual(
            shelf.GetProperty("programs").EnumerateArray().Single(item => item.GetProperty("listingId").GetGuid() == listingId).GetRawText(),
            page.GetProperty("program").GetRawText(),
            $"{what}: the program");
        foreach (var field in new[] { "pass", "running", "finished", "startDaysOfferId", "today" })
        {
            Assert.AreEqual(shelf.GetProperty(field).GetRawText(), page.GetProperty(field).GetRawText(), $"{what}: {field}");
        }
    }

    /// <summary>A program of one lift, each week one session of one set of 5 at that week's typed weight, in order.</summary>
    private static object CX47aLoadsProgram(string name, Guid exerciseId, decimal[] loads) => new
    {
        name,
        description = (string?)null,
        weeks = loads.Select((load, index) => new
        {
            label = $"Week {index + 1}",
            isPublished = true,
            sessions = new[]
            {
                new
                {
                    name = "Day A",
                    dayOffset = 0,
                    coachNotes = (string?)null,
                    exercises = new[] { CX11a2Lift(exerciseId, 1, null, CX11a2Set(1, 5, 5, load)) },
                },
            },
        }).ToArray(),
    };

    /// <summary>Finishes a workout of one's own of one set of 5 at the weight given.</summary>
    private static async Task CX20PFinishedOwnAsync(HttpClient trainee, Guid exerciseId, decimal load)
    {
        var built = await N9b2ABuildAsync(trainee, new N9b2ALift(exerciseId, [new N9b2ADone(5, load)]));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(trainee, built.WorkoutExecutionId, built.Version));
    }

    /// <summary>
    /// A program of <paramref name="weeks"/> weeks built to rise: Day A ("Go steady.") squats a warm-up of 40 kg × 8 then
    /// two sets of 5 at 70 % of the max plus 5 a week ("Keep your chest up."), and benches 40 kg plus 2.5 a week for 5;
    /// Day B, two days on, rows 30 kg for 10 twice and hip-thrusts 50 kg for 10, the same every week.
    /// </summary>
    private static object CX20PProgram(string name, int weeks, Guid squatId, Guid benchId, Guid rowId, Guid thrustId) => new
    {
        name,
        description = "For the team only: never read by trainees.",
        weeks = Enumerable.Range(0, weeks).Select(week => new
        {
            label = $"Week {week + 1}",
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
                            N9c3ASet(1, "Direct", 8, 8, direct: 40m, setType: "WarmUp"),
                            N9c3ASet(2, "PercentageWorkingMax", 5, 5, percentage: 70m + (week * 5)),
                            N9c3ASet(3, "PercentageWorkingMax", 5, 5, percentage: 70m + (week * 5))),
                        CX11a2Lift(benchId, 2, null, N9c3ASet(1, "Direct", 5, 5, direct: 40m + (week * 2.5m))),
                    },
                },
                new
                {
                    name = "Day B",
                    dayOffset = 2,
                    coachNotes = (string?)null,
                    exercises = new[]
                    {
                        CX11a2Lift(rowId, 1, null, N9c3ASet(1, "Direct", 10, 10, direct: 30m), N9c3ASet(2, "Direct", 10, 10, direct: 30m)),
                        CX11a2Lift(thrustId, 2, null, N9c3ASet(1, "Direct", 10, 10, direct: 50m)),
                    },
                },
            },
        }).ToArray(),
    };

    /// <summary>A program of <paramref name="weeks"/> weeks, one session a day for each lift given, each that lift by a share of its max and the row.</summary>
    private static object CX20PWideProgram(string name, int weeks, Guid[] lifts, Guid rowId) => new
    {
        name,
        description = (string?)null,
        weeks = Enumerable.Range(0, weeks).Select(week => new
        {
            label = $"Week {week + 1}",
            isPublished = true,
            sessions = lifts.Select((lift, index) => new
            {
                name = $"Day {(char)('A' + index)}",
                dayOffset = index,
                coachNotes = (string?)null,
                exercises = new[]
                {
                    CX11a2Lift(lift, 1, null, N9c3ASet(1, "PercentageWorkingMax", 5, 5, percentage: 70m)),
                    CX11a2Lift(rowId, 2, null, N9c3ASet(1, "Direct", 10, 10, direct: 30m)),
                },
            }).ToArray(),
        }).ToArray(),
    };

    /// <summary>Statements written past the triggers that keep each row in its place (session_replication_role, local).</summary>
    private async Task CX20PWithTriggersOffAsync(params string[] statements)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        foreach (var sql in statements.Prepend("SET LOCAL session_replication_role = replica"))
        {
            await using var command = new NpgsqlCommand(sql, connection, transaction);
            await command.ExecuteNonQueryAsync();
        }

        await transaction.CommitAsync();
    }

    /// <summary>Every listing's id by its program, in every space.</summary>
    private async Task<Dictionary<Guid, Guid>> CX20PListingIdsAsync()
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("""SELECT "TemplateId", "Id" FROM training."HouseProgramListings" """, connection);
        var ids = new Dictionary<Guid, Guid>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            ids[reader.GetGuid(0)] = reader.GetGuid(1);
        }

        return ids;
    }

    /// <summary>A trainee's workouts, programs, starts and maxes, counted together: what a read must never write.</summary>
    private Task<long> CX20PRowsOfAsync(Guid clientProfileId) => N9c1CountAsync(
        """
        SELECT (SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id)
             + (SELECT count(*) FROM training."Mesocycles" WHERE "ClientProfileId" = @id)
             + (SELECT count(*) FROM training."HouseProgramStarts" WHERE "ClientProfileId" = @id)
             + (SELECT count(*) FROM strength."MaxHistory" WHERE "ClientProfileId" = @id)
        """,
        clientProfileId);
}
