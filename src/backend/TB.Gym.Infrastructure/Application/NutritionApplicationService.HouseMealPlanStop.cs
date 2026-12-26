using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Nutrition;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A trainee stops the meal plan they picked (NUT-021, MP4d), and their coach ends a pick the same way: the plan keeps every
/// day up to its last daily log, today at the earliest, and its end moves there, so the client plans' exclusion constraint
/// frees the rest for the next Start or a coach's assign. Every day stays written as history, and an Ended event says who
/// ended it and when. Composed here because the trainee's lock, their plans, their logs and the house's shelf meet nowhere
/// else. Nothing here is logged: which plan a trainee stopped is about their health.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    /// <summary>The reason a trainee's Stop gives its Ended event (SYS-003), as a program's Stop words its own.</summary>
    private const string TraineeStoppedMealPlanReason = "Stopped by the trainee.";

    public async Task<NutritionCommandResult> StopOwnHouseMealPlanAsync(StopHouseMealPlanRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new NutritionCommandResult(refusal.Status);
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller!;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                // Start's lock (NUT-021): a Stop and a Start of one trainee queue, and a daily log of theirs waits for it too
                // (the log trigger), so the logs read here are all the logs there are.
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {trainee.ProfileId} FOR UPDATE /* house-meal-plan-stop */""",
                    cancellationToken);
                var (result, stopped) = await StopHouseMealPlanUnderLockAsync(trainee, request, cancellationToken);
                if (stopped)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return result;
            });
        }
        catch (Exception exception) when (exception is DbUpdateConcurrencyException || IsPickEndRefused(exception))
        {
            return OwnMealPlanChanged();
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }
    }

    /// <summary>Stop's checks and write in NUT-021's order, under the trainee's row lock; true once a plan was ended.</summary>
    private async Task<(NutritionCommandResult Result, bool Stopped)> StopHouseMealPlanUnderLockAsync(
        FoodLogCaller trainee,
        StopHouseMealPlanRequest request,
        CancellationToken cancellationToken)
    {
        var today = trainee.Calendar.Today;
        var own = await OwnMealPlansTodayAsync(trainee.ProfileId, today, cancellationToken);
        if (own.Running is not { } running)
        {
            // What a stop already ended answers again, whatever version comes, from the day it frees; nothing else is theirs to stop.
            var ended = await EndedLastAsync(trainee.ProfileId, own.Horizon, cancellationToken);
            return ended is { Stopped: true, PickedByClient: true } && ended.EndDateExclusive >= today
                ? (Stopped(ended.PlanId, ended.PlanName, ended.StartDate, ended.EndDateExclusive), false)
                : (NotFound(), false);
        }

        if (!running.Picked)
        {
            return (Conflict(HouseMealPlanRules.FromCoachCode, "Your coach gave you this plan. Ask them to change it."), false);
        }

        if (request.Version != running.Version)
        {
            return (OwnMealPlanChanged(), false);
        }

        var tracked = await dbContext.ClientNutritionPlans.SingleAsync(item => item.Id == running.Id, cancellationToken);
        await EndPickAsync(tracked, today, TraineeStoppedMealPlanReason, cancellationToken);
        return (Stopped(
            tracked.Id,
            await MealPlanNameAsync(tracked.SourceMealPlanTemplateVersionId, cancellationToken),
            tracked.StartDate,
            EndedFrom(tracked)), true);
    }

    /// <summary>
    /// A coach's Stop of a plan their client picked (NUT-021, MP4d): ended as the trainee's own Stop ends it, under the
    /// trainee's row lock, with the coach's reason. A pick already stopped is refused as a stopped plan is, and one that has
    /// run out has nothing left to end.
    /// </summary>
    private async Task<NutritionCommandResult> CancelPickAsync(
        Guid clientProfileId,
        Guid planId,
        CancelNutritionPlanRequest request,
        CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        var today = await GetTenantTodayAsync(cancellationToken);
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {clientProfileId} FOR UPDATE /* house-meal-plan-end */""",
                    cancellationToken);
                var plan = await dbContext.ClientNutritionPlans.SingleOrDefaultAsync(
                    item => item.Id == planId && item.ClientProfileId == clientProfileId,
                    cancellationToken);
                if (plan is null)
                {
                    return NotFound();
                }

                if (plan.Status == ClientNutritionPlanStatus.Cancelled || await PickStoppedAsync(plan.Id, cancellationToken))
                {
                    return Conflict("nutrition_plan_already_cancelled", "This meal plan was already stopped.");
                }

                if (plan.Version != request.Version)
                {
                    return Conflict("nutrition_plan_conflict", "The nutrition plan changed before it was cancelled.");
                }

                if (plan.EndDateExclusive <= today)
                {
                    return Conflict("nutrition_plan_ended", "This meal plan has ended, so there is nothing to stop.");
                }

                await EndPickAsync(plan, today, request.Reason, cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                // Read back as the plan list reads it, so the answer and the list say the same (NCM-1).
                return new NutritionCommandResult(
                    NutritionCommandStatus.Success,
                    ClientPlan: (await PlanSummariesAsync(clientProfileId, planId, cancellationToken)).Single());
            });
        }
        catch (ArgumentException exception)
        {
            return Invalid("reason", exception.PersonMessage());
        }
        catch (Exception exception) when (exception is DbUpdateConcurrencyException || IsPickEndRefused(exception))
        {
            return Conflict("nutrition_plan_conflict", "The nutrition plan changed before it was cancelled.");
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }
    }

    /// <summary>
    /// Ends a pick (NUT-021) under the trainee's row lock: from the day after its last daily log, today at the earliest, so
    /// no logged day leaves it, with an Ended event saying who ended it, when and why. Saved, not committed.
    /// </summary>
    private async Task EndPickAsync(ClientNutritionPlan tracked, DateOnly today, string reason, CancellationToken cancellationToken)
    {
        var lastLogged = await dbContext.DailyNutritionLogs.AsNoTracking()
            .Where(log => log.ClientNutritionPlanId == tracked.Id)
            .MaxAsync(log => (DateOnly?)log.Date, cancellationToken);
        var previous = tracked.Status;
        tracked.EndPickFrom(HouseMealPlanRules.FirstFreeDay(today, lastLogged));
        dbContext.NutritionPlanLifecycleEvents.Add(NutritionPlanLifecycleEvent.Record(
            tenantContext.TenantId,
            tracked.Id,
            NutritionPlanLifecycleEventType.Ended,
            previous,
            tracked.Status,
            reason,
            RequireUserId(),
            clock.UtcNow));
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// The first day a Stop of the running pick would free (NUT-021, MP4f), as <see cref="EndPickAsync"/> and
    /// <see cref="ClientNutritionPlan.EndPickFrom"/> would end it now: the day after its last daily log, today at the earliest,
    /// never before its first day (a pick that would keep none is withdrawn whole) nor past its own end. Null for a coach's
    /// plan, which only the coach ends. Read without the trainee's lock: Stop itself decides under it.
    /// </summary>
    private async Task<DateOnly?> StopsFromAsync(OwnMealPlan plan, DateOnly today, CancellationToken cancellationToken)
    {
        if (!plan.Picked || plan.Stopped)
        {
            return null;
        }

        var lastLogged = await dbContext.DailyNutritionLogs.AsNoTracking()
            .Where(log => log.ClientNutritionPlanId == plan.Id)
            .MaxAsync(log => (DateOnly?)log.Date, cancellationToken);
        var free = HouseMealPlanRules.FirstFreeDay(today, lastLogged);
        return free <= plan.StartDate ? plan.StartDate : free >= plan.EndDateExclusive ? plan.EndDateExclusive : free;
    }

    /// <summary>Whether a stop already ended this plan (an Ended event, NUT-021).</summary>
    private Task<bool> PickStoppedAsync(Guid planId, CancellationToken cancellationToken) =>
        dbContext.NutritionPlanLifecycleEvents.AsNoTracking()
            .AnyAsync(item => item.ClientNutritionPlanId == planId && item.EventType == NutritionPlanLifecycleEventType.Ended, cancellationToken);

    /// <summary>
    /// Where a trainee's meal plans stand today (NUT-021, MP4d), read by walking their active plans from today: a plan a stop
    /// already ended hands on to the day after its last. The first plan met that no stop ended runs; with none, the first day
    /// no plan holds is the day a Start takes. The day the walk stopped at is the horizon the plan that ended last is read by.
    /// </summary>
    private async Task<OwnMealPlansToday> OwnMealPlansTodayAsync(Guid clientProfileId, DateOnly today, CancellationToken cancellationToken)
    {
        var plans = await (from plan in dbContext.ClientNutritionPlans.AsNoTracking()
                           join version in dbContext.MealPlanTemplateVersions.AsNoTracking()
                               on new { plan.TenantId, Id = plan.SourceMealPlanTemplateVersionId } equals new { version.TenantId, version.Id }
                           where plan.ClientProfileId == clientProfileId && plan.Status == ClientNutritionPlanStatus.Active &&
                                 plan.EndDateExclusive > today
                           orderby plan.StartDate
                           select new OwnMealPlan(
                               plan.Id,
                               plan.SourceMealPlanTemplateVersionId,
                               version.MealPlanTemplateId,
                               plan.StartDate,
                               plan.EndDateExclusive,
                               plan.NutritionCalculationSnapshotId == null,
                               dbContext.NutritionPlanLifecycleEvents.Any(item =>
                                   item.ClientNutritionPlanId == plan.Id && item.EventType == NutritionPlanLifecycleEventType.Ended),
                               plan.Version))
            .ToListAsync(cancellationToken);
        var day = today;
        foreach (var plan in plans)
        {
            // Plans never overlap, so the next one holds the day exactly when it starts on or before it.
            if (plan.StartDate > day)
            {
                break;
            }

            if (!plan.Stopped)
            {
                return new OwnMealPlansToday(plan, null, plan.StartDate);
            }

            day = plan.EndDateExclusive;
        }

        return new OwnMealPlansToday(null, day, day);
    }

    /// <summary>The plan that runs as the shelf names it (NUT-021, MP4d), with its listing while the house still offers it.</summary>
    private async Task<HouseMealPlanOwnPlanView> OwnPlanViewAsync(OwnMealPlan plan, CancellationToken cancellationToken)
    {
        var listings = await ShelfListingIdsAsync([plan.MealPlanTemplateId], cancellationToken);
        return new HouseMealPlanOwnPlanView(
            plan.Id,
            await MealPlanNameAsync(plan.SourceVersionId, cancellationToken),
            plan.StartDate,
            plan.EndDateExclusive,
            plan.Picked,
            listings.TryGetValue(plan.MealPlanTemplateId, out var listingId) ? listingId : null,
            plan.Stopped,
            plan.Version);
    }

    /// <summary>
    /// The trainee's plan that ended last by <paramref name="horizon"/> (NUT-021, MP4d): of their active plans whose days end
    /// by then (run out, or ended by a stop) and their picks a stop withdrew whole, the one whose days end latest, the newer
    /// of two. A pick withdrawn whole held no day, so its days end on its first.
    /// </summary>
    private async Task<HouseMealPlanOwnPlanView?> EndedLastAsync(Guid clientProfileId, DateOnly horizon, CancellationToken cancellationToken)
    {
        var row = await (from plan in dbContext.ClientNutritionPlans.AsNoTracking()
                         join version in dbContext.MealPlanTemplateVersions.AsNoTracking()
                             on new { plan.TenantId, Id = plan.SourceMealPlanTemplateVersionId } equals new { version.TenantId, version.Id }
                         join template in dbContext.MealPlanTemplates.AsNoTracking()
                             on new { version.TenantId, Id = version.MealPlanTemplateId } equals new { template.TenantId, template.Id }
                         let stopped = dbContext.NutritionPlanLifecycleEvents.Any(item =>
                             item.ClientNutritionPlanId == plan.Id && item.EventType == NutritionPlanLifecycleEventType.Ended)
                         let daysEnd = plan.Status == ClientNutritionPlanStatus.Cancelled ? plan.StartDate : plan.EndDateExclusive
                         where plan.ClientProfileId == clientProfileId &&
                               ((plan.Status == ClientNutritionPlanStatus.Active && plan.EndDateExclusive <= horizon) ||
                                (plan.Status == ClientNutritionPlanStatus.Cancelled && stopped && plan.StartDate <= horizon))
                         orderby daysEnd descending, plan.CreatedAtUtc descending
                         select new
                         {
                             PlanId = plan.Id,
                             version.MealPlanTemplateId,
                             template.Name,
                             plan.StartDate,
                             DaysEnd = daysEnd,
                             Picked = plan.NutritionCalculationSnapshotId == null,
                             Stopped = stopped,
                             plan.Version,
                         })
            .FirstOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var listings = await ShelfListingIdsAsync([row.MealPlanTemplateId], cancellationToken);
        return new HouseMealPlanOwnPlanView(
            row.PlanId,
            row.Name,
            row.StartDate,
            row.DaysEnd,
            row.Picked,
            listings.TryGetValue(row.MealPlanTemplateId, out var listingId) ? listingId : null,
            row.Stopped,
            row.Version);
    }

    /// <summary>
    /// The listing on the trainees' shelf of each plan named, as the shelf shows it (NUT-021): offered, and its plan's newest
    /// published version holding all four daily targets.
    /// </summary>
    private async Task<Dictionary<Guid, Guid>> ShelfListingIdsAsync(Guid[] mealPlanTemplateIds, CancellationToken cancellationToken)
    {
        var listings = await dbContext.HouseMealPlanListings.AsNoTracking()
            .Where(item => item.IsOffered && mealPlanTemplateIds.Contains(item.MealPlanTemplateId))
            .ToListAsync(cancellationToken);
        if (listings.Count == 0)
        {
            return [];
        }

        var versions = await NewestPublishedMealPlanVersionsAsync([.. listings.Select(item => item.MealPlanTemplateId)], cancellationToken);
        return listings
            .Where(item => versions.TryGetValue(item.MealPlanTemplateId, out var version) && version.HasEveryTarget)
            .ToDictionary(item => item.MealPlanTemplateId, item => item.Id);
    }

    /// <summary>The first day a plan no longer holds: the day after its last, or its first when a stop withdrew it whole.</summary>
    private static DateOnly EndedFrom(ClientNutritionPlan plan) =>
        plan.Status == ClientNutritionPlanStatus.Cancelled ? plan.StartDate : plan.EndDateExclusive;

    /// <summary>The database refused an end before a day a daily log names: a log came in while the stop was read.</summary>
    private static bool IsPickEndRefused(Exception exception) =>
        exception is DbUpdateException
        {
            InnerException: PostgresException
            {
                SqlState: PostgresErrorCodes.CheckViolation,
                ConstraintName: DatabaseConstraintNames.ClientNutritionPlanKeepsLoggedDays,
            },
        };

    private static NutritionCommandResult Stopped(Guid planId, string planName, DateOnly startDate, DateOnly endedFrom) =>
        new(NutritionCommandStatus.Success, HouseMealPlanStopped: new HouseMealPlanStoppedView(planId, planName, startDate, endedFrom));

    private static NutritionCommandResult OwnMealPlanChanged() =>
        Conflict("concurrency_conflict", "Your meal plan changed. Read your meal plans again.");

    /// <summary>A plan of the trainee's that has not ended by today (NUT-021): whether they picked it and whether a stop ended it.</summary>
    private sealed record OwnMealPlan(
        Guid Id,
        Guid SourceVersionId,
        Guid MealPlanTemplateId,
        DateOnly StartDate,
        DateOnly EndDateExclusive,
        bool Picked,
        bool Stopped,
        uint Version);

    /// <param name="Running">The plan that runs: today's, or the one following a plan a stop already ended.</param>
    /// <param name="StartsOn">The day a Start takes while no plan runs; null while one runs.</param>
    /// <param name="Horizon">The day the walk stopped at.</param>
    private sealed record OwnMealPlansToday(OwnMealPlan? Running, DateOnly? StartsOn, DateOnly Horizon);
}
