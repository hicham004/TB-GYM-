namespace TB.Gym.Modules.Nutrition;

/// <summary>
/// The house's meal plans as one of its trainees reads them (NUT-021, MP4b). <c>MealPlansCovered</c> says whether the
/// Nutrition feature is allowed for the reader today, which a plan of their own needs; every tier reads the shelf.
/// <c>TargetCalories</c> is the reader's target as shown today (NUT-017, NUT-018), on Pro and Max with numbers on, that each
/// plan's <c>CaloriesFromTarget</c> is measured from; null without one. While <c>NumbersOff</c> no plan is listed.
/// </summary>
public sealed record HouseMealPlanShelfView(
    bool MealPlansCovered,
    bool NumbersOff,
    decimal? TargetCalories,
    IReadOnlyList<HouseMealPlanShelfItemView> Plans);

/// <summary>
/// A meal plan on the house's shelf at its newest published version (NUT-021): whom it suits as the staff typed it, its
/// days, its first day's meals and its daily target. <c>CaloriesFromTarget</c> is its calories minus the reader's target as
/// shown, and <c>Closest</c> marks the one plan nearest that target (of two equally far, the lower); none without a target.
/// </summary>
public sealed record HouseMealPlanShelfItemView(
    Guid ListingId,
    string PlanName,
    string Suits,
    int DayCount,
    int FirstDayMealCount,
    decimal Calories,
    decimal ProteinGrams,
    decimal CarbohydrateGrams,
    decimal FatGrams,
    decimal? CaloriesFromTarget,
    bool Closest);

/// <summary>One meal plan's page on the house's shelf (NUT-021): what the shelf says of the reader, and the plan, or none while numbers are off.</summary>
public sealed record HouseMealPlanPageView(
    bool MealPlansCovered,
    bool NumbersOff,
    decimal? TargetCalories,
    HouseMealPlanDetailView? Plan);

/// <summary>
/// A plan as the shelf lists it, with its notes for the client (NUT-019), the allergens its recipes declare and its first
/// seven days at most. No recipe's method or ingredients: a trainee reads those from their own copy (NUT-006).
/// </summary>
public sealed record HouseMealPlanDetailView(
    HouseMealPlanShelfItemView Summary,
    string? Notes,
    IReadOnlyList<AllergenCode> Allergens,
    IReadOnlyList<HouseMealPlanDayView> Days);

/// <summary>A day of the plan, numbered from 1, with its meals in order.</summary>
public sealed record HouseMealPlanDayView(int Day, IReadOnlyList<HouseMealPlanMealView> Meals);

/// <summary>A meal and its options in the coach's order (NUT-005).</summary>
public sealed record HouseMealPlanMealView(string Name, IReadOnlyList<HouseMealPlanOptionView> Options);

/// <summary>An option of a meal: its recipe's name, the servings and their calories.</summary>
public sealed record HouseMealPlanOptionView(string RecipeName, decimal Servings, decimal Calories);

/// <summary>
/// Start a plan of the house's shelf (NUT-021, MP4c). No key: the plan that runs answers a retry. <c>AcknowledgeAllergenWarnings</c>
/// is the trainee's yes to a declared allergen the plan's recipes name, asked exactly as a coach's assign asks it.
/// </summary>
public sealed record StartHouseMealPlanRequest(bool AcknowledgeAllergenWarnings);

/// <summary>
/// The plan a trainee started from the shelf, or the one that runs when Start is asked again (NUT-021): their own copy, its
/// first day and the day after its last (half-open), the version's daily target it carries, and its row version.
/// </summary>
public sealed record HouseMealPlanStartedView(
    Guid PlanId,
    Guid ListingId,
    string PlanName,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    decimal Calories,
    decimal ProteinGrams,
    decimal CarbohydrateGrams,
    decimal FatGrams,
    uint Version);

/// <summary>A route of the house's shelf: the shelf, one plan's page, or why not.</summary>
public sealed record HouseMealPlanShelfResult(
    NutritionCommandStatus Status,
    HouseMealPlanShelfView? Shelf = null,
    HouseMealPlanPageView? Page = null);
