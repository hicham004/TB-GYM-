using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Tenancy;

public interface ITenantMembershipStore
{
    Task<IReadOnlyList<TenantMembershipSummary>> ListForUserAsync(Guid userId, CancellationToken cancellationToken);

    Task<TenantMembership?> FindActiveAsync(Guid tenantId, Guid userId, CancellationToken cancellationToken);
}

public interface IWorkspaceApplicationService
{
    Task<WorkspaceRegistrationResult> RegisterCoachAsync(
        RegisterCoachRequest request,
        CancellationToken cancellationToken);

    Task<WorkspaceDetails?> GetCurrentAsync(CancellationToken cancellationToken);

    Task<WorkspaceUpdateResult> UpdateCurrentAsync(
        UpdateWorkspaceRequest request,
        CancellationToken cancellationToken);

    /// <summary>The owner sets or clears the brand colours and the logo (GAM-005, MED-013).</summary>
    Task<WorkspaceUpdateResult> UpdateBrandAsync(
        UpdateWorkspaceBrandRequest request,
        CancellationToken cancellationToken);
}

/// <summary>
/// One of the caller's workspaces. The brand travels with it (GAM-005) so the app is drawn in the
/// coach's colours from its first frame, without a second request per workspace; the colours are
/// null while the workspace keeps TB Gym's, and the logo is fetched through its own media grant.
/// <paramref name="IsHouse"/> marks TB Gym's own coaching space (CLI-022); it travels only in the caller's own
/// memberships, so it tells a member which space is the house and tells nobody else that one exists.
/// </summary>
public sealed record TenantMembershipSummary(
    Guid TenantId,
    string TenantName,
    string TenantSlug,
    TenantRole Role,
    string? BrandColor = null,
    string? AccentColor = null,
    Guid? LogoAssetId = null,
    bool IsHouse = false);

/// <summary>
/// The coaches' registration form (T2c): no password and no documents. Both are given when the email is confirmed,
/// once the mailbox is proven (L1, CLI-010), on the page the emailed link opens.
/// </summary>
public sealed record RegisterCoachRequest(
    string DisplayName,
    string Email,
    string WorkspaceName,
    string TimeZoneId = "Asia/Beirut",
    string DefaultCulture = "en-LB",
    string DefaultCurrencyCode = "USD",
    DayOfWeek WeekStartsOn = DayOfWeek.Monday);

public sealed record WorkspaceRegistrationResult(
    WorkspaceRegistrationStatus Status,
    string Email,
    string? DevelopmentConfirmationUrl = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    bool EmailAvailable = true);

/// <summary>
/// The one answer to the coaches' form (T2c), alike whether the address was new, still waiting for its confirmation
/// or already had an account.
/// </summary>
/// <param name="DevelopmentConfirmationUrl">A new address's own link, from the capture adapter only; otherwise null.</param>
/// <param name="EmailAvailable">
/// False when this deployment sends no email at all (audit LOST-1): no confirmation link is coming, so the screen
/// must not say "check your email".
/// </param>
public sealed record CoachRegistrationResponse(
    string Email,
    string? DevelopmentConfirmationUrl,
    bool EmailAvailable);

public enum WorkspaceRegistrationStatus
{
    /// <summary>
    /// Answered alike (T2c): a new account and space were stored, the link went again to an account still waiting for
    /// its confirmation, or a confirmed account's owner was told.
    /// </summary>
    Accepted = 1,
    Invalid = 3,
}

/// <summary>
/// The workspace's settings, including the calendar date it currently is there.
/// </summary>
/// <remarks>
/// <paramref name="CurrentDate"/> is the workspace-local today, resolved on the server from
/// <c>IClock</c> through <paramref name="TimeZoneId"/>. It is carried here because every date rule
/// in the product is decided in the workspace frame and the browser's own calendar is not that
/// frame: a coach in Beirut just after midnight has a UTC date that is still yesterday, so a client
/// computing "today" locally would refuse a due date the server accepts, or offer one it refuses.
/// The server remains authoritative; this exists so the form agrees with it instead of guessing.
/// </remarks>
public sealed record WorkspaceDetails(
    Guid Id,
    string Name,
    string Slug,
    string TimeZoneId,
    string DefaultCulture,
    string DefaultCurrencyCode,
    DayOfWeek WeekStartsOn,
    DateOnly CurrentDate,
    uint Version,
    string? BrandColor = null,
    string? AccentColor = null,
    Guid? LogoAssetId = null);

public sealed record UpdateWorkspaceRequest(
    string Name,
    string TimeZoneId,
    string DefaultCulture,
    string DefaultCurrencyCode,
    DayOfWeek WeekStartsOn,
    uint Version);

/// <summary>
/// The whole brand at once: both colours or neither (TB Gym's), and the logo or none. A logo is a
/// ready logo upload of this workspace; saving one schedules every other logo upload for deletion.
/// </summary>
public sealed record UpdateWorkspaceBrandRequest(
    string? BrandColor,
    string? AccentColor,
    Guid? LogoAssetId,
    uint Version);

public sealed record WorkspaceUpdateResult(
    WorkspaceUpdateStatus Status,
    WorkspaceDetails? Workspace = null,
    IReadOnlyDictionary<string, string[]>? Errors = null);

public enum WorkspaceUpdateStatus
{
    Updated = 1,
    NotFound = 2,
    Invalid = 3,
    Conflict = 4,
}

public sealed class TenancyModule : IModuleMarker
{
    public const string Name = "Tenancy";
}
