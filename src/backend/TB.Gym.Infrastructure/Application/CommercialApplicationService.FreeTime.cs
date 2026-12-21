using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Free time after a coaching plan (SUB-023, ADR 0051; the review fix plan's F11, decision C of 2026-12-20): one step
/// makes a free plan under the same plan, on an option of its own that is never for sale, from the day after the plan's
/// last day. No receipt, credit or refund, and the plan it follows does not change.
/// </summary>
internal sealed partial class CommercialApplicationService
{
    public async Task<CommercialCommandResult> GiveFreeTimeAsync(
        Guid enrollmentId,
        GiveFreeTimeRequest request,
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } actorId)
        {
            return NotFound();
        }

        // Whoever may start a plan for the client (ADR 0026): another coach's client is a missing one, and a released
        // client's record takes no change (ADR 0027).
        var clientProfileId = await dbContext.ClientEnrollments.AsNoTracking()
            .Where(item => item.Id == enrollmentId)
            .Select(item => (Guid?)item.ClientProfileId)
            .SingleOrDefaultAsync(cancellationToken);
        if (clientProfileId is not { } clientId ||
            await coachClientScope.ExcludesFromManagingAsync(clientId, cancellationToken))
        {
            return NotFound();
        }

        await coachClientScope.EnsureNotReleasedAsync(clientId, cancellationToken);
        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "An idempotency key is required.");
        }

        // A retry answers the row it made, whatever became of the plan since (SUB-011).
        if (await FreeTimeReplayAsync(enrollmentId, request, cancellationToken) is { } replay)
        {
            return replay;
        }

        if (FreeTimeRule.LengthProblem(request.DurationCount, request.DurationUnit) is { } lengthProblem)
        {
            return Invalid("durationCount", lengthProblem);
        }

        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                // The plan's row lock: a second free time after it waits here, then reads the first as a later plan.
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM subscriptions.\"ClientEnrollments\" WHERE \"TenantId\" = {tenantContext.TenantId} AND \"Id\" = {enrollmentId} FOR UPDATE",
                    cancellationToken);
                if (await FreeTimeReplayAsync(enrollmentId, request, cancellationToken) is { } raced)
                {
                    return raced;
                }

                var follows = await dbContext.ClientEnrollments.AsNoTracking()
                    .SingleAsync(item => item.Id == enrollmentId, cancellationToken);
                if (follows.Version != request.Version)
                {
                    return Conflict("concurrency_conflict", "This plan was changed by another request. Reload it and try again.");
                }

                var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
                if (FreeTimeRule.Refusal(follows, calendar.Today, calendar.IsHouse) is { } refusal)
                {
                    return Conflict(refusal.Code, refusal.Message);
                }

                if (await LaterPlanRefusalAsync(follows, calendar.Today, cancellationToken) is { } later)
                {
                    return later;
                }

                var product = await dbContext.CoachingProducts.SingleAsync(item => item.Id == follows.ProductId, cancellationToken);
                var followsOffer = await dbContext.ProductOffers.AsNoTracking()
                    .Include(item => item.Entitlements)
                    .SingleAsync(item => item.Id == follows.OfferId, cancellationToken);
                var offer = ProductOffer.CreateFreeTime(
                    tenantContext.TenantId,
                    product.Id,
                    request.DurationCount,
                    request.DurationUnit,
                    follows.PriceCurrency,
                    followsOffer.Entitlements.Select(item => new OfferFeatureDefinition(item.Feature, item.AllowsConcurrentCoverage)));
                var freeTime = ClientEnrollment.GiveFreeTime(
                    follows,
                    product,
                    offer,
                    FreeTimeRule.StartDate(follows, calendar.Today),
                    request.IdempotencyKey,
                    actorId,
                    clock.UtcNow);

                // SUB-004's constraint stays the judge; this names the plan in the way before the database refuses it.
                var blocking = offer.Entitlements.Where(item => !item.AllowsConcurrentCoverage).Select(item => item.Feature).ToArray();
                if (await FindOverlapAsync(clientId, blocking, freeTime.StartDate, freeTime.EndDateExclusive, cancellationToken)
                    is { } overlap)
                {
                    return Conflict(
                        "entitlement_overlap",
                        $"{overlap.FirstName} already has {overlap.PlanName} from {CoachDate(overlap.Start)} to {CoachDate(overlap.EndExclusive.AddDays(-1))}, so free time can't start on {CoachDate(freeTime.StartDate)}.");
                }

                dbContext.ProductOffers.Add(offer);
                dbContext.ClientEnrollments.Add(freeTime);

                // The plan it follows says nothing more of its own end: its client may not ask to renew until the free
                // time ends (SUB-012, SUB-014). The free time is told now and ends as any plan does, in its own words.
                foreach (var kind in new[] { CommercialNotificationKind.EnrollmentEndingSoon, CommercialNotificationKind.EnrollmentExpired })
                {
                    await PlanNotices.CancelScheduledAsync(dbContext, follows.Id, kind, clock.UtcNow, cancellationToken);
                }

                planNotices.ScheduleFreeTime(
                    freeTime,
                    await planNotices.RecipientAsync(clientId, tenantContext.TenantId, cancellationToken));
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return await EnrollmentSuccessAsync(freeTime.Id, cancellationToken);
            }
            catch (ArgumentException exception)
            {
                return Invalid("freeTime", exception.PersonMessage());
            }
            catch (OverflowException)
            {
                return Invalid("durationCount", FreeTimeRule.LengthMessage);
            }
            catch (DbUpdateException exception) when (IsUniqueViolation(exception) || IsExclusionViolation(exception))
            {
                // A free time or another plan given at the same moment won; the transaction is spent, so read after it.
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                if (await FreeTimeReplayAsync(enrollmentId, request, cancellationToken) is { } racedReplay)
                {
                    return racedReplay;
                }

                return IsExclusionViolation(exception)
                    ? Conflict("entitlement_overlap", "Another plan already covers some of these days. Reload the client to check its dates.")
                    : Conflict(FreeTimeCodes.LaterPlan, "Free time was just given after this plan. Reload the client to see it.");
            }
        });
    }

    /// <summary>
    /// The free time this key made, as a success when the request is the same (the plan it follows and its length), else
    /// the key's conflict (SUB-011); null when the key made nothing yet.
    /// </summary>
    private async Task<CommercialCommandResult?> FreeTimeReplayAsync(
        Guid enrollmentId,
        GiveFreeTimeRequest request,
        CancellationToken cancellationToken)
    {
        var prior = await (
            from enrollment in dbContext.ClientEnrollments.AsNoTracking()
            join offer in dbContext.ProductOffers.AsNoTracking()
                on new { enrollment.TenantId, Id = enrollment.OfferId } equals new { offer.TenantId, offer.Id }
            where enrollment.AssignmentCommandId == request.IdempotencyKey
            select new { enrollment.Id, enrollment.FreeTimeFollowsEnrollmentId, offer.DurationCount, offer.DurationUnit })
            .SingleOrDefaultAsync(cancellationToken);
        if (prior is null)
        {
            return null;
        }

        return prior.FreeTimeFollowsEnrollmentId == enrollmentId &&
            prior.DurationCount == request.DurationCount &&
            prior.DurationUnit == request.DurationUnit
            ? await EnrollmentSuccessAsync(prior.Id, cancellationToken)
            : Conflict("idempotency_key_reused", "The free time idempotency key was already used for another operation.");
    }

    /// <summary>
    /// Free time follows the client's last coaching plan: a coaching plan not cancelled that starts on or after this
    /// one's end, free time already given after it among them, refuses it, named with its first day. More free time follows
    /// that free time once it has started.
    /// </summary>
    private async Task<CommercialCommandResult?> LaterPlanRefusalAsync(
        ClientEnrollment follows,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var later = await dbContext.ClientEnrollments.AsNoTracking()
            .Where(item =>
                item.ClientProfileId == follows.ClientProfileId &&
                item.Id != follows.Id &&
                item.Status != EnrollmentStatus.Cancelled &&
                item.SessionCountSnapshot == null &&
                item.StartDate >= follows.EndDateExclusive)
            .OrderBy(item => item.StartDate)
            .Select(item => new { item.ProductNameSnapshot, item.StartDate, item.FreeTimeFollowsEnrollmentId })
            .FirstOrDefaultAsync(cancellationToken);
        if (later is null)
        {
            return null;
        }

        var firstName = await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.Id == follows.ClientProfileId)
            .Select(item => item.FirstName)
            .SingleAsync(cancellationToken);
        return Conflict(
            FreeTimeCodes.LaterPlan,
            later.FreeTimeFollowsEnrollmentId is null
                ? $"{firstName} already has {later.ProductNameSnapshot} booked from {CoachDate(later.StartDate)}. Free time only follows their last plan."
                : later.StartDate <= today
                    ? $"{firstName} already has free time from {CoachDate(later.StartDate)}. Give more after it."
                    : $"{firstName} already has free time from {CoachDate(later.StartDate)}. Once it starts, you can give more after it.");
    }

    /// <summary>
    /// What staff read of each free time among <paramref name="enrollments"/> (SUB-023): whom it follows, the plan at the
    /// head of its chain and that plan's option, which a renewal goes by (SUB-014), and who gave it. Reads nothing when
    /// none is free time.
    /// </summary>
    private async Task<IReadOnlyDictionary<Guid, FreeTimeView>> FreeTimeViewsAsync(
        IReadOnlyCollection<ClientEnrollment> enrollments,
        CancellationToken cancellationToken)
    {
        var freeTimes = enrollments.Where(item => item.IsFreeTime).ToArray();
        if (freeTimes.Length == 0)
        {
            return new Dictionary<Guid, FreeTimeView>();
        }

        var clientIds = freeTimes.Select(item => item.ClientProfileId).Distinct().ToArray();
        var chain = await dbContext.ClientEnrollments.AsNoTracking()
            .Where(item => clientIds.Contains(item.ClientProfileId))
            .Select(item => new { item.Id, item.FreeTimeFollowsEnrollmentId, item.OfferId })
            .ToListAsync(cancellationToken);
        var follows = chain.ToDictionary(item => item.Id, item => item.FreeTimeFollowsEnrollmentId);
        var offers = chain.ToDictionary(item => item.Id, item => item.OfferId);
        var giverIds = freeTimes.Select(item => item.FreeTimeGivenByUserId!.Value).Distinct().ToArray();
        var names = await dbContext.Users.AsNoTracking()
            .Where(user => giverIds.Contains(user.Id))
            .ToDictionaryAsync(user => user.Id, user => user.DisplayName, cancellationToken);
        return freeTimes.ToDictionary(
            item => item.Id,
            item =>
            {
                var planId = FreeTimeRule.PlanOf(item.Id, follows);
                var giver = item.FreeTimeGivenByUserId!.Value;
                return new FreeTimeView(
                    item.FreeTimeFollowsEnrollmentId!.Value,
                    planId,
                    offers[planId],
                    giver,
                    names.TryGetValue(giver, out var name) && !string.IsNullOrWhiteSpace(name) ? name : null);
            });
    }
}
