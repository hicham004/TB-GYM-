using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX14a, StarterWeek 2.0 (TRN-039): each house week holds one program week, a missed session is
/// due ("still here") until its week ends and is placed first the next, moves and paused weeks count, a session finished
/// early frees its day, and next looks through later weeks as if every session placed before them were finished. Fixed
/// reference dates: the house week runs Monday to Sunday from Monday 7 December 2026 unless a case says otherwise. The
/// program is three weeks of Day A (written for its week's Monday) and Day B (its Thursday).
/// </summary>
[TestClass]
public sealed class CX14aStarterWeekDomainTests
{
    private static readonly DateOnly SaturdayDec5 = new(2026, 12, 5);
    private static readonly DateOnly SundayDec6 = new(2026, 12, 6);
    private static readonly DateOnly MondayDec7 = new(2026, 12, 7);
    private static readonly DateOnly TuesdayDec8 = new(2026, 12, 8);
    private static readonly DateOnly WednesdayDec9 = new(2026, 12, 9);
    private static readonly DateOnly ThursdayDec10 = new(2026, 12, 10);
    private static readonly DateOnly FridayDec11 = new(2026, 12, 11);
    private static readonly DateOnly SaturdayDec12 = new(2026, 12, 12);
    private static readonly DateOnly SundayDec13 = new(2026, 12, 13);
    private static readonly DateOnly MondayDec14 = new(2026, 12, 14);
    private static readonly DateOnly TuesdayDec15 = new(2026, 12, 15);
    private static readonly DateOnly WednesdayDec16 = new(2026, 12, 16);
    private static readonly DateOnly ThursdayDec17 = new(2026, 12, 17);
    private static readonly DateOnly FridayDec18 = new(2026, 12, 18);
    private static readonly DateOnly MondayDec21 = new(2026, 12, 21);
    private static readonly DateOnly TuesdayDec22 = new(2026, 12, 22);
    private static readonly DateOnly ThursdayDec24 = new(2026, 12, 24);
    private static readonly DateOnly FridayDec25 = new(2026, 12, 25);

    private static readonly DayOfWeek[] MondayThursday = [DayOfWeek.Monday, DayOfWeek.Thursday];
    private static readonly DayOfWeek[] TuesdayFriday = [DayOfWeek.Tuesday, DayOfWeek.Friday];
    private static readonly DayOfWeek[] WednesdaySaturday = [DayOfWeek.Wednesday, DayOfWeek.Saturday];
    private static readonly DayOfWeek[] ThursdaySaturday = [DayOfWeek.Thursday, DayOfWeek.Saturday];
    private static readonly DayOfWeek[] MondayWednesdayFriday = [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday];
    private static readonly DayOfWeek[] SundayWednesday = [DayOfWeek.Sunday, DayOfWeek.Wednesday];
    private static readonly DayOfWeek[] NoDays = [];

    private static readonly Guid A1 = Id(1, 0);
    private static readonly Guid B1 = Id(1, 1);
    private static readonly Guid A2 = Id(2, 0);
    private static readonly Guid B2 = Id(2, 1);
    private static readonly Guid A3 = Id(3, 0);
    private static readonly Guid B3 = Id(3, 1);

    /// <summary>Three weeks of Day A on the week's Monday (offset 0) and Day B on its Thursday (offset 3).</summary>
    private static readonly StarterWeekSession[] ThreeWeeks =
    [
        new(A1, 1, 0), new(B1, 1, 3), new(A2, 2, 0), new(B2, 2, 3), new(A3, 3, 0), new(B3, 3, 3),
    ];

    [TestMethod]
    public void CX14aTheRuleIsNamedAndVersioned() =>
        Assert.AreEqual(("StarterWeek", "2.0", 8), (StarterWeek.Key, StarterWeek.Version, StarterWeek.WeeksAhead));

    [TestMethod]
    public void CX14aTwoChosenDaysAndAStartMidWeekPlaceTheWeekAndNameTheDueAndTheNext()
    {
        // Wednesday and Saturday, followed on a Wednesday: Day A today, Day B on Saturday.
        var today = Read(WednesdayDec9, WednesdayDec9, WednesdaySaturday);
        AssertPlaced(today, (A1, "A", WednesdayDec9, false), (B1, "B", SaturdayDec12, false));
        Assert.AreEqual((A1, WednesdayDec9, false), Short(today.Due));
        Assert.AreEqual((B1, SaturdayDec12, false), Short(today.Next));
        Assert.AreEqual(
            (MondayDec7, false, (int?)1, 3, 2, 0, false, 0, 6, false),
            (today.WeekOf, today.Paused, today.ProgramWeek, today.WeekCount, today.WeekSessionCount, today.WeekDoneCount,
                today.NewWeek, today.DoneCount, today.SessionCount, today.Finished));

        // Day A done today: done today, nothing due, Saturday next.
        var done = Read(WednesdayDec9, WednesdayDec9, WednesdaySaturday, Done((A1, WednesdayDec9)));
        Assert.IsNull(done.Due);
        Assert.AreEqual((A1, WednesdayDec9, false), Short(done.DoneToday));
        Assert.AreEqual((false, 1, 1, (DateOnly?)WednesdayDec9), (done.WeekDoneToday, done.WeekDoneCount, done.DoneCount, done.FirstDoneOn));

        // Thursday, a free day: nothing due; Saturday, Day B due.
        Assert.IsNull(Read(ThursdayDec10, WednesdayDec9, WednesdaySaturday, Done((A1, WednesdayDec9))).Due);
        Assert.AreEqual(
            (B1, SaturdayDec12, false),
            Short(Read(SaturdayDec12, WednesdayDec9, WednesdaySaturday, Done((A1, WednesdayDec9))).Due));
    }

    [TestMethod]
    public void CX14aAStartOnTheWeeksLastChosenDayPlacesOneSessionAndTheOtherNextWeekBesideAFreeDay()
    {
        // Tuesday and Friday, followed on a Wednesday: it starts on Friday, the week's last chosen day.
        var startsOn = StarterWeek.StartDay(WednesdayDec9, TuesdayFriday)!.Value;
        Assert.AreEqual(FridayDec11, startsOn);
        var friday = Read(FridayDec11, startsOn, TuesdayFriday);
        AssertPlaced(friday, (A1, "A", FridayDec11, false));
        Assert.AreEqual((A1, FridayDec11, false), Short(friday.Due));
        Assert.AreEqual((B1, TuesdayDec15, false), Short(friday.Next));

        // Next week holds week 1's Day B alone, Friday free; it is a new week with a session to come.
        var monday = Read(MondayDec14, startsOn, TuesdayFriday, Done((A1, FridayDec11)));
        AssertPlaced(monday, (B1, "B", TuesdayDec15, false));
        Assert.AreEqual(((int?)1, true, (B1, TuesdayDec15, false)), (monday.ProgramWeek, monday.NewWeek, Short(monday.Next)));
        Assert.IsNull(monday.Due);

        // The week after holds week 2 on Tuesday and Friday.
        AssertPlaced(
            Read(MondayDec21, startsOn, TuesdayFriday, Done((A1, FridayDec11), (B1, TuesdayDec15))),
            (A2, "A", TuesdayDec22, false),
            (B2, "B", FridayDec25, false));
    }

    [TestMethod]
    public void CX14aStartTodayInsteadOnADayNotChosenPutsDayAOnTodayAndSpreadsTheOther() =>
        // Thursday and Saturday chosen, started on Wednesday: Thursday would leave one day, Saturday three.
        AssertPlaced(Read(WednesdayDec9, WednesdayDec9, ThursdaySaturday), (A1, "A", WednesdayDec9, false), (B1, "B", SaturdayDec12, false));

    [TestMethod]
    public void CX14aThreeChosenDaysAndATwoSessionWeekLeaveTheMiddleDayFree()
    {
        var wednesday = Read(WednesdayDec9, MondayDec7, MondayWednesdayFriday, Done((A1, MondayDec7)));
        AssertPlaced(wednesday, (A1, "A", MondayDec7, true), (B1, "B", FridayDec11, false));
        Assert.IsNull(wednesday.Due);
        Assert.AreEqual((B1, FridayDec11, false), Short(wednesday.Next));

        var monday = Read(MondayDec14, MondayDec7, MondayWednesdayFriday, Done((A1, MondayDec7), (B1, FridayDec11)));
        AssertPlaced(monday, (A2, "A", MondayDec14, false), (B2, "B", FridayDec18, false));
        Assert.AreEqual(((int?)2, (A2, MondayDec14, false)), (monday.ProgramWeek, Short(monday.Due)));
    }

    [TestMethod]
    public void CX14aWithNoChosenDaysEachSessionFallsOnItsOwnWeekdayDayAOnTheStartDay()
    {
        // Started on a Tuesday: Day A that day, Day B on its Thursday; next week on its Monday and Thursday.
        var tuesday = Read(TuesdayDec8, TuesdayDec8, NoDays);
        AssertPlaced(tuesday, (A1, "A", TuesdayDec8, false), (B1, "B", ThursdayDec10, false));
        Assert.AreEqual((B1, ThursdayDec10, false), Short(tuesday.Next));
        AssertPlaced(
            Read(MondayDec14, TuesdayDec8, NoDays, Done((A1, TuesdayDec8), (B1, ThursdayDec10))),
            (A2, "A", MondayDec14, false),
            (B2, "B", ThursdayDec17, false));

        // Started on a Friday, after Thursday: Day B waits for next week's Thursday alone, and week 2 for the week after.
        var friday = Read(FridayDec11, FridayDec11, NoDays);
        AssertPlaced(friday, (A1, "A", FridayDec11, false));
        Assert.AreEqual((B1, ThursdayDec17, false), Short(friday.Next));
        AssertPlaced(Read(MondayDec14, FridayDec11, NoDays, Done((A1, FridayDec11))), (B1, "B", ThursdayDec17, false));
        AssertPlaced(
            Read(MondayDec21, FridayDec11, NoDays, Done((A1, FridayDec11), (B1, ThursdayDec17))),
            (A2, "A", MondayDec21, false),
            (B2, "B", ThursdayDec24, false));
    }

    [TestMethod]
    public void CX14aASessionMissedOnMondayIsDueAllWeekAndPlacedFirstTheNext()
    {
        var tuesday = Read(TuesdayDec8, MondayDec7, MondayThursday);
        Assert.AreEqual((A1, MondayDec7, true), Short(tuesday.Due));
        Assert.AreEqual((B1, ThursdayDec10, false), Short(tuesday.Next));
        Assert.AreEqual((DateOnly?)WednesdayDec9, tuesday.MoveTo, "Move it to tomorrow, which holds nothing.");

        // On Sunday, Day B missed too: the earliest is still here; next is week 2, as if both were done.
        var sunday = Read(SundayDec13, MondayDec7, MondayThursday);
        Assert.AreEqual((A1, MondayDec7, true), Short(sunday.Due));
        Assert.AreEqual((A2, MondayDec14, false), Short(sunday.Next));
        Assert.AreEqual(0, sunday.DoneCount, "Nothing counts a miss.");

        // The next week places week 1 again, Day A first: due today, not still here.
        var monday = Read(MondayDec14, MondayDec7, MondayThursday);
        AssertPlaced(monday, (A1, "A", MondayDec14, false), (B1, "B", ThursdayDec17, false));
        Assert.AreEqual(((int?)1, (A1, MondayDec14, false)), (monday.ProgramWeek, Short(monday.Due)));
        Assert.IsNull(monday.MoveTo);
    }

    [TestMethod]
    public void CX14aAMoveThisWeekFreesTheOldDayAndStandsOnTheNew()
    {
        // Day A missed on Monday, moved to today, Tuesday: due today, Monday holds nothing.
        var today = Read(TuesdayDec8, MondayDec7, MondayThursday, moves: Moves((A1, TuesdayDec8)));
        AssertPlaced(today, (A1, "A", TuesdayDec8, false), (B1, "B", ThursdayDec10, false));
        Assert.AreEqual((A1, TuesdayDec8, false), Short(today.Due));
        Assert.IsTrue(today.Due!.Moved);
        Assert.IsNull(today.MoveTo);

        // Moved to Wednesday instead: nothing due today, Day A next.
        var later = Read(TuesdayDec8, MondayDec7, MondayThursday, moves: Moves((A1, WednesdayDec9)));
        Assert.IsNull(later.Due);
        Assert.AreEqual((A1, WednesdayDec9, false), Short(later.Next));
    }

    [TestMethod]
    public void CX14aAMoveFromTheWeeksLastDayIntoTheNextStandsThereAloneWithNothingOfTheNextProgramWeek()
    {
        var moves = Moves((B1, MondayDec14));
        var done = Done((A1, MondayDec7));

        // On Sunday, Day B missed and moved to Monday: gone from this week, next on Monday.
        var sunday = Read(SundayDec13, MondayDec7, MondayThursday, done, moves: moves);
        AssertPlaced(sunday, (A1, "A", MondayDec7, true));
        Assert.IsNull(sunday.Due);
        Assert.AreEqual((B1, MondayDec14, false), Short(sunday.Next));

        // Monday: it is due there, Thursday stays free, and week 2 waits for the week after.
        var monday = Read(MondayDec14, MondayDec7, MondayThursday, done, moves: moves);
        AssertPlaced(monday, (B1, "B", MondayDec14, false));
        Assert.AreEqual(((int?)1, (B1, MondayDec14, false), (A2, MondayDec21, false)), (monday.ProgramWeek, Short(monday.Due), Short(monday.Next)));
    }

    [TestMethod]
    public void CX14aAMoveWhoseWeekPassedWithTheSessionUnfinishedNoLongerCounts() =>
        // Day B moved to Friday and not done: next week carries it to its first chosen day.
        AssertPlaced(
            Read(MondayDec14, MondayDec7, MondayThursday, Done((A1, MondayDec7)), moves: Moves((B1, FridayDec11))),
            (B1, "B", MondayDec14, false));

    [TestMethod]
    public void CX14aChosenDaysChangedAfterAMoveKeepTheMovesDate()
    {
        // Day A missed, moved to Wednesday, then the days changed to Wednesday and Saturday: Day A keeps Wednesday,
        // Day B takes Saturday, and Day A's own day, the start day, holds nothing.
        var changed = Read(TuesdayDec8, MondayDec7, WednesdaySaturday, moves: Moves((A1, WednesdayDec9)));
        AssertPlaced(changed, (A1, "A", WednesdayDec9, false), (B1, "B", SaturdayDec12, false));
        Assert.IsNull(changed.Due);

        // Changed to Monday and Wednesday: Wednesday is Day A's, so Day B waits for next week.
        AssertPlaced(
            Read(TuesdayDec8, MondayDec7, [DayOfWeek.Monday, DayOfWeek.Wednesday], moves: Moves((A1, WednesdayDec9))),
            (A1, "A", WednesdayDec9, false));
    }

    [TestMethod]
    public void CX14aAPausedWeekPlacesNothingAndNextLooksPastIt()
    {
        var done = Done((A1, MondayDec7), (B1, ThursdayDec10));
        DateOnly[] paused = [MondayDec14];
        var monday = Read(MondayDec14, MondayDec7, MondayThursday, done, paused);
        Assert.AreEqual((true, 0, (int?)2, false), (monday.Paused, monday.Placed.Count, monday.ProgramWeek, monday.NewWeek));
        Assert.IsNull(monday.Due);
        Assert.AreEqual((A2, MondayDec21, false), Short(monday.Next));

        // From the Sunday before, next looks across the paused week.
        Assert.AreEqual((A2, MondayDec21, false), Short(Read(SundayDec13, MondayDec7, MondayThursday, done, paused).Next));
    }

    [TestMethod]
    public void CX14aASessionDoneEarlyFreesItsDayAndASessionDoneTwiceCountsOnce()
    {
        // Day B done on Tuesday: on Tuesday it is done today and week 1 is done; Thursday holds nothing.
        var done = Done((A1, MondayDec7), (B1, TuesdayDec8));
        var tuesday = Read(TuesdayDec8, MondayDec7, MondayThursday, done);
        Assert.AreEqual(((B1, TuesdayDec8, false), true, 2, 2), (Short(tuesday.DoneToday), tuesday.WeekDoneToday, tuesday.WeekDoneCount, tuesday.DoneCount));
        var wednesday = Read(WednesdayDec9, MondayDec7, MondayThursday, done);
        AssertPlaced(wednesday, (A1, "A", MondayDec7, true), (B1, "B", TuesdayDec8, true));
        Assert.IsNull(wednesday.Due);
        Assert.AreEqual((A2, MondayDec14, false), Short(wednesday.Next));

        // Day A finished twice: once, on its first day.
        var twice = Read(WednesdayDec9, MondayDec7, MondayThursday, Done((A1, MondayDec7), (A1, WednesdayDec9)));
        Assert.AreEqual((1, (DateOnly?)MondayDec7), (twice.DoneCount, twice.FirstDoneOn));
        Assert.IsNull(twice.DoneToday);
        Assert.AreEqual((B1, ThursdayDec10, false), Short(twice.Next));
    }

    [TestMethod]
    public void CX14aTheLastSessionFinishesTheStarterWithNoNext()
    {
        var done = Done(
            (A1, MondayDec7), (B1, ThursdayDec10), (A2, MondayDec14), (B2, ThursdayDec17), (A3, MondayDec21), (B3, ThursdayDec24));
        var last = Read(ThursdayDec24, MondayDec7, MondayThursday, done);
        Assert.AreEqual(
            (true, (DateOnly?)ThursdayDec24, (DateOnly?)MondayDec7, 6, 6, (int?)3, 2, 2, true),
            (last.Finished, last.FinishedOn, last.FirstDoneOn, last.DoneCount, last.SessionCount, last.ProgramWeek,
                last.WeekSessionCount, last.WeekDoneCount, last.WeekDoneToday));
        Assert.AreEqual((B3, ThursdayDec24, false), Short(last.DoneToday));
        Assert.IsNull(last.Next);
        Assert.IsNull(last.Due);

        // A house week on, it is still finished on Thursday, and the week holds no program week.
        var after = Read(MondayDec21.AddDays(7), MondayDec7, MondayThursday, done);
        Assert.AreEqual((true, (DateOnly?)ThursdayDec24, (int?)null, 0), (after.Finished, after.FinishedOn, after.ProgramWeek, after.Placed.Count));
    }

    [TestMethod]
    public void CX14aNextLooksAtMostEightWeeksAhead()
    {
        // Every week of the next eight paused: no next within reach.
        DateOnly[] eight = [.. Enumerable.Range(1, 8).Select(week => MondayDec7.AddDays(7 * week))];
        var paused = Read(SundayDec13, MondayDec7, MondayThursday, Done((A1, MondayDec7), (B1, ThursdayDec10)), eight);
        Assert.IsNull(paused.Next);

        // Seven paused: the eighth week's Monday.
        var seven = Read(SundayDec13, MondayDec7, MondayThursday, Done((A1, MondayDec7), (B1, ThursdayDec10)), eight[..7]);
        Assert.AreEqual((A2, MondayDec7.AddDays(56), false), Short(seven.Next));
    }

    [TestMethod]
    public void CX14aAHouseWeekStartingOnSaturdayHoldsSundayAndWednesday()
    {
        var sunday = Read(SundayDec6, SundayDec6, SundayWednesday, weekStartsOn: DayOfWeek.Saturday);
        Assert.AreEqual(SaturdayDec5, sunday.WeekOf);
        AssertPlaced(sunday, (A1, "A", SundayDec6, false), (B1, "B", WednesdayDec9, false));

        // Saturday 12 starts the next week: a new week, week 2 on Sunday and Wednesday.
        var saturday = Read(SaturdayDec12, SundayDec6, SundayWednesday, Done((A1, SundayDec6), (B1, WednesdayDec9)), weekStartsOn: DayOfWeek.Saturday);
        AssertPlaced(saturday, (A2, "A", SundayDec13, false), (B2, "B", WednesdayDec16, false));
        Assert.AreEqual((true, (A2, SundayDec13, false)), (saturday.NewWeek, Short(saturday.Next)));
        Assert.IsNull(saturday.Due);
    }

    [TestMethod]
    public void CX14aBeirutsMarchClockChangeOnAChosenDayChangesNothing()
    {
        // Lebanon's clocks go forward on Sunday 28 March 2027: a house day is a date, so Day B stands on it.
        var wednesday = new DateOnly(2027, 3, 24);
        var clockChange = new DateOnly(2027, 3, 28);
        var reading = Read(clockChange, wednesday, SundayWednesday);
        AssertPlaced(reading, (A1, "A", wednesday, false), (B1, "B", clockChange, false));
        Assert.AreEqual((B1, clockChange, false), Short(reading.Due));
    }

    [TestMethod]
    public void CX14aMoveToIsTheFirstFreeDayAfterTodayOutsideAPausedWeekWithinSix()
    {
        // Wednesday, Day A still here: Thursday holds Day B, so Friday.
        Assert.AreEqual((DateOnly?)FridayDec11, Read(WednesdayDec9, MondayDec7, MondayThursday, paused: [MondayDec14]).MoveTo);

        // Sunday, next week paused: no day within six.
        Assert.IsNull(Read(SundayDec13, MondayDec7, MondayThursday, paused: [MondayDec14]).MoveTo);

        // Sunday, both missed: next week as it stands carries Day A itself to Monday, so Monday ("Move it to Monday").
        Assert.AreEqual((DateOnly?)MondayDec14, Read(SundayDec13, MondayDec7, MondayThursday).MoveTo);
    }

    [TestMethod]
    public void CX14aTheMovesChecksAskForASessionThisWeekAndADayNoOtherHolds()
    {
        var input = Input(TuesdayDec8, MondayDec7, MondayThursday);

        // Day A still here: Wednesday is free, Thursday is Day B's; week 2 is not this week's.
        Assert.IsNull(StarterWeek.MoveRefusal(input, A1, WednesdayDec9));
        Assert.AreEqual(StarterMoveRefusal.DayTaken, StarterWeek.MoveRefusal(input, A1, ThursdayDec10));
        Assert.AreEqual(StarterMoveRefusal.NotThisWeek, StarterWeek.MoveRefusal(input, A2, WednesdayDec9));
        Assert.AreEqual(StarterMoveRefusal.NotThisWeek, StarterWeek.MoveRefusal(input, Guid.NewGuid(), WednesdayDec9));

        // Day B placed later this week moves too; a day on which a session was done today is taken.
        var doneToday = Input(TuesdayDec8, MondayDec7, MondayThursday, Done((A1, TuesdayDec8)));
        Assert.AreEqual(StarterMoveRefusal.DayTaken, StarterWeek.MoveRefusal(doneToday, B1, TuesdayDec8));
        Assert.IsNull(StarterWeek.MoveRefusal(doneToday, B1, WednesdayDec9));

        // Sunday, both missed: into next week, Monday is Day A's there as things stand, Tuesday is free.
        var sunday = Input(SundayDec13, MondayDec7, MondayThursday);
        Assert.AreEqual(StarterMoveRefusal.DayTaken, StarterWeek.MoveRefusal(sunday, B1, MondayDec14));
        Assert.IsNull(StarterWeek.MoveRefusal(sunday, B1, TuesdayDec15));

        // Moved into next week, Day B is still this week's to move again; a session left over is not.
        var moved = Input(SundayDec13, MondayDec7, MondayThursday, Done((A1, MondayDec7)), moves: Moves((B1, MondayDec14)));
        Assert.IsNull(StarterWeek.MoveRefusal(moved, B1, TuesdayDec15));
        StarterWeekSession[] threeAWeek = [new(A1, 1, 0), new(B1, 1, 2), new(A2, 1, 4)];
        var leftOver = new StarterWeekInput(
            MondayDec7, DayOfWeek.Monday, MondayDec7, MondayThursday, threeAWeek, [], [], new Dictionary<Guid, DateOnly>());
        Assert.AreEqual(StarterMoveRefusal.NotThisWeek, StarterWeek.MoveRefusal(leftOver, A2, TuesdayDec8));
        Assert.AreEqual("A,B,C", string.Join(',', StarterWeek.Read(leftOver).Placed.Select(item => item.Letter).Append(
            StarterWeek.Read(leftOver with { Today = MondayDec14, Finishes = Done((A1, MondayDec7), (B1, ThursdayDec10)) }).Placed[0].Letter)));
    }

    [TestMethod]
    public void CX14aTheRevealPlacesWeekOneAsTodayDoes()
    {
        // Monday, Wednesday and Friday, started on a Friday: the week holds Day A alone; the next spreads Day B and Day C to
        // Monday and Friday, as that week places them.
        CollectionAssert.AreEqual(
            new[] { FridayDec11, MondayDec14, FridayDec18 },
            StarterWeek.Place(FridayDec11, DayOfWeek.Monday, MondayWednesdayFriday, [0, 2, 4]).ToArray());
        StarterWeekSession[] weekOne = [new(A1, 1, 0), new(B1, 1, 2), new(A2, 1, 4)];
        var input = new StarterWeekInput(
            MondayDec14, DayOfWeek.Monday, FridayDec11, MondayWednesdayFriday, weekOne, Done((A1, FridayDec11)), [],
            new Dictionary<Guid, DateOnly>());
        CollectionAssert.AreEqual(new[] { MondayDec14, FridayDec18 }, StarterWeek.Read(input).Placed.Select(item => item.Day).ToArray());
    }

    [TestMethod]
    public void CX14aTheRuleRefusesWhatItDoesNotKnow()
    {
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => StarterWeek.Read(Input(MondayDec7, MondayDec7, [(DayOfWeek)9])));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterWeek.Read(Input(MondayDec7, MondayDec7, MondayThursday) with { WeekStartsOn = (DayOfWeek)7 }));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterWeek.Read(Input(MondayDec7, MondayDec7, MondayThursday) with { Sessions = [new(A1, 1, 7)] }));
        Assert.ThrowsExactly<ArgumentException>(
            () => StarterWeek.Read(Input(MondayDec7, MondayDec7, MondayThursday) with { Sessions = [new(A1, 1, 0), new(A1, 1, 3)] }));
    }

    private static Guid Id(int week, int place) => new(week, (short)place, 0, new byte[8]);

    private static StarterWeekFinish[] Done(params (Guid Session, DateOnly On)[] finishes) =>
        [.. finishes.Select(item => new StarterWeekFinish(item.Session, item.On))];

    private static Dictionary<Guid, DateOnly> Moves(params (Guid Session, DateOnly To)[] moves) =>
        moves.ToDictionary(item => item.Session, item => item.To);

    private static StarterWeekInput Input(
        DateOnly today,
        DateOnly startsOn,
        DayOfWeek[] chosen,
        StarterWeekFinish[]? done = null,
        DateOnly[]? paused = null,
        Dictionary<Guid, DateOnly>? moves = null,
        DayOfWeek weekStartsOn = DayOfWeek.Monday) =>
        new(today, weekStartsOn, startsOn, chosen, ThreeWeeks, done ?? [], paused ?? [], moves ?? new Dictionary<Guid, DateOnly>());

    private static StarterWeekReading Read(
        DateOnly today,
        DateOnly startsOn,
        DayOfWeek[] chosen,
        StarterWeekFinish[]? done = null,
        DateOnly[]? paused = null,
        Dictionary<Guid, DateOnly>? moves = null,
        DayOfWeek weekStartsOn = DayOfWeek.Monday) =>
        StarterWeek.Read(Input(today, startsOn, chosen, done, paused, moves, weekStartsOn));

    private static (Guid, DateOnly, bool)? Short(StarterWeekDay? day) => day is null ? null : (day.SessionId, day.Day, day.StillHere);

    private static void AssertPlaced(StarterWeekReading reading, params (Guid Session, string Letter, DateOnly Day, bool Done)[] expected) =>
        CollectionAssert.AreEqual(
            expected,
            reading.Placed.Select(item => (item.SessionId, item.Letter, item.Day, item.Done)).ToArray(),
            string.Join(", ", reading.Placed.Select(item => $"{item.Letter}{item.Week} {item.Day:ddd d}")));
}
