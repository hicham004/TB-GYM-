using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using TB.Gym.Modules.Clients;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Security;

/// <summary>
/// The workspace of a plain link to a trainee's calendar file (NOT-037, the trainee fix plan's CX29b1). An iPhone hands a
/// calendar file to Calendar only from an address Safari opens itself, and a link cannot send the <c>X-Tenant-Id</c>
/// header the tenant check reads, so on that one route's GET, when no header came, the address's
/// <see cref="TrainingCalendarFile.LinkTenantField"/> is put where the header goes.
/// </summary>
/// <remarks>
/// Nothing is trusted on its strength: the tenant authorization handler then verifies active membership and the role as
/// for every request, so the value is exactly as untrusted as the header it stands in for (the chat hub reads its
/// workspace from the address for the same reason). A header sent wins, one value alone is read, and every other route
/// and method is left as it came. The route writes nothing, so a link followed from another site only hands the signed-in
/// person their own file, which that site cannot read.
/// </remarks>
internal sealed class CalendarLinkTenantMiddleware(RequestDelegate next)
{
    public Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (HttpMethods.IsGet(request.Method) &&
            request.Path.Equals(TrainingCalendarFile.RoutePath, StringComparison.OrdinalIgnoreCase) &&
            !request.Headers.ContainsKey(TenantHeaders.TenantId) &&
            request.Query.TryGetValue(TrainingCalendarFile.LinkTenantField, out var values) &&
            values.Count == 1 &&
            Guid.TryParse(values[0], out var tenantId))
        {
            request.Headers[TenantHeaders.TenantId] = tenantId.ToString();
        }

        return next(context);
    }
}

public static class CalendarLinkTenantExtensions
{
    /// <summary>Before authorization: the calendar file's link names its workspace in the address (NOT-037).</summary>
    public static IApplicationBuilder UseTbGymCalendarLinkTenant(this IApplicationBuilder app) =>
        app.UseMiddleware<CalendarLinkTenantMiddleware>();
}
