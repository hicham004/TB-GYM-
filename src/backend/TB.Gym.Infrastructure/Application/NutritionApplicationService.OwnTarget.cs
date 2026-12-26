using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A trainee's own numbers (NUT-017, ADR 0045, the trainee fix plan's CX39a): a daily target worked out by
/// <see cref="SelfServeTarget"/> from the latest weigh-in, or a number of the person's own over one, for the house's own
/// trainees on Pro and Max; and numbers off on every tier. Composed here behind the calorie log's door, because the house's
/// tier, the profile, the weigh-ins and the body-data yes meet nowhere else. No staff route reads any of it, and the
/// coach's sheet, its calculations and its overrides never read or change it.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    private const string NumbersOffMessage = "Your numbers are off. Turn them on first.";

    public async Task<OwnTargetResult> GetOwnTargetAsync(CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new OwnTargetResult(refusal.Status);
        }

        // A closed feature's read (NUT-009): Free reads no target, but reads numbers off on the calorie log's read.
        return HoldsNumbers(caller!.Tier)
            ? new OwnTargetResult(NutritionCommandStatus.Success, Numbers: await ReadOwnNumbersAsync(caller, cancellationToken))
            : new OwnTargetResult(NutritionCommandStatus.Forbidden);
    }

    public async Task<OwnTargetResult> WorkOutOwnTargetAsync(WorkOutOwnTargetRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await OwnTargetWriterAsync(request.IdempotencyKey, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        SelfServeAnswers answers;
        try
        {
            answers = SelfServeTarget.Normalize(
                request.HeightCentimeters,
                request.Sex,
                request.KindOfWork,
                request.AverageDailySteps,
                request.WorkoutsPerWeek,
                request.Goal,
                request.PacePercent,
                request.ProteinGramsPerKilogram);
        }
        catch (OwnTargetInputException exception)
        {
            return OwnTargetInvalid(exception.Field, exception.Message);
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        var today = trainee.Calendar.Today;
        return await WriteOwnTargetAsync(trainee, async token =>
        {
            // The key is bound to the weigh-in read here, under the trainee's lock.
            var weighIn = await LatestOwnWeighInAsync(trainee.ProfileId, today, token);
            var fingerprint = OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, tenantId, trainee.ProfileId, weighIn?.Id, answers, null);
            if (await SpentOwnTargetKeyAsync(request.IdempotencyKey, fingerprint, token) is { } spent)
            {
                return spent;
            }

            if (await OwnNumbersPreferenceAsync(trainee.ProfileId, token) is { NumbersOff: true })
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("numbers_off", NumbersOffMessage));
            }

            if (weighIn is null)
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("weigh_in_needed", "Add your weight on Progress first."));
            }

            var profile = await dbContext.ClientProfiles.AsNoTracking()
                .Where(item => item.Id == trainee.ProfileId)
                .Select(item => new { item.HeightCentimeters, item.BirthDate })
                .SingleAsync(token);
            if ((answers.HeightCentimeters ?? profile.HeightCentimeters) is not { } height)
            {
                return OwnTargetWrite.Refused(OwnTargetInvalid("heightCentimeters", SelfServeTarget.HeightMessage));
            }

            if (profile.BirthDate is not { } birthDate)
            {
                return OwnTargetWrite.Refused(OwnTargetInvalid("birthDate", SelfServeTarget.AgeMessage));
            }

            var age = OwnTargetRule.AgeOn(birthDate, today);
            SelfServeTargetResult result;
            try
            {
                result = SelfServeTarget.Work(new SelfServeTargetInput(
                    weighIn.Kilograms,
                    height,
                    age,
                    answers.Sex,
                    answers.KindOfWork,
                    answers.AverageDailySteps,
                    answers.WorkoutsPerWeek,
                    answers.Goal,
                    answers.PacePercent,
                    answers.ProteinGramsPerKilogram));
            }
            catch (OwnTargetInputException exception)
            {
                return OwnTargetWrite.Refused(OwnTargetInvalid(exception.Field, exception.Message));
            }

            // A target keeps a weight and a BMI, body data under Q9: asked after the target's own checks (PRG-017).
            if (await BodyDataRefusalAsync(trainee.ProfileId, token) is { } bodyData)
            {
                return OwnTargetWrite.Refused(bodyData);
            }

            var inputs = new OwnTargetInputs(
                weighIn.Id,
                weighIn.Date,
                weighIn.Kilograms,
                height,
                answers.HeightCentimeters is null ? OwnTargetHeightSource.Profile : OwnTargetHeightSource.Sent,
                age,
                answers.Sex,
                answers.KindOfWork,
                answers.AverageDailySteps,
                answers.WorkoutsPerWeek,
                result.Input.ProteinGramsPerKilogram,
                result.Bmi);
            dbContext.OwnNutritionTargets.Add(OwnNutritionTarget.WorkedOut(
                tenantId,
                trainee.ProfileId,
                await NextOwnTargetSequenceAsync(trainee.ProfileId, token),
                today,
                result,
                inputs,
                request.IdempotencyKey,
                fingerprint));
            return OwnTargetWrite.Done;
        }, cancellationToken);
    }

    public async Task<OwnTargetResult> ChooseOwnTargetAsync(ChooseOwnTargetRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await OwnTargetWriterAsync(request.IdempotencyKey, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        decimal calories;
        try
        {
            calories = PersonChosenTarget.Normalize(request.Calories);
        }
        catch (OwnTargetInputException exception)
        {
            return OwnTargetInvalid(exception.Field, exception.Message);
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        var today = trainee.Calendar.Today;
        var fingerprint = OwnTargetRule.Fingerprint(OwnTargetKind.OwnNumber, tenantId, trainee.ProfileId, null, null, calories);
        return await WriteOwnTargetAsync(trainee, async token =>
        {
            if (await SpentOwnTargetKeyAsync(request.IdempotencyKey, fingerprint, token) is { } spent)
            {
                return spent;
            }

            if (await OwnNumbersPreferenceAsync(trainee.ProfileId, token) is { NumbersOff: true })
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("numbers_off", NumbersOffMessage));
            }

            // L118: only over a worked-out target, whose BMI and burn the guards are checked against.
            var (inForce, workedOut) = await OwnTargetInForceAsync(trainee.ProfileId, today, token);
            if (inForce is null || workedOut is null)
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("target_needed", "Work out your numbers first."));
            }

            if (!PersonChosenTarget.IsAllowed(calories, workedOut.FloorCalories, workedOut.BurnCalories!.Value, workedOut.Bmi!.Value))
            {
                return OwnTargetWrite.Refused(OwnTargetConflict("own_target_under_floor", SelfServeTarget.AsLowAsItGoes));
            }

            if (await BodyDataRefusalAsync(trainee.ProfileId, token) is { } bodyData)
            {
                return OwnTargetWrite.Refused(bodyData);
            }

            dbContext.OwnNutritionTargets.Add(OwnNutritionTarget.Own(
                tenantId,
                await NextOwnTargetSequenceAsync(trainee.ProfileId, token),
                today,
                workedOut,
                calories,
                request.IdempotencyKey,
                fingerprint));
            return OwnTargetWrite.Done;
        }, cancellationToken);
    }

    public async Task<OwnTargetResult> SetOwnNumbersAsync(SetOwnNumbersRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new OwnTargetResult(refusal.Status);
        }

        // Every tier, so a screen may turn numbers off on Free too; the version comes on the calorie log's read.
        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                await dbContext.Database.ExecuteSqlAsync(
                    $"SELECT pg_advisory_xact_lock({FoodLogLockKey(tenantId, trainee.ProfileId)}) /* food-log */",
                    cancellationToken);
                var preference = await dbContext.OwnNutritionPreferences
                    .SingleOrDefaultAsync(item => item.ClientProfileId == trainee.ProfileId, cancellationToken);
                if (preference is null)
                {
                    if (request.Version is not null)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return NumbersChanged();
                    }

                    preference = OwnNutritionPreference.Create(tenantId, trainee.ProfileId, request.NumbersOff);
                    dbContext.OwnNutritionPreferences.Add(preference);
                }
                else
                {
                    if (request.Version != preference.Version)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return NumbersChanged();
                    }

                    dbContext.Entry(preference).Property(item => item.Version).OriginalValue = request.Version.Value;
                    preference.Set(request.NumbersOff);
                }

                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return new OwnTargetResult(
                    NutritionCommandStatus.Success,
                    Preference: new OwnNumbersPreferenceView(preference.NumbersOff, preference.Version));
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            return NumbersChanged();
        }
        catch (DbUpdateException exception) when (IsFoodLogViolation(exception, DatabaseConstraintNames.OneOwnNutritionPreferencePerClient))
        {
            return NumbersChanged();
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }
    }

    /// <summary>Pro and Max hold the app's numbers (the owner's food ladder, 3 Dec 2026; SUB-019); Free does not.</summary>
    internal static bool HoldsNumbers(HouseTier tier) => tier is HouseTier.ProPlus or HouseTier.Max;

    /// <summary>
    /// The first run's goal as the set-up's first pick (the research's defaults: about 0.5% a week for a loss and 0.25% for
    /// a gain).
    /// </summary>
    internal static (OwnTargetGoal? Goal, decimal? PacePercent) FirstPick(TraineeGoal? goal) => goal switch
    {
        TraineeGoal.LoseFat => (OwnTargetGoal.Lose, 0.5m),
        TraineeGoal.BuildMuscle => (OwnTargetGoal.Gain, 0.25m),
        TraineeGoal.GetStronger or TraineeGoal.FeelFitter => (OwnTargetGoal.Maintain, null),
        _ => (null, null),
    };

    /// <summary>The caller as a writer of their own target: the calorie log's door, then Pro or Max, then a key.</summary>
    private async Task<(OwnTargetResult? Refusal, FoodLogCaller? Caller)> OwnTargetWriterAsync(Guid idempotencyKey, CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return (new OwnTargetResult(refusal.Status), null);
        }

        if (!HoldsNumbers(caller!.Tier))
        {
            return (OwnTargetConflict("house_numbers_need_pro", $"Your numbers come with {HouseTierNames.Pro}."), null);
        }

        return idempotencyKey == Guid.Empty
            ? (OwnTargetInvalid("idempotencyKey", "A non-empty idempotency key is required."), null)
            : (null, caller);
    }

    /// <summary>
    /// The numbers as the trainee reads them: numbers off and its version, the target in force today (none while numbers
    /// are off), the set-up's starting values, the latest weigh-in of the last 84 house days and what is missing.
    /// </summary>
    private async Task<OwnNumbersView> ReadOwnNumbersAsync(FoodLogCaller caller, CancellationToken cancellationToken)
    {
        var today = caller.Calendar.Today;
        var preference = await OwnNumbersPreferenceAsync(caller.ProfileId, cancellationToken);
        var numbersOff = preference?.NumbersOff ?? false;
        var (inForce, workedOut) = numbersOff ? (null, null) : await OwnTargetInForceAsync(caller.ProfileId, today, cancellationToken);

        // NUT-018: each target stands at the "after" of its latest week weighed, and a number of one's own is never weighed.
        var inForceCheck = inForce is { Kind: OwnTargetKind.WorkedOut }
            ? await LatestWeeklyCheckAsync(caller.ProfileId, inForce.Id, today, cancellationToken)
            : null;
        var overCheck = inForce is { Kind: OwnTargetKind.OwnNumber }
            ? await LatestWeeklyCheckAsync(caller.ProfileId, workedOut!.Id, today, cancellationToken)
            : null;
        var weeklyCheckDue = await WeeklyCheckDueAsync(caller, inForce, inForceCheck, cancellationToken);
        var weighIn = await LatestOwnWeighInAsync(caller.ProfileId, today, cancellationToken);
        OwnTargetStartView start;
        if (workedOut?.WorkedOutInputs() is { } inputs)
        {
            start = new OwnTargetStartView(
                inputs.HeightCentimeters,
                inputs.Sex,
                inputs.KindOfWork,
                inputs.AverageDailySteps,
                inputs.WorkoutsPerWeek,
                workedOut.Goal,
                workedOut.PacePercent,
                workedOut.ProteinGramsPerKilogram);
        }
        else
        {
            var profile = await dbContext.ClientProfiles.AsNoTracking()
                .Where(item => item.Id == caller.ProfileId)
                .Select(item => new { item.HeightCentimeters, item.AverageDailySteps, item.DaysPerWeek, item.TrainingGoal })
                .SingleAsync(cancellationToken);
            var (goal, pace) = FirstPick(profile.TrainingGoal);
            start = new OwnTargetStartView(profile.HeightCentimeters, null, null, profile.AverageDailySteps, profile.DaysPerWeek, goal, pace, null);
        }

        List<OwnTargetMissing> missing = [];
        if (weighIn is null)
        {
            missing.Add(OwnTargetMissing.WeighIn);
        }

        if (start.HeightCentimeters is null)
        {
            missing.Add(OwnTargetMissing.Height);
        }

        return new OwnNumbersView(
            numbersOff,
            preference?.Version,
            inForce is null ? null : OwnTargetViewOf(inForce, inForceCheck, inForce.Kind == OwnTargetKind.OwnNumber ? workedOut : null, overCheck),
            start,
            weighIn is null ? null : new OwnTargetWeighInView(weighIn.Date, weighIn.Kilograms),
            missing,
            weeklyCheckDue,
            inForceCheck is null ? null : WeeklyCheckViewOf(inForceCheck));
    }

    /// <summary>
    /// The target in force on <paramref name="day"/> (the newest taking effect on or before it), and the worked-out target
    /// it is or sits over.
    /// </summary>
    private async Task<(OwnNutritionTarget? InForce, OwnNutritionTarget? WorkedOut)> OwnTargetInForceAsync(
        Guid clientProfileId,
        DateOnly day,
        CancellationToken cancellationToken)
    {
        var inForce = await dbContext.OwnNutritionTargets.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.EffectiveOn <= day)
            .OrderByDescending(item => item.Sequence)
            .FirstOrDefaultAsync(cancellationToken);
        if (inForce is null || inForce.Kind == OwnTargetKind.WorkedOut)
        {
            return (inForce, inForce);
        }

        var over = await dbContext.OwnNutritionTargets.AsNoTracking()
            .SingleAsync(item => item.ClientProfileId == clientProfileId && item.Id == inForce.OverTargetId, cancellationToken);
        return (inForce, over);
    }

    /// <summary>
    /// The day's target on the calorie log's read (Pro and Max, numbers on): a meal plan's own on a day it covers while
    /// Nutrition is allowed, since the coach's numbers win there and a picked plan's own are the day's (NUT-021); otherwise
    /// the target in force that day, at its latest week weighed on or before that day (NUT-018), or none.
    /// </summary>
    private async Task<FoodLogDayTargetView?> FoodLogDayTargetAsync(Guid clientProfileId, DateOnly day, bool mealPlanDay, CancellationToken cancellationToken)
    {
        if (mealPlanDay)
        {
            var plan = await (from planDay in dbContext.ClientNutritionPlanDays.AsNoTracking()
                              join mealPlan in dbContext.ClientNutritionPlans.AsNoTracking()
                                  on new { planDay.TenantId, Id = planDay.ClientNutritionPlanId } equals new { mealPlan.TenantId, mealPlan.Id }
                              join calculation in dbContext.NutritionCalculationSnapshots.AsNoTracking()
                                  on new { mealPlan.TenantId, Id = mealPlan.NutritionCalculationSnapshotId } equals new { calculation.TenantId, Id = (Guid?)calculation.Id } into calculations
                              from calculation in calculations.DefaultIfEmpty()
                              where mealPlan.ClientProfileId == clientProfileId && mealPlan.Status == ClientNutritionPlanStatus.Active && planDay.Date == day &&
                                    planDay.Date < mealPlan.EndDateExclusive
                              orderby mealPlan.StartDate descending
                              select new
                              {
                                  CalorieTarget = mealPlan.TargetCalories ?? calculation!.CalorieTarget,
                                  ProteinGrams = mealPlan.TargetProteinGrams ?? calculation!.ProteinGrams,
                              })
                .FirstOrDefaultAsync(cancellationToken);
            if (plan is not null)
            {
                return new FoodLogDayTargetView(plan.CalorieTarget, plan.ProteinGrams, true);
            }
        }

        var target = await dbContext.OwnNutritionTargets.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.EffectiveOn <= day)
            .OrderByDescending(item => item.Sequence)
            .Select(item => new
            {
                item.ShownCalories,
                item.ProteinGrams,
                Moved = dbContext.OwnTargetWeeklyChecks
                    .Where(check => check.ClientProfileId == clientProfileId && check.OwnNutritionTargetId == item.Id && check.WeekStart <= day)
                    .OrderByDescending(check => check.WeekStart)
                    .Select(check => (decimal?)check.ShownCalories)
                    .FirstOrDefault(),
            })
            .FirstOrDefaultAsync(cancellationToken);
        return target is null ? null : new FoodLogDayTargetView(target.Moved ?? target.ShownCalories, target.ProteinGrams, false);
    }

    /// <summary>Numbers off and its version, or none while no preference is kept.</summary>
    private Task<OwnNumbersPreference?> OwnNumbersPreferenceAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        dbContext.OwnNutritionPreferences.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId)
            .Select(item => new OwnNumbersPreference(item.NumbersOff, item.Version))
            .SingleOrDefaultAsync(cancellationToken);

    /// <summary>
    /// The latest active weigh-in of the last 84 house days, today included, its kilograms as stored (as the coach's sheet
    /// starts). Since CX43a these were kept before a consent was published or after the person's yes.
    /// </summary>
    private Task<OwnWeighIn?> LatestOwnWeighInAsync(Guid clientProfileId, DateOnly today, CancellationToken cancellationToken)
    {
        var from = today.AddDays(1 - OwnTargetRule.WeighInWindowDays);
        return dbContext.BodyweightObservations.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.IsActive && item.MeasurementDate >= from && item.MeasurementDate <= today)
            .OrderByDescending(item => item.MeasurementDate)
            .Select(item => new OwnWeighIn(item.Id, item.MeasurementDate, item.ValueKilograms))
            .FirstOrDefaultAsync(cancellationToken);
    }

    private async Task<int> NextOwnTargetSequenceAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        (await dbContext.OwnNutritionTargets.Where(item => item.ClientProfileId == clientProfileId).MaxAsync(item => (int?)item.Sequence, cancellationToken) ?? 0) + 1;

    /// <summary>
    /// A key already spent: the same request answers the numbers as they now read; another request, or another trainee's,
    /// is refused with nothing of theirs shown.
    /// </summary>
    private async Task<OwnTargetWrite?> SpentOwnTargetKeyAsync(Guid idempotencyKey, string fingerprint, CancellationToken cancellationToken)
    {
        var spent = await dbContext.OwnNutritionTargets.AsNoTracking()
            .Where(item => item.IdempotencyKey == idempotencyKey)
            .Select(item => item.Fingerprint)
            .SingleOrDefaultAsync(cancellationToken);
        return spent is null ? null
            : spent == fingerprint ? OwnTargetWrite.Replayed
            : OwnTargetWrite.Refused(OwnTargetKeyReused());
    }

    /// <summary>The body-data yes's refusal for a trainee while it is due, logged by the profile's id and the code alone.</summary>
    private async Task<OwnTargetResult?> BodyDataRefusalAsync(Guid clientProfileId, CancellationToken cancellationToken)
    {
        if (await bodyDataConsent.DueAsync(clientProfileId, inTheHouse: true, cancellationToken) is null)
        {
            return null;
        }

        bodyDataConsent.Refused(clientProfileId);
        return OwnTargetConflict(BodyDataConsentGate.Code, BodyDataConsentGate.TraineeSentence);
    }

    /// <summary>
    /// Runs one target write under the calorie log's lock for the trainee (two targets set at once keep their order), then
    /// answers with the numbers as they now read.
    /// </summary>
    private async Task<OwnTargetResult> WriteOwnTargetAsync(
        FoodLogCaller caller,
        Func<CancellationToken, Task<OwnTargetWrite>> write,
        CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        OwnTargetWrite outcome;
        try
        {
            outcome = await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                await dbContext.Database.ExecuteSqlAsync(
                    $"SELECT pg_advisory_xact_lock({FoodLogLockKey(tenantId, caller.ProfileId)}) /* food-log */",
                    cancellationToken);
                var result = await write(cancellationToken);
                if (result.Refusal is not null || !result.Keeps)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return result;
                }

                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return result;
            });
        }
        catch (DbUpdateException exception) when (IsFoodLogViolation(exception, DatabaseConstraintNames.OneOwnTargetPerKey))
        {
            // Another trainee's write under the same key won the race: their lock is not this one.
            return OwnTargetKeyReused();
        }
        catch (DbUpdateException exception) when (IsFoodLogViolation(exception, DatabaseConstraintNames.OneOwnTargetWeeklyCheckPerWeek))
        {
            // The week was weighed first elsewhere (NUT-018): the unique index decides, and this call answers with that check.
            outcome = OwnTargetWrite.Replayed;
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }

        return outcome.Refusal ?? new OwnTargetResult(NutritionCommandStatus.Success, Numbers: await ReadOwnNumbersAsync(caller, cancellationToken));
    }

    /// <summary>
    /// A target as its reader is shown it, standing at the "after" of its latest week weighed (NUT-018) or else as set, with
    /// how a worked-out one was worked out, or the one under an own number.
    /// </summary>
    private static OwnTargetView OwnTargetViewOf(
        OwnNutritionTarget target,
        OwnTargetWeeklyCheck? check,
        OwnNutritionTarget? over,
        OwnTargetWeeklyCheck? overCheck)
    {
        OwnTargetWorkingView? working = null;
        if (target.WorkedOutInputs() is { } inputs)
        {
            decimal[] values = [target.RestingCalories!.Value, target.Pal!.Value, target.BurnCalories!.Value, target.GoalAdjustment!.Value];
            working = new OwnTargetWorkingView(
                new OwnTargetInputsView(
                    inputs.WeighInDate,
                    inputs.WeightKilograms,
                    inputs.HeightCentimeters,
                    inputs.HeightSource,
                    inputs.AgeYears,
                    inputs.Sex,
                    inputs.KindOfWork,
                    inputs.AverageDailySteps,
                    inputs.WorkoutsPerWeek),
                [.. SelfServeTarget.Parts.Select((part, index) => new OwnTargetPartView(part.Role, part.Key, part.Version, values[index]))],
                target.Bmi!.Value,
                target.Goal!.Value,
                target.PacePercent,
                target.GoalAdjustment!.Value,
                target.ProteinGramsPerKilogram!.Value,
                target.ProteinGrams is null ? null : inputs.WeightKilograms);
        }

        return new OwnTargetView(
            target.Id,
            target.Kind,
            target.MethodKey,
            target.MethodVersion,
            target.EffectiveOn,
            check?.AfterCalories ?? target.TargetCalories,
            check?.ShownCalories ?? target.ShownCalories,
            target.ProteinGrams,
            target.ProteinMissing,
            target.FloorCalories,
            target.FloorKind,
            target.Guard,
            working,
            over is null ? null : OwnTargetViewOf(over, overCheck, null, null),
            target.TargetCalories,
            target.ShownCalories);
    }

    private static OwnTargetResult OwnTargetInvalid(string field, string message) =>
        new(NutritionCommandStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static OwnTargetResult OwnTargetConflict(string code, string message) =>
        new(NutritionCommandStatus.Conflict, Code: code, Message: message);

    private static OwnTargetResult OwnTargetKeyReused() =>
        OwnTargetConflict("idempotency_key_reused", "That clashes with an earlier request. Reload the page to see what was saved.");

    private static OwnTargetResult NumbersChanged() =>
        OwnTargetConflict("concurrency_conflict", "Your numbers setting changed in another tab. Reload and try again.");

    private sealed record OwnNumbersPreference(bool NumbersOff, uint Version);

    private sealed record OwnWeighIn(Guid Id, DateOnly Date, decimal Kilograms);

    /// <summary>A target write's outcome under the lock: kept, the same key's request answered again, or refused.</summary>
    private sealed record OwnTargetWrite(bool Keeps, OwnTargetResult? Refusal)
    {
        public static OwnTargetWrite Done { get; } = new(true, null);

        public static OwnTargetWrite Replayed { get; } = new(false, null);

        public static OwnTargetWrite Refused(OwnTargetResult refusal) => new(false, refusal);
    }
}
