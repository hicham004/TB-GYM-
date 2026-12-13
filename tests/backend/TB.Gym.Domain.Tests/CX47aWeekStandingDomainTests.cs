using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX47a (TRN-052, the lead's calls L313 to L315): Today's bar letters a program's sessions by their
/// place in their own program week and names the program week of today's or the next session, so a house week holding
/// the end of one program week and the start of the next agrees with the program's card. Fixed reference dates: the house
/// week runs Monday 7 to Sunday 13 December 2026.
/// </summary>
[TestClass]
public sealed class CX47aWeekStandingDomainTests
{
    private const string Name = "Strength Base 1";

    private static readonly DateOnly MondayDec7 = new(2026, 12, 7);
    private static readonly DateOnly TuesdayDec8 = new(2026, 12, 8);
    private static readonly DateOnly WednesdayDec9 = new(2026, 12, 9);
    private static readonly DateOnly ThursdayDec10 = new(2026, 12, 10);
    private static readonly DateOnly FridayDec11 = new(2026, 12, 11);
    private static readonly DateOnly SaturdayDec12 = new(2026, 12, 12);
    private static readonly DateOnly SundayDec13 = new(2026, 12, 13);

    private static readonly string[] CAB = ["C", "A", "B"];

    private static readonly string[] CA = ["C", "A"];

    // ---------- a program started on another weekday than the house's first ----------

    [TestMethod]
    public void CX47aMirasWeekLettersWeekOnesDayBAndWeekTwosDayAAndNamesWeekTwo()
    {
        // Started Saturday 5 December on Tuesday and Saturday: week 1's Day B on Tuesday 8, done; week 2's Day A today.
        var standing = WeekStanding.Program(Name, 2, 4, SaturdayDec12, MondayDec7,
            [new(TuesdayDec8, TuesdayDec8, 1, 1, true), new(SaturdayDec12, null, 2, 0, true)]);

        Assert.AreEqual(
            (WeekStandingKind.Program, (int?)2, 1, (DateOnly?)null, Name, (int?)2, (int?)4),
            (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.ProgramName, standing.Week, standing.Weeks));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("B", TuesdayDec8, true, false), new ClientWeekPairView("A", SaturdayDec12, false, false) },
            standing.Pairs.ToArray());
    }

    [TestMethod]
    public void CX47aGhadisRestDayNamesTheComingProgramWeekThoughTheWeekHoldingTodayIsTheFirst()
    {
        // Started Friday 4 December on Friday and Monday; today, Thursday 10, rests. Week 1's Day B on Monday 7 done, week
        // 2's Day A on Friday 11.
        var standing = WeekStanding.Program(Name, 1, 4, ThursdayDec10, MondayDec7,
            [new(MondayDec7, MondayDec7, 1, 1, true), new(FridayDec11, null, 2, 0, true)]);

        Assert.AreEqual(((int?)2, (int?)2, 1), (standing.Week, standing.Target, standing.Done));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("B", MondayDec7, true, false), new ClientWeekPairView("A", FridayDec11, false, false) },
            standing.Pairs.ToArray());
    }

    // ---------- which session names the week ----------

    [TestMethod]
    public void CX47aTodaysSessionNamesTheWeekDoneOrNotBeforeTheNextOneInTheNextProgramWeek()
    {
        // Ghadi's shape on Monday 7: week 1's Day B done today, week 2's Day A next. Today's session's week, not the next's.
        var doneToday = WeekStanding.Program(Name, 1, 4, MondayDec7, MondayDec7,
            [new(MondayDec7, MondayDec7, 1, 1, true), new(FridayDec11, null, 2, 0, true)]);
        Assert.AreEqual((int?)1, doneToday.Week);

        // Two sessions today: the first's, in the order given (by day, then place).
        var twoToday = WeekStanding.Program(Name, 2, 4, SaturdayDec12, MondayDec7,
            [new(SaturdayDec12, null, 1, 1, true), new(SaturdayDec12, null, 2, 0, true)]);
        Assert.AreEqual((int?)1, twoToday.Week);
    }

    [TestMethod]
    public void CX47aWithNoSessionTodayOrLaterLeftToDoTheWeekHoldingTodayIsNamed()
    {
        // Both done before today, both of week 1: the week holding today (2) by dates, never the last session's.
        var allDone = WeekStanding.Program(Name, 2, 4, FridayDec11, MondayDec7,
            [new(MondayDec7, MondayDec7, 1, 0, true), new(WednesdayDec9, WednesdayDec9, 1, 1, true)]);
        Assert.AreEqual(((int?)2, 2, (DateOnly?)WednesdayDec9), (allDone.Week, allDone.Done, allDone.DoneOn));

        // A session after today already done early is passed over, and one still here before today names nothing.
        var passedOver = WeekStanding.Program(Name, 3, 4, ThursdayDec10, MondayDec7,
            [new(MondayDec7, null, 2, 0, true), new(SaturdayDec12, ThursdayDec10, 2, 1, true)]);
        Assert.AreEqual((int?)3, passedOver.Week);
    }

    // ---------- the letters ----------

    [TestMethod]
    public void CX47aASessionsLetterIsItsPlaceInItsProgramWeekWhateverItsOrderInTheHouseWeek()
    {
        var standing = WeekStanding.Program(Name, 2, 4, MondayDec7, MondayDec7,
            [new(WednesdayDec9, null, 2, 2, true), new(FridayDec11, null, 2, 0, true), new(SundayDec13, null, 2, 1, true)]);

        CollectionAssert.AreEqual(CAB, standing.Pairs.Select(item => item.Letter).ToArray());
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => WeekStanding.Program(Name, 1, 4, MondayDec7, MondayDec7,
            [new(MondayDec7, null, 1, -1, true)]));
    }

    [TestMethod]
    public void CX47aAnotherBlocksSessionKeepsItsOwnLetterAndNeverDecidesTheWeek()
    {
        // The last block's week-3 Day C today; the named program's week-1 Day A on Saturday. Each is lettered by its place in
        // its own week, and only the named program's session names the week.
        var standing = WeekStanding.Program(Name, 1, 4, ThursdayDec10, MondayDec7,
            [new(ThursdayDec10, null, 3, 2, false), new(SaturdayDec12, null, 1, 0, true)]);

        Assert.AreEqual(((int?)1, (int?)2), (standing.Week, standing.Target));
        CollectionAssert.AreEqual(CA, standing.Pairs.Select(item => item.Letter).ToArray());

        // With no session of the named program this house week, the week holding today stands.
        var none = WeekStanding.Program(Name, 1, 4, ThursdayDec10, MondayDec7, [new(FridayDec11, null, 4, 0, false)]);
        Assert.AreEqual(((int?)1, "A"), (none.Week, none.Pairs.Single().Letter));
    }

    // ---------- the count, as before ----------

    [TestMethod]
    public void CX47aAnEmptyWeekReachesNothingAndAWeekAllDoneIsDoneOnTheLastDayDone()
    {
        var empty = WeekStanding.Program(Name, 2, 4, MondayDec7, MondayDec7, []);
        Assert.AreEqual(((int?)0, 0, (DateOnly?)null, 0, (int?)2), (empty.Target, empty.Done, empty.DoneOn, empty.Pairs.Count, empty.Week));

        // Mira's week, Saturday's done late on Sunday: done on Sunday, the week still week 2.
        var done = WeekStanding.Program(Name, 2, 4, SundayDec13, MondayDec7,
            [new(TuesdayDec8, TuesdayDec8, 1, 1, true), new(SaturdayDec12, SundayDec13, 2, 0, true)]);
        Assert.AreEqual(((int?)2, 2, (DateOnly?)SundayDec13, (int?)2), (done.Target, done.Done, done.DoneOn, done.Week));
        CollectionAssert.AreEqual(new DateOnly?[] { TuesdayDec8, SundayDec13 }, done.Pairs.Select(item => item.Day).ToArray());
    }
}
