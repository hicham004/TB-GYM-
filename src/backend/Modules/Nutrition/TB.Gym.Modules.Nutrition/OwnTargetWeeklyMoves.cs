using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Nutrition;

/// <summary>What a week's check of a trainee's worked-out target found (NUT-018).</summary>
public enum OwnTargetWeeklyOutcome
{
    /// <summary>The week starts less than 14 days after the target took effect: nothing is weighed or kept.</summary>
    NotDue = 1,

    /// <summary>Fewer than four weigh-ins in the 14 days before the week.</summary>
    PausedWeighIns = 2,

    /// <summary>More than three days with nothing logged in either seven-day half, so no eating is assumed (L123).</summary>
    PausedFood = 3,

    /// <summary>The target moved, by 50 to 150 kcal either way.</summary>
    Moved = 4,

    /// <summary>The move came to under 50 kcal either way, the shown number's rounding (L124): the target stays.</summary>
    Held = 5,

    /// <summary>The target already sits at its floor and the one wanted is lower: the target stays.</summary>
    AtFloor = 6,
}

/// <summary>
/// The worked-out target a week is weighed for: its calories in force before the week (unrounded, after any earlier move),
/// its floor and which floor it is, the goal's own daily adjustment, the height it was worked from and the day it took effect.
/// </summary>
public sealed record OwnTargetWeeklyTarget(
    decimal Calories,
    decimal FloorCalories,
    OwnTargetGuard FloorKind,
    decimal GoalAdjustment,
    decimal HeightCentimeters,
    DateOnly EffectiveOn);

/// <summary>A weigh-in's day in the window and the body-weight trend's value on it (Progress's trend, worked out by the caller).</summary>
public sealed record OwnTargetTrendPoint(DateOnly Date, decimal TrendKilograms);

/// <summary>
/// The facts of the 14 house days before a week, <c>[WindowStart, WindowEnd)</c>: each weigh-in's day and trend value,
/// how many days of each seven-day half hold something logged, and the mean calories of the logged days (none when none is).
/// </summary>
public sealed record OwnTargetWeeklyFacts(
    DateOnly WindowStart,
    DateOnly WindowEnd,
    IReadOnlyList<OwnTargetTrendPoint> WeighIns,
    int FirstHalfLoggedDays,
    int SecondHalfLoggedDays,
    decimal? MeanIntakeCalories);

/// <summary>
/// A week weighed (NUT-018): the outcome, the target before and after and the move (0 unless it moved), whether the floor
/// stopped the move, the guard that changed the number last, and the working: the BMI at the last trend weight, the energy
/// the trend's change stands for a day, what they burned, and the target wanted. A pause or a week not due has no working.
/// </summary>
public sealed record SelfServeWeeklyMoveResult(
    OwnTargetWeeklyOutcome Outcome,
    DateOnly WeekStart,
    decimal BeforeCalories,
    decimal AfterCalories,
    decimal ShownCalories,
    decimal MoveCalories,
    bool StoppedAtFloor,
    OwnTargetGuard? Guard,
    decimal? Bmi,
    decimal? EnergyCalories,
    decimal? BurnedCalories,
    decimal? WantedCalories,
    OwnTargetWeeklyFacts Facts);

/// <summary>
/// SelfServeWeeklyMove 1.0 (NUT-018, ADR 0008 amended; the trainee fix plan's CX39b): a worked-out target moves each house
/// week with what the person ate and how their weight moved (the research's idea 5, MacroFactor's published method, inside
/// plan-final 3.6's bounds). Not in the first two weeks (MacroFactor's "14 to 30 days"); paused under four weigh-ins in the
/// 14 days before the week (plan-final) or with more than three unlogged days in either half (MacroFactor's expenditure v3
/// rule, L123). Otherwise: the trend's change over the days between its first and last weigh-in at WeeklyWeightChange 1.0's
/// 7,700 kcal a kilogram is the energy it stands for; the mean intake minus that is what they burned; the goal's daily
/// adjustment is added, kept within SelfServeTarget's 750 kcal deficit cap, and dropped while the last trend weight at the
/// target's height gives a BMI under 18.5 (maintain only, held as the weight moves); the move toward that is at most 150 kcal
/// either way (plan-final), never under the target's floor, held under 50 (L124). Pure: the caller gathers the facts.
/// </summary>
public static class SelfServeWeeklyMove
{
    public const string Key = "SelfServeWeeklyMove";
    public const string Version = "1.0";

    /// <summary>No week is weighed until it starts this many days after the target took effect.</summary>
    public const int FirstWeekAfterDays = 14;

    /// <summary>The facts come from this many house days before the week's first day.</summary>
    public const int WindowDays = 14;

    public const int HalfDays = 7;

    /// <summary>Fewer weigh-ins than this in the window pause the week.</summary>
    public const int MinimumWeighIns = 4;

    /// <summary>More unlogged days than this in either half pause the week.</summary>
    public const int MostUnloggedDaysInAHalf = 3;

    /// <summary>A move is at most this many kcal either way.</summary>
    public const decimal LargestMove = 150m;

    /// <summary>A move under this is held: the shown number's step (L124).</summary>
    public const decimal SmallestMove = SelfServeTarget.ShownStep;

    /// <summary>The week due on <paramref name="today"/>: this house week, once it starts 14 days or more after the target took effect.</summary>
    public static DateOnly? DueWeek(DateOnly effectiveOn, DateOnly today, DayOfWeek weekStartsOn)
    {
        var weekStart = FoodLogRule.WeekStart(today, weekStartsOn);
        return IsDue(effectiveOn, weekStart) ? weekStart : null;
    }

    public static bool IsDue(DateOnly effectiveOn, DateOnly weekStart) =>
        weekStart.DayNumber - effectiveOn.DayNumber >= FirstWeekAfterDays;

    /// <summary>
    /// The window's facts from the trend points and the calories of each day with something logged: points and days
    /// outside <c>[weekStart − 14, weekStart)</c> are left out; the mean is kept to six decimals.
    /// </summary>
    public static OwnTargetWeeklyFacts Facts(
        DateOnly weekStart,
        IEnumerable<OwnTargetTrendPoint> trend,
        IReadOnlyDictionary<DateOnly, decimal> loggedDayCalories)
    {
        ArgumentNullException.ThrowIfNull(trend);
        ArgumentNullException.ThrowIfNull(loggedDayCalories);
        var windowStart = weekStart.AddDays(-WindowDays);
        var half = weekStart.AddDays(-HalfDays);
        var weighIns = trend.Where(point => point.Date >= windowStart && point.Date < weekStart).OrderBy(point => point.Date).ToArray();
        var logged = loggedDayCalories.Where(day => day.Key >= windowStart && day.Key < weekStart).ToArray();
        decimal? mean = logged.Length == 0
            ? null
            : decimal.Round(logged.Sum(day => day.Value) / logged.Length, FoodLogRule.Decimals, MidpointRounding.AwayFromZero);
        return new OwnTargetWeeklyFacts(
            windowStart,
            weekStart,
            weighIns,
            logged.Count(day => day.Key < half),
            logged.Count(day => day.Key >= half),
            mean);
    }

    /// <summary>Weighs the week starting <paramref name="weekStart"/> for <paramref name="target"/>.</summary>
    public static SelfServeWeeklyMoveResult Weigh(OwnTargetWeeklyTarget target, DateOnly weekStart, OwnTargetWeeklyFacts facts)
    {
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(facts);
        if (facts.WindowStart != weekStart.AddDays(-WindowDays) || facts.WindowEnd != weekStart)
        {
            throw new ArgumentException("The facts are the 14 house days before the week.", nameof(facts));
        }

        var before = target.Calories;
        if (!IsDue(target.EffectiveOn, weekStart))
        {
            return Stays(OwnTargetWeeklyOutcome.NotDue, target, weekStart, facts);
        }

        if (facts.WeighIns.Count < MinimumWeighIns)
        {
            return Stays(OwnTargetWeeklyOutcome.PausedWeighIns, target, weekStart, facts);
        }

        if (HalfDays - facts.FirstHalfLoggedDays > MostUnloggedDaysInAHalf || HalfDays - facts.SecondHalfLoggedDays > MostUnloggedDaysInAHalf)
        {
            return Stays(OwnTargetWeeklyOutcome.PausedFood, target, weekStart, facts);
        }

        var first = facts.WeighIns.MinBy(point => point.Date)!;
        var last = facts.WeighIns.MaxBy(point => point.Date)!;
        var days = last.Date.DayNumber - first.Date.DayNumber;
        var mean = facts.MeanIntakeCalories ?? throw new ArgumentException("A week with logged days has a mean intake.", nameof(facts));

        // The energy the trend's change stands for a day; what they burned is what they ate minus it.
        var energy = decimal.Round(
            (last.TrendKilograms - first.TrendKilograms) / days * WeeklyWeightChange.KilocaloriesPerKilogram,
            FoodLogRule.Decimals,
            MidpointRounding.AwayFromZero);
        var burned = mean - energy;
        var bmi = SelfServeTarget.Bmi(last.TrendKilograms, target.HeightCentimeters);

        // SelfServeTarget's guards on the goal, in its order; the last that changes the number is the one named.
        OwnTargetGuard? guard = null;
        var adjustment = target.GoalAdjustment;
        if (bmi < SelfServeTarget.LowBmi && adjustment != 0m)
        {
            adjustment = 0m;
            guard = OwnTargetGuard.LowBmi;
        }

        if (adjustment < -SelfServeTarget.DeficitCap)
        {
            adjustment = -SelfServeTarget.DeficitCap;
            guard = OwnTargetGuard.DeficitCap;
        }

        var wanted = burned + adjustment;
        var wantedMove = wanted - before;
        if (wantedMove < 0m && before <= target.FloorCalories)
        {
            return Result(OwnTargetWeeklyOutcome.AtFloor, before, false, target.FloorKind);
        }

        var after = before + Math.Clamp(wantedMove, -LargestMove, LargestMove);
        var stoppedAtFloor = false;
        if (after < target.FloorCalories)
        {
            after = target.FloorCalories;
            stoppedAtFloor = true;
            guard = target.FloorKind;
        }

        // The module's bound on one calorie figure, which no real week reaches.
        after = Math.Min(after, PersonChosenTarget.MaximumCalories);
        return Math.Abs(after - before) < SmallestMove
            ? Result(OwnTargetWeeklyOutcome.Held, before, stoppedAtFloor, guard)
            : Result(OwnTargetWeeklyOutcome.Moved, after, stoppedAtFloor, guard);

        SelfServeWeeklyMoveResult Result(OwnTargetWeeklyOutcome outcome, decimal kept, bool stopped, OwnTargetGuard? named) =>
            new(outcome, weekStart, before, kept, SelfServeTarget.Shown(kept, target.FloorCalories), kept - before, stopped, named, bmi, energy, burned, wanted, facts);
    }

    private static SelfServeWeeklyMoveResult Stays(OwnTargetWeeklyOutcome outcome, OwnTargetWeeklyTarget target, DateOnly weekStart, OwnTargetWeeklyFacts facts) =>
        new(outcome, weekStart, target.Calories, target.Calories, SelfServeTarget.Shown(target.Calories, target.FloorCalories), 0m, false, null, null, null, null, null, facts);
}

/// <summary>A week's working as kept with its check, as jsonb: the facts used, the BMI, the energy, what they burned, the target wanted.</summary>
public sealed record OwnTargetWeeklyWorking(
    OwnTargetWeeklyFacts Facts,
    decimal? Bmi,
    decimal? EnergyCalories,
    decimal? BurnedCalories,
    decimal? WantedCalories);

/// <summary>
/// One week weighed for a trainee's worked-out target (NUT-018): never rewritten or deleted, one a target and week. The
/// target in force on a day is the "after" of its latest check whose week starts on or before that day, else its own.
/// </summary>
public sealed class OwnTargetWeeklyCheck : TenantEntity
{
    private OwnTargetWeeklyCheck()
    {
    }

    private OwnTargetWeeklyCheck(Guid tenantId, Guid clientProfileId, Guid ownNutritionTargetId, SelfServeWeeklyMoveResult result, decimal floorCalories)
        : base(tenantId)
    {
        ClientProfileId = clientProfileId;
        OwnNutritionTargetId = ownNutritionTargetId;
        WeekStart = result.WeekStart;
        Outcome = result.Outcome;
        StoppedAtFloor = result.StoppedAtFloor;
        Guard = result.Guard;
        BeforeCalories = result.BeforeCalories;
        AfterCalories = result.AfterCalories;
        ShownCalories = result.ShownCalories;
        MoveCalories = result.MoveCalories;
        FloorCalories = floorCalories;
        MethodKey = SelfServeWeeklyMove.Key;
        MethodVersion = SelfServeWeeklyMove.Version;
        FactsJson = OwnTargetRule.Serialize(new OwnTargetWeeklyWorking(result.Facts, result.Bmi, result.EnergyCalories, result.BurnedCalories, result.WantedCalories));
    }

    public Guid ClientProfileId { get; private set; }

    public Guid OwnNutritionTargetId { get; private set; }

    /// <summary>The house week's first day: the check counts from it.</summary>
    public DateOnly WeekStart { get; private set; }

    public OwnTargetWeeklyOutcome Outcome { get; private set; }

    public bool StoppedAtFloor { get; private set; }

    public OwnTargetGuard? Guard { get; private set; }

    /// <summary>The target in force before the week, unrounded.</summary>
    public decimal BeforeCalories { get; private set; }

    /// <summary>The target in force from the week's first day, unrounded: the "before" unless it moved.</summary>
    public decimal AfterCalories { get; private set; }

    /// <summary>The number shown from the week's first day: the nearest 50 kcal, never under the floor.</summary>
    public decimal ShownCalories { get; private set; }

    public decimal MoveCalories { get; private set; }

    /// <summary>The target's floor, which no move crosses.</summary>
    public decimal FloorCalories { get; private set; }

    public string MethodKey { get; private set; } = string.Empty;

    public string MethodVersion { get; private set; } = string.Empty;

    /// <summary>The week's working (<see cref="OwnTargetWeeklyWorking"/>), as jsonb.</summary>
    public string FactsJson { get; private set; } = string.Empty;

    /// <exception cref="InvalidOperationException">For anything but a weighed week of a worked-out target.</exception>
    public static OwnTargetWeeklyCheck Keep(OwnNutritionTarget target, SelfServeWeeklyMoveResult result)
    {
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(result);
        if (target.Kind != OwnTargetKind.WorkedOut)
        {
            throw new InvalidOperationException("Only a worked-out target moves each week.");
        }

        if (result.Outcome == OwnTargetWeeklyOutcome.NotDue || !SelfServeWeeklyMove.IsDue(target.EffectiveOn, result.WeekStart))
        {
            throw new InvalidOperationException("A week is kept only once it is due.");
        }

        return new OwnTargetWeeklyCheck(target.TenantId, target.ClientProfileId, target.Id, result, target.FloorCalories);
    }

    public OwnTargetWeeklyWorking Working() => OwnTargetRule.Deserialize<OwnTargetWeeklyWorking>(FactsJson);
}
