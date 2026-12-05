namespace TB.Gym.Modules.Training;

/// <summary>
/// A trainee's house week against a target of their own, for the bar (PRG-009, R11, the trainee fix plan's CX14a). Pure:
/// Infrastructure says whose week it is (a program covering today first, then TB Gym's starter, else the logger's own) and
/// feeds the plain facts. It counts what was done against what the person set or follows, never a miss, a score, a
/// percentage or a streak. Every date is a house day, and a week is <c>[weekOf, weekOf + 7)</c>.
/// </summary>
public static class WeekStanding
{
    /// <summary>The starter's program week this house week holds, as `StarterWeek` read it.</summary>
    public static ClientWeekStandingView Starter(StarterWeekReading reading, string programName)
    {
        ArgumentNullException.ThrowIfNull(reading);
        var week = reading.ProgramWeek ?? throw new ArgumentException("The starter holds no program week this week.", nameof(reading));
        return new ClientWeekStandingView(
            WeekStandingKind.Starter,
            reading.WeekSessionCount,
            reading.WeekDoneCount,
            reading.WeekDoneOn,
            reading.Paused,
            programName,
            week,
            reading.WeekCount,
            [.. reading.WeekSessions.Select(item => new ClientWeekPairView(item.Letter, item.Day, item.Done, item.Moved))],
            StarterWeek.Key,
            StarterWeek.Version);
    }

    /// <summary>
    /// A program running today: this house week's sessions the trainee can see, lettered by their order in the week, the
    /// target their count, done those finished; reached on the day the last of them was done.
    /// </summary>
    /// <param name="sessions">The week's sessions in order, each with its planned day and the day its workout was done.</param>
    public static ClientWeekStandingView Program(
        string programName,
        int week,
        int weeks,
        DateOnly weekOf,
        IReadOnlyList<WeekStandingSession> sessions)
    {
        ArgumentNullException.ThrowIfNull(sessions);
        var end = weekOf.AddDays(7);
        var done = sessions.Count(item => item.DoneOn is not null);
        DateOnly? doneOn = sessions.Count > 0 && done == sessions.Count ? sessions.Max(item => item.DoneOn) : null;
        return new ClientWeekStandingView(
            WeekStandingKind.Program,
            sessions.Count,
            done,
            doneOn,
            false,
            programName,
            week,
            weeks,
            [
                .. sessions.Select((item, index) => new ClientWeekPairView(
                    StarterWeek.Letter(index),
                    item.DoneOn is { } on && (on < weekOf || on >= end) ? null : item.DoneOn ?? item.PlannedOn,
                    item.DoneOn is not null,
                    false)),
            ]);
    }

    /// <summary>
    /// Neither a program nor the starter: the days of this week with a finished workout (two on one day count once) against
    /// their days a week, reached on the day the target-th such day was.
    /// </summary>
    /// <param name="target">Their days a week; null with "not sure yet" or none, when nothing is ever reached.</param>
    /// <param name="trainedDays">The days of this house week with a finished workout.</param>
    public static ClientWeekStandingView Logger(int? target, IEnumerable<DateOnly> trainedDays)
    {
        ArgumentNullException.ThrowIfNull(trainedDays);
        if (target is < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(target), target, "A target is at least one day.");
        }

        DateOnly[] days = [.. trainedDays.Distinct().Order()];
        DateOnly? doneOn = target is { } needed && days.Length >= needed ? days[needed - 1] : null;
        return new ClientWeekStandingView(WeekStandingKind.Logger, target, days.Length, doneOn, false, null, null, null, []);
    }
}

/// <summary>A program's session of this house week, for <see cref="WeekStanding.Program"/>.</summary>
/// <param name="PlannedOn">Its planned day.</param>
/// <param name="DoneOn">The day its workout was done (`WorkoutDay` v1); null until finished.</param>
public sealed record WeekStandingSession(DateOnly PlannedOn, DateOnly? DoneOn);
