using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX20a6, <see cref="HouseProgramDays"/> 1.0's fixed reference cases (TRN-044, the lead's calls
/// L174 to L176): the days a program needs, whether a trainee's chosen weekdays are followed (all or nothing for a block),
/// and where a week's sessions fall on them, the first on the first chosen day from the start and the rest spread as the
/// starter's week is spread. Every date is the tests' own.
/// </summary>
[TestClass]
public sealed class CX20HouseProgramDaysDomainTests
{
    /// <summary>A Monday.</summary>
    private static readonly DateOnly Monday = new(2026, 12, 7);

    private static readonly int[] ZeroAndThree = [0, 3];

    private static readonly DayOfWeek[] Every =
    [
        DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday,
        DayOfWeek.Saturday, DayOfWeek.Sunday,
    ];

    [TestMethod]
    public void CX20a6TheRuleIsPinnedByItsKeyAndVersion()
    {
        Assert.AreEqual(("HouseProgramDays", "1.0"), (HouseProgramDays.Key, HouseProgramDays.Version));
    }

    [TestMethod]
    public void CX20a6TheReferenceCasesPlaceAWeekAsThePlanDrawsIt()
    {
        var cases = new (DayOfWeek Start, DayOfWeek[] Chosen, int Sessions, int[] Offsets)[]
        {
            (DayOfWeek.Monday, [DayOfWeek.Thursday, DayOfWeek.Saturday], 2, [3, 5]),
            (DayOfWeek.Thursday, [DayOfWeek.Thursday, DayOfWeek.Saturday], 2, [0, 2]),
            (DayOfWeek.Friday, [DayOfWeek.Thursday, DayOfWeek.Saturday], 2, [1, 6]),
            (DayOfWeek.Wednesday, [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday, DayOfWeek.Saturday], 3, [0, 2, 5]),
            (DayOfWeek.Monday, Every, 3, [0, 2, 4]),
            (DayOfWeek.Monday, [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday], 2, [0, 4]),
            (DayOfWeek.Monday, [DayOfWeek.Thursday, DayOfWeek.Saturday], 1, [3]),
        };
        foreach (var (start, chosen, sessions, offsets) in cases)
        {
            CollectionAssert.AreEqual(
                offsets,
                HouseProgramDays.Offsets(On(start), chosen, sessions).ToArray(),
                $"{start}; {string.Join(", ", chosen)}; {sessions}");
        }
    }

    [TestMethod]
    public void CX20a6TheStartDayAndThreeDaysOnGiveZeroAndThreeOnEveryStartWeekday()
    {
        // The demo answers the start day's weekday and three days on, and is built on any day.
        foreach (var start in Every)
        {
            var day = On(start);
            CollectionAssert.AreEqual(
                ZeroAndThree,
                HouseProgramDays.Offsets(day, [day.DayOfWeek, day.AddDays(3).DayOfWeek], 2).ToArray(),
                $"started on a {start}");
        }
    }

    [TestMethod]
    public void CX20a6DaysNeededIsTheBusiestWeeksSessions()
    {
        Assert.AreEqual(2, HouseProgramDays.DaysNeeded([2]), "one week of two");
        Assert.AreEqual(3, HouseProgramDays.DaysNeeded([2, 3, 2]), "two, three and two");
        Assert.AreEqual(0, HouseProgramDays.DaysNeeded([]), "no week");
        Assert.AreEqual(0, HouseProgramDays.DaysNeeded([0, 0]), "no session");
        Assert.AreEqual(8, HouseProgramDays.DaysNeeded([8, 2]), "a week of eight");
    }

    [TestMethod]
    public void CX20a6FollowsAsksAtLeastOneDayAndAsManyAsTheBusiestWeek()
    {
        Assert.IsFalse(HouseProgramDays.Follows([], [2]), "no day chosen");
        Assert.IsFalse(HouseProgramDays.Follows([DayOfWeek.Thursday], [2]), "one day for a two-day week");
        Assert.IsTrue(HouseProgramDays.Follows([DayOfWeek.Thursday, DayOfWeek.Saturday], [2, 2]), "two for two");
        Assert.IsTrue(
            HouseProgramDays.Follows([DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday], [2, 3, 2]),
            "three days where one week holds three sessions");
        Assert.IsFalse(
            HouseProgramDays.Follows([DayOfWeek.Monday, DayOfWeek.Wednesday], [2, 3, 2]),
            "two days where one week holds three sessions");
        Assert.IsFalse(HouseProgramDays.Follows(Every, [8]), "seven days for a week of eight");
        Assert.IsTrue(HouseProgramDays.Follows([DayOfWeek.Monday, DayOfWeek.Monday, DayOfWeek.Friday], [2]), "a day named twice counts once");
        Assert.IsFalse(HouseProgramDays.Follows([DayOfWeek.Monday, DayOfWeek.Monday], [2]), "the same day twice is one day");
        Assert.IsTrue(HouseProgramDays.Follows([DayOfWeek.Monday], []), "a program with no session needs none");
    }

    [TestMethod]
    public void CX20a6EveryStartWeekdayPutsEachSessionOnAChosenWeekdayInOrder()
    {
        DayOfWeek[] chosen = [DayOfWeek.Tuesday, DayOfWeek.Thursday, DayOfWeek.Saturday, DayOfWeek.Sunday];
        foreach (var start in Every)
        {
            var day = On(start);
            for (var sessions = 1; sessions <= chosen.Length; sessions++)
            {
                var offsets = HouseProgramDays.Offsets(day, chosen, sessions);
                Assert.HasCount(sessions, offsets, $"{start}, {sessions}");
                Assert.IsTrue(offsets.All(offset => offset is >= 0 and <= 6), $"{start}, {sessions}: within the week");
                Assert.IsTrue(offsets.Zip(offsets.Skip(1)).All(pair => pair.First < pair.Second), $"{start}, {sessions}: in order");
                Assert.IsTrue(
                    offsets.All(offset => chosen.Contains(day.AddDays(offset).DayOfWeek)),
                    $"{start}, {sessions}: on chosen days");
                // The first session takes the first chosen day from the start.
                Assert.AreEqual(
                    Enumerable.Range(0, 7).First(ahead => chosen.Contains(day.AddDays(ahead).DayOfWeek)),
                    offsets[0],
                    $"{start}, {sessions}: the first chosen day");
            }
        }
    }

    [TestMethod]
    public void CX20a6WeeksOfTwoAndOfThreeSessionsUnderThreeDaysArePlacedEachOnItsOwn()
    {
        DayOfWeek[] chosen = [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday];
        int[][] expected = [[0, 4], [0, 2, 4]];
        CollectionAssert.AreEqual(expected[0], HouseProgramDays.Offsets(Monday, chosen, 2).ToArray(), "a week of two");
        CollectionAssert.AreEqual(expected[1], HouseProgramDays.Offsets(Monday, chosen, 3).ToArray(), "a week of three");
        Assert.IsEmpty(HouseProgramDays.Offsets(Monday, chosen, 0), "a week of none");
    }

    [TestMethod]
    public void CX20a6AWeekOfMoreSessionsThanDaysOrAnUnknownWeekdayIsRefused()
    {
        Assert.ThrowsExactly<ArgumentException>(() => HouseProgramDays.Offsets(Monday, [DayOfWeek.Thursday], 2));
        Assert.ThrowsExactly<ArgumentException>(() => HouseProgramDays.Offsets(Monday, [], 1));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => HouseProgramDays.Offsets(Monday, [(DayOfWeek)7], 1));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => HouseProgramDays.Offsets(Monday, [DayOfWeek.Monday], -1));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => HouseProgramDays.Follows([(DayOfWeek)9], [1]));
    }

    private static DateOnly On(DayOfWeek weekday) => Monday.AddDays(((int)weekday - (int)DayOfWeek.Monday + 7) % 7);
}
