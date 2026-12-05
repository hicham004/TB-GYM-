using Microsoft.AspNetCore.Identity;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Identity;

public sealed class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;

    public string PreferredCulture { get; set; } = "en-LB";

    public string PreferredThemeMode { get; set; } = "system";

    /// <summary>
    /// "Kilogram" or "Pound": the unit a person's own weigh-ins and progress charts start in. It
    /// never changes stored values (kilograms stay canonical, SYS-007) and is not a workspace setting.
    /// </summary>
    public string PreferredWeightUnit { get; set; } = "Kilogram";

    /// <summary>
    /// When the person first chose <see cref="PreferredWeightUnit"/> (T4, CLI-017); null while the default nobody
    /// chose stands, so the workout player still asks (TRN-016). Accounts already on pounds count as chosen.
    /// </summary>
    public DateTimeOffset? WeightUnitChosenAtUtc { get; set; }

    /// <summary>
    /// The person's wish to hide their weight line on their own Progress in TB Gym's own space (PRG-016, CX42a, the
    /// lead's call L98). It hides nothing on the server: weigh-ins are kept and read as before, and staff never read it.
    /// </summary>
    public bool HidesWeightLine { get; set; }

    public bool IsPlatformBlocked { get; set; }

    public DateTimeOffset CreatedAtUtc { get; set; }

    public DateTimeOffset UpdatedAtUtc { get; set; }
}

public static class SystemRoles
{
    public const string PlatformAdmin = "PlatformAdmin";
}

public sealed class IdentityModule : IModuleMarker
{
    public const string Name = "Identity";
}
