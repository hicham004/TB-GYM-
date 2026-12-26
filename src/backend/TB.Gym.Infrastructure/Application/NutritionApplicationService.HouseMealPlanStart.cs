using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A trainee starts a meal plan of the house's shelf as their own copy (NUT-021, MP4c), as a coach's assign makes one
/// (NUT-006) with MP4's decisions 3 to 6: the version's own daily target is the day's, no calculation is made up for it,
/// it runs from the house's today until their access to Nutrition ends, 84 days at most, the version's days repeating, and
/// the guards of their own numbers hold (NUT-017). Composed here because the house's mark, the tier read, the trainee's own
/// numbers, the staff's listings and the client's plans meet nowhere else. Nothing here is logged: which plan a trainee
/// started, and their target beside it, are about their health.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    /// <summary>The reason the Started event of a trainee's own plan gives (SYS-003).</summary>
    private const string TraineeStartedMealPlanReason = "Started by the trainee from the house's meal plans.";

    public async Task<NutritionCommandResult> StartOwnHouseMealPlanAsync(
        Guid listingId,
        StartHouseMealPlanRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new NutritionCommandResult(refusal.Status);
        }

        // The listing as the plan's page reads it (NUT-021): withdrawn, off the shelf or another space's is not found.
        if (await ShelfListingAsync(listingId, cancellationToken) is null)
        {
            return NotFound();
        }

        if (!caller!.NutritionAllowed)
        {
            return MealPlansNeedPro();
        }

        var tenantId = tenantContext.TenantId;
        var trainee = caller;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                // Two starts of one trainee queue on their profile row, as a program's Start does: the plan that runs, the
                // days and the new plan are all read and written under it.
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {trainee.ProfileId} FOR UPDATE /* house-meal-plan-start */""",
                    cancellationToken);
                var (result, started) = await StartHouseMealPlanUnderLockAsync(trainee, listingId, request, cancellationToken);
                if (started)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return result;
            });
        }
        catch (ArgumentException exception)
        {
            // As a coach's assign answers a version it cannot copy (a day with no meal).
            return Invalid("plan", exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.ExclusionViolation,
            ConstraintName: DatabaseConstraintNames.OneClientNutritionPlanPerDay,
        })
        {
            // A coach's assign took these days while this start was written: an assign takes no lock of the trainee's.
            return Conflict(HouseMealPlanRules.RunningCode, "Another meal plan of yours holds these days. Read your meal plans again.");
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }
    }

    /// <summary>Start's checks in NUT-021's order and its writes, under the trainee's row lock; true once a plan was written.</summary>
    private async Task<(NutritionCommandResult Result, bool Started)> StartHouseMealPlanUnderLockAsync(
        FoodLogCaller trainee,
        Guid listingId,
        StartHouseMealPlanRequest request,
        CancellationToken cancellationToken)
    {
        var today = trainee.Calendar.Today;

        // Read again under the lock: a withdrawal or a newer version published while this waited is what stands now.
        if (await ShelfListingAsync(listingId, cancellationToken) is not { } shown)
        {
            return (NotFound(), false);
        }

        var (listing, version) = shown;
        var running = await (from plan in dbContext.ClientNutritionPlans.AsNoTracking()
                             join planVersion in dbContext.MealPlanTemplateVersions.AsNoTracking()
                                 on new { plan.TenantId, Id = plan.SourceMealPlanTemplateVersionId } equals new { planVersion.TenantId, planVersion.Id }
                             where plan.ClientProfileId == trainee.ProfileId && plan.Status == ClientNutritionPlanStatus.Active &&
                                   plan.StartDate <= today && today < plan.EndDateExclusive
                             select new { Plan = plan, planVersion.MealPlanTemplateId })
            .FirstOrDefaultAsync(cancellationToken);

        // A retry: the plan this listing started still runs, and is the answer again.
        if (running is not null && running.Plan.IsPickedByClient && running.MealPlanTemplateId == listing.MealPlanTemplateId)
        {
            return (StartedResult(running.Plan, listing.Id, await MealPlanNameAsync(running.Plan.SourceMealPlanTemplateVersionId, cancellationToken)), false);
        }

        // Nutrition read again under the lock, with the enrollment that grants it today and the day that access ends.
        var access = await GetNutritionAccessAsync(trainee.ProfileId, cancellationToken);
        if (!access.IsAllowed || access.EnrollmentId is not { } enrollmentId || access.AccessibleUntilExclusive is not { } accessEnds)
        {
            return (MealPlansNeedPro(), false);
        }

        if (await OwnNumbersPreferenceAsync(trainee.ProfileId, cancellationToken) is { NumbersOff: true })
        {
            return (Conflict("numbers_off", NumbersOffMessage), false);
        }

        // The numbers the shelf measures from (NUT-017): only Pro and Max hold them, and a number of one's own sits over a
        // worked-out target, whose floor is the one that counts.
        var (inForce, workedOut) = HoldsNumbers(trainee.Tier)
            ? await OwnTargetInForceAsync(trainee.ProfileId, today, cancellationToken)
            : (null, null);
        if (inForce is null || workedOut is null)
        {
            return (Conflict("target_needed", "Work out your numbers first."), false);
        }

        if (HouseMealPlanRules.IsUnderFloor(version.TargetCalories, workedOut.FloorCalories))
        {
            return (Conflict(HouseMealPlanRules.UnderFloorCode, SelfServeTarget.AsLowAsItGoes), false);
        }

        if (running is not null)
        {
            var lastDay = HouseMealPlanRules.Day(running.Plan.EndDateExclusive.AddDays(-1));
            return (Conflict(
                HouseMealPlanRules.RunningCode,
                running.Plan.IsPickedByClient
                    ? $"\"{await MealPlanNameAsync(running.Plan.SourceMealPlanTemplateVersionId, cancellationToken)}\" runs until {lastDay}. Stop it first."
                    : $"Your coach's meal plan runs until {lastDay}."), false);
        }

        // A later plan of theirs keeps its days (MP4, decision 6): the pick ends the day before it.
        var nextPlanStarts = await dbContext.ClientNutritionPlans.AsNoTracking()
            .Where(plan => plan.ClientProfileId == trainee.ProfileId && plan.Status == ClientNutritionPlanStatus.Active && plan.StartDate > today)
            .MinAsync(plan => (DateOnly?)plan.StartDate, cancellationToken);
        var endExclusive = HouseMealPlanRules.PickEndExclusive(today, accessEnds, nextPlanStarts);
        var coverage = await EvaluateCoverageAsync(trainee.ProfileId, enrollmentId, today, endExclusive, cancellationToken);
        if (!coverage.Found || !coverage.Decision.IsAuthorized)
        {
            return (MealPlansNeedPro(), false);
        }

        var template = await dbContext.MealPlanTemplateVersions.AsNoTracking()
            .Include(item => item.Slots).ThenInclude(item => item.Choices)
            .AsSplitQuery()
            .SingleAsync(item => item.Id == version.Id, cancellationToken);
        var copy = await ClientPlanCopyAsync(template, trainee.ProfileId, cancellationToken);
        if (copy.Conflicts.Length > 0 && !request.AcknowledgeAllergenWarnings)
        {
            return (AllergenReviewRequired(), false);
        }

        // The version's own daily target and notes go with the copy (NUT-019, NUT-021): no calculation is made up for it.
        var started = ClientNutritionPlan.Pick(
            tenantContext.TenantId,
            trainee.ProfileId,
            enrollmentId,
            template.Id,
            new MealPlanDailyTarget(template.TargetCalories, template.TargetProteinGrams, template.TargetCarbohydrateGrams, template.TargetFatGrams),
            template.DayCount,
            today,
            endExclusive,
            copy.Slots,
            copy.Recipes,
            coverage.Authorization!,
            template.Notes);
        dbContext.ClientNutritionPlans.Add(started);
        dbContext.NutritionPlanLifecycleEvents.Add(NutritionPlanLifecycleEvent.Record(
            tenantContext.TenantId,
            started.Id,
            NutritionPlanLifecycleEventType.Started,
            null,
            started.Status,
            TraineeStartedMealPlanReason,
            RequireUserId(),
            clock.UtcNow));
        RecordAllergenConflicts(trainee.ProfileId, started.Id, copy);
        await dbContext.SaveChangesAsync(cancellationToken);
        return (StartedResult(started, listing.Id, await MealPlanNameAsync(template.Id, cancellationToken)), true);
    }

    /// <summary>
    /// A listing on the trainees' shelf (NUT-021) and the version it shows: offered, its plan's newest published version
    /// holding all four daily targets; none for anything else, another space's included.
    /// </summary>
    private async Task<(HouseMealPlanListing Listing, PublishedMealPlanVersion Version)?> ShelfListingAsync(
        Guid listingId,
        CancellationToken cancellationToken)
    {
        var listing = await dbContext.HouseMealPlanListings.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == listingId && item.IsOffered, cancellationToken);
        if (listing is null)
        {
            return null;
        }

        var versions = await NewestPublishedMealPlanVersionsAsync([listing.MealPlanTemplateId], cancellationToken);
        return versions.TryGetValue(listing.MealPlanTemplateId, out var version) && version.HasEveryTarget
            ? (listing, version)
            : null;
    }

    private static NutritionCommandResult StartedResult(ClientNutritionPlan plan, Guid listingId, string planName) =>
        new(
            NutritionCommandStatus.Success,
            HouseMealPlanStarted: new HouseMealPlanStartedView(
                plan.Id,
                listingId,
                planName,
                plan.StartDate,
                plan.EndDateExclusive,
                plan.TargetCalories!.Value,
                plan.TargetProteinGrams!.Value,
                plan.TargetCarbohydrateGrams!.Value,
                plan.TargetFatGrams!.Value,
                plan.Version));

    /// <summary>Start's refusal while Nutrition is not allowed, worded as a program's Start names Pro (NUT-021).</summary>
    private static NutritionCommandResult MealPlansNeedPro() =>
        Conflict(HouseMealPlanRules.NeedsProCode, $"Meal plans come with {HouseTierNames.Pro}.");
}
