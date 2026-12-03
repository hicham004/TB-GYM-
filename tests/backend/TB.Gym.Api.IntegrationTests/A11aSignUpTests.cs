using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Audit batch A11a, sign-up and the signed-out words (docs/FULL-AUDIT-2026-10.md, section 11, Batch 11): the
/// anonymous routes stop telling a caller about an account they cannot sign in to (BEB-4, SEC-9, the lead's
/// call): sign-in reads the password before it says an account waits for its confirmation, and confirm-email
/// judges only the link, whatever the account. Since T2c registration no longer says an email is taken: it
/// answers alike for every address, and the link's page chooses the password.
/// </summary>
[TestClass]
public sealed class A11aSignUpTests
{
    private const string WrongPassword = "Not-The-Password-2026!";

    private static readonly string Password = $"Aa1!{Guid.NewGuid():N}";

    private static readonly string[] EmailRefused = ["A valid email address is required."];

    private string? adminConnection;
    private string? databaseName;
    private string? databaseConnection;
    private WebApplicationFactory<Program>? factory;

    public TestContext TestContext { get; set; } = null!;

    [TestInitialize]
    public async Task InitializeAsync()
    {
        adminConnection = PostgreSqlTestEnvironment.RequireAdminConnection();
        databaseName = await PostgreSqlTestEnvironment.CreateMigratedDatabaseAsync("tbgym_a11a");
        databaseConnection = new NpgsqlConnectionStringBuilder(adminConnection) { Database = databaseName }.ConnectionString;
    }

    [TestCleanup]
    public async Task CleanupAsync()
    {
        factory?.Dispose();
        NpgsqlConnection.ClearAllPools();
        if (databaseName is null || adminConnection is null)
        {
            return;
        }

        await using var connection = new NpgsqlConnection(adminConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"DROP DATABASE IF EXISTS \"{databaseName}\" WITH (FORCE)";
        await command.ExecuteNonQueryAsync();
    }

    [TestMethod]
    public async Task ASignInToAnUnconfirmedAccountReadsThePasswordBeforeSayingItWaitsForConfirmation()
    {
        Start();
        await RegisterWithPasswordAsync("a11a-waiting@example.test");
        using var client = CreateClient();

        // Anybody can type the email. Without its password the answer is the one an unknown email gets.
        var unknown = await SignInAsync(client, "a11a-nobody@example.test", WrongPassword);
        var wrong = await SignInAsync(client, "a11a-waiting@example.test", WrongPassword);
        Assert.AreEqual(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.AreEqual(await unknown.Content.ReadAsStringAsync(), await wrong.Content.ReadAsStringAsync());
        Assert.AreEqual("invalid_credentials", (await BodyAsync(wrong)).GetProperty("code").GetString());

        // With its password, the account says what it is waiting for.
        var waiting = await SignInAsync(client, "a11a-waiting@example.test", Password);
        Assert.AreEqual(HttpStatusCode.Forbidden, waiting.StatusCode);
        var body = await BodyAsync(waiting);
        Assert.AreEqual("email_not_confirmed", body.GetProperty("code").GetString());
        Assert.AreEqual("Confirm your email before signing in.", body.GetProperty("message").GetString());
        Assert.IsFalse(AuthCookieSet(waiting), "Nobody is signed in.");
    }

    [TestMethod]
    public async Task AnUnconfirmedAccountsWrongPasswordsLockItAsAConfirmedAccountsDo()
    {
        Start();
        await RegisterWithPasswordAsync("a11a-locks@example.test");
        using var client = CreateClient();

        // The right password clears the count, as it does for a confirmed account.
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SignInAsync(client, "a11a-locks@example.test", WrongPassword)).StatusCode);
        }

        Assert.AreEqual(HttpStatusCode.Forbidden, (await SignInAsync(client, "a11a-locks@example.test", Password)).StatusCode);
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            var refused = await SignInAsync(client, "a11a-locks@example.test", WrongPassword);
            Assert.AreEqual(HttpStatusCode.Unauthorized, refused.StatusCode, $"Attempt {attempt} after the right password.");
        }

        // The fifth wrong password in a row locks it, and the right one then says so, as for any account.
        await AssertLockedAsync(await SignInAsync(client, "a11a-locks@example.test", WrongPassword));
        await AssertLockedAsync(await SignInAsync(client, "a11a-locks@example.test", Password));
    }

    [TestMethod]
    public async Task ConfirmEmailAnswersABadCodeAlikeForEveryAccountAndTheRealLinkOnceWithAPassword()
    {
        Start();
        var waiting = await RegisterAsync("a11a-confirm-waiting@example.test");
        var confirmed = await RegisterAsync("a11a-confirm-done@example.test");
        using (var owner = CreateClient())
        {
            await AssertStatusAsync(await ConfirmAsync(owner, confirmed.UserId, confirmed.Code, Password), HttpStatusCode.NoContent);
        }

        using var visitor = CreateClient();

        // A code that is not the link's reads the same for an unknown, a waiting and a confirmed account,
        // where a confirmed account answered 204 to any code at all (SEC-9).
        var badCode = Base64Url("not-the-code");
        var answers = new List<string>();
        foreach (var (userId, code) in new[]
        {
            (Guid.NewGuid(), badCode),
            (waiting.UserId, badCode),
            (confirmed.UserId, badCode),
            (confirmed.UserId, "%%% not base64 %%%"),
        })
        {
            var refused = await ConfirmAsync(visitor, userId, code);
            Assert.AreEqual(HttpStatusCode.BadRequest, refused.StatusCode, $"User {userId}.");
            answers.Add(await refused.Content.ReadAsStringAsync());

            // Reading the link without spending it (T2a) answers the same.
            var unread = await CheckAsync(visitor, userId, code);
            Assert.AreEqual(HttpStatusCode.BadRequest, unread.StatusCode, $"User {userId}.");
            answers.Add(await unread.Content.ReadAsStringAsync());
        }

        Assert.AreEqual(1, answers.Distinct().Count(), string.Join(Environment.NewLine, answers));
        using (var answer = JsonDocument.Parse(answers[0]))
        {
            Assert.AreEqual("invalid_or_expired_token", answer.RootElement.GetProperty("code").GetString());
            Assert.AreEqual("This confirmation link has expired or was already used.", answer.RootElement.GetProperty("message").GetString());
        }

        // A spent link (confirming chose the password, which rotated the stamp) reads the same, and no refusal names an
        // address (CX07b): only a link that checks out does.
        var spentLink = await CheckAsync(visitor, confirmed.UserId, confirmed.Code);
        Assert.AreEqual(HttpStatusCode.BadRequest, spentLink.StatusCode);
        Assert.AreEqual(answers[0], await spentLink.Content.ReadAsStringAsync());
        Assert.IsFalse(answers.Any(body => body.Contains('@', StringComparison.Ordinal)), string.Join(Environment.NewLine, answers));

        // A coach's real link asks for a password (T2c: the form took none) and, with nothing published, no document,
        // and names its account (CX07b), so the page says whose password is chosen. The bad codes above spent nothing.
        var read = await CheckAsync(visitor, waiting.UserId, waiting.Code);
        Assert.AreEqual(HttpStatusCode.OK, read.StatusCode);
        using (var check = JsonDocument.Parse(await read.Content.ReadAsStringAsync()))
        {
            Assert.IsTrue(check.RootElement.GetProperty("passwordNeeded").GetBoolean());
            Assert.AreEqual(0, check.RootElement.GetProperty("documents").GetArrayLength());
            Assert.AreEqual("a11a-confirm-waiting@example.test", check.RootElement.GetProperty("email").GetString());
        }

        // Without a password it is refused, nothing is spent and nobody is signed in.
        var noPassword = await ConfirmAsync(visitor, waiting.UserId, waiting.Code);
        Assert.AreEqual(HttpStatusCode.BadRequest, noPassword.StatusCode);
        Assert.AreEqual(
            "Choose a password to finish.",
            (await BodyAsync(noPassword)).GetProperty("errors").GetProperty("password")[0].GetString());
        Assert.AreEqual("null", await visitor.GetStringAsync("/api/auth/me", TestContext.CancellationToken));

        // With one, the real link confirms and signs the person in.
        await AssertStatusAsync(await ConfirmAsync(visitor, waiting.UserId, waiting.Code, Password), HttpStatusCode.NoContent);
        var me = await visitor.GetFromJsonAsync<JsonElement>("/api/auth/me", TestContext.CancellationToken);
        Assert.AreEqual("a11a-confirm-waiting@example.test", me.GetProperty("email").GetString());

        // Choosing the password changed the account's stamp, so the link tapped again is spent, as is the confirmed
        // account's own; the password chosen signs in.
        var spent = await (await ConfirmAsync(visitor, waiting.UserId, waiting.Code, Password)).Content.ReadAsStringAsync();
        Assert.AreEqual(answers[0], spent);
        Assert.AreEqual(answers[0], await (await ConfirmAsync(visitor, confirmed.UserId, confirmed.Code, Password)).Content.ReadAsStringAsync());
        using var later = CreateClient();
        Assert.AreEqual(HttpStatusCode.OK, (await SignInAsync(later, "a11a-confirm-waiting@example.test", Password)).StatusCode);
    }

    /// <summary>
    /// Since T2c the coaches' form answers alike whatever the address: an email that already has an account gets the
    /// same 202 a new one gets, with no link in it, where it was refused with "email_already_registered" before.
    /// </summary>
    [TestMethod]
    public async Task ATakenEmailAtRegistrationGetsTheAnswerANewOneGetsWithNoLink()
    {
        Start();
        await RegisterAsync("a11a-taken@example.test");
        using var visitor = CreateClient();

        var fresh = await PostRegistrationAsync(visitor, "a11a-fresh@example.test");
        var again = await PostRegistrationAsync(visitor, "A11a-Taken@Example.test");
        Assert.AreEqual(HttpStatusCode.Accepted, fresh.StatusCode, await fresh.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.Accepted, again.StatusCode, await again.Content.ReadAsStringAsync());
        var freshBody = await BodyAsync(fresh);
        var body = await BodyAsync(again);
        CollectionAssert.AreEqual(
            freshBody.EnumerateObject().Select(field => field.Name).ToArray(),
            body.EnumerateObject().Select(field => field.Name).ToArray());
        Assert.AreEqual("a11a-taken@example.test", body.GetProperty("email").GetString());
        Assert.AreEqual(JsonValueKind.Null, body.GetProperty("developmentConfirmationUrl").ValueKind);
        Assert.AreEqual(
            freshBody.GetProperty("emailAvailable").GetBoolean(),
            body.GetProperty("emailAvailable").GetBoolean());
    }

    /// <summary>
    /// Trainee fix plan CX07a (the owner's D19 gives coaches the trainees' rule for a new address): "coach@gmail", which
    /// <c>MailAddress</c> reads, can never receive the confirmation link, and "Coach &lt;coach@example.test&gt;" is a
    /// display name around an address, not the address alone. Each is refused by the email's key in the words any
    /// refused address gets, and no account, coaching space, membership or mail is made of it.
    /// </summary>
    [TestMethod]
    public async Task ACoachsAddressWithNoDotAfterTheAtOrWithADisplayNameIsRefusedAndNothingIsStored()
    {
        Start();
        using var visitor = CreateClient();
        var before = await StoredAsync();

        foreach (var (typed, address) in new[]
        {
            ("coach@gmail", "coach@gmail"),
            ("Coach <coach@example.test>", "coach@example.test"),
        })
        {
            var refused = await PostRegistrationAsync(visitor, typed);
            Assert.AreEqual(HttpStatusCode.BadRequest, refused.StatusCode, await refused.Content.ReadAsStringAsync());
            var errors = (await BodyAsync(refused)).GetProperty("errors");
            Assert.AreEqual("email", string.Join(", ", errors.EnumerateObject().Select(field => field.Name)), typed);
            CollectionAssert.AreEqual(
                EmailRefused,
                errors.GetProperty("email").EnumerateArray().Select(item => item.GetString()).ToArray(),
                typed);
            Assert.IsNull(await FindUserAsync(address), typed);
            Assert.AreEqual(before, await StoredAsync(), typed);
        }

        // The same form with the address alone and a dotted domain: taken, with its account, space, membership and mail.
        var taken = await PostRegistrationAsync(visitor, "a11a-dotted@example.test");
        Assert.AreEqual(HttpStatusCode.Accepted, taken.StatusCode, await taken.Content.ReadAsStringAsync());
        Assert.IsNotNull(await FindUserAsync("a11a-dotted@example.test"));
        Assert.AreEqual(
            (before.Users + 1, before.Tenants + 1, before.Memberships + 1, before.MailRequests + 1),
            await StoredAsync());
    }

    /// <summary>
    /// A confirmation link asked for again (trainee fix plan T1a) is answered alike for a waiting, a confirmed and an
    /// unknown account, by address or by id, never with a link in the answer; and asking changes nothing about the
    /// account, so the link it was first sent still confirms it.
    /// </summary>
    [TestMethod]
    public async Task AskingForTheConfirmationLinkAgainAnswersAlikeForEveryAccountAndTheFirstLinkStillConfirms()
    {
        Start();
        var waiting = await RegisterAsync("a11a-again-waiting@example.test");
        var confirmed = await RegisterAsync("a11a-again-done@example.test");
        using (var owner = CreateClient())
        {
            await AssertStatusAsync(await ConfirmAsync(owner, confirmed.UserId, confirmed.Code, Password), HttpStatusCode.NoContent);
        }

        using var visitor = CreateClient();

        var answers = new List<string>();
        foreach (var body in new object[]
        {
            new { email = "a11a-again-waiting@example.test" },
            new { email = "A11a-Again-Done@Example.test" },
            new { email = "a11a-again-nobody@example.test" },
            new { userId = waiting.UserId },
            new { userId = confirmed.UserId },
            new { userId = Guid.NewGuid() },
        })
        {
            await RefreshCsrfAsync(visitor);
            var asked = await visitor.PostAsJsonAsync("/api/auth/confirmation-link", body, TestContext.CancellationToken);
            Assert.AreEqual(HttpStatusCode.Accepted, asked.StatusCode, await asked.Content.ReadAsStringAsync());
            answers.Add(await asked.Content.ReadAsStringAsync());
        }

        Assert.AreEqual(1, answers.Distinct().Count(), string.Join(Environment.NewLine, answers));
        using (var answer = JsonDocument.Parse(answers[0]))
        {
            Assert.AreEqual(
                "If that account is still waiting to be confirmed, a new link is on its way. It works for one day.",
                answer.RootElement.GetProperty("message").GetString());
            Assert.AreEqual(JsonValueKind.Null, answer.RootElement.GetProperty("developmentActionUrl").ValueKind);
        }

        // The first link still confirms the waiting account with the password chosen, and that password signs in.
        await AssertStatusAsync(await ConfirmAsync(visitor, waiting.UserId, waiting.Code, Password), HttpStatusCode.NoContent);
        using var later = CreateClient();
        Assert.AreEqual(HttpStatusCode.OK, (await SignInAsync(later, "a11a-again-waiting@example.test", Password)).StatusCode);
    }

    // ---------- the host ----------

    private void Start()
    {
        factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            var settings = new Dictionary<string, string?>
            {
                ["ConnectionStrings:Database"] = databaseConnection,
                ["Database:ApplyMigrationsOnStartup"] = "true",
                ["Seed:Enabled"] = "false",
                ["Messaging:Realtime:Enabled"] = "false",
                ["Application:PublicBaseUrl"] = "http://localhost:4200",
                ["Media:StorageRoot"] = Path.Combine(Path.GetTempPath(), databaseName!, "media"),
                ["Media:PurgeEnabled"] = "false",
                ["Notifications:Email:Enabled"] = "false",
                ["Notifications:Email:Adapter"] = "Captured",
            };
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(settings));
        });
    }

    private WebApplicationFactory<Program> RequiredFactory =>
        factory ?? throw new InvalidOperationException("The test application is not initialized.");

    private HttpClient CreateClient() => RequiredFactory.CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        HandleCookies = true,
        BaseAddress = new Uri("http://localhost"),
    });

    // ---------- accounts ----------

    private sealed record Registered(Guid UserId, string Code);

    private async Task<HttpResponseMessage> PostRegistrationAsync(HttpClient client, string email)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/auth/register/coach",
            new
            {
                displayName = "A11a Coach",
                email,
                workspaceName = "A11a Gym " + email,
                timeZoneId = "Asia/Beirut",
                defaultCulture = "en-LB",
                defaultCurrencyCode = "USD",
                weekStartsOn = "Monday",
            },
            TestContext.CancellationToken);
    }

    /// <summary>Registers an account, left unconfirmed, and returns its confirmation link's id and code.</summary>
    private async Task<Registered> RegisterAsync(string email)
    {
        using var visitor = CreateClient();
        var registration = await PostRegistrationAsync(visitor, email);
        Assert.AreEqual(HttpStatusCode.Accepted, registration.StatusCode, await registration.Content.ReadAsStringAsync());
        var link = (await BodyAsync(registration)).GetProperty("developmentConfirmationUrl").GetString()
            ?? throw new AssertFailedException("Development registration returns its confirmation link.");
        var query = QueryHelpers.ParseQuery(new Uri(link).Query);
        return new Registered(Guid.Parse(query["userId"].ToString()), query["code"].ToString());
    }

    /// <summary>
    /// An account left unconfirmed with <c>Password</c> on it, as a coach's registration left one before T2c: the
    /// form sets none now, but such accounts remain, and sign-in still answers them.
    /// </summary>
    private async Task RegisterWithPasswordAsync(string email)
    {
        await RegisterAsync(email);
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = await users.FindByEmailAsync(email) ?? throw new AssertFailedException($"{email} was not registered.");
        Assert.IsTrue((await users.AddPasswordAsync(user, Password)).Succeeded);
        Assert.IsFalse(user.EmailConfirmed);
    }

    private async Task<ApplicationUser?> FindUserAsync(string email)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email);
    }

    /// <summary>How many accounts, coaching spaces, memberships and account mail requests the database holds.</summary>
    private async Task<(int Users, int Tenants, int Memberships, int MailRequests)> StoredAsync()
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var token = TestContext.CancellationToken;
        return (
            await context.Users.AsNoTracking().CountAsync(token),
            await context.Tenants.IgnoreQueryFilters().AsNoTracking().CountAsync(token),
            await context.TenantMemberships.IgnoreQueryFilters().AsNoTracking().CountAsync(token),
            await context.AccountActionMailRequests.IgnoreQueryFilters().AsNoTracking().CountAsync(token));
    }

    private async Task<HttpResponseMessage> SignInAsync(HttpClient client, string email, string password)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/auth/login",
            new { email, password, rememberMe = false },
            TestContext.CancellationToken);
    }

    private async Task<HttpResponseMessage> CheckAsync(HttpClient client, Guid userId, string code)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/auth/confirm-email/check",
            new { userId, code },
            TestContext.CancellationToken);
    }

    /// <summary>Confirms as the link's page does; a password, when given, is the one chosen there (T2c).</summary>
    private async Task<HttpResponseMessage> ConfirmAsync(HttpClient client, Guid userId, string code, string? password = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/auth/confirm-email",
            new { userId, code, password },
            TestContext.CancellationToken);
    }

    private static async Task RefreshCsrfAsync(HttpClient client)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        client.DefaultRequestHeaders.Add("X-XSRF-TOKEN", csrf.GetProperty("token").GetString());
    }

    private static string Base64Url(string text) =>
        WebEncoders.Base64UrlEncode(System.Text.Encoding.UTF8.GetBytes(text));

    // ---------- answers ----------

    private async Task<JsonElement> BodyAsync(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.CancellationToken);

    private static async Task AssertStatusAsync(HttpResponseMessage response, HttpStatusCode status) =>
        Assert.AreEqual(status, response.StatusCode, await response.Content.ReadAsStringAsync());

    private async Task AssertLockedAsync(HttpResponseMessage response)
    {
        Assert.AreEqual(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.AreEqual("account_locked", (await BodyAsync(response)).GetProperty("code").GetString());
        var retryAfter = response.Headers.RetryAfter?.Delta
            ?? throw new AssertFailedException("A locked account must say when to try again.");
        Assert.IsTrue(
            retryAfter > TimeSpan.FromMinutes(14) && retryAfter <= TimeSpan.FromMinutes(15),
            $"Retry-After was {retryAfter}; the lock lasts fifteen minutes.");
    }

    private static bool AuthCookieSet(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var cookies)
        && cookies.Any(cookie => cookie.StartsWith("tb-gym.auth=", StringComparison.Ordinal));
}
