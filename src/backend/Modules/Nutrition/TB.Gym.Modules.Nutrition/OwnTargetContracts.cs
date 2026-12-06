namespace TB.Gym.Modules.Nutrition;

/// <summary>
/// The set-up's answers for a worked-out target (NUT-017): the height only when the profile's should not be used (never
/// written back), sex or none, the kind of work (version 2's four), steps a day, workouts a week, the goal, its pace for a
/// loss or a gain, and protein's pick (1.6 g a kilogram when none is sent). The weight is the latest weigh-in's.
/// </summary>
public sealed record WorkOutOwnTargetRequest(
    Guid IdempotencyKey,
    decimal? HeightCentimeters = null,
    FormulaSex? Sex = null,
    OccupationActivityType? KindOfWork = null,
    int? AverageDailySteps = null,
    int? WorkoutsPerWeek = null,
    OwnTargetGoal? Goal = null,
    decimal? PacePercent = null,
    decimal? ProteinGramsPerKilogram = null);

/// <summary>A number of the person's own, whole calories from 1 to 20,000, over the worked-out target in force.</summary>
public sealed record ChooseOwnTargetRequest(Guid IdempotencyKey, decimal? Calories = null);

/// <summary>Turns numbers off or on; <c>Version</c> is the preference's, null while none is kept.</summary>
public sealed record SetOwnNumbersRequest(bool NumbersOff, uint? Version = null);

/// <summary>
/// A trainee's own numbers (NUT-017): whether they are off and the preference's version, the target in force today (none
/// while numbers are off), the set-up's starting values, the latest weigh-in of the last 84 house days, and what a
/// target cannot be worked out without.
/// </summary>
public sealed record OwnNumbersView(
    bool NumbersOff,
    uint? NumbersOffVersion,
    OwnTargetView? Target,
    OwnTargetStartView Start,
    OwnTargetWeighInView? LatestWeighIn,
    IReadOnlyList<OwnTargetMissing> Missing);

/// <summary>
/// A target as its reader is shown it: codes and numbers, which the screen words (L121). A worked-out target carries how
/// it was worked out; a number of one's own carries the worked-out target under it.
/// </summary>
/// <param name="TargetCalories">Unrounded.</param>
/// <param name="ShownCalories">The nearest 50 kcal, never under the floor; a number of one's own as typed.</param>
/// <param name="Guard">The guard that bound; none for a number of one's own.</param>
/// <param name="Working">How a worked-out target was worked out; null for a number of one's own.</param>
/// <param name="Over">The worked-out target a number of one's own sits over; null otherwise.</param>
public sealed record OwnTargetView(
    Guid Id,
    OwnTargetKind Kind,
    string MethodKey,
    string MethodVersion,
    DateOnly EffectiveOn,
    decimal TargetCalories,
    decimal ShownCalories,
    decimal? ProteinGrams,
    OwnTargetProteinMissing? ProteinMissing,
    decimal FloorCalories,
    OwnTargetGuard FloorKind,
    OwnTargetGuard? Guard,
    OwnTargetWorkingView? Working,
    OwnTargetView? Over);

/// <summary>
/// How a target was worked out: its inputs as used, each part's key, version and value in order, BMI, the goal, its pace
/// and the goal's own daily adjustment before any guard, protein's pick and the weight protein was worked from (none above
/// a BMI of 30).
/// </summary>
public sealed record OwnTargetWorkingView(
    OwnTargetInputsView Inputs,
    IReadOnlyList<OwnTargetPartView> Parts,
    decimal Bmi,
    OwnTargetGoal Goal,
    decimal? PacePercent,
    decimal GoalAdjustment,
    decimal ProteinGramsPerKilogram,
    decimal? ProteinWeightKilograms);

/// <summary>A worked-out target's inputs as used: the weigh-in's day and kilograms, the height and its source, whole years.</summary>
public sealed record OwnTargetInputsView(
    DateOnly WeighInDate,
    decimal WeightKilograms,
    decimal HeightCentimeters,
    OwnTargetHeightSource HeightSource,
    int AgeYears,
    FormulaSex? Sex,
    OccupationActivityType KindOfWork,
    int AverageDailySteps,
    int WorkoutsPerWeek);

public sealed record OwnTargetPartView(OwnTargetPartRole Role, string Key, string Version, decimal Value);

/// <summary>
/// The set-up's starting values: the inputs of the target in force (or of the worked-out one under a number of one's
/// own), else the profile's height and steps, the first run's days a week as workouts a week and its goal as a first pick.
/// </summary>
public sealed record OwnTargetStartView(
    decimal? HeightCentimeters,
    FormulaSex? Sex,
    OccupationActivityType? KindOfWork,
    int? AverageDailySteps,
    int? WorkoutsPerWeek,
    OwnTargetGoal? Goal,
    decimal? PacePercent,
    decimal? ProteinGramsPerKilogram);

/// <summary>The latest weigh-in a target can start from: its house day and kilograms as stored.</summary>
public sealed record OwnTargetWeighInView(DateOnly Date, decimal Kilograms);

/// <summary>Numbers off as kept, with the version the next change sends.</summary>
public sealed record OwnNumbersPreferenceView(bool NumbersOff, uint NumbersOffVersion);

/// <summary>
/// A day's target on the calorie log's read: the shown calories and protein of the target in force that day, or a meal
/// plan's own on a day it covers (its calculation's, as Meals shows them).
/// </summary>
public sealed record FoodLogDayTargetView(decimal Calories, decimal? ProteinGrams, bool FromMealPlan);

/// <summary>A trainee's own numbers route's answer: the numbers, the preference as kept, or why not.</summary>
public sealed record OwnTargetResult(
    NutritionCommandStatus Status,
    OwnNumbersView? Numbers = null,
    OwnNumbersPreferenceView? Preference = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? Code = null,
    string? Message = null);
