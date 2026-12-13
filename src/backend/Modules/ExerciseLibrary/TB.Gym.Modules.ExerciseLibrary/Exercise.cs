using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.ExerciseLibrary;

public sealed class Exercise : TenantEntity
{
    private readonly List<ExerciseMuscle> muscles = [];
    private readonly List<ExerciseTag> tags = [];
    private readonly List<ExerciseAlternative> alternatives = [];
    private readonly List<ExerciseMediaLink> media = [];

    private Exercise()
    {
    }

    private Exercise(Guid tenantId, ExerciseDefinition definition)
        : base(tenantId)
    {
        ApplyDefinition(definition);
    }

    private Exercise(Guid tenantId, Guid ownerClientProfileId)
        : base(tenantId)
    {
        OwnerClientProfileId = ownerClientProfileId;
        Equipment = ExerciseEquipment.Other;
        MovementPattern = MovementPattern.Other;
    }

    public string Name { get; private set; } = string.Empty;

    public string NormalizedName { get; private set; } = string.Empty;

    public string? Instructions { get; private set; }

    public ExerciseEquipment Equipment { get; private set; }

    public MovementPattern MovementPattern { get; private set; }

    public ExerciseClassification Classification { get; private set; }

    /// <summary>
    /// The coach's own name for an exercise of type Other ("Rehab"), shown as its type and offered by the
    /// library's Type filter (critique B9). It labels only: the exercise is Other in every other way.
    /// </summary>
    public string? TypeName { get; private set; }

    /// <summary>
    /// How a set of it is logged (TRN-054, the trainee fix plan's CX36a1): reps and a weight, the seconds of a hold, or
    /// the minutes of cardio. It labels and filters nothing; a coach's library keeps every exercise in reps.
    /// </summary>
    public ExerciseLogging Logging { get; private set; } = ExerciseLogging.Reps;

    public bool IsArchived { get; private set; }

    /// <summary>
    /// The client whose exercise of their own this is (LIB-008, T11a), or null for the library's. One with an owner is
    /// a name and a type alone, read by its owner's own reads only: the library-only filter keeps it out of the rest.
    /// </summary>
    public Guid? OwnerClientProfileId { get; private set; }

    public bool IsOwn => OwnerClientProfileId is not null;

    /// <summary>
    /// The names people also call it (LIB-009, the trainee fix plan's CX35a), in order: set by the house library's loader
    /// alone (<see cref="SetOtherNames"/>), read by TB Gym's exercise library and never by the coach's API. An exercise
    /// of one's own keeps none.
    /// </summary>
    public string[] OtherNames { get; private set; } = [];

    /// <summary>
    /// The fold of the name and of each other name, one a line (<see cref="ExerciseOtherNames.SearchNames"/>), which TB
    /// Gym's exercise library searches (LIB-010). Kept whenever the name or the names change; a search key sent to no one.
    /// An exercise of one's own keeps it empty, since the library's search never reads one (LIB-008).
    /// </summary>
    public string SearchNames { get; private set; } = string.Empty;

    public IReadOnlyCollection<ExerciseMuscle> Muscles => muscles;

    public IReadOnlyCollection<ExerciseTag> Tags => tags;

    public IReadOnlyCollection<ExerciseAlternative> Alternatives => alternatives;

    public IReadOnlyCollection<ExerciseMediaLink> Media => media;

    public static Exercise Create(Guid tenantId, ExerciseDefinition definition) =>
        new(tenantId, definition);

    /// <summary>
    /// An exercise of one's own (LIB-008): a name of 2 to 80 characters, one of the library's types and a way of logging
    /// it (reps and a weight when none is given, TRN-054), with no muscles, words, tags, swaps or demos, its equipment and
    /// pattern Other.
    /// </summary>
    public static Exercise CreateOwn(
        Guid tenantId,
        Guid ownerClientProfileId,
        string name,
        ExerciseClassification type,
        ExerciseLogging? logging = null)
    {
        if (ownerClientProfileId == Guid.Empty)
        {
            throw new ArgumentException("An exercise of one's own needs its owner.", nameof(ownerClientProfileId));
        }

        var exercise = new Exercise(tenantId, ownerClientProfileId);
        exercise.ChangeOwn(name, OwnExerciseRule.Type(type), logging);
        return exercise;
    }

    /// <summary>
    /// Renames an exercise of one's own, or gives it another type or another way of logging (none keeps its way); the
    /// caller has checked no set is logged on it before the type or the way changes. Returns whether anything changed.
    /// </summary>
    public bool ChangeOwn(string name, ExerciseClassification type, ExerciseLogging? logging = null)
    {
        if (!IsOwn)
        {
            throw new InvalidOperationException("Only an exercise of one's own is changed this way.");
        }

        if (IsArchived)
        {
            throw new InvalidOperationException("A removed exercise cannot be changed.");
        }

        var kept = OwnExerciseRule.Name(name);
        var wanted = OwnExerciseRule.Type(type);
        var way = logging is null ? Logging : ExerciseLoggingRule.Logging(logging);
        if (string.Equals(Name, kept, StringComparison.Ordinal) && Classification == wanted && Logging == way)
        {
            return false;
        }

        Name = kept;
        NormalizedName = OwnExerciseRule.NameKey(kept);
        Classification = wanted;
        Logging = way;
        return true;
    }

    /// <summary>
    /// Gives an exercise of TB Gym's library its other names (LIB-009), replacing the ones it had; returns whether
    /// anything changed. The house library's loader alone calls it (the lead's call L338).
    /// </summary>
    /// <exception cref="ArgumentException">The names break a limit (<see cref="ExerciseOtherNames.Message"/>).</exception>
    public bool SetOtherNames(IReadOnlyList<string> names)
    {
        if (IsOwn)
        {
            throw new InvalidOperationException("An exercise of one's own keeps no other names.");
        }

        if (IsArchived)
        {
            throw new InvalidOperationException("An archived exercise cannot be edited.");
        }

        var kept = ExerciseOtherNames.Read(names, Name);
        if (kept.SequenceEqual(OtherNames, StringComparer.Ordinal))
        {
            return false;
        }

        OtherNames = kept;
        SearchNames = ExerciseOtherNames.SearchNames(Name, kept);
        return true;
    }

    public void Update(ExerciseDefinition definition)
    {
        if (IsOwn)
        {
            throw new InvalidOperationException("An exercise of one's own is not edited as the library's.");
        }

        if (IsArchived)
        {
            throw new InvalidOperationException("An archived exercise cannot be edited.");
        }

        ApplyDefinition(definition);
    }

    public void Archive() => IsArchived = true;

    public void Restore() => IsArchived = false;

    private void ApplyDefinition(ExerciseDefinition definition)
    {
        ArgumentNullException.ThrowIfNull(definition);
        var name = ExerciseText.Required(definition.Name, 160, nameof(definition.Name));
        var instructions = ExerciseText.Optional(definition.Instructions, 8_000, nameof(definition.Instructions));

        if (!Enum.IsDefined(definition.Equipment) ||
            !Enum.IsDefined(definition.MovementPattern) ||
            !Enum.IsDefined(definition.Classification))
        {
            throw new ArgumentException("Exercise metadata contains an unsupported value.", nameof(definition));
        }

        var typeName = ExerciseTypes.OwnName(definition.Classification, definition.TypeName);
        // None keeps the way the exercise has: reps and a weight for a new one (TRN-054).
        var logging = definition.Logging is null ? Logging : ExerciseLoggingRule.Logging(definition.Logging);

        var requestedMuscles = definition.Muscles
            .DistinctBy(item => new { item.Muscle, item.Role })
            .OrderBy(item => item.Role)
            .ThenBy(item => item.Muscle)
            .ToArray();
        if (!requestedMuscles.Any(item => item.Role == MuscleRole.Primary))
        {
            throw new ArgumentException("At least one primary muscle is required.", nameof(definition));
        }

        var requestedTags = definition.Tags
            .Select(item => ExerciseText.Required(item, 60, nameof(definition.Tags)))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Order(StringComparer.OrdinalIgnoreCase)
            .Take(20)
            .ToArray();
        var requestedAlternatives = definition.Alternatives
            .DistinctBy(item => item.ExerciseId)
            .Take(20)
            .Select(item =>
            {
                if (item.ExerciseId == Guid.Empty || item.ExerciseId == Id)
                {
                    throw new ArgumentException("An alternative must reference another exercise.", nameof(definition));
                }

                return new ExerciseAlternativeDefinition(
                    item.ExerciseId,
                    ExerciseText.Optional(item.Note, 500, nameof(item.Note)));
            })
            .ToArray();
        var requestedMedia = definition.MediaAssetIds.Distinct().Take(10).ToArray();
        if (requestedMedia.Any(item => item == Guid.Empty))
        {
            throw new ArgumentException("Media ids cannot be empty.", nameof(definition));
        }

        Name = name;
        NormalizedName = name.ToUpperInvariant();
        // A staff edit or a rename keeps the other names (LIB-009); one a rename makes alike the name says nothing more.
        var nameKey = SearchFold.Comparable(name);
        if (OtherNames.Any(other => SearchFold.Comparable(other) == nameKey))
        {
            OtherNames = [.. OtherNames.Where(other => SearchFold.Comparable(other) != nameKey)];
        }

        SearchNames = ExerciseOtherNames.SearchNames(name, OtherNames);
        Instructions = instructions;
        Equipment = definition.Equipment;
        MovementPattern = definition.MovementPattern;
        Classification = definition.Classification;
        TypeName = typeName;
        Logging = logging;

        muscles.RemoveAll(existing => !requestedMuscles.Any(requested =>
            requested.Muscle == existing.Muscle && requested.Role == existing.Role));
        foreach (var requested in requestedMuscles.Where(requested => !muscles.Any(existing =>
                     existing.Muscle == requested.Muscle && existing.Role == requested.Role)))
        {
            muscles.Add(ExerciseMuscle.Create(TenantId, Id, requested.Muscle, requested.Role));
        }

        tags.RemoveAll(existing => !requestedTags.Contains(existing.Value, StringComparer.Ordinal));
        foreach (var requested in requestedTags.Where(requested =>
                     !tags.Any(existing => string.Equals(existing.Value, requested, StringComparison.Ordinal))))
        {
            tags.Add(ExerciseTag.Create(TenantId, Id, requested));
        }

        alternatives.RemoveAll(existing => !requestedAlternatives.Any(requested =>
            requested.ExerciseId == existing.AlternativeExerciseId && requested.Note == existing.Note));
        foreach (var alternative in requestedAlternatives.Where(requested =>
                     !alternatives.Any(existing =>
                         existing.AlternativeExerciseId == requested.ExerciseId && existing.Note == requested.Note)))
        {
            alternatives.Add(ExerciseAlternative.Create(
                TenantId,
                Id,
                alternative.ExerciseId,
                alternative.Note));
        }

        media.RemoveAll(existing =>
            existing.DisplayOrder >= requestedMedia.Length ||
            requestedMedia[existing.DisplayOrder] != existing.MediaAssetId);
        for (var displayOrder = 0; displayOrder < requestedMedia.Length; displayOrder++)
        {
            var mediaAssetId = requestedMedia[displayOrder];
            if (!media.Any(existing =>
                    existing.MediaAssetId == mediaAssetId && existing.DisplayOrder == displayOrder))
            {
                media.Add(ExerciseMediaLink.Create(TenantId, Id, mediaAssetId, displayOrder));
            }
        }
    }
}

public sealed class ExerciseMuscle : TenantEntity
{
    private ExerciseMuscle()
    {
    }

    private ExerciseMuscle(Guid tenantId, Guid exerciseId, MuscleGroup muscle, MuscleRole role)
        : base(tenantId)
    {
        if (!Enum.IsDefined(muscle) || !Enum.IsDefined(role))
        {
            throw new ArgumentException("Muscle and role are required.");
        }

        ExerciseId = exerciseId;
        Muscle = muscle;
        Role = role;
    }

    public Guid ExerciseId { get; private set; }

    public MuscleGroup Muscle { get; private set; }

    public MuscleRole Role { get; private set; }

    internal static ExerciseMuscle Create(Guid tenantId, Guid exerciseId, MuscleGroup muscle, MuscleRole role) =>
        new(tenantId, exerciseId, muscle, role);
}

public sealed class ExerciseTag : TenantEntity
{
    private ExerciseTag()
    {
    }

    private ExerciseTag(Guid tenantId, Guid exerciseId, string value)
        : base(tenantId)
    {
        ExerciseId = exerciseId;
        Value = value;
        NormalizedValue = value.ToUpperInvariant();
    }

    public Guid ExerciseId { get; private set; }

    public string Value { get; private set; } = string.Empty;

    public string NormalizedValue { get; private set; } = string.Empty;

    internal static ExerciseTag Create(Guid tenantId, Guid exerciseId, string value) =>
        new(tenantId, exerciseId, value);
}

public sealed class ExerciseAlternative : TenantEntity
{
    private ExerciseAlternative()
    {
    }

    private ExerciseAlternative(
        Guid tenantId,
        Guid exerciseId,
        Guid alternativeExerciseId,
        string? note)
        : base(tenantId)
    {
        ExerciseId = exerciseId;
        AlternativeExerciseId = alternativeExerciseId;
        Note = ExerciseText.Optional(note, 500, nameof(note));
    }

    public Guid ExerciseId { get; private set; }

    public Guid AlternativeExerciseId { get; private set; }

    public string? Note { get; private set; }

    internal static ExerciseAlternative Create(
        Guid tenantId,
        Guid exerciseId,
        Guid alternativeExerciseId,
        string? note) =>
        new(tenantId, exerciseId, alternativeExerciseId, note);
}

public sealed class ExerciseMediaLink : TenantEntity
{
    private ExerciseMediaLink()
    {
    }

    private ExerciseMediaLink(Guid tenantId, Guid exerciseId, Guid mediaAssetId, int displayOrder)
        : base(tenantId)
    {
        ExerciseId = exerciseId;
        MediaAssetId = mediaAssetId;
        DisplayOrder = displayOrder;
    }

    public Guid ExerciseId { get; private set; }

    public Guid MediaAssetId { get; private set; }

    public int DisplayOrder { get; private set; }

    internal static ExerciseMediaLink Create(
        Guid tenantId,
        Guid exerciseId,
        Guid mediaAssetId,
        int displayOrder) =>
        new(tenantId, exerciseId, mediaAssetId, displayOrder);
}

public sealed record ExerciseDefinition(
    string Name,
    string? Instructions,
    ExerciseEquipment Equipment,
    MovementPattern MovementPattern,
    ExerciseClassification Classification,
    IReadOnlyList<ExerciseMuscleDefinition> Muscles,
    IReadOnlyList<string> Tags,
    IReadOnlyList<ExerciseAlternativeDefinition> Alternatives,
    IReadOnlyList<Guid> MediaAssetIds,
    string? TypeName = null,
    ExerciseLogging? Logging = null);

public sealed record ExerciseMuscleDefinition(MuscleGroup Muscle, MuscleRole Role);

/// <summary>
/// How a set of an exercise is logged (TRN-054, the trainee fix plan's CX36a1): which boxes a set of it holds in a
/// workout of one's own. It is no type (LIB-005): it labels nothing and filters nothing. The column holds the name.
/// </summary>
public enum ExerciseLogging
{
    /// <summary>Reps and a weight, as every exercise was logged before CX36a1.</summary>
    Reps = 1,

    /// <summary>A hold, in seconds.</summary>
    Seconds = 2,

    /// <summary>Cardio, in minutes.</summary>
    Minutes = 3,
}

/// <summary>Who may set a way of logging other than reps (TRN-054, the lead's calls L351 and L355), and its refusals.</summary>
public static class ExerciseLoggingRule
{
    /// <summary>The error's field on the staff's routes.</summary>
    public const string Field = "logging";

    /// <summary>A coach's library keeps every exercise in reps: only TB Gym's own logs a hold or cardio.</summary>
    public const string HouseOnlyMessage = "Only TB Gym’s own exercise library logs holds and cardio.";

    public const string Message = "Choose how the exercise is logged: reps, seconds or minutes.";

    /// <summary>Whether a library outside TB Gym's own may take the way: reps alone, or none.</summary>
    public static bool AnySpaceTakes(ExerciseLogging? logging) => logging is null or ExerciseLogging.Reps;

    /// <exception cref="ArgumentException">The way is none or not one of the three.</exception>
    public static ExerciseLogging Logging(ExerciseLogging? logging) =>
        logging is { } value && Enum.IsDefined(value) ? value : throw new ArgumentException(Message, nameof(logging));
}

public sealed record ExerciseAlternativeDefinition(Guid ExerciseId, string? Note);

/// <summary>
/// The kind of exercise (critique B9): seven types, each said in one line under the Type select. A type
/// labels and filters the library; none changes what a program may prescribe. The column holds the name,
/// so General became Other by a data migration, with the same number.
/// </summary>
public enum ExerciseClassification
{
    Strength = 1,
    Other = 2,
    /// <summary>Mobility and flexibility.</summary>
    Mobility = 3,
    Conditioning = 4,
    Power = 5,
    /// <summary>Balance and coordination.</summary>
    Balance = 6,
    /// <summary>Warm-up and activation.</summary>
    WarmUp = 7,
}

/// <summary>Other's own name (critique B9, LIB-005): optional, up to 40 characters, never another type's.</summary>
public static class ExerciseTypes
{
    public const int MaximumOwnNameLength = 40;

    /// <summary>The types' names on screen and on the wire, which an own name may not repeat.</summary>
    private static readonly HashSet<string> TakenNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "Strength",
        "Power",
        "Conditioning",
        "Mobility",
        "Mobility and flexibility",
        "Balance",
        "Balance and coordination",
        "WarmUp",
        "Warm-up",
        "Warm up",
        "Warm-up and activation",
    };

    /// <summary>
    /// The name kept for <paramref name="classification"/>: trimmed, or null when none was given. "Other" itself
    /// says nothing more, so it is kept as none.
    /// </summary>
    public static string? OwnName(ExerciseClassification classification, string? typeName)
    {
        if (string.IsNullOrWhiteSpace(typeName))
        {
            return null;
        }

        var name = typeName.Trim();
        if (classification != ExerciseClassification.Other)
        {
            throw new ArgumentException("Only an exercise of type Other takes a name of your own.", nameof(typeName));
        }

        if (name.Length > MaximumOwnNameLength)
        {
            throw new ArgumentException(
                $"Keep the type's name to {MaximumOwnNameLength} characters.",
                nameof(typeName));
        }

        if (string.Equals(name, "Other", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return TakenNames.Contains(name)
            ? throw new ArgumentException(
                $"{name} is one of the types already. Choose it as the type, or give this one another name.",
                nameof(typeName))
            : name;
    }
}

public enum ExerciseEquipment
{
    None = 1,
    Barbell = 2,
    Dumbbell = 3,
    Kettlebell = 4,
    Machine = 5,
    Cable = 6,
    Band = 7,
    Bodyweight = 8,
    SpecialtyBar = 9,
    Other = 10,
}

public enum MovementPattern
{
    Squat = 1,
    Hinge = 2,
    HorizontalPush = 3,
    VerticalPush = 4,
    HorizontalPull = 5,
    VerticalPull = 6,
    Carry = 7,
    Rotation = 8,
    Locomotion = 9,
    Isolation = 10,
    Mobility = 11,
    Other = 12,
}

public enum MuscleGroup
{
    Chest = 1,
    Back = 2,
    Shoulders = 3,
    Biceps = 4,
    Triceps = 5,
    Forearms = 6,
    Quadriceps = 7,
    Hamstrings = 8,
    Glutes = 9,
    Calves = 10,
    Abdominals = 11,
    Adductors = 12,
    Abductors = 13,
    FullBody = 14,
    Other = 15,
}

public enum MuscleRole
{
    Primary = 1,
    Secondary = 2,
}

internal static class ExerciseText
{
    public static string Required(string value, int maxLength, string parameterName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        var normalized = value.Trim();
        return normalized.Length <= maxLength
            ? normalized
            : throw new ArgumentException($"The value cannot exceed {maxLength} characters.", parameterName);
    }

    public static string? Optional(string? value, int maxLength, string parameterName) =>
        string.IsNullOrWhiteSpace(value) ? null : Required(value, maxLength, parameterName);
}
