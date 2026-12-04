using System.Text.Json.Serialization;

namespace TB.Gym.Modules.Clients;

/// <summary>
/// The house's first weeks (CLI-030, the trainee fix plan's CX23a): each of the house's last twelve weeks, the people
/// whose sign-up took a place in it and what they did in their first four weeks, counts only, for the house's Owner
/// alone (the lead's call L34). The shape lives here beside This month's; the composition is in Infrastructure, because
/// only that layer may read the other modules.
/// </summary>
public interface ITraineeFirstWeeksService
{
    /// <summary>The house's last twelve weeks, this one included, newest first; null outside the house.</summary>
    Task<TraineeFirstWeeksView?> GetAsync(CancellationToken cancellationToken);
}

/// <summary>The first weeks on the house's calendar, of which <see cref="Today"/> is the house's day.</summary>
/// <param name="Rule">The rule's name, <see cref="TraineeCohortRule.Key"/>.</param>
/// <param name="Version">The rule's version, <see cref="TraineeCohortRule.Version"/>.</param>
public sealed record TraineeFirstWeeksView(
    string Rule,
    int Version,
    DateOnly Today,
    IReadOnlyList<TraineeFirstWeekView> Weeks);

/// <summary>
/// One house week of joiners, <c>[StartsOn, EndsOnExclusive)</c>. A week of none sends <see cref="Joined"/> 0 and no
/// count; one of one to four sends <see cref="Joined"/> null, <see cref="FewerThanFive"/> and no count, so nobody can
/// be picked out. A count left out is not written at all, so each defaults to null and the document marks it optional.
/// </summary>
public sealed record TraineeFirstWeekView(
    DateOnly StartsOn,
    DateOnly EndsOnExclusive,
    int? Joined,
    bool FewerThanFive,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? TrainedWeekOne = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? TwoDaysWeekOne = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? TrainedWeekTwo = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? EveryWeekOfFour = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? Asked = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TraineeCohortCountView? Paid = null)
{
    public static TraineeFirstWeekView Of(TraineeCohortWeek week)
    {
        ArgumentNullException.ThrowIfNull(week);
        var counts = week.Counts;
        return new TraineeFirstWeekView(
            week.StartsOn,
            week.EndsOnExclusive,
            week.Joined,
            week.FewerThanFive,
            View(counts?.TrainedWeekOne),
            View(counts?.TwoDaysWeekOne),
            View(counts?.TrainedWeekTwo),
            View(counts?.EveryWeekOfFour),
            View(counts?.Asked),
            View(counts?.Paid));
    }

    private static TraineeCohortCountView? View(TraineeCohortCount? count) =>
        count is null ? null : new TraineeCohortCountView(count.Count, count.SoFar);
}

/// <summary>How many of a week's joiners meet a measure; <paramref name="SoFar"/> while the number can still grow.</summary>
public sealed record TraineeCohortCountView(int Count, bool SoFar);
