namespace TB.Gym.Modules.Training;

/// <summary>
/// One grouped row of a run's finished workout as <see cref="ProgramProgress"/> reads it: the heaviest load at one rep count
/// of one lift in one unit (or reps with no weight, <see cref="RecordRow"/>), the house day its workout was done (TRN-035),
/// when that workout was finished, and the lowest place the lift holds in it.
/// </summary>
public sealed record ProgramProgressRow(
    Guid WorkoutId,
    DateOnly On,
    DateTimeOffset CompletedAtUtc,
    int Place,
    RecordRow Row);

/// <summary>A workout's mark on a line: its strongest row there, and the day the workout was done.</summary>
/// <param name="Load">Null on a line with no weight.</param>
public sealed record ProgramProgressMark(Guid WorkoutId, DateOnly On, int Repetitions, decimal? Load);

/// <summary>
/// One line of a run, held by two of its workouts or more: the first workout's mark, the last's and the strongest of them
/// all (the earliest on a tie). <see cref="Stronger"/> says the last stands above the first; <see cref="BestStandsApart"/>
/// that the best stands above both; <see cref="Headline"/> marks the one line a finish says.
/// </summary>
public sealed record ProgramProgressLine(
    RecordLine Line,
    ProgramProgressMark First,
    ProgramProgressMark Last,
    ProgramProgressMark Best,
    bool Stronger,
    bool BestStandsApart,
    bool Headline);

/// <summary>
/// `ProgramProgress` v1 (TRN-050, the trainee fix plan's CX22a; the coachless plan's 3.5 "After"; the lead's calls L279 and
/// L281): a run's first numbers against its last, over the finished workouts of one program block or one follow of the
/// starter. A line is `StrengthRecords`' line, one lift in one unit or one lift with no weight, so kilograms and pounds are
/// never compared. A workout's mark on a line is its strongest row there in `StrengthRecords` v2's order (`SetStrength` v1,
/// then the heavier load; with no weight the most reps). A line's workouts stand in the order they were done (the day, then
/// the finish, then the id); only a line two workouts or more hold is given. Lines come in the order the run first met
/// them (the first workout's day and finish, then the lift's place in it). It says what was lifted: it ranks nothing,
/// suggests no weight and works out no max.
/// </summary>
public static class ProgramProgress
{
    public const string Key = "ProgramProgress";
    public const int Version = 1;

    /// <summary>
    /// The run's lines, in the order it first met them. <paramref name="lastWorkoutId"/> is the run's last finished workout,
    /// whose lines the headline is picked from first; null reads it as the last workout among the rows.
    /// </summary>
    public static IReadOnlyList<ProgramProgressLine> Read(
        IEnumerable<ProgramProgressRow> rows,
        Guid? lastWorkoutId = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var all = rows.ToArray();
        if (all.Length == 0)
        {
            return [];
        }

        var lastOfRun = lastWorkoutId ?? all
            .OrderBy(row => row.On).ThenBy(row => row.CompletedAtUtc).ThenBy(row => row.WorkoutId)
            .Last().WorkoutId;
        var lines = new List<(ProgramProgressLine Line, DateOnly FirstOn, DateTimeOffset FirstAt, Guid FirstId, int Place)>();
        foreach (var line in all.GroupBy(row => row.Row.Line))
        {
            var workouts = line
                .GroupBy(row => row.WorkoutId)
                .Select(workout =>
                {
                    var first = workout.First();
                    return (first.WorkoutId, first.On, first.CompletedAtUtc, Place: workout.Min(row => row.Place),
                        Mark: MarkOf(workout.Select(row => row.Row), first.WorkoutId, first.On));
                })
                .OrderBy(workout => workout.On).ThenBy(workout => workout.CompletedAtUtc).ThenBy(workout => workout.WorkoutId)
                .ToArray();
            if (workouts.Length < 2)
            {
                continue;
            }

            var firstMark = workouts[0].Mark;
            var lastMark = workouts[^1].Mark;
            var best = firstMark;
            foreach (var workout in workouts.Skip(1))
            {
                // The earliest on a tie: a later mark replaces the best only when it stands above it.
                if (IsAbove(workout.Mark, best))
                {
                    best = workout.Mark;
                }
            }

            lines.Add((
                new ProgramProgressLine(
                    line.Key,
                    firstMark,
                    lastMark,
                    best,
                    IsAbove(lastMark, firstMark),
                    IsAbove(best, firstMark) && IsAbove(best, lastMark),
                    false),
                workouts[0].On,
                workouts[0].CompletedAtUtc,
                workouts[0].WorkoutId,
                workouts[0].Place));
        }

        var ordered = lines
            .OrderBy(item => item.FirstOn).ThenBy(item => item.FirstAt).ThenBy(item => item.FirstId)
            .ThenBy(item => item.Place)
            .ThenBy(item => item.Line.Line.Unit is null ? 1 : 0).ThenBy(item => item.Line.Line.Unit)
            .ThenBy(item => item.Line.Line.ExerciseId)
            .Select(item => item.Line)
            .ToArray();
        var headline = Headline(ordered, lastOfRun);
        return headline < 0
            ? ordered
            : [.. ordered.Select((line, index) => index == headline ? line with { Headline = true } : line)];
    }

    /// <summary>
    /// Whether <paramref name="mark"/> stands above <paramref name="other"/> in `StrengthRecords` v2's order: a higher
    /// `SetStrength`, else the same and a heavier load; with no weight, more reps. A tie stands above nothing.
    /// </summary>
    public static bool IsAbove(ProgramProgressMark mark, ProgramProgressMark other)
    {
        ArgumentNullException.ThrowIfNull(mark);
        ArgumentNullException.ThrowIfNull(other);
        if (mark.Load is not { } load || other.Load is not { } otherLoad)
        {
            return mark.Load is null && other.Load is null && mark.Repetitions > other.Repetitions;
        }

        var strength = SetStrength.Of(load, mark.Repetitions);
        var otherStrength = SetStrength.Of(otherLoad, other.Repetitions);
        return strength > otherStrength || (strength == otherStrength && load > otherLoad);
    }

    /// <summary>A workout's strongest row on one line: the highest `SetStrength`, the heavier on a tie; with no weight the most reps.</summary>
    private static ProgramProgressMark MarkOf(IEnumerable<RecordRow> rows, Guid workoutId, DateOnly on)
    {
        ProgramProgressMark? best = null;
        foreach (var row in rows)
        {
            var mark = new ProgramProgressMark(workoutId, on, row.Repetitions, row.Line.IsWeighted ? row.Load : null);
            if (best is null || IsAbove(mark, best))
            {
                best = mark;
            }
        }

        return best!;
    }

    /// <summary>
    /// The lead's call L281: of the lines that ended stronger, the first whose last workout is the run's last finished
    /// workout; with none there, the first of the run; with none stronger, none (-1).
    /// </summary>
    private static int Headline(ProgramProgressLine[] lines, Guid lastWorkoutId)
    {
        var fromLast = -1;
        var fromRun = -1;
        for (var index = 0; index < lines.Length; index++)
        {
            if (!lines[index].Stronger)
            {
                continue;
            }

            if (fromRun < 0)
            {
                fromRun = index;
            }

            if (lines[index].Last.WorkoutId == lastWorkoutId)
            {
                fromLast = index;
                break;
            }
        }

        return fromLast >= 0 ? fromLast : fromRun;
    }
}
