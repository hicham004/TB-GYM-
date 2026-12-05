using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX13a, StarterWeek 1.0 (TRN-039): the start day is today when today is chosen, else the next
/// chosen day; session A falls on it; the others take the chosen days of the start day's house week that leave the
/// largest smallest gap, the gap to the next house week's first chosen day counted and the earliest winning a tie;
/// sessions left over go on the next weeks' chosen days; and with no days kept each session falls on its own weekday from
/// the start day on. Fixed reference dates: Monday 7 December 2026 to Sunday 20 December 2026.
/// </summary>
[TestClass]
public sealed class CX13StarterWeekDomainTests
{
    private static readonly DateOnly SaturdayDec5 = new(2026, 12, 5);
    private static readonly DateOnly SundayDec6 = new(2026, 12, 6);
    private static readonly DateOnly MondayDec7 = new(2026, 12, 7);
    private static readonly DateOnly TuesdayDec8 = new(2026, 12, 8);
    private static readonly DateOnly WednesdayDec9 = new(2026, 12, 9);
    private static readonly DateOnly ThursdayDec10 = new(2026, 12, 10);
    private static readonly DateOnly FridayDec11 = new(2026, 12, 11);
    private static readonly DateOnly SaturdayDec12 = new(2026, 12, 12);
    private static readonly DateOnly MondayDec14 = new(2026, 12, 14);
    private static readonly DateOnly TuesdayDec15 = new(2026, 12, 15);
    private static readonly DateOnly WednesdayDec16 = new(2026, 12, 16);
    private static readonly DateOnly ThursdayDec17 = new(2026, 12, 17);

    private static readonly DayOfWeek[] ThursdaySaturday = [DayOfWeek.Thursday, DayOfWeek.Saturday];
    private static readonly DayOfWeek[] MondayTuesdayFriday = [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Friday];
    private static readonly DayOfWeek[] MondayWednesdayFriday = [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday];
    private static readonly DayOfWeek[] MondayThursday = [DayOfWeek.Monday, DayOfWeek.Thursday];
    private static readonly DayOfWeek[] TuesdayThursday = [DayOfWeek.Tuesday, DayOfWeek.Thursday];
    private static readonly DayOfWeek[] EveryDay = Enum.GetValues<DayOfWeek>();
    private static readonly int[] TwoSessions = [0, 3];
    private static readonly int[] ThreeSessions = [0, 2, 4];
    private static readonly int[] LetterPlaces = [0, 1, 2, 25, 26];

    /// <summary>CX14a raised the rule to 2.0, which places week 1 as 1.0 did: every case below stands unchanged.</summary>
    [TestMethod]
    public void CX13TheRuleIsNamedAndVersioned() =>
        Assert.AreEqual(("StarterWeek", "2.0"), (StarterWeek.Key, StarterWeek.Version));

    [TestMethod]
    public void CX13ThursdayAndSaturdayFromAWednesdayGiveThursdayAndSaturday()
    {
        var start = StarterWeek.StartDay(WednesdayDec9, ThursdaySaturday);
        Assert.AreEqual(ThursdayDec10, start, "Wednesday is not chosen: the start day is Thursday.");
        CollectionAssert.AreEqual(
            new[] { ThursdayDec10, SaturdayDec12 },
            StarterWeek.Place(start!.Value, DayOfWeek.Monday, ThursdaySaturday, TwoSessions).ToArray());
    }

    [TestMethod]
    public void CX13StartedTodayOnAnUnchosenWednesdayWithThursdayAndSaturdayGivesWednesdayAndSaturday() =>
        // Thursday would leave a day's gap; Saturday leaves three, and five to the next Thursday.
        CollectionAssert.AreEqual(
            new[] { WednesdayDec9, SaturdayDec12 },
            StarterWeek.Place(WednesdayDec9, DayOfWeek.Monday, ThursdaySaturday, TwoSessions).ToArray());

    [TestMethod]
    public void CX13MondayTuesdayAndFridayFromAMondayGiveMondayAndFridayNeverTuesday()
    {
        var start = StarterWeek.StartDay(MondayDec7, MondayTuesdayFriday);
        Assert.AreEqual(MondayDec7, start, "Monday is chosen: the start day is today.");
        CollectionAssert.AreEqual(
            new[] { MondayDec7, FridayDec11 },
            StarterWeek.Place(start!.Value, DayOfWeek.Monday, MondayTuesdayFriday, TwoSessions).ToArray());
    }

    [TestMethod]
    public void CX13EveryDayChosenPutsTwoSessionsOnMondayAndThursday() =>
        // Thursday and Friday both leave three days at the least; the earlier wins.
        CollectionAssert.AreEqual(
            new[] { MondayDec7, ThursdayDec10 },
            StarterWeek.Place(MondayDec7, DayOfWeek.Monday, EveryDay, TwoSessions).ToArray());

    [TestMethod]
    public void CX13ThreeSessionsFallOnMondayWednesdayAndFriday() =>
        CollectionAssert.AreEqual(
            new[] { MondayDec7, WednesdayDec9, FridayDec11 },
            StarterWeek.Place(MondayDec7, DayOfWeek.Monday, MondayWednesdayFriday, ThreeSessions).ToArray());

    [TestMethod]
    public void CX13SessionsLeftOverGoFirstOnTheNextHouseWeeksChosenDays()
    {
        // Three sessions on Monday and Thursday from a Monday: the third on the next Monday.
        CollectionAssert.AreEqual(
            new[] { MondayDec7, ThursdayDec10, MondayDec14 },
            StarterWeek.Place(MondayDec7, DayOfWeek.Monday, MondayThursday, ThreeSessions).ToArray());

        // From a Thursday the week holds no chosen day after it: both others go on the next week's, in order.
        CollectionAssert.AreEqual(
            new[] { ThursdayDec10, MondayDec14, ThursdayDec17 },
            StarterWeek.Place(ThursdayDec10, DayOfWeek.Monday, MondayThursday, ThreeSessions).ToArray());

        // Five sessions on two days run into a third week.
        CollectionAssert.AreEqual(
            new[] { MondayDec7, ThursdayDec10, MondayDec14, ThursdayDec17, new DateOnly(2026, 12, 21) },
            StarterWeek.Place(MondayDec7, DayOfWeek.Monday, MondayThursday, [0, 1, 2, 3, 4]).ToArray());
    }

    [TestMethod]
    public void CX13AStartInTheNextHouseWeekPlacesTheRestInThatWeek()
    {
        // On a Saturday, with Tuesday and Thursday chosen, the start day is the next house week's Tuesday.
        var start = StarterWeek.StartDay(SaturdayDec12, TuesdayThursday);
        Assert.AreEqual(TuesdayDec15, start);
        CollectionAssert.AreEqual(
            new[] { TuesdayDec15, ThursdayDec17 },
            StarterWeek.Place(start!.Value, DayOfWeek.Monday, TuesdayThursday, TwoSessions).ToArray());
    }

    [TestMethod]
    public void CX13AHouseWeekStartingOnSaturdayDecidesWhichDaysAreInTheStartWeek()
    {
        DayOfWeek[] chosen = [DayOfWeek.Sunday, DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Thursday];

        // The week runs Saturday 5 to Friday 11: Wednesday leaves three days either side, to the next Sunday too.
        CollectionAssert.AreEqual(
            new[] { SundayDec6, WednesdayDec9 },
            StarterWeek.Place(SundayDec6, DayOfWeek.Saturday, chosen, TwoSessions).ToArray());

        // Where the week starts on Monday, that Sunday ends its week: session B goes on the next week's first chosen day.
        CollectionAssert.AreEqual(
            new[] { SundayDec6, MondayDec7 },
            StarterWeek.Place(SundayDec6, DayOfWeek.Monday, chosen, TwoSessions).ToArray());

        // A Saturday start is the first day of its week there.
        Assert.AreEqual(SaturdayDec5, StarterWeek.StartDay(SaturdayDec5, [DayOfWeek.Saturday, DayOfWeek.Tuesday]));
        CollectionAssert.AreEqual(
            new[] { SaturdayDec5, TuesdayDec8 },
            StarterWeek.Place(SaturdayDec5, DayOfWeek.Saturday, [DayOfWeek.Saturday, DayOfWeek.Tuesday], TwoSessions).ToArray());
    }

    [TestMethod]
    public void CX13WithNoDaysKeptEachSessionFallsOnItsOwnWeekdayFromTheStartDay()
    {
        // A program written for Monday and Thursday (dayOffset 0 and 3) started on a Tuesday: Tuesday and Thursday.
        CollectionAssert.AreEqual(
            new[] { TuesdayDec8, ThursdayDec10 },
            StarterWeek.Place(TuesdayDec8, DayOfWeek.Monday, [], TwoSessions).ToArray());

        // Started on a Friday: Friday and the next Thursday.
        CollectionAssert.AreEqual(
            new[] { FridayDec11, ThursdayDec17 },
            StarterWeek.Place(FridayDec11, DayOfWeek.Monday, [], TwoSessions).ToArray());

        // In order: Monday, Tuesday and Thursday started on a Wednesday give Wednesday, the next Tuesday and its Thursday.
        CollectionAssert.AreEqual(
            new[] { WednesdayDec9, TuesdayDec15, ThursdayDec17 },
            StarterWeek.Place(WednesdayDec9, DayOfWeek.Monday, [], [0, 1, 3]).ToArray());

        // Two sessions written for one day fall on one day.
        CollectionAssert.AreEqual(
            new[] { MondayDec7, WednesdayDec9, WednesdayDec9 },
            StarterWeek.Place(MondayDec7, DayOfWeek.Monday, [], [0, 2, 2]).ToArray());

        // No day chosen, no start day.
        Assert.IsNull(StarterWeek.StartDay(WednesdayDec16, []));
    }

    [TestMethod]
    public void CX13OneSessionFallsOnTheStartDayAndEachSessionHasItsLetter()
    {
        CollectionAssert.AreEqual(
            new[] { WednesdayDec9 },
            StarterWeek.Place(WednesdayDec9, DayOfWeek.Monday, MondayThursday, [3]).ToArray());
        Assert.IsEmpty(StarterWeek.Place(WednesdayDec9, DayOfWeek.Monday, MondayThursday, []));
        Assert.AreEqual("A,B,C,Z,27", string.Join(',', LetterPlaces.Select(StarterWeek.Letter)));
    }

    [TestMethod]
    public void CX13TheRuleRefusesWhatItDoesNotKnow()
    {
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterWeek.Place(MondayDec7, DayOfWeek.Monday, MondayThursday, [0, 7]));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterWeek.Place(MondayDec7, DayOfWeek.Monday, [(DayOfWeek)9], TwoSessions));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterWeek.Place(MondayDec7, (DayOfWeek)7, MondayThursday, TwoSessions));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => StarterWeek.Letter(-1));
    }
}
