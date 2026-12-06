using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Nutrition;

/// <summary>What a trainee's own target is (NUT-017): worked out by the app, or a number of the person's own over one.</summary>
public enum OwnTargetKind
{
    WorkedOut = 1,
    OwnNumber = 2,
}

/// <summary>The goal a worked-out target is for (NUT-017): a loss or a gain is a share of body weight a week.</summary>
public enum OwnTargetGoal
{
    Lose = 1,
    Maintain = 2,
    Gain = 3,
}

/// <summary>
/// A guard of <see cref="SelfServeTarget"/> (NUT-017). As the guard that bound, the last one that changed the number; as a
/// floor's kind, which of the two floors is the higher.
/// </summary>
public enum OwnTargetGuard
{
    /// <summary>At most 750 kcal a day under what they burn.</summary>
    DeficitCap = 1,

    /// <summary>Below a BMI of 18.5, every goal works out at what they burn.</summary>
    LowBmi = 2,

    /// <summary>1,200 kcal a day for women, 1,500 for men or when sex is not given.</summary>
    SexFloor = 3,

    /// <summary>The resting estimate.</summary>
    RestingFloor = 4,
}

/// <summary>Why a worked-out target has no protein number.</summary>
public enum OwnTargetProteinMissing
{
    /// <summary>Above a BMI of 30 protein is worked from an adjusted weight, which a dietitian has not named yet (L116).</summary>
    AdjustedWeightNeeded = 1,
}

/// <summary>Where a worked-out target's height came from: sent with it, or the profile's (L117: never written back).</summary>
public enum OwnTargetHeightSource
{
    Sent = 1,
    Profile = 2,
}

/// <summary>A part of <see cref="SelfServeTarget"/>, each a named and versioned method the coach's tool already has.</summary>
public enum OwnTargetPartRole
{
    RestingEstimate = 1,
    Activity = 2,
    Burn = 3,
    GoalAdjustment = 4,
}

/// <summary>What a target cannot be worked out without, as the read lists it.</summary>
public enum OwnTargetMissing
{
    /// <summary>No weigh-in in the last 84 house days.</summary>
    WeighIn = 1,

    /// <summary>No height on the profile, and none from a target in force.</summary>
    Height = 2,
}

/// <summary>A refused input of a trainee's own target, naming the request's field it is about.</summary>
public sealed class OwnTargetInputException(string field, string message) : Exception(message)
{
    public string Field { get; } = field;
}

/// <summary>
/// What <see cref="SelfServeTarget"/> works from, as used: the weigh-in's kilograms, the height, whole years, sex or none
/// (the formula then takes its male constant), the kind of work (version 2's four), steps a day, workouts a week, the goal,
/// its pace as a percent of body weight a week (none to maintain), and grams of protein a kilogram.
/// </summary>
public sealed record SelfServeTargetInput(
    decimal WeightKilograms,
    decimal HeightCentimeters,
    int AgeYears,
    FormulaSex? Sex,
    OccupationActivityType KindOfWork,
    int AverageDailySteps,
    int WorkoutsPerWeek,
    OwnTargetGoal Goal,
    decimal? PacePercent,
    decimal ProteinGramsPerKilogram);

/// <summary>
/// A worked-out target (NUT-017): each part's result, BMI, the goal's own daily adjustment, the target unrounded and the
/// number shown, the floor and which floor it is, the guard that bound (none when none changed the number), and protein
/// with the weight it was worked from, or none and why.
/// </summary>
public sealed record SelfServeTargetResult(
    SelfServeTargetInput Input,
    BmrResult RestingEstimate,
    ActivityModelResult Activity,
    TdeeResult Burn,
    decimal Bmi,
    decimal GoalAdjustment,
    decimal TargetCalories,
    decimal ShownCalories,
    decimal FloorCalories,
    OwnTargetGuard FloorKind,
    OwnTargetGuard? Guard,
    decimal? ProteinGrams,
    decimal? ProteinWeightKilograms,
    OwnTargetProteinMissing? ProteinMissing);

/// <summary>A part as a target names it: its role, its method's key and version.</summary>
public sealed record OwnTargetPart(OwnTargetPartRole Role, string Key, string Version);

/// <summary>
/// SelfServeTarget 1.0 (NUT-017, ADR 0008 amended; the trainee fix plan's CX39a): a daily calorie target and protein for
/// the house's own trainees on Pro and Max, worked out from parts the coach's tool already names and pinned to them
/// whatever <c>Nutrition:EnergyModel:Version</c> says (L114). Mifflin-St Jeor 1.0, with its male constant when sex is not
/// given (L115); OccupationStepsPal 2.0; BmrTimesPal 1.0; the goal's share of body weight a week at WeeklyWeightChange
/// 1.0's 7,700 kcal a kilogram, over seven days. Then its guards, in this order, each a refusal or a bound here where the
/// coach's sheet keeps warnings (R23, NUT-015): a pace above 1% a week or off the presets refused; below a BMI of 18.5
/// maintain only; at most 750 kcal a day under what they burn (the 2013 AHA/ACC/TOS guideline's largest fixed deficit);
/// never under the higher of 1,200 kcal for women or 1,500 for men (1,500 when sex is not given) and the resting estimate.
/// The number shown is the nearest 50 kcal, never under the floor (L120). Protein is 1.6 g a kilogram (Morton's plateau)
/// or a pick up to 2.2 (Iraki), worked from the weight up to a BMI of 30 and not at all above it (L116). No fat or carbs.
/// </summary>
public static class SelfServeTarget
{
    public const string Key = "SelfServeTarget";
    public const string Version = "1.0";

    /// <summary>The largest daily deficit taken (the 2013 AHA/ACC/TOS guideline).</summary>
    public const decimal DeficitCap = 750m;

    /// <summary>Below this BMI every goal works out at what they burn.</summary>
    public const decimal LowBmi = 18.5m;

    /// <summary>Above this BMI no protein number is given until a dietitian names the adjusted weight (L116).</summary>
    public const decimal ProteinBmiCeiling = 30m;

    /// <summary>No pace above this share of body weight a week is taken.</summary>
    public const decimal MaximumPacePercent = 1m;

    public const decimal DefaultProteinGramsPerKilogram = 1.6m;

    /// <summary>The number shown is the nearest multiple of this, never under the floor.</summary>
    public const decimal ShownStep = 50m;

    /// <summary>The coach's tool's bounds (<see cref="BmrStrategyBase"/>).</summary>
    public const decimal MinimumWeightKilograms = 20m;

    public const decimal MaximumWeightKilograms = 500m;

    public const decimal MinimumHeightCentimeters = 50m;

    public const decimal MaximumHeightCentimeters = 300m;

    public const int MinimumAgeYears = 18;

    public const int MaximumAgeYears = 120;

    /// <summary>The one fixed sentence a guard is said with, in a refusal (the coachless plan's 3.6; L121).</summary>
    public const string AsLowAsItGoes = "This is as low as TB Gym goes. A dietitian can set a plan for you.";

    public const string HeightMessage = "Give your height, from 50 to 300 cm.";

    public const string KindOfWorkMessage = "Choose your kind of day: seated, mixed, on your feet or heavy manual.";

    public const string StepsMessage = "Give your steps a day, from 0 to 100,000.";

    public const string WorkoutsMessage = "Give your workouts a week, from 0 to 7.";

    public const string GoalMessage = "Choose your goal: lose, keep or gain weight.";

    public const string LosePaceMessage = "Choose a pace of 0.25, 0.5 or 0.75% of your weight a week.";

    public const string GainPaceMessage = "Choose a pace of 0.25 or 0.5% of your weight a week.";

    public const string MaintainPaceMessage = "Keeping your weight takes no pace.";

    public const string ProteinMessage = "Choose protein of 1.6, 1.8, 2.0 or 2.2 g per kg.";

    public const string WeightMessage = "Your latest weight is outside 20 to 500 kg. Correct it on Progress first.";

    public const string AgeMessage = "Your numbers are worked out from 18 to 120 years old.";

    public const string NoRestingEstimateMessage = "Your weight, height and age give no resting estimate. Check them first.";

    /// <summary>A loss's paces (Helms, Garthe, the ISSN).</summary>
    public static IReadOnlyList<decimal> LosePaces { get; } = [0.25m, 0.5m, 0.75m];

    /// <summary>A gain's paces (Iraki).</summary>
    public static IReadOnlyList<decimal> GainPaces { get; } = [0.25m, 0.5m];

    /// <summary>The coach's sheet's protein picks, never above 2.2 (Iraki's 1.6 to 2.2).</summary>
    public static IReadOnlyList<decimal> ProteinPicks { get; } = [1.6m, 1.8m, 2.0m, 2.2m];

    /// <summary>The parts this version is pinned to, in the order a target is worked out.</summary>
    public static IReadOnlyList<OwnTargetPart> Parts { get; } =
    [
        new(OwnTargetPartRole.RestingEstimate, MifflinStJeorBmrStrategy.Key, BmrStrategyBase.CurrentVersion),
        new(OwnTargetPartRole.Activity, OccupationStepsActivityModelVersion2.Key, OccupationStepsActivityModelVersion2.Version),
        new(OwnTargetPartRole.Burn, TdeeEstimator.Key, TdeeEstimator.CurrentVersion),
        new(OwnTargetPartRole.GoalAdjustment, WeeklyWeightChange.Key, WeeklyWeightChange.Version),
    ];

    /// <summary>
    /// The person's answers checked for themselves and normalized (a pace kept only for a loss or a gain, protein's pick
    /// defaulting to 1.6), before anything is read.
    /// </summary>
    /// <exception cref="OwnTargetInputException">Naming the request's field.</exception>
    public static SelfServeAnswers Normalize(
        decimal? heightCentimeters,
        FormulaSex? sex,
        OccupationActivityType? kindOfWork,
        int? averageDailySteps,
        int? workoutsPerWeek,
        OwnTargetGoal? goal,
        decimal? pacePercent,
        decimal? proteinGramsPerKilogram)
    {
        if (heightCentimeters is { } height && height is < MinimumHeightCentimeters or > MaximumHeightCentimeters)
        {
            throw new OwnTargetInputException("heightCentimeters", HeightMessage);
        }

        if (sex is { } given && !Enum.IsDefined(given))
        {
            throw new OwnTargetInputException("sex", "Choose female, male, or leave it out.");
        }

        if (kindOfWork is not { } kind || !OccupationStepsActivityModelVersion2.KindsOfWork.Contains(kind))
        {
            throw new OwnTargetInputException("kindOfWork", KindOfWorkMessage);
        }

        if (averageDailySteps is not { } steps || steps is < 0 or > EnergyModels.MaximumDailySteps)
        {
            throw new OwnTargetInputException("averageDailySteps", StepsMessage);
        }

        if (workoutsPerWeek is not { } workouts || workouts is < 0 or > OccupationStepsActivityModelVersion2.MaximumWorkoutsPerWeek)
        {
            throw new OwnTargetInputException("workoutsPerWeek", WorkoutsMessage);
        }

        if (goal is not { } chosen || !Enum.IsDefined(chosen))
        {
            throw new OwnTargetInputException("goal", GoalMessage);
        }

        var pace = Pace(chosen, pacePercent);
        var protein = proteinGramsPerKilogram ?? DefaultProteinGramsPerKilogram;
        if (!ProteinPicks.Contains(protein))
        {
            throw new OwnTargetInputException("proteinGramsPerKilogram", ProteinMessage);
        }

        return new SelfServeAnswers(heightCentimeters, sex, kind, steps, workouts, chosen, pace, protein);
    }

    /// <summary>Works the target out from inputs as used. The weight, height and age are checked here, beside their fields.</summary>
    /// <exception cref="OwnTargetInputException">Naming the field an input is refused for.</exception>
    public static SelfServeTargetResult Work(SelfServeTargetInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var answers = Normalize(
            input.HeightCentimeters,
            input.Sex,
            input.KindOfWork,
            input.AverageDailySteps,
            input.WorkoutsPerWeek,
            input.Goal,
            input.PacePercent,
            input.ProteinGramsPerKilogram);
        if (input.WeightKilograms is < MinimumWeightKilograms or > MaximumWeightKilograms)
        {
            throw new OwnTargetInputException("weighIn", WeightMessage);
        }

        if (input.AgeYears is < MinimumAgeYears or > MaximumAgeYears)
        {
            throw new OwnTargetInputException("birthDate", AgeMessage);
        }

        var used = input with { PacePercent = answers.PacePercent, ProteinGramsPerKilogram = answers.ProteinGramsPerKilogram };

        // L115: with sex not given the formula takes its male constant, the higher of the two, beside the 1,500 floor.
        var resting = new MifflinStJeorBmrStrategy().Estimate(
            new BmrInput(used.WeightKilograms, used.HeightCentimeters, used.AgeYears, used.Sex ?? FormulaSex.Male));
        if (resting.KilocaloriesPerDay <= 0m)
        {
            // Inside each bound the formula can still go below zero (a 20 kg adult of 50 cm): no target is worked from it.
            throw new OwnTargetInputException("weighIn", NoRestingEstimateMessage);
        }

        var activity = OccupationStepsActivityModelVersion2.Calculate(
            new ActivityModelInput(used.KindOfWork, used.AverageDailySteps, used.WorkoutsPerWeek));
        var burn = TdeeEstimator.Estimate(resting, activity);
        var bmi = Bmi(used.WeightKilograms, used.HeightCentimeters);
        var goalAdjustment = GoalAdjustment(used.Goal, used.PacePercent, used.WeightKilograms);

        // The guards in their order; the last one that changes the number is the one named.
        OwnTargetGuard? guard = null;
        var adjustment = goalAdjustment;
        if (bmi < LowBmi && adjustment != 0m)
        {
            adjustment = 0m;
            guard = OwnTargetGuard.LowBmi;
        }

        if (adjustment < -DeficitCap)
        {
            adjustment = -DeficitCap;
            guard = OwnTargetGuard.DeficitCap;
        }

        var target = burn.KilocaloriesPerDay + adjustment;
        var (floor, floorKind) = Floor(resting.KilocaloriesPerDay, used.Sex);
        if (target < floor)
        {
            target = floor;
            guard = floorKind;
        }

        var protein = bmi > ProteinBmiCeiling ? (decimal?)null : used.WeightKilograms * used.ProteinGramsPerKilogram;
        return new SelfServeTargetResult(
            used,
            resting,
            activity,
            burn,
            bmi,
            goalAdjustment,
            target,
            Shown(target, floor),
            floor,
            floorKind,
            guard,
            protein,
            protein is null ? null : used.WeightKilograms,
            protein is null ? OwnTargetProteinMissing.AdjustedWeightNeeded : null);
    }

    /// <summary>
    /// BMI, kept to six decimals so the guards and a later check of the same target read one value (a BMI of exactly 30
    /// stays 30).
    /// </summary>
    public static decimal Bmi(decimal weightKilograms, decimal heightCentimeters) =>
        decimal.Round(weightKilograms * 10_000m / (heightCentimeters * heightCentimeters), 6, MidpointRounding.AwayFromZero);

    /// <summary>The goal's own daily adjustment: its share of the weight a week, at 7,700 kcal a kilogram, over seven days.</summary>
    public static decimal GoalAdjustment(OwnTargetGoal goal, decimal? pacePercent, decimal weightKilograms)
    {
        var perDay = (pacePercent ?? 0m) / 100m * weightKilograms * WeeklyWeightChange.KilocaloriesPerKilogram / 7m;
        return goal switch
        {
            OwnTargetGoal.Lose => -perDay,
            OwnTargetGoal.Gain => perDay,
            _ => 0m,
        };
    }

    /// <summary>The floor: the higher of the sex floor (1,500 when sex is not given) and the resting estimate.</summary>
    public static (decimal Floor, OwnTargetGuard Kind) Floor(decimal restingEstimate, FormulaSex? sex)
    {
        var sexFloor = sex == FormulaSex.Female ? EnergyTargetFloors.WomenMinimum : EnergyTargetFloors.MenMinimum;
        return sexFloor >= restingEstimate ? (sexFloor, OwnTargetGuard.SexFloor) : (restingEstimate, OwnTargetGuard.RestingFloor);
    }

    /// <summary>The number shown (L120): the nearest 50 kcal, half away from zero, but never under the floor.</summary>
    public static decimal Shown(decimal target, decimal floor)
    {
        var nearest = decimal.Round(target / ShownStep, 0, MidpointRounding.AwayFromZero) * ShownStep;
        return nearest >= floor ? nearest : decimal.Ceiling(floor / ShownStep) * ShownStep;
    }

    private static decimal? Pace(OwnTargetGoal goal, decimal? pacePercent)
    {
        if (goal == OwnTargetGoal.Maintain)
        {
            return pacePercent is null ? null : throw new OwnTargetInputException("pacePercent", MaintainPaceMessage);
        }

        var (paces, message) = goal == OwnTargetGoal.Lose ? (LosePaces, LosePaceMessage) : (GainPaces, GainPaceMessage);
        // Above 1% a week is refused whatever the goal, and only the presets are taken (decimal equality: 0.5 is 0.50).
        return pacePercent is { } pace && pace <= MaximumPacePercent && paces.Contains(pace)
            ? pace
            : throw new OwnTargetInputException("pacePercent", message);
    }
}

/// <summary>The person's answers to the set-up, checked: the height only when sent; the pace only for a loss or a gain.</summary>
public sealed record SelfServeAnswers(
    decimal? HeightCentimeters,
    FormulaSex? Sex,
    OccupationActivityType KindOfWork,
    int AverageDailySteps,
    int WorkoutsPerWeek,
    OwnTargetGoal Goal,
    decimal? PacePercent,
    decimal ProteinGramsPerKilogram);

/// <summary>
/// PersonChosenTarget 1.0 (NUT-017, L118): a person's own calories win over the app's, as a coach's override wins over a
/// formula (NUT-008), but only over a worked-out target whose guards they keep: never under its floor, never more than 750
/// kcal under what it says they burn, and while its BMI is under 18.5 never under what they burn. Protein stays the
/// worked-out target's, or none.
/// </summary>
public static class PersonChosenTarget
{
    public const string Key = "PersonChosenTarget";
    public const string Version = "1.0";

    public const decimal MinimumCalories = 1m;

    /// <summary>The module's bound on one typed calorie figure (<see cref="FoodLogRule.CaloriesMaximum"/>).</summary>
    public const decimal MaximumCalories = FoodLogRule.CaloriesMaximum;

    public const string CaloriesMessage = "Give a whole number of calories, from 1 to 20,000.";

    /// <exception cref="OwnTargetInputException">On <c>calories</c>: none, not whole, or outside 1 to 20,000.</exception>
    public static decimal Normalize(decimal? calories) =>
        calories is { } value && value == decimal.Truncate(value) && value is >= MinimumCalories and <= MaximumCalories
            ? decimal.Truncate(value)
            : throw new OwnTargetInputException("calories", CaloriesMessage);

    /// <summary>The lowest number the worked-out target's guards take.</summary>
    public static decimal LowestAllowed(decimal floorCalories, decimal burnCalories, decimal bmi) =>
        Math.Max(
            Math.Max(floorCalories, burnCalories - SelfServeTarget.DeficitCap),
            bmi < SelfServeTarget.LowBmi ? burnCalories : 0m);

    public static bool IsAllowed(decimal calories, decimal floorCalories, decimal burnCalories, decimal bmi) =>
        calories >= LowestAllowed(floorCalories, burnCalories, bmi);
}

/// <summary>A worked-out target's inputs as used, kept as jsonb with the target (no date of birth: CLI-027).</summary>
public sealed record OwnTargetInputs(
    Guid WeighInId,
    DateOnly WeighInDate,
    decimal WeightKilograms,
    decimal HeightCentimeters,
    OwnTargetHeightSource HeightSource,
    int AgeYears,
    FormulaSex? Sex,
    OccupationActivityType KindOfWork,
    int AverageDailySteps,
    int WorkoutsPerWeek,
    decimal ProteinGramsPerKilogram,
    decimal Bmi);

/// <summary>A number of the person's own as it was typed, kept as jsonb with the target.</summary>
public sealed record OwnNumberInputs(decimal Calories);

/// <summary>
/// One target of a trainee of the house (NUT-017): worked out (<see cref="SelfServeTarget"/>) or a number of the person's
/// own over one (<see cref="PersonChosenTarget"/>), from the house day it was set. It is never rewritten or deleted: the
/// newest one taking effect on or before a day is the one in force that day, so the next one worked out takes over.
/// </summary>
public sealed class OwnNutritionTarget : TenantEntity
{
    private OwnNutritionTarget()
    {
    }

    private OwnNutritionTarget(Guid tenantId, Guid clientProfileId, int sequence, DateOnly effectiveOn, Guid idempotencyKey, string fingerprint, string inputsJson)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || idempotencyKey == Guid.Empty)
        {
            throw new ArgumentException("A target names its trainee and its key.");
        }

        if (sequence < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(sequence), "A trainee's targets are numbered from 1.");
        }

        ArgumentException.ThrowIfNullOrWhiteSpace(fingerprint);
        ArgumentException.ThrowIfNullOrWhiteSpace(inputsJson);
        ClientProfileId = clientProfileId;
        Sequence = sequence;
        EffectiveOn = effectiveOn;
        IdempotencyKey = idempotencyKey;
        Fingerprint = fingerprint;
        InputsJson = inputsJson;
    }

    public Guid ClientProfileId { get; private set; }

    /// <summary>The trainee's targets in the order they were set, from 1: the newest wins on a day.</summary>
    public int Sequence { get; private set; }

    public OwnTargetKind Kind { get; private set; }

    public string MethodKey { get; private set; } = string.Empty;

    public string MethodVersion { get; private set; } = string.Empty;

    /// <summary>The house day it takes effect: the day it was set.</summary>
    public DateOnly EffectiveOn { get; private set; }

    /// <summary>The target, unrounded.</summary>
    public decimal TargetCalories { get; private set; }

    /// <summary>The number shown: the nearest 50 kcal never under the floor, or a number of one's own as typed.</summary>
    public decimal ShownCalories { get; private set; }

    public decimal? ProteinGrams { get; private set; }

    public OwnTargetProteinMissing? ProteinMissing { get; private set; }

    /// <summary>The floor the target kept; a number of one's own keeps the one under it.</summary>
    public decimal FloorCalories { get; private set; }

    public OwnTargetGuard FloorKind { get; private set; }

    /// <summary>The guard that bound a worked-out target; none for a number of one's own, which is taken only within them.</summary>
    public OwnTargetGuard? Guard { get; private set; }

    public OwnTargetGoal? Goal { get; private set; }

    public decimal? PacePercent { get; private set; }

    public decimal? ProteinGramsPerKilogram { get; private set; }

    public decimal? RestingCalories { get; private set; }

    public decimal? Pal { get; private set; }

    public decimal? BurnCalories { get; private set; }

    public decimal? Bmi { get; private set; }

    /// <summary>The goal's own daily adjustment, before any guard.</summary>
    public decimal? GoalAdjustment { get; private set; }

    /// <summary>For a number of one's own, the worked-out target it sits over, on the same trainee.</summary>
    public Guid? OverTargetId { get; private set; }

    /// <summary>The inputs as used (<see cref="OwnTargetInputs"/> or <see cref="OwnNumberInputs"/>), as jsonb.</summary>
    public string InputsJson { get; private set; } = string.Empty;

    public Guid IdempotencyKey { get; private set; }

    public string Fingerprint { get; private set; } = string.Empty;

    public static OwnNutritionTarget WorkedOut(
        Guid tenantId,
        Guid clientProfileId,
        int sequence,
        DateOnly effectiveOn,
        SelfServeTargetResult result,
        OwnTargetInputs inputs,
        Guid idempotencyKey,
        string fingerprint)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(inputs);
        return new OwnNutritionTarget(tenantId, clientProfileId, sequence, effectiveOn, idempotencyKey, fingerprint, OwnTargetRule.Serialize(inputs))
        {
            Kind = OwnTargetKind.WorkedOut,
            MethodKey = SelfServeTarget.Key,
            MethodVersion = SelfServeTarget.Version,
            TargetCalories = result.TargetCalories,
            ShownCalories = result.ShownCalories,
            ProteinGrams = result.ProteinGrams,
            ProteinMissing = result.ProteinMissing,
            FloorCalories = result.FloorCalories,
            FloorKind = result.FloorKind,
            Guard = result.Guard,
            Goal = result.Input.Goal,
            PacePercent = result.Input.PacePercent,
            ProteinGramsPerKilogram = result.Input.ProteinGramsPerKilogram,
            RestingCalories = result.RestingEstimate.KilocaloriesPerDay,
            Pal = result.Activity.Pal,
            BurnCalories = result.Burn.KilocaloriesPerDay,
            Bmi = result.Bmi,
            GoalAdjustment = result.GoalAdjustment,
        };
    }

    /// <summary>A number of the person's own over <paramref name="over"/>, keeping its floor and protein.</summary>
    /// <exception cref="InvalidOperationException">Over anything but a worked-out target of theirs, or under its guards.</exception>
    public static OwnNutritionTarget Own(
        Guid tenantId,
        int sequence,
        DateOnly effectiveOn,
        OwnNutritionTarget over,
        decimal calories,
        Guid idempotencyKey,
        string fingerprint)
    {
        ArgumentNullException.ThrowIfNull(over);
        if (over.Kind != OwnTargetKind.WorkedOut || over.TenantId != tenantId || over.BurnCalories is not { } burn || over.Bmi is not { } bmi)
        {
            throw new InvalidOperationException("A number of one's own sits over a worked-out target of the same trainee.");
        }

        if (!PersonChosenTarget.IsAllowed(calories, over.FloorCalories, burn, bmi))
        {
            throw new InvalidOperationException("A number of one's own is taken only within the worked-out target's guards.");
        }

        return new OwnNutritionTarget(tenantId, over.ClientProfileId, sequence, effectiveOn, idempotencyKey, fingerprint, OwnTargetRule.Serialize(new OwnNumberInputs(calories)))
        {
            Kind = OwnTargetKind.OwnNumber,
            MethodKey = PersonChosenTarget.Key,
            MethodVersion = PersonChosenTarget.Version,
            TargetCalories = calories,
            ShownCalories = calories,
            ProteinGrams = over.ProteinGrams,
            ProteinMissing = over.ProteinMissing,
            FloorCalories = over.FloorCalories,
            FloorKind = over.FloorKind,
            OverTargetId = over.Id,
        };
    }

    /// <summary>The worked-out target's inputs as kept; null for a number of one's own.</summary>
    public OwnTargetInputs? WorkedOutInputs() =>
        Kind == OwnTargetKind.WorkedOut ? OwnTargetRule.Deserialize<OwnTargetInputs>(InputsJson) : null;
}

/// <summary>
/// Whether a trainee's food numbers are off (NUT-017, L119): one flag on every tier, set the same way whatever the reason,
/// so the server keeps no reason and no date of any check. While it is set no target is returned anywhere, and none is
/// worked out or chosen. A mutable setting under its row version.
/// </summary>
public sealed class OwnNutritionPreference : TenantEntity
{
    private OwnNutritionPreference()
    {
    }

    private OwnNutritionPreference(Guid tenantId, Guid clientProfileId, bool numbersOff)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A preference belongs to a trainee.", nameof(clientProfileId));
        }

        ClientProfileId = clientProfileId;
        NumbersOff = numbersOff;
    }

    public Guid ClientProfileId { get; private set; }

    public bool NumbersOff { get; private set; }

    public static OwnNutritionPreference Create(Guid tenantId, Guid clientProfileId, bool numbersOff) =>
        new(tenantId, clientProfileId, numbersOff);

    public void Set(bool numbersOff) => NumbersOff = numbersOff;
}

/// <summary>
/// The target rules beside the methods (NUT-017): which target is in force on a day, the fingerprint a write's key is
/// bound to, and the inputs kept as jsonb.
/// </summary>
public static class OwnTargetRule
{
    /// <summary>Weigh-ins this many house days back, today included, can start a target (as the coach's sheet starts).</summary>
    public const int WeighInWindowDays = 84;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    /// <summary>The target in force on <paramref name="day"/>: the newest taking effect on or before it, or none.</summary>
    public static T? InForce<T>(IEnumerable<T> targets, DateOnly day, Func<T, DateOnly> effectiveOn, Func<T, int> sequence)
        where T : class =>
        targets.Where(target => effectiveOn(target) <= day).MaxBy(sequence);

    /// <summary>
    /// The SHA-256 fingerprint a target write's key is bound to: the kind, the workspace, the caller's profile, the
    /// weigh-in the server read, and the normalized answers (0.5 and 0.50 are one pace) or the calories typed.
    /// </summary>
    public static string Fingerprint(
        OwnTargetKind kind,
        Guid tenantId,
        Guid clientProfileId,
        Guid? weighInId,
        SelfServeAnswers? answers,
        decimal? calories)
    {
        var canonical = new StringBuilder()
            .Append(kind switch
            {
                OwnTargetKind.WorkedOut => "worked-out",
                OwnTargetKind.OwnNumber => "own-number",
                _ => throw new ArgumentOutOfRangeException(nameof(kind)),
            })
            .Append('|').Append(tenantId.ToString("N"))
            .Append('|').Append(clientProfileId.ToString("N"))
            .Append('|').Append(weighInId?.ToString("N") ?? "-");
        if (answers is not null)
        {
            canonical
                .Append('|').Append(Canonical(answers.HeightCentimeters))
                .Append('|').Append(answers.Sex?.ToString() ?? "-")
                .Append('|').Append(answers.KindOfWork.ToString())
                .Append('|').Append(answers.AverageDailySteps.ToString(CultureInfo.InvariantCulture))
                .Append('|').Append(answers.WorkoutsPerWeek.ToString(CultureInfo.InvariantCulture))
                .Append('|').Append(answers.Goal.ToString())
                .Append('|').Append(Canonical(answers.PacePercent))
                .Append('|').Append(Canonical(answers.ProteinGramsPerKilogram));
        }

        canonical.Append('|').Append(Canonical(calories));
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical.ToString())));
    }

    /// <summary>Whole years from the date of birth on the target's day.</summary>
    public static int AgeOn(DateOnly birthDate, DateOnly day)
    {
        var age = day.Year - birthDate.Year;
        return birthDate.AddYears(age) > day ? age - 1 : age;
    }

    internal static string Serialize<T>(T inputs) => JsonSerializer.Serialize(inputs, JsonOptions);

    internal static T Deserialize<T>(string json) =>
        JsonSerializer.Deserialize<T>(json, JsonOptions) ?? throw new InvalidOperationException("A target's inputs could not be read.");

    private static string Canonical(decimal? value) =>
        value is { } number ? number.ToString("0.############", CultureInfo.InvariantCulture) : "-";
}
