using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The calorie log of the house's own trainees (NUT-016, ADR 0045, the trainee fix plan's CX17a), composed here because
/// the house's mark, its tier read and the caller's own profile meet nowhere else. The Nutrition feature does not open it
/// (L109): that feature is a coach's meal plan. Free keeps calories; Pro and Max protein, carbs and fat too; a day a meal
/// plan covers is logged on the plan.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    private const string FoodLogDayMessage = "Choose a day from the day you joined to today.";

    private const long FoodLogLockNamespace = 0x6f0d_1c35;

    public async Task<FoodLogResult> GetOwnFoodLogAsync(DateOnly? day, CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        return FoodLogDay(await ReadFoodLogDayAsync(caller!, day ?? caller!.Calendar.Today, cancellationToken));
    }

    public async Task<FoodLogResult> AddOwnFoodLogEntryAsync(AddFoodLogEntryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (!TryFoodLogInput(
                request.IdempotencyKey,
                () => FoodLogRule.Normalize(request.FoodItemVersionId, request.Name, request.Calories, request.Amount, request.Unit, request.ProteinGrams, request.CarbohydrateGrams, request.FatGrams),
                out var input,
                out var invalid))
        {
            return invalid!;
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        var day = request.Date ?? trainee.Calendar.Today;
        var fingerprint = FoodLogRule.Fingerprint(FoodLogCommandKind.Add, tenantId, trainee.ProfileId, null, day, input);
        return await WriteFoodLogAsync(trainee, request.IdempotencyKey, fingerprint, async token =>
        {
            if (day < trainee.FirstDay || day > trainee.Calendar.Today)
            {
                return FoodLogWrite.Refused(FoodLogInvalid("date", FoodLogDayMessage));
            }

            var (itemRefusal, item) = await FoodLogItemAsync(trainee, input!, token);
            if (itemRefusal is not null)
            {
                return FoodLogWrite.Refused(itemRefusal);
            }

            if (await FoodLogDayRefusalAsync(trainee, day, token) is { } dayRefusal)
            {
                return FoodLogWrite.Refused(dayRefusal);
            }

            var entry = FoodLogEntry.Log(tenantId, trainee.ProfileId, day, item!);
            dbContext.FoodLogEntries.Add(entry);
            dbContext.FoodLogCommands.Add(FoodLogCommand.Record(tenantId, request.IdempotencyKey, FoodLogCommandKind.Add, trainee.ProfileId, fingerprint, entry.Id, clock.UtcNow));
            return FoodLogWrite.Done(day);
        }, cancellationToken);
    }

    public async Task<FoodLogResult> CorrectOwnFoodLogEntryAsync(Guid entryId, CorrectFoodLogEntryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (!TryFoodLogInput(
                request.IdempotencyKey,
                () => FoodLogRule.Normalize(request.FoodItemVersionId, request.Name, request.Calories, request.Amount, request.Unit, request.ProteinGrams, request.CarbohydrateGrams, request.FatGrams),
                out var input,
                out var invalid))
        {
            return invalid!;
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        var fingerprint = FoodLogRule.Fingerprint(FoodLogCommandKind.Correct, tenantId, trainee.ProfileId, entryId, null, input);
        return await WriteFoodLogAsync(trainee, request.IdempotencyKey, fingerprint, async token =>
        {
            var (entryRefusal, entry) = await LiveFoodLogEntryAsync(trainee, entryId, token);
            if (entryRefusal is not null)
            {
                return FoodLogWrite.Refused(entryRefusal);
            }

            var (itemRefusal, item) = await FoodLogItemAsync(trainee, input!, token);
            if (itemRefusal is not null)
            {
                return FoodLogWrite.Refused(itemRefusal);
            }

            if (await FoodLogDayRefusalAsync(trainee, entry!.Date, token) is { } dayRefusal)
            {
                return FoodLogWrite.Refused(dayRefusal);
            }

            var replacement = entry.CorrectWith(item!);
            dbContext.FoodLogEntryRemovals.Add(FoodLogEntryRemoval.End(tenantId, entry.Id, FoodLogEndReason.Corrected, RequireUserId(), clock.UtcNow));
            dbContext.FoodLogEntries.Add(replacement);
            dbContext.FoodLogCommands.Add(FoodLogCommand.Record(tenantId, request.IdempotencyKey, FoodLogCommandKind.Correct, trainee.ProfileId, fingerprint, replacement.Id, clock.UtcNow));
            return FoodLogWrite.Done(entry.Date);
        }, cancellationToken);
    }

    public async Task<FoodLogResult> RemoveOwnFoodLogEntryAsync(Guid entryId, RemoveFoodLogEntryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (request.IdempotencyKey == Guid.Empty)
        {
            return FoodLogInvalid("idempotencyKey", "A non-empty idempotency key is required.");
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        var fingerprint = FoodLogRule.Fingerprint(FoodLogCommandKind.Remove, tenantId, trainee.ProfileId, entryId, null, null);
        return await WriteFoodLogAsync(trainee, request.IdempotencyKey, fingerprint, async token =>
        {
            var (entryRefusal, entry) = await LiveFoodLogEntryAsync(trainee, entryId, token);
            if (entryRefusal is not null)
            {
                return FoodLogWrite.Refused(entryRefusal);
            }

            dbContext.FoodLogEntryRemovals.Add(FoodLogEntryRemoval.End(tenantId, entry!.Id, FoodLogEndReason.Removed, RequireUserId(), clock.UtcNow));
            dbContext.FoodLogCommands.Add(FoodLogCommand.Record(tenantId, request.IdempotencyKey, FoodLogCommandKind.Remove, trainee.ProfileId, fingerprint, entry.Id, clock.UtcNow));
            return FoodLogWrite.Done(entry.Date);
        }, cancellationToken);
    }

    public async Task<FoodLogResult> ListOwnFoodLogFoodsAsync(string? query, int skip, int take, CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        // Each food at its current version, as the staff's list shows it; an archived food is left out (L110).
        var source = from food in dbContext.FoodItems.AsNoTracking()
                     join version in dbContext.FoodItemVersions.AsNoTracking()
                         on new { food.TenantId, FoodItemId = food.Id, Revision = food.CurrentRevision }
                         equals new { version.TenantId, version.FoodItemId, version.Revision }
                     where food.ArchivedAtUtc == null
                     select new { food.Id, food.Name, Version = version };
        if (!string.IsNullOrWhiteSpace(query))
        {
            var pattern = LikePattern.Containing(query);
            source = source.Where(item => EF.Functions.ILike(item.Name, pattern, LikePattern.EscapeCharacter));
        }

        var total = await source.CountAsync(cancellationToken);
        var rows = await source.OrderBy(item => item.Name).ThenBy(item => item.Id).Skip(skip).Take(take)
            .Select(item => new
            {
                item.Version.Id,
                item.Name,
                item.Version.BasisQuantity,
                item.Version.BasisUnit,
                item.Version.PreparationBasis,
                item.Version.ComputedCalories,
                item.Version.ProteinGrams,
                item.Version.CarbohydrateGrams,
                item.Version.FatGrams,
            })
            .ToListAsync(cancellationToken);
        var macros = caller!.Detail == FoodLogDetail.CaloriesAndMacros;
        return new FoodLogResult(
            NutritionCommandStatus.Success,
            Foods: new FoodLogFoodPage(
                total,
                skip,
                take,
                [.. rows.Select(row => new FoodLogFoodView(
                    row.Id,
                    row.Name,
                    row.BasisQuantity,
                    row.BasisUnit,
                    row.PreparationBasis,
                    row.ComputedCalories,
                    macros ? row.ProteinGrams : null,
                    macros ? row.CarbohydrateGrams : null,
                    macros ? row.FatGrams : null))]));
    }

    /// <summary>
    /// The caller as a trainee of the house (L109): 404 outside the house and to anyone who is not its self-directed
    /// trainee now (a client the house invited, a coach's client, someone who left); 403 to one on no tier (a block, a
    /// platform block, an inactive membership, no plan of a tier granting today), as for every feature.
    /// </summary>
    private async Task<(FoodLogResult? Refusal, FoodLogCaller? Caller)> FoodLogCallerAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId || !tenantContext.HasTenant)
        {
            return (FoodLogNotFound(), null);
        }

        var tenantId = tenantContext.TenantId;
        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantId, cancellationToken);
        if (!calendar.IsHouse)
        {
            return (FoodLogNotFound(), null);
        }

        var profile = await dbContext.ClientProfiles.AsNoTracking()
            .CurrentFor(userId)
            .Select(item => new { item.Id, item.IsSelfDirected, item.CreatedAtUtc })
            .SingleOrDefaultAsync(cancellationToken);
        if (profile is null || !profile.IsSelfDirected)
        {
            return (FoodLogNotFound(), null);
        }

        var decisions = await featureAccessService.EvaluateAllAsync(tenantId, profile.Id, cancellationToken);
        if (await houseTierReader.TierAsync(profile.Id, decisions, cancellationToken) is not { } tier)
        {
            return (new FoodLogResult(NutritionCommandStatus.Forbidden), null);
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(calendar.TimeZoneId);
        return (null, new FoodLogCaller(
            profile.Id,
            FoodLogDetailOf(tier),
            decisions.Any(decision => decision.Feature == CoachingFeature.Nutrition && decision.IsAllowed),
            calendar,
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(profile.CreatedAtUtc, zone).DateTime),
            tier));
    }

    /// <summary>The detail each tier holds (the owner's food ladder, 3 Dec 2026): Free calories, Pro and Max macros too.</summary>
    internal static FoodLogDetail FoodLogDetailOf(HouseTier tier) => tier switch
    {
        HouseTier.Free => FoodLogDetail.Calories,
        HouseTier.ProPlus or HouseTier.Max => FoodLogDetail.CaloriesAndMacros,
        _ => throw new InvalidOperationException($"No calorie log detail is set for the house tier {tier}."),
    };

    /// <summary>
    /// A day and its house week as the reader is shown them: the week's live items in one query and, while their
    /// Nutrition is allowed, the week's meal-plan days and their daily logs, counted in each day's numbers. Numbers off and
    /// its version on every tier, and on Pro and Max while numbers are on the day's target (NUT-017).
    /// </summary>
    private async Task<FoodLogDayView> ReadFoodLogDayAsync(FoodLogCaller caller, DateOnly day, CancellationToken cancellationToken)
    {
        var weekStart = FoodLogRule.WeekStart(day, caller.Calendar.WeekStartsOn);
        var weekEnd = weekStart.AddDays(7);
        var entries = await dbContext.FoodLogEntries.AsNoTracking()
            .Where(entry => entry.ClientProfileId == caller.ProfileId && entry.Date >= weekStart && entry.Date < weekEnd &&
                            !dbContext.FoodLogEntryRemovals.Any(removal => removal.FoodLogEntryId == entry.Id))
            .OrderBy(entry => entry.CreatedAtUtc)
            .ThenBy(entry => entry.Id)
            .ToListAsync(cancellationToken);
        var mealPlan = caller.NutritionAllowed
            ? (await FoodLogMealPlanDaysAsync(caller.ProfileId, weekStart, weekEnd, cancellationToken)).Numbers
            : [];
        var byDay = entries.ToLookup(entry => entry.Date);
        var week = Enumerable.Range(0, 7).Select(offset =>
        {
            var date = weekStart.AddDays(offset);
            var totals = FoodLogRule.Totals([.. byDay[date]], caller.Detail, mealPlan.GetValueOrDefault(date));
            return new FoodLogWeekDayView(date, totals.Calories, totals.ProteinGrams, totals.CarbohydrateGrams, totals.FatGrams, totals.Items, mealPlan.ContainsKey(date));
        }).ToArray();
        var live = byDay[day].ToArray();
        var dayTotals = FoodLogRule.Totals(live, caller.Detail, mealPlan.GetValueOrDefault(day));
        var numbers = await OwnNumbersPreferenceAsync(caller.ProfileId, cancellationToken);
        var target = HoldsNumbers(caller.Tier) && numbers?.NumbersOff != true
            ? await FoodLogDayTargetAsync(caller.ProfileId, day, mealPlan.ContainsKey(day), cancellationToken)
            : null;
        return new FoodLogDayView(
            day,
            caller.Calendar.Today,
            weekStart,
            caller.Detail == FoodLogDetail.CaloriesAndMacros,
            [.. live.Select(entry =>
            {
                var (protein, carbohydrate, fat) = FoodLogRule.Shown(entry, caller.Detail);
                return new FoodLogEntryView(entry.Id, entry.Name, entry.Amount, entry.Unit, entry.Calories, protein, carbohydrate, fat, entry.FromList, entry.CreatedAtUtc, entry.CorrectsEntryId);
            })],
            new FoodLogTotalsView(dayTotals.Calories, dayTotals.ProteinGrams, dayTotals.CarbohydrateGrams, dayTotals.FatGrams, dayTotals.Items, dayTotals.ItemsWithoutMacros),
            week,
            numbers?.NumbersOff ?? false,
            numbers?.Version,
            target);
    }

    /// <summary>
    /// The days of <c>[firstDay, toExclusive)</c> an open meal plan of theirs covers (L112), each with its daily log's numbers as
    /// the meal plan's day reads them, or none while nothing is logged there yet; and the days whose daily log holds a choice
    /// or an extra food not reversed (NUT-018's logged day).
    /// </summary>
    private async Task<FoodLogMealPlanDays> FoodLogMealPlanDaysAsync(
        Guid clientProfileId,
        DateOnly firstDay,
        DateOnly toExclusive,
        CancellationToken cancellationToken)
    {
        var days = await (from planDay in dbContext.ClientNutritionPlanDays.AsNoTracking()
                          join plan in dbContext.ClientNutritionPlans.AsNoTracking()
                              on new { planDay.TenantId, Id = planDay.ClientNutritionPlanId } equals new { plan.TenantId, plan.Id }
                          where plan.ClientProfileId == clientProfileId && plan.Status == ClientNutritionPlanStatus.Active &&
                                planDay.Date >= firstDay && planDay.Date < toExclusive && planDay.Date < plan.EndDateExclusive
                          select new { planDay.Id, planDay.Date })
            .ToListAsync(cancellationToken);
        if (days.Count == 0)
        {
            return new FoodLogMealPlanDays([], []);
        }

        var dayIds = days.Select(item => item.Id).ToArray();
        var logs = await dbContext.DailyNutritionLogs.AsNoTracking()
            .Where(log => log.ClientProfileId == clientProfileId && dayIds.Contains(log.ClientNutritionPlanDayId))
            .Include(log => log.Entries).Include(log => log.CustomFoods).Include(log => log.CustomFoodReversals)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        var numbers = days.DistinctBy(item => item.Date).ToDictionary(item => item.Date, _ => (FoodLogMealPlanNumbers?)null);
        HashSet<DateOnly> logged = [];
        foreach (var log in logs)
        {
            numbers[log.Date] = new FoodLogMealPlanNumbers(log.SelectedCalories, log.SelectedProteinGrams, log.SelectedCarbohydrateGrams, log.SelectedFatGrams);
            if (log.Entries.Count > 0 || log.CustomFoods.Any(food => log.CustomFoodReversals.All(reversal => reversal.CustomFoodId != food.Id)))
            {
                logged.Add(log.Date);
            }
        }

        return new FoodLogMealPlanDays(numbers, logged);
    }

    /// <summary>
    /// Runs one write of the calorie log: one trainee's writes one at a time under a lock of their own, the key read under
    /// it. The same key with the same command answers the first result, the day as it now reads; the key with another
    /// command, or one another trainee spent, is refused with nothing of theirs shown.
    /// </summary>
    private async Task<FoodLogResult> WriteFoodLogAsync(
        FoodLogCaller caller,
        Guid idempotencyKey,
        string fingerprint,
        Func<CancellationToken, Task<FoodLogWrite>> write,
        CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        FoodLogWrite outcome;
        try
        {
            outcome = await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                await dbContext.Database.ExecuteSqlAsync(
                    $"SELECT pg_advisory_xact_lock({FoodLogLockKey(tenantId, caller.ProfileId)}) /* food-log */",
                    cancellationToken);
                var spent = await dbContext.FoodLogCommands.AsNoTracking()
                    .Where(command => command.IdempotencyKey == idempotencyKey)
                    .Select(command => new { command.Fingerprint, command.FoodLogEntryId })
                    .SingleOrDefaultAsync(cancellationToken);
                if (spent is not null)
                {
                    var replay = spent.Fingerprint == fingerprint
                        ? FoodLogWrite.Done(await dbContext.FoodLogEntries.AsNoTracking()
                            .Where(entry => entry.Id == spent.FoodLogEntryId)
                            .Select(entry => entry.Date)
                            .SingleAsync(cancellationToken))
                        : FoodLogWrite.Refused(FoodLogKeyReused());
                    await transaction.RollbackAsync(cancellationToken);
                    return replay;
                }

                var result = await write(cancellationToken);
                if (result.Refusal is not null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return result;
                }

                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return result;
            });
        }
        catch (DbUpdateException exception) when (IsFoodLogViolation(exception, DatabaseConstraintNames.OneEndPerFoodLogEntry, DatabaseConstraintNames.OneCorrectionPerFoodLogEntry))
        {
            return FoodLogEntryChanged();
        }
        catch (DbUpdateException exception) when (IsFoodLogViolation(exception, DatabaseConstraintNames.OneFoodLogCommandPerKey))
        {
            // Another trainee's write under the same key won the race: their lock is not this one.
            return FoodLogKeyReused();
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }

        return outcome.Refusal ?? FoodLogDay(await ReadFoodLogDayAsync(caller, outcome.Date, cancellationToken));
    }

    /// <summary>An item ready to keep: typed (macros on Pro and Max only), or worked out from the house's current version.</summary>
    private async Task<(FoodLogResult? Refusal, FoodLogItem? Item)> FoodLogItemAsync(FoodLogCaller caller, FoodLogInput input, CancellationToken cancellationToken)
    {
        if (!input.FromList)
        {
            return caller.Detail == FoodLogDetail.Calories && input.HasMacros
                ? (FoodLogConflict("food_log_macros_need_pro", $"Protein, carbs and fat come with {HouseTierNames.Pro}."), null)
                : (null, FoodLogRule.Typed(input));
        }

        var found = await (from version in dbContext.FoodItemVersions.AsNoTracking()
                           join food in dbContext.FoodItems.AsNoTracking()
                               on new { version.TenantId, Id = version.FoodItemId } equals new { food.TenantId, food.Id }
                           where version.Id == input.FoodItemVersionId
                           select new { food.Name, food.CurrentRevision, food.ArchivedAtUtc, Version = version })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return (FoodLogNotFound(), null);
        }

        // Only a food's current version is taken: an older one, or one archived since, was read before it changed.
        if (found.Version.Revision != found.CurrentRevision || found.ArchivedAtUtc is not null)
        {
            return (FoodLogConflict("food_changed", "This food was updated. Search for it again."), null);
        }

        try
        {
            return (null, FoodLogRule.FromList(input, found.Name, found.Version));
        }
        catch (FoodLogInputException exception)
        {
            return (FoodLogInvalid(exception.Field, exception.Message), null);
        }
    }

    /// <summary>Why a day takes no new item: its open meal plan covers it while Nutrition is allowed (L112), or it holds 50.</summary>
    private async Task<FoodLogResult?> FoodLogDayRefusalAsync(FoodLogCaller caller, DateOnly day, CancellationToken cancellationToken)
    {
        if (caller.NutritionAllowed && await (from planDay in dbContext.ClientNutritionPlanDays.AsNoTracking()
                                              join plan in dbContext.ClientNutritionPlans.AsNoTracking()
                                                  on new { planDay.TenantId, Id = planDay.ClientNutritionPlanId } equals new { plan.TenantId, plan.Id }
                                              where plan.ClientProfileId == caller.ProfileId && plan.Status == ClientNutritionPlanStatus.Active && planDay.Date == day &&
                                                    planDay.Date < plan.EndDateExclusive
                                              select planDay.Id).AnyAsync(cancellationToken))
        {
            return FoodLogConflict("food_log_meal_plan_day", "Your meal plan covers this day. Log it there.");
        }

        // Removed and corrected items count, as an extra food's day counts its reversed ones (NUT-012).
        var kept = await dbContext.FoodLogEntries.CountAsync(entry => entry.ClientProfileId == caller.ProfileId && entry.Date == day, cancellationToken);
        return kept >= FoodLogRule.ItemsPerDay
            ? FoodLogConflict("food_log_day_full", $"A day holds {FoodLogRule.ItemsPerDay} items.")
            : null;
    }

    /// <summary>The caller's own item that still counts: 404 for anyone else's or none, 409 once a removal or correction ended it.</summary>
    private async Task<(FoodLogResult? Refusal, FoodLogEntry? Entry)> LiveFoodLogEntryAsync(FoodLogCaller caller, Guid entryId, CancellationToken cancellationToken)
    {
        var entry = await dbContext.FoodLogEntries.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == entryId && item.ClientProfileId == caller.ProfileId, cancellationToken);
        if (entry is null)
        {
            return (FoodLogNotFound(), null);
        }

        return await dbContext.FoodLogEntryRemovals.AnyAsync(removal => removal.FoodLogEntryId == entryId, cancellationToken)
            ? (FoodLogEntryChanged(), null)
            : (null, entry);
    }

    private static bool TryFoodLogInput(Guid idempotencyKey, Func<FoodLogInput> normalize, out FoodLogInput? input, out FoodLogResult? invalid)
    {
        input = null;
        invalid = null;
        if (idempotencyKey == Guid.Empty)
        {
            invalid = FoodLogInvalid("idempotencyKey", "A non-empty idempotency key is required.");
            return false;
        }

        try
        {
            input = normalize();
            return true;
        }
        catch (FoodLogInputException exception)
        {
            invalid = FoodLogInvalid(exception.Field, exception.Message);
            return false;
        }
    }

    private static long FoodLogLockKey(Guid tenantId, Guid clientProfileId) =>
        BitConverter.ToInt64(tenantId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(tenantId.ToByteArray(), 8)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 8)
        ^ FoodLogLockNamespace;

    private static bool IsFoodLogViolation(DbUpdateException exception, params string[] constraints) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } postgres &&
        constraints.Contains(postgres.ConstraintName);

    private static FoodLogResult FoodLogDay(FoodLogDayView day) => new(NutritionCommandStatus.Success, Day: day);

    private static FoodLogResult FoodLogNotFound() => new(NutritionCommandStatus.NotFound);

    private static FoodLogResult FoodLogInvalid(string field, string message) =>
        new(NutritionCommandStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static FoodLogResult FoodLogConflict(string code, string message) =>
        new(NutritionCommandStatus.Conflict, Code: code, Message: message);

    private static FoodLogResult FoodLogEntryChanged() =>
        FoodLogConflict("food_log_entry_changed", "This item changed in another tab. Reload your day.");

    private static FoodLogResult FoodLogKeyReused() =>
        FoodLogConflict("idempotency_key_reused", "That clashes with an earlier request. Reload the page to see what was saved.");

    /// <param name="FirstDay">The house day the trainee's record began, the first a food may be logged on.</param>
    /// <param name="Tier">The house tier granting today: Pro and Max hold the app's numbers too (NUT-017).</param>
    private sealed record FoodLogCaller(Guid ProfileId, FoodLogDetail Detail, bool NutritionAllowed, WorkspaceCalendar Calendar, DateOnly FirstDay, HouseTier Tier);

    /// <param name="Numbers">Each covered day, with its daily log's numbers or none.</param>
    /// <param name="Logged">The covered days whose daily log holds a choice or an extra food not reversed.</param>
    private sealed record FoodLogMealPlanDays(Dictionary<DateOnly, FoodLogMealPlanNumbers?> Numbers, HashSet<DateOnly> Logged);

    private sealed record FoodLogWrite(DateOnly Date, FoodLogResult? Refusal)
    {
        public static FoodLogWrite Done(DateOnly date) => new(date, null);

        public static FoodLogWrite Refused(FoodLogResult refusal) => new(default, refusal);
    }
}
