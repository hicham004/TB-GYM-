using System.Globalization;

namespace TB.Gym.Modules.Strength;

/// <summary>
/// A max a self-directed trainee of the house types for themselves (STR-021, notes plan N9c3): the training max a
/// program works its weights out from, recorded like a coach's (append-only, STR-001), with its own method name so
/// the history says who typed it. Sensible values only: a typing slip of a trainee alone has nobody to catch it.
/// Since trainee plan CX20a4 a trainee may instead work it out from a set they did (STR-023), with the coach's two
/// factories (STR-017), and each write goes under an idempotency key bound to the trainee, the lift and the numbers
/// (STR-022).
/// </summary>
public static class TraineeMaxRule
{
    public const string MethodKey = "TraineeTyped";
    public const string MethodVersion = "1.0";
    public const decimal KilogramCeiling = 500m;
    public const decimal PoundCeiling = 1100m;

    /// <summary>Why a typed max is refused, in plain words, by field ("value", "unit"); empty when it is sensible.</summary>
    public static IReadOnlyDictionary<string, string> Problems(decimal value, LoadUnit unit)
    {
        if (!Enum.IsDefined(unit))
        {
            return new Dictionary<string, string>(StringComparer.Ordinal) { ["unit"] = "Choose kg or lb." };
        }

        var (ceiling, word) = Ceiling(unit);
        return !Sensible(value, ceiling)
            ? new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["value"] = string.Create(
                    CultureInfo.InvariantCulture,
                    $"Enter a max above 0 and at most {ceiling:#,0} {word}, with two decimals at most."),
            }
            : new Dictionary<string, string>(StringComparer.Ordinal);
    }

    /// <summary>
    /// Why a set a trainee works their max out from is refused (STR-023, the lead's call L166), in plain words, by field
    /// ("unit", "repetitions", "load"); empty when it is sensible. The set's weight keeps a typed max's bounds, 1 to 10
    /// reps as the coach's sheet takes, and the training max it gives (Epley v1, then 90 %) stays within the same
    /// ceiling, so the calculator never records a max the trainee could not type.
    /// </summary>
    public static IReadOnlyDictionary<string, string> SetProblems(decimal load, int repetitions, LoadUnit unit)
    {
        var problems = new Dictionary<string, string>(StringComparer.Ordinal);
        var repetitionsFit = repetitions is >= 1 and <= StrengthMaxRecord.MaximumSetRepetitions;
        if (!repetitionsFit)
        {
            problems["repetitions"] = StrengthMaxRecord.SetRepetitionsRule;
        }

        if (!Enum.IsDefined(unit))
        {
            problems["unit"] = "Choose kg or lb.";
            return problems;
        }

        var (ceiling, word) = Ceiling(unit);
        if (!Sensible(load, ceiling))
        {
            problems["load"] = string.Create(
                CultureInfo.InvariantCulture,
                $"Enter a weight above 0 and at most {ceiling:#,0} {word}, with two decimals at most.");
        }
        else if (repetitionsFit && TrainingMax(load, repetitions) > ceiling)
        {
            problems["load"] = string.Create(
                CultureInfo.InvariantCulture,
                $"That set works out to a training max above {ceiling:#,0} {word}. Enter a lighter set.");
        }

        return problems;
    }

    /// <summary>The trainee's training max for a lift, dated the house's day it was typed, under their key when sent.</summary>
    public static StrengthMaxRecord Record(
        Guid tenantId,
        Guid clientProfileId,
        Guid exerciseId,
        decimal value,
        LoadUnit unit,
        DateOnly today,
        Guid? idempotencyKey = null)
    {
        if (Problems(value, unit).Count > 0)
        {
            throw new ArgumentException("A trainee's max must be a sensible weight.", nameof(value));
        }

        var record = StrengthMaxRecord.Create(
            tenantId,
            clientProfileId,
            exerciseId,
            StrengthMaxKind.CoachWorkingMax,
            value,
            unit,
            today,
            StrengthMaxSource.Manual,
            MethodKey,
            MethodVersion,
            null,
            null);
        if (idempotencyKey is { } key)
        {
            record.KeyedBy(key);
        }

        return record;
    }

    /// <summary>
    /// A trainee's max from a set they did (STR-023): the coach's two factories, the estimate by Epley v1 under the
    /// trainee's key and the training max at 90 % of it (TrainingMaxShare v1), both dated the house's today, no note.
    /// </summary>
    public static TraineeMaxFromSet FromSet(
        Guid tenantId,
        Guid clientProfileId,
        Guid exerciseId,
        decimal load,
        int repetitions,
        LoadUnit unit,
        DateOnly today,
        Guid idempotencyKey)
    {
        if (SetProblems(load, repetitions, unit).Count > 0)
        {
            throw new ArgumentException("A trainee's max from a set must come from a sensible set.", nameof(load));
        }

        var estimate = StrengthMaxRecord.EstimateFromSet(
            tenantId, clientProfileId, exerciseId, load, repetitions, unit, today, null);
        estimate.KeyedBy(idempotencyKey);
        return new TraineeMaxFromSet(estimate, StrengthMaxRecord.TrainingMaxFromEstimate(estimate));
    }

    /// <summary>
    /// Whether a max recorded under a key is the caller's typed max of the same lift with the same number and unit, so a
    /// write sent again under that key is a retry (STR-022); anything else that holds the key conflicts.
    /// </summary>
    public static bool IsTypedRetry(
        StrengthMaxRecord recorded,
        Guid clientProfileId,
        Guid exerciseId,
        decimal value,
        LoadUnit unit)
    {
        ArgumentNullException.ThrowIfNull(recorded);
        return recorded.ClientProfileId == clientProfileId && recorded.ExerciseId == exerciseId &&
               recorded is { Kind: StrengthMaxKind.CoachWorkingMax, Source: StrengthMaxSource.Manual, MethodKey: TraineeMaxRule.MethodKey } &&
               recorded.Value == value && recorded.Unit == unit;
    }

    /// <summary>
    /// Whether a max recorded under a key is the caller's estimate of the same lift from the same weight, reps and unit,
    /// so a max from a set sent again under that key is a retry (STR-022).
    /// </summary>
    public static bool IsSetRetry(
        StrengthMaxRecord recorded,
        Guid clientProfileId,
        Guid exerciseId,
        decimal load,
        int repetitions,
        LoadUnit unit)
    {
        ArgumentNullException.ThrowIfNull(recorded);
        return recorded.ClientProfileId == clientProfileId && recorded.ExerciseId == exerciseId &&
               recorded is { Kind: StrengthMaxKind.EstimatedOneRepMax, Source: StrengthMaxSource.Calculation } &&
               recorded.BasisLoad == load && recorded.BasisRepetitions == repetitions && recorded.Unit == unit;
    }

    private static (decimal Ceiling, string Word) Ceiling(LoadUnit unit) =>
        unit == LoadUnit.Pound ? (PoundCeiling, "lb") : (KilogramCeiling, "kg");

    private static bool Sensible(decimal value, decimal ceiling) =>
        value > 0m && value <= ceiling && decimal.Round(value, 2) == value;

    private static decimal TrainingMax(decimal load, int repetitions) =>
        TrainingMaxShare.Apply(new EpleyOneRepMaxEstimator().Estimate(load, repetitions));
}

/// <summary>What a trainee's max from a set records (STR-023): the estimate under their key, and the training max from it.</summary>
public sealed record TraineeMaxFromSet(StrengthMaxRecord Estimate, StrengthMaxRecord TrainingMax);
