using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a6 (its CX20a6a half, TRN-044), against PostgreSQL: a program a self-directed trainee of the
/// house starts falls on the weekdays they chose (<see cref="HouseProgramDays"/> 1.0), all or nothing for the block, and
/// keeps its own days counted from today where the days chosen are too few or none are kept (a count of days, "Not sure
/// yet", no answer); the shelf and a program's page say which days week 1 would fall on, whether they are the trainee's own
/// and how many days a week the program needs; a change of days after Start moves nothing; and Assign program places a
/// program as it always did, in the house and in a coaching space. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20DOwnDaysReason =
        "Started by the trainee from the house's programs, on their own days (HouseProgramDays 1.0).";

    private const string CX20DBuiltReason = "Started by the trainee from the house's programs.";

    // ---------- 1. the coachless plan's journey ----------

    [TestMethod]
    public async Task CX20a6AMondayTraineeWhoChoseThursdayAndSaturdayStartsAFourWeekTwoDayProgramOnThem()
    {
        var monday = CX20DMondayOnOrAfter(N9b1FStartAtMidday());
        N9b1FSetHouseDay(monday);
        using var space = await N9c1OpenAsync("cx20d-journey", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Journey Row", [], []);
        var (version, listing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Four Weeks", [[0, 2], [0, 2], [0, 2], [0, 2]]);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20d-journey-talia@example.test", "Talia", "Wexford", address: "10.20.10.1");
        var (thursday, saturday) = (monday.AddDays(3), monday.AddDays(5));
        await CX14aChooseDaysAsync(talia.Client, thursday, saturday);
        var passId = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;

        // Before the start, the shelf and the page say Thu and Sat, her own, and two days a week; the page as the shelf.
        var before = await N9c3SHouseProgramsAsync(talia.Client);
        var item = before.Programs.Single(program => program.ListingId == listing.ListingId);
        Assert.AreEqual((true, 2), (item.FollowsOwnDays, item.DaysNeeded));
        CollectionAssert.AreEqual(new[] { thursday, saturday }, item.FirstWeekDays.ToArray());
        await CX20PAssertAsTheShelfAsync(talia.Client, listing.ListingId, "before the start");

        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, Guid.NewGuid());

        // The block runs from Monday for four weeks; every week's sessions fall on Thu and Sat; Day A is Thursday.
        var block = await N9c3ABlockAsync(coach, started.ProgramId);
        Assert.AreEqual(
            (monday, monday.AddDays(28), passId),
            (block.StartDate, block.EndDateExclusive, block.EnrollmentId));
        CollectionAssert.AreEqual(
            CX20DExpected(monday, 4, [3, 5]),
            CX20DDates(block));
        Assert.IsTrue(
            block.Weeks.SelectMany(week => week.Sessions).All(session =>
                session.ScheduledDate is { } day && (day.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Saturday)),
            "Every session falls on Thursday or Saturday.");
        Assert.AreEqual(
            (MesocycleLifecycleEventType.Assigned, CX20DOwnDaysReason),
            (block.Lifecycle.Single().EventType, block.Lifecycle.Single().Reason));

        // What the shelf said before the start is the week Start wrote; the plan it sits under is as it was.
        CollectionAssert.AreEqual(item.FirstWeekDays.ToArray(), CX20DDates(block)[..2]);
        var after = await N9c3SHouseProgramsAsync(talia.Client);
        Assert.AreEqual(before.Pass, after.Pass);
        Assert.AreEqual(started.ProgramId, after.Running?.ProgramId);

        // Monday holds none of the program's sessions on Today.
        var today = await ReadSliceAsync<ClientTrainingDayResult>(talia.Client, CX14aTodayUrl);
        Assert.IsFalse(today.Workouts.Any(workout => workout.MesocycleId == started.ProgramId), "No session of it is today.");
    }

    // ---------- 2. today a chosen day, and more days than sessions ----------

    [TestMethod]
    public async Task CX20a6WithTodayAChosenDayDayAIsTodayAndMoreDaysThanSessionsAreSpread()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20d-spread", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Spread Row", [], []);
        var (twoDays, twoListing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Two Days", [[1, 4], [1, 4]]);
        var (threeDays, threeListing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Three Days", [[0, 1, 2], [0, 1, 2]]);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20d-spread-talia@example.test", "Talia", "Wexford", address: "10.20.10.11");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20d-spread-nour@example.test", "Nour", "Khoury", address: "10.20.10.12");

        // Today and three days on, for a program written for days 1 and 4: Day A today, Day B three days on.
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(3));
        await N9c1AskAndBookAsync(space, talia);
        var first = await N9c3AStartedAsync(talia.Client, twoListing.ListingId, twoDays.Id, Guid.NewGuid());
        var block = await N9c3ABlockAsync(coach, first.ProgramId);
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [0, 3]), CX20DDates(block));
        var dayA = block.Weeks.OrderBy(week => week.WeekNumber).First().Sessions.OrderBy(session => session.Position).First();
        var onToday = await ReadSliceAsync<ClientTrainingDayResult>(talia.Client, CX14aTodayUrl);
        Assert.IsTrue(onToday.Workouts.Any(workout => workout.SessionId == dayA.Id), "Day A is on Today.");

        // Four days chosen for three sessions (item 1's fourth case, from any start day): 0, 2 and 5.
        await CX14aChooseDaysAsync(nour.Client, today, today.AddDays(2), today.AddDays(3), today.AddDays(5));
        await N9c1AskAndBookAsync(space, nour);
        var shelf = (await N9c3SHouseProgramsAsync(nour.Client)).Programs.Single(program => program.ListingId == threeListing.ListingId);
        Assert.AreEqual((true, 3), (shelf.FollowsOwnDays, shelf.DaysNeeded));
        var spread = await N9c3AStartedAsync(nour.Client, threeListing.ListingId, threeDays.Id, Guid.NewGuid());
        var placed = CX20DDates(await N9c3ABlockAsync(coach, spread.ProgramId));
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [0, 2, 5]), placed);
        CollectionAssert.AreEqual(shelf.FirstWeekDays.ToArray(), placed[..3]);
    }

    // ---------- 3. the answers that place nothing ----------

    [TestMethod]
    public async Task CX20a6TooFewWeekdaysACountNotSureOrNoAnswerKeepTheProgramsOwnDaysFromToday()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20d-own", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Own Row", [], []);
        int[][] twoDayWeeks = [[0, 3], [0, 3]];
        int[][] busyWeeks = [[0, 2], [0, 2, 4]];
        var (twoDays, twoListing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Own Two", twoDayWeeks);
        var (busy, busyListing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Own Busy", busyWeeks);
        using var two = await N9a1TraineeAsync(space.House.TenantId, "cx20d-own-rana@example.test", "Rana", "Saab", address: "10.20.10.21");
        using var count = await N9a1TraineeAsync(space.House.TenantId, "cx20d-own-jad@example.test", "Jad", "Aoun", address: "10.20.10.22");
        using var unsure = await N9a1TraineeAsync(space.House.TenantId, "cx20d-own-lina@example.test", "Lina", "Haddad", address: "10.20.10.23");
        using var silent = await N9a1TraineeAsync(space.House.TenantId, "cx20d-own-omar@example.test", "Omar", "Nassar", address: "10.20.10.24");
        await CX14aChooseDaysAsync(two.Client, today.AddDays(1), today.AddDays(4));
        await CX20DCountAsync(count.Client, 3);
        await CX20DNotSureAsync(unsure.Client);
        var cases = new (N9a1Trainee Trainee, TemplateVersion Version, HouseProgramListingView Listing, int[] Offsets, string What)[]
        {
            (two, busy, busyListing, [0, 2], "two weekdays for a program with a week of three sessions"),
            (count, twoDays, twoListing, [0, 3], "three days a week, a count alone, for a two-day program"),
            (unsure, twoDays, twoListing, [0, 3], "not sure yet"),
            (silent, twoDays, twoListing, [0, 3], "no answers at all"),
        };

        foreach (var (trainee, version, listing, offsets, what) in cases)
        {
            await N9c1AskAndBookAsync(space, trainee);

            // daysNeeded is the program's, whatever the trainee answered.
            var read = await N9c3SHouseProgramsAsync(trainee.Client);
            Assert.AreEqual(
                (2, 3),
                (read.Programs.Single(item => item.ListingId == twoListing.ListingId).DaysNeeded,
                    read.Programs.Single(item => item.ListingId == busyListing.ListingId).DaysNeeded),
                what);
            var item = read.Programs.Single(program => program.ListingId == listing.ListingId);
            Assert.IsFalse(item.FollowsOwnDays, what);
            CollectionAssert.AreEqual(offsets.Select(today.AddDays).ToArray(), item.FirstWeekDays.ToArray(), what);
            await CX20PAssertAsTheShelfAsync(trainee.Client, listing.ListingId, what);

            var started = await N9c3AStartedAsync(trainee.Client, listing.ListingId, version.Id, Guid.NewGuid());
            var block = await N9c3ABlockAsync(coach, started.ProgramId);
            var weeks = version == busy ? busyWeeks : twoDayWeeks;
            CollectionAssert.AreEqual(
                weeks.SelectMany((week, index) => week.Select(offset => (DateOnly?)today.AddDays((7 * index) + offset))).ToArray(),
                CX20DDates(block),
                what);
            Assert.AreEqual(CX20DBuiltReason, block.Lifecycle.Single().Reason, what);
        }

        // A count alone changed to weekdays through the answers' write: the shelf then follows them.
        await CX14aChooseDaysAsync(count.Client, today.AddDays(2), today.AddDays(5));
        var changed = (await N9c3SHouseProgramsAsync(count.Client)).Programs.Single(program => program.ListingId == twoListing.ListingId);
        Assert.IsTrue(changed.FollowsOwnDays);
        CollectionAssert.AreEqual(new[] { today.AddDays(2), today.AddDays(5) }, changed.FirstWeekDays.ToArray());
    }

    // ---------- 4. a start-here program reads the starter's week ----------

    [TestMethod]
    public async Task CX20a6AStartHereProgramReadsTheStartersPlacementFromTheDayAFollowWouldStart()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx20d-starter");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx20d-starter-talia@example.test", "Talia", "Wexford", address: "10.20.10.31");
        using var nour = await N9a1TraineeAsync(setup.House.TenantId, "cx20d-starter-nour@example.test", "Nour", "Khoury", address: "10.20.10.32");
        DayOfWeek[] days = [today.AddDays(1).DayOfWeek, today.AddDays(4).DayOfWeek];
        await CX14aChooseDaysAsync(talia.Client, today.AddDays(1), today.AddDays(4));

        var page = await CX20PPageAsync(talia.Client, setup.StarterListing.ListingId);
        var weekStartsOn = page.WeekStartsOn!.Value;
        var starter = page.Program!;
        var offered = (await CX13aRunReadAsync(talia.Client)).StartsOn;
        Assert.AreEqual((DateOnly?)today.AddDays(1), offered, "The starter's read offers tomorrow.");
        CollectionAssert.AreEqual(
            StarterWeek.Place(offered!.Value, weekStartsOn, days, [0, 2]).ToArray(),
            starter.FirstWeekDays.ToArray());
        Assert.AreEqual((offered.Value, true, 2), (starter.FirstWeekDays[0], starter.FollowsOwnDays, starter.DaysNeeded));
        await CX20PAssertAsTheShelfAsync(talia.Client, setup.StarterListing.ListingId, "the starter");

        // The paid program beside it follows the same days by HouseProgramDays, from today.
        var plain = (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single(item => item.ListingId == setup.PlainListing.ListingId);
        CollectionAssert.AreEqual(new[] { today.AddDays(1), today.AddDays(4) }, plain.FirstWeekDays.ToArray());
        Assert.AreEqual((true, 2), (plain.FollowsOwnDays, plain.DaysNeeded));

        // With no day chosen: the starter's own days from today, not her own, and still two a week.
        var none = (await N9c3SHouseProgramsAsync(nour.Client)).Programs.Single(item => item.ListingId == setup.StarterListing.ListingId);
        CollectionAssert.AreEqual(StarterWeek.Place(today, weekStartsOn, [], [0, 2]).ToArray(), none.FirstWeekDays.ToArray());
        Assert.AreEqual((false, 2), (none.FollowsOwnDays, none.DaysNeeded));
    }

    // ---------- 5. a change of days after Start, a retry and two Starts at once ----------

    [TestMethod]
    public async Task CX20a6AChangeOfDaysAfterStartMovesNothingAndARetryAnswersTheFirstProgram()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20d-change", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Change Row", [], []);
        var (version, listing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Change", [[0, 3], [0, 3]]);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20d-change-talia@example.test", "Talia", "Wexford", address: "10.20.10.41");
        await CX14aChooseDaysAsync(talia.Client, today.AddDays(1), today.AddDays(3));
        await N9c1AskAndBookAsync(space, talia);
        var key = Guid.NewGuid();
        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, key);
        var placed = CX20DDates(await N9c3ABlockAsync(coach, started.ProgramId));
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [1, 3]), placed);

        // New days: the running block's sessions stay; the shelf's "if it started today" follows the new days.
        await CX14aChooseDaysAsync(talia.Client, today.AddDays(2), today.AddDays(5));
        CollectionAssert.AreEqual(placed, CX20DDates(await N9c3ABlockAsync(coach, started.ProgramId)));
        var shelf = (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single(item => item.ListingId == listing.ListingId);
        CollectionAssert.AreEqual(new[] { today.AddDays(2), today.AddDays(5) }, shelf.FirstWeekDays.ToArray());

        // Start's key again: the first program as it was placed, and no second block.
        Assert.AreEqual(started, await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, key));
        CollectionAssert.AreEqual(placed, CX20DDates(await N9c3ABlockAsync(coach, started.ProgramId)));
        Assert.AreEqual((1L, 1L), (await N9c3AProgramsOfAsync(talia.ProfileId), await N9c3AStartsOfAsync(talia.ProfileId)));
    }

    [TestMethod]
    public async Task CX20a6TwoStartsAtOnceUnderOneKeyMakeOneBlockPlacedOnce()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20d-twice", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Twice Row", [], []);
        var (version, listing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Twice", [[0, 3], [0, 3]]);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20d-twice-talia@example.test", "Talia", "Wexford", address: "10.20.10.51");
        await CX14aChooseDaysAsync(talia.Client, today.AddDays(2), today.AddDays(6));
        await N9c1AskAndBookAsync(space, talia);

        await RefreshCsrfAsync(talia.Client);
        var body = new { templateVersionId = version.Id, idempotencyKey = Guid.NewGuid() };
        var answers = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(N9c3AStartUrl(listing.ListingId), body),
            talia.Client.PostAsJsonAsync(N9c3AStartUrl(listing.ListingId), body));
        foreach (var answer in answers)
        {
            await AssertStatusAsync(answer, HttpStatusCode.OK);
        }

        var first = await ReadSlicePayloadAsync<HouseProgramStartedView>(answers[0]);
        Assert.AreEqual(first, await ReadSlicePayloadAsync<HouseProgramStartedView>(answers[1]));
        Assert.AreEqual((1L, 1L), (await N9c3AProgramsOfAsync(talia.ProfileId), await N9c3AStartsOfAsync(talia.ProfileId)));
        var block = await N9c3ABlockAsync(coach, first.ProgramId);
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [2, 6]), CX20DDates(block));
        Assert.AreEqual(CX20DOwnDaysReason, block.Lifecycle.Single().Reason);
    }

    // ---------- 6. Assign program keeps the program's own days ----------

    [TestMethod]
    public async Task CX20a6AssignProgramKeepsTheProgramsOwnDaysInTheHouseAndInACoachingSpace()
    {
        var today = N9b1FStartAtMidday();

        // In the house: a trainee who chose days, under Pro, given a program by the house's Coach, whom sign-up assigned.
        using var space = await N9c1OpenAsync("cx20d-assign", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var row = await CreateExerciseAsync(owner, "CX20D Assign Row", [], []);
        var version = await PublishProgramAsync(owner, N9c3SProgram("CX20D Assigned", row.Id, [[0, 3], [0, 3]], N9c3SDirectSet(1)));
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20d-assign-talia@example.test", "Talia", "Wexford", address: "10.20.10.61");
        await CX14aChooseDaysAsync(talia.Client, today.AddDays(1), today.AddDays(5));
        var passId = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var assigned = await N9b1FAssignAsync(coach, talia.ProfileId, passId, version.Id, today);
        await AssertStatusAsync(assigned, HttpStatusCode.OK);
        var houseBlock = await N9c3ABlockAsync(coach, (await RequiredJsonAsync<N9b1FBlock>(assigned)).Id);
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [0, 3]), CX20DDates(houseBlock));
        Assert.AreNotEqual(CX20DOwnDaysReason, houseBlock.Lifecycle.Single().Reason);

        // In a coaching space, as before. A coach's client holds no chosen weekdays (CLI-032: the database keeps the answers
        // to self-directed profiles), and Assign program reads none.
        using var outsider = CreateClient();
        var tenant = await RegisterCoachAsync(outsider, "cx20d-assign-coach@example.test", "CX20D Coach", "CX20D Coach Space");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(outsider, client, "cx20d-assign-client@example.test", true);
        SetTenant(client, tenant);
        var plan = await CreateTrainingEnrollmentAsync(outsider, clientId, today, 8);
        var lift = await CreateExerciseAsync(outsider, "CX20D Coach Row", [], []);
        var coached = await PublishProgramAsync(outsider, N9c3SProgram("CX20D Coached", lift.Id, [[0, 3], [0, 3]], N9c3SDirectSet(1)));
        var given = await N9b1FAssignAsync(outsider, clientId, plan.Id, coached.Id, today);
        await AssertStatusAsync(given, HttpStatusCode.OK);
        var coachBlock = await N9c3ABlockAsync(outsider, (await RequiredJsonAsync<N9b1FBlock>(given)).Id);
        CollectionAssert.AreEqual(CX20DExpected(today, 2, [0, 3]), CX20DDates(coachBlock));
    }

    // ---------- 7. the three fields on Free, Pro and Max ----------

    [TestMethod]
    public async Task CX20a6TheShelfAndThePageSendTheDaysOnFreeProAndMax()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20d-who");
        var owner = max.House.Owner;
        var row = await CreateExerciseAsync(owner, "CX20D Who Row", [], []);
        var (_, listing) = await CX20DOfferedAsync(owner, row.Id, "CX20D Who", [[0, 3], [0, 3]]);
        using var free = await N9a1TraineeAsync(max.House.TenantId, "cx20d-who-rana@example.test", "Rana", "Saab", address: "10.20.10.71");
        using var pro = await N9a1TraineeAsync(max.House.TenantId, "cx20d-who-jad@example.test", "Jad", "Aoun", address: "10.20.10.72");
        using var onMax = await N9a1TraineeAsync(max.House.TenantId, "cx20d-who-maya@example.test", "Maya", "Rahman", address: "10.20.10.73");
        foreach (var trainee in new[] { free, pro, onMax })
        {
            await CX14aChooseDaysAsync(trainee.Client, today.AddDays(2), today.AddDays(4));
        }

        await N9c1AskAndBookAsync(max.Space, pro);
        await N9c5OnMaxAsync(max, onMax);
        foreach (var (trainee, what) in new[] { (free, "on Free"), (pro, "on Pro"), (onMax, "on Max") })
        {
            var shelf = await CX20PJsonAsync(trainee.Client, N9c3SHouseProgramsUrl);
            var item = shelf.GetProperty("programs").EnumerateArray().Single(program => program.GetProperty("listingId").GetGuid() == listing.ListingId);
            CollectionAssert.AreEqual(
                new[] { CX20DDay(today.AddDays(2)), CX20DDay(today.AddDays(4)) },
                item.GetProperty("firstWeekDays").EnumerateArray().Select(day => day.GetString()).ToArray(),
                what);
            Assert.AreEqual((true, 2), (item.GetProperty("followsOwnDays").GetBoolean(), item.GetProperty("daysNeeded").GetInt32()), what);
            await CX20PAssertAsTheShelfAsync(trainee.Client, listing.ListingId, what);
        }
    }

    // ---------- helpers ----------

    private static DateOnly CX20DMondayOnOrAfter(DateOnly day) =>
        day.AddDays(((int)DayOfWeek.Monday - (int)day.DayOfWeek + 7) % 7);

    private static string CX20DDay(DateOnly day) => day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A program of typed 30 kg rows on the weeks' day offsets given, published and offered to the house's trainees.</summary>
    private static async Task<(TemplateVersion Version, HouseProgramListingView Listing)> CX20DOfferedAsync(
        HttpClient owner,
        Guid exerciseId,
        string name,
        int[][] weeks)
    {
        var version = await PublishProgramAsync(owner, N9c3SProgram(name, exerciseId, weeks, N9c3SDirectSet(1)));
        return (version, await N9c3SOfferAsync(owner, version.TemplateId));
    }

    /// <summary>Every session's date, week by week and each week by place.</summary>
    private static DateOnly?[] CX20DDates(TrainingMesocycleView block) =>
        [.. block.Weeks.OrderBy(week => week.WeekNumber)
            .SelectMany(week => week.Sessions.OrderBy(session => session.Position))
            .Select(session => session.ScheduledDate)];

    /// <summary>The dates <paramref name="weeks"/> weeks from <paramref name="start"/> hold with the same offsets each week.</summary>
    private static DateOnly?[] CX20DExpected(DateOnly start, int weeks, int[] offsets) =>
        [.. Enumerable.Range(0, weeks).SelectMany(week => offsets.Select(offset => (DateOnly?)start.AddDays((7 * week) + offset)))];

    /// <summary>The trainee's days a week as a count alone (CLI-032), while no weekday is kept.</summary>
    private static async Task CX20DCountAsync(HttpClient trainee, int count) =>
        await CX13aChangedAsync(trainee, CX13aBody((await CX13aSelfAsync(trainee)).Version, daysPerWeek: count));

    /// <summary>The trainee's days a week as "Not sure yet" (CLI-032), while no weekday is kept.</summary>
    private static async Task CX20DNotSureAsync(HttpClient trainee) =>
        await CX13aChangedAsync(trainee, CX13aBody((await CX13aSelfAsync(trainee)).Version, notSure: true));
}
