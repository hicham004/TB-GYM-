namespace TB.Gym.Modules.Training;

/// <summary>
/// A workout of one's own (TRN-033, notes plan N9b2): what a client of the house logs from its exercise pool with no
/// program behind it. Nothing in it is prescribed or worked out (Free's "no calculation", decision 32): its sets hold
/// only what was typed, within <see cref="WorkoutSetPerformance"/>'s limits.
/// </summary>
public static class OwnWorkoutRule
{
    /// <summary>The name every workout of one's own carries, where a program's workout shows its session's name.</summary>
    public const string Name = "Workout";

    /// <summary>The most exercises one workout holds: a program's session's limit (TRN-024).</summary>
    public const int MaximumExercises = 40;

    /// <summary>The most sets one exercise holds: a program's session's limit (TRN-024).</summary>
    public const int MaximumSetsPerExercise = 20;

    /// <summary>
    /// The most workouts of one's own a client starts on one of the house's days: far beyond a real day's training, it
    /// bounds what one account can write, since a workout is never deleted.
    /// </summary>
    public const int MaximumStartedPerDay = 10;

    /// <summary>
    /// The refusal of a set ticked done with neither reps nor a weight (T5a): a program's tick with nothing typed stays
    /// valid, as a mobility set, but here nothing would be logged.
    /// </summary>
    public const string NothingTypedRefusal = "Type your reps or a weight before logging this set.";

    /// <summary>The longest hold, in seconds (TRN-055, the lead's call L359): 60 minutes.</summary>
    public const int MaximumHoldSeconds = 3_600;

    /// <summary>The longest cardio set, in seconds (TRN-055, L359): 600 minutes, in whole minutes from 1.</summary>
    public const int MaximumCardioSeconds = 36_000;

    /// <summary>A hold ticked done with no seconds (TRN-055, the lead's call L360).</summary>
    public const string SecondsMissingRefusal = "Type the seconds before logging this set.";

    /// <summary>A cardio set ticked done with no minutes (TRN-055, L360).</summary>
    public const string MinutesMissingRefusal = "Type the minutes before logging this set.";

    /// <summary>A time on a set logged in reps and a weight, a program's set included (TRN-055, L360).</summary>
    public const string RepsOnlyRefusal = "This exercise is logged in reps and weight.";

    /// <summary>Reps on a hold (TRN-055, L360).</summary>
    public const string HoldRepsRefusal = "A hold is logged in seconds, not reps.";

    /// <summary>Reps, a weight or an effort on a cardio set (TRN-055, L360).</summary>
    public const string CardioAloneRefusal = "Cardio is logged in minutes alone.";

    /// <summary>A hold outside 1 second to 60 minutes (TRN-055, L360).</summary>
    public const string HoldRangeRefusal = "A hold lasts 1 second to 60 minutes.";

    /// <summary>A cardio set outside 1 to 600 whole minutes (TRN-055, L360).</summary>
    public const string CardioRangeRefusal = "Cardio lasts 1 to 600 minutes.";

    /// <summary>
    /// The empty sets an exercise starts with in a workout started from a finished one: as many as were done there, at
    /// least one and at most the limit. No weight, rep or effort is carried in.
    /// </summary>
    public static int SetsCarriedOver(int completedSets) => Math.Clamp(completedSets, 1, MaximumSetsPerExercise);
}

/// <summary>
/// A workout of one's own refused a change (TRN-033): the workout is a program's, a limit is reached, the set is not
/// its exercise's last, or (ADR 0042) the workout is not finished yet or the set was never logged.
/// </summary>
public sealed class OwnWorkoutConflictException(string code, string message) : InvalidOperationException(message)
{
    public const string NotOwnCode = "own_workout_only";
    public const string LimitCode = "own_workout_limit";
    public const string NotLastSetCode = "own_workout_not_last_set";

    /// <summary>A workout of one's own still running is changed in the player, or discarded; never removed (T9b).</summary>
    public const string NotFinishedCode = "own_workout_not_finished";

    /// <summary>A set never ticked done holds nothing logged, so there is nothing to correct (T9b).</summary>
    public const string SetNotLoggedCode = "set_not_logged";

    /// <summary>What a program's workout answers when an exercise or set is added to it or taken from it.</summary>
    public const string NotOwnMessage =
        "Exercises and sets are added or taken away only in a workout of your own, not in a program's workout.";

    /// <summary>What a program's workout answers when it is asked to be discarded (ADR 0042): it is finished instead.</summary>
    public const string NotOwnDiscardMessage =
        "Only a workout of your own can be discarded. Finish a program's workout with what you logged.";

    /// <summary>What a program's workout answers when it is asked to be removed (ADR 0042, T9b): it stays.</summary>
    public const string NotOwnRemoveMessage =
        "Only a workout of your own can be removed. A program's workout stays in your history.";

    /// <summary>What a program's workout answers when it is given a name at its finish (TRN-036, T10a).</summary>
    public const string NotOwnNameMessage =
        "Only a workout of your own takes a name. A program's workout keeps its session's name.";

    /// <summary>What a program's workout answers when one of its sets is to be corrected (ADR 0042, T9b).</summary>
    public const string NotOwnCorrectMessage =
        "Only a set in a workout of your own can be corrected. A program's workout stays as you logged it.";

    /// <summary>What a workout of one's own still running answers when it is asked to be removed (T9b).</summary>
    public const string NotFinishedRemoveMessage =
        "Only a finished workout can be removed. Discard a workout you are still doing.";

    /// <summary>What a workout of one's own still running answers when a set is to be corrected (T9b).</summary>
    public const string NotFinishedCorrectMessage =
        "This workout isn't finished yet. Change the set in the workout itself.";

    /// <summary>What a set never ticked done answers when it is to be corrected (T9b).</summary>
    public const string SetNotLoggedMessage = "Only a set you logged can be corrected.";

    public string Code { get; } = code;
}
