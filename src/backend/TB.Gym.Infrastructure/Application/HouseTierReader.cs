using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Which of the house's tiers a client is on today (SUB-019): read on the server from the house's plans that grant
/// today, never worked out in a browser. Who the client is decides first, as feature access does (SUB-009): someone
/// who left, whose membership is not active, or who is blocked on the platform or by the house is on no tier.
/// </summary>
internal sealed class HouseTierReader(
    GymDbContext dbContext,
    ITenantContext tenantContext,
    ICoachingFeatureAccessService featureAccess,
    IClock clock)
{
    internal const string TiersTag = "House tiers: the house's plans that grant today";

    /// <summary>The tier of a client of the workspace in scope; null outside the house.</summary>
    public Task<HouseTier?> TierAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        TierAsync(clientProfileId, decisions: null, cancellationToken);

    /// <summary>
    /// The same tier, from the feature access decisions the caller already read for this client in the workspace in
    /// scope (<see cref="ICoachingFeatureAccessService.EvaluateAllAsync"/>), so a read that needs both asks once.
    /// </summary>
    public async Task<HouseTier?> TierAsync(
        Guid clientProfileId,
        IReadOnlyList<FeatureAccessDecision>? decisions,
        CancellationToken cancellationToken) =>
        (await TierTodayAsync(clientProfileId, decisions, cancellationToken)).Tier;

    /// <summary>
    /// The tier of a self-directed trainee with the house's day it was read on (CLI-032: the first run's due reads that
    /// day, so the own profile asks the house's zone once); both null, with nothing read, for anyone who is not
    /// self-directed, and the day null outside the house.
    /// </summary>
    public async Task<(HouseTier? Tier, DateOnly? Today)> TraineeTierTodayAsync(
        Guid clientProfileId,
        bool isSelfDirected,
        CancellationToken cancellationToken) =>
        isSelfDirected ? await TierTodayAsync(clientProfileId, decisions: null, cancellationToken) : (null, null);

    private async Task<(HouseTier? Tier, DateOnly? Today)> TierTodayAsync(
        Guid clientProfileId,
        IReadOnlyList<FeatureAccessDecision>? decisions,
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return (null, null);
        }

        var tenantId = tenantContext.TenantId;
        var house = await dbContext.Tenants.AsNoTracking()
            .Where(tenant => tenant.Id == tenantId && tenant.IsHouse && tenant.IsActive)
            .Select(tenant => new { tenant.TimeZoneId })
            .SingleOrDefaultAsync(cancellationToken);
        if (house is null)
        {
            return (null, null);
        }

        var today = PaymentDay.Of(clock.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(house.TimeZoneId));
        decisions ??= await featureAccess.EvaluateAllAsync(tenantId, clientProfileId, cancellationToken);
        if (Excluded(decisions))
        {
            return (null, today);
        }

        var tiers = await GrantingTiersAsync([clientProfileId], today, cancellationToken);
        return (tiers[clientProfileId], today);
    }

    /// <summary>
    /// The tiers of several clients of the house at once (SUB-019), for a read that already holds the house's day and
    /// each client's feature access decisions (<see cref="ICoachingFeatureAccessService.EvaluateManyAsync"/>): one
    /// tagged command however many clients, none for an empty set. A client whose membership is not active, or who is
    /// blocked on the platform or by the house, is on no tier, as <see cref="TierAsync(Guid, CancellationToken)"/> says.
    /// The caller has checked that the workspace in scope is the house.
    /// </summary>
    public async Task<IReadOnlyDictionary<Guid, HouseTier?>> TiersAsync(
        IReadOnlyCollection<Guid> clientProfileIds,
        IReadOnlyDictionary<Guid, IReadOnlyList<FeatureAccessDecision>> decisions,
        DateOnly houseToday,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(clientProfileIds);
        ArgumentNullException.ThrowIfNull(decisions);
        var eligible = clientProfileIds
            .Distinct()
            .Where(id => !decisions.TryGetValue(id, out var own) || !Excluded(own))
            .ToArray();
        var tiers = eligible.Length == 0
            ? new Dictionary<Guid, HouseTier?>()
            : await GrantingTiersAsync(eligible, houseToday, cancellationToken);
        return clientProfileIds.Distinct().ToDictionary(id => id, id => tiers.GetValueOrDefault(id));
    }

    /// <summary>
    /// Whether the house coaches this client today (<see cref="HouseTierRule.CoachesTheTrainee"/>): a self-directed
    /// trainee on Max. False, with nothing read, for anyone who is not self-directed.
    /// </summary>
    public async Task<bool> CoachedOnMaxAsync(
        Guid clientProfileId,
        bool isSelfDirected,
        CancellationToken cancellationToken) =>
        HouseTierRule.CoachesTheTrainee(await TraineeTierAsync(clientProfileId, isSelfDirected, cancellationToken));

    /// <summary>
    /// The tier of a self-directed trainee (SUB-019, CLI-026), as <see cref="TierAsync(Guid, CancellationToken)"/> reads
    /// it; null, with nothing read, for anyone who is not self-directed, so a coach's client the house invited is on no
    /// tier whatever plan the staff booked them.
    /// </summary>
    public async Task<HouseTier?> TraineeTierAsync(
        Guid clientProfileId,
        bool isSelfDirected,
        CancellationToken cancellationToken) =>
        isSelfDirected ? await TierAsync(clientProfileId, cancellationToken) : null;

    /// <summary>The tier as the Clients module names it (<see cref="TraineeTier"/>), which the own profile carries.</summary>
    public static TraineeTier? ToTraineeTier(HouseTier? tier) => tier switch
    {
        null => null,
        HouseTier.Free => TraineeTier.Free,
        HouseTier.ProPlus => TraineeTier.ProPlus,
        HouseTier.Max => TraineeTier.Max,
        _ => throw new InvalidOperationException($"No trainee tier names the house tier {tier}."),
    };

    /// <summary>
    /// Whether nobody coaches this client today (CLI-026): a self-directed trainee whom Max does not coach, who has no
    /// coach to be named or to speak in their notices (NOT-006). False, with nothing read, for anyone not self-directed.
    /// </summary>
    public async Task<bool> UncoachedTraineeAsync(
        Guid clientProfileId,
        bool isSelfDirected,
        CancellationToken cancellationToken) =>
        isSelfDirected && !await CoachedOnMaxAsync(clientProfileId, isSelfDirected: true, cancellationToken);

    /// <summary>
    /// Whether a client of the house is held to Free's limits today (PRG-015, TRN-036): on Free by the tier read, and no
    /// plan of the house without a tier paid for covers <paramref name="houseToday"/>, since such a plan, a pack too,
    /// leaves the tier read on Free though the trainee has paid. A client on no tier is not held.
    /// </summary>
    public async Task<bool> HeldToFreeAsync(
        Guid clientProfileId,
        DateOnly houseToday,
        IReadOnlyList<FeatureAccessDecision>? decisions,
        CancellationToken cancellationToken) =>
        await TierAsync(clientProfileId, decisions, cancellationToken) == HouseTier.Free &&
        !await UntieredPaidPlanGrantsAsync(clientProfileId, houseToday, cancellationToken);

    /// <summary>
    /// Whether a plan of the house with no tier, priced above nothing, active and paid in full, covers
    /// <paramref name="today"/>: read as the tier read reads a plan (SUB-019), receipts against the price.
    /// </summary>
    internal Task<bool> UntieredPaidPlanGrantsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken) =>
        dbContext.ClientEnrollments.AsNoTracking()
            .Where(enrollment =>
                enrollment.ClientProfileId == clientProfileId &&
                enrollment.HouseTier == null &&
                enrollment.Status == EnrollmentStatus.Active &&
                enrollment.PriceAmount > 0m &&
                enrollment.StartDate <= today &&
                today < enrollment.EndDateExclusive)
            .AnyAsync(
                enrollment =>
                    (dbContext.PaymentRecords
                        .Where(payment =>
                            payment.EnrollmentId == enrollment.Id &&
                            payment.Operation == PaymentOperation.Receipt)
                        .Sum(payment => (decimal?)payment.Amount) ?? 0m) >= enrollment.PriceAmount,
                cancellationToken);

    private static bool Excluded(IReadOnlyList<FeatureAccessDecision> decisions) =>
        decisions.Any(decision => decision.Reason is
            FeatureAccessReason.MembershipInactive or
            FeatureAccessReason.PlatformBlocked or
            FeatureAccessReason.RelationshipBlocked);

    private async Task<Dictionary<Guid, HouseTier?>> GrantingTiersAsync(
        IReadOnlyCollection<Guid> clientProfileIds,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var candidates = await dbContext.ClientEnrollments.AsNoTracking()
            .TagWith(TiersTag)
            .Where(enrollment =>
                clientProfileIds.Contains(enrollment.ClientProfileId) &&
                enrollment.HouseTier != null &&
                enrollment.StartDate <= today &&
                today < enrollment.EndDateExclusive)
            .Select(enrollment => new
            {
                enrollment.ClientProfileId,
                Tier = enrollment.HouseTier!.Value,
                enrollment.StartDate,
                enrollment.EndDateExclusive,
                enrollment.Status,
                enrollment.PriceAmount,
                Paid = dbContext.PaymentRecords
                    .Where(payment =>
                        payment.EnrollmentId == enrollment.Id &&
                        payment.Operation == PaymentOperation.Receipt)
                    .Sum(payment => (decimal?)payment.Amount) ?? 0m,
            })
            .ToListAsync(cancellationToken);
        var byClient = candidates.ToLookup(item => item.ClientProfileId);
        return clientProfileIds.Distinct().ToDictionary(
            id => id,
            id => HouseTierRule.TierOn(
                byClient[id].Select(item => new HouseTierCandidate(
                    item.Tier,
                    item.StartDate,
                    item.EndDateExclusive,
                    item.Status,
                    item.PriceAmount,
                    item.Paid)),
                today,
                relationshipBlocked: false));
    }
}
