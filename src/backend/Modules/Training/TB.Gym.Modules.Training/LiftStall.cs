namespace TB.Gym.Modules.Training;

/// <summary>
/// One finished workout as <see cref="LiftStall"/> reads it: its counted sets in the record rule's order
/// (<see cref="StrengthRecords.CompletedSetsInOrder"/>) and the marks `StrengthRecords` 2 gave it, its records and the
/// lines it started, read through the one reader the finish and history use.
/// </summary>
public sealed record LiftStallWorkout(
    Guid WorkoutId,
    IReadOnlyList<PerformedSet> SetsInOrder,
    IReadOnlyList<SetRecord> Records,
    IReadOnlyList<StartingLine> StartingLines);

/// <summary>A stalled lift: its line (one exercise in one unit) and the set it has been for three workouts.</summary>
public sealed record LiftStallReading(RecordLine Line, int Repetitions, decimal Load);

/// <summary>
/// `LiftStall` 1.0 (TRN-048, the trainee fix plan's CX21a, the lead's calls L249 to L251): whether a lift has stopped
/// moving, read from the trainee's finished workouts, newest first, at most <see cref="Window"/> of them. The candidates
/// are the weighted lines of the newest workout, in the order of their first counted set, for the lifts that count (the
/// house's library exercises in use). A line is stalled when the <see cref="Workouts"/> newest workouts in the window that
/// hold a counted set of it each set no record on it, none of them started it, and its strongest set (`SetStrength` 1, the
/// heavier on a tie, then the first) is the same load for the same reps in all of them. The first stalled candidate is the
/// answer. Kilograms and pounds are two lines and are never compared; a set with no weight is never a candidate. It
/// suggests no weight and works out no max: it names what was lifted.
/// </summary>
public static class LiftStall
{
    public const string Key = "LiftStall";

    public const string Version = "1.0";

    /// <summary>How many workouts with the same set make a stall; the card's words say "three".</summary>
    public const int Workouts = 3;

    /// <summary>How many of the newest finished workouts are read.</summary>
    public const int Window = 10;

    /// <summary>
    /// The first stalled lift of the newest workout, or null. <paramref name="newestFirst"/> is the trainee's finished
    /// workouts, newest first (only the first <see cref="Window"/> are read); <paramref name="liftsThatCount"/> the
    /// exercises a stall may name.
    /// </summary>
    public static LiftStallReading? Read(
        IReadOnlyList<LiftStallWorkout> newestFirst,
        IReadOnlySet<Guid> liftsThatCount)
    {
        ArgumentNullException.ThrowIfNull(newestFirst);
        ArgumentNullException.ThrowIfNull(liftsThatCount);
        var window = newestFirst.Take(Window).ToArray();
        if (window.Length == 0)
        {
            return null;
        }

        foreach (var line in LinesInOrder(window[0]))
        {
            if (line.Unit is null || !liftsThatCount.Contains(line.ExerciseId))
            {
                continue;
            }

            var holding = window.Where(workout => Holds(workout, line)).Take(Workouts).ToArray();
            if (holding.Length < Workouts || holding.Any(workout => MarkedOn(workout, line)))
            {
                continue;
            }

            var strongest = holding.Select(workout => Strongest(workout, line)).ToArray();
            if (strongest.All(set => set.Repetitions == strongest[0].Repetitions && set.Load == strongest[0].Load))
            {
                return new LiftStallReading(line, strongest[0].Repetitions, strongest[0].Load);
            }
        }

        return null;
    }

    /// <summary>The lines a workout holds a counted set of, in the order of each one's first counted set.</summary>
    private static IEnumerable<RecordLine> LinesInOrder(LiftStallWorkout workout) =>
        workout.SetsInOrder.Select(StrengthRecords.LineOf).OfType<RecordLine>().Distinct();

    private static bool Holds(LiftStallWorkout workout, RecordLine line) =>
        workout.SetsInOrder.Any(set => StrengthRecords.LineOf(set) == line);

    /// <summary>The workout set a record on the line, or started it: either keeps it out of a stall.</summary>
    private static bool MarkedOn(LiftStallWorkout workout, RecordLine line)
    {
        if (workout.StartingLines.Any(started => started.Line == line))
        {
            return true;
        }

        var setIds = workout.SetsInOrder
            .Where(set => StrengthRecords.LineOf(set) == line)
            .Select(set => set.SetId)
            .ToHashSet();
        return workout.Records.Any(record => setIds.Contains(record.SetId));
    }

    /// <summary>The line's strongest set in the workout: the highest `SetStrength`, the heavier on a tie, then the first.</summary>
    private static (int Repetitions, decimal Load) Strongest(LiftStallWorkout workout, RecordLine line)
    {
        (int Repetitions, decimal Load, decimal Strength)? best = null;
        foreach (var set in workout.SetsInOrder)
        {
            if (StrengthRecords.RowOf(set) is not { } row || row.Line != line)
            {
                continue;
            }

            var load = row.Load!.Value;
            var strength = SetStrength.Of(load, row.Repetitions);
            if (best is not { } known || strength > known.Strength || (strength == known.Strength && load > known.Load))
            {
                best = (row.Repetitions, load, strength);
            }
        }

        return (best!.Value.Repetitions, best.Value.Load);
    }
}
