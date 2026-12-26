using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// A meal plan a trainee picks from the house's shelf (NUT-021, MP4c), in the domain: its days repeat the version's in
/// order, and it carries the version's own daily target, all four of them, in place of a coach's calculation.
/// </summary>
[TestClass]
public sealed class PickedMealPlanDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("10000000-0000-0000-0000-0000000004c1");
    private static readonly Guid ClientId = Guid.Parse("20000000-0000-0000-0000-0000000004c1");
    private static readonly Guid EnrollmentId = Guid.Parse("30000000-0000-0000-0000-0000000004c1");
    private static readonly Guid OatsVersionId = Guid.Parse("40000000-0000-0000-0000-0000000004c1");
    private static readonly Guid BowlVersionId = Guid.Parse("50000000-0000-0000-0000-0000000004c1");
    private static readonly DateOnly FirstDay = new(2027, 1, 4);
    private static readonly MealPlanDailyTarget Target = new(2_000m, 150m, 220m, 60m);

    /// <summary>The version's two days: Breakfast and Lunch, then Dinner.</summary>
    private static readonly MealSlotInput[] TwoDays =
    [
        new(0, 0, "Breakfast", [Choice(OatsVersionId)]),
        new(0, 1, "Lunch", [Choice(OatsVersionId), Choice(BowlVersionId)]),
        new(1, 0, "Dinner", [Choice(BowlVersionId)]),
    ];

    /// <summary>Five days of the two: day 1, day 2, day 1, day 2, day 1, each with its meals.</summary>
    private static readonly string[] FiveDays =
    [
        "2027-01-04 Breakfast: Overnight oats; Lunch: Overnight oats, Chicken bowl",
        "2027-01-05 Dinner: Chicken bowl",
        "2027-01-06 Breakfast: Overnight oats; Lunch: Overnight oats, Chicken bowl",
        "2027-01-07 Dinner: Chicken bowl",
        "2027-01-08 Breakfast: Overnight oats; Lunch: Overnight oats, Chicken bowl",
    ];

    [TestMethod]
    public void ATwoDayVersionOverFiveDaysGivesDaysOneTwoOneTwoOneWithTheirMeals()
    {
        var plan = Pick(Target, days: 5);

        CollectionAssert.AreEqual(
            FiveDays,
            plan.Days.OrderBy(day => day.Date).Select(day => $"{day.Date:yyyy-MM-dd} " + string.Join(
                "; ",
                day.Slots.OrderBy(slot => slot.Order).Select(slot => $"{slot.Name}: " + string.Join(", ", slot.Choices.OrderBy(choice => choice.Order).Select(choice => choice.RecipeName))))).ToArray());
        Assert.AreEqual(
            (true, (Guid?)null, (decimal?)2_000m, (decimal?)150m, (decimal?)220m, (decimal?)60m, 2),
            (plan.IsPickedByClient, plan.NutritionCalculationSnapshotId, plan.TargetCalories, plan.TargetProteinGrams, plan.TargetCarbohydrateGrams, plan.TargetFatGrams, plan.Recipes.Count));
    }

    [TestMethod]
    public void APickedPlanNeedsAllFourTargets()
    {
        // A version keeps a target left out as 0 g, so carbs of 0 is no carbs target.
        Assert.ThrowsExactly<ArgumentException>(() => Pick(Target with { CarbohydrateGrams = 0m }, days: 5));
    }

    private static ClientNutritionPlan Pick(MealPlanDailyTarget target, int days) =>
        ClientNutritionPlan.Pick(
            TenantId,
            ClientId,
            EnrollmentId,
            Guid.NewGuid(),
            target,
            versionDayCount: 2,
            FirstDay,
            FirstDay.AddDays(days),
            TwoDays,
            [Recipe(OatsVersionId, "Overnight oats"), Recipe(BowlVersionId, "Chicken bowl")],
            new NutritionCoverageAuthorization(EnrollmentId, ClientId, new DateOnly(2027, 1, 1), new DateOnly(2027, 2, 1), true, false));

    private static MealChoiceInput Choice(Guid versionId) =>
        new(versionId, versionId == OatsVersionId ? "Overnight oats" : "Chicken bowl", 1m, 400m, 30m, 45m, 10m);

    private static PlanRecipeInput Recipe(Guid versionId, string name) => new(
        versionId,
        name,
        "Put it together and eat.",
        1m,
        null,
        null,
        null,
        [new PlanRecipeIngredientInput("Rolled oats", 80m, FoodQuantityUnit.Gram, PreparationBasis.AsSold)]);
}
