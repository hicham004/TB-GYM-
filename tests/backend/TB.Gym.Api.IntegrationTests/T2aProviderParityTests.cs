using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TB.Gym.Infrastructure.Initialization;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T2a1 under the production email adapter (CLI-024, NOT-029): the house's sign-up form answers a
/// new address, one still waiting for its confirmation and one with a confirmed account with the same status and the
/// same body, word for word, since no development link exists there; each mailbox then gets only what is its own.
/// </summary>
public sealed partial class Phase6B3CActionMailProviderTests
{
    private static readonly string[] T2aSubjectsSent =
    [
        "Confirm your TB Gym email address",
        "Confirm your TB Gym email address",
        "Somebody tried to sign up with your TB Gym email",
    ];

    [TestMethod]
    public async Task T2aTheSignUpFormAnswersANewAWaitingAndAConfirmedAddressAlikeUnderTheProvider()
    {
        var house = await CreateWorkspaceAsync("t2a-house");
        var spaces = await house.Coach.GetFromJsonAsync<T2aSpace[]>("/api/tenants", TestContext.CancellationToken)
            ?? throw new AssertFailedException("The house's owner read no space.");
        Assert.AreEqual(0, await T2aCommandAsync("house", "set", spaces.Single().TenantSlug));
        var admin = await CreateWorkspaceAsync("t2a-admin");
        Assert.AreEqual(0, await T2aCommandAsync("grant", admin.CoachEmail));
        admin.Coach.DefaultRequestHeaders.Remove("X-Tenant-Id");
        await T2aSettingAsync(admin.Coach, "SignUpsPerWeek", "10");
        await T2aSettingAsync(admin.Coach, "MinimumSignUpAge", "18");
        // Sign-up opens only once the house's library holds an exercise in use (CLI-024 v2, T4).
        await RefreshCsrfAsync(house.Coach);
        var exercise = await house.Coach.PostAsJsonAsync(
            "/api/exercises/",
            new
            {
                name = "Turkish Get-Up",
                instructions = (string?)null,
                equipment = "Kettlebell",
                movementPattern = "Other",
                classification = "Strength",
                muscles = new[] { new { muscle = "FullBody", role = "Primary" } },
                tags = Array.Empty<string>(),
                alternatives = Array.Empty<object>(),
                mediaAssetIds = Array.Empty<Guid>(),
                typeName = (string?)null,
            },
            TestContext.CancellationToken);
        Assert.AreEqual(HttpStatusCode.OK, exercise.StatusCode, await exercise.Content.ReadAsStringAsync(TestContext.CancellationToken));

        // An address that waits: a form sent earlier, its link never opened, and now three minutes old.
        var waiting = $"t2a-waiting-{house.Suffix}@tbgym.test";
        using (var earlier = CreateClient())
        {
            Assert.AreEqual(HttpStatusCode.Accepted, (await T2aFormAsync(earlier, waiting)).StatusCode);
        }

        Clock.Advance(TimeSpan.FromMinutes(3));
        await SweepAccountMailAsync();
        Provider.Clear();

        // The three forms, each from a browser of its own: one status, one body, the address aside.
        var fresh = $"t2a-new-{house.Suffix}@tbgym.test";
        var bodies = new List<string>();
        foreach (var address in new[] { fresh, waiting, house.CoachEmail })
        {
            using var visitor = CreateClient();
            var response = await T2aFormAsync(visitor, address);
            Assert.AreEqual(HttpStatusCode.Accepted, response.StatusCode, address);
            bodies.Add((await response.Content.ReadAsStringAsync(TestContext.CancellationToken))
                .Replace(address, "{email}", StringComparison.Ordinal));
        }

        Assert.AreEqual(1, bodies.Distinct(StringComparer.Ordinal).Count(), string.Join(Environment.NewLine, bodies));
        using (var body = JsonDocument.Parse(bodies[0]))
        {
            Assert.AreEqual(JsonValueKind.Null, body.RootElement.GetProperty("developmentConfirmationUrl").ValueKind);
        }

        // Nothing was sent while answering; the sweep then sends each mailbox its own: two links and one notice.
        Assert.IsEmpty(Provider.Requests);
        await SweepAccountMailAsync();
        var subjects = Provider.Requests
            .Select(request => JsonDocument.Parse(request.Body).RootElement.GetProperty("subject").GetString())
            .Order(StringComparer.Ordinal)
            .ToArray();
        CollectionAssert.AreEqual(T2aSubjectsSent, subjects);
    }

    private async Task<HttpResponseMessage> T2aFormAsync(HttpClient client, string email)
    {
        var status = await client.GetFromJsonAsync<JsonElement>("/api/auth/register/trainee", TestContext.CancellationToken);
        var stamp = status.GetProperty("formStamp").GetString();
        Clock.Advance(TimeSpan.FromSeconds(5));
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/auth/register/trainee",
            new { firstName = "Dalia", lastName = "Mansour", email, birthDate = "1990-01-01", formStamp = stamp },
            TestContext.CancellationToken);
    }

    private async Task T2aSettingAsync(HttpClient admin, string setting, string value)
    {
        var read = await admin.GetFromJsonAsync<JsonElement>("/api/platform-admin/house", TestContext.CancellationToken);
        var version = read.GetProperty("settings").EnumerateArray()
            .Single(item => item.GetProperty("setting").GetString() == setting)
            .GetProperty("version").GetInt32();
        await RefreshCsrfAsync(admin);
        var response = await admin.PutAsJsonAsync(
            $"/api/platform-admin/house/settings/{setting}",
            new { value, expectedVersion = version },
            TestContext.CancellationToken);
        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, await response.Content.ReadAsStringAsync(TestContext.CancellationToken));
    }

    private Task<int> T2aCommandAsync(params string[] args) =>
        PlatformAdminCommand.RunAsync(RequiredFactory.Services, [PlatformAdminCommand.Name, .. args], new StringWriter());

    private sealed record T2aSpace(Guid TenantId, string TenantSlug);
}
