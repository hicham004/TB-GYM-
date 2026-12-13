namespace TB.Gym.Modules.ExerciseLibrary;

/// <summary>
/// Exercises of one's own (LIB-008, the trainee fix plan's T11a, decision D4): a current client of the house adds an
/// exercise TB Gym's library lacks, private to them. It is a row of the exercise table with an owner, kept out of every
/// read of the library by the library-only filter: no staff read, no pool read, no program, no loader and no other
/// trainee returns it. The house's setting <c>OwnExercisesPerTrainee</c> switches them on and caps them.
/// </summary>
public interface IOwnExerciseService
{
    Task<OwnExerciseResult> ListAsync(CancellationToken cancellationToken);

    Task<OwnExerciseResult> AddAsync(AddOwnExerciseRequest request, CancellationToken cancellationToken);

    Task<OwnExerciseResult> ChangeAsync(
        Guid exerciseId,
        ChangeOwnExerciseRequest request,
        CancellationToken cancellationToken);

    Task<OwnExerciseResult> RemoveAsync(
        Guid exerciseId,
        RemoveOwnExerciseRequest request,
        CancellationToken cancellationToken);
}

/// <summary>
/// An exercise of one's own: a name, one of the library's types and how a set of it is logged (TRN-054; none reads reps
/// and a weight).
/// </summary>
public sealed record AddOwnExerciseRequest(string? Name, ExerciseClassification? Type, ExerciseLogging? Logging = null);

/// <summary>
/// A new name, and a new type or a new way of logging it while no set is logged on it (none keeps each). What already
/// stands changes nothing whatever version comes.
/// </summary>
public sealed record ChangeOwnExerciseRequest(
    string? Name,
    uint Version,
    ExerciseClassification? Type = null,
    ExerciseLogging? Logging = null);

public sealed record RemoveOwnExerciseRequest(uint Version);

/// <summary>
/// The caller's exercises of their own still kept, in the library's natural order of name, and the house's number for
/// them.
/// </summary>
/// <param name="Limit">How many one may keep: the house's setting, on every plan.</param>
/// <param name="Used">How many are kept now; a removed one no longer counts (the lead's call L11).</param>
/// <param name="CanAdd">Whether one more may be added now.</param>
public sealed record OwnExercisesView(IReadOnlyList<OwnExerciseView> Exercises, int Limit, int Used, bool CanAdd);

/// <param name="IsLogged">
/// A set is logged on it, so its type and its way of logging stay and removing it keeps it in history.
/// </param>
/// <param name="Logging">How a set of it is logged (TRN-054).</param>
public sealed record OwnExerciseView(
    Guid ExerciseId,
    string Name,
    ExerciseClassification Type,
    uint Version,
    bool IsLogged,
    ExerciseLogging Logging);

public sealed record OwnExerciseResult(
    OwnExerciseStatus Status,
    OwnExercisesView? List = null,
    OwnExerciseView? Exercise = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? Code = null,
    string? Message = null);

public enum OwnExerciseStatus
{
    Success = 1,
    Removed = 2,
    NotFound = 3,
    Forbidden = 4,
    Invalid = 5,
    Conflict = 6,
}

/// <summary>The rules of an exercise of one's own (LIB-008): its name, its cap and its refusals.</summary>
public static class OwnExerciseRule
{
    public const int MinimumNameLength = 2;

    public const int MaximumNameLength = 80;

    /// <summary>
    /// The most the house's setting allows. The Tenancy module holds the same figure
    /// (<c>HouseSettingRule.MaximumOwnExercises</c>), and a test keeps the two equal.
    /// </summary>
    public const int MaximumPerTrainee = 50;

    public const string NameMessage = "Give the exercise a name of 2 to 80 characters.";

    public const string TypeMessage = "Choose the exercise's type.";

    public const string NameTakenCode = "own_exercise_name_taken";

    public const string NameTakenMessage = "You already have an exercise of your own with that name.";

    public const string LimitCode = "own_exercise_limit";

    public const string TypeLockedCode = "own_exercise_type_locked";

    public const string TypeLockedMessage = "Sets are logged on this exercise, so its type stays as it is.";

    public const string LoggingLockedCode = "own_exercise_logging_locked";

    /// <summary>The way of logging locks with the type once a set is logged on it (the lead's call L353).</summary>
    public const string LoggingLockedMessage = "Sets are logged on this exercise, so how it’s logged stays as it is.";

    /// <summary>
    /// The name as it is kept: trimmed, 2 to 80 characters, each counted as the database counts it (a character outside
    /// the basic plane, an emoji, is one, though .NET holds it in two).
    /// </summary>
    /// <exception cref="ArgumentException">The name is missing, too short or too long.</exception>
    public static string Name(string? name)
    {
        var trimmed = name?.Trim() ?? string.Empty;
        return trimmed.EnumerateRunes().Count() is < MinimumNameLength or > MaximumNameLength
            ? throw new ArgumentException(NameMessage, nameof(name))
            : trimmed;
    }

    /// <summary>The key that keeps one name per trainee, whatever its case.</summary>
    public static string NameKey(string name) => name.Trim().ToUpperInvariant();

    /// <exception cref="ArgumentException">The type is not one of the library's.</exception>
    public static ExerciseClassification Type(ExerciseClassification? type) =>
        type is { } value && Enum.IsDefined(value) ? value : throw new ArgumentException(TypeMessage, nameof(type));

    /// <summary>"You can keep {n} exercises of your own. Remove one to add another."</summary>
    public static string LimitRefusal(int limit) =>
        limit == 1
            ? "You can keep 1 exercise of your own. Remove it to add another."
            : $"You can keep {limit} exercises of your own. Remove one to add another.";
}
