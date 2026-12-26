namespace TB.Gym.Modules.Subscriptions;

/// <summary>
/// The house's tiers as a person reads them (SUB-019; the owner's Q3, 2 December 2026): Free, Pro and Max, the server's
/// one source for every sentence of Subscriptions and Infrastructure that names a tier. The screens keep their own
/// copy in <c>core/i18n/house-tier-names.ts</c>. <see cref="HouseTier.ProPlus"/> stays the code's name, in the database,
/// the API, query values, settings and logs: "Pro" is only what a person reads. The plans' own names are data staff
/// type in Plans you sell, and nothing here renames them.
/// </summary>
public static class HouseTierNames
{
    public const string Free = "Free";

    /// <summary>
    /// The name of <see cref="HouseTier.ProPlus"/>, whose line is "TB Gym's programs and meal plans" (MP4f, 26 December
    /// 2026), with the app's maths (decision 32).
    /// </summary>
    public const string Pro = "Pro";

    public const string Max = "Max";

    public static string Of(HouseTier tier) => tier switch
    {
        HouseTier.Free => Free,
        HouseTier.ProPlus => Pro,
        HouseTier.Max => Max,
        _ => throw new ArgumentOutOfRangeException(nameof(tier), tier, "The house has no such tier."),
    };
}
