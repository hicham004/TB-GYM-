using System.Diagnostics.CodeAnalysis;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// Fills a development database with "Atlas Performance": an owner, two coaches and twelve clients
/// with about ten weeks of history, so every screen can be built, screenshotted and demoed on data
/// that looks real (UI-REDESIGN-PLAN.md §7). Development only.
/// </summary>
/// <remarks>
/// <code>
/// dotnet run --project src/backend/TB.Gym.Api -- demo-workspace
/// dotnet run --project src/backend/TB.Gym.Api -- demo-workspace --password "Another-Pass-1"
/// dotnet run --project src/backend/TB.Gym.Api -- demo-workspace --cast sample
/// dotnet run --project src/backend/TB.Gym.Api -- demo-workspace --house closed
/// </code>
/// It applies pending migrations, then refuses if the workspace already exists. Dates are relative to
/// the day it runs, so rebuild it (drop the development database and run it again) before a demo.
/// <c>--cast sample</c> builds the same people as a first-name cast in "Oakline Strength", for the
/// pictures on the public homepage (UI plan R6.2d); the owner's own demo keeps its names.
/// <para>
/// Beside either cast it builds TB Gym's own coaching space, marked as the house (notes plan N9a2), and since the
/// trainee fix plan's T24a fills it as its people would: a made-up platform admin fills its settings, its staff its
/// library, programs, foods and plans, and trainees on every plan sign up through the public door and end the first
/// run, each with a place opening on Today; since CX46a they include phase C's states (a program's end, a program
/// stopped, a workout left open under a cancelled plan, the offers, Free's limits). Every figure is a sample or a
/// named source's. A database that already has a house keeps it as it is. <c>--house closed</c>, for a copy that
/// leaves this computer (scripts/test-copy-demo.ps1), then closes the house's sign-up, empties its sample WhatsApp
/// number and revokes the platform admin's grant, so the shared demo password opens no global role there.
/// </para>
/// </remarks>
public static class DemoWorkspaceCommand
{
    public const string Name = "demo-workspace";

    /// <summary>Every demo account signs in with this unless <c>--password</c> says otherwise.</summary>
    public const string DefaultPassword = "AtlasDemo-2026!";

    public static bool IsInvocation(IReadOnlyList<string> args) =>
        args.Count > 0 && string.Equals(args[0], Name, StringComparison.Ordinal);

    /// <summary>
    /// Swaps the system clock for the one the generator walks through the past. Registered only when
    /// the command runs, before the host is built, and never in a host that serves requests.
    /// </summary>
    public static IServiceCollection AddDemoWorkspaceClock(this IServiceCollection services)
    {
        services.AddSingleton<DemoClock>();
        services.Replace(ServiceDescriptor.Singleton<IClock>(provider => provider.GetRequiredService<DemoClock>()));
        return services;
    }

    /// <returns>0 when the demo was built, 1 when a step failed, 2 for a usage or setup problem.</returns>
    public static async Task<int> RunAsync(
        IServiceProvider services,
        IReadOnlyList<string> args,
        TextWriter output,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(output);
        if (!DemoWorkspaceOptions.TryParse(args, out var options))
        {
            await output.WriteLineAsync($"Usage: {Name} [--password <password>] [--cast atlas|sample] [--house closed]");
            return 2;
        }

        return await RunAsync(services, options.Password, output, options.People, cancellationToken, options.CloseHouse);
    }

    /// <summary>Builds the demo for the given people, which lets the integration test run with a few of its clients.</summary>
    internal static async Task<int> RunAsync(
        IServiceProvider services,
        string password,
        TextWriter output,
        DemoPeople people,
        CancellationToken cancellationToken,
        bool closeHouse = false)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(output);
        if (!services.GetRequiredService<IHostEnvironment>().IsDevelopment())
        {
            await output.WriteLineAsync($"{Name} only runs in Development. It never touches a real workspace.");
            return 2;
        }

        if (services.GetRequiredService<IClock>() is not DemoClock clock)
        {
            await output.WriteLineAsync($"The demo clock is not registered. Call {nameof(AddDemoWorkspaceClock)} before the host is built.");
            return 2;
        }

        bool buildHouse;
        await using (var scope = services.CreateAsyncScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            await dbContext.Database.MigrateAsync(cancellationToken);
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            if (await users.FindByEmailAsync(people.Owner.Email) is not null)
            {
                await output.WriteLineAsync(
                    $"{people.WorkspaceName} is already in this database. " +
                    "To rebuild it with today's dates, drop the development database and run this again.");
                return 2;
            }

            // The other cast built into the same database already made the house; there is only ever one.
            buildHouse = !await dbContext.Tenants.AnyAsync(tenant => tenant.IsHouse, cancellationToken) &&
                await users.FindByEmailAsync(DemoWorkspaceCast.HouseOwner.Email) is null;
        }

        await output.WriteLineAsync($"Building {people.WorkspaceName}. This takes a minute or two.");
        DemoWorkspaceTally tally;
        try
        {
            tally = await new DemoWorkspaceGenerator(services, clock, password, people, buildHouse, cancellationToken)
                .GenerateAsync(output);
        }
        catch (DemoStepFailedException exception)
        {
            await output.WriteLineAsync(exception.Message);
            await output.WriteLineAsync("The database now holds a partial demo. Drop it before running this again.");
            return 1;
        }

        await WriteSummaryAsync(output, tally, password, people);
        return closeHouse && !await CloseHouseAsync(services, output, cancellationToken) ? 1 : 0;
    }

    /// <summary>
    /// For a copy that leaves this computer (<c>--house closed</c>, scripts/test-copy-demo.ps1): the platform admin closes
    /// the house's sign-up and empties its sample WhatsApp number and hours through the House page's service, then the
    /// operator's command revokes the admin's grant. The shared password then opens no global role on the copy, and no
    /// visitor is offered a chat with a sample number.
    /// </summary>
    private static async Task<bool> CloseHouseAsync(IServiceProvider services, TextWriter output, CancellationToken cancellationToken)
    {
        var email = DemoWorkspaceCast.PlatformAdmin.Email;
        Guid adminId;
        Guid houseId;
        await using (var scope = services.CreateAsyncScope())
        {
            var admin = await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email);
            var house = await scope.ServiceProvider.GetRequiredService<GymDbContext>().Tenants
                .Where(tenant => tenant.IsHouse)
                .Select(tenant => (Guid?)tenant.Id)
                .SingleOrDefaultAsync(cancellationToken);
            if (admin is null || house is null)
            {
                await output.WriteLineAsync("This database has no demo platform admin, so its house was left as it was.");
                return true;
            }

            (adminId, houseId) = (admin.Id, house.Value);
        }

        var requests = new DemoRequests(services);
        var actor = new DemoActor(adminId, houseId);
        foreach (var setting in new[] { HouseSetting.SignUpsPerWeek, HouseSetting.ContactWhatsApp, HouseSetting.ContactWhatsAppHours })
        {
            var house = await requests.AsAsync<IHouseAdminService, HouseAdminView>(actor, service => service.GetAsync(cancellationToken));
            if (house.Settings.SingleOrDefault(item => item.Setting == setting) is not { Value: not null } current)
            {
                continue;
            }

            var changed = await requests.AsAsync<IHouseAdminService, HouseSettingResult>(
                actor,
                service => service.ChangeSettingAsync(setting, new ChangeHouseSettingRequest(null, current.Version), cancellationToken));
            if (changed.Status != HouseSettingStatus.Changed)
            {
                await output.WriteLineAsync($"Closing the house failed at {setting}: {changed.Status}.");
                return false;
            }
        }

        using var said = new StringWriter();
        if (await PlatformAdminCommand.RunAsync(services, [PlatformAdminCommand.Name, "revoke", email], said) != 0)
        {
            await output.WriteLineAsync($"Revoking {email} failed: {said.ToString().Trim()}");
            return false;
        }

        await output.WriteLineAsync(
            $"For a copy: {DemoWorkspaceCast.HouseName}'s sign-up is closed, its WhatsApp number emptied, and {email} is no longer a platform admin.");
        return true;
    }

    private static async Task WriteSummaryAsync(
        TextWriter output,
        DemoWorkspaceTally tally,
        string password,
        DemoPeople people)
    {
        var waiting = tally.CheckInsSubmitted - tally.CheckInsReviewed;
        await output.WriteLineAsync();
        await output.WriteLineAsync($"{people.WorkspaceName} is ready.");
        await output.WriteLineAsync(
            $"  {tally.Clients} clients and {tally.PendingInvitations} pending invitations, {tally.Workouts} workouts " +
            $"({tally.Sets} sets, {tally.PersonalBests} personal bests), {tally.WeighIns} weigh-ins, " +
            $"{tally.Measurements} waist measurements, {tally.SessionsHeld} 1-on-1 sessions held, " +
            $"{tally.CheckInsSubmitted} check-ins ({waiting} waiting for review), " +
            $"{tally.Messages} messages, {tally.Notifications} notifications delivered.");
        await output.WriteLineAsync();
        await output.WriteLineAsync($"Sign in with any of these, password {password}:");
        await output.WriteLineAsync($"  Owner   {people.Owner.Email}");
        foreach (var coach in people.Coaches)
        {
            await output.WriteLineAsync($"  Coach   {coach.Email}");
        }

        if (people.Clients.SingleOrDefault(client => client.IsHero) is { } hero)
        {
            await output.WriteLineAsync($"  Client  {hero.Email} (has a workout today); every client's address is made the same way");
        }

        await output.WriteLineAsync();
        if (tally.House)
        {
            await WriteHouseSummaryAsync(output, tally, people);
        }
        else
        {
            await output.WriteLineAsync("This database already had a house, which is left as it was.");
        }
    }

    /// <summary>The house's sign-ins (T24a), each with what it shows, the same password as the rest.</summary>
    private static async Task WriteHouseSummaryAsync(TextWriter output, DemoWorkspaceTally tally, DemoPeople people)
    {
        await output.WriteLineAsync(
            $"{DemoWorkspaceCast.HouseName} is the house, its sign-up open and this week full at {tally.HouseJoinedThisWeek}: " +
            $"{tally.HouseTrainees} trainees with a place and {tally.HouseWaiting} waiting, " +
            $"{tally.HouseWorkouts} workouts ({tally.HouseSets} sets). Each trainee with a place opens on Today:");
        await output.WriteLineAsync($"  Admin   {DemoWorkspaceCast.PlatformAdmin.Email} (platform admin: the House page)");
        await output.WriteLineAsync($"  Owner   {DemoWorkspaceCast.HouseOwner.Email}");
        await output.WriteLineAsync($"  Coach   {DemoWorkspaceCast.HouseCoach.Email}");
        var width = people.HouseTrainees.Max(trainee => trainee.Email.Length);
        foreach (var trainee in people.HouseTrainees)
        {
            await output.WriteLineAsync($"  Trainee {trainee.Email.PadRight(width)}  {trainee.Shows}");
        }

        if (tally.HouseWeekFirstDay)
        {
            var weekDone = people.HouseTrainees.Single(trainee => trainee.Story == DemoHouseStory.WeekDone);
            var restDay = people.HouseTrainees.Single(trainee => trainee.Story == DemoHouseStory.RestDay);
            await output.WriteLineAsync(
                $"  Built on the house week's first day (Monday in Beirut), which has no earlier day: {weekDone.FirstName} did " +
                $"Day A today, not the whole week, and {restDay.FirstName}'s Day A is due today, so the full ring and " +
                "the dinner face cannot show. Build it again from Tuesday to see them.");
        }
    }
}

/// <summary>What the command was asked for: the shared password and which people to build.</summary>
internal sealed record DemoWorkspaceOptions(string Password, DemoPeople People, bool CloseHouse = false)
{
    /// <summary>
    /// <c>demo-workspace [--password &lt;password&gt;] [--cast atlas|sample] [--house closed]</c>, in any order. Anything else
    /// is a usage error, so a mistyped option never quietly builds the wrong demo.
    /// </summary>
    public static bool TryParse(IReadOnlyList<string> args, [NotNullWhen(true)] out DemoWorkspaceOptions? options)
    {
        options = null;
        if (!DemoWorkspaceCommand.IsInvocation(args))
        {
            return false;
        }

        var password = DemoWorkspaceCommand.DefaultPassword;
        var people = DemoWorkspaceCast.Atlas;
        var closeHouse = false;
        for (var index = 1; index < args.Count; index += 2)
        {
            if (index + 1 >= args.Count || string.IsNullOrWhiteSpace(args[index + 1]))
            {
                return false;
            }

            switch (args[index], args[index + 1])
            {
                case ("--password", var value):
                    password = value;
                    break;
                case ("--cast", "atlas"):
                    people = DemoWorkspaceCast.Atlas;
                    break;
                case ("--cast", "sample"):
                    people = DemoWorkspaceCast.Sample;
                    break;
                case ("--house", "closed"):
                    closeHouse = true;
                    break;
                default:
                    return false;
            }
        }

        options = new DemoWorkspaceOptions(password, people, closeHouse);
        return true;
    }
}
