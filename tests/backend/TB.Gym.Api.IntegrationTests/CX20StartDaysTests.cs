using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a1, against PostgreSQL: the days a plan leaves to start a program (SUB-022, D2 and the
/// lead's calls L14 and L147 to L149), counted against the shortest Pro option on sale for the house's staff and for
/// every trainee; a run's next block opening after the newest start of the block before it (L150, T24b2's journey); and
/// a program whose every session is done read as finished, never running (E5, L151). Nothing is refused that was
/// allowed before. Every name is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20Squat = "CX20 Back Squat";

    // ---------- 1. the staff's list counts the days ----------

    [TestMethod]
    public async Task CX20a1TheStaffsListCountsTheDaysTheShortestProOptionOnSaleLeavesToStartAProgram()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20-staff");
        var owner = space.House.Owner;
        var fourWeeks = space.Plan.Offers.Single();
        var plan = await N9c1AddOptionAsync(owner, space.Plan.Id, 5, 60m);
        var fiveWeeks = plan.Offers.Single(offer => offer.DurationCount == 5);
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var block = await PublishProgramAsync(owner, CX20Program("CX20 Four Weeks", squat.Id, 4));
        var listing = await N9c3SOfferAsync(owner, block.TemplateId);

        // A four-week and a five-week option on sale, a four-week program: the four-week option leaves one day, the
        // plan's first, which is few. The offer's own answer says so.
        var counted = new CX20Counted(28, 1, true, fourWeeks.Id, N9c1PlanName, "4 weeks");
        Assert.AreEqual(counted, CX20CountedOf(listing));
        Assert.AreEqual(counted, CX20CountedOf(await CX20ListedAsync(owner, listing.ListingId)));

        // The four-week option no longer sold: the five-week one leaves eight days, a week to spare, which is not few.
        await N9c1OptionOffSaleAsync(owner, fourWeeks);
        Assert.AreEqual(
            new CX20Counted(35, 8, false, fiveWeeks.Id, N9c1PlanName, "5 weeks"),
            CX20CountedOf(await CX20ListedAsync(owner, listing.ListingId)));

        // No Pro option on sale: nothing to count, and nothing refused (the listing is still offered).
        await N9c1OptionOffSaleAsync(owner, (await CX20ProductAsync(owner, space.Plan.Id)).Offers.Single(offer => offer.Id == fiveWeeks.Id));
        var unsold = await CX20ListedAsync(owner, listing.ListingId);
        Assert.AreEqual(CX20Counted.None, CX20CountedOf(unsold));
        Assert.IsTrue(unsold.IsOffered);
    }

    [TestMethod]
    public async Task CX20a1AStartHereListingIsNotCountedAWithdrawnOneIsAndBothAnswersCarryTheDays()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20-marks");
        var owner = space.House.Owner;
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var starter = await PublishProgramAsync(owner, CX20Program("CX20 Starter", squat.Id, 2));
        var block = await PublishProgramAsync(owner, CX20Program("CX20 Three Weeks", squat.Id, 3));

        // Start here is followed with no plan (TRN-038): no days, never few.
        var starterListing = await CX19aOfferedAsync(owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        Assert.AreEqual(CX20Counted.None, CX20CountedOf(starterListing));

        // A three-week program under the four-week option: eight days. Withdrawn, it keeps them, so a sheet that offers
        // it again can warn; the withdraw's own answer carries them too.
        var offered = await N9c3SOfferAsync(owner, block.TemplateId);
        var counted = new CX20Counted(28, 8, false, space.OfferId, N9c1PlanName, "4 weeks");
        Assert.AreEqual(counted, CX20CountedOf(offered));
        var withdrawn = await N9c3AWithdrawnAsync(owner, block.TemplateId, offered.Version);
        Assert.AreEqual((false, counted), (withdrawn.IsOffered, CX20CountedOf(withdrawn)));
        Assert.AreEqual(counted, CX20CountedOf(await CX20ListedAsync(owner, offered.ListingId)));
        Assert.AreEqual(CX20Counted.None, CX20CountedOf(await CX20ListedAsync(owner, starterListing.ListingId)));
    }

    // ---------- 2. which options count ----------

    [TestMethod]
    public async Task CX20a1AnOptionCountsOnlyWhileATraineeCouldAskForItAndOnlyIfItHoldsTraining()
    {
        N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20-count");
        var owner = max.House.Owner;
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var twoWeeks = await PublishProgramAsync(owner, CX20Program("CX20 Two Weeks", squat.Id, 2));
        var fourWeeks = await PublishProgramAsync(owner, CX20Program("CX20 Four Weeks", squat.Id, 4));
        var twoListing = await N9c3SOfferAsync(owner, twoWeeks.TemplateId);
        var fourListing = await N9c3SOfferAsync(owner, fourWeeks.TemplateId);
        var pro = new CX20Counted(28, 15, false, max.Space.OfferId, N9c1PlanName, "4 weeks");
        Assert.AreEqual(pro, CX20CountedOf(await CX20ListedAsync(owner, twoListing.ListingId)));

        // None of these is counted, though each is shorter than Pro's four weeks: a Pro option without Training, Max's
        // while Max is open, a Pro option priced at nothing, a Pro option off sale, and the option of a Pro plan off sale.
        // A pack of sessions cannot carry Pro's tier at all (SUB-019), so it is refused before it could be counted.
        await CX20OptionAsync(owner, max.Space.Plan.Id, B4aOfferRequest(1, 9m, "USD", "Nutrition"));
        await CX20OptionAsync(owner, max.Max.Id, B4aOfferRequest(1, 30m, "USD", N9c5MaxFeatures));
        Assert.AreEqual(
            HttpStatusCode.BadRequest,
            (await CX20PlanResponseAsync(owner, "CX20 Pro Pack", B10bPackOffer(5, 7, 25m, "USD", "Training"), "SessionPack")).StatusCode);
        await CX20OptionAsync(owner, max.Space.Plan.Id, B4aOfferRequest(2, 0m, "USD", "Training"));
        var retired = await CX20OptionAsync(owner, max.Space.Plan.Id, B4aOfferRequest(3, 30m, "USD", "Training"));
        await N9c1OptionOffSaleAsync(owner, retired.Offers.Single(offer => offer.DurationCount == 3));
        await N9c1PlanOffSaleAsync(owner, await CX20PlanAsync(owner, "CX20 Retired Pass", B4aOfferRequest(1, 10m, "USD", "Training")));
        using var talia = await N9a1TraineeAsync(max.House.TenantId, "cx20-count-talia@example.test", "Talia", "Wexford");
        Assert.IsTrue(
            (await N9c1OwnAsync(talia.Client)).Plans.Any(item => item.Tier == HouseTier.Max && item.DurationCount == 1),
            "Max's one-week option is on sale to a trainee.");
        Assert.AreEqual(pro, CX20CountedOf(await CX20ListedAsync(owner, twoListing.ListingId)));
        Assert.AreEqual((Guid?)max.Space.OfferId, (await N9c3SHouseProgramsAsync(talia.Client)).StartDaysOfferId);

        // Two Pro plans with a four-week option: the cheaper counts, by its plan's name; at one price, the first name.
        var cheaper = await CX20PlanAsync(owner, "CX20 Zeta Pass", B4aOfferRequest(4, 20m, "USD", "Training", "Nutrition"));
        Assert.AreEqual(
            new CX20Counted(28, 15, false, cheaper.Offers.Single().Id, "CX20 Zeta Pass", "4 weeks"),
            CX20CountedOf(await CX20ListedAsync(owner, twoListing.ListingId)));
        var samePrice = await CX20PlanAsync(owner, "CX20 Alpha Pass", B4aOfferRequest(4, 20m, "USD", "Training"));
        Assert.AreEqual(
            new CX20Counted(28, 15, false, samePrice.Offers.Single().Id, "CX20 Alpha Pass", "4 weeks"),
            CX20CountedOf(await CX20ListedAsync(owner, twoListing.ListingId)));

        // An option sold in days counts its days: twenty days leave seven for two weeks (few) and none for four.
        var days = await CX20OptionAsync(owner, max.Space.Plan.Id, CX20DaysOffer(20, 35m));
        var twenty = days.Offers.Single(offer => offer is { DurationUnit: OfferDurationUnit.Day, DurationCount: 20 });
        Assert.AreEqual(
            new CX20Counted(20, 7, true, twenty.Id, N9c1PlanName, "20 days"),
            CX20CountedOf(await CX20ListedAsync(owner, twoListing.ListingId)));
        Assert.AreEqual(
            new CX20Counted(20, 0, true, twenty.Id, N9c1PlanName, "20 days"),
            CX20CountedOf(await CX20ListedAsync(owner, fourListing.ListingId)));
    }

    // ---------- 3. the trainee's read ----------

    [TestMethod]
    public async Task CX20a1EveryTraineeReadsTheDaysOnFreeProAndMaxAndNoneForAStartHereProgram()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20-read");
        var owner = max.House.Owner;
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var starter = await PublishProgramAsync(owner, CX20Program("CX20 Read Starter", squat.Id, 2));
        var three = await PublishProgramAsync(owner, CX20Program("CX20 Read Three", squat.Id, 3));
        var four = await PublishProgramAsync(owner, CX20Program("CX20 Read Four", squat.Id, 4));
        var starterListing = await CX19aOfferedAsync(owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var threeListing = await N9c3SOfferAsync(owner, three.TemplateId);
        var fourListing = await N9c3SOfferAsync(owner, four.TemplateId);
        using var free = await N9a1TraineeAsync(max.House.TenantId, "cx20-read-free@example.test", "Talia", "Wexford", address: "10.20.1.1");
        using var onPro = await N9a1TraineeAsync(max.House.TenantId, "cx20-read-pro@example.test", "Nour", "Khoury", address: "10.20.1.2");
        using var onMax = await N9a1TraineeAsync(max.House.TenantId, "cx20-read-max@example.test", "Omar", "Aziz", address: "10.20.1.3");
        await N9c1AskAndBookAsync(max.Space, onPro);
        await N9c5OnMaxAsync(max, onMax);

        // The same option and the same days for everyone: Free's card says them before paying, Pro keeps its last day.
        foreach (var (who, trainee) in new[] { ("Free", free), ("Pro", onPro), ("Max", onMax) })
        {
            var read = await N9c3SHouseProgramsAsync(trainee.Client);
            Assert.AreEqual((Guid?)max.Space.OfferId, read.StartDaysOfferId, who);
            Assert.AreEqual(
                "start-here:null three:8 four:1",
                CX20StartDays(read, starterListing.ListingId, threeListing.ListingId, fourListing.ListingId),
                who);
        }

        var proRead = await N9c3SHouseProgramsAsync(onPro.Client);
        Assert.AreEqual(
            ((DateOnly?)today.AddDays(7), (DateOnly?)today),
            (proRead.Programs.Single(item => item.ListingId == threeListing.ListingId).LastStartDay,
             proRead.Programs.Single(item => item.ListingId == fourListing.ListingId).LastStartDay));

        // No Pro option on sale: no option and no days, and nothing else of the read changes.
        await N9c1OptionOffSaleAsync(owner, max.Space.Plan.Offers.Single());
        var unsold = await N9c3SHouseProgramsAsync(free.Client);
        Assert.AreEqual(
            ((Guid?)null, "start-here:null three:null four:null"),
            (unsold.StartDaysOfferId, CX20StartDays(unsold, starterListing.ListingId, threeListing.ListingId, fourListing.ListingId)));
    }

    [TestMethod]
    public async Task CX20a1TheShortestOptionIsReadOnceHoweverManyProgramsAreShown()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20-cost");
        var owner = space.House.Owner;
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20-cost-talia@example.test", "Talia", "Wexford");
        await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, CX20Program("CX20 Cost 1", squat.Id, 1))).TemplateId);

        async Task<(int Staff, int Trainee)> ReadsAsync()
        {
            RequiredTodayQueryCounter.Reset();
            await N9c3AListingsAsync(owner);
            var staff = RequiredTodayQueryCounter.ReadsTagged(HouseProgramPlans.ShortestOnSaleTag).Commands;
            RequiredTodayQueryCounter.Reset();
            await N9c3SHouseProgramsAsync(talia.Client);
            return (staff, RequiredTodayQueryCounter.ReadsTagged(HouseProgramPlans.ShortestOnSaleTag).Commands);
        }

        Assert.AreEqual((1, 1), await ReadsAsync(), "One program.");
        for (var number = 2; number <= 4; number++)
        {
            await N9c3SOfferAsync(owner, (await PublishProgramAsync(owner, CX20Program($"CX20 Cost {number}", squat.Id, number))).TemplateId);
        }

        Assert.AreEqual((1, 1), await ReadsAsync(), "Four programs.");
        Assert.HasCount(4, (await N9c3SHouseProgramsAsync(talia.Client)).Programs);
    }

    // ---------- 4. a run's next block, after a cancelled plan (T24b2's journey) ----------

    [TestMethod]
    public async Task CX20a1BlockOneStartedAgainUnderANewPlanHoldsBlockTwoUntilTheNewRunEnds()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20-run");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20-run-talia@example.test", "Talia", "Wexford");
        var firstPlan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var one = await PublishProgramAsync(owner, CX20Program("CX20 Base One", squat.Id, 2));
        var two = await PublishProgramAsync(owner, CX20Program("CX20 Base Two", squat.Id, 1));
        var blockOne = await N9c3SOfferAsync(owner, one.TemplateId, "CX20 Base", 1);
        var blockTwo = await N9c3SOfferAsync(owner, two.TemplateId, "CX20 Base", 2);
        var first = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, blockOne.ListingId));
        Assert.AreEqual(today.AddDays(14), first.EndDateExclusive);

        // Day 3: the staff cancel Pro mid-block and the trainee buys it again. Block 1 counts as ended that day, so
        // block 2 is open, the cancelled block holding nothing.
        N9b1FSetHouseDay(today.AddDays(3));
        await N9c3SStatusAsync(owner, talia.ProfileId, firstPlan, "cancel");
        await N9c1AskAndBookAsync(space, talia);
        Assert.AreEqual((true, (string?)null, (DateOnly?)null), N9c3SVerdict(await N9c3SHouseProgramsAsync(talia.Client), blockTwo.ListingId));

        // Block 1 started again under the new plan: the newest start decides, so block 2 waits for the new run's end and
        // says so, where the earliest end (the cancel day) read it open and refused it as a second program at once.
        var again = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, blockOne.ListingId));
        Assert.AreEqual((today.AddDays(3), today.AddDays(17)), (again.StartDate, again.EndDateExclusive));
        var read = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual((Guid?)again.ProgramId, read.Running?.ProgramId);
        Assert.AreEqual(
            (false, (string?)HouseProgramCodes.BlockNotOpen, (DateOnly?)today.AddDays(17)),
            N9c3SVerdict(read, blockTwo.ListingId));
        Assert.AreEqual(
            (HouseProgramCodes.BlockNotOpen,
             $"Block 2 of CX20 Base opens on {HouseProgramRules.Day(today.AddDays(17))}, once block 1 has ended."),
            await A7ConflictAsync(await N9c3SStartAsync(talia.Client, read.Programs.Single(item => item.ListingId == blockTwo.ListingId))));

        // On the new run's end block 2 starts, after it.
        N9b1FSetHouseDay(today.AddDays(17));
        var next = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, blockTwo.ListingId));
        Assert.AreEqual((today.AddDays(17), today.AddDays(24)), (next.StartDate, next.EndDateExclusive));
        Assert.AreEqual(3L, await N9c3SStartsOfAsync(talia.ProfileId));
    }

    // ---------- 5. a program finished before its last day ----------

    [TestMethod]
    public async Task CX20a1AProgramFinishedBeforeItsLastDayIsReadAsFinishedNeverRunningAndStartSaysSo()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20-done");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20-done-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, CX20Squat, [], []);
        var once = await PublishProgramAsync(owner, N9c3SProgram("CX20 One Session", squat.Id, [[0]], N9c3SDirectSet(1)));
        var other = await PublishProgramAsync(owner, CX20Program("CX20 Next Program", squat.Id, 1));
        var onceListing = await N9c3SOfferAsync(owner, once.TemplateId);
        var otherListing = await N9c3SOfferAsync(owner, other.TemplateId);
        var started = await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, onceListing.ListingId));

        // While its one session waits, the program runs.
        var running = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(
            (new HouseProgramRunningView(started.ProgramId, "CX20 One Session", today, today.AddDays(7), ListingId: onceListing.ListingId),
                (HouseProgramFinishedView?)null),
            (CX20SUnversioned(running.Running), running.Finished));
        Assert.AreEqual(
            (HouseProgramCodes.Overlap,
             $"\"CX20 One Session\" runs until {HouseProgramRules.Day(today.AddDays(6))}. One program at a time: this one can start from {HouseProgramRules.Day(today.AddDays(7))}."),
            await A7ConflictAsync(await N9c3SStartAsync(talia.Client, running.Programs.Single(item => item.ListingId == otherListing.ListingId))));

        // Its one session done on day 0: finished, never running, still holding its days (TRN-013).
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var saved = await A3LogAsync(talia.Client, workout.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 40m, null, workout.Version);
        await A3FinishAsync(talia.Client, workout.Id, saved.ExecutionVersion);
        var finished = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(
            ((HouseProgramRunningView?)null, new HouseProgramFinishedView(started.ProgramId, "CX20 One Session", today.AddDays(7))),
            (finished.Running, finished.Finished));
        Assert.AreEqual(
            (false, (string?)HouseProgramCodes.Overlap, (DateOnly?)today.AddDays(7)),
            N9c3SVerdict(finished, otherListing.ListingId));
        Assert.AreEqual(
            (HouseProgramCodes.Overlap,
             $"You finished \"CX20 One Session\", and it keeps its days until {HouseProgramRules.Day(today.AddDays(6))}. One program at a time: this one can start from {HouseProgramRules.Day(today.AddDays(7))}."),
            await A7ConflictAsync(await N9c3SStartAsync(talia.Client, finished.Programs.Single(item => item.ListingId == otherListing.ListingId))));
        Assert.AreEqual(1L, await N9c3SStartsOfAsync(talia.ProfileId), "Nothing was started.");

        // The day after its last day: neither, and the next program starts.
        N9b1FSetHouseDay(today.AddDays(7));
        var after = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(((HouseProgramRunningView?)null, (HouseProgramFinishedView?)null), (after.Running, after.Finished));
        Assert.AreEqual((true, (string?)null, (DateOnly?)null), N9c3SVerdict(after, otherListing.ListingId));
        await N9c3SStartedAsync(talia.Client, after.Programs.Single(item => item.ListingId == otherListing.ListingId));
    }

    // ---------- helpers ----------

    /// <summary>A published-ready program of <paramref name="weeks"/> weeks, one typed 40 kg set of 5 on day 0 of each week.</summary>
    private static object CX20Program(string name, Guid exerciseId, int weeks) =>
        N9c3SProgram(name, exerciseId, [.. Enumerable.Range(0, weeks).Select(_ => CX20DayZero)], N9c3SDirectSet(1));

    /// <summary>A week's one session, on its first day.</summary>
    private static readonly int[] CX20DayZero = [0];

    /// <summary>The listing as the staff's list reads it now.</summary>
    private static async Task<HouseProgramListingView> CX20ListedAsync(HttpClient staff, Guid listingId) =>
        (await N9c3AListingsAsync(staff)).Single(item => item.ListingId == listingId);

    private static async Task<CoachingProductView> CX20ProductAsync(HttpClient staff, Guid productId) =>
        (await ReadSliceAsync<ProductCatalog>(staff, A7ProductsUrl)).Products.Single(item => item.Id == productId);

    /// <summary>Adds a price option to a plan for sale, as the plan editor does; the plan as it is then.</summary>
    private static async Task<CoachingProductView> CX20OptionAsync(HttpClient staff, Guid productId, object offer)
    {
        await RefreshCsrfAsync(staff);
        var response = await staff.PostAsJsonAsync($"{A7ProductsUrl}/{productId}/offers", offer);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<CoachingProductView>(response);
    }

    /// <summary>A Pro plan for sale with this one option.</summary>
    private static async Task<CoachingProductView> CX20PlanAsync(HttpClient staff, string name, object offer)
    {
        var response = await CX20PlanResponseAsync(staff, name, offer, "CoachingPlan");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<CoachingProductView>(response);
    }

    /// <summary>The staff ask for a Pro plan of this kind with this one option; the answer.</summary>
    private static async Task<HttpResponseMessage> CX20PlanResponseAsync(HttpClient staff, string name, object offer, string kind)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync(
            A7ProductsUrl,
            new { name, description = (string?)null, kind, initialOffer = offer, houseTier = "ProPlus" });
    }

    /// <summary>A Training option sold in days.</summary>
    private static object CX20DaysOffer(int days, decimal price) => new
    {
        label = $"{days} days",
        durationCount = days,
        durationUnit = "Day",
        priceAmount = price,
        priceCurrency = "USD",
        features = new[] { new { feature = "Training", allowsConcurrentCoverage = false } },
    };

    /// <summary>"start-here:null three:8 four:1": each program's days, in the order given.</summary>
    private static string CX20StartDays(HouseProgramsView read, Guid starter, Guid three, Guid four)
    {
        string Of(Guid listingId) =>
            read.Programs.Single(item => item.ListingId == listingId).StartDays?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "null";
        return $"start-here:{Of(starter)} three:{Of(three)} four:{Of(four)}";
    }

    private static CX20Counted CX20CountedOf(HouseProgramListingView listing) =>
        new(
            listing.ShortestPassDays,
            listing.StartDays,
            listing.StartsTight,
            listing.ShortestPassOfferId,
            listing.ShortestPassPlanName,
            listing.ShortestPassLabel);

    /// <summary>What the staff's list says of the days a plan leaves to start a listing.</summary>
    private sealed record CX20Counted(int? Days, int? StartDays, bool Tight, Guid? OfferId, string? PlanName, string? Label)
    {
        public static CX20Counted None { get; } = new(null, null, false, null, null, null);
    }
}
