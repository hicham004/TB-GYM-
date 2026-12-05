using System.Net;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX14a, its CX14a1 half: `StarterWeek` 2.0 (TRN-039) on Today's read and on CX11a3's move, on
/// PostgreSQL. The starter is CX11a2's, two program weeks of Day A (dayOffset 0: a squat, then a row) and Day B (dayOffset
/// 2: a row). The house's week is moved to start today (or, where a test says so, to end today) so the weeks are known.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX14aTodayUrl = "/api/training/me/today";

    private const string CX14aWeekUrl = "/api/training/me/week";

    private const string CX14aUpcomingUrl = "/api/training/me/upcoming";

    /// <summary>The day read's tagged reads, in the order <see cref="CX14aMeasuredAsync"/> counts them.</summary>
    private static readonly string[] CX14aTags =
    [
        TrainingApplicationService.StarterDayFollowTag,
        TrainingApplicationService.StarterDayProgramTag,
        TrainingApplicationService.StarterSessionsTag,
        TrainingApplicationService.StarterWorkoutsTag,
        TrainingApplicationService.StarterPausesTag,
        TrainingApplicationService.StarterMovesTag,
        TrainingApplicationService.StarterDayExercisesTag,
        TrainingApplicationService.StarterDayNamesTag,
    ];

    private static readonly int[] CX14aEveryReadOnce = [1, 1, 1, 1, 1, 1, 1, 1];

    private static readonly int[] CX14aFollowAndProgramReads = [1, 1, 0, 0, 0, 0, 0, 0];

    private static readonly int[] CX14aNoRead = [0, 0, 0, 0, 0, 0, 0, 0];

    // ---------- 1. the day read ----------

    [TestMethod]
    public async Task CX14aTodayShowsTheSessionOnItsDayStillHereOnceMissedAndTheNextWeekWithLastTime()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-day");
        await CX14aWeekStartsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx14a-day-talia@example.test", "Talia", "Wexford", address: "198.51.100.240");
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(3));
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2, b2) = (sessions[0], sessions[1], sessions[2], sessions[3]);

        // Day one, a chosen day: Day A due today with its moves and guide, Day B next on the other chosen day.
        var day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            (CX11a2Starter, follow.FollowId, follow.Version, today, StarterWeek.Key, "2.0", today, setup.StarterListing.MinutesPerSession),
            (day.ProgramName, day.FollowId, day.Version, day.WeekOf, day.Rule, day.RuleVersion, day.StartsOn, day.MinutesPerSession));
        Assert.AreEqual(
            (1, 2, 2, 0, 0, 4, false, true, false, (DateOnly?)null),
            (day.ProgramWeek, day.WeekCount, day.WeekSessionCount, day.WeekDoneCount, day.DoneCount, day.SessionCount, day.Paused,
                day.NewWeek, day.Finished, day.FirstDoneOn));
        var due = day.Due ?? throw new AssertFailedException("Day one has nothing due.");
        Assert.AreEqual(
            (a1, "A", "Day A", 1, today, 2, false, (DateOnly?)null),
            (due.SessionId, due.Letter, due.Name, due.WeekNumber, due.Day, due.ExerciseCount, due.StillHere, due.MoveTo));
        CollectionAssert.AreEqual(new[] { N9c3ASquat, N9c3ARow }, due.Exercises.Select(item => item.Name).ToArray());
        var squat = due.Exercises[0].Guide;
        Assert.AreEqual(
            ("Keep your chest up.", 2, 1, (int?)5, (int?)120, (decimal?)60m),
            (squat.Note, squat.WorkingSetCount, squat.WarmUpSetCount, squat.RepetitionsLow, squat.RestSeconds, squat.Weight));
        Assert.IsTrue(due.Exercises.All(item => item.LastTime is null), "Nothing was done before day one.");
        Assert.AreEqual(new ClientStarterSessionView(b1, "B", "Day B", 1, today.AddDays(3), 1), day.Next);
        Assert.IsNull(day.DoneToday);

        // Day A done: done today, the week not yet, Day B still next.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, a1));
        day = await CX14aStarterAsync(talia.Client);
        Assert.IsNull(day.Due);
        Assert.AreEqual(new ClientStarterSessionView(a1, "A", "Day A", 1, today, 2), day.DoneToday);
        Assert.AreEqual(
            (false, 1, 1, (DateOnly?)today, (Guid?)b1),
            (day.WeekDoneToday, day.WeekDoneCount, day.DoneCount, day.FirstDoneOn, day.Next?.SessionId));

        // The day after: nothing due, nothing done today, Day B still next.
        N9b1FSetHouseDay(today.AddDays(1));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)null, (Guid?)null, (Guid?)b1, false),
            (day.Due?.SessionId, day.DoneToday?.SessionId, day.Next?.SessionId, day.NewWeek));

        // Day B missed: still here the day after, "Move it to" the first free day; next, week 2's Day A on next week's
        // first chosen day.
        N9b1FSetHouseDay(today.AddDays(4));
        day = await CX14aStarterAsync(talia.Client);
        due = day.Due ?? throw new AssertFailedException("The missed Day B is not due.");
        Assert.AreEqual(
            (b1, today.AddDays(3), true, (DateOnly?)today.AddDays(5)),
            (due.SessionId, due.Day, due.StillHere, due.MoveTo));
        CollectionAssert.AreEqual(new[] { N9c3ARow }, due.Exercises.Select(item => item.Name).ToArray());
        Assert.AreEqual(new ClientStarterSessionView(a2, "A", "Day A", 2, today.AddDays(7), 2), day.Next);

        // Done late: done today and the week with it; week 1 is still the week's until it ends.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, b1));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)null, (Guid?)b1, (DateOnly?)today.AddDays(4), true, 1, 2, 2, (Guid?)a2),
            (day.Due?.SessionId, day.DoneToday?.SessionId, day.DoneToday?.Day, day.WeekDoneToday, day.ProgramWeek, day.WeekDoneCount,
                day.DoneCount, day.Next?.SessionId));

        // A new week holds week 2: Day A due on its first day, last time the squat on day one and the row on Day B's
        // late day, Day B on the other chosen day.
        N9b1FSetHouseDay(today.AddDays(7));
        day = await CX14aStarterAsync(talia.Client);
        due = day.Due ?? throw new AssertFailedException("Week 2's Day A is not due.");
        Assert.AreEqual(
            (a2, 2, today.AddDays(7), false, true, today.AddDays(7), 0, 2),
            (due.SessionId, day.ProgramWeek, due.Day, due.StillHere, day.NewWeek, day.WeekOf, day.WeekDoneCount, day.DoneCount));
        CollectionAssert.AreEqual(
            new (DateOnly?, decimal?, TrainingLoadUnit?, int?)[]
            {
                (today, 60m, TrainingLoadUnit.Kilogram, 5),
                (today.AddDays(4), 60m, TrainingLoadUnit.Kilogram, 5),
            },
            due.Exercises.Select(item => (item.LastTime?.Date, item.LastTime?.BestLoad, item.LastTime?.Unit, item.LastTime?.Repetitions)).ToArray());
        Assert.AreEqual(new ClientStarterSessionView(b2, "B", "Day B", 2, today.AddDays(10), 1), day.Next);

        // This week paused through CX11a3's route, with the version the day read gave: nothing placed, week 2's Day A on
        // the week after.
        var paused = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, follow.FollowId, today.AddDays(7), day.Version));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            (true, (Guid?)null, false, 2, paused.Follow!.Version),
            (day.Paused, day.Due?.SessionId, day.NewWeek, day.ProgramWeek, day.Version));
        Assert.AreEqual(new ClientStarterSessionView(a2, "A", "Day A", 2, today.AddDays(14), 2), day.Next);
    }

    [TestMethod]
    public async Task CX14aWithNoDayChosenEachSessionFallsOnItsProgramDayAndMoveItToTakesTheFirstFreeDay()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-nodays");
        await CX14aWeekStartsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx14a-nodays-talia@example.test", "Talia", "Wexford", address: "198.51.100.241");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2) = (sessions[0], sessions[1], sessions[2]);

        // Day A on the start day, Day B two days on as the program writes it.
        var day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)a1, (DateOnly?)today, (Guid?)b1, (DateOnly?)today.AddDays(2)),
            (day.Due?.SessionId, day.Due?.Day, day.Next?.SessionId, day.Next?.Day));

        // Both missed: the earlier is still here, "Move it to" the next day; next, week 2's Day A next week.
        N9b1FSetHouseDay(today.AddDays(3));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)a1, (bool?)true, (DateOnly?)today.AddDays(4), (Guid?)a2, (DateOnly?)today.AddDays(7)),
            (day.Due?.SessionId, day.Due?.StillHere, day.Due?.MoveTo, day.Next?.SessionId, day.Next?.Day));

        // Moved where it says: Day B, still here, is due, its free day the one after Day A's new day; Day A next.
        await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, follow.FollowId, a1, today.AddDays(4), day.Version));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)b1, (DateOnly?)today.AddDays(2), (bool?)true, (DateOnly?)today.AddDays(5)),
            (day.Due?.SessionId, day.Due?.Day, day.Due?.StillHere, day.Due?.MoveTo));
        Assert.AreEqual(new ClientStarterSessionView(a1, "A", "Day A", 1, today.AddDays(4), 2), day.Next);
    }

    // ---------- 2. the move's two checks (L84) ----------

    [TestMethod]
    public async Task CX14aAMoveTakesOnlyThisWeeksSessionToADayNoOtherHoldsAfterCX11a3sRefusals()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-move");
        await CX14aWeekStartsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx14a-move-talia@example.test", "Talia", "Wexford", address: "198.51.100.242");
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(3));
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2) = (sessions[0], sessions[1], sessions[2]);
        var id = follow.FollowId;
        var version = follow.Version;
        var dayTaken = (StarterDaysRule.MoveDayCode, StarterDaysRule.MoveDayMessage);
        var notThisWeek = (StarterDaysRule.NotThisWeekCode, StarterDaysRule.NotThisWeekMessage);

        // Day A today, Day B on the other chosen day: Day A onto Day B's day is refused, and week 2's Day A, which this
        // week does not place, too.
        Assert.AreEqual(dayTaken, await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(3), version)));
        Assert.AreEqual(notThisWeek, await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a2, today.AddDays(1), version)));

        // CX11a3's refusals come first: a day out of the window, then a stale version.
        Assert.AreEqual(
            StarterDaysRule.MoveWindowMessage(today),
            await CX11a3FieldAsync(CX11a3MoveAsync(talia.Client, id, a2, today.AddDays(7), version), "movedTo"));
        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a2, today.AddDays(1), version + 1))).Code);

        // Nothing written.
        Assert.AreEqual((0L, 0L), await CX11a3DaysOfAsync(id));
        Assert.AreEqual(version, (await CX11a3ReadAsync(talia.Client)).Follow!.Version);

        // Day A onto a free day, its own day then holding nothing: Day B onto Day A's new day is refused, onto Day A's old
        // day it goes.
        var moved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(1), version));
        Assert.AreEqual(dayTaken, await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, b1, today.AddDays(1), moved.Follow!.Version)));
        var day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)null, (Guid?)a1, (DateOnly?)today.AddDays(1)),
            (day.Due?.SessionId, day.Next?.SessionId, day.Next?.Day));
        var bMoved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, b1, today, moved.Follow.Version));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)b1, (DateOnly?)today, (Guid?)a1, (DateOnly?)today.AddDays(1)),
            (day.Due?.SessionId, day.Due?.Day, day.Next?.SessionId, day.Next?.Day));

        // Done there, Day B keeps its day: Day A cannot come back onto it.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, b1));
        Assert.AreEqual(dayTaken, await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a1, today, bMoved.Follow!.Version)));
        Assert.AreEqual((0L, 2L), await CX11a3DaysOfAsync(id));
    }

    [TestMethod]
    public async Task CX14aAMoveIntoTheNextHouseWeekKeepsClearOfWhatThatWeekPlaces()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-next");
        await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx14a-next-talia@example.test", "Talia", "Wexford", address: "198.51.100.243");
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(2), today.AddDays(4));
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1) = (sessions[0], sessions[1]);
        var id = follow.FollowId;

        // Today is the week's last day: Day A on it, Day B waiting for next week's first chosen day.
        var day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)a1, (DateOnly?)today, (Guid?)b1, (DateOnly?)today.AddDays(2)),
            (day.Due?.SessionId, day.Due?.Day, day.Next?.SessionId, day.Next?.Day));

        // Day B is not this week's to move. As next week stands, with nothing more done, Day A falls on its first chosen
        // day and Day B on the second: Day A onto Day B's day there is refused.
        Assert.AreEqual(
            (StarterDaysRule.NotThisWeekCode, StarterDaysRule.NotThisWeekMessage),
            await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, b1, today.AddDays(1), follow.Version)));
        Assert.AreEqual(
            (StarterDaysRule.MoveDayCode, StarterDaysRule.MoveDayMessage),
            await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(4), follow.Version)));
        Assert.AreEqual((0L, 0L), await CX11a3DaysOfAsync(id));

        // Day A onto next week's first day: today holds nothing and Day A is next, there; sent again, nothing written.
        var moved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(1), follow.Version));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)null, (Guid?)a1, (DateOnly?)today.AddDays(1)),
            (day.Due?.SessionId, day.Next?.SessionId, day.Next?.Day));
        Assert.AreEqual(
            moved.Follow!.Version,
            (await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(1), follow.Version))).Follow!.Version);

        // Next week: Day A due on its new day, a new week; Day B on its own chosen day, the day Day A was given left empty.
        N9b1FSetHouseDay(today.AddDays(1));
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)a1, (DateOnly?)today.AddDays(1), true, (Guid?)b1, (DateOnly?)today.AddDays(4)),
            (day.Due?.SessionId, day.Due?.Day, day.NewWeek, day.Next?.SessionId, day.Next?.Day));
    }

    // ---------- 3. who reads it, and when it is gone ----------

    [TestMethod]
    public async Task CX14aOnlyTheHousesOwnFollowerWhomNoProgramCoversReadsTheStarterOnToday()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-who");
        var house = setup.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx14a-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.244");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx14a-who-jad@example.test", "Jad", "Saliba", address: "198.51.100.245");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx14a-who-maya@example.test", "Maya", "Haddad", address: "198.51.100.246");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var a1 = (await CX11a2SessionsAsync(setup.Starter.Id))[0];
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx14a-who-rita@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(house.Owner, ritaId, N9a1HouseToday());
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx14a-who-zeina@example.test", "Zeina Aoun", "CX14a Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx14a-who-karim@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(coach, karimId, today);

        // The follower: the starter, each of its reads once.
        var (reads, read) = await CX14aMeasuredAsync(talia.Client);
        CollectionAssert.AreEqual(CX14aEveryReadOnce, reads, "the follower");
        Assert.AreEqual((follow.FollowId, (Guid?)a1), (read.Starter!.FollowId, read.Starter.Due?.SessionId));

        // A trainee with no follow: the follow's read, and the program's for whose week it is (CX14a2), nothing shown.
        (reads, read) = await CX14aMeasuredAsync(jad.Client);
        CollectionAssert.AreEqual(CX14aFollowAndProgramReads, reads, "no follow");
        Assert.IsNull(read.Starter);

        // A client the house invited and a coach's client, Training open to each: nothing asked, nothing shown.
        foreach (var (who, caller) in new[] { ("a client the house invited", rita), ("a coach's client", karim) })
        {
            (reads, read) = await CX14aMeasuredAsync(caller);
            CollectionAssert.AreEqual(CX14aNoRead, reads, who);
            Assert.AreEqual((true, (ClientStarterDayView?)null), (read.IsAllowed, read.Starter), who);
        }

        // A follower whose Pro program covers today: the program comes first (L85); once it has ended, the starter is back.
        await CX11aFollowedAsync(maya.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        await N9c1AskAndBookAsync(house.Space, maya);
        var program = await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        (reads, read) = await CX14aMeasuredAsync(maya.Client);
        CollectionAssert.AreEqual(CX14aFollowAndProgramReads, reads, "a program covering today");
        Assert.IsNull(read.Starter);
        N9b1FSetHouseDay(program.EndDateExclusive);
        Assert.AreEqual((Guid?)a1, (await CX14aStarterAsync(maya.Client)).Due?.SessionId);
    }

    /// <summary>
    /// CX14a2's reads, counted on Today, the week and Upcoming: a coach's client asks none of the house's and only the week
    /// read's own two (renamed, not added); a logger of the house asks the follow and the program once each; a trainee whose
    /// Pro program covers today reads its week and its session still here once each.
    /// </summary>
    [TestMethod]
    public async Task CX14aTheWeeksReadsAreAskedOnceForATraineeOfTheHouseAndNotForACoachsClient()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-reads");
        var house = setup.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx14a-reads-jad@example.test", "Jad", "Saliba", address: "198.51.100.248");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx14a-reads-maya@example.test", "Maya", "Haddad", address: "198.51.100.249");
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx14a-reads-zeina@example.test", "Zeina Aoun", "CX14a Reads Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx14a-reads-karim@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 8, 1, today);
        await AssignAsync(coach, karimId, resources, today);

        // Read order: day week, week sessions, week sessions done, still here, follow, program.
        Assert.AreEqual((0, 0, 0, 0, 0, 0), await CX14aWeekReadsAsync(karim, CX14aTodayUrl), "a coach's client's day");
        Assert.AreEqual((0, 1, 1, 0, 0, 0), await CX14aWeekReadsAsync(karim, CX14aWeekUrl), "a coach's client's week");
        Assert.AreEqual((0, 0, 0, 0, 0, 0), await CX14aWeekReadsAsync(karim, CX14aUpcomingUrl), "a coach's client's upcoming");

        Assert.AreEqual((1, 0, 0, 0, 1, 1), await CX14aWeekReadsAsync(jad.Client, CX14aTodayUrl), "a logger's day");
        Assert.AreEqual((0, 1, 1, 0, 1, 1), await CX14aWeekReadsAsync(jad.Client, CX14aWeekUrl), "a logger's week");
        Assert.AreEqual((0, 0, 0, 0, 1, 0), await CX14aWeekReadsAsync(jad.Client, CX14aUpcomingUrl), "a logger's upcoming");

        await N9c1AskAndBookAsync(house.Space, maya);
        await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        Assert.AreEqual((1, 1, 1, 0, 1, 1), await CX14aWeekReadsAsync(maya.Client, CX14aTodayUrl), "a program's day");
        Assert.AreEqual((0, 1, 1, 0, 1, 1), await CX14aWeekReadsAsync(maya.Client, CX14aWeekUrl), "a program's week");
        Assert.AreEqual((0, 0, 0, 1, 0, 0), await CX14aWeekReadsAsync(maya.Client, CX14aUpcomingUrl), "a program's upcoming");
    }

    [TestMethod]
    public async Task CX14aTheStarterStaysOnTheDayItIsFinishedAndAReturningTraineeReadsOnlyTheirNewFollow()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a-end");
        await CX14aWeekStartsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx14a-end-talia@example.test", "Talia", "Wexford", address: "198.51.100.247");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);

        // All four done today: still shown today, finished, the last done today and its week with it; gone tomorrow.
        foreach (var session in sessions)
        {
            await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, session));
        }

        var day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            (true, 4, 4, (Guid?)null, (Guid?)sessions[3], true, (Guid?)null, (DateOnly?)today),
            (day.Finished, day.DoneCount, day.SessionCount, day.Due?.SessionId, day.DoneToday?.SessionId, day.WeekDoneToday,
                day.Next?.SessionId, day.FirstDoneOn));
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.IsNull((await CX14aDayAsync(talia.Client)).Starter);

        // Gone and back: the new profile follows nothing yet; its own follow starts clean, the old one's done sessions not
        // counted.
        await N9a1LeaveAsync(talia.Client, "Training elsewhere for now");
        var back = today.AddDays(8);
        N9b1FSetHouseDay(back);
        await AssertStatusAsync(await N9a1SignUpAsync(talia.Client, "cx14a-end-talia@example.test", "Talia", "Wexford"), HttpStatusCode.OK);
        Assert.IsNull((await CX14aDayAsync(talia.Client)).Starter);
        var again = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, back, Guid.NewGuid());
        Assert.AreNotEqual(follow.FollowId, again.FollowId);
        day = await CX14aStarterAsync(talia.Client);
        Assert.AreEqual(
            (again.FollowId, 0, false, (Guid?)sessions[0], back),
            (day.FollowId, day.DoneCount, day.Finished, day.Due?.SessionId, day.StartsOn));
    }

    // ---------- helpers ----------

    /// <summary>Makes the house's week start today, so this week is today to six days on.</summary>
    private async Task CX14aWeekStartsTodayAsync(Guid tenantId, DateOnly today) =>
        await Phase6ExecuteAsync(
            """UPDATE tenancy."Tenants" SET "WeekStartsOn" = @day WHERE "Id" = @id""",
            ("day", today.DayOfWeek.ToString()),
            ("id", tenantId));

    /// <summary>The trainee's chosen weekdays (CX13a's answers): those of <paramref name="days"/>.</summary>
    private static async Task CX14aChooseDaysAsync(HttpClient trainee, params DateOnly[] days) =>
        await CX13aChangedAsync(trainee, CX13aBody((await CX13aSelfAsync(trainee)).Version, days: CX13aDays(days)));

    private static Task<ClientTrainingDayResult> CX14aDayAsync(HttpClient trainee) =>
        ReadSliceAsync<ClientTrainingDayResult>(trainee, CX14aTodayUrl);

    private static async Task<ClientStarterDayView> CX14aStarterAsync(HttpClient trainee) =>
        (await CX14aDayAsync(trainee)).Starter ?? throw new AssertFailedException("Today holds no starter.");

    /// <summary>CX14a2's tagged reads on one read of <paramref name="url"/>, in the order its test names them.</summary>
    private async Task<(int, int, int, int, int, int)> CX14aWeekReadsAsync(HttpClient caller, string url)
    {
        RequiredTodayQueryCounter.Reset();
        await AssertStatusAsync(await caller.GetAsync(url), HttpStatusCode.OK);
        int Count(string tag) => RequiredTodayQueryCounter.ReadsTagged(tag).Commands;
        return (Count(TrainingApplicationService.DayWeekFinishesTag), Count(TrainingApplicationService.WeekSessionsTag),
            Count(TrainingApplicationService.WeekSessionsDoneTag), Count(TrainingApplicationService.UpcomingStillHereTag),
            Count(TrainingApplicationService.StarterDayFollowTag), Count(TrainingApplicationService.StarterDayProgramTag));
    }

    /// <summary>Today's read with each of <see cref="CX14aTags"/> counted.</summary>
    private async Task<(int[] Reads, ClientTrainingDayResult Day)> CX14aMeasuredAsync(HttpClient caller)
    {
        RequiredTodayQueryCounter.Reset();
        var day = await CX14aDayAsync(caller);
        return ([.. CX14aTags.Select(tag => RequiredTodayQueryCounter.ReadsTagged(tag).Commands)], day);
    }
}
