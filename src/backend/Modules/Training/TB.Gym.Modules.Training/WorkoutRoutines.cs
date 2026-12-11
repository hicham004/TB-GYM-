using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>
/// A routine (TRN-036, the trainee fix plan's T10a, decision D9): a workout of one's own saved to be started again,
/// its exercises in order with how many sets each. It is a template, not something done, so it is renamed, replaced
/// and deleted outright; the workouts started from it keep their own name and rows.
/// </summary>
public static class WorkoutRoutineRule
{
    /// <summary>The longest name a routine, or a workout of one's own, carries.</summary>
    public const int MaximumNameLength = 60;

    /// <summary>
    /// The most routines anyone keeps: a paid plan's ceiling, and the highest number the house's setting for Free
    /// takes (the Tenancy module's <c>HouseSettingRule.MaximumRoutines</c> holds the same figure).
    /// </summary>
    public const int MaximumPerTrainee = 50;

    /// <summary>The most exercises a routine holds: as many as one workout holds (TRN-024's limits).</summary>
    public const int MaximumExercises = OwnWorkoutRule.MaximumExercises;

    /// <summary>The most sets an exercise of a routine holds: as many as one workout gives it.</summary>
    public const int MaximumSetsPerExercise = OwnWorkoutRule.MaximumSetsPerExercise;

    public const string LimitCode = "routine_limit";

    public const string EmptyCode = "routine_empty";

    public const string NameTakenCode = "routine_name_taken";

    public const string NameRequiredMessage = "Give the routine a name.";

    public const string NameTooLongMessage = "A routine's name is at most 60 characters.";

    public const string WorkoutNameTooLongMessage = "A workout's name is at most 60 characters.";

    public const string NameTakenMessage = "You already have a routine with this name. Choose another name.";

    /// <summary>What a start answers when none of the routine's exercises can be logged now (LIB-004).</summary>
    public const string NothingToStartMessage =
        "None of this routine's exercises is in the exercise library now, so there is nothing to start.";

    /// <summary>What a save answers when the workout holds no exercise that can be kept.</summary>
    public const string NothingToSaveMessage =
        "That workout has no exercises in the exercise library now, so there is nothing to save.";

    /// <summary>What a program's finished workout answers when it is to be saved as a routine.</summary>
    public const string NotOwnMessage =
        "Only a workout of your own can be saved as a routine. A program's workout stays with its program.";

    /// <summary>What a workout of one's own still running answers when it is to be saved as a routine.</summary>
    public const string NotFinishedMessage = "Finish this workout before you save it as a routine.";

    /// <summary>A routine's name: trimmed, 1 to 60 characters.</summary>
    public static string Name(string? value)
    {
        var name = value?.Trim() ?? string.Empty;
        if (name.Length == 0)
        {
            throw new ArgumentException(NameRequiredMessage, nameof(value));
        }

        return name.Length <= MaximumNameLength ? name : throw new ArgumentException(NameTooLongMessage, nameof(value));
    }

    /// <summary>
    /// The name of a workout of one's own given at its finish: null when nothing is typed, which keeps the name it
    /// has; otherwise trimmed and 60 characters at most.
    /// </summary>
    public static string? WorkoutName(string? value)
    {
        var name = value?.Trim() ?? string.Empty;
        if (name.Length == 0)
        {
            return null;
        }

        return name.Length <= MaximumNameLength
            ? name
            : throw new ArgumentException(WorkoutNameTooLongMessage, nameof(value));
    }

    /// <summary>
    /// The form two names are compared in, so one client never keeps two routines whose names differ only by case or
    /// by spaces around them; a database index keeps it unique per client.
    /// </summary>
    public static string NameKey(string name) => Name(name).ToUpperInvariant();

    /// <summary>
    /// The most routines a trainee may keep (D9, the lead's call L10): null while the house's setting is empty, which
    /// keeps routines switched off; the setting on Free; the paid ceiling under any paid plan. Only saving a new one
    /// is measured against it: a trainee over it keeps, renames, replaces and starts every routine they have.
    /// </summary>
    public static int? Ceiling(int? routinesOnFree, bool onFree) =>
        routinesOnFree is not > 0
            ? null
            : onFree ? Math.Min(routinesOnFree.Value, MaximumPerTrainee) : MaximumPerTrainee;

    /// <summary>
    /// The refusal of a save past the ceiling: Free's words on Free, ending with what a paid plan keeps (the trainee fix
    /// plan's CX21a, the lead's call L259), so a save refused in a race reads as the screen does; the plain limit under a
    /// paid plan.
    /// </summary>
    public static string LimitRefusal(int ceiling, bool onFree) =>
        onFree
            ? ceiling == 1
                ? $"Free keeps 1 routine. Remove it to save another. Pro keeps {MaximumPerTrainee}."
                : $"Free keeps {ceiling} routines. Remove one to save another. Pro keeps {MaximumPerTrainee}."
            : $"You can keep {ceiling} routines. Remove one to save another.";
}

/// <summary>One exercise of a routine as it is saved: the library's exercise and how many sets it starts with.</summary>
public readonly record struct WorkoutRoutineStep(Guid ExerciseId, int Sets);

/// <summary>A client's routine (TRN-036): a name and its exercises in order.</summary>
public sealed class WorkoutRoutine : TenantEntity
{
    private readonly List<WorkoutRoutineExercise> exercises = [];

    private WorkoutRoutine()
    {
    }

    private WorkoutRoutine(Guid tenantId, Guid clientProfileId, string name, IReadOnlyList<WorkoutRoutineStep> steps)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A client id is required.", nameof(clientProfileId));
        }

        ClientProfileId = clientProfileId;
        Name = WorkoutRoutineRule.Name(name);
        NormalizedName = WorkoutRoutineRule.NameKey(Name);
        var checkedSteps = Checked(steps);
        for (var index = 0; index < checkedSteps.Count; index++)
        {
            exercises.Add(new WorkoutRoutineExercise(tenantId, Id, index + 1, checkedSteps[index]));
        }
    }

    public Guid ClientProfileId { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>The name as two names are compared (<see cref="WorkoutRoutineRule.NameKey"/>).</summary>
    public string NormalizedName { get; private set; } = string.Empty;

    /// <summary>Moves with every change, its exercises' too, so the routine's version moves with them.</summary>
    public int MutationSequence { get; private set; }

    public IReadOnlyCollection<WorkoutRoutineExercise> Exercises => exercises;

    /// <summary>Saves a routine: at least one exercise, at most a workout's 40, each with 1 to 20 sets.</summary>
    public static WorkoutRoutine Save(
        Guid tenantId,
        Guid clientProfileId,
        string name,
        IReadOnlyList<WorkoutRoutineStep> steps) =>
        new(tenantId, clientProfileId, name, steps);

    /// <summary>Gives the routine another name; false when it already reads exactly so, and nothing changes.</summary>
    public bool Rename(string name)
    {
        var renamed = WorkoutRoutineRule.Name(name);
        if (string.Equals(renamed, Name, StringComparison.Ordinal))
        {
            return false;
        }

        Name = renamed;
        NormalizedName = WorkoutRoutineRule.NameKey(renamed);
        AdvanceMutation();
        return true;
    }

    /// <summary>
    /// Replaces what the routine holds with <paramref name="steps"/>, place by place: a place still used takes its new
    /// exercise and sets, places past the new last are given back for removal, and new places are added. Nothing
    /// changes, and nothing is given back, when the routine already holds exactly these.
    /// </summary>
    /// <returns>Whether anything changed, the exercises added at new places and those that left the routine.</returns>
    public (bool Changed, IReadOnlyList<WorkoutRoutineExercise> Added, IReadOnlyList<WorkoutRoutineExercise> Removed)
        Replace(IReadOnlyList<WorkoutRoutineStep> steps)
    {
        var checkedSteps = Checked(steps);
        var ordered = exercises.OrderBy(item => item.Position).ToList();
        if (ordered.Select(item => new WorkoutRoutineStep(item.ExerciseId, item.SetCount)).SequenceEqual(checkedSteps))
        {
            return (false, [], []);
        }

        var added = new List<WorkoutRoutineExercise>();
        for (var index = 0; index < checkedSteps.Count; index++)
        {
            if (index < ordered.Count)
            {
                ordered[index].Become(checkedSteps[index]);
            }
            else
            {
                var exercise = new WorkoutRoutineExercise(TenantId, Id, index + 1, checkedSteps[index]);
                exercises.Add(exercise);
                added.Add(exercise);
            }
        }

        var removed = ordered.Skip(checkedSteps.Count).ToList();
        foreach (var item in removed)
        {
            exercises.Remove(item);
        }

        AdvanceMutation();
        return (true, added, removed);
    }

    private static List<WorkoutRoutineStep> Checked(IReadOnlyList<WorkoutRoutineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        if (steps.Count == 0)
        {
            throw new ArgumentException("A routine holds at least one exercise.", nameof(steps));
        }

        if (steps.Count > WorkoutRoutineRule.MaximumExercises)
        {
            throw new ArgumentException(
                $"A routine holds at most {WorkoutRoutineRule.MaximumExercises} exercises.",
                nameof(steps));
        }

        foreach (var step in steps)
        {
            if (step.ExerciseId == Guid.Empty)
            {
                throw new ArgumentException("Each exercise of a routine names an exercise.", nameof(steps));
            }

            if (step.Sets is < 1 or > WorkoutRoutineRule.MaximumSetsPerExercise)
            {
                throw new ArgumentException(
                    $"Each exercise of a routine holds 1 to {WorkoutRoutineRule.MaximumSetsPerExercise} sets.",
                    nameof(steps));
            }
        }

        return [.. steps];
    }

    private void AdvanceMutation() => MutationSequence = checked(MutationSequence + 1);
}

/// <summary>One place of a routine (TRN-036): an exercise of the house's library and the sets it starts with.</summary>
public sealed class WorkoutRoutineExercise : TenantEntity
{
    private WorkoutRoutineExercise()
    {
    }

    internal WorkoutRoutineExercise(Guid tenantId, Guid routineId, int position, WorkoutRoutineStep step)
        : base(tenantId)
    {
        RoutineId = routineId;
        Position = position;
        ExerciseId = step.ExerciseId;
        SetCount = step.Sets;
    }

    public Guid RoutineId { get; private set; }

    /// <summary>Its place in the routine, from 1. One exercise may hold two places, as in a workout.</summary>
    public int Position { get; private set; }

    public Guid ExerciseId { get; private set; }

    /// <summary>How many empty sets the exercise starts with in a workout started from the routine.</summary>
    public int SetCount { get; private set; }

    internal void Become(WorkoutRoutineStep step)
    {
        ExerciseId = step.ExerciseId;
        SetCount = step.Sets;
    }
}
