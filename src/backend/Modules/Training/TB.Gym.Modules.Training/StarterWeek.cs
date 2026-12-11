namespace TB.Gym.Modules.Training;

/// <summary>
/// StarterWeek 2.0 (TRN-039, the trainee fix plan's CX13a and CX14a): where a starter's sessions land on a trainee's house
/// weeks. Pure: Infrastructure feeds it the house's today and week start (the space's <c>WeekStartsOn</c>), the follow's
/// start day, the weekdays the trainee chose (from their own module, as plain values), the starter's sessions in order
/// with their program week and <c>dayOffset</c>, the days each was finished (TRN-035), the paused weeks and the moved
/// sessions (CX11a3's). Every date is a house day, and a week is <c>[weekOf, weekOf + 7)</c>.
/// <para>
/// Each house week holds one program week: the lowest with a session not finished when the house week began. Its sessions
/// not finished then go, in order, on the week's chosen days on or after the start day (Day A on the start day itself in
/// the start day's week), the first on the first such day and the others spread to leave the largest smallest gap, the gap
/// to the next week's first chosen day counted, the earliest winning a tie; a chosen day left over carries no session, and
/// a session left over waits for the next week, where it is placed first with nothing of the next program week beside it.
/// With no day chosen each session falls on its own weekday as the program writes it, in order. A moved session stands on
/// its new day in the week that day falls in and its old day holds nothing; a move whose week has passed with the session
/// unfinished no longer counts. A paused week places nothing. A session finished before its placed day counts as done and
/// frees its day. 1.0 placed week 1 for the reveal alone; 2.0 places it the same way.
/// </para>
/// </summary>
public static class StarterWeek
{
    public const string Key = "StarterWeek";
    public const string Version = "2.0";

    /// <summary>How many house weeks after this one <see cref="StarterWeekReading.Next"/> looks through.</summary>
    public const int WeeksAhead = 8;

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
    /// Each session's date, in the order the sessions come, for a follow starting on <paramref name="startsOn"/> with
    /// nothing finished, paused or moved: the reveal's week 1 (CX13a), placed as Today places it. Session A falls on
    /// <paramref name="startsOn"/>; sessions the start day's week has no room for go on the next weeks, each placed as
    /// that week places what is left.
    /// </summary>
    /// <param name="dayOffsets">Week 1's sessions in order, each its day in the program's week, 0 to 6.</param>
    public static IReadOnlyList<DateOnly> Place(
        DateOnly startsOn,
        DayOfWeek weekStartsOn,
        IReadOnlyCollection<DayOfWeek> chosenDays,
        IReadOnlyList<int> dayOffsets)
    {
        ArgumentNullException.ThrowIfNull(dayOffsets);
        EnsureWeekday(weekStartsOn);
        EnsureOffsets(dayOffsets);
        var chosen = Chosen(chosenDays);
        if (dayOffsets.Count == 0)
        {
            return [];
        }

        var engine = new Engine(
            startsOn,
            weekStartsOn,
            chosen,
            [.. dayOffsets.Select(_ => 1)],
            [.. dayOffsets],
            new DateOnly?[dayOffsets.Count],
            []);
        var dates = new DateOnly?[dayOffsets.Count];
        var finished = new bool[dayOffsets.Count];
        // Every week places at least one session, so this ends.
        for (var week = engine.StartWeek; dates.Any(date => date is null); week = week.AddDays(7))
        {
            foreach (var (index, day) in engine.PlaceWeek(week, finished).Final)
            {
                dates[index] = day;
                finished[index] = true;
            }
        }

        return [.. dates.Select(date => date!.Value)];
    }

    /// <summary>A session's letter by its place in its week: A, B, C…; past Z, its number.</summary>
    public static string Letter(int index) =>
        index switch
        {
            < 0 => throw new ArgumentOutOfRangeException(nameof(index), index, "A session's place is 0 or more."),
            < 26 => ((char)('A' + index)).ToString(),
            _ => (index + 1).ToString(System.Globalization.CultureInfo.InvariantCulture),
        };

    /// <summary>
    /// The follow's house week as of <see cref="StarterWeekInput.Today"/>: the program week it holds, the sessions placed
    /// on it, the session due (placed today, else the earliest placed on an earlier day and not finished: still here), what
    /// was done today, the next session (this week, or a later one placed as if every session placed before it were
    /// finished, paused weeks skipped, at most <see cref="WeeksAhead"/> weeks on), the week's count and the follow's.
    /// </summary>
    public static StarterWeekReading Read(StarterWeekInput input)
    {
        var state = State.Of(input);
        var engine = state.Engine;
        var today = input.Today;
        var weekOf = StarterDaysRule.WeekOf(today, input.WeekStartsOn);
        var current = state.Current;
        var programWeek = engine.ProgramWeek(state.FinishedAtWeekStart);

        var placed = current.Final.Select(item => state.Day(item.Index, item.Day, today)).ToArray();
        var due = placed.Where(item => !item.Done && item.Day == today).Select(item => item.Index).FirstOrDefault(-1);
        if (due < 0)
        {
            due = placed.Where(item => !item.Done && item.Day < today).Select(item => item.Index).FirstOrDefault(-1);
        }

        var doneToday = Enumerable.Range(0, state.Count).LastOrDefault(index => state.DoneOn[index] == today, -1);
        var weekDoneToday = doneToday >= 0 && state.WeekDoneOn(engine.Weeks[doneToday]) == today;
        var next = Next(state, current, today, weekOf);
        var weekSessions = programWeek is { } week ? engine.Weeks.Count(item => item == week) : 0;
        var weekDone = programWeek is { } held
            ? Enumerable.Range(0, state.Count).Count(index => engine.Weeks[index] == held && state.DoneOn[index] is not null)
            : 0;
        var doneCount = state.DoneOn.Count(day => day is not null);
        var finished = state.Count > 0 && doneCount == state.Count;
        var doneDays = state.DoneOn.Where(day => day is not null).Select(day => day!.Value).ToArray();
        var dueDay = due >= 0 ? placed.Single(item => item.Index == due) : null;
        var heldSessions = programWeek is { } heldWeek
            ? Enumerable.Range(0, state.Count)
                .Where(index => engine.Weeks[index] == heldWeek)
                .Select(index => state.Pair(index, weekOf, placed.FirstOrDefault(item => item.Index == index)))
                .ToArray()
            : [];
        // The week's last needed session, once every one of its program week is done; never in a week that places nothing.
        DateOnly? weekDoneOn = programWeek is { } doneWeek && current.Final.Count > 0 ? state.WeekDoneOn(doneWeek) : null;
        return new StarterWeekReading(
            weekOf,
            engine.IsPaused(weekOf),
            programWeek,
            engine.Weeks.Length == 0 ? 0 : engine.Weeks.Max(),
            weekSessions,
            weekDone,
            [.. placed.Select(item => item.View)],
            dueDay?.View,
            doneToday >= 0 ? state.View(doneToday, today, moved: false, today) : null,
            weekDoneToday,
            next,
            dueDay is { StillHere: true } ? MoveTo(state, dueDay.Index, today) : null,
            today == weekOf && placed.Any(item => !item.Done && item.Day > today),
            doneCount,
            state.Count,
            finished,
            doneDays.Length == 0 ? null : doneDays.Min(),
            finished ? doneDays.Max() : null,
            heldSessions,
            weekDoneOn);
    }

    /// <summary>
    /// A session finished on <see cref="StarterWeekInput.Today"/> (the day it was done) as the finish names it (CX14a): its
    /// letter, and whether it came back, read as things stood before it was done: placed on an earlier day of this week
    /// (still here), or placed in an earlier house week and missed there (carried). A session done early, or on its day,
    /// did not come back. Null for a session the starter does not hold.
    /// </summary>
    public static StarterSessionFinishReading? ReadFinish(StarterWeekInput input, Guid sessionId)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(input.Finishes);
        var before = State.Of(input with { Finishes = [.. input.Finishes.Where(finish => finish.SessionId != sessionId)] });
        var index = before.IndexOf(sessionId);
        if (index < 0)
        {
            return null;
        }

        var today = input.Today;
        var weekOf = StarterDaysRule.WeekOf(today, input.WeekStartsOn);
        var cameBack = before.Current.Final.Any(item => item.Index == index && item.Day < today);
        for (var week = before.Engine.StartWeek; week < weekOf && !cameBack; week = week.AddDays(7))
        {
            bool[] finishedThen = [.. before.DoneOn.Select(day => day is { } done && done < week)];
            cameBack = before.Engine.PlaceWeek(week, finishedThen).Final.Any(item => item.Index == index);
        }

        return new StarterSessionFinishReading(before.LetterAt(index), cameBack);
    }

    /// <summary>
    /// Why a session may not be moved to <paramref name="movedTo"/> (CX14a's two checks on CX11a3's move), or null when it
    /// may: <see cref="StarterMoveRefusal.NotThisWeek"/> unless it is placed or still here this week (a session this week
    /// moved into the next counts as this week's); <see cref="StarterMoveRefusal.DayTaken"/> when another session stands on
    /// that day, this week as placed or done, or next week as things stand with nothing more finished.
    /// </summary>
    public static StarterMoveRefusal? MoveRefusal(StarterWeekInput input, Guid sessionId, DateOnly movedTo)
    {
        var state = State.Of(input);
        var index = state.IndexOf(sessionId);
        if (index < 0 || state.DoneOn[index] is not null || !state.Current.ThisWeeks(index))
        {
            return StarterMoveRefusal.NotThisWeek;
        }

        return state.HeldByAnother(movedTo, index, input.Today) ? StarterMoveRefusal.DayTaken : null;
    }

    private static StarterWeekDay? Next(State state, WeekPlacement current, DateOnly today, DateOnly weekOf)
    {
        var later = current.Final
            .Where(item => item.Day > today && state.DoneOn[item.Index] is null)
            .Select(item => (int?)item.Index)
            .FirstOrDefault();
        if (later is { } index)
        {
            var day = current.Final.First(item => item.Index == index).Day;
            return state.View(index, day, state.Engine.MovedTo[index] == day, today);
        }

        // Each later week as if every session done or placed before it were finished.
        var assumed = Enumerable.Range(0, state.Count).Select(item => state.DoneOn[item] is not null).ToArray();
        foreach (var item in current.Final)
        {
            assumed[item.Index] = true;
        }

        for (var ahead = 1; ahead <= WeeksAhead && assumed.Any(item => !item); ahead++)
        {
            var week = weekOf.AddDays(7 * ahead);
            var placement = state.Engine.PlaceWeek(week, assumed);
            if (placement.Final.Count > 0)
            {
                var (first, day) = placement.Final[0];
                return state.View(first, day, state.Engine.MovedTo[first] == day, today);
            }
        }

        return null;
    }

    /// <summary>
    /// "Move it to" (L83): the first day after today, within the next six days, outside a paused week, on which no other
    /// session stands, this week or the next; null when there is none.
    /// </summary>
    private static DateOnly? MoveTo(State state, int index, DateOnly today)
    {
        for (var ahead = 1; ahead <= StarterDaysRule.MaximumMoveDaysAhead; ahead++)
        {
            var day = today.AddDays(ahead);
            if (!state.Engine.IsPaused(StarterDaysRule.WeekOf(day, state.WeekStartsOn)) &&
                !state.HeldByAnother(day, index, today))
            {
                return day;
            }
        }

        return null;
    }

    private static void EnsureWeekday(DayOfWeek weekStartsOn)
    {
        if (!Enum.IsDefined(weekStartsOn))
        {
            throw new ArgumentOutOfRangeException(nameof(weekStartsOn), weekStartsOn, "A weekday the rule does not know.");
        }
    }

    private static void EnsureOffsets(IEnumerable<int> dayOffsets)
    {
        if (dayOffsets.Any(offset => offset is < 0 or > 6))
        {
            throw new ArgumentOutOfRangeException(nameof(dayOffsets), "A session's day in its week is 0 to 6.");
        }
    }

    /// <summary>
    /// Of the ways to put <paramref name="count"/> sessions on <paramref name="slots"/>, in order, the one whose smallest
    /// gap (from <paramref name="first"/> through to <paramref name="nextFirst"/>) is largest; the earliest on a tie, as
    /// the ways are tried earliest first and only a strictly larger gap replaces the best. Shared with
    /// <see cref="HouseProgramDays"/> 1.0 (TRN-044), which spreads a started program's week the same way.
    /// </summary>
    internal static DateOnly[] WidestPlacement(DateOnly first, List<DateOnly> slots, int count, DateOnly nextFirst)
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

    /// <summary>One house week's placement: each session placed with its day (after the moves), day order.</summary>
    /// <param name="Based">The sessions the week gave a day before the moves lifted any out, the week's own.</param>
    private sealed record WeekPlacement(IReadOnlyList<(int Index, DateOnly Day)> Final, IReadOnlySet<int> Based)
    {
        public static readonly WeekPlacement Empty = new([], new HashSet<int>());

        /// <summary>Placed or still here this week, or given a day by it and moved on into a later week.</summary>
        public bool ThisWeeks(int index) => Based.Contains(index) || Final.Any(item => item.Index == index);
    }

    /// <summary>The placing itself, over the sessions by their place in the order they come.</summary>
    private sealed class Engine(
        DateOnly startsOn,
        DayOfWeek weekStartsOn,
        HashSet<DayOfWeek> chosen,
        int[] weeks,
        int[] offsets,
        DateOnly?[] movedTo,
        HashSet<DateOnly> pausedWeeks)
    {
        public DateOnly StartWeek { get; } = StarterDaysRule.WeekOf(startsOn, weekStartsOn);

        public int[] Weeks => weeks;

        public DateOnly?[] MovedTo => movedTo;

        public bool IsPaused(DateOnly weekOf) => pausedWeeks.Contains(weekOf);

        /// <summary>The lowest program week with a session not counted finished; null once every one is.</summary>
        public int? ProgramWeek(bool[] finished)
        {
            int? lowest = null;
            for (var index = 0; index < weeks.Length; index++)
            {
                if (!finished[index] && (lowest is null || weeks[index] < lowest))
                {
                    lowest = weeks[index];
                }
            }

            return lowest;
        }

        /// <summary>
        /// The week starting on <paramref name="weekOf"/>, the sessions in <paramref name="finished"/> counted finished
        /// when it began.
        /// </summary>
        public WeekPlacement PlaceWeek(DateOnly weekOf, bool[] finished)
        {
            if (weekOf < StartWeek || IsPaused(weekOf) || ProgramWeek(finished) is not { } programWeek)
            {
                return WeekPlacement.Empty;
            }

            var end = weekOf.AddDays(7);
            List<int> candidates = [.. Enumerable.Range(0, weeks.Length).Where(index => weeks[index] == programWeek && !finished[index])];
            bool MovedHere(int index) => movedTo[index] is { } day && day >= weekOf && day < end;
            bool MovedLater(int index) => movedTo[index] is { } day && day >= end;
            var movedDays = candidates.Where(MovedHere).Select(index => movedTo[index]!.Value).ToHashSet();
            var based = chosen.Count == 0 ? ByTheProgramsDays(weekOf, candidates) : OnChosenDays(weekOf, candidates, movedDays);
            var final = new List<(int Index, DateOnly Day)>();
            foreach (var index in candidates)
            {
                if (MovedHere(index))
                {
                    final.Add((index, movedTo[index]!.Value));
                }
                else if (!MovedLater(index) && based.TryGetValue(index, out var day))
                {
                    final.Add((index, day));
                }
            }

            return new WeekPlacement(
                [.. final.OrderBy(item => item.Day).ThenBy(item => item.Index)],
                based.Keys.ToHashSet());
        }

        /// <summary>
        /// With days chosen: the first session on the week's first chosen day on or after the start day (Day A on the start
        /// day in its week), the others spread on the chosen days after it, days a moved session holds left out.
        /// </summary>
        private Dictionary<int, DateOnly> OnChosenDays(DateOnly weekOf, List<int> candidates, HashSet<DateOnly> movedDays)
        {
            var placed = new Dictionary<int, DateOnly>();
            if (candidates.Count == 0)
            {
                return placed;
            }

            var end = weekOf.AddDays(7);
            var floor = weekOf > startsOn ? weekOf : startsOn;
            var slots = ChosenBetween(floor, end, chosen).Where(day => !movedDays.Contains(day)).ToList();
            var nextFirst = ChosenBetween(end, end.AddDays(7), chosen)[0];
            DateOnly first;
            if (weekOf == StartWeek && candidates[0] == 0 && !movedDays.Contains(startsOn))
            {
                // Day A on the start day, a chosen day or not ("Start today instead", CX13a).
                first = startsOn;
                slots.RemoveAll(day => day <= startsOn);
            }
            else if (slots.Count > 0)
            {
                first = slots[0];
                slots.RemoveAt(0);
            }
            else
            {
                return placed;
            }

            placed[candidates[0]] = first;
            var rest = candidates.Count - 1;
            DateOnly[] picks = rest <= slots.Count ? WidestPlacement(first, slots, rest, nextFirst) : [.. slots];
            for (var position = 0; position < picks.Length; position++)
            {
                placed[candidates[position + 1]] = picks[position];
            }

            return placed;
        }

        /// <summary>
        /// With no day chosen: each session on its own weekday in this week (Day A on the start day in its week), in order,
        /// one written for the same day as the one before it falling with it; the first whose day has passed waits for the
        /// next week with every one after it.
        /// </summary>
        private Dictionary<int, DateOnly> ByTheProgramsDays(DateOnly weekOf, List<int> candidates)
        {
            var placed = new Dictionary<int, DateOnly>();
            var floor = weekOf > startsOn ? weekOf : startsOn;
            int? previous = null;
            foreach (var index in candidates)
            {
                DateOnly day;
                if (index == 0 && weekOf == StartWeek)
                {
                    day = startsOn;
                }
                else if (previous is { } before && offsets[index] == offsets[before])
                {
                    day = placed[before];
                }
                else
                {
                    day = weekOf.AddDays(offsets[index]);
                    if (day < floor || (previous is { } earlier && day <= placed[earlier]))
                    {
                        break;
                    }
                }

                placed[index] = day;
                previous = index;
            }

            return placed;
        }
    }

    /// <summary>The input read once: the engine, each session's first finish and this week's placement.</summary>
    private sealed class State
    {
        private readonly StarterWeekInput input;
        private readonly Guid[] ids;
        private readonly string[] letters;
        private WeekPlacement? nextAsItStands;

        private State(StarterWeekInput input, Guid[] ids, string[] letters, Engine engine, DateOnly?[] doneOn)
        {
            this.input = input;
            this.ids = ids;
            this.letters = letters;
            Engine = engine;
            DoneOn = doneOn;
            var weekOf = StarterDaysRule.WeekOf(input.Today, input.WeekStartsOn);
            FinishedAtWeekStart = [.. doneOn.Select(day => day is { } done && done < weekOf)];
            Current = engine.PlaceWeek(weekOf, FinishedAtWeekStart);
        }

        public Engine Engine { get; }

        public DateOnly?[] DoneOn { get; }

        public bool[] FinishedAtWeekStart { get; }

        public WeekPlacement Current { get; }

        public int Count => ids.Length;

        public DayOfWeek WeekStartsOn => input.WeekStartsOn;

        public static State Of(StarterWeekInput input)
        {
            ArgumentNullException.ThrowIfNull(input);
            ArgumentNullException.ThrowIfNull(input.Sessions);
            ArgumentNullException.ThrowIfNull(input.Finishes);
            ArgumentNullException.ThrowIfNull(input.PausedWeeks);
            ArgumentNullException.ThrowIfNull(input.Moves);
            EnsureWeekday(input.WeekStartsOn);
            EnsureOffsets(input.Sessions.Select(session => session.DayOffset));
            var chosen = Chosen(input.ChosenDays);
            var sessions = input.Sessions;
            if (sessions.Select(session => session.Id).Distinct().Count() != sessions.Count)
            {
                throw new ArgumentException("Each session comes once.", nameof(input));
            }

            var ids = sessions.Select(session => session.Id).ToArray();
            var place = new Dictionary<int, int>();
            var letters = sessions.Select(session =>
            {
                var at = place.GetValueOrDefault(session.Week);
                place[session.Week] = at + 1;
                return Letter(at);
            }).ToArray();
            var position = ids.Select((id, index) => (id, index)).ToDictionary(item => item.id, item => item.index);
            // Finished twice, a session counts once, from its first finish.
            var doneOn = new DateOnly?[ids.Length];
            foreach (var finish in input.Finishes)
            {
                if (position.TryGetValue(finish.SessionId, out var index) && (doneOn[index] is null || finish.On < doneOn[index]))
                {
                    doneOn[index] = finish.On;
                }
            }

            var movedTo = new DateOnly?[ids.Length];
            foreach (var (sessionId, day) in input.Moves)
            {
                if (position.TryGetValue(sessionId, out var index))
                {
                    movedTo[index] = day;
                }
            }

            var engine = new Engine(
                input.StartsOn,
                input.WeekStartsOn,
                chosen,
                [.. sessions.Select(session => session.Week)],
                [.. sessions.Select(session => session.DayOffset)],
                movedTo,
                [.. input.PausedWeeks]);
            return new State(input, ids, letters, engine, doneOn);
        }

        public int IndexOf(Guid sessionId) => Array.IndexOf(ids, sessionId);

        public string LetterAt(int index) => letters[index];

        /// <summary>
        /// A session of the held program week as the bar draws it: on the day it was done this week, else on the day this
        /// week places it; no day when it was done in an earlier week or this week places it nowhere.
        /// </summary>
        public StarterWeekPair Pair(int index, DateOnly weekOf, PlacedDay? placed)
        {
            if (placed is not null)
            {
                return new StarterWeekPair(ids[index], letters[index], placed.Day, placed.Done, placed.View.Moved);
            }

            var done = DoneOn[index];
            DateOnly? day = done is { } on && on >= weekOf && on < weekOf.AddDays(7) ? on : null;
            return new StarterWeekPair(ids[index], letters[index], day, done is not null, false);
        }

        /// <summary>The house day the program week was done: its last session's finish once every one is finished.</summary>
        public DateOnly? WeekDoneOn(int week)
        {
            var days = Enumerable.Range(0, Count).Where(index => Engine.Weeks[index] == week).Select(index => DoneOn[index]).ToArray();
            return days.All(day => day is not null) ? days.Max() : null;
        }

        /// <summary>A placed session as this week shows it: on the day it was done once done, else on its placed day.</summary>
        public PlacedDay Day(int index, DateOnly placedOn, DateOnly today)
        {
            var done = DoneOn[index];
            var day = done ?? placedOn;
            var moved = Engine.MovedTo[index] == placedOn;
            return new PlacedDay(index, day, done is not null, done is null && placedOn < today, View(index, day, moved, today));
        }

        public StarterWeekDay View(int index, DateOnly day, bool moved, DateOnly today) =>
            new(ids[index], Engine.Weeks[index], letters[index], day, DoneOn[index] is not null, moved,
                DoneOn[index] is null && day < today);

        /// <summary>
        /// Whether a session other than <paramref name="index"/> stands on <paramref name="day"/>: this week, as placed and
        /// not yet done, or on the day it was done; next week, as it would be placed with nothing more finished.
        /// </summary>
        public bool HeldByAnother(DateOnly day, int index, DateOnly today)
        {
            var weekOf = StarterDaysRule.WeekOf(today, input.WeekStartsOn);
            if (day >= weekOf && day < weekOf.AddDays(7))
            {
                return Current.Final.Any(item => item.Index != index && DoneOn[item.Index] is null && item.Day == day) ||
                       Enumerable.Range(0, Count).Any(other => other != index && DoneOn[other] == day);
            }

            if (day >= weekOf.AddDays(7) && day < weekOf.AddDays(14))
            {
                nextAsItStands ??= Engine.PlaceWeek(weekOf.AddDays(7), [.. DoneOn.Select(done => done is not null)]);
                return nextAsItStands.Final.Any(item => item.Index != index && item.Day == day);
            }

            return false;
        }
    }

    private sealed record PlacedDay(int Index, DateOnly Day, bool Done, bool StillHere, StarterWeekDay View);
}

/// <summary>What <see cref="StarterWeek.Read"/> and <see cref="StarterWeek.MoveRefusal"/> take, as plain values.</summary>
/// <param name="Today">The house's day.</param>
/// <param name="WeekStartsOn">The house week's first weekday.</param>
/// <param name="StartsOn">The follow's start day: Day A falls on it.</param>
/// <param name="ChosenDays">The trainee's chosen weekdays; empty places each session on its own weekday.</param>
/// <param name="Sessions">The followed version's sessions by program week, then place in the week.</param>
/// <param name="Finishes">Each finished coach's workout of the follow: its session and the house day it was done (TRN-035).</param>
/// <param name="PausedWeeks">Each paused house week's first day.</param>
/// <param name="Moves">Each moved session's new day.</param>
public sealed record StarterWeekInput(
    DateOnly Today,
    DayOfWeek WeekStartsOn,
    DateOnly StartsOn,
    IReadOnlyCollection<DayOfWeek> ChosenDays,
    IReadOnlyList<StarterWeekSession> Sessions,
    IReadOnlyCollection<StarterWeekFinish> Finishes,
    IReadOnlyCollection<DateOnly> PausedWeeks,
    IReadOnlyDictionary<Guid, DateOnly> Moves);

/// <param name="Week">Its program week, from 1.</param>
/// <param name="DayOffset">The program's own day for it, 0 to 6 from its week's first day.</param>
public sealed record StarterWeekSession(Guid Id, int Week, int DayOffset);

public sealed record StarterWeekFinish(Guid SessionId, DateOnly On);

/// <summary>A session on a day of the follow's weeks.</summary>
/// <param name="Letter">A, B, … by its place in its program week.</param>
/// <param name="Day">Its placed day; the day it was done once done.</param>
/// <param name="Moved">It stands on that day because the trainee moved it there.</param>
/// <param name="StillHere">Not done and placed on a day before today.</param>
public sealed record StarterWeekDay(Guid SessionId, int Week, string Letter, DateOnly Day, bool Done, bool Moved, bool StillHere);

/// <summary>The follow's house week (StarterWeek 2.0).</summary>
/// <param name="WeekOf">This house week's first day.</param>
/// <param name="ProgramWeek">The program week this house week holds; null once every session was finished before it.</param>
/// <param name="WeekCount">The program's weeks.</param>
/// <param name="WeekSessionCount">The sessions of <paramref name="ProgramWeek"/>.</param>
/// <param name="WeekDoneCount">Those finished, whenever they were.</param>
/// <param name="Placed">This week's sessions, day order: a done one on the day it was done.</param>
/// <param name="Due">Placed today and not done, else the earliest placed on an earlier day and not done (still here).</param>
/// <param name="DoneToday">The last session finished today in the program's order.</param>
/// <param name="WeekDoneToday">That session finished its program week.</param>
/// <param name="Next">The first session placed after today.</param>
/// <param name="MoveTo">While <paramref name="Due"/> is still here, the day "Move it to" names.</param>
/// <param name="NewWeek">Today is the week's first day and the week places a session after today.</param>
/// <param name="WeekSessions">
/// The sessions of <paramref name="ProgramWeek"/> in order, each on its day this week (the day it was done, else the day
/// placed): the bar's pairs (CX14a). Empty once every session was finished before this week.
/// </param>
/// <param name="WeekDoneOn">
/// The day the last session of <paramref name="ProgramWeek"/> was finished, once all are; null until then, and in a week
/// that places nothing (a paused week, or one before the start day's).
/// </param>
public sealed record StarterWeekReading(
    DateOnly WeekOf,
    bool Paused,
    int? ProgramWeek,
    int WeekCount,
    int WeekSessionCount,
    int WeekDoneCount,
    IReadOnlyList<StarterWeekDay> Placed,
    StarterWeekDay? Due,
    StarterWeekDay? DoneToday,
    bool WeekDoneToday,
    StarterWeekDay? Next,
    DateOnly? MoveTo,
    bool NewWeek,
    int DoneCount,
    int SessionCount,
    bool Finished,
    DateOnly? FirstDoneOn,
    DateOnly? FinishedOn,
    IReadOnlyList<StarterWeekPair> WeekSessions,
    DateOnly? WeekDoneOn);

/// <summary>A session of the program week a house week holds, as the bar draws it (CX14a).</summary>
/// <param name="Day">Its day this week: the day it was done, else the day placed; null when done in an earlier week or not placed.</param>
/// <param name="Moved">It stands on that day because the trainee moved it there.</param>
public sealed record StarterWeekPair(Guid SessionId, string Letter, DateOnly? Day, bool Done, bool Moved);

/// <summary>A starter session finished, as the finish names it (CX14a).</summary>
/// <param name="CameBack">Done on a later day than placed this week, or carried from an earlier house week.</param>
public sealed record StarterSessionFinishReading(string Letter, bool CameBack);

/// <summary>Why CX14a's checks refuse a move (TRN-038).</summary>
public enum StarterMoveRefusal
{
    /// <summary>The session is neither placed nor still here this week.</summary>
    NotThisWeek = 1,

    /// <summary>Another session stands on that day.</summary>
    DayTaken = 2,
}
