namespace TB.Gym.Modules.Clients;

/// <summary>
/// Trainee first weeks v1 (CLI-030; the trainee fix plan's CX23a, the coachless plan's default 14 and its section 9):
/// what the house's trainees did in their first four weeks, counted by the house week they joined. Day 1 is the house
/// day their sign-up took a place of the house's week (CLI-024), and every measure looks at days 1 to 28 at most, asks
/// and payments included, so weeks compare. Pure: the reader passes house days, never instants, since the house's zone
/// and weeks are Tenancy's and this module reaches no other. Counts only, and a week of one to four joiners sends none
/// (CLI-013).
/// </summary>
public static class TraineeCohortRule
{
    public const string Key = "TraineeCohorts";

    public const int Version = 1;

    /// <summary>The house weeks the read sends, this one included, newest first.</summary>
    public const int WeeksShown = 12;

    /// <summary>Every measure's window ends on this day at the latest, day 1 being the join day.</summary>
    public const int WindowDays = 28;

    /// <summary>A week with joiners, but fewer than this, sends no number at all, so nobody can be picked out.</summary>
    public const int FewestJoinersCounted = 5;

    private const int DaysInWeek = 7;

    /// <summary>The first day of each week the read sends, this week's first, then back a week at a time.</summary>
    public static IReadOnlyList<DateOnly> WeekStarts(DateOnly thisWeekStartsOn) =>
        [.. Enumerable.Range(0, WeeksShown).Select(weeksBack => thisWeekStartsOn.AddDays(-DaysInWeek * weeksBack))];

    /// <summary>The last day, counted from the join day as day 1, that a measure looks at.</summary>
    public static int LastDayOf(TraineeCohortMeasure measure) => measure switch
    {
        TraineeCohortMeasure.TrainedWeekOne or TraineeCohortMeasure.TwoDaysWeekOne => DaysInWeek,
        TraineeCohortMeasure.TrainedWeekTwo => 2 * DaysInWeek,
        TraineeCohortMeasure.EveryWeekOfFour or TraineeCohortMeasure.Asked or TraineeCohortMeasure.Paid => WindowDays,
        _ => throw new ArgumentOutOfRangeException(nameof(measure), measure, "Not a measure of the first weeks."),
    };

    /// <summary>
    /// A measure of a week of joiners is "so far" until its window has closed for whoever joined on the week's last day:
    /// through that day plus the window's last day less one. From the day after no new day counts toward it, though a
    /// workout finished or removed late, or a receipt recorded late, still moves it on the day it was done or received.
    /// </summary>
    public static bool IsSoFar(DateOnly weekStartsOn, TraineeCohortMeasure measure, DateOnly today) =>
        today <= weekStartsOn.AddDays(DaysInWeek - 1 + LastDayOf(measure) - 1);

    /// <summary>One person's six measures, from their join day and the house days of what they did.</summary>
    public static TraineeFirstWeeks Measure(TraineeJoiner joiner)
    {
        ArgumentNullException.ThrowIfNull(joiner);
        bool Trained(int weekNumber) =>
            AnyWithin(joiner.WorkoutDays, joiner.JoinedOn, (weekNumber - 1) * DaysInWeek + 1, weekNumber * DaysInWeek);

        return new TraineeFirstWeeks(
            Trained(1),
            joiner.WorkoutDays.Where(day => IsWithin(day, joiner.JoinedOn, 1, DaysInWeek)).Distinct().Count() >= 2,
            Trained(2),
            Trained(1) && Trained(2) && Trained(3) && Trained(4),
            AnyWithin(joiner.AskDays, joiner.JoinedOn, 1, WindowDays),
            AnyWithin(joiner.PaymentDays, joiner.JoinedOn, 1, WindowDays));
    }

    /// <summary>
    /// A week of joiners on <paramref name="today"/>: none sends 0 and no count; one to four send neither their number
    /// nor a count; five or more send their number and each measure's count, "so far" while it can still grow.
    /// </summary>
    public static TraineeCohortWeek Week(DateOnly startsOn, IReadOnlyCollection<TraineeJoiner> joiners, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(joiners);
        var endsOnExclusive = startsOn.AddDays(DaysInWeek);
        if (joiners.Any(joiner => joiner.JoinedOn < startsOn || joiner.JoinedOn >= endsOnExclusive))
        {
            throw new ArgumentException("Every joiner of a week joined on one of its days.", nameof(joiners));
        }

        if (joiners.Count == 0)
        {
            return new TraineeCohortWeek(startsOn, endsOnExclusive, 0, false, null);
        }

        if (joiners.Count < FewestJoinersCounted)
        {
            return new TraineeCohortWeek(startsOn, endsOnExclusive, null, true, null);
        }

        var measured = joiners.Select(Measure).ToArray();
        TraineeCohortCount Count(TraineeCohortMeasure measure, Func<TraineeFirstWeeks, bool> holds) =>
            new(measured.Count(holds), IsSoFar(startsOn, measure, today));

        return new TraineeCohortWeek(
            startsOn,
            endsOnExclusive,
            joiners.Count,
            false,
            new TraineeCohortCounts(
                Count(TraineeCohortMeasure.TrainedWeekOne, person => person.TrainedWeekOne),
                Count(TraineeCohortMeasure.TwoDaysWeekOne, person => person.TwoDaysWeekOne),
                Count(TraineeCohortMeasure.TrainedWeekTwo, person => person.TrainedWeekTwo),
                Count(TraineeCohortMeasure.EveryWeekOfFour, person => person.EveryWeekOfFour),
                Count(TraineeCohortMeasure.Asked, person => person.Asked),
                Count(TraineeCohortMeasure.Paid, person => person.Paid)));
    }

    private static bool AnyWithin(IEnumerable<DateOnly> days, DateOnly joinedOn, int firstDay, int lastDay) =>
        days.Any(day => IsWithin(day, joinedOn, firstDay, lastDay));

    /// <summary>Whether a house day is one of days <paramref name="firstDay"/> to <paramref name="lastDay"/>, day 1 being the join day.</summary>
    private static bool IsWithin(DateOnly day, DateOnly joinedOn, int firstDay, int lastDay) =>
        day >= joinedOn.AddDays(firstDay - 1) && day <= joinedOn.AddDays(lastDay - 1);
}

/// <summary>The six measures of the first weeks (CLI-030), each with the last day it looks at (<see cref="TraineeCohortRule.LastDayOf"/>).</summary>
public enum TraineeCohortMeasure
{
    /// <summary>A finished workout on days 1 to 7.</summary>
    TrainedWeekOne = 1,

    /// <summary>Finished workouts on two different days within days 1 to 7.</summary>
    TwoDaysWeekOne = 2,

    /// <summary>A finished workout on days 8 to 14.</summary>
    TrainedWeekTwo = 3,

    /// <summary>A finished workout in each of days 1 to 7, 8 to 14, 15 to 21 and 22 to 28.</summary>
    EveryWeekOfFour = 4,

    /// <summary>An ask for Pro or Max on days 1 to 28.</summary>
    Asked = 5,

    /// <summary>Money received for a Pro or Max plan on days 1 to 28.</summary>
    Paid = 6,
}

/// <summary>One person who took a place of the house's week, and the house days of what they did.</summary>
/// <param name="JoinedOn">Day 1: the house day their sign-up took a place, inside its week.</param>
/// <param name="WorkoutDays">The house days of their finished workouts not discarded or removed, a day as often as it comes.</param>
/// <param name="AskDays">The house days they asked for Pro or Max.</param>
/// <param name="PaymentDays">The house days money was received for a Pro or Max plan of theirs.</param>
public sealed record TraineeJoiner(
    DateOnly JoinedOn,
    IReadOnlyCollection<DateOnly> WorkoutDays,
    IReadOnlyCollection<DateOnly> AskDays,
    IReadOnlyCollection<DateOnly> PaymentDays);

/// <summary>Whether one person meets each of the six measures (<see cref="TraineeCohortMeasure"/>).</summary>
public sealed record TraineeFirstWeeks(
    bool TrainedWeekOne,
    bool TwoDaysWeekOne,
    bool TrainedWeekTwo,
    bool EveryWeekOfFour,
    bool Asked,
    bool Paid);

/// <summary>A house week of joiners, <c>[StartsOn, EndsOnExclusive)</c>.</summary>
/// <param name="Joined">The week's places; null for one to four, so the number itself picks nobody out.</param>
/// <param name="FewerThanFive">One to four joined: nothing more is sent.</param>
/// <param name="Counts">The six counts; null with none joined and with fewer than five.</param>
public sealed record TraineeCohortWeek(
    DateOnly StartsOn,
    DateOnly EndsOnExclusive,
    int? Joined,
    bool FewerThanFive,
    TraineeCohortCounts? Counts);

/// <summary>A week's six counts, one per measure.</summary>
public sealed record TraineeCohortCounts(
    TraineeCohortCount TrainedWeekOne,
    TraineeCohortCount TwoDaysWeekOne,
    TraineeCohortCount TrainedWeekTwo,
    TraineeCohortCount EveryWeekOfFour,
    TraineeCohortCount Asked,
    TraineeCohortCount Paid);

/// <summary>How many of a week's joiners meet a measure; <paramref name="SoFar"/> while someone is still inside its window.</summary>
public sealed record TraineeCohortCount(int Count, bool SoFar);
