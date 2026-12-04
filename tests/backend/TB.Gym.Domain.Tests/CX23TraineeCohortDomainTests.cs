using TB.Gym.Modules.Clients;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX23a, trainee first weeks v1 (CLI-030): the reference cases of what one person did in their
/// first 28 house days, day 1 being the day their sign-up took a place, and how a week of joiners is counted, "so far"
/// and final, and silent under five. The house's weeks here start on Sunday, as a house may set them.
/// </summary>
[TestClass]
public sealed class CX23TraineeCohortDomainTests
{
    /// <summary>A Sunday, the first day of a house week.</summary>
    private static readonly DateOnly WeekStart = new(2027, 3, 21);

    /// <summary>Day 1 of the person measured below, the week's Tuesday.</summary>
    private static readonly DateOnly Joined = WeekStart.AddDays(2);

    [TestMethod]
    public void TheRuleIsNamedAndVersioned() =>
        Assert.AreEqual(("TraineeCohorts", 1), (TraineeCohortRule.Key, TraineeCohortRule.Version));

    [TestMethod]
    public void TwelveWeeksAreSentNewestFirstAWeekApart()
    {
        var starts = TraineeCohortRule.WeekStarts(WeekStart);

        Assert.HasCount(12, starts);
        Assert.AreEqual(WeekStart, starts[0], "This week comes first.");
        Assert.AreEqual(WeekStart.AddDays(-77), starts[^1], "The twelfth is eleven weeks back.");
        CollectionAssert.AreEqual(
            Enumerable.Range(0, 12).Select(weeksBack => WeekStart.AddDays(-7 * weeksBack)).ToArray(),
            starts.ToArray());
    }

    [TestMethod]
    public void EachMeasureLooksToItsOwnLastDay()
    {
        int[] lastDays =
        [
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.TrainedWeekOne),
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.TwoDaysWeekOne),
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.TrainedWeekTwo),
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.EveryWeekOfFour),
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.Asked),
            TraineeCohortRule.LastDayOf(TraineeCohortMeasure.Paid),
        ];

        Assert.AreEqual("7 7 14 28 28 28", string.Join(' ', lastDays));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => TraineeCohortRule.LastDayOf((TraineeCohortMeasure)0));
    }

    [TestMethod]
    public void AWorkoutOnDaySevenIsWeekOneAndOnDayEightWeekTwo()
    {
        var daySeven = Measure(workouts: [Day(7)]);
        var dayEight = Measure(workouts: [Day(8)]);

        Assert.IsTrue(daySeven.TrainedWeekOne);
        Assert.IsFalse(daySeven.TrainedWeekTwo);
        Assert.IsFalse(dayEight.TrainedWeekOne);
        Assert.IsTrue(dayEight.TrainedWeekTwo);
        Assert.IsFalse(Measure(workouts: [Day(15)]).TrainedWeekTwo, "Day 15 is week three.");
        Assert.IsFalse(Measure(workouts: [Day(0)]).TrainedWeekOne, "The day before joining is not day 1.");
    }

    [TestMethod]
    public void TwoDaysInWeekOneAreTwoDifferentDaysWithinItsSeven()
    {
        Assert.IsFalse(Measure(workouts: [Day(3), Day(3)]).TwoDaysWeekOne, "Two workouts on one day are one day.");
        Assert.IsTrue(Measure(workouts: [Day(1), Day(7)]).TwoDaysWeekOne);
        Assert.IsFalse(Measure(workouts: [Day(7), Day(8)]).TwoDaysWeekOne, "Day 8 is week two.");
        Assert.IsFalse(Measure(workouts: [Day(0), Day(1)]).TwoDaysWeekOne, "The day before joining does not count.");
    }

    [TestMethod]
    public void EveryWeekOfFourAsksForAWorkoutInEachOfTheFourWeeks()
    {
        Assert.IsTrue(Measure(workouts: [Day(1), Day(8), Day(15), Day(22)]).EveryWeekOfFour);
        Assert.IsTrue(Measure(workouts: [Day(7), Day(14), Day(21), Day(28)]).EveryWeekOfFour, "Each week's last day counts in it.");
        Assert.IsFalse(Measure(workouts: [Day(1), Day(8), Day(15)]).EveryWeekOfFour);
        Assert.IsFalse(Measure(workouts: [Day(1), Day(8), Day(15), Day(29)]).EveryWeekOfFour, "Day 29 is after the four weeks.");
        Assert.IsFalse(Measure(workouts: [Day(1), Day(2), Day(8), Day(15), Day(16)]).EveryWeekOfFour, "Week four is empty.");
    }

    [TestMethod]
    public void AnAskAndAPaymentCountOnDayTwentyEightAndNotOnDayTwentyNine()
    {
        var onDay28 = Measure(asks: [Day(28)], payments: [Day(28)]);
        var onDay29 = Measure(asks: [Day(29)], payments: [Day(29)]);
        var beforeDay1 = Measure(asks: [Day(0)], payments: [Day(0)]);

        Assert.IsTrue(onDay28.Asked);
        Assert.IsTrue(onDay28.Paid);
        Assert.IsFalse(onDay29.Asked);
        Assert.IsFalse(onDay29.Paid);
        Assert.IsFalse(beforeDay1.Asked, "Before joining is not in the first weeks.");
        Assert.IsFalse(beforeDay1.Paid);
        Assert.IsTrue(Measure(asks: [Day(1)]).Asked, "Day 1 counts.");
    }

    [TestMethod]
    public void NothingDoneIsNoMeasure() =>
        Assert.AreEqual(new TraineeFirstWeeks(false, false, false, false, false, false), Measure());

    [TestMethod]
    public void AWeekOfNoneSendsZeroAndOfOneToFourNeitherItsNumberNorACount()
    {
        var none = TraineeCohortRule.Week(WeekStart, [], WeekStart.AddDays(40));
        Assert.AreEqual(new TraineeCohortWeek(WeekStart, WeekStart.AddDays(7), 0, false, null), none);

        for (var joined = 1; joined <= 4; joined++)
        {
            var few = TraineeCohortRule.Week(WeekStart, Joiners(joined), WeekStart.AddDays(40));
            Assert.AreEqual(new TraineeCohortWeek(WeekStart, WeekStart.AddDays(7), null, true, null), few, $"{joined} joined.");
        }

        var five = TraineeCohortRule.Week(WeekStart, Joiners(5), WeekStart.AddDays(40));
        Assert.AreEqual(5, five.Joined);
        Assert.IsFalse(five.FewerThanFive);
        Assert.IsNotNull(five.Counts);
    }

    [TestMethod]
    public void AWeekOfSixCountsEachMeasureOncePerPerson()
    {
        TraineeJoiner[] joiners =
        [
            Joiner(WeekStart, workouts: [WeekStart, WeekStart, WeekStart.AddDays(6)]),
            Joiner(WeekStart.AddDays(6), workouts: [WeekStart.AddDays(12), WeekStart.AddDays(13)]),
            Joiner(WeekStart.AddDays(1), workouts: [WeekStart.AddDays(1), WeekStart.AddDays(8), WeekStart.AddDays(15), WeekStart.AddDays(22)]),
            Joiner(WeekStart.AddDays(3), asks: [WeekStart.AddDays(3), WeekStart.AddDays(9)], payments: [WeekStart.AddDays(10)]),
            Joiner(WeekStart.AddDays(3), asks: [WeekStart.AddDays(31)], payments: [WeekStart.AddDays(31)]),
            Joiner(WeekStart.AddDays(5)),
        ];

        var week = TraineeCohortRule.Week(WeekStart, joiners, WeekStart.AddDays(60));

        Assert.AreEqual(6, week.Joined);
        Assert.AreEqual(
            new TraineeCohortCounts(
                new TraineeCohortCount(3, false),
                new TraineeCohortCount(1, false),
                new TraineeCohortCount(2, false),
                new TraineeCohortCount(1, false),
                new TraineeCohortCount(1, false),
                new TraineeCohortCount(1, false)),
            week.Counts,
            "Week one: the first three; two days: the first alone; week two: the second and third; every week: the third; "
            + "asked and paid: the fourth, the fifth's on day 29.");
    }

    [TestMethod]
    public void AMeasureIsSoFarUntilItsWindowClosedForWhoeverJoinedOnTheWeeksLastDay()
    {
        // The week's last day is day 1 of its last joiner, so a seven-day window closes six days after it.
        AssertTurnsFinal(TraineeCohortMeasure.TrainedWeekOne, WeekStart.AddDays(13));
        AssertTurnsFinal(TraineeCohortMeasure.TwoDaysWeekOne, WeekStart.AddDays(13));
        AssertTurnsFinal(TraineeCohortMeasure.TrainedWeekTwo, WeekStart.AddDays(20));
        AssertTurnsFinal(TraineeCohortMeasure.EveryWeekOfFour, WeekStart.AddDays(34));
        AssertTurnsFinal(TraineeCohortMeasure.Asked, WeekStart.AddDays(34));
        AssertTurnsFinal(TraineeCohortMeasure.Paid, WeekStart.AddDays(34));

        var early = TraineeCohortRule.Week(WeekStart, Joiners(5), WeekStart.AddDays(12)).Counts!;
        var weekOneOver = TraineeCohortRule.Week(WeekStart, Joiners(5), WeekStart.AddDays(13)).Counts!;
        Assert.IsTrue(early.TrainedWeekOne.SoFar);
        Assert.IsFalse(weekOneOver.TrainedWeekOne.SoFar);
        Assert.IsFalse(weekOneOver.TwoDaysWeekOne.SoFar);
        Assert.IsTrue(weekOneOver.TrainedWeekTwo.SoFar);
        Assert.IsTrue(weekOneOver.Paid.SoFar);
    }

    [TestMethod]
    public void AJoinerOfAnotherWeekIsRefused()
    {
        Assert.ThrowsExactly<ArgumentException>(() =>
            TraineeCohortRule.Week(WeekStart, [Joiner(WeekStart.AddDays(7))], WeekStart.AddDays(10)));
        Assert.ThrowsExactly<ArgumentException>(() =>
            TraineeCohortRule.Week(WeekStart, [Joiner(WeekStart.AddDays(-1))], WeekStart.AddDays(10)));
        Assert.ThrowsExactly<ArgumentNullException>(() => TraineeCohortRule.Measure(null!));
    }

    private static void AssertTurnsFinal(TraineeCohortMeasure measure, DateOnly firstFinalDay)
    {
        Assert.IsTrue(TraineeCohortRule.IsSoFar(WeekStart, measure, firstFinalDay.AddDays(-1)), $"{measure} the day before.");
        Assert.IsFalse(TraineeCohortRule.IsSoFar(WeekStart, measure, firstFinalDay), $"{measure} on its day.");
    }

    /// <summary>Day n of the person who joined on <see cref="Joined"/>, day 1 being the join day.</summary>
    private static DateOnly Day(int n) => Joined.AddDays(n - 1);

    private static TraineeFirstWeeks Measure(
        DateOnly[]? workouts = null,
        DateOnly[]? asks = null,
        DateOnly[]? payments = null) =>
        TraineeCohortRule.Measure(Joiner(Joined, workouts, asks, payments));

    private static TraineeJoiner Joiner(
        DateOnly joinedOn,
        DateOnly[]? workouts = null,
        DateOnly[]? asks = null,
        DateOnly[]? payments = null) =>
        new(joinedOn, workouts ?? [], asks ?? [], payments ?? []);

    private static TraineeJoiner[] Joiners(int count) =>
        [.. Enumerable.Range(0, count).Select(index => Joiner(WeekStart.AddDays(index % 7)))];
}
