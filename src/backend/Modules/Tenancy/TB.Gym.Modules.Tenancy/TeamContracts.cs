namespace TB.Gym.Modules.Tenancy;

/// <summary>
/// The owner's view of the people who coach in this workspace. See ADR 0026.
/// </summary>
public interface ITeamApplicationService
{
    /// <summary>The active Owner and Coaches, with how many clients each is assigned.</summary>
    Task<IReadOnlyList<TeamMemberSummary>> ListMembersAsync(CancellationToken cancellationToken);

    /// <summary>
    /// The team as every member of staff sees it (critique B3a): the active Owner and Coaches, each
    /// with their name, role and the day they joined. No email, invitation or client count: those stay
    /// the owner's, on the members list.
    /// </summary>
    Task<IReadOnlyList<TeamRosterMember>> ListRosterAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Removes a coach. Their clients and pending client invitations are left waiting for a coach in the
    /// same transaction (C8, CLI-014): the owner does not get them automatically, and nothing about the
    /// clients is deleted. Only when the owner ticks <see cref="RemoveCoachRequest.TakeClients"/> does the same
    /// transaction give them to the owner instead, as reassignments (the review fix plan's F5). The result counts
    /// those left waiting, or those the owner took.
    /// </summary>
    Task<CoachRemovalResult> RemoveCoachAsync(
        Guid coachUserId,
        RemoveCoachRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The signed-in coach leaves the team themselves (ADR 0027). The same effect as a removal —
    /// their clients and pending client invitations wait for a coach — recorded as a resignation.
    /// The owner cannot resign; a workspace always has one.
    /// </summary>
    Task<CoachRemovalResult> ResignAsync(CancellationToken cancellationToken);
}

public sealed record TeamMemberSummary(
    Guid UserId,
    string DisplayName,
    string Email,
    TenantRole Role,
    int AssignedClientCount,
    DateTimeOffset JoinedAtUtc,
    uint Version);

/// <summary>
/// One member of staff on the team every coach can read: who, in which role, since when, and whether
/// it is the caller, said rather than shown by an id.
/// </summary>
public sealed record TeamRosterMember(string DisplayName, TenantRole Role, DateTimeOffset JoinedAtUtc, bool IsYou);

/// <summary>
/// The membership version the owner saw, so a stale screen conflicts instead of acting, and whether the owner takes
/// the coach's clients and pending client invitations themselves in the same step (the review fix plan's F5): false
/// unless the owner ticked it, since the owner never gets them automatically (C8).
/// </summary>
public sealed record RemoveCoachRequest(uint Version, bool TakeClients = false);

/// <summary>
/// How a coach's leaving went. The Reassigned counts are of the clients and pending client invitations it left
/// waiting for a coach (CLI-014), their names predating waiting; the Taken counts of those the owner took in the same
/// step (F5). One pair is always zero.
/// </summary>
public sealed record CoachRemovalResult(
    CoachRemovalStatus Status,
    int ReassignedClientCount = 0,
    int ReassignedInvitationCount = 0,
    int TakenClientCount = 0,
    int TakenInvitationCount = 0);

/// <summary>
/// The clients and pending client invitations a coach's leaving left waiting for a coach (CLI-014), and those the owner
/// took in the same step (F5); a resignation never takes any.
/// </summary>
public sealed record CoachRemovalResponse(
    int ReassignedClientCount,
    int ReassignedInvitationCount,
    int TakenClientCount,
    int TakenInvitationCount);

public enum CoachRemovalStatus
{
    Removed = 1,
    NotFound = 2,
    Conflict = 3,
}
