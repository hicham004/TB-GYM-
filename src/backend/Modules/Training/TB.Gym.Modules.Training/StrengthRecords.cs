namespace TB.Gym.Modules.Training;

/// <summary>The three kinds of workout record (`StrengthRecords` v2, ADR 0043, TRN-019).</summary>
public enum WorkoutRecordKind
{
    /// <summary>"PR": the strongest set of an exercise in a unit, by <see cref="SetStrength"/>.</summary>
    StrongestSet = 1,

    /// <summary>"Heaviest weight": the most load of an exercise in a unit, lifted for at least one rep.</summary>
    HeaviestWeight = 2,

    /// <summary>"Most reps": the most reps in a set of an exercise logged with no weight.</summary>
    MostReps = 3,
}

/// <summary>
/// `SetStrength` v1: how strong a logged set was, to rank sets against each other. A single is its load; any
/// other count is load × (1 + reps ÷ 30), reps above 30 counted as 30, to three decimals. Effort does not enter
/// it: a record is what was lifted. It is shown as an estimate of the most one could lift once, and never works
/// out a program's weight, where Epley v1 keeps its 12-rep ceiling (STR-005).
/// </summary>
public static class SetStrength
{
    public const string Key = "SetStrength";
    public const int Version = 1;

    /// <summary>Reps above this count as this many.</summary>
    public const int RepetitionCeiling = 30;

    public static decimal Of(decimal load, int repetitions)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(load);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(repetitions);
        if (repetitions == 1)
        {
            return load;
        }

        // load × (30 + reps) ÷ 30 is load × (1 + reps ÷ 30) with the division last, so 60 × 7 is exactly 74.
        var counted = Math.Min(repetitions, RepetitionCeiling);
        return decimal.Round(load * (30 + counted) / 30m, 3, MidpointRounding.AwayFromZero);
    }
}

/// <summary>
/// What a record is compared within: one exercise in one unit, or one exercise logged with no weight
/// (<see cref="Unit"/> null). Kilograms and pounds are never compared.
/// </summary>
public readonly record struct RecordLine(Guid ExerciseId, TrainingLoadUnit? Unit)
{
    public bool IsWeighted => Unit is not null;
}

/// <summary>
/// The heaviest load lifted at one rep count on one line (<see cref="Load"/> null on a line with no weight): a
/// row the database groups, so a line's best is worked out without reading every earlier set.
/// </summary>
public readonly record struct RecordRow(RecordLine Line, int Repetitions, decimal? Load);

/// <summary>The best of a line so far: the strongest set and the heaviest load, or the most reps with no weight.</summary>
public readonly record struct RecordBest(decimal Strength, decimal Load, int Repetitions);

/// <summary>A set that set a record, of one kind. <see cref="Strength"/> is the PR's `SetStrength`, else null.</summary>
public sealed record SetRecord(Guid SetId, WorkoutRecordKind Kind, decimal? Strength);

/// <summary>
/// One line's standing record of one kind, for the records lists: the set that first reached it and the day its
/// workout was done.
/// </summary>
public sealed record StandingRecord(
    RecordLine Line,
    WorkoutRecordKind Kind,
    int Repetitions,
    decimal? Load,
    decimal? Strength,
    DateOnly On);

/// <summary>A grouped row with the day its load was first lifted at that count.</summary>
public readonly record struct DatedRecordRow(RecordRow Row, DateOnly FirstOn);

/// <summary>
/// A line a workout started (TRN-019): no earlier workout holds it, so nothing on it is a record. It is said on the
/// finish, never marked: the sets it counted, and its strongest set (<see cref="SetStrength"/>, the heavier on a tie;
/// with no weight the most reps), the number to beat next time. <see cref="Load"/> is null on a line with no weight.
/// </summary>
public sealed record StartingLine(RecordLine Line, int SetCount, Guid StrongestSetId, int Repetitions, decimal? Load);

/// <summary>
/// `StrengthRecords` v2 (ADR 0043, TRN-019): the records a workout's sets set against everything the person
/// finished before it started, all-time. A set is a PR when its <see cref="SetStrength"/> is above that of every
/// earlier set of the exercise in that unit, else Heaviest weight when its load is above every earlier load; a
/// set with no weight is Most reps when its reps are above every earlier no-weight set's. A tie is never a
/// record, and the first workout holding a counted set of a line is its starting line: nothing in it is a record,
/// and the finish names it (<see cref="StartingLines"/>).
/// The set save, the finish summary, history, the records lists, the share facts and Coach Today all ask here.
/// </summary>
public static class StrengthRecords
{
    public const string Key = "StrengthRecords";
    public const int Version = 2;

    /// <summary>
    /// The line a set counts on, or null when it does not count: a completed set of at least one rep, with a
    /// load above zero in a unit, or with no load at all (a load of zero is no weight).
    /// </summary>
    public static RecordLine? LineOf(PerformedSet set)
    {
        ArgumentNullException.ThrowIfNull(set);
        if (!set.IsCompleted || set.Repetitions is not > 0)
        {
            return null;
        }

        return set.Load is > 0
            ? set.Unit is { } unit ? new RecordLine(set.ExerciseId, unit) : null
            : new RecordLine(set.ExerciseId, null);
    }

    /// <summary>The grouped row one counted set makes, or null when it does not count.</summary>
    public static RecordRow? RowOf(PerformedSet set) =>
        LineOf(set) is { } line
            ? new RecordRow(line, set.Repetitions!.Value, line.IsWeighted ? set.Load : null)
            : null;

    /// <summary>The best of each line among grouped rows: what a later workout is compared against.</summary>
    public static IReadOnlyDictionary<RecordLine, RecordBest> Bests(IEnumerable<RecordRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var bests = new Dictionary<RecordLine, RecordBest>();
        foreach (var row in rows)
        {
            Fold(bests, row);
        }

        return bests;
    }

    /// <summary>The best of each line among earlier sets (each counted set is its own row).</summary>
    public static IReadOnlyDictionary<RecordLine, RecordBest> Bests(IEnumerable<PerformedSet> sets)
    {
        ArgumentNullException.ThrowIfNull(sets);
        return Bests(sets.Select(RowOf).OfType<RecordRow>());
    }

    /// <summary>Adds one grouped row to running bests.</summary>
    public static void Fold(IDictionary<RecordLine, RecordBest> bests, RecordRow row)
    {
        ArgumentNullException.ThrowIfNull(bests);
        var next = row.Line.IsWeighted
            ? new RecordBest(SetStrength.Of(row.Load!.Value, row.Repetitions), row.Load.Value, 0)
            : new RecordBest(0, 0, row.Repetitions);
        bests[row.Line] = bests.TryGetValue(row.Line, out var known)
            ? new RecordBest(
                Math.Max(known.Strength, next.Strength),
                Math.Max(known.Load, next.Load),
                Math.Max(known.Repetitions, next.Repetitions))
            : next;
    }

    /// <summary>
    /// The records one workout set, given its completed sets in the rule's order (<see cref="CompletedSetsInOrder"/>)
    /// and the bests of the workouts finished before it started. A later set of the workout must beat its earlier
    /// sets as well. One mark a set: a set both the strongest and the heaviest is a PR alone.
    /// </summary>
    public static IReadOnlyList<SetRecord> Of(
        IEnumerable<PerformedSet> workoutSetsInOrder,
        IReadOnlyDictionary<RecordLine, RecordBest> earlierBests)
    {
        ArgumentNullException.ThrowIfNull(workoutSetsInOrder);
        ArgumentNullException.ThrowIfNull(earlierBests);
        var bests = new Dictionary<RecordLine, RecordBest>(earlierBests);
        var records = new List<SetRecord>();
        foreach (var set in workoutSetsInOrder)
        {
            if (RowOf(set) is not { } row)
            {
                continue;
            }

            // A line no earlier workout holds starts here: this workout sets the line and marks nothing on it.
            if (earlierBests.ContainsKey(row.Line) && bests.TryGetValue(row.Line, out var prior))
            {
                if (!row.Line.IsWeighted)
                {
                    if (row.Repetitions > prior.Repetitions)
                    {
                        records.Add(new SetRecord(set.SetId, WorkoutRecordKind.MostReps, null));
                    }
                }
                else
                {
                    var strength = SetStrength.Of(row.Load!.Value, row.Repetitions);
                    if (strength > prior.Strength)
                    {
                        records.Add(new SetRecord(set.SetId, WorkoutRecordKind.StrongestSet, strength));
                    }
                    else if (row.Load.Value > prior.Load)
                    {
                        records.Add(new SetRecord(set.SetId, WorkoutRecordKind.HeaviestWeight, null));
                    }
                }
            }

            Fold(bests, row);
        }

        return records;
    }

    /// <summary>The same answer from the earlier workouts' sets themselves.</summary>
    public static IReadOnlyList<SetRecord> Of(
        IEnumerable<PerformedSet> workoutSetsInOrder,
        IEnumerable<PerformedSet> earlierWorkoutSets) =>
        Of(workoutSetsInOrder, Bests(earlierWorkoutSets));

    /// <summary>
    /// The lines one workout started, given the same inputs as <see cref="Of(IEnumerable{PerformedSet}, IReadOnlyDictionary{RecordLine, RecordBest})"/>:
    /// each line holding a counted set in the workout and no earlier best, exactly the lines <c>Of</c> marks nothing on,
    /// in the rule's order (where the line's first counted set stands), with its counted sets and its strongest set.
    /// </summary>
    public static IReadOnlyList<StartingLine> StartingLines(
        IEnumerable<PerformedSet> workoutSetsInOrder,
        IReadOnlyDictionary<RecordLine, RecordBest> earlierBests)
    {
        ArgumentNullException.ThrowIfNull(workoutSetsInOrder);
        ArgumentNullException.ThrowIfNull(earlierBests);
        var order = new List<RecordLine>();
        var started = new Dictionary<RecordLine, (int Count, Guid SetId, RecordRow Best, decimal Strength)>();
        foreach (var set in workoutSetsInOrder)
        {
            if (RowOf(set) is not { } row || earlierBests.ContainsKey(row.Line))
            {
                continue;
            }

            var strength = row.Line.IsWeighted ? SetStrength.Of(row.Load!.Value, row.Repetitions) : row.Repetitions;
            if (!started.TryGetValue(row.Line, out var line))
            {
                order.Add(row.Line);
                started[row.Line] = (1, set.SetId, row, strength);
                continue;
            }

            // The strongest set the way the records list ranks one day's sets: the stronger, then the heavier, then the
            // first. With no weight the strength is the reps.
            var stronger = strength > line.Strength ||
                           (strength == line.Strength && row.Load is { } load && load > line.Best.Load);
            started[row.Line] = stronger
                ? (line.Count + 1, set.SetId, row, strength)
                : line with { Count = line.Count + 1 };
        }

        var lines = new List<StartingLine>(order.Count);
        foreach (var key in order)
        {
            var line = started[key];
            lines.Add(new StartingLine(key, line.Count, line.SetId, line.Best.Repetitions, line.Best.Load));
        }

        return lines;
    }

    /// <summary>
    /// The standing records of each line, for the records lists (TRN-019): the strongest set (the first to reach
    /// it, the heavier on the same day), the heaviest weight when it is above the PR's load, and on a line with
    /// no weight the most reps. The lists show the strongest set so far, the starting line's included.
    /// </summary>
    public static IReadOnlyList<StandingRecord> Standing(IEnumerable<DatedRecordRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var standing = new List<StandingRecord>();
        foreach (var line in rows.GroupBy(item => item.Row.Line))
        {
            if (!line.Key.IsWeighted)
            {
                var most = line.OrderByDescending(item => item.Row.Repetitions).ThenBy(item => item.FirstOn).First();
                standing.Add(new StandingRecord(line.Key, WorkoutRecordKind.MostReps, most.Row.Repetitions, null,
                    null, most.FirstOn));
                continue;
            }

            var rated = line.Select(item => (item.Row, item.FirstOn,
                Strength: SetStrength.Of(item.Row.Load!.Value, item.Row.Repetitions))).ToArray();
            var strongest = rated.OrderByDescending(item => item.Strength).ThenBy(item => item.FirstOn)
                .ThenByDescending(item => item.Row.Load).First();
            standing.Add(new StandingRecord(line.Key, WorkoutRecordKind.StrongestSet, strongest.Row.Repetitions,
                strongest.Row.Load, strongest.Strength, strongest.FirstOn));
            var heaviest = rated.OrderByDescending(item => item.Row.Load).ThenBy(item => item.FirstOn)
                .ThenByDescending(item => item.Row.Repetitions).First();
            if (heaviest.Row.Load > strongest.Row.Load)
            {
                standing.Add(new StandingRecord(line.Key, WorkoutRecordKind.HeaviestWeight, heaviest.Row.Repetitions,
                    heaviest.Row.Load, null, heaviest.FirstOn));
            }
        }

        return standing;
    }

    /// <summary>
    /// A workout's completed sets in the order the rule reads them: its exercises by place, then each one's
    /// sets by place. A lift the session prescribes twice, or swapped in, is read as the lift actually done.
    /// </summary>
    public static IReadOnlyList<PerformedSet> CompletedSetsInOrder(WorkoutExecution workout)
    {
        ArgumentNullException.ThrowIfNull(workout);
        return workout.Exercises
            .OrderBy(exercise => exercise.Position).ThenBy(exercise => exercise.Id)
            .SelectMany(exercise => exercise.Sets
                .Where(set => set.IsCompleted)
                .OrderBy(set => set.Position).ThenBy(set => set.Id)
                .Select(set => new PerformedSet(set.Id, exercise.ActualExerciseId, set.ActualRepetitions,
                    set.ActualLoad, set.ActualLoadUnit, true)))
            .ToArray();
    }
}

/// <summary>One logged set as the record rule reads it: the exercise actually performed and its actuals.</summary>
public sealed record PerformedSet(
    Guid SetId,
    Guid ExerciseId,
    int? Repetitions,
    decimal? Load,
    TrainingLoadUnit? Unit,
    bool IsCompleted);
