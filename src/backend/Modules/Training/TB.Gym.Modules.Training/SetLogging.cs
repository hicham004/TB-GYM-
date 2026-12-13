namespace TB.Gym.Modules.Training;

/// <summary>
/// How the sets of a workout's exercise are logged (TRN-055, the trainee fix plan's CX36a2): the exercise library's way
/// (TRN-054) mirrored into Training, taken when the exercise is added to a workout of one's own and never changed, so a
/// later change in the library never changes a set already logged (the lead's call L357). A program's exercise and a
/// coach's workout's always log reps (L361). The column holds the name.
/// </summary>
public enum SetLogging
{
    /// <summary>Reps and a weight, as every set was logged before CX36a2.</summary>
    Reps = 1,

    /// <summary>A hold: seconds, with a weight and an effort when there are some, never reps.</summary>
    Seconds = 2,

    /// <summary>Cardio: whole minutes, and nothing else.</summary>
    Minutes = 3,
}
