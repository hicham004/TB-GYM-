using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Which of a client's plans grant Training on a day, read as feature access grants (SUB-009): active, covering the
/// day, paid in full and holding Training. The house's programs need the plan itself, not Training from any plan,
/// since Free grants Training beside every other (SUB-019, TRN-034). Since the trainee plan's CX20a1 it also reads the
/// shortest Pro option on sale, which the days a plan leaves to start a program are counted against (SUB-022).
/// </summary>
internal static class HouseProgramPlans
{
    /// <summary>The tag of the one read of the Pro options on sale, whatever the number of programs shown.</summary>
    internal const string ShortestOnSaleTag = "House programs: the shortest Pro option on sale";

    /// <summary>A trainee's Pro+ plan that grants Training today: the pass a program is started under.</summary>
    internal sealed record Pass(Guid EnrollmentId, string Name, DateOnly StartDate, DateOnly EndDateExclusive);

    /// <summary>The shortest Pro option on sale: its id, its plan's name, its own label and how many days it runs.</summary>
    internal sealed record ShortestPlan(Guid OfferId, string PlanName, string Label, int Days);

    /// <summary>
    /// The shortest Pro option on sale that holds Training (SUB-022), or null when none is: an option a trainee may ask
    /// for (<see cref="HousePlanAskRule.IsAskable(CoachingProduct, ProductOffer)"/>, so never Max, a pack of sessions or
    /// one priced at nothing, and the plan and the option both on sale). Its days are its weeks × 7, or its days. The pick
    /// is the fewest days, then the lowest price, then the plan's name, then the option's id: the order the trainee's
    /// plans read gives, which the shelf picks from. One read, however many programs it is counted for.
    /// </summary>
    public static async Task<ShortestPlan?> ShortestOnSaleAsync(GymDbContext dbContext, CancellationToken cancellationToken)
    {
        var rows = await (
                from offer in dbContext.ProductOffers.AsNoTracking()
                join product in dbContext.CoachingProducts.AsNoTracking()
                    on new { offer.TenantId, Id = offer.ProductId } equals new { product.TenantId, product.Id }
                where product.HouseTier == HouseTier.ProPlus && product.IsActive && offer.IsActive &&
                      offer.Entitlements.Any(entitlement => entitlement.Feature == CoachingFeature.Training)
                select new { Offer = offer, Product = product })
            .TagWith(ShortestOnSaleTag)
            .ToListAsync(cancellationToken);
        return rows
            .Where(row => HousePlanAskRule.IsAskable(row.Product, row.Offer))
            .Select(row => new
            {
                row.Offer.Id,
                PlanName = row.Product.Name,
                row.Offer.Label,
                row.Offer.PriceAmount,
                Days = row.Offer.DurationUnit == OfferDurationUnit.Week ? row.Offer.DurationCount * 7 : row.Offer.DurationCount,
            })
            .OrderBy(item => item.Days)
            .ThenBy(item => item.PriceAmount)
            .ThenBy(item => item.PlanName, StringComparer.CurrentCulture)
            .ThenBy(item => item.Id)
            .Select(item => new ShortestPlan(item.Id, item.PlanName, item.Label, item.Days))
            .FirstOrDefault();
    }

    public static Task<Pass?> GrantingPassAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken) =>
        Granting(dbContext, today)
            .Where(item => item.ClientProfileId == clientProfileId && item.HouseTier == HouseTier.ProPlus)
            .OrderByDescending(item => item.StartDate)
            .ThenByDescending(item => item.Id)
            .Select(item => new Pass(item.Id, item.ProductNameSnapshot, item.StartDate, item.EndDateExclusive))
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>Those of <paramref name="enrollmentIds"/> that grant Training today.</summary>
    public static async Task<IReadOnlySet<Guid>> GrantingAsync(
        GymDbContext dbContext,
        IReadOnlyCollection<Guid> enrollmentIds,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        if (enrollmentIds.Count == 0)
        {
            return new HashSet<Guid>();
        }

        var ids = enrollmentIds.Distinct().ToArray();
        return (await Granting(dbContext, today)
                .Where(item => ids.Contains(item.Id))
                .Select(item => item.Id)
                .ToListAsync(cancellationToken))
            .ToHashSet();
    }

    /// <summary>
    /// The plans that grant Training on <paramref name="today"/>, as a query another read composes in its own SQL, so a
    /// program whose plan stopped is found in one query (TRN-040, the trainee plan's CX20a2).
    /// </summary>
    internal static IQueryable<ClientEnrollment> Granting(GymDbContext dbContext, DateOnly today) =>
        dbContext.ClientEnrollments.AsNoTracking()
            .Where(item =>
                item.Status == EnrollmentStatus.Active &&
                item.StartDate <= today &&
                today < item.EndDateExclusive &&
                item.Entitlements.Any(entitlement => entitlement.Feature == CoachingFeature.Training) &&
                (dbContext.PaymentRecords
                    .Where(payment => payment.EnrollmentId == item.Id && payment.Operation == PaymentOperation.Receipt)
                    .Sum(payment => (decimal?)payment.Amount) ?? 0m) >= item.PriceAmount);
}
