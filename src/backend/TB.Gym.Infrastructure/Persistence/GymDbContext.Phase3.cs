using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext
{
    /// <summary>
    /// The tenant filter's name on an entity that carries another filter too (EF Core 10 names every filter of such an
    /// entity): the exercise table, whose library-only filter <see cref="LibraryOnlyFilter"/> keeps a trainee's own
    /// exercises out of every read but their owner's (LIB-008).
    /// </summary>
    internal const string TenantFilter = "Tenant";

    /// <summary>
    /// The exercise table's second filter (LIB-008, T11a): the library's rows alone. Only an owner's own reads switch it
    /// off, with <c>IgnoreQueryFilters([LibraryOnlyFilter])</c> and their own profile's id; a bare
    /// <c>IgnoreQueryFilters()</c> switches both off, so a platform read of the table names the rows it wants.
    /// </summary>
    internal const string LibraryOnlyFilter = "LibraryOnly";

    private void ConfigureTenantEntity<TEntity>(EntityTypeBuilder<TEntity> entity, string? tenantFilter = null)
        where TEntity : TenantEntity
    {
        entity.HasAlternateKey(item => new { item.TenantId, item.Id });
        if (tenantFilter is null)
        {
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
        }
        else
        {
            entity.HasQueryFilter(tenantFilter, item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
        }

        ConfigureAuditable(entity);
    }
}
