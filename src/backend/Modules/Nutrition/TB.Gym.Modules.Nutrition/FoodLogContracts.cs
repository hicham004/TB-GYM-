namespace TB.Gym.Modules.Nutrition;

/// <summary>
/// A new item of the calorie log (NUT-016): either a food of the house's list, named by its current version, with an
/// amount in that version's own unit; or a typed food with its name and calories, an amount with its unit or neither,
/// and protein, carbs and fat all three or none (Pro and Max only). The day defaults to the house's today.
/// </summary>
public sealed record AddFoodLogEntryRequest(
    Guid IdempotencyKey,
    DateOnly? Date = null,
    Guid? FoodItemVersionId = null,
    decimal? Amount = null,
    string? Name = null,
    decimal? Calories = null,
    FoodQuantityUnit? Unit = null,
    decimal? ProteinGrams = null,
    decimal? CarbohydrateGrams = null,
    decimal? FatGrams = null);

/// <summary>An item's correction: the same bodies as an add, on the item's own day.</summary>
public sealed record CorrectFoodLogEntryRequest(
    Guid IdempotencyKey,
    Guid? FoodItemVersionId = null,
    decimal? Amount = null,
    string? Name = null,
    decimal? Calories = null,
    FoodQuantityUnit? Unit = null,
    decimal? ProteinGrams = null,
    decimal? CarbohydrateGrams = null,
    decimal? FatGrams = null);

public sealed record RemoveFoodLogEntryRequest(Guid IdempotencyKey);

/// <summary>
/// A day of the calorie log and the house week holding it. <c>MacrosShown</c> says whether the reader's plan holds
/// protein, carbs and fat (Pro and Max); when it does not, every one of them is null. <c>NumbersOff</c> and its version
/// come on every tier (NUT-017); the day's target only on Pro and Max while numbers are on.
/// </summary>
public sealed record FoodLogDayView(
    DateOnly Date,
    DateOnly Today,
    DateOnly WeekStart,
    bool MacrosShown,
    IReadOnlyList<FoodLogEntryView> Entries,
    FoodLogTotalsView Totals,
    IReadOnlyList<FoodLogWeekDayView> Week,
    bool NumbersOff = false,
    uint? NumbersOffVersion = null,
    FoodLogDayTargetView? Target = null);

/// <param name="FromList">Picked from the house's foods rather than typed.</param>
/// <param name="CorrectsEntryId">The item this one replaced.</param>
public sealed record FoodLogEntryView(
    Guid Id,
    string Name,
    decimal? Amount,
    FoodQuantityUnit? Unit,
    decimal Calories,
    decimal? ProteinGrams,
    decimal? CarbohydrateGrams,
    decimal? FatGrams,
    bool FromList,
    DateTimeOffset LoggedAtUtc,
    Guid? CorrectsEntryId);

/// <param name="Items">The calorie log's own live items.</param>
/// <param name="ItemsWithoutMacros">Those typed with no protein, carbs or fat.</param>
public sealed record FoodLogTotalsView(
    decimal Calories,
    decimal? ProteinGrams,
    decimal? CarbohydrateGrams,
    decimal? FatGrams,
    int Items,
    int ItemsWithoutMacros);

/// <param name="MealPlanDay">A day the trainee's open meal plan covers: its daily log is counted here, and the calorie
/// log takes no new item or correction on it.</param>
public sealed record FoodLogWeekDayView(
    DateOnly Date,
    decimal Calories,
    decimal? ProteinGrams,
    decimal? CarbohydrateGrams,
    decimal? FatGrams,
    int Items,
    bool MealPlanDay);

/// <summary>
/// One of the house's foods as a trainee picks it (L110): its current version, its name, the basis its numbers are
/// given for and that basis's computed calories, and protein, carbs and fat only where the reader's plan holds them.
/// </summary>
public sealed record FoodLogFoodView(
    Guid FoodItemVersionId,
    string Name,
    decimal BasisQuantity,
    FoodQuantityUnit BasisUnit,
    PreparationBasis PreparationBasis,
    decimal Calories,
    decimal? ProteinGrams,
    decimal? CarbohydrateGrams,
    decimal? FatGrams);

public sealed record FoodLogFoodPage(int Total, int Skip, int Take, IReadOnlyList<FoodLogFoodView> Items);

/// <summary>A calorie log route's answer: the day as it now reads, a page of foods, or why not.</summary>
public sealed record FoodLogResult(
    NutritionCommandStatus Status,
    FoodLogDayView? Day = null,
    FoodLogFoodPage? Foods = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? Code = null,
    string? Message = null);
