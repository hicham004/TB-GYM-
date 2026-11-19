using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T8, `WorkoutDay` v1 (TRN-035): the day a workout was done is the calendar day its start falls
/// on in the program's zone, or the house's for a workout of one's own, fixed reference instants in Beirut's winter and
/// summer time; a workout of one's own takes its day from the one instant it starts at, never from a second clock read.
/// </summary>
[TestClass]
public sealed class T8WorkoutDayDomainTests
{
    private const string Beirut = "Asia/Beirut";
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-0000000000a8");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-0000000000a8");

    [TestMethod]
    public void TheWorkoutDayRuleIsVersionOne() =>
        Assert.AreEqual(("WorkoutDay", 1), (WorkoutDayRule.Key, WorkoutDayRule.Version));

    /// <summary>In November Beirut is UTC+2: 21:59:59 UTC is 23:59:59 of the same day there, 22:00 UTC the next day.</summary>
    [TestMethod]
    public void TheDayChangesAtLocalMidnightInWinterTime()
    {
        Assert.AreEqual(
            (new DateOnly(2026, 11, 18), new DateOnly(2026, 11, 19), new DateOnly(2026, 11, 18)),
            (WorkoutDayRule.Of(new DateTimeOffset(2026, 11, 18, 21, 59, 59, TimeSpan.Zero), Beirut),
                WorkoutDayRule.Of(new DateTimeOffset(2026, 11, 18, 22, 0, 0, TimeSpan.Zero), Beirut),
                WorkoutDayRule.Of(new DateTimeOffset(2026, 11, 18, 22, 0, 0, TimeSpan.Zero), "UTC")));
    }

    /// <summary>In October, before the clock change, Beirut is UTC+3: 21:00 UTC is already the next day there.</summary>
    [TestMethod]
    public void TheDayChangesAtLocalMidnightInSummerTime()
    {
        Assert.AreEqual(
            (new DateOnly(2026, 10, 19), new DateOnly(2026, 10, 20)),
            (WorkoutDayRule.Of(new DateTimeOffset(2026, 10, 19, 20, 59, 0, TimeSpan.Zero), Beirut),
                WorkoutDayRule.Of(new DateTimeOffset(2026, 10, 19, 21, 0, 0, TimeSpan.Zero), Beirut)));
    }

    /// <summary>The session state policy's started day is this rule, so the program reads and the stored day agree.</summary>
    [TestMethod]
    public void TheSessionStatePolicysStartedDayIsTheRule()
    {
        foreach (var instant in new[]
                 {
                     new DateTimeOffset(2026, 11, 18, 21, 30, 0, TimeSpan.Zero),
                     new DateTimeOffset(2026, 11, 18, 22, 30, 0, TimeSpan.Zero),
                     new DateTimeOffset(2026, 10, 25, 0, 30, 0, TimeSpan.Zero),
                 })
        {
            Assert.AreEqual(WorkoutDayRule.Of(instant, Beirut), ClientSessionStatePolicy.StartedOn(instant, Beirut), $"{instant:O}");
        }
    }

    /// <summary>
    /// A workout of one's own started at 00:30 in Beirut is on that day, the day before in UTC, and its planned day is
    /// that same day, since nothing planned it.
    /// </summary>
    [TestMethod]
    public void AWorkoutOfOnesOwnTakesItsDayFromTheInstantItStarts()
    {
        var instant = new DateTimeOffset(2026, 11, 18, 22, 30, 0, TimeSpan.Zero);
        var own = WorkoutExecution.StartOwn(HouseId, ProfileId, Beirut, instant);

        Assert.AreEqual(
            (new DateOnly(2026, 11, 19), new DateOnly(2026, 11, 19), instant),
            (own.StartedOn, own.ScheduledDateSnapshot, own.StartedAtUtc));
        Assert.AreEqual(new DateOnly(2026, 11, 18), WorkoutExecution.StartOwn(HouseId, ProfileId, "UTC", instant).StartedOn);
    }
}
