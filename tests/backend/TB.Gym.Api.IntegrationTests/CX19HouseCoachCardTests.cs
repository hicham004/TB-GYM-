using System.Net;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX19c (the owner's Q2 (a) of 3 Dec 2026): TB Gym's coach card on
/// <c>GET /api/house/coach</c>, for a current client of the house alone, against PostgreSQL. Every name and line here
/// is the test's own.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX19CardUrl = "/api/house/coach";

    [TestMethod]
    public async Task CX19TheHousesCurrentClientsReadTheCoachsCardAndNobodyElse()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx19-card", withCoach: true);
        var house = space.House;
        using var free = await N9a1TraineeAsync(house.TenantId, "cx19-card-talia@example.test", "Talia", "Wexford");
        using var pro = await N9a1TraineeAsync(house.TenantId, "cx19-card-omar@example.test", "Omar", "Halloran");
        await N9c1AskAndBookAsync(space, pro);
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx19-card-rita@example.test", true);
        using var leaving = await N9a1TraineeAsync(house.TenantId, "cx19-card-sami@example.test", "Sami", "Ardmore");
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx19-card-zeina@example.test", "Zeina Aoun", "CX19 Card Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx19-card-karim@example.test", true);

        // The settings empty: no card, for a trainee on Free.
        await AssertStatusAsync(await free.Client.GetAsync(CX19CardUrl), HttpStatusCode.NoContent);

        // The lines alone: still none. The name filled: the card, read by every current client of the house.
        await N9a1SettingAsync(house.Admin, "CoachCardLineOne", "Personal trainer since 2015");
        await AssertStatusAsync(await free.Client.GetAsync(CX19CardUrl), HttpStatusCode.NoContent);
        await N9a1SettingAsync(house.Admin, "CoachCardName", "Hadi");
        var card = new CX19Card("Hadi", "Personal trainer since 2015", null);
        foreach (var (client, who) in new[]
        {
            (free.Client, "a trainee on Free"),
            (pro.Client, "a trainee on Pro"),
            (rita, "a client the house invited"),
            (leaving.Client, "a trainee about to be released"),
        })
        {
            Assert.AreEqual(card, await CX19CardAsync(client), who);
        }

        // The house's staff: refused (403).
        await AssertStatusAsync(await house.Owner.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await house.Coach!.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);

        // Signed out: 401.
        using var visitor = CreateClient();
        await AssertStatusAsync(await visitor.GetAsync(CX19CardUrl), HttpStatusCode.Unauthorized);

        // A coach's client in their own space: no card there (404). The same client, and that coach, naming the house:
        // refused where they are nobody (403), as is the house's trainee naming the coach's space.
        await AssertStatusAsync(await karim.GetAsync(CX19CardUrl), HttpStatusCode.NotFound);
        SetTenant(karim, house.TenantId);
        await AssertStatusAsync(await karim.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);
        SetTenant(coach, house.TenantId);
        await AssertStatusAsync(await coach.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);
        SetTenant(free.Client, outside);
        await AssertStatusAsync(await free.Client.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);
        SetTenant(free.Client, house.TenantId);

        // Released by the house: a former client, refused by the tenant check (403).
        await ReleaseAsync(house.Owner, leaving.ProfileId, "Moved away");
        await AssertStatusAsync(await leaving.Client.GetAsync(CX19CardUrl), HttpStatusCode.Forbidden);

        // The second line filled, then the name emptied: the card follows the settings, with no line left blank.
        await N9a1SettingAsync(house.Admin, "CoachCardLineTwo", "I start everyone light.");
        Assert.AreEqual(card with { LineTwo = "I start everyone light." }, await CX19CardAsync(free.Client));
        await N9a1SettingAsync(house.Admin, "CoachCardName", null);
        await AssertStatusAsync(await free.Client.GetAsync(CX19CardUrl), HttpStatusCode.NoContent);
        await AssertStatusAsync(await pro.Client.GetAsync(CX19CardUrl), HttpStatusCode.NoContent);
    }

    private static async Task<CX19Card> CX19CardAsync(HttpClient client)
    {
        var response = await client.GetAsync(CX19CardUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<CX19Card>(response);
    }

    private sealed record CX19Card(string FirstName, string? LineOne, string? LineTwo);
}
