using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Invitations;

/// <remarks>
/// Every list, resend and revoke names the <see cref="InvitationKind"/> its route serves, so the
/// client-invitation routes a Coach can reach never touch a coach invitation, which only the owner's
/// team routes can. A Coach sees and manages only the client invitations assigned to them.
/// </remarks>
public interface IInvitationApplicationService
{
    Task<IReadOnlyList<InvitationSummary>> ListAsync(InvitationKind kind, CancellationToken cancellationToken);

    Task<InvitationCommandResult> CreateAsync(
        CreateClientInvitationRequest request,
        CancellationToken cancellationToken);

    Task<InvitationCommandResult> CreateCoachAsync(
        CreateCoachInvitationRequest request,
        CancellationToken cancellationToken);

    Task<InvitationCommandResult> ResendAsync(
        InvitationKind kind,
        Guid invitationId,
        ResendClientInvitationRequest request,
        CancellationToken cancellationToken);

    Task<InvitationCommandResult> RevokeAsync(
        InvitationKind kind,
        Guid invitationId,
        RevokeClientInvitationRequest request,
        CancellationToken cancellationToken);

    Task<PublicInvitationDetails?> GetPublicAsync(string token, CancellationToken cancellationToken);

    Task<InvitationAcceptanceResult> AcceptAsync(
        AcceptClientInvitationRequest request,
        CancellationToken cancellationToken);
}

/// <summary>
/// The narrow, Invitations-owned contract by which a materializing dispatcher learns whether one
/// logical send is still authorized, and where it goes.
/// </summary>
/// <remarks>
/// It exists so the action-mail dispatcher never re-derives invitation eligibility itself and never
/// reads another module's tables to find an address. The invitee may not be a member of the workspace
/// — that is what an invitation is for — so membership is precisely the wrong authorization here; the
/// invitation aggregate is the authority, and this contract is its answer.
/// <para>
/// It is deliberately re-evaluated immediately before a token is minted. A committed claim is a lease
/// on work, never durable permission to mail somebody a credential: an invitation revoked, accepted,
/// expired, retargeted or superseded by a deliberate resend in the meantime must stop the send.
/// </para>
/// </remarks>
public interface IInvitationMailAuthorization
{
    Task<InvitationMailAuthorization> AuthorizeAsync(
        Guid tenantId,
        Guid invitationId,
        int logicalSendGeneration,
        CancellationToken cancellationToken);
}

/// <summary>
/// The answer: either an authorized send with its current recipient and expiry, or a stable
/// suppression code and nothing else.
/// </summary>
/// <remarks>
/// The address is returned for use in memory during one materialization and is never persisted by the
/// caller. When <see cref="IsAuthorized"/> is false, no address is returned at all.
/// </remarks>
public sealed record InvitationMailAuthorization(
    bool IsAuthorized,
    string? SuppressionCode = null,
    string? RecipientAddress = null,
    DateTimeOffset? ExpiresAtUtc = null,
    InvitationKind Kind = InvitationKind.Client)
{
    public static InvitationMailAuthorization Allowed(
        string recipientAddress,
        DateTimeOffset expiresAtUtc,
        InvitationKind kind = InvitationKind.Client) =>
        new(true, null, recipientAddress, expiresAtUtc, kind);

    public static InvitationMailAuthorization Refused(string suppressionCode) =>
        new(false, suppressionCode);
}

/// <summary>Drains due invitation action-mail requests.</summary>
public interface IInvitationActionMailDispatchService
{
    Task<InvitationActionMailDispatchOutcome> DispatchDueAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Materializes one specific request, now, if it is still claimable. The development capture path
    /// and the tests use it; it runs the same sequence a sweep does.
    /// </summary>
    Task<InvitationActionMailDispatchOutcome> DispatchRequestAsync(
        Guid tenantId,
        Guid requestId,
        CancellationToken cancellationToken);
}

public sealed record InvitationActionMailDispatchOutcome(
    int Claimed = 0,
    int Materialized = 0,
    int Suppressed = 0,
    int Retried = 0,
    int DeadLettered = 0,
    int Reclaimed = 0)
{
    public int Total => Materialized + Suppressed + Retried + DeadLettered + Reclaimed;

    public InvitationActionMailDispatchOutcome Add(InvitationActionMailDispatchOutcome other) =>
        new(
            Claimed + other.Claimed,
            Materialized + other.Materialized,
            Suppressed + other.Suppressed,
            Retried + other.Retried,
            DeadLettered + other.DeadLettered,
            Reclaimed + other.Reclaimed);
}

/// <summary>The stable source codes an invitation action-mail request may record.</summary>
public static class InvitationActionMailSources
{
    /// <summary>The first send, created with the invitation itself.</summary>
    public const string Creation = "invitation-created";

    /// <summary>A coach or owner deliberately pressed Resend.</summary>
    public const string DeliberateResend = "invitation-resend";
}

public sealed record CreateClientInvitationRequest(
    string Email,
    string FirstName,
    string LastName,
    string? PhoneNumber,
    DateOnly? BirthDate,
    Guid? IdempotencyKey = null);

/// <summary>The owner invites a coach. The names only label the invitation on the team page.</summary>
public sealed record CreateCoachInvitationRequest(
    string Email,
    string FirstName,
    string LastName,
    Guid? IdempotencyKey = null);

/// <summary>
/// A deliberate resend.
/// </summary>
/// <remarks>
/// Both fields are required, and both are security-relevant rather than ergonomic. The key makes two
/// concurrent presses converge on one new generation instead of racing to create two, and the version
/// makes a resend issued against a stale view of the invitation — one that has since been revoked,
/// accepted or already resent — conflict rather than silently kill a link somebody is holding.
/// </remarks>
public sealed record ResendClientInvitationRequest(Guid IdempotencyKey, uint Version);

/// <summary>A revocation, with the same optimistic-concurrency requirement and for the same reason.</summary>
public sealed record RevokeClientInvitationRequest(uint Version);

/// <param name="LegalDocumentIds">
/// The legal documents in force the person ticked (CLI-010, audit INV-3): those of the platform they have
/// not accepted yet and those of this coaching space. None is needed while none is published.
/// </param>
public sealed record AcceptClientInvitationRequest(
    string Token,
    string? DisplayName,
    string? Password,
    IReadOnlyList<Guid>? LegalDocumentIds = null);

public sealed record InvitationSummary(
    Guid Id,
    string Email,
    string FirstName,
    string LastName,
    InvitationStatus Status,
    DateTimeOffset ExpiresAtUtc,
    int SendCount,
    int LogicalSendGeneration,
    DateTimeOffset CreatedAtUtc,
    uint Version,
    string? DevelopmentActionUrl = null,
    InvitationKind Kind = InvitationKind.Client);

/// <summary>
/// What the holder of a working link may see. <c>TimeZoneId</c> is the workspace's, so the page says when
/// the link stops working on the workspace's clock, as its coach's pages do (audit COACH-6).
/// </summary>
/// <param name="RequiresExistingAccountSignIn">The invited email has a confirmed account, and it is not the caller's.</param>
/// <param name="RequiresEmailConfirmation">
/// The invited email has an account still waiting for its confirmation (T2c, E18): it is confirmed first, with its
/// own link, and the invitation accepted after. Only the link's holder, who reads the mailbox, is told.
/// </param>
public sealed record PublicInvitationDetails(
    string WorkspaceName,
    string Email,
    string FirstName,
    string LastName,
    InvitationStatus Status,
    DateTimeOffset ExpiresAtUtc,
    bool RequiresExistingAccountSignIn,
    bool RequiresEmailConfirmation,
    string TimeZoneId,
    InvitationKind Kind = InvitationKind.Client);

/// <summary>
/// An invitation command's outcome. A conflict carries its own reason and sentence (audit COACH-8):
/// six situations used to share one sentence that fitted none of them.
/// </summary>
public sealed record InvitationCommandResult(
    InvitationCommandStatus Status,
    InvitationSummary? Invitation = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? ConflictCode = null,
    string? ConflictMessage = null)
{
    public static InvitationCommandResult Conflict(string code, string message) =>
        new(InvitationCommandStatus.Conflict, ConflictCode: code, ConflictMessage: message);
}

/// <summary>The reasons an invitation command is refused as a conflict.</summary>
public static class InvitationConflictCodes
{
    /// <summary>The email is a current client's, one the inviter coaches or, for the owner, anyone's.</summary>
    public const string AlreadyClient = "invitation_already_client";

    /// <summary>The email is a member of the team, or a former coach, which the owner is told.</summary>
    public const string AlreadyTeam = "invitation_already_team";

    /// <summary>A former client invited as a coach (CLI-016).</summary>
    public const string FormerClient = "invitation_former_client";

    /// <summary>An invitation to the email is still waiting.</summary>
    public const string Pending = "invitation_pending";

    /// <summary>
    /// A coach's answer for an email that belongs to somebody they cannot see: it says the email is taken,
    /// never by whom or as what.
    /// </summary>
    public const string EmailInUse = "invitation_email_in_use";

    /// <summary>The invitation changed after the caller read it: a stale version or a concurrent write.</summary>
    public const string Changed = "invitation_changed";

    public const string Expired = "invitation_expired";

    public const string AlreadyAccepted = "invitation_already_accepted";

    public const string AlreadyCancelled = "invitation_already_cancelled";

    public const string IdempotencyKeyReused = "idempotency_key_reused";
}

public enum InvitationCommandStatus
{
    Success = 1,
    NotFound = 2,
    Invalid = 3,
    Conflict = 4,
}

public sealed record InvitationAcceptanceResult(
    InvitationAcceptanceStatus Status,
    Guid? TenantId = null,
    Guid? ClientProfileId = null,
    bool SignedIn = false,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    InvitationKind Kind = InvitationKind.Client);

/// <summary>
/// <see cref="ClientProfileId"/> is present for an accepted client invitation and absent for a coach
/// invitation, which creates a membership and no client profile.
/// </summary>
public sealed record InvitationAcceptanceResponse(
    Guid TenantId,
    Guid? ClientProfileId,
    bool SignedIn,
    InvitationKind Kind);

public enum InvitationAcceptanceStatus
{
    Accepted = 1,
    ExistingAccountSignInRequired = 2,
    WrongSignedInAccount = 3,
    /// <summary>Unknown, spent, expired or cancelled: one answer, so a link says nothing about what it was.</summary>
    InvalidOrExpired = 4,
    Invalid = 6,
    Conflict = 7,
    /// <summary>A legal document in force was not named, or one named has since been replaced.</summary>
    LegalAcceptanceRequired = 8,

    /// <summary>
    /// The invited email has an account still waiting for its confirmation (T2c, E18): it is confirmed first, with its
    /// own link, which also chooses its password; nothing is written here and the invitation keeps waiting.
    /// </summary>
    ExistingAccountConfirmationRequired = 9,
}

public sealed class InvitationsModule : IModuleMarker
{
    public const string Name = "Invitations";
}
