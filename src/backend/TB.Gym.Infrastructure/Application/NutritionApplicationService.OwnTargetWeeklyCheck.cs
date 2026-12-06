using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The weekly move of a trainee's worked-out target (NUT-018, the trainee fix plan's CX39b): this house week weighed once
/// with <see cref="SelfServeWeeklyMove"/> when Food asks (L122), from the facts of the 14 house days before it, which meet
/// only here: Progress's weigh-ins and their trend, the calorie log, and a Max meal plan's daily logs. Nothing is weighed
/// for a number of one's own, while numbers are off, on Free, or while the body-data yes is due; missed weeks are never
/// made up, and a check is never worked out again.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    private const string WeeklyCheckNotDueCode = "weekly_check_not_due";

    public async Task<OwnTargetResult> WeighOwnTargetWeekAsync(CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new OwnTargetResult(refusal.Status);
        }

        var trainee = caller!;
        if (!HoldsNumbers(trainee.Tier))
        {
            return OwnTargetConflict("house_numbers_need_pro", $"Your numbers come with {HouseTierNames.Pro}.");
        }

        var today = trainee.Calendar.Today;
        return await WriteOwnTargetAsync(trainee, async token =>
        {
            if (await OwnNumbersPreferenceAsync(trainee.ProfileId, token) is { NumbersOff: true })
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("numbers_off", NumbersOffMessage));
            }

            var (inForce, _) = await OwnTargetInForceAsync(trainee.ProfileId, today, token);
            if (inForce is null)
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("target_needed", "Work out your numbers first."));
            }

            if (inForce.Kind != OwnTargetKind.WorkedOut)
            {
                return OwnTargetWrite.Refused(OwnTargetConflict(WeeklyCheckNotDueCode, "Your own number stays as you set it."));
            }

            if (SelfServeWeeklyMove.DueWeek(inForce.EffectiveOn, today, trainee.Calendar.WeekStartsOn) is not { } week)
            {
                return OwnTargetWrite.Refused(OwnTargetConflict(WeeklyCheckNotDueCode, "Your next weekly check isn't due yet."));
            }

            // Only the latest due week, once: a second call answers with the check already kept, as does a week starting
            // later that holds today (a house that moved its first day back since).
            var earlier = await LatestWeeklyCheckAsync(trainee.ProfileId, inForce.Id, today, token);
            if (earlier is not null && earlier.WeekStart >= week)
            {
                return OwnTargetWrite.Replayed;
            }

            // A check keeps trend weights, body data under Q9: asked before anything is gathered or kept (PRG-017).
            if (await BodyDataRefusalAsync(trainee.ProfileId, token) is { } bodyData)
            {
                return OwnTargetWrite.Refused(bodyData);
            }

            var inputs = inForce.WorkedOutInputs()!;
            var result = SelfServeWeeklyMove.Weigh(
                new OwnTargetWeeklyTarget(
                    earlier?.AfterCalories ?? inForce.TargetCalories,
                    inForce.FloorCalories,
                    inForce.FloorKind,
                    inForce.GoalAdjustment!.Value,
                    inputs.HeightCentimeters,
                    inForce.EffectiveOn),
                week,
                await OwnTargetWeeklyFactsAsync(trainee, week, token));
            dbContext.OwnTargetWeeklyChecks.Add(OwnTargetWeeklyCheck.Keep(inForce, result));
            return OwnTargetWrite.Done;
        }, cancellationToken);
    }

    /// <summary>
    /// Whether the read should offer a weekly check: a worked-out target in force, this house week due for it and not
    /// weighed yet, and no body-data yes due. The caller has already left out numbers off and Free.
    /// </summary>
    private async Task<bool> WeeklyCheckDueAsync(
        FoodLogCaller caller,
        OwnNutritionTarget? inForce,
        OwnTargetWeeklyCheck? latest,
        CancellationToken cancellationToken) =>
        inForce is { Kind: OwnTargetKind.WorkedOut } &&
        SelfServeWeeklyMove.DueWeek(inForce.EffectiveOn, caller.Calendar.Today, caller.Calendar.WeekStartsOn) is { } week &&
        (latest is null || latest.WeekStart < week) &&
        await bodyDataConsent.DueAsync(caller.ProfileId, inTheHouse: true, cancellationToken) is null;

    /// <summary>The latest week weighed for a target whose week starts on or before <paramref name="onOrBefore"/>, or none.</summary>
    private Task<OwnTargetWeeklyCheck?> LatestWeeklyCheckAsync(
        Guid clientProfileId,
        Guid targetId,
        DateOnly onOrBefore,
        CancellationToken cancellationToken) =>
        dbContext.OwnTargetWeeklyChecks.AsNoTracking()
            .Where(check => check.ClientProfileId == clientProfileId && check.OwnNutritionTargetId == targetId && check.WeekStart <= onOrBefore)
            .OrderByDescending(check => check.WeekStart)
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>
    /// The facts of the 14 house days before <paramref name="weekStart"/>: the active weigh-ins there with Progress's
    /// trend (<see cref="BodyweightTrendEwma"/> 2.0) worked over them, its warm-up included; and each day with something
    /// logged, its calories both together as the calorie log's day counts them: its live items and, while Nutrition is
    /// allowed, an open meal plan's daily log holding a choice or an extra food not reversed.
    /// </summary>
    private async Task<OwnTargetWeeklyFacts> OwnTargetWeeklyFactsAsync(FoodLogCaller caller, DateOnly weekStart, CancellationToken cancellationToken)
    {
        var windowStart = weekStart.AddDays(-SelfServeWeeklyMove.WindowDays);
        var warmupStart = windowStart.AddDays(-BodyweightTrendEwma.WarmupDays);
        var samples = await dbContext.BodyweightObservations.AsNoTracking()
            .Where(item => item.ClientProfileId == caller.ProfileId && item.IsActive && item.MeasurementDate >= warmupStart && item.MeasurementDate < weekStart)
            .Select(item => new { item.MeasurementDate, item.ValueKilograms })
            .ToListAsync(cancellationToken);
        var trend = BodyweightTrendEwma.Calculate(
                samples.Select(item => new BodyweightTrendSample(item.MeasurementDate, item.ValueKilograms)),
                windowStart,
                weekStart)
            .Select(point => new OwnTargetTrendPoint(point.Date, point.EstimateKilograms));

        var eaten = await dbContext.FoodLogEntries.AsNoTracking()
            .Where(entry => entry.ClientProfileId == caller.ProfileId && entry.Date >= windowStart && entry.Date < weekStart &&
                            !dbContext.FoodLogEntryRemovals.Any(removal => removal.FoodLogEntryId == entry.Id))
            .GroupBy(entry => entry.Date)
            .Select(day => new { Date = day.Key, Calories = day.Sum(entry => entry.Calories) })
            .ToListAsync(cancellationToken);
        var logged = eaten.ToDictionary(day => day.Date, day => day.Calories);
        if (caller.NutritionAllowed)
        {
            var mealPlan = await FoodLogMealPlanDaysAsync(caller.ProfileId, windowStart, weekStart, cancellationToken);
            foreach (var date in mealPlan.Logged)
            {
                logged[date] = logged.GetValueOrDefault(date) + mealPlan.Numbers[date]!.Calories;
            }
        }

        return SelfServeWeeklyMove.Facts(weekStart, trend, logged);
    }

    /// <summary>A week weighed as its reader is shown it: codes and numbers, and the facts it was weighed from.</summary>
    private static OwnTargetWeeklyCheckView WeeklyCheckViewOf(OwnTargetWeeklyCheck check)
    {
        var working = check.Working();
        var facts = working.Facts;
        return new OwnTargetWeeklyCheckView(
            check.Id,
            check.MethodKey,
            check.MethodVersion,
            check.WeekStart,
            check.Outcome,
            check.BeforeCalories,
            check.AfterCalories,
            check.ShownCalories,
            check.MoveCalories,
            check.FloorCalories,
            check.StoppedAtFloor,
            check.Guard,
            new OwnTargetWeeklyFactsView(
                facts.WindowStart,
                facts.WindowEnd,
                [.. facts.WeighIns.Select(point => new OwnTargetTrendPointView(point.Date, point.TrendKilograms))],
                facts.FirstHalfLoggedDays,
                facts.SecondHalfLoggedDays,
                facts.MeanIntakeCalories,
                working.Bmi,
                working.EnergyCalories,
                working.BurnedCalories,
                working.WantedCalories));
    }
}
