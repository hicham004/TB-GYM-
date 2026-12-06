using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX17a (NUT-016, ADR 0045): a calorie log item's bounds, a list item's numbers worked out from
/// its version, a day's live items and totals, what Free is shown, and the fingerprint a write's key is bound to. Every
/// food and figure here is invented for the test.
/// </summary>
[TestClass]
public sealed class CX17aFoodLogDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("30000000-0000-0000-0000-0000000017a0");

    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-0000000017a1");

    private static readonly DateOnly Day = new(2026, 12, 3);

    private static readonly DateTimeOffset Noon = new(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);

    // ---------- an item's bounds ----------

    [TestMethod]
    public void ATypedItemKeepsItsTrimmedNameAndNumbersWithinTheirBounds()
    {
        var input = Typed("  Manakish zaatar  ", 280m, amount: 1m, unit: FoodQuantityUnit.Serving, protein: 7m, carbs: 36m, fat: 11m);
        var item = FoodLogRule.Typed(input);

        Assert.AreEqual(("Manakish zaatar", 280m, (decimal?)1m, (FoodQuantityUnit?)FoodQuantityUnit.Serving), (item.Name, item.Calories, item.Amount, item.Unit));
        Assert.AreEqual(((decimal?)7m, (decimal?)36m, (decimal?)11m, (Guid?)null), (item.ProteinGrams, item.CarbohydrateGrams, item.FatGrams, item.FoodItemVersionId));

        // The bounds themselves are kept, and a typed item needs neither an amount nor macros.
        var widest = FoodLogRule.Typed(Typed(new string('a', FoodLogRule.TypedNameMaximum), 20_000m, 100_000m, FoodQuantityUnit.Gram, 10_000m, 10_000m, 10_000m));
        Assert.AreEqual((20_000m, (decimal?)100_000m, (decimal?)10_000m), (widest.Calories, widest.Amount, widest.FatGrams));
        var bare = FoodLogRule.Typed(Typed("Coffee", 0m));
        Assert.AreEqual(((decimal?)null, (FoodQuantityUnit?)null, (decimal?)null), (bare.Amount, bare.Unit, bare.ProteinGrams));

        // A name is counted in characters, as PostgreSQL counts it: 200 emoji are 400 UTF-16 units and still 200.
        var emoji = string.Concat(Enumerable.Repeat("\U0001F34E", FoodLogRule.TypedNameMaximum));
        Assert.AreEqual(emoji, FoodLogRule.Typed(Typed(emoji, 95m)).Name);
    }

    [TestMethod]
    public void EachBoundAndEachPairIsRefusedOnTheFieldItCameFrom()
    {
        AssertRefused("name", FoodLogRule.NameMessage, () => Typed("   ", 10m));
        AssertRefused("name", FoodLogRule.NameMessage, () => Typed(null, 10m));
        AssertRefused("name", FoodLogRule.NameMessage, () => Typed(new string('a', FoodLogRule.TypedNameMaximum + 1), 10m));
        AssertRefused("calories", FoodLogRule.CaloriesMessage, () => Typed("Rice", null));
        AssertRefused("calories", FoodLogRule.CaloriesMessage, () => Typed("Rice", -1m));
        AssertRefused("calories", FoodLogRule.CaloriesMessage, () => Typed("Rice", 20_000.000001m));
        AssertRefused("amount", FoodLogRule.AmountMessage, () => Typed("Rice", 10m, 0m, FoodQuantityUnit.Gram));
        AssertRefused("amount", FoodLogRule.AmountMessage, () => Typed("Rice", 10m, -5m, FoodQuantityUnit.Gram));
        AssertRefused("amount", FoodLogRule.AmountMessage, () => Typed("Rice", 10m, 100_000.000001m, FoodQuantityUnit.Gram));

        // An amount and its unit come together; protein, carbs and fat all three or none.
        AssertRefused("unit", FoodLogRule.AmountAndUnitMessage, () => Typed("Rice", 10m, amount: 150m));
        AssertRefused("amount", FoodLogRule.AmountAndUnitMessage, () => Typed("Rice", 10m, unit: FoodQuantityUnit.Gram));
        AssertRefused("unit", FoodLogRule.UnitMessage, () => Typed("Rice", 10m, 150m, (FoodQuantityUnit)9));
        AssertRefused("carbohydrateGrams", FoodLogRule.MacrosTogetherMessage, () => Typed("Rice", 10m, protein: 3m));
        AssertRefused("proteinGrams", FoodLogRule.MacrosTogetherMessage, () => Typed("Rice", 10m, carbs: 3m, fat: 1m));
        AssertRefused("fatGrams", FoodLogRule.MacroMessage, () => Typed("Rice", 10m, protein: 1m, carbs: 1m, fat: 10_000.000001m));
        AssertRefused("proteinGrams", FoodLogRule.MacroMessage, () => Typed("Rice", 10m, protein: -0.5m, carbs: 1m, fat: 1m));

        // A list item names its version and an amount, and nothing typed.
        AssertRefused("foodItemVersionId", FoodLogRule.ListFoodMessage, () => FoodLogRule.Normalize(Guid.Empty, null, null, 100m, null, null, null, null));
        AssertRefused("foodItemVersionId", FoodLogRule.ListOrTypedMessage, () => FoodLogRule.Normalize(Guid.NewGuid(), "Rice", null, 100m, null, null, null, null));
        AssertRefused("foodItemVersionId", FoodLogRule.ListOrTypedMessage, () => FoodLogRule.Normalize(Guid.NewGuid(), null, 130m, 100m, null, null, null, null));
        AssertRefused("foodItemVersionId", FoodLogRule.ListOrTypedMessage, () => FoodLogRule.Normalize(Guid.NewGuid(), null, null, 100m, FoodQuantityUnit.Gram, null, null, null));
        AssertRefused("foodItemVersionId", FoodLogRule.ListOrTypedMessage, () => FoodLogRule.Normalize(Guid.NewGuid(), null, null, 100m, null, 1m, 1m, 1m));
        AssertRefused("amount", FoodLogRule.AmountMessage, () => FoodLogRule.Normalize(Guid.NewGuid(), null, null, null, null, null, null, null));
    }

    [TestMethod]
    public void NumbersAreKeptToSixDecimals()
    {
        var item = FoodLogRule.Typed(Typed("Dates", 66.1234565m, 24.0000004m, FoodQuantityUnit.Gram, 0.4444445m, 18m, 0m));
        Assert.AreEqual((66.123457m, (decimal?)24m, (decimal?)0.444445m), (item.Calories, item.Amount, item.ProteinGrams));
    }

    // ---------- a list item's numbers ----------

    [TestMethod]
    public void AListItemTakesItsVersionsNumbersInProportionInTheVersionsOwnUnit()
    {
        var (food, version) = Food("Rice, white, cooked", 100m, FoodQuantityUnit.Gram, protein: 2.7m, carbs: 28.2m, fat: 0.3m);
        var item = FoodLogRule.FromList(FoodLogRule.Normalize(version.Id, null, null, 150m, null, null, null, null), food.Name, version);

        // Its calories are the version's computed calories for its basis, in proportion (L113), not worked out again.
        Assert.AreEqual(decimal.Round(version.ComputedCalories * 1.5m, 6), item.Calories);
        Assert.AreEqual(((decimal?)4.05m, (decimal?)42.3m, (decimal?)0.45m), (item.ProteinGrams, item.CarbohydrateGrams, item.FatGrams));
        Assert.AreEqual(("Rice, white, cooked", (Guid?)version.Id, (decimal?)150m, (FoodQuantityUnit?)FoodQuantityUnit.Gram), (item.Name, item.FoodItemVersionId, item.Amount, item.Unit));

        // A serving basis counts servings; nothing is converted.
        var (pita, perPiece) = Food("Pita bread", 1m, FoodQuantityUnit.Serving, protein: 5.5m, carbs: 33m, fat: 0.7m);
        var two = FoodLogRule.FromList(FoodLogRule.Normalize(perPiece.Id, null, null, 2m, null, null, null, null), pita.Name, perPiece);
        Assert.AreEqual((decimal.Round(perPiece.ComputedCalories * 2m, 6), (decimal?)11m, (FoodQuantityUnit?)FoodQuantityUnit.Serving), (two.Calories, two.ProteinGrams, two.Unit));

        // A copied name may run to 300 characters, where a typed one stops at 200.
        var (longFood, longVersion) = Food(new string('b', FoodLogRule.CopiedNameMaximum), 100m, FoodQuantityUnit.Gram, protein: 1m, carbs: 1m, fat: 1m);
        Assert.AreEqual(FoodLogRule.CopiedNameMaximum, FoodLogRule.FromList(FoodLogRule.Normalize(longVersion.Id, null, null, 10m, null, null, null, null), longFood.Name, longVersion).Name.Length);
    }

    [TestMethod]
    public void AListItemWhoseAmountPassesAnItemsBoundsIsRefusedBesideTheAmount()
    {
        var (oil, perHundred) = Food("Olive oil", 100m, FoodQuantityUnit.Millilitre, protein: 0m, carbs: 0m, fat: 91m);

        // 819 kcal per 100 ml: 2,500 ml counts 20,475 kcal, past an item's 20,000; 2,400 ml is kept.
        AssertRefused("amount", FoodLogRule.TooMuchMessage, () => FoodLogRule.FromList(FoodLogRule.Normalize(perHundred.Id, null, null, 2_500m, null, null, null, null), oil.Name, perHundred));
        var kept = FoodLogRule.FromList(FoodLogRule.Normalize(perHundred.Id, null, null, 2_400m, null, null, null, null), oil.Name, perHundred);
        Assert.AreEqual((decimal.Round(perHundred.ComputedCalories * 24m, 6), (decimal?)2_184m), (kept.Calories, kept.FatGrams));
        Assert.IsLessThanOrEqualTo(FoodLogRule.CaloriesMaximum, kept.Calories);

        // A food with nothing in it is kept at the largest amount.
        var (water, perLitre) = Food("Water", 1_000m, FoodQuantityUnit.Millilitre, protein: 0m, carbs: 0m, fat: 0m);
        Assert.AreEqual(0m, FoodLogRule.FromList(FoodLogRule.Normalize(perLitre.Id, null, null, 100_000m, null, null, null, null), water.Name, perLitre).Calories);
    }

    // ---------- a day ----------

    [TestMethod]
    public void ADaysLiveItemsAndTotalsLeaveOutWhatARemovalOrACorrectionEnded()
    {
        var (food, version) = Food("Hummus", 100m, FoodQuantityUnit.Gram, protein: 8m, carbs: 14m, fat: 10m);
        var hummus = Entry(FoodLogRule.FromList(FoodLogRule.Normalize(version.Id, null, null, 50m, null, null, null, null), food.Name, version), minute: 1);
        var tea = Entry(FoodLogRule.Typed(Typed("Tea with sugar", 40m)), minute: 2);
        var labneh = Entry(FoodLogRule.Typed(Typed("Labneh", 120m, protein: 6m, carbs: 4m, fat: 9m)), minute: 3);
        var wrongToast = Entry(FoodLogRule.Typed(Typed("Toast", 300m)), minute: 4);
        var toast = wrongToast.CorrectWith(FoodLogRule.Typed(Typed("Toast", 150m)));
        toast.StampCreation(Noon.AddMinutes(5), null);
        var removals = new[]
        {
            FoodLogEntryRemoval.End(TenantId, labneh.Id, FoodLogEndReason.Removed, Guid.NewGuid(), Noon),
            FoodLogEntryRemoval.End(TenantId, wrongToast.Id, FoodLogEndReason.Corrected, Guid.NewGuid(), Noon),
        };

        var live = FoodLogRule.Live([toast, labneh, tea, hummus, wrongToast], removals);
        CollectionAssert.AreEqual(new[] { hummus.Id, tea.Id, toast.Id }, live.Select(entry => entry.Id).ToArray(), "Oldest first, ended ones left out.");
        Assert.AreEqual((Guid?)wrongToast.Id, toast.CorrectsEntryId);
        Assert.AreEqual((wrongToast.Date, wrongToast.ClientProfileId), (toast.Date, toast.ClientProfileId), "A correction keeps its item's day and trainee.");

        var hummusKcal = decimal.Round(version.ComputedCalories / 2m, 6);
        var totals = FoodLogRule.Totals([.. live], FoodLogDetail.CaloriesAndMacros);
        Assert.AreEqual(new FoodLogTotals(hummusKcal + 190m, 4m, 7m, 5m, 3, 2), totals);

        // A meal plan's daily log on a day it covers is counted in the day's numbers; the items stay the log's own.
        var withPlan = FoodLogRule.Totals([.. live], FoodLogDetail.CaloriesAndMacros, new FoodLogMealPlanNumbers(900m, 60m, 100m, 25m));
        Assert.AreEqual(new FoodLogTotals(hummusKcal + 1_090m, 64m, 107m, 30m, 3, 2), withPlan);
        Assert.AreEqual(new FoodLogTotals(0m, 0m, 0m, 0m, 0, 0), FoodLogRule.Totals([], FoodLogDetail.CaloriesAndMacros));
    }

    [TestMethod]
    public void CaloriesAloneLeavesOutEveryMacroWhateverTheItemsHold()
    {
        var (food, version) = Food("Chicken breast, grilled", 100m, FoodQuantityUnit.Gram, protein: 31m, carbs: 0m, fat: 3.6m);
        var chicken = Entry(FoodLogRule.FromList(FoodLogRule.Normalize(version.Id, null, null, 120m, null, null, null, null), food.Name, version), minute: 1);
        var soup = Entry(FoodLogRule.Typed(Typed("Lentil soup", 230m)), minute: 2);

        var totals = FoodLogRule.Totals([chicken, soup], FoodLogDetail.Calories, new FoodLogMealPlanNumbers(500m, 30m, 40m, 10m));
        Assert.AreEqual((chicken.Calories + 730m, (decimal?)null, (decimal?)null, (decimal?)null, 2, 1), (totals.Calories, totals.ProteinGrams, totals.CarbohydrateGrams, totals.FatGrams, totals.Items, totals.ItemsWithoutMacros));
        Assert.AreEqual(((decimal?)null, (decimal?)null, (decimal?)null), FoodLogRule.Shown(chicken, FoodLogDetail.Calories));

        // The item keeps the list's macros (L111): a reader on Pro or Max is shown them.
        Assert.AreEqual(((decimal?)37.2m, (decimal?)0m, (decimal?)4.32m), FoodLogRule.Shown(chicken, FoodLogDetail.CaloriesAndMacros));
        Assert.AreEqual(((decimal?)null, (decimal?)null, (decimal?)null), FoodLogRule.Shown(soup, FoodLogDetail.CaloriesAndMacros));
    }

    [TestMethod]
    public void TheHouseWeekStartsOnTheWorkspacesDay()
    {
        Assert.AreEqual(new DateOnly(2026, 11, 30), FoodLogRule.WeekStart(new DateOnly(2026, 12, 6), DayOfWeek.Monday));
        Assert.AreEqual(new DateOnly(2026, 11, 30), FoodLogRule.WeekStart(new DateOnly(2026, 11, 30), DayOfWeek.Monday));
        Assert.AreEqual(new DateOnly(2026, 12, 6), FoodLogRule.WeekStart(new DateOnly(2026, 12, 6), DayOfWeek.Sunday));
        Assert.AreEqual(new DateOnly(2026, 12, 5), FoodLogRule.WeekStart(new DateOnly(2026, 12, 11), DayOfWeek.Saturday));
    }

    // ---------- the fingerprint ----------

    [TestMethod]
    public void TheFingerprintMatchesTheSameCommandAndNoOther()
    {
        var day = Day;
        var first = Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram));

        // Other white space around the name, and 2 written as 2.0, are the same command.
        Assert.AreEqual(first, Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("  Rice ", 130.00m, 100.0m, FoodQuantityUnit.Gram)));
        var listVersion = Guid.NewGuid();
        Assert.AreEqual(
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, FoodLogRule.Normalize(listVersion, null, null, 2m, null, null, null, null)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, FoodLogRule.Normalize(listVersion, null, null, 2.0m, null, null, null, null)));

        // Another name, amount, number, unit, day, profile, workspace, kind or item is another command.
        string[] others =
        [
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Rice ", 130m, 100m, FoodQuantityUnit.Millilitre)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Brown rice", 130m, 100m, FoodQuantityUnit.Gram)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Rice", 130m, 101m, FoodQuantityUnit.Gram)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Rice", 131m, 100m, FoodQuantityUnit.Gram)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day, Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram, 2m, 28m, 0m)),
            Fingerprint(FoodLogCommandKind.Add, ProfileId, null, day.AddDays(-1), Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram)),
            Fingerprint(FoodLogCommandKind.Add, Guid.NewGuid(), null, day, Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram)),
            FoodLogRule.Fingerprint(FoodLogCommandKind.Add, Guid.NewGuid(), ProfileId, null, day, Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram)),
            Fingerprint(FoodLogCommandKind.Correct, ProfileId, Guid.NewGuid(), null, Typed("Rice", 130m, 100m, FoodQuantityUnit.Gram)),
        ];
        foreach (var other in others)
        {
            Assert.AreNotEqual(first, other);
        }

        Assert.HasCount(others.Length, others.Distinct());
        var entry = Guid.NewGuid();
        Assert.AreEqual(Fingerprint(FoodLogCommandKind.Remove, ProfileId, entry, null, null), Fingerprint(FoodLogCommandKind.Remove, ProfileId, entry, null, null));
        Assert.AreNotEqual(Fingerprint(FoodLogCommandKind.Remove, ProfileId, entry, null, null), Fingerprint(FoodLogCommandKind.Remove, ProfileId, Guid.NewGuid(), null, null));
        Assert.AreEqual(64, first.Length);
    }

    // ---------- helpers ----------

    private static FoodLogInput Typed(
        string? name,
        decimal? calories,
        decimal? amount = null,
        FoodQuantityUnit? unit = null,
        decimal? protein = null,
        decimal? carbs = null,
        decimal? fat = null) =>
        FoodLogRule.Normalize(null, name, calories, amount, unit, protein, carbs, fat);

    private static string Fingerprint(FoodLogCommandKind kind, Guid profileId, Guid? entryId, DateOnly? day, FoodLogInput? input) =>
        FoodLogRule.Fingerprint(kind, TenantId, profileId, entryId, day, input);

    private static FoodLogEntry Entry(FoodLogItem item, int minute)
    {
        var entry = FoodLogEntry.Log(TenantId, ProfileId, Day, item);
        entry.StampCreation(Noon.AddMinutes(minute), null);
        return entry;
    }

    private static (FoodItem Food, FoodItemVersion Version) Food(string name, decimal basis, FoodQuantityUnit unit, decimal protein, decimal carbs, decimal fat)
    {
        var food = FoodItem.Create(TenantId, name, FoodProvenance.CoachAuthored);
        var version = food.AddVersion(new FoodVersionInput(
            basis, unit, PreparationBasis.AsSold, protein, carbs, fat, 0m, 0m, 0m, null,
            AtwaterEnergyPolicy.Key, 25m, "Coach-authored food", "coach-entry-v1", []));
        return (food, version);
    }

    private static void AssertRefused(string field, string message, Func<object> act)
    {
        var refused = Assert.ThrowsExactly<FoodLogInputException>(() => act());
        Assert.AreEqual((field, message), (refused.Field, refused.Message));
    }
}
