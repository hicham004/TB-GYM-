using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// TB Gym's coach card for a current client of the house (CLI-026, the trainee fix plan's CX19c, the owner's Q2 (a)):
/// composed here because it reads the house's mark and settings from Tenancy and the caller's current profile from
/// Clients. The route's client policy has already checked the caller's membership; this read answers missing outside
/// the house and for anyone with no current profile there, and empty while the settings hold no coach's name. It logs
/// nothing.
/// </summary>
internal sealed class HouseCoachCardService(
    GymDbContext dbContext,
    ICurrentUser currentUser,
    ITenantContext tenantContext)
    : IHouseCoachCardService
{
    public async Task<HouseCoachCardRead> GetOwnAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId || !tenantContext.HasTenant)
        {
            return new HouseCoachCardRead(HouseCoachCardReadStatus.NotFound);
        }

        var tenantId = tenantContext.TenantId;
        var isHouse = await dbContext.Tenants
            .AsNoTracking()
            .AnyAsync(tenant => tenant.Id == tenantId && tenant.IsHouse && tenant.IsActive, cancellationToken);
        if (!isHouse ||
            !await dbContext.ClientProfiles.AsNoTracking().CurrentFor(userId).AnyAsync(cancellationToken))
        {
            return new HouseCoachCardRead(HouseCoachCardReadStatus.NotFound);
        }

        var card = HouseCoachCard.From(await HouseReader.SettingsAsync(dbContext, tenantId, cancellationToken));
        return card is null
            ? new HouseCoachCardRead(HouseCoachCardReadStatus.Empty)
            : new HouseCoachCardRead(HouseCoachCardReadStatus.Card, card);
    }
}
