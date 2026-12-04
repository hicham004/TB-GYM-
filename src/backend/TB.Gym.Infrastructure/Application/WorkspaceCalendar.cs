using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The workspace's configured IANA time zone and week start, plus the local date it is there right
/// now. Every calendar decision in the product is made in this frame rather than the server's, and
/// <see cref="Today"/> comes from <see cref="IClock"/> so it stays deterministic under test. <see cref="IsHouse"/>
/// says whether the workspace is the house today (ADR 0041), read in the same query, so a read that treats the house
/// differently costs nothing anywhere else.
/// </summary>
internal sealed record WorkspaceCalendar(string TimeZoneId, DayOfWeek WeekStartsOn, DateOnly Today, bool IsHouse = false);

internal static class WorkspaceCalendarReader
{
    public static Task<WorkspaceCalendar> ReadAsync(
        GymDbContext dbContext,
        IClock clock,
        Guid tenantId,
        CancellationToken cancellationToken) =>
        ReadAsync(dbContext, clock, tenantId, tag: null, cancellationToken);

    /// <param name="tag">Names the read in the SQL it sends, for a page whose test counts its reads by tag.</param>
    public static async Task<WorkspaceCalendar> ReadAsync(
        GymDbContext dbContext,
        IClock clock,
        Guid tenantId,
        string? tag,
        CancellationToken cancellationToken)
    {
        var query = dbContext.Tenants.Where(item => item.Id == tenantId);
        if (tag is not null)
        {
            query = query.TagWith(tag);
        }

        var tenant = await query
            .Select(item => new { item.TimeZoneId, item.WeekStartsOn, IsHouse = item.IsHouse && item.IsActive })
            .SingleAsync(cancellationToken);
        var localNow = TimeZoneInfo.ConvertTime(
            clock.UtcNow,
            TimeZoneInfo.FindSystemTimeZoneById(tenant.TimeZoneId));
        return new WorkspaceCalendar(
            tenant.TimeZoneId,
            tenant.WeekStartsOn,
            DateOnly.FromDateTime(localNow.DateTime),
            tenant.IsHouse);
    }
}
