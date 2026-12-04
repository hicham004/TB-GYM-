namespace TB.Gym.Modules.Training;

/// <summary>
/// Coach's workouts (TRN-038, the trainee fix plan's CX11a2; D1 as the coachless plan's default 2, with its R13 and R15): a
/// workout of one's own started from a session of TB Gym's program, named after it, its moves the session's, with the
/// session's sets and reps read as a guide. Of two kinds: a session of the trainee's live follow of the starter, any week,
/// done once a follow; or a try, the first session of week 1 of an offered program not marked Start here, once a program
/// whatever became of it. Nothing in it is prescribed: its sets hold only what was typed (TRN-033).
/// </summary>
public static class CoachWorkoutRule
{
    /// <summary>The field a start names when it is sent from a house session and from anything else too.</summary>
    public const string SourceField = "fromHouseSessionId";

    public const string OneSourceMessage = "Start from one thing at a time.";

    public const string SessionDoneCode = "starter_session_done";

    public const string TryUsedCode = "try_day_used";

    public const string NotFollowedCode = "starter_not_followed";

    public const string EmptyCode = "house_session_empty";

    /// <summary>
    /// The name a coach's workout carries (<c>OwnName</c>): its session's, trimmed, and past a workout's 60 characters cut
    /// with "…" as TRN-027 shortens a week's name, a character made of two halves never cut in two.
    /// </summary>
    public static string WorkoutName(string sessionName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(sessionName);
        var name = sessionName.Trim();
        if (name.Length > WorkoutRoutineRule.MaximumNameLength)
        {
            var cut = WorkoutRoutineRule.MaximumNameLength - 1;
            if (char.IsHighSurrogate(name[cut - 1]))
            {
                cut--;
            }

            name = $"{name[..cut].TrimEnd()}…";
        }

        return name.Trim();
    }

    /// <summary>
    /// A session as its refusals name it: its name, and its week when the program runs more than one, since a starter's
    /// weeks repeat the same names.
    /// </summary>
    public static string SessionLabel(string name, int weekNumber, bool severalWeeks) =>
        severalWeeks ? $"{name.Trim()} of week {weekNumber}" : name.Trim();

    public static string SessionDoneMessage(string session, string? next, string program) =>
        next is null
            ? $"You did {session} already, and every session of {program} is done."
            : $"You did {session} already. Your next one is {next}.";

    /// <param name="fullProgramTier">The house tier a whole program comes with, as a person reads it (the Training module names no tier).</param>
    public static string TryUsedMessage(string session, string program, string fullProgramTier) =>
        $"You tried {session} of {program} already. The whole program comes with {fullProgramTier}.";

    public static string NotFollowedMessage(string program) => $"Start {program} from its card first.";

    public static string EmptyMessage(string session) =>
        $"None of {session}'s moves is in TB Gym's exercise library now, so there is nothing to start.";
}

/// <summary>Which kind of house session a coach's workout was started from (TRN-038).</summary>
public enum CoachWorkoutKind
{
    /// <summary>A session of the trainee's follow of TB Gym's starter.</summary>
    Starter = 1,

    /// <summary>Try Day A: the first session of week 1 of an offered program not marked Start here, once a program.</summary>
    Try = 2,
}

/// <summary>
/// <c>SessionGuide</c> v1 (TRN-038, the trainee fix plan's CX11a2): what a coach's workout reads as its guide from the
/// immutable version of the session it was started from (ADR 0007), never stored in the workout. Pure and explainable:
/// it repeats what the session writes and works nothing out from a max, since Free has no calculations (STR-021). Its one
/// derived number is "could lift about", the top of a set's reps plus the reps it leaves (10 − RPE, STR-003), rounded
/// down to a whole number.
/// </summary>
public static class SessionGuide
{
    public const string Key = "SessionGuide";

    public const int Version = 1;

    /// <summary>
    /// The guide to one exercise of a session: its note, its working and warm-up set counts, the lowest and highest reps
    /// of its working sets (as the sample week reads them: every set when none is a working set), and, where every such
    /// set gives the same, the rest, a typed weight with its unit and "could lift about"; then each set's own lines.
    /// </summary>
    public static SessionGuideExerciseView Of(ProgramTemplateExercise exercise)
    {
        ArgumentNullException.ThrowIfNull(exercise);
        var sets = exercise.Sets.OrderBy(set => set.Position).ToArray();
        var working = sets.Where(set => set.SetType != TrainingSetType.WarmUp).ToArray();
        var counted = working.Length > 0 ? working : sets;
        var weights = counted.Select(TypedWeight).Distinct().ToArray();
        var couldLift = counted.Select(CouldLiftAbout).Distinct().ToArray();
        var rests = counted.Select(set => set.RestSeconds).Distinct().ToArray();
        var (weight, unit) = weights.Length == 1 ? weights[0] : (null, null);
        return new SessionGuideExerciseView(
            exercise.Id,
            exercise.CoachNotes,
            working.Length,
            sets.Length - working.Length,
            counted.Length == 0 ? null : counted.Min(set => set.RepetitionsMinimum),
            counted.Length == 0 ? null : counted.Max(set => set.RepetitionsMaximum ?? set.RepetitionsMinimum),
            rests.Length == 1 ? rests[0] : null,
            weight,
            unit,
            couldLift.Length == 1 ? couldLift[0] : null,
            [.. sets.Select(SetOf)]);
    }

    /// <summary>A set's own lines: warm-up or not, its reps, a typed weight, its RPE with the reps it leaves, rest, tempo, note.</summary>
    public static SessionGuideSetView SetOf(ProgramTemplateSet set)
    {
        ArgumentNullException.ThrowIfNull(set);
        var (weight, unit) = TypedWeight(set);
        return new SessionGuideSetView(
            set.Position,
            set.SetType == TrainingSetType.WarmUp,
            set.RepetitionsMinimum,
            set.RepetitionsMaximum,
            weight,
            unit,
            set.TargetRpe,
            set.TargetRpe is { } rpe ? TrainingExertion.RirFromRpe(rpe) : null,
            set.RestSeconds,
            set.Tempo,
            set.CoachNotes);
    }

    /// <summary>
    /// "Could lift about": the top of the set's reps plus the reps its RPE leaves, rounded down; null without both.
    /// </summary>
    public static int? CouldLiftAbout(ProgramTemplateSet set)
    {
        ArgumentNullException.ThrowIfNull(set);
        return (set.RepetitionsMaximum ?? set.RepetitionsMinimum) is { } top && set.TargetRpe is { } rpe
            ? (int)decimal.Floor(top + TrainingExertion.RirFromRpe(rpe))
            : null;
    }

    /// <summary>
    /// A weight the coach typed (<see cref="TrainingLoadStrategy.Direct"/> alone) with its unit. None for a weight worked
    /// out from a max (a share, the Epley curve or the chart), a last time + step set's, or no prescribed load.
    /// </summary>
    private static (decimal? Weight, TrainingLoadUnit? Unit) TypedWeight(ProgramTemplateSet set) =>
        set.LoadStrategy == TrainingLoadStrategy.Direct && set.DirectLoad is { } load && set.LoadUnit is { } unit
            ? (load, unit)
            : (null, null);
}
