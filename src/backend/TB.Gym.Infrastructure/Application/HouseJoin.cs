using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The steps every way into the house shares (CLI-024): the locks, where a person stands with the house, and the join
/// itself. The API's sign-up and confirmation use it, and so does the Worker's admission of sign-ups that waited for a
/// place (D13, T1a), so a person let in by the Worker gets exactly what one let in at a confirmation gets.
/// </summary>
/// <remarks>
/// Locks, always in this order: the account's own waiting sign-up row, then the house's advisory lock, then (inside
/// <see cref="JoinAsync"/>) the house Coach's membership. Every caller takes them in that order, so none of them can
/// wait on another.
/// </remarks>
internal sealed class HouseJoin(
    GymDbContext dbContext,
    HouseFreePlan freePlan,
    ILogger<HouseJoin> logger)
{
    private static readonly Action<ILogger, Exception?> LogFreeNameTaken =
        LoggerMessage.Define(
            LogLevel.Warning,
            new EventId(6415, "TraineeFreePlanNameTaken"),
            "A trainee joined the house without Free: the house sells a plan of its own under Free's name. The Free plan sweep starts it once that plan is renamed.");

    /// <summary>
    /// The house's week holding an instant, in the house's own time and from its own first day of the week.
    /// </summary>
    public static TraineeSignUpWeek WeekOf(Tenant house, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(house);
        return TraineeSignUpRule.WeekOf(now, TimeZoneInfo.FindSystemTimeZoneById(house.TimeZoneId), house.WeekStartsOn);
    }

    /// <summary>
    /// Takes the row lock a confirmation, a signed-in join, the sweep and the admission all take first, on the
    /// account's waiting sign-up when it has one. Runs inside the caller's transaction.
    /// </summary>
    public Task LockWaitingAsync(Guid userId, CancellationToken cancellationToken) =>
        dbContext.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM tenancy."TraineeSignUps" WHERE "UserId" = {userId} AND "ConfirmedAtUtc" IS NULL FOR UPDATE /* trainee-sign-up */""",
            cancellationToken);

    /// <summary>
    /// One place of the house's week given at a time, held from the week's count to the commit
    /// (<see cref="TraineeSignUpService.SignUpLockKey"/>).
    /// </summary>
    public async Task LockHouseAsync(CancellationToken cancellationToken) =>
        await dbContext.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({TraineeSignUpService.SignUpLockKey}) /* house-sign-up */",
            cancellationToken);

    /// <summary>
    /// The person's one membership row in the house, and where they stand: whoever is part of it today is
    /// refused; a former coach or owner of its team is refused, since their one row is a team member's; a former
    /// client whose coaching the house ended, or who left while the house had blocked their access, is refused,
    /// since coming back is then the house's choice (an invitation, CLI-016), never the person's own; a former
    /// client who simply left rejoins on the row they had (ADR 0027); and anybody else may join.
    /// </summary>
    /// <remarks>Reads inside the house's scope: the caller has set the house as the tenant.</remarks>
    public async Task<(TenantMembership? Membership, HouseStanding Standing)> StandingAsync(
        Guid houseId,
        ApplicationUser user,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var membership = await dbContext.TenantMemberships.SingleOrDefaultAsync(
            item => item.TenantId == houseId && item.UserId == user.Id,
            cancellationToken);
        // Only a current profile is the person's: an ended one stays as it is.
        var hasProfile = await dbContext.ClientProfiles.AnyAsync(
            profile => profile.ReleasedAtUtc == null &&
                (profile.UserId == user.Id || profile.NormalizedEmail == user.NormalizedEmail),
            cancellationToken);
        if (hasProfile)
        {
            return (membership, HouseStanding.AlreadyPart);
        }

        if (membership is null)
        {
            return (null, HouseStanding.MayJoin);
        }

        if (membership.Status != MembershipStatus.Removed)
        {
            return (membership, HouseStanding.AlreadyPart);
        }

        if (membership.Role != TenantRole.Client)
        {
            return (membership, HouseStanding.FormerStaff);
        }

        // The block is frozen on the ended record as it stood when the relationship ended (ADR 0027).
        var ended = await dbContext.ClientProfiles
            .AsNoTracking()
            .Where(profile => profile.UserId == user.Id && profile.ReleasedAtUtc != null)
            .OrderByDescending(profile => profile.ReleasedAtUtc)
            .ThenByDescending(profile => profile.Id)
            .Select(profile => new { profile.Id, profile.IsCoachBlocked })
            .FirstOrDefaultAsync(cancellationToken);
        if (ended is not null &&
            (ended.IsCoachBlocked ||
             await dbContext.ClientRelationshipEvents.AsNoTracking().AnyAsync(
                 item => item.ClientProfileId == ended.Id &&
                         item.EventType == ClientRelationshipEventType.Released,
                 cancellationToken)))
        {
            return (membership, HouseStanding.EndedByTheHouse);
        }

        return (membership, HouseStanding.MayJoin);
    }

    /// <summary>
    /// The membership, the self-directed profile and the first entry of its coach history, added to the caller's
    /// unit of work. The record names the house's Coach, or nobody while the house has none (ADR 0026, CLI-024).
    /// </summary>
    public async Task<ClientProfile> JoinAsync(
        Guid houseId,
        ApplicationUser user,
        TenantMembership? membership,
        string firstName,
        string lastName,
        DateOnly birthDate,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var coachUserId = await HouseCoachAsync(houseId, cancellationToken);
        var profile = ClientProfile.CreateForHouseSignUp(
            houseId,
            user.Id,
            coachUserId,
            firstName,
            lastName,
            user.Email!,
            birthDate);
        if (membership is not null)
        {
            membership.RejoinAsClient();
        }
        else
        {
            dbContext.TenantMemberships.Add(TenantMembership.Create(houseId, user.Id, TenantRole.Client));
        }

        dbContext.ClientProfiles.Add(profile);
        dbContext.ClientCoachAssignments.Add(ClientCoachAssignment.ForSignUp(houseId, profile.Id, coachUserId, now));
        dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
            houseId,
            profile.Id,
            ClientChangeSource.SignUp,
            [nameof(ClientProfile.UserId), nameof(ClientProfile.Email)]));

        // Free starts the day they join, in the same unit of work (SUB-019). A plan of the staff's own already sold
        // under Free's name stops it here without stopping the join: the sweep starts Free once that plan is renamed.
        var house = await dbContext.Tenants.AsNoTracking().SingleAsync(tenant => tenant.Id == houseId, cancellationToken);
        try
        {
            await freePlan.StartAsync(house, profile.Id, now, cancellationToken);
        }
        catch (ProductNameTakenException)
        {
            LogFreeNameTaken(logger, null);
        }

        return profile;
    }

    /// <summary>
    /// The house's Coach: the active Coach who joined its team first, or nobody while it has none, and the trainee
    /// waits for one (CLI-024; C8: the Owner never gets clients automatically). Locked like any assignment, so a
    /// removal under way commits first or waits, and one that took that Coach leaves the trainee waiting too.
    /// </summary>
    private async Task<Guid?> HouseCoachAsync(Guid houseId, CancellationToken cancellationToken)
    {
        var coachUserId = await dbContext.TenantMemberships
            .AsNoTracking()
            .Where(membership =>
                membership.TenantId == houseId &&
                membership.Role == TenantRole.Coach &&
                membership.Status == MembershipStatus.Active)
            .OrderBy(membership => membership.CreatedAtUtc)
            .ThenBy(membership => membership.Id)
            .Select(membership => (Guid?)membership.UserId)
            .FirstOrDefaultAsync(cancellationToken);
        return await CoachTeam.ResolveStartingCoachAsync(dbContext, houseId, coachUserId, cancellationToken);
    }
}

/// <summary>Where a person stands with the house, for a way in (<see cref="HouseJoin.StandingAsync"/>).</summary>
internal enum HouseStanding
{
    MayJoin,
    AlreadyPart,
    FormerStaff,
    EndedByTheHouse,
}
