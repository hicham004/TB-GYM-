using System.Globalization;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Nutrition;

/// <summary>
/// A published meal plan the house's staff offer to its self-directed trainees (NUT-020, MP4a): a line on whom it suits
/// and an optional order. The house's alone (a trigger). The shelf shows the plan's newest published version, so the
/// listing names the plan, never a version; withdrawing never touches a plan a trainee started, which is their own copy
/// (NUT-006).
/// </summary>
public sealed class HouseMealPlanListing : TenantEntity
{
    private HouseMealPlanListing()
    {
    }

    private HouseMealPlanListing(Guid tenantId, Guid mealPlanTemplateId)
        : base(tenantId)
    {
        if (mealPlanTemplateId == Guid.Empty)
        {
            throw new ArgumentException("A meal plan is required.", nameof(mealPlanTemplateId));
        }

        MealPlanTemplateId = mealPlanTemplateId;
    }

    public Guid MealPlanTemplateId { get; private set; }

    /// <summary>Whom it suits, in one line the staff typed (1 to 200 characters, trimmed).</summary>
    public string Suits { get; private set; } = string.Empty;

    /// <summary>The order trainees read (1 to 99), or none, which comes after every number.</summary>
    public int? ShelfOrder { get; private set; }

    public bool IsOffered { get; private set; }

    public static HouseMealPlanListing Offer(Guid tenantId, Guid mealPlanTemplateId, HouseMealPlanTerms terms)
    {
        var listing = new HouseMealPlanListing(tenantId, mealPlanTemplateId);
        listing.Change(terms);
        return listing;
    }

    /// <summary>New terms, and the plan offered again if it had been withdrawn.</summary>
    public void Change(HouseMealPlanTerms terms)
    {
        ArgumentNullException.ThrowIfNull(terms);
        Suits = terms.Suits;
        ShelfOrder = terms.ShelfOrder;
        IsOffered = true;
    }

    public void Withdraw() => IsOffered = false;
}

/// <summary>Checked terms of a listing; build them with <see cref="HouseMealPlanRules.Terms"/>.</summary>
public sealed record HouseMealPlanTerms(string Suits, int? ShelfOrder);

/// <summary>The rules of the house's meal plans for its trainees (NUT-020).</summary>
public static class HouseMealPlanRules
{
    public const int SuitsMaximumLength = 200;
    public const int MaximumShelfOrder = 99;

    /// <summary>Why an offered plan is not on the trainees' shelf, and why one is refused: a target is missing.</summary>
    public const string TargetsNeededCode = "meal_plan_targets_needed";

    /// <summary>
    /// Checks a listing's terms. Answers the terms, or the problems by field ("suits" and "shelfOrder") in plain words.
    /// </summary>
    public static (HouseMealPlanTerms? Terms, IReadOnlyDictionary<string, string> Problems) Terms(string? suits, int? shelfOrder)
    {
        var problems = new Dictionary<string, string>(StringComparer.Ordinal);
        var suitsText = suits?.Trim();
        if (string.IsNullOrEmpty(suitsText))
        {
            problems["suits"] = "Say in one line whom this meal plan suits.";
        }
        else if (suitsText.Any(IsLineBreakOrControl))
        {
            problems["suits"] = "Keep whom it suits to one line.";
        }
        else if (suitsText.Length > SuitsMaximumLength)
        {
            problems["suits"] = $"Keep whom it suits to {SuitsMaximumLength} characters or fewer.";
        }

        if (shelfOrder is { } order && (order < 1 || order > MaximumShelfOrder))
        {
            problems["shelfOrder"] = $"The order is a whole number from 1 to {MaximumShelfOrder}.";
        }

        return problems.Count > 0 ? (null, problems) : (new HouseMealPlanTerms(suitsText!, shelfOrder), problems);
    }

    /// <summary>
    /// Whether a version's daily target can be a trainee's day (MP4, decision 3): calories, protein, carbs and fat each
    /// above zero. A version keeps a target left out as 0 g, so 0 is none.
    /// </summary>
    public static bool HasEveryTarget(decimal calories, decimal protein, decimal carbohydrate, decimal fat) =>
        calories > 0m && protein > 0m && carbohydrate > 0m && fat > 0m;

    /// <summary>
    /// How far each plan on the shelf is from a trainee's target as shown (NUT-021): each plan's daily calories minus the
    /// target, and the place of the closest plan, the smallest difference either way; of two equally far the lower, and of
    /// two the same the first. None without a target or a plan.
    /// </summary>
    public static (decimal[] Differences, int Closest)? Fit(IReadOnlyList<decimal> planCalories, decimal? targetCalories)
    {
        ArgumentNullException.ThrowIfNull(planCalories);
        if (targetCalories is not { } target || planCalories.Count == 0)
        {
            return null;
        }

        var differences = planCalories.Select(calories => calories - target).ToArray();
        var closest = 0;
        for (var index = 1; index < differences.Length; index++)
        {
            var distance = Math.Abs(differences[index]);
            var best = Math.Abs(differences[closest]);
            if (distance < best || (distance == best && differences[index] < differences[closest]))
            {
                closest = index;
            }
        }

        return (differences, closest);
    }

    private static bool IsLineBreakOrControl(char character) =>
        char.IsControl(character) ||
        CharUnicodeInfo.GetUnicodeCategory(character) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator;
}
