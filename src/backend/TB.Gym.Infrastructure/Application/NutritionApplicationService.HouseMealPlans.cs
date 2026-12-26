using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's meal plans for its trainees (NUT-020, MP4a): its Owner and Coaches offer a published plan whose newest
/// published version has all four daily targets, with a line on whom it suits and an optional order, change the offer
/// and withdraw it, each change under the listing's version. Every route answers 404 outside the house; whether the
/// space is the house is read here, as Training's listing reads it. Whom a plan suits is the staff's text: it stays out
/// of logs and exception messages.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    private const string HouseMealPlanNotPublishedCode = "meal_plan_not_published";

    public async Task<IReadOnlyList<HouseMealPlanListingView>?> ListHouseMealPlansAsync(CancellationToken cancellationToken)
    {
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return null;
        }

        var listings = await dbContext.HouseMealPlanListings.AsNoTracking().ToListAsync(cancellationToken);
        return await HouseMealPlanViewsAsync(listings, cancellationToken);
    }

    public async Task<NutritionCommandResult> OfferHouseMealPlanAsync(
        Guid mealPlanTemplateId,
        OfferHouseMealPlanRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken) ||
            !await dbContext.MealPlanTemplates.AsNoTracking().AnyAsync(item => item.Id == mealPlanTemplateId, cancellationToken))
        {
            return NotFound();
        }

        var (terms, problems) = HouseMealPlanRules.Terms(request.Suits, request.ShelfOrder);
        if (terms is null)
        {
            return new NutritionCommandResult(
                NutritionCommandStatus.Invalid,
                Errors: problems.ToDictionary(item => item.Key, item => new[] { item.Value }, StringComparer.Ordinal));
        }

        var versions = await NewestPublishedMealPlanVersionsAsync([mealPlanTemplateId], cancellationToken);
        if (!versions.TryGetValue(mealPlanTemplateId, out var version))
        {
            return Conflict(HouseMealPlanNotPublishedCode, "Publish this meal plan before offering it to trainees.");
        }

        if (!version.HasEveryTarget)
        {
            return Conflict(
                HouseMealPlanRules.TargetsNeededCode,
                "Set this plan's daily calories, protein, carbs and fat, and publish it, before offering it to trainees.");
        }

        var listing = await dbContext.HouseMealPlanListings
            .SingleOrDefaultAsync(item => item.MealPlanTemplateId == mealPlanTemplateId, cancellationToken);
        if (listing is null)
        {
            if (request.Version is > 0)
            {
                return HouseMealPlanChanged();
            }

            listing = HouseMealPlanListing.Offer(tenantContext.TenantId, mealPlanTemplateId, terms);
            dbContext.HouseMealPlanListings.Add(listing);
        }
        else
        {
            // A change names the listing as it was read, so two staff editing at once cannot both win.
            if (request.Version is not { } read || read != listing.Version)
            {
                return HouseMealPlanChanged();
            }

            dbContext.Entry(listing).Property(item => item.Version).OriginalValue = read;
            listing.Change(terms);
        }

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return HouseMealPlanChanged();
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Another member of staff offered the same plan in the same moment.
            return HouseMealPlanChanged();
        }

        return new NutritionCommandResult(
            NutritionCommandStatus.Success,
            HouseMealPlan: (await HouseMealPlanViewsAsync([listing], cancellationToken))[0]);
    }

    public async Task<NutritionCommandResult> WithdrawHouseMealPlanAsync(
        Guid mealPlanTemplateId,
        WithdrawHouseMealPlanRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return NotFound();
        }

        var listing = await dbContext.HouseMealPlanListings
            .SingleOrDefaultAsync(item => item.MealPlanTemplateId == mealPlanTemplateId, cancellationToken);
        if (listing is null)
        {
            return NotFound();
        }

        if (request.Version != listing.Version)
        {
            return HouseMealPlanChanged();
        }

        dbContext.Entry(listing).Property(item => item.Version).OriginalValue = request.Version;
        listing.Withdraw();
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return HouseMealPlanChanged();
        }

        return new NutritionCommandResult(
            NutritionCommandStatus.Success,
            HouseMealPlan: (await HouseMealPlanViewsAsync([listing], cancellationToken))[0]);
    }

    /// <summary>
    /// The listings as the staff read them, each with its plan's name and newest published version: the offered ones in
    /// the trainees' order (1 to 99, then those with none, each by name), then the withdrawn ones by name.
    /// </summary>
    private async Task<IReadOnlyList<HouseMealPlanListingView>> HouseMealPlanViewsAsync(
        List<HouseMealPlanListing> listings,
        CancellationToken cancellationToken)
    {
        if (listings.Count == 0)
        {
            return [];
        }

        var planIds = listings.Select(item => item.MealPlanTemplateId).Distinct().ToArray();
        var names = await dbContext.MealPlanTemplates.AsNoTracking()
            .Where(item => planIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var versions = await NewestPublishedMealPlanVersionsAsync(planIds, cancellationToken);
        var views = listings
            .Select(listing =>
            {
                // A listing is made only for a published plan, and a published version is never taken back.
                var version = versions[listing.MealPlanTemplateId];
                return new HouseMealPlanListingView(
                    listing.Id,
                    listing.MealPlanTemplateId,
                    names[listing.MealPlanTemplateId],
                    version.Id,
                    version.DayCount,
                    version.TargetCalories,
                    version.TargetProteinGrams,
                    version.TargetCarbohydrateGrams,
                    version.TargetFatGrams,
                    listing.Suits,
                    listing.ShelfOrder,
                    listing.IsOffered,
                    listing.IsOffered && !version.HasEveryTarget ? HouseMealPlanRules.TargetsNeededCode : null,
                    listing.Version);
            })
            .ToArray();
        return
        [
            .. views.Where(item => item.IsOffered)
                .OrderBy(item => item.ShelfOrder ?? int.MaxValue)
                .ThenBy(item => item.PlanName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(item => item.ListingId),
            .. views.Where(item => !item.IsOffered)
                .OrderBy(item => item.PlanName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(item => item.ListingId),
        ];
    }

    /// <summary>Each plan's newest published version, by plan; a plan with none is left out.</summary>
    private async Task<Dictionary<Guid, PublishedMealPlanVersion>> NewestPublishedMealPlanVersionsAsync(
        Guid[] planIds,
        CancellationToken cancellationToken)
    {
        var published = await dbContext.MealPlanTemplateVersions.AsNoTracking()
            .Where(item => planIds.Contains(item.MealPlanTemplateId) && item.Status == PublicationStatus.Published)
            .Select(item => new PublishedMealPlanVersion(
                item.Id,
                item.MealPlanTemplateId,
                item.Revision,
                item.DayCount,
                item.TargetCalories,
                item.TargetProteinGrams,
                item.TargetCarbohydrateGrams,
                item.TargetFatGrams))
            .ToListAsync(cancellationToken);
        return published
            .GroupBy(item => item.MealPlanTemplateId)
            .ToDictionary(group => group.Key, group => group.MaxBy(item => item.Revision)!);
    }

    private static NutritionCommandResult HouseMealPlanChanged() =>
        Conflict("concurrency_conflict", "This offer was changed meanwhile. Read it again, then save.");

    private sealed record PublishedMealPlanVersion(
        Guid Id,
        Guid MealPlanTemplateId,
        int Revision,
        int DayCount,
        decimal TargetCalories,
        decimal TargetProteinGrams,
        decimal TargetCarbohydrateGrams,
        decimal TargetFatGrams)
    {
        public bool HasEveryTarget =>
            HouseMealPlanRules.HasEveryTarget(TargetCalories, TargetProteinGrams, TargetCarbohydrateGrams, TargetFatGrams);
    }
}
