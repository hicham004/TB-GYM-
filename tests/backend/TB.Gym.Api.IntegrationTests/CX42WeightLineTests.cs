using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX42a (PRG-016, CLI-017, the lead's call L98): "Hide my weight line" is kept on the account,
/// as the theme and the unit are. It needs a session and a valid antiforgery token, says plainly when the wish is
/// missing, holds on every device, is private to its account, refuses a platform-blocked account, survives two saves at
/// once without a server error, and its migration goes back only while nobody has hidden their line. No workspace case:
/// the setting belongs to the account. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX42aWeightLineUrl = "/api/auth/me/weight-line";

    [TestMethod]
    public async Task CX42aTheWeightLineWishIsTheAccountsHeldOnEveryDeviceAndPrivate()
    {
        using var account = CreateClient();
        await RegisterCoachAsync(account, "cx42a-line@example.test", "Line", "Owner");
        Assert.IsFalse((await CX42aSettingsAsync(account)).HidesWeightLine, "Shown for every account until it says otherwise.");

        // The wish must be said: a missing or empty one is refused with a plain line, and nothing changes.
        foreach (var body in new object[] { new { }, new { hidden = (bool?)null } })
        {
            await RefreshCsrfAsync(account);
            var refused = await account.PutAsJsonAsync(CX42aWeightLineUrl, body);
            await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
            using var problem = JsonDocument.Parse(await refused.Content.ReadAsStringAsync());
            Assert.AreEqual(
                "Say whether to hide your weight line.",
                problem.RootElement.GetProperty("errors").GetProperty("hidden")[0].GetString());
        }

        Assert.IsFalse((await CX42aSettingsAsync(account)).HidesWeightLine);

        // True, false and true again, each answered with the whole account and read back; the same value twice is no error.
        foreach (var hidden in new[] { true, false, true, true })
        {
            var saved = await CX42aSaveAsync(account, hidden);
            await AssertStatusAsync(saved, HttpStatusCode.OK);
            var answer = await RequiredJsonAsync<CX42aSettings>(saved);
            Assert.AreEqual(("cx42a-line@example.test", hidden), (answer.Email, answer.HidesWeightLine));
            Assert.AreEqual(hidden, (await CX42aSettingsAsync(account)).HidesWeightLine);
        }

        // It is the account's: another device signing in finds it, and the theme and the unit stay what they were.
        using var phone = CreateClient();
        await RefreshCsrfAsync(phone);
        var login = await phone.PostAsJsonAsync(
            "/api/auth/login",
            new { email = "cx42a-line@example.test", password = Password, rememberMe = false });
        await AssertStatusAsync(login, HttpStatusCode.OK);
        var signedIn = await RequiredJsonAsync<CX42aSettings>(login);
        Assert.AreEqual((true, "system", "Kilogram"), (signedIn.HidesWeightLine, signedIn.PreferredThemeMode, signedIn.PreferredWeightUnit));
        await RefreshCsrfAsync(phone);
        await AssertStatusAsync(await phone.PutAsJsonAsync("/api/auth/me/theme", new { mode = "dark" }), HttpStatusCode.OK);
        Assert.IsTrue((await CX42aSettingsAsync(account)).HidesWeightLine, "The theme never moves it.");

        // Another person's wish never moves this one.
        using var other = CreateClient();
        await RegisterCoachAsync(other, "cx42a-line-other@example.test", "Other", "Gym");
        Assert.IsFalse((await CX42aSettingsAsync(other)).HidesWeightLine);
        await AssertStatusAsync(await CX42aSaveAsync(account, false), HttpStatusCode.OK);
        await AssertStatusAsync(await CX42aSaveAsync(other, true), HttpStatusCode.OK);
        Assert.AreEqual((false, true), ((await CX42aSettingsAsync(account)).HidesWeightLine, (await CX42aSettingsAsync(other)).HidesWeightLine));

        // After a sign-out it is still the account's.
        await RefreshCsrfAsync(other);
        await AssertStatusAsync(await other.PostAsync("/api/auth/logout", null), HttpStatusCode.NoContent);
        using var back = CreateClient();
        await RefreshCsrfAsync(back);
        var again = await back.PostAsJsonAsync(
            "/api/auth/login",
            new { email = "cx42a-line-other@example.test", password = Password, rememberMe = false });
        await AssertStatusAsync(again, HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<CX42aSettings>(again)).HidesWeightLine);
    }

    [TestMethod]
    public async Task CX42aTheWeightLineWishNeedsASessionATokenAndAnAccountThePlatformHasNotBlocked()
    {
        using var stranger = CreateClient();
        await AssertStatusAsync(await stranger.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden = true }), HttpStatusCode.Unauthorized);

        using var account = CreateClient();
        await RegisterCoachAsync(account, "cx42a-line-csrf@example.test", "Csrf", "Owner");
        foreach (var token in new[] { null, "forged-token" })
        {
            account.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
            if (token is not null) account.DefaultRequestHeaders.Add("X-XSRF-TOKEN", token);
            var refused = await account.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden = true });
            await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
            using var body = JsonDocument.Parse(await refused.Content.ReadAsStringAsync());
            Assert.AreEqual("antiforgery_token_invalid", body.RootElement.GetProperty("code").GetString());
        }

        Assert.IsFalse((await CX42aSettingsAsync(account)).HidesWeightLine, "A refused write changes nothing.");

        // A platform-blocked account is answered as signed out, a valid token in hand, and its wish does not move.
        var userId = await N9a1UserIdAsync(account);
        await RefreshCsrfAsync(account);
        await using (var scope = RequiredFactory.Services.CreateAsyncScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            Assert.AreEqual(1, await context.Database.ExecuteSqlAsync(
                $"""UPDATE identity."Users" SET "IsPlatformBlocked" = true WHERE "Id" = {userId}"""));
        }

        await AssertStatusAsync(
            await account.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden = true }), HttpStatusCode.Unauthorized);
        Assert.AreEqual(0L, await A7ScalarAsync(
            $"""SELECT count(*) FROM identity."Users" WHERE "Id" = '{userId}' AND "HidesWeightLine" """));
    }

    [TestMethod]
    public async Task CX42aTwoWeightLineSavesAtOnceEndOnOneOfTheTwoWithNoServerError()
    {
        using var account = CreateClient();
        await RegisterCoachAsync(account, "cx42a-line-race@example.test", "Race", "Owner");
        for (var round = 0; round < 3; round++)
        {
            await RefreshCsrfAsync(account);
            var answers = await Task.WhenAll(
                account.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden = true }),
                account.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden = false }));
            foreach (var answer in answers)
            {
                if (answer.StatusCode == HttpStatusCode.OK) continue;

                // The one that lost the race is told so, in the account's own words; never a 500.
                await AssertStatusAsync(answer, HttpStatusCode.BadRequest);
                using var problem = JsonDocument.Parse(await answer.Content.ReadAsStringAsync());
                Assert.AreEqual(
                    "Your account changed at the same moment. Try again.",
                    problem.RootElement.GetProperty("errors").GetProperty("identity")[0].GetString());
            }

            Assert.IsTrue(answers.Any(item => item.StatusCode == HttpStatusCode.OK), "One of the two is kept.");
            var kept = (await CX42aSettingsAsync(account)).HidesWeightLine;
            var winners = new List<bool>();
            foreach (var answer in answers.Where(item => item.StatusCode == HttpStatusCode.OK))
            {
                winners.Add((await RequiredJsonAsync<CX42aSettings>(answer)).HidesWeightLine);
            }

            CollectionAssert.Contains(winners, kept, "The account ends on a value one of the saves answered.");
        }
    }

    [TestMethod]
    public async Task CX42aTheWeightLineMigrationRevertsWhileNobodyHidesTheirLineAndRefusesOnceSomeoneDoes()
    {
        const string columnSql =
            """
            SELECT count(*) FROM information_schema.columns
            WHERE table_schema = 'identity' AND table_name = 'Users' AND column_name = 'HidesWeightLine'
            """;
        using var account = CreateClient();
        await RegisterCoachAsync(account, "cx42a-line-migration@example.test", "Migration", "Owner");
        Assert.AreEqual(1L, await A7ScalarAsync(columnSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_HideWeightLine", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With nobody's line hidden: back to the schema before it, the account kept; then up again, every account shown.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(columnSql));
        Assert.AreEqual(1L, await A7ScalarAsync(
            """SELECT count(*) FROM identity."Users" WHERE "Email" = 'cx42a-line-migration@example.test'"""));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(1L, await A7ScalarAsync(columnSql));
        Assert.IsFalse((await CX42aSettingsAsync(account)).HidesWeightLine);

        // Once someone hides their line, the way back stops with a plain message and the wish stays.
        await AssertStatusAsync(await CX42aSaveAsync(account, true), HttpStatusCode.OK);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(1L, await A7ScalarAsync(columnSql));
        // A refused way back still reverts any later migration, each in its own transaction: up again before the app is used.
        await migrator.MigrateAsync();
        Assert.IsTrue((await CX42aSettingsAsync(account)).HidesWeightLine);
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> CX42aSaveAsync(HttpClient account, bool hidden)
    {
        await RefreshCsrfAsync(account);
        return await account.PutAsJsonAsync(CX42aWeightLineUrl, new { hidden });
    }

    private static Task<CX42aSettings> CX42aSettingsAsync(HttpClient account) =>
        ReadSliceAsync<CX42aSettings>(account, "/api/auth/me");

    private sealed record CX42aSettings(
        string Email,
        string PreferredThemeMode,
        string PreferredWeightUnit,
        bool HidesWeightLine);
}
