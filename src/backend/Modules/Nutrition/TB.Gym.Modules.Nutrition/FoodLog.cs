using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Nutrition;

/// <summary>
/// What a trainee's calorie log holds for its reader (NUT-016): calories alone, or protein, carbs and fat too.
/// Infrastructure maps the house's tier to it (ADR 0045); this module never names a tier.
/// </summary>
public enum FoodLogDetail
{
    Calories = 1,
    CaloriesAndMacros = 2,
}

/// <summary>Why an item of the calorie log stopped counting: taken back, or replaced by its correction.</summary>
public enum FoodLogEndReason
{
    Removed = 1,
    Corrected = 2,
}

/// <summary>The three writes of the calorie log, each under a key of its own (NUT-016).</summary>
public enum FoodLogCommandKind
{
    Add = 1,
    Correct = 2,
    Remove = 3,
}

/// <summary>
/// One item of a trainee's calorie log (NUT-016, L108): a food typed by the person or picked from the house's list, on
/// the house day it was eaten. It is never rewritten or deleted: a removal ends it, and a correction ends it and names
/// it from the item that replaces it, on the same day.
/// </summary>
public sealed class FoodLogEntry : TenantEntity
{
    private FoodLogEntry()
    {
    }

    private FoodLogEntry(Guid tenantId, Guid clientProfileId, DateOnly date, FoodLogItem item, Guid? correctsEntryId)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A calorie log item belongs to a trainee.", nameof(clientProfileId));
        }

        ArgumentNullException.ThrowIfNull(item);
        ClientProfileId = clientProfileId;
        Date = date;
        Name = item.Name;
        FoodItemVersionId = item.FoodItemVersionId;
        Amount = item.Amount;
        Unit = item.Unit;
        Calories = item.Calories;
        ProteinGrams = item.ProteinGrams;
        CarbohydrateGrams = item.CarbohydrateGrams;
        FatGrams = item.FatGrams;
        CorrectsEntryId = correctsEntryId;
    }

    public Guid ClientProfileId { get; private set; }

    /// <summary>The house day the food was eaten.</summary>
    public DateOnly Date { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>The house's food version a list item was worked out from; null for a typed item.</summary>
    public Guid? FoodItemVersionId { get; private set; }

    public decimal? Amount { get; private set; }

    public FoodQuantityUnit? Unit { get; private set; }

    public decimal Calories { get; private set; }

    public decimal? ProteinGrams { get; private set; }

    public decimal? CarbohydrateGrams { get; private set; }

    public decimal? FatGrams { get; private set; }

    /// <summary>The item this one replaced, on the same profile and day; null for an item added as new.</summary>
    public Guid? CorrectsEntryId { get; private set; }

    public bool FromList => FoodItemVersionId is not null;

    public bool HasMacros => ProteinGrams is not null;

    public static FoodLogEntry Log(Guid tenantId, Guid clientProfileId, DateOnly date, FoodLogItem item) =>
        new(tenantId, clientProfileId, date, item, correctsEntryId: null);

    /// <summary>The item that replaces this one, on its own profile and day (a wrong day is a removal and a new item).</summary>
    public FoodLogEntry CorrectWith(FoodLogItem item) => new(TenantId, ClientProfileId, Date, item, Id);
}

/// <summary>The end of one item of the calorie log: at most one each, never rewritten (NUT-016).</summary>
public sealed class FoodLogEntryRemoval : TenantEntity
{
    private FoodLogEntryRemoval()
    {
    }

    private FoodLogEntryRemoval(Guid tenantId, Guid foodLogEntryId, FoodLogEndReason reason, Guid actorUserId, DateTimeOffset occurredAtUtc)
        : base(tenantId)
    {
        if (foodLogEntryId == Guid.Empty || actorUserId == Guid.Empty)
        {
            throw new ArgumentException("A removal names its item and who removed it.");
        }

        if (!Enum.IsDefined(reason))
        {
            throw new ArgumentException("A removal is a removal or a correction.", nameof(reason));
        }

        FoodLogEntryId = foodLogEntryId;
        Reason = reason;
        ActorUserId = actorUserId;
        OccurredAtUtc = occurredAtUtc;
    }

    public Guid FoodLogEntryId { get; private set; }

    public FoodLogEndReason Reason { get; private set; }

    public Guid ActorUserId { get; private set; }

    public DateTimeOffset OccurredAtUtc { get; private set; }

    public static FoodLogEntryRemoval End(Guid tenantId, Guid foodLogEntryId, FoodLogEndReason reason, Guid actorUserId, DateTimeOffset now) =>
        new(tenantId, foodLogEntryId, reason, actorUserId, now);
}

/// <summary>
/// One write of the calorie log under its idempotency key (NUT-016): the key, what kind of write it was, whose, the
/// fingerprint of its normalized command and the item it made (an add, a correction) or ended (a removal). Every write's
/// key lives in this one table, so a key spent on an add is never honoured by a removal.
/// </summary>
public sealed class FoodLogCommand : TenantEntity
{
    private FoodLogCommand()
    {
    }

    private FoodLogCommand(
        Guid tenantId,
        Guid idempotencyKey,
        FoodLogCommandKind kind,
        Guid clientProfileId,
        string fingerprint,
        Guid foodLogEntryId,
        DateTimeOffset now)
        : base(tenantId)
    {
        if (idempotencyKey == Guid.Empty || clientProfileId == Guid.Empty || foodLogEntryId == Guid.Empty)
        {
            throw new ArgumentException("A calorie log write names its key, its trainee and its item.");
        }

        if (!Enum.IsDefined(kind))
        {
            throw new ArgumentException("An unknown calorie log write cannot be recorded.", nameof(kind));
        }

        ArgumentException.ThrowIfNullOrWhiteSpace(fingerprint);
        IdempotencyKey = idempotencyKey;
        Kind = kind;
        ClientProfileId = clientProfileId;
        Fingerprint = fingerprint;
        FoodLogEntryId = foodLogEntryId;
        RecordedAtUtc = now;
    }

    public Guid IdempotencyKey { get; private set; }

    public FoodLogCommandKind Kind { get; private set; }

    public Guid ClientProfileId { get; private set; }

    public string Fingerprint { get; private set; } = string.Empty;

    public Guid FoodLogEntryId { get; private set; }

    public DateTimeOffset RecordedAtUtc { get; private set; }

    public static FoodLogCommand Record(
        Guid tenantId,
        Guid idempotencyKey,
        FoodLogCommandKind kind,
        Guid clientProfileId,
        string fingerprint,
        Guid foodLogEntryId,
        DateTimeOffset now) =>
        new(tenantId, idempotencyKey, kind, clientProfileId, fingerprint, foodLogEntryId, now);
}

/// <summary>
/// A write's item as it was sent, checked for its own shape and normalized (the name trimmed, each number to six
/// decimals) before anything is read: a food from the house's list with its amount, or a typed one.
/// </summary>
public sealed class FoodLogInput
{
    internal FoodLogInput(
        Guid? foodItemVersionId,
        string? name,
        decimal? amount,
        FoodQuantityUnit? unit,
        decimal? calories,
        decimal? proteinGrams,
        decimal? carbohydrateGrams,
        decimal? fatGrams)
    {
        FoodItemVersionId = foodItemVersionId;
        Name = name;
        Amount = amount;
        Unit = unit;
        Calories = calories;
        ProteinGrams = proteinGrams;
        CarbohydrateGrams = carbohydrateGrams;
        FatGrams = fatGrams;
    }

    public Guid? FoodItemVersionId { get; }

    public string? Name { get; }

    public decimal? Amount { get; }

    public FoodQuantityUnit? Unit { get; }

    public decimal? Calories { get; }

    public decimal? ProteinGrams { get; }

    public decimal? CarbohydrateGrams { get; }

    public decimal? FatGrams { get; }

    public bool FromList => FoodItemVersionId is not null;

    public bool HasMacros => ProteinGrams is not null;
}

/// <summary>An item ready to be kept: made only by <see cref="FoodLogRule"/>, so every one is within its bounds.</summary>
public sealed class FoodLogItem
{
    internal FoodLogItem(
        string name,
        Guid? foodItemVersionId,
        decimal? amount,
        FoodQuantityUnit? unit,
        decimal calories,
        decimal? proteinGrams,
        decimal? carbohydrateGrams,
        decimal? fatGrams)
    {
        Name = name;
        FoodItemVersionId = foodItemVersionId;
        Amount = amount;
        Unit = unit;
        Calories = calories;
        ProteinGrams = proteinGrams;
        CarbohydrateGrams = carbohydrateGrams;
        FatGrams = fatGrams;
    }

    public string Name { get; }

    public Guid? FoodItemVersionId { get; }

    public decimal? Amount { get; }

    public FoodQuantityUnit? Unit { get; }

    public decimal Calories { get; }

    public decimal? ProteinGrams { get; }

    public decimal? CarbohydrateGrams { get; }

    public decimal? FatGrams { get; }
}

/// <summary>A calorie log item refused for its own shape, naming the request's field it came from.</summary>
public sealed class FoodLogInputException(string field, string message) : Exception(message)
{
    public string Field { get; } = field;
}

/// <summary>A day's numbers: the calorie log's live items, plus a meal plan's daily log on a day the plan covers.</summary>
public sealed record FoodLogTotals(
    decimal Calories,
    decimal? ProteinGrams,
    decimal? CarbohydrateGrams,
    decimal? FatGrams,
    int Items,
    int ItemsWithoutMacros);

/// <summary>A meal plan's daily log as its day reads it (its <c>Selected*</c>), added to the calorie log's day.</summary>
public sealed record FoodLogMealPlanNumbers(decimal Calories, decimal ProteinGrams, decimal CarbohydrateGrams, decimal FatGrams);

/// <summary>
/// The calorie log's rules (NUT-016): an item's bounds, a list item's numbers, a day's live items and totals, what each
/// reader is shown, and the fingerprint a write's key is bound to.
/// </summary>
public static class FoodLogRule
{
    /// <summary>A typed name's longest, as an extra food's (NUT-012).</summary>
    public const int TypedNameMaximum = 200;

    /// <summary>A copied name's longest: a list item takes its food's name, which runs to 300 characters.</summary>
    public const int CopiedNameMaximum = 300;

    public const decimal AmountMaximum = 100_000m;

    public const decimal CaloriesMaximum = 20_000m;

    public const decimal MacroMaximum = 10_000m;

    /// <summary>A day's items at most, removed and corrected ones included, as an extra food's day (NUT-012).</summary>
    public const int ItemsPerDay = 50;

    /// <summary>The numbers are kept to six decimals and rounded only on screen.</summary>
    public const int Decimals = 6;

    public const string NameMessage = "Give the food a name of up to 200 characters.";

    public const string CaloriesMessage = "Give the calories, from 0 to 20,000.";

    public const string AmountMessage = "Give an amount above 0 and up to 100,000.";

    public const string AmountAndUnitMessage = "Give the amount with its unit, or neither.";

    public const string UnitMessage = "Choose grams, millilitres or servings.";

    public const string MacrosTogetherMessage = "Give protein, carbs and fat together, or none of them.";

    public const string MacroMessage = "Protein, carbs and fat each run from 0 to 10,000 g.";

    public const string ListOrTypedMessage = "Send a food from the list or one you type, not both.";

    public const string ListFoodMessage = "Choose a food from the list.";

    public const string TooMuchMessage = "That amount counts more than one item can hold. Log a smaller amount.";

    /// <summary>
    /// The item as sent, checked and normalized: with <paramref name="foodItemVersionId"/> a list item, which carries an
    /// amount in that version's own unit and nothing typed; without it a typed item, with its name and calories, an amount
    /// with its unit or neither, and protein, carbs and fat all three or none.
    /// </summary>
    /// <exception cref="FoodLogInputException">Naming the request's field.</exception>
    public static FoodLogInput Normalize(
        Guid? foodItemVersionId,
        string? name,
        decimal? calories,
        decimal? amount,
        FoodQuantityUnit? unit,
        decimal? proteinGrams,
        decimal? carbohydrateGrams,
        decimal? fatGrams)
    {
        if (foodItemVersionId is { } versionId)
        {
            if (versionId == Guid.Empty)
            {
                throw new FoodLogInputException("foodItemVersionId", ListFoodMessage);
            }

            if (name is not null || calories is not null || unit is not null ||
                proteinGrams is not null || carbohydrateGrams is not null || fatGrams is not null)
            {
                throw new FoodLogInputException("foodItemVersionId", ListOrTypedMessage);
            }

            return new FoodLogInput(versionId, null, Amount(amount ?? 0m), null, null, null, null, null);
        }

        var typedName = Name(name, TypedNameMaximum);
        var rounded = calories is { } kcal ? Round(kcal) : -1m;
        if (rounded < 0m || rounded > CaloriesMaximum)
        {
            throw new FoodLogInputException("calories", CaloriesMessage);
        }

        if (amount is null != unit is null)
        {
            throw new FoodLogInputException(amount is null ? "amount" : "unit", AmountAndUnitMessage);
        }

        if (unit is { } given && !Enum.IsDefined(given))
        {
            throw new FoodLogInputException("unit", UnitMessage);
        }

        (decimal? Value, string Field)[] macros = [(proteinGrams, "proteinGrams"), (carbohydrateGrams, "carbohydrateGrams"), (fatGrams, "fatGrams")];
        if (macros.Any(macro => macro.Value is null) && macros.Any(macro => macro.Value is not null))
        {
            throw new FoodLogInputException(macros.First(macro => macro.Value is null).Field, MacrosTogetherMessage);
        }

        return new FoodLogInput(
            null,
            typedName,
            amount is { } typedAmount ? Amount(typedAmount) : null,
            unit,
            rounded,
            Macro(proteinGrams, "proteinGrams"),
            Macro(carbohydrateGrams, "carbohydrateGrams"),
            Macro(fatGrams, "fatGrams"));
    }

    /// <summary>A typed item keeps what was typed.</summary>
    public static FoodLogItem Typed(FoodLogInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        if (input.FromList || input.Name is null || input.Calories is null)
        {
            throw new InvalidOperationException("Only a typed item is kept as typed.");
        }

        return new FoodLogItem(input.Name, null, input.Amount, input.Unit, input.Calories.Value, input.ProteinGrams, input.CarbohydrateGrams, input.FatGrams);
    }

    /// <summary>
    /// A list item (L113): the version's protein, carbs, fat and <see cref="FoodItemVersion.ComputedCalories"/> in
    /// proportion to the amount, in the version's own unit (nothing is converted, raw to cooked included), with the food's
    /// name copied as it is now. Its four numbers come from the list, so it keeps them on every tier (L111).
    /// </summary>
    /// <exception cref="FoodLogInputException">On <c>amount</c>, when the amount counts more than an item holds.</exception>
    public static FoodLogItem FromList(FoodLogInput input, string foodName, FoodItemVersion version)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(version);
        if (input.FoodItemVersionId != version.Id || input.Amount is not { } amount)
        {
            throw new InvalidOperationException("A list item is worked out from the version it names.");
        }

        var share = amount / version.BasisQuantity;
        var calories = Round(version.ComputedCalories * share);
        var protein = Round(version.ProteinGrams * share);
        var carbohydrate = Round(version.CarbohydrateGrams * share);
        var fat = Round(version.FatGrams * share);
        if (calories > CaloriesMaximum || protein > MacroMaximum || carbohydrate > MacroMaximum || fat > MacroMaximum)
        {
            throw new FoodLogInputException("amount", TooMuchMessage);
        }

        return new FoodLogItem(Name(foodName, CopiedNameMaximum), version.Id, amount, version.BasisUnit, calories, protein, carbohydrate, fat);
    }

    /// <summary>The items that still count: none a removal or a correction ended, oldest first.</summary>
    public static IReadOnlyList<FoodLogEntry> Live(IEnumerable<FoodLogEntry> entries, IEnumerable<FoodLogEntryRemoval> removals)
    {
        ArgumentNullException.ThrowIfNull(entries);
        ArgumentNullException.ThrowIfNull(removals);
        var ended = removals.Select(removal => removal.FoodLogEntryId).ToHashSet();
        return [.. entries.Where(entry => !ended.Contains(entry.Id)).OrderBy(entry => entry.CreatedAtUtc).ThenBy(entry => entry.Id)];
    }

    /// <summary>
    /// A day's totals of its live items, and of its meal plan's daily log on a day the plan covers. Under
    /// <see cref="FoodLogDetail.Calories"/> no protein, carbs or fat is given. <c>Items</c> counts the calorie log's own;
    /// <c>ItemsWithoutMacros</c> those typed with no protein, carbs or fat.
    /// </summary>
    public static FoodLogTotals Totals(IReadOnlyCollection<FoodLogEntry> live, FoodLogDetail detail, FoodLogMealPlanNumbers? mealPlan = null)
    {
        ArgumentNullException.ThrowIfNull(live);
        var calories = live.Sum(entry => entry.Calories) + (mealPlan?.Calories ?? 0m);
        var withoutMacros = live.Count(entry => !entry.HasMacros);
        if (detail != FoodLogDetail.CaloriesAndMacros)
        {
            return new FoodLogTotals(calories, null, null, null, live.Count, withoutMacros);
        }

        return new FoodLogTotals(
            calories,
            live.Sum(entry => entry.ProteinGrams ?? 0m) + (mealPlan?.ProteinGrams ?? 0m),
            live.Sum(entry => entry.CarbohydrateGrams ?? 0m) + (mealPlan?.CarbohydrateGrams ?? 0m),
            live.Sum(entry => entry.FatGrams ?? 0m) + (mealPlan?.FatGrams ?? 0m),
            live.Count,
            withoutMacros);
    }

    /// <summary>An item's protein, carbs and fat as its reader is shown them: none under <see cref="FoodLogDetail.Calories"/>.</summary>
    public static (decimal? ProteinGrams, decimal? CarbohydrateGrams, decimal? FatGrams) Shown(FoodLogEntry entry, FoodLogDetail detail)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return detail == FoodLogDetail.CaloriesAndMacros
            ? (entry.ProteinGrams, entry.CarbohydrateGrams, entry.FatGrams)
            : (null, null, null);
    }

    /// <summary>
    /// The SHA-256 fingerprint a write's key is bound to: the kind, the workspace, the caller's profile, the item it
    /// corrects or removes, the day of an add, and the food version or the trimmed name with the numbers as values (2 and
    /// 2.0 are one number). A correction and a removal carry no day: the item they name keeps its own.
    /// </summary>
    public static string Fingerprint(
        FoodLogCommandKind kind,
        Guid tenantId,
        Guid clientProfileId,
        Guid? entryId,
        DateOnly? day,
        FoodLogInput? input)
    {
        var canonical = new StringBuilder()
            .Append(kind switch
            {
                FoodLogCommandKind.Add => "add",
                FoodLogCommandKind.Correct => "correct",
                FoodLogCommandKind.Remove => "remove",
                _ => throw new ArgumentOutOfRangeException(nameof(kind)),
            })
            .Append('|').Append(tenantId.ToString("N"))
            .Append('|').Append(clientProfileId.ToString("N"))
            .Append('|').Append(entryId?.ToString("N") ?? "-")
            .Append('|').Append(day?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "-");
        if (input is not null)
        {
            canonical
                .Append('|').Append(input.FoodItemVersionId?.ToString("N") ?? "-")
                .Append('|').Append(input.Name is null ? "-" : Convert.ToBase64String(Encoding.UTF8.GetBytes(input.Name)))
                .Append('|').Append(Canonical(input.Amount))
                .Append('|').Append(input.Unit?.ToString() ?? "-")
                .Append('|').Append(Canonical(input.Calories))
                .Append('|').Append(Canonical(input.ProteinGrams))
                .Append('|').Append(Canonical(input.CarbohydrateGrams))
                .Append('|').Append(Canonical(input.FatGrams));
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical.ToString())));
    }

    /// <summary>The house week holding <paramref name="day"/>: its first day, from the workspace's week start.</summary>
    public static DateOnly WeekStart(DateOnly day, DayOfWeek weekStartsOn) =>
        day.AddDays(-(((int)day.DayOfWeek - (int)weekStartsOn + 7) % 7));

    private static string Name(string? value, int maximum)
    {
        var trimmed = (value ?? string.Empty).Trim();
        // PostgreSQL counts characters, not UTF-16 units, so the bound counts runes as its check does.
        var length = trimmed.EnumerateRunes().Count();
        if (length is 0 || length > maximum)
        {
            throw new FoodLogInputException("name", maximum == TypedNameMaximum ? NameMessage : "A food's name runs to 300 characters.");
        }

        return trimmed;
    }

    private static decimal Amount(decimal value)
    {
        var rounded = Round(value);
        return rounded > 0m && rounded <= AmountMaximum ? rounded : throw new FoodLogInputException("amount", AmountMessage);
    }

    private static decimal? Macro(decimal? value, string field)
    {
        if (value is not { } grams)
        {
            return null;
        }

        var rounded = Round(grams);
        return rounded is >= 0m and <= MacroMaximum ? rounded : throw new FoodLogInputException(field, MacroMessage);
    }

    private static decimal Round(decimal value) => decimal.Round(value, Decimals, MidpointRounding.AwayFromZero);

    private static string Canonical(decimal? value) =>
        value is { } number ? number.ToString("0.######", CultureInfo.InvariantCulture) : "-";
}
