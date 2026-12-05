namespace TB.Gym.Modules.Training;

/// <summary>
/// StarterWeek 1.0 (TRN-039, the trainee fix plan's CX13a): where a starter's first week of sessions lands on a trainee's
/// chosen weekdays. Pure: Infrastructure feeds it the start day, the house week's first weekday (the space's
/// <c>WeekStartsOn</c>), the weekdays the trainee chose (from their own module, as plain values) and week 1's sessions in
/// order with their <c>dayOffset</c>. Every date is a house day. CX14a raises it to 2.0.
/// </summary>
public static class StarterWeek
{
    public const string Key = "StarterWeek";
    public const string Version = "1.0";

    /// <summary>
    /// The day a starter followed on <paramref name="today"/> starts: today when today is a chosen day, else the first
    /// chosen day after it (never more than six days on); null with no day chosen.
    /// </summary>
    public static DateOnly? StartDay(DateOnly today, IReadOnlyCollection<DayOfWeek> chosenDays)
    {
        var chosen = Chosen(chosenDays);
        if (chosen.Count == 0)
        {
            return null;
        }

        for (var ahead = 0; ahead < 7; ahead++)
        {
            var day = today.AddDays(ahead);
            if (chosen.Contains(day.DayOfWeek))
            {
                return day;
            }
        }

        throw new InvalidOperationException("A chosen weekday falls within a week.");
    }

    /// <summary>
    /// Each session's date, in the order the sessions come. Session A falls on <paramref name="startsOn"/>. With days
    /// chosen, the others go in order on chosen days after it within the start day's house week, taking the placement whose
    /// smallest gap is largest, the gap from the week's last session to the next house week's first chosen day counted
    /// too, the earliest winning a tie; a chosen day left over carries no session, and sessions left over go on the next
    /// house weeks' chosen days, the earliest first. With no day chosen, each session falls on its own weekday as the
    /// program writes it (its <c>dayOffset</c> from the house week's first day), in order, on the first such day after the
    /// session before it, a session written for the same day as the one before it falling with it.
    /// </summary>
    /// <param name="dayOffsets">Week 1's sessions in order, each its day in the program's week, 0 to 6.</param>
    public static IReadOnlyList<DateOnly> Place(
        DateOnly startsOn,
        DayOfWeek weekStartsOn,
        IReadOnlyCollection<DayOfWeek> chosenDays,
        IReadOnlyList<int> dayOffsets)
    {
        ArgumentNullException.ThrowIfNull(dayOffsets);
        if (!Enum.IsDefined(weekStartsOn))
        {
            throw new ArgumentOutOfRangeException(nameof(weekStartsOn), weekStartsOn, "A weekday the rule does not know.");
        }

        if (dayOffsets.Any(offset => offset is < 0 or > 6))
        {
            throw new ArgumentOutOfRangeException(nameof(dayOffsets), "A session's day in its week is 0 to 6.");
        }

        var chosen = Chosen(chosenDays);
        if (dayOffsets.Count == 0)
        {
            return [];
        }

        return chosen.Count == 0
            ? ByTheProgramsDays(startsOn, weekStartsOn, dayOffsets)
            : OnChosenDays(startsOn, weekStartsOn, chosen, dayOffsets.Count);
    }

    /// <summary>A session's letter by its place in the week: A, B, C…; past Z, its number.</summary>
    public static string Letter(int index) =>
        index switch
        {
            < 0 => throw new ArgumentOutOfRangeException(nameof(index), index, "A session's place is 0 or more."),
            < 26 => ((char)('A' + index)).ToString(),
            _ => (index + 1).ToString(System.Globalization.CultureInfo.InvariantCulture),
        };

    private static List<DateOnly> OnChosenDays(
        DateOnly startsOn,
        DayOfWeek weekStartsOn,
        HashSet<DayOfWeek> chosen,
        int sessions)
    {
        var dates = new List<DateOnly>(sessions) { startsOn };
        var nextWeek = StarterDaysRule.WeekOf(startsOn, weekStartsOn).AddDays(7);
        var slots = ChosenBetween(startsOn.AddDays(1), nextWeek, chosen);
        var rest = sessions - 1;
        if (rest == 0)
        {
            return dates;
        }

        if (rest <= slots.Count)
        {
            var nextFirst = ChosenBetween(nextWeek, nextWeek.AddDays(7), chosen)[0];
            dates.AddRange(WidestPlacement(startsOn, slots, rest, nextFirst));
            return dates;
        }

        // More sessions than the start day's week has room for: every chosen day of it, then the next weeks' in order.
        dates.AddRange(slots);
        rest -= slots.Count;
        for (var week = nextWeek; rest > 0; week = week.AddDays(7))
        {
            foreach (var day in ChosenBetween(week, week.AddDays(7), chosen).Take(rest))
            {
                dates.Add(day);
                rest--;
            }
        }

        return dates;
    }

    /// <summary>
    /// Of the ways to put <paramref name="count"/> sessions on <paramref name="slots"/>, in order, the one whose smallest
    /// gap (from <paramref name="first"/> through to <paramref name="nextFirst"/>) is largest; the earliest on a tie, as
    /// the ways are tried earliest first and only a strictly larger gap replaces the best.
    /// </summary>
    private static DateOnly[] WidestPlacement(DateOnly first, List<DateOnly> slots, int count, DateOnly nextFirst)
    {
        DateOnly[]? best = null;
        var bestGap = -1;
        var picked = new int[count];

        void Try(int position, int from)
        {
            if (position == count)
            {
                var previous = first;
                var smallest = int.MaxValue;
                foreach (var index in picked)
                {
                    smallest = Math.Min(smallest, slots[index].DayNumber - previous.DayNumber);
                    previous = slots[index];
                }

                smallest = Math.Min(smallest, nextFirst.DayNumber - previous.DayNumber);
                if (smallest > bestGap)
                {
                    bestGap = smallest;
                    best = [.. picked.Select(index => slots[index])];
                }

                return;
            }

            for (var index = from; index <= slots.Count - (count - position); index++)
            {
                picked[position] = index;
                Try(position + 1, index + 1);
            }
        }

        Try(0, 0);
        return best!;
    }

    private static List<DateOnly> ByTheProgramsDays(
        DateOnly startsOn,
        DayOfWeek weekStartsOn,
        IReadOnlyList<int> dayOffsets)
    {
        var dates = new List<DateOnly>(dayOffsets.Count) { startsOn };
        for (var index = 1; index < dayOffsets.Count; index++)
        {
            var previous = dates[index - 1];
            if (dayOffsets[index] == dayOffsets[index - 1])
            {
                dates.Add(previous);
                continue;
            }

            var weekday = (DayOfWeek)(((int)weekStartsOn + dayOffsets[index]) % 7);
            var day = previous.AddDays(1);
            while (day.DayOfWeek != weekday)
            {
                day = day.AddDays(1);
            }

            dates.Add(day);
        }

        return dates;
    }

    /// <summary>The chosen days from <paramref name="from"/> up to <paramref name="endExclusive"/>, earliest first.</summary>
    private static List<DateOnly> ChosenBetween(DateOnly from, DateOnly endExclusive, HashSet<DayOfWeek> chosen)
    {
        var days = new List<DateOnly>();
        for (var day = from; day < endExclusive; day = day.AddDays(1))
        {
            if (chosen.Contains(day.DayOfWeek))
            {
                days.Add(day);
            }
        }

        return days;
    }

    private static HashSet<DayOfWeek> Chosen(IReadOnlyCollection<DayOfWeek> chosenDays)
    {
        ArgumentNullException.ThrowIfNull(chosenDays);
        if (chosenDays.Any(day => !Enum.IsDefined(day)))
        {
            throw new ArgumentOutOfRangeException(nameof(chosenDays), "A weekday the rule does not know.");
        }

        return [.. chosenDays];
    }
}
