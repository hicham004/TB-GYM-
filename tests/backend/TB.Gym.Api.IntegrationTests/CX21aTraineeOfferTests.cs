using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX21a, TB Gym's offers from the log (TRN-047 to TRN-049), against PostgreSQL: Pro on while a
/// Pro plan grants and no program holds days; the program after the starter from its last week, never on the day it is
/// finished; a stalled lift (`LiftStall` 1.0) logged through the API, with the same tagged reads for three workouts and
/// for forty; "Not interested" kept as one row a day, holding a plan, a program, or 28 house days of Free's offers; and
/// only the house's own trainee reaching either route, with nothing written to a notice, the outbox or the mail and no
/// name or amount in the log. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX21aOffersUrl = "/api/training/me/offers";

    private const string CX21aGymBase = "CX21a Gym Base";

    private const string CX21aAnywhere = "CX21a Anywhere";

    /// <summary>The read's tagged commands with the answers read once and none of the stall's reads.</summary>
    private static readonly int[] CX21aTheAnswersAlone = [1, 0, 0, 0, 0];

    // ---------- 1. Pro on ----------

    [TestMethod]
    public async Task CX21aProOnStandsUnderAProPlanWhileNoProgramHoldsDaysAndNotOnceThePlanIsCancelled()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-pro");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-pro-talia@example.test", "Talia", "Wexford", address: "198.51.100.101");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx21a-pro-jad@example.test", "Jad", "Saliba", address: "198.51.100.102");

        // On Free with nothing logged: the rule's name and version, and no offer.
        var free = await CX21aReadAsync(talia.Client);
        Assert.AreEqual(
            (true, today, TraineeOfferRule.Key, TraineeOfferRule.Version, (TraineeOfferView?)null),
            (free.IsAllowed, free.Today, free.Rule, free.RuleVersion, free.Offer));

        // Booked on Pro with no program: Pro on, naming the plan and its last day.
        foreach (var trainee in new[] { talia, jad })
        {
            await N9c1AskAndBookAsync(house.Space, trainee);
            var pass = (await N9c3AReadAsync(trainee.Client)).Pass!;
            var offer = (await CX21aReadAsync(trainee.Client)).Offer!;
            Assert.AreEqual(
                (TraineeOfferKind.ProOn, pass.EnrollmentId, (TraineeProOnOfferView?)new TraineeProOnOfferView(pass.EndDateExclusive.AddDays(-1))),
                (offer.Kind, offer.SubjectId, offer.ProOn));
            Assert.IsNull(offer.AfterStarter);
            Assert.IsNull(offer.Stall);
        }

        // A program started today, and one whose first session is still to come (on the weekdays of tomorrow and three days
        // on): nothing.
        await N9c3AStartedAsync(talia.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "A program started.");
        await CX14aChooseDaysAsync(jad.Client, today.AddDays(1), today.AddDays(3));
        await N9c3AStartedAsync(jad.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        var upcoming = await ReadSliceAsync<ClientTrainingUpcomingView>(jad.Client, "/api/training/me/upcoming");
        Assert.AreEqual((DateOnly?)today.AddDays(1), upcoming.NextSession?.Date, "The first session is tomorrow.");
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "A program to come.");

        // The plan cancelled: no plan grants, so nothing.
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx21a-pro-nour@example.test", "Nour", "Khoury", address: "198.51.100.103");
        var plan = (await N9c1AskAndBookAsync(house.Space, nour)).Outcome!.EnrollmentId!.Value;
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.ProOn, (await CX21aReadAsync(nour.Client)).Offer?.Kind);
        await N9c3SStatusAsync(house.Owner, nour.ProfileId, plan, "cancel");
        Assert.IsNull((await CX21aReadAsync(nour.Client)).Offer, "The plan cancelled.");
    }

    // ---------- 2. the program after the starter ----------

    [TestMethod]
    public async Task CX21aTheProgramAfterTheStarterIsOfferedFromItsLastWeekAndNeverOnTheDayItIsFinished()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-after");
        var house = setup.House;
        await CX11a3WeekEndsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-after-talia@example.test", "Talia", "Wexford", address: "198.51.100.111");
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());

        // Week 1, before and after its two sessions: nothing.
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Week 1.");
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[0]));
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[1]));
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Week 1, both sessions done.");

        // The first day of its last week: the program after it, with its weeks, days a week and level.
        N9b1FSetHouseDay(today.AddDays(1));
        var expected = new TraineeAfterStarterOfferView(false, setup.PlainListing.ListingId, CX11a2Plain, 2, 2, HouseProgramLevel.NewToTheGym);
        var offer = (await CX21aReadAsync(talia.Client)).Offer!;
        Assert.AreEqual(
            (TraineeOfferKind.AfterStarter, setup.PlainListing.ListingId, (TraineeAfterStarterOfferView?)expected),
            (offer.Kind, offer.SubjectId, offer.AfterStarter));
        Assert.IsNull(offer.ProOn);
        Assert.IsNull(offer.Stall);

        // The day of its last session: nothing. The day after: the same offer, the starter finished, though the day read
        // holds no starter.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[2]));
        Assert.AreEqual(expected, (await CX21aReadAsync(talia.Client)).Offer?.AfterStarter, "Its last week, one session left.");
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[3]));
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "The day it was finished.");
        N9b1FSetHouseDay(today.AddDays(2));
        Assert.AreEqual(expected with { StarterFinished = true }, (await CX21aReadAsync(talia.Client)).Offer?.AfterStarter);
        Assert.IsNull((await CX14aDayAsync(talia.Client)).Starter);

        // With no paid program offered: nothing; offered again, the offer is back.
        var listing = (await N9c3AListingsAsync(house.Owner)).Single(item => item.ListingId == setup.PlainListing.ListingId);
        var withdrawn = await N9c3AWithdrawnAsync(house.Owner, setup.Plain.TemplateId, listing.Version);
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "No paid program offered.");
        await CX19aOfferedAsync(house.Owner, setup.Plain.TemplateId, level: "NewToTheGym", place: "Gym", version: withdrawn.Version);
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.AfterStarter, (await CX21aReadAsync(talia.Client)).Offer?.Kind);

        // Followed again: nothing; stopped: nothing (no stall in two workouts of the row).
        var again = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today.AddDays(2), Guid.NewGuid());
        Assert.AreNotEqual(follow.FollowId, again.FollowId);
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Followed again.");
        await CX11aStoppedAsync(talia.Client, again.FollowId, again.Version);
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Stopped.");
    }

    [TestMethod]
    public async Task CX21aAStarterOfOneWeekIsOfferedAfterItsFirstFinishAndTheHomeStarterNeverGetsAGymProgram()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx21a-place", withCoach: true);
        var owner = house.Owner;
        var gymStarter = await PublishProgramAsync(owner, CX11a2Program("CX21a Gym Starter", 1, house.SquatId, house.RowId));
        var homeStarter = await PublishProgramAsync(owner, CX11a2Program("CX21a Home Starter", 1, house.SquatId, house.RowId));
        var gymBase = await PublishProgramAsync(owner, N9c3ADirectProgram(CX21aGymBase, 3, house.RowId));
        var gymStarterListing = await CX19aOfferedAsync(owner, gymStarter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var homeStarterListing = await CX19aOfferedAsync(owner, homeStarter.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true);
        var gymBaseListing = await CX19aOfferedAsync(owner, gymBase.TemplateId, level: "UsedABarbell", place: "Gym", order: 1);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-place-talia@example.test", "Talia", "Wexford", address: "198.51.100.121");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx21a-place-jad@example.test", "Jad", "Saliba", address: "198.51.100.122");
        var gymSessions = await CX11a2SessionsAsync(gymStarter.Id);
        var homeSessions = await CX11a2SessionsAsync(homeStarter.Id);
        await CX11aFollowedAsync(talia.Client, gymStarterListing.ListingId, gymStarter.Id, today, Guid.NewGuid());
        await CX11aFollowedAsync(jad.Client, homeStarterListing.ListingId, homeStarter.Id, today, Guid.NewGuid());

        // One week: nothing before its first finish; after Day A, the gym's program for the gym's starter.
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Before the first finish.");
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, gymSessions[0]));
        Assert.AreEqual(
            new TraineeAfterStarterOfferView(false, gymBaseListing.ListingId, CX21aGymBase, 3, 1, HouseProgramLevel.UsedABarbell),
            (await CX21aReadAsync(talia.Client)).Offer?.AfterStarter);

        // The home starter's follower is never offered the gym's program, after Day A or once finished.
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, homeSessions[0]));
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "Home, after Day A.");

        // A program with no place is given to both, in the shelf's order after the gym's.
        var anywhere = await PublishProgramAsync(owner, N9c3ADirectProgram(CX21aAnywhere, 2, house.RowId));
        var anywhereListing = await CX19aOfferedAsync(owner, anywhere.TemplateId, level: "NewToTheGym", order: 2);
        Assert.AreEqual(anywhereListing.ListingId, (await CX21aReadAsync(jad.Client)).Offer?.AfterStarter?.ListingId);
        Assert.AreEqual(gymBaseListing.ListingId, (await CX21aReadAsync(talia.Client)).Offer?.AfterStarter?.ListingId);

        // Jad finishes today: nothing today, the program with no place tomorrow.
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, homeSessions[1]));
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "Home, finished today.");
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.AreEqual(
            new TraineeAfterStarterOfferView(true, anywhereListing.ListingId, CX21aAnywhere, 2, 1, HouseProgramLevel.NewToTheGym),
            (await CX21aReadAsync(jad.Client)).Offer?.AfterStarter);
    }

    // ---------- 3. the stall, logged through the API ----------

    [TestMethod]
    public async Task CX21aFourWorkoutsWithTheSameTopSetReadAStallThatAPrEndsAndItsRemovalBringsBack()
    {
        var dayZero = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-stall");
        var house = setup.House;
        await N9a1SettingAsync(house.House.Admin, T11aSetting, "7");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-stall-talia@example.test", "Talia", "Wexford", address: "198.51.100.131");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx21a-stall-jad@example.test", "Jad", "Saliba", address: "198.51.100.132");
        var press = (await T11aAddedAsync(jad.Client, "CX21a Floor Press", "Strength")).ExerciseId;

        // 65 kg × 6 starts the line, then three ties; Jad lifts an exercise of their own the same way.
        for (var day = 1; day <= 4; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
            await T12aFinishedOwnAsync(jad.Client, (press, [(8, 40m)]));
        }

        var stall = new TraineeStallOfferView(house.SquatId, N9c3ASquat, 6, 65m, TrainingLoadUnit.Kilogram, LiftStall.Key, LiftStall.Version);
        var read = await CX21aReadAsync(talia.Client);
        Assert.AreEqual(
            (true, dayZero.AddDays(4), TraineeOfferKind.Stall, house.SquatId, (TraineeStallOfferView?)stall),
            (read.IsAllowed, read.Today, read.Offer?.Kind, read.Offer?.SubjectId, read.Offer?.Stall));
        Assert.IsNull(read.Offer!.ProOn);
        Assert.IsNull(read.Offer.AfterStarter);
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "An exercise of one's own never reads.");

        // A PR in the newest workout ends it; removing that workout brings it back.
        N9b1FSetHouseDay(dayZero.AddDays(5));
        await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 67.5m)]));
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "A PR.");
        var newest = await CX21aNewestWorkoutAsync(talia.Client);
        await AssertStatusAsync(await T9bRemoveAsync(talia.Client, newest, (await T9bReadAsync(talia.Client, newest)).Own!.Version), HttpStatusCode.NoContent);
        Assert.AreEqual(stall, (await CX21aReadAsync(talia.Client)).Offer?.Stall);

        // With no paid program offered: nothing; offered again, back.
        var listing = (await N9c3AListingsAsync(house.Owner)).Single(item => item.ListingId == setup.PlainListing.ListingId);
        var withdrawn = await N9c3AWithdrawnAsync(house.Owner, setup.Plain.TemplateId, listing.Version);
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "No paid program offered.");
        await CX19aOfferedAsync(house.Owner, setup.Plain.TemplateId, level: "NewToTheGym", place: "Gym", version: withdrawn.Version);
        Assert.AreEqual(stall, (await CX21aReadAsync(talia.Client)).Offer?.Stall);

        // Mid-starter: nothing; stopped, back.
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, dayZero.AddDays(5), Guid.NewGuid());
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "Mid-starter.");
        await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        Assert.AreEqual(stall, (await CX21aReadAsync(talia.Client)).Offer?.Stall);

        // Under Pro: Pro on, never the stall.
        await N9c1AskAndBookAsync(house.Space, talia);
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.ProOn, (await CX21aReadAsync(talia.Client)).Offer?.Kind);
    }

    [TestMethod]
    public async Task CX21aTheStallCostsTheSameTaggedCommandsForThreeWorkoutsAndForFortyAndNoneOnProQuietOrMidStarter()
    {
        var dayZero = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-cost");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-cost-talia@example.test", "Talia", "Wexford", address: "198.51.100.141");
        var tags = new[]
        {
            TrainingApplicationService.OfferAnswersTag,
            TrainingApplicationService.OfferStallWorkoutsTag,
            TrainingApplicationService.OfferStallLiftsTag,
            WorkoutRecordsReader.EarlierBestTag,
            WorkoutRecordsReader.RecentSetsTag,
        };

        async Task<int[]> CommandsAsync()
        {
            RequiredTodayQueryCounter.Reset();
            await CX21aReadAsync(talia.Client);
            return [RequiredTodayQueryCounter.Count, .. tags.Select(tag => RequiredTodayQueryCounter.ReadsTagged(tag).Commands)];
        }

        var reads = new Dictionary<int, int[]>();
        for (var day = 1; day <= 40; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
            if (day is 3 or 40)
            {
                reads[day] = await CommandsAsync();
            }
        }

        Console.WriteLine($"CX21a stall read: after 3: [{string.Join(", ", reads[3])}]; after 40: [{string.Join(", ", reads[40])}]");
        Assert.AreEqual((1, 1), (reads[3][1], reads[3][3]), "The answers and the lifts, once each.");
        Assert.IsGreaterThan(0, reads[3][2], "The ten workouts are read.");
        CollectionAssert.AreEqual(reads[3], reads[40], "Thirty-seven more workouts must not add a command.");
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.Stall, (await CX21aReadAsync(talia.Client)).Offer?.Kind);

        // Mid-starter, in the quiet time and on Pro: none of the stall's reads.
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, dayZero.AddDays(40), Guid.NewGuid());
        CollectionAssert.AreEqual(CX21aTheAnswersAlone, (await CommandsAsync())[1..], "Mid-starter.");
        await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        CollectionAssert.AreEqual(CX21aTheAnswersAlone, (await CommandsAsync())[1..], "In the quiet time.");
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.StarterDayFollowTag).Commands, "The answers alone.");
        await N9c1AskAndBookAsync(house.Space, talia);
        CollectionAssert.AreEqual(CX21aTheAnswersAlone, (await CommandsAsync())[1..], "On Pro.");
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.StarterDayFollowTag).Commands, "Nothing of the starter on Pro.");
    }

    // ---------- 4. "Not interested" ----------

    [TestMethod]
    public async Task CX21aNotInterestedHoldsThePlanTheProgramOrTwentyEightDaysAndIsOneRowADay()
    {
        var dayZero = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-no");
        var house = setup.House;
        await CX11a3WeekEndsTodayAsync(house.TenantId, dayZero);
        await N9a1SettingAsync(house.House.Admin, T11aSetting, "7");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-no-talia@example.test", "Talia", "Wexford", address: "198.51.100.151");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx21a-no-jad@example.test", "Jad", "Saliba", address: "198.51.100.152");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx21a-no-nour@example.test", "Nour", "Khoury", address: "198.51.100.153");
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);

        // Pro on, answered: away under that plan, the next day too.
        var planA = (await N9c1AskAndBookAsync(house.Space, nour)).Outcome!.EnrollmentId!.Value;
        Assert.AreEqual(planA, (await CX21aReadAsync(nour.Client)).Offer?.SubjectId);
        await CX21aDeclinedAsync(nour.Client, "ProOn", planA);
        Assert.IsNull((await CX21aReadAsync(nour.Client)).Offer, "Pro on, answered.");

        // Jad's starter, week 1 done today: its program is offered tomorrow and answered, the kind read ignoring case.
        await CX11aFollowedAsync(jad.Client, setup.StarterListing.ListingId, setup.Starter.Id, dayZero, Guid.NewGuid());
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, sessions[0]));
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, sessions[1]));
        N9b1FSetHouseDay(dayZero.AddDays(1));
        Assert.IsNull((await CX21aReadAsync(nour.Client)).Offer, "Pro on, the day after it was answered.");
        Assert.AreEqual(setup.PlainListing.ListingId, (await CX21aReadAsync(jad.Client)).Offer?.AfterStarter?.ListingId);
        await CX21aDeclinedAsync(jad.Client, "afterstarter", setup.PlainListing.ListingId);
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "The program after the starter, answered.");

        // Talia's stall, answered twice the same day and twice at once: one row, every answer 204.
        for (var day = 1; day <= 4; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
        }

        Assert.AreEqual(house.SquatId, (await CX21aReadAsync(talia.Client)).Offer?.Stall?.ExerciseId);
        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        await CX21aDeclinedAsync(talia.Client, "STALL", house.SquatId);
        Assert.AreEqual(1L, await CX21aAnswersOfAsync(talia.ProfileId));
        await RefreshCsrfAsync(talia.Client);
        var atOnce = await Task.WhenAll(
            talia.Client.PutAsync(CX21aDeclineUrl("Stall", house.SquatId), null),
            talia.Client.PutAsync(CX21aDeclineUrl("Stall", house.SquatId), null));
        foreach (var answer in atOnce)
        {
            await AssertStatusAsync(answer, HttpStatusCode.NoContent);
        }

        Assert.AreEqual(1L, await CX21aAnswersOfAsync(talia.ProfileId));
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "The stall, answered.");

        // Pro on comes back under a new plan.
        await N9c3SStatusAsync(house.Owner, nour.ProfileId, planA, "cancel");
        var planB = (await N9c1AskAndBookAsync(house.Space, nour)).Outcome!.EnrollmentId!.Value;
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.ProOn, (await CX21aReadAsync(nour.Client)).Offer?.Kind);
        Assert.AreEqual(planB, (await CX21aReadAsync(nour.Client)).Offer?.SubjectId);

        // The next day the same answer is a second row.
        var answeredLast = dayZero.AddDays(5);
        N9b1FSetHouseDay(answeredLast);
        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        Assert.AreEqual(2L, await CX21aAnswersOfAsync(talia.ProfileId));

        // A subject that is not Talia's, an unknown kind: 404 and no row.
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx21a-no-zeina@example.test", "Zeina Aoun", "CX21a Outside Gym");
        var outsideExercise = (await CreateExerciseAsync(coach, "CX21a Outside Press", [], [])).Id;
        var ownExercise = (await T11aAddedAsync(jad.Client, "CX21a Jad Press", "Strength")).ExerciseId;
        foreach (var (kind, subjectId, what) in new[]
        {
            ("ProOn", planB, "another trainee's Pro plan"),
            ("Stall", outsideExercise, "a coach's space's exercise"),
            ("Stall", ownExercise, "another trainee's own exercise"),
            ("ProOn", Guid.NewGuid(), "a random plan"),
            ("AfterStarter", Guid.NewGuid(), "a random listing"),
            ("Stall", Guid.NewGuid(), "a random exercise"),
            ("Bogus", house.SquatId, "an unknown kind"),
            ("3", house.SquatId, "a kind by number"),
        })
        {
            await AssertStatusAsync(await CX21aDeclineAsync(talia.Client, kind, subjectId), HttpStatusCode.NotFound);
            Assert.AreEqual(2L, await CX21aAnswersOfAsync(talia.ProfileId), what);
        }

        // Twenty-eight house days from the last answer nothing is offered on Free; on the 29th the stall is back. The
        // program answered is never named again.
        N9b1FSetHouseDay(answeredLast.AddDays(TraineeOfferRule.QuietDays - 1));
        Assert.IsNull((await CX21aReadAsync(talia.Client)).Offer, "The quiet time's last day.");
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "Its last week, the program answered.");
        N9b1FSetHouseDay(answeredLast.AddDays(TraineeOfferRule.QuietDays));
        Assert.AreEqual(house.SquatId, (await CX21aReadAsync(talia.Client)).Offer?.Stall?.ExerciseId);
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, sessions[2]));
        await CX11a2DoneAsync(jad.Client, await CX11a2StartedAsync(jad.Client, sessions[3]));
        N9b1FSetHouseDay(answeredLast.AddDays(TraineeOfferRule.QuietDays + 1));
        Assert.IsNull((await CX21aReadAsync(jad.Client)).Offer, "Finished, the program answered.");

        // Nothing leaks: reads and answers write no notice, outbox row or mail request, and log no name or amount.
        var rows = await CX21aMessageRowsAsync();
        var mark = RequiredEveryLogLine.Text.Length;
        foreach (var trainee in new[] { talia, jad, nour })
        {
            await CX21aReadAsync(trainee.Client);
        }

        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        await CX21aDeclinedAsync(jad.Client, "AfterStarter", setup.PlainListing.ListingId);
        await CX21aDeclinedAsync(nour.Client, "ProOn", planB);
        Assert.AreEqual(rows, await CX21aMessageRowsAsync());
        var logged = RequiredEveryLogLine.Text[mark..];
        // The amount by its currency: a request's timing ("47.5012ms") may hold the plan's figures.
        foreach (var secret in new[] { N9c3ASquat, CX11a2Plain, CX11a2Starter, N9c1PlanName, "USD" })
        {
            Assert.DoesNotContain(secret, logged, secret);
        }
    }

    // ---------- 5. who ----------

    [TestMethod]
    public async Task CX21aOnlyTheHousesOwnTraineeReadsOrAnswersAnOffer()
    {
        // The trainee signs up again on day 5, which needs another house week (Monday to Sunday) than day 0's sign-up,
        // one a week: started on a Monday or a Tuesday day 5 stays in that week, so the test starts on its Wednesday.
        var dayZero = N9b1FStartAtMidday();
        if (dayZero.DayOfWeek is DayOfWeek.Monday or DayOfWeek.Tuesday)
        {
            dayZero = dayZero.AddDays(DayOfWeek.Wednesday - dayZero.DayOfWeek);
            N9b1FSetHouseDay(dayZero);
        }

        using var setup = await CX11a2HouseAsync("cx21a-who");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.161");
        for (var day = 1; day <= 4; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
        }

        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx21a-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx21a-who-zeina@example.test", "Zeina Aoun", "CX21a Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx21a-who-karim@example.test", true);

        async Task AssertBothAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(status, (await caller.GetAsync(CX21aOffersUrl)).StatusCode, $"{who}: read");
            Assert.AreEqual(status, (await CX21aDeclineAsync(caller, "Stall", house.SquatId)).StatusCode, $"{who}: answer");
        }

        // A client the house invited and a coach's client in their own space: as if nothing were there.
        await AssertBothAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertBothAsync(karim, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff, and someone signed out.
        await AssertBothAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertBothAsync(house.House.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(CX21aOffersUrl)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.PutAsync(CX21aDeclineUrl("Stall", house.SquatId), null)).StatusCode);

        // The trainee naming the coach's space, and the coach's client naming the house.
        SetTenant(talia.Client, outside);
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertBothAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Without the antiforgery token: refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(await talia.Client.PutAsync(CX21aDeclineUrl("Stall", house.SquatId), null), HttpStatusCode.BadRequest));

        // Blocked: the read says Training is closed and offers nothing; the answer is refused. Unblocked, the stall.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        var blocked = await CX21aReadAsync(talia.Client);
        Assert.AreEqual((false, (TraineeOfferView?)null), (blocked.IsAllowed, blocked.Offer));
        await AssertStatusAsync(await CX21aDeclineAsync(talia.Client, "Stall", house.SquatId), HttpStatusCode.Forbidden);
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");
        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.Stall, (await CX21aReadAsync(talia.Client)).Offer?.Kind);
        Assert.AreEqual((0L, 0L, 0L), (await CX21aAnswersOfAsync(talia.ProfileId), await CX21aAnswersOfAsync(ritaId), await CX21aAnswersOfAsync(karimId)));

        // Answered, then gone: refused, and the answer stays on the old profile.
        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        await N9a1LeaveAsync(talia.Client, "Training elsewhere for now");
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(1L, await CX21aAnswersOfAsync(talia.ProfileId));

        // Back: the new profile holds no answer, and the same stall logged again is offered.
        N9b1FSetHouseDay(dayZero.AddDays(5));
        await AssertStatusAsync(await N9a1SignUpAsync(talia.Client, "cx21a-who-talia@example.test", "Talia", "Wexford"), HttpStatusCode.OK);
        var back = (await RequiredJsonAsync<N9a1Self>(await talia.Client.GetAsync("/api/client-profile/me"))).Id;
        Assert.AreNotEqual(talia.ProfileId, back);
        for (var day = 5; day <= 8; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
        }

        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.Stall, (await CX21aReadAsync(talia.Client)).Offer?.Kind);
        Assert.AreEqual(0L, await CX21aAnswersOfAsync(back));
    }

    [TestMethod]
    public async Task CX21aATraineeTheHouseReleasedIsRefusedBothRoutesAndNothingIsKept()
    {
        var dayZero = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx21a-released");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-released-talia@example.test", "Talia", "Wexford", address: "198.51.100.171");
        for (var day = 1; day <= 4; day++)
        {
            N9b1FSetHouseDay(dayZero.AddDays(day));
            await T12aFinishedOwnAsync(talia.Client, (house.SquatId, [(6, 65m)]));
        }

        Assert.AreEqual((TraineeOfferKind?)TraineeOfferKind.Stall, (await CX21aReadAsync(talia.Client)).Offer?.Kind);

        // Released by the house: a former client, refused by the tenant check (403), and no row kept.
        await ReleaseAsync(house.Owner, talia.ProfileId, "Moved away");
        await AssertStatusAsync(await talia.Client.GetAsync(CX21aOffersUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX21aDeclineAsync(talia.Client, "Stall", house.SquatId), HttpStatusCode.Forbidden);
        Assert.AreEqual(0L, await CX21aAnswersOfAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX21aOnMaxTheReadOffersNothingAndAnAnswerIsNotFound()
    {
        N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx21a-max");
        using var omar = await N9a1TraineeAsync(max.House.TenantId, "cx21a-max-omar@example.test", "Omar", "Aziz", address: "198.51.100.181");
        var plan = (await N9c5OnMaxAsync(max, omar)).Outcome!.EnrollmentId!.Value;

        var read = await CX21aReadAsync(omar.Client);
        Assert.AreEqual((true, (TraineeOfferView?)null), (read.IsAllowed, read.Offer));
        foreach (var kind in new[] { "ProOn", "AfterStarter", "Stall" })
        {
            await AssertStatusAsync(await CX21aDeclineAsync(omar.Client, kind, plan), HttpStatusCode.NotFound);
        }

        Assert.AreEqual(0L, await CX21aAnswersOfAsync(omar.ProfileId));
    }

    // ---------- helpers ----------

    private static string CX21aDeclineUrl(string kind, Guid subjectId) => $"{CX21aOffersUrl}/{kind}/{subjectId}/not-interested";

    private static Task<TraineeOffersView> CX21aReadAsync(HttpClient trainee) => ReadSliceAsync<TraineeOffersView>(trainee, CX21aOffersUrl);

    private static async Task<HttpResponseMessage> CX21aDeclineAsync(HttpClient trainee, string kind, Guid subjectId)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PutAsync(CX21aDeclineUrl(kind, subjectId), null);
    }

    /// <summary>"Not interested" that stands: 204.</summary>
    private static async Task CX21aDeclinedAsync(HttpClient trainee, string kind, Guid subjectId) =>
        await AssertStatusAsync(await CX21aDeclineAsync(trainee, kind, subjectId), HttpStatusCode.NoContent);

    private Task<long> CX21aAnswersOfAsync(Guid clientProfileId) => N9c3ACountAsync(
        """SELECT count(*) FROM training."TraineeOfferAnswers" WHERE "ClientProfileId" = @id""",
        clientProfileId);

    /// <summary>Every notice, outbox row and mail request in this test's database.</summary>
    private async Task<(long Notices, long Outbox, long NoticeMail, long IdentityMail, long InvitationMail)> CX21aMessageRowsAsync() =>
        (await A7ScalarAsync("""SELECT count(*) FROM notifications."Notifications" """),
            await A7ScalarAsync("""SELECT count(*) FROM notifications."OutboxItems" """),
            await A7ScalarAsync("""SELECT count(*) FROM tenancy."NoticeMailRequests" """),
            await A7ScalarAsync("""SELECT count(*) FROM identity."ActionMailRequests" """),
            await A7ScalarAsync("""SELECT count(*) FROM invitations."ActionMailRequests" """));
}
