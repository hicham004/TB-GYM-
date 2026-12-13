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
    /// A program running today: this house week's sessions the trainee can see, each lettered by its place in its own
    /// program week (TRN-052, the lead's call L313), the target their count and done those finished (L315); reached on the
    /// day the last of them was done. The week named is the program week of the named program's session planned today,
    /// else of its first session after today not yet done, else <paramref name="weekHoldingToday"/> (L314, TRN-007): a
    /// house week can hold the end of one program week and the start of the next.
    /// </summary>
    /// <param name="weekHoldingToday">The program week holding today by dates (TRN-007).</param>
    /// <param name="sessions">
    /// The week's sessions in order (by planned day, then place), each with its planned day, the day its workout was done,
    /// its program week and place there, and whether it is the named program's.
    /// </param>
    public static ClientWeekStandingView Program(
        string programName,
        int weekHoldingToday,
        int weeks,
        DateOnly today,
        DateOnly weekOf,
        IReadOnlyList<WeekStandingSession> sessions)
    {
        ArgumentNullException.ThrowIfNull(sessions);
        var end = weekOf.AddDays(7);
        var done = sessions.Count(item => item.DoneOn is not null);
        DateOnly? doneOn = sessions.Count > 0 && done == sessions.Count ? sessions.Max(item => item.DoneOn) : null;
        // Only the named program's sessions decide the week; another block's keep their own letters.
        var named = sessions.Where(item => item.OfProgram).ToArray();
        var week = named.FirstOrDefault(item => item.PlannedOn == today)?.Week
            ?? named.FirstOrDefault(item => item.PlannedOn > today && item.PlannedOn < end && item.DoneOn is null)?.Week
            ?? weekHoldingToday;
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
                .. sessions.Select(item => new ClientWeekPairView(
                    StarterWeek.Letter(item.Place),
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
/// <param name="Week">Its program week (1 first).</param>
/// <param name="Place">Its place among that week's sessions, from 0 (a session removed leaves no gap).</param>
/// <param name="OfProgram">It belongs to the program the standing names.</param>
public sealed record WeekStandingSession(DateOnly PlannedOn, DateOnly? DoneOn, int Week, int Place, bool OfProgram);
