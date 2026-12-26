using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's shelf of meal plans as its trainees read it (NUT-021, MP4b): behind the calorie log's door every tier reads
/// the offered plans whose newest published version has all four daily targets (NUT-020), in the staff's order, each with
/// how far it is from the reader's own target on Pro and Max; a plan's page adds its notes, allergens and first week.
/// Composed here because the house's mark, the tier read, the reader's own numbers and the staff's listings meet nowhere
/// else. Nothing here is logged: which plans a trainee reads, and their target beside them, are about their health.
/// </summary>
internal sealed partial class NutritionApplicationService
{
    /// <summary>The most days a plan's page shows, from its first.</summary>
    private const int HouseMealPlanPageDays = 7;

    public async Task<HouseMealPlanShelfResult> GetOwnHouseMealPlansAsync(CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new HouseMealPlanShelfResult(refusal.Status);
        }

        var reader = await HouseMealPlanReaderAsync(caller!, cancellationToken);
        HouseShelfMealPlan[] shelf = reader.NumbersOff ? [] : await HouseMealPlanShelfAsync(reader.TargetCalories, cancellationToken);
        // Their own plans (MP4d): the one that runs, the one that ended last and the day a Start would take; since MP4f the day
        // a Stop of their running pick would free, and the house's day itself.
        var today = caller!.Calendar.Today;
        var own = await OwnMealPlansTodayAsync(caller.ProfileId, today, cancellationToken);
        return new HouseMealPlanShelfResult(
            NutritionCommandStatus.Success,
            Shelf: new HouseMealPlanShelfView(
                caller.NutritionAllowed,
                reader.NumbersOff,
                reader.TargetCalories,
                [.. shelf.Select(item => item.Summary)],
                own.Running is { } running
                    ? await OwnPlanViewAsync(running, cancellationToken) with { StopsFrom = await StopsFromAsync(running, today, cancellationToken) }
                    : null,
                await EndedLastAsync(caller.ProfileId, own.Horizon, cancellationToken),
                own.StartsOn,
                today));
    }

    public async Task<HouseMealPlanShelfResult> GetOwnHouseMealPlanAsync(Guid listingId, CancellationToken cancellationToken)
    {
        var (refusal, caller) = await FoodLogCallerAsync(cancellationToken);
        if (refusal is not null)
        {
            return new HouseMealPlanShelfResult(refusal.Status);
        }

        // The whole shelf, so the page's plan reads as the list's does, its closeness among the others included.
        var reader = await HouseMealPlanReaderAsync(caller!, cancellationToken);
        var shelf = await HouseMealPlanShelfAsync(reader.TargetCalories, cancellationToken);
        if (shelf.SingleOrDefault(item => item.Summary.ListingId == listingId) is not { } shown)
        {
            return new HouseMealPlanShelfResult(NutritionCommandStatus.NotFound);
        }

        return new HouseMealPlanShelfResult(
            NutritionCommandStatus.Success,
            Page: new HouseMealPlanPageView(
                caller!.NutritionAllowed,
                reader.NumbersOff,
                reader.TargetCalories,
                reader.NumbersOff ? null : await HouseMealPlanDetailAsync(shown, cancellationToken)));
    }

    /// <summary>
    /// Numbers off (NUT-017), and the target the shelf measures from: on Pro and Max with numbers on, the calories shown of
    /// the target in force today, its weekly moves counted (NUT-018), as the calorie log's day reads it away from a meal plan.
    /// </summary>
    private async Task<(bool NumbersOff, decimal? TargetCalories)> HouseMealPlanReaderAsync(
        FoodLogCaller caller,
        CancellationToken cancellationToken)
    {
        var numbersOff = (await OwnNumbersPreferenceAsync(caller.ProfileId, cancellationToken))?.NumbersOff ?? false;
        if (numbersOff || !HoldsNumbers(caller.Tier))
        {
            return (numbersOff, null);
        }

        var target = await FoodLogDayTargetAsync(caller.ProfileId, caller.Calendar.Today, mealPlanDay: false, cancellationToken);
        return (false, target?.Calories);
    }

    /// <summary>
    /// The plans on the trainees' shelf (NUT-021): offered listings whose plan's newest published version has all four
    /// daily targets, in the staff's order (1 to 99, then none), then by name, each read at that version with its fit.
    /// </summary>
    private async Task<HouseShelfMealPlan[]> HouseMealPlanShelfAsync(decimal? targetCalories, CancellationToken cancellationToken)
    {
        var listings = await dbContext.HouseMealPlanListings.AsNoTracking()
            .Where(item => item.IsOffered)
            .ToListAsync(cancellationToken);
        if (listings.Count == 0)
        {
            return [];
        }

        var planIds = listings.Select(item => item.MealPlanTemplateId).Distinct().ToArray();
        var versions = await NewestPublishedMealPlanVersionsAsync(planIds, cancellationToken);
        var shown = listings
            .Where(listing => versions.TryGetValue(listing.MealPlanTemplateId, out var version) && version.HasEveryTarget)
            .ToArray();
        if (shown.Length == 0)
        {
            return [];
        }

        var versionIds = shown.Select(listing => versions[listing.MealPlanTemplateId].Id).ToArray();
        var names = await dbContext.MealPlanTemplates.AsNoTracking()
            .Where(item => planIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var firstDayMeals = await dbContext.MealPlanSlots.AsNoTracking()
            .Where(slot => versionIds.Contains(slot.MealPlanTemplateVersionId) && slot.DayOffset == 0)
            .GroupBy(slot => slot.MealPlanTemplateVersionId)
            .Select(group => new { VersionId = group.Key, Meals = group.Count() })
            .ToDictionaryAsync(item => item.VersionId, item => item.Meals, cancellationToken);
        var ordered = shown
            .Select(listing => (Listing: listing, Version: versions[listing.MealPlanTemplateId], Name: names[listing.MealPlanTemplateId]))
            .OrderBy(item => item.Listing.ShelfOrder ?? int.MaxValue)
            .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.Listing.Id)
            .ToArray();
        var fit = HouseMealPlanRules.Fit([.. ordered.Select(item => item.Version.TargetCalories)], targetCalories);
        return
        [
            .. ordered.Select((item, index) => new HouseShelfMealPlan(
                new HouseMealPlanShelfItemView(
                    item.Listing.Id,
                    item.Name,
                    item.Listing.Suits,
                    item.Version.DayCount,
                    firstDayMeals.GetValueOrDefault(item.Version.Id),
                    item.Version.TargetCalories,
                    item.Version.TargetProteinGrams,
                    item.Version.TargetCarbohydrateGrams,
                    item.Version.TargetFatGrams,
                    fit?.Differences[index],
                    fit?.Closest == index),
                item.Version.Id)),
        ];
    }

    /// <summary>
    /// A plan's page beyond the shelf's line (NUT-021): the version's notes, every allergen its recipes declare on any day,
    /// and its first seven days at most, each meal with its options' recipe names, servings and calories as the version
    /// keeps them; nothing of a recipe's method or ingredients.
    /// </summary>
    private async Task<HouseMealPlanDetailView> HouseMealPlanDetailAsync(HouseShelfMealPlan shown, CancellationToken cancellationToken)
    {
        var versionId = shown.VersionId;
        var notes = await dbContext.MealPlanTemplateVersions.AsNoTracking()
            .Where(item => item.Id == versionId)
            .Select(item => item.Notes)
            .SingleAsync(cancellationToken);
        var slots = await dbContext.MealPlanSlots.AsNoTracking()
            .Where(slot => slot.MealPlanTemplateVersionId == versionId && slot.DayOffset < HouseMealPlanPageDays)
            .Include(slot => slot.Choices)
            .ToListAsync(cancellationToken);
        var allergens = await dbContext.RecipeVersionAllergens.AsNoTracking()
            .Where(allergen => dbContext.MealPlanChoices.Any(choice =>
                choice.RecipeVersionId == allergen.RecipeVersionId &&
                dbContext.MealPlanSlots.Any(slot => slot.Id == choice.MealPlanSlotId && slot.MealPlanTemplateVersionId == versionId)))
            .Select(allergen => allergen.Code)
            .Distinct()
            .ToListAsync(cancellationToken);
        var days = slots
            .GroupBy(slot => slot.DayOffset)
            .OrderBy(day => day.Key)
            .Select(day => new HouseMealPlanDayView(
                day.Key + 1,
                [
                    .. day.OrderBy(slot => slot.Order).Select(slot => new HouseMealPlanMealView(
                        slot.Name,
                        [.. slot.Choices.OrderBy(choice => choice.Order).Select(choice => new HouseMealPlanOptionView(choice.RecipeName, choice.Servings, choice.Calories))])),
                ]))
            .ToArray();
        return new HouseMealPlanDetailView(shown.Summary, notes, [.. allergens.Order()], days);
    }

    /// <summary>A plan on the shelf as the trainee reads it, and the version it was read at.</summary>
    private sealed record HouseShelfMealPlan(HouseMealPlanShelfItemView Summary, Guid VersionId);
}
