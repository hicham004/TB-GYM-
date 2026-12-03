using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T2a2 (CLI-019, CLI-027, ADR 0021; the lead's calls L25 and L27), against PostgreSQL: a
/// password asked again to close an account or to change it counts towards the lock as sign-in counts it, and the count
/// survives the refusal; the password rule is twelve characters of any kind, refusing a common password and one holding
/// the email's name, while a password made under the earlier rule still signs in; and a changed or reset password tells
/// the account by a notice with no token, never at the first password. Every name, address and password is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T2a2ChangedSubject = "Your TB Gym password was changed";

    private const string T2a2ResetSubject = "Reset your TB Gym password";

    private const string T2a2RecoveryLink = "http://localhost:4200/auth/forgot-password";

    private const string T2a2LockedWords = "This account is locked after too many wrong passwords.";

    private const string T2a2NewPassword = "cedar and sea at dawn";

    private static readonly string[] T2a2IdentityField = ["identity"];

    private const string CX08aResetCheckUrl = "/api/auth/reset-password/check";

    private const string CX08aSpentResetWords = "This reset link has expired or was already used. Ask for a new one.";

    /// <summary>A code no link ever carried: "AAAA", base64url.</summary>
    private const string CX08aMadeUpCode = "QUFBQQ";

    // ---------- 1. wrong passwords count ----------

    [TestMethod]
    public async Task T2a2FiveWrongPasswordsWhileClosingLockTheAccountAndEachCountSurvivesItsRefusal()
    {
        const string email = "t2a2-closing-client@example.test";
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "t2a2-closing-owner@example.test", "Maya Owner", "T2a2 Closing Gym");
        using var client = CreateClient();
        await N9eInviteAsync(owner, client, tenant, email, newAccount: true, "Cordelia", "Wintringham");
        var userId = await N9a1UserIdAsync(client);

        // Each wrong password is refused as before, and counted: the closing's own transaction rolled back, the count did not.
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            var wrong = await N9eCloseAsync(client, $"Not-the-password-{attempt}");
            await AssertStatusAsync(wrong, HttpStatusCode.BadRequest);
            Assert.AreEqual(AccountClosureText.PasswordWrong, (await RequiredJsonAsync<N9a1Problem>(wrong)).Errors["password"].Single());
            Assert.AreEqual(attempt, await T2a2FailedCountAsync(userId), $"After wrong password {attempt}.");
        }

        // The fifth locks the account, in sign-in's words and with the time left.
        await T2a2AssertLockedAsync(await N9eCloseAsync(client, "Not-the-password-5"));

        // Locked, the right password closes nothing either, and sign-in is locked too.
        await T2a2AssertLockedAsync(await N9eCloseAsync(client, Password));
        Assert.IsEmpty(await N9eClosuresAsync(userId));
        CollectionAssert.AreEqual(new[] { (tenant, "Client", "Active") }, await N9eMembershipsAsync(userId));
        using var fresh = CreateClient();
        await T2a2AssertLockedAsync(await N9eLoginAsync(fresh, email));

        // Once the lock has run out, the right password closes the account.
        await T2a2EndLockAsync(userId);
        await AssertStatusAsync(await N9eCloseAsync(client, Password), HttpStatusCode.NoContent);
        Assert.HasCount(1, await N9eClosuresAsync(userId));
        T1aAssertLogNamesNobody(email, "Cordelia", "Wintringham");
    }

    [TestMethod]
    public async Task T2a2ChangingThePasswordCountsWrongCurrentPasswordsAndARightOneClearsTheCount()
    {
        const string email = "t2a2-change-coach@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "T2a2 Change Gym");
        var userId = await N9a1UserIdAsync(coach);

        // A wrong current password keeps its words, and counts.
        var wrong = await T2a2ChangeAsync(coach, "Not-the-password-2026", T2a2NewPassword);
        StringAssert.Contains(await A3RefusalAsync(wrong, HttpStatusCode.BadRequest), "Your current password isn't right.");
        Assert.AreEqual(1, await T2a2FailedCountAsync(userId));

        // The right one clears the count and changes the password.
        await AssertStatusAsync(await T2a2ChangeAsync(coach, Password, T2a2NewPassword), HttpStatusCode.NoContent);
        Assert.AreEqual(0, await T2a2FailedCountAsync(userId));

        // Five wrong current passwords lock the account; locked, the right one changes nothing.
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            await AssertStatusAsync(await T2a2ChangeAsync(coach, $"Not-the-password-{attempt}", "another passphrase here"), HttpStatusCode.BadRequest);
        }

        await T2a2AssertLockedAsync(await T2a2ChangeAsync(coach, "Not-the-password-5", "another passphrase here"));
        var hash = await T2a2PasswordHashAsync(userId);
        await T2a2AssertLockedAsync(await T2a2ChangeAsync(coach, T2a2NewPassword, "another passphrase here"));
        Assert.AreEqual(hash, await T2a2PasswordHashAsync(userId));

        // Sign-in is locked too; once it runs out, the password changed before the lock is the one that works.
        using var fresh = CreateClient();
        await T2a2AssertLockedAsync(await T2aSignInAsync(fresh, email, T2a2NewPassword));
        await T2a2EndLockAsync(userId);
        await AssertStatusAsync(await T2aSignInAsync(fresh, email, T2a2NewPassword), HttpStatusCode.OK);
        T1aAssertLogNamesNobody(email);
    }

    /// <summary>
    /// As sign-in does: a check whose count or clearing loses a race with another write of the account is answered as a
    /// wrong password, so a burst of guesses sent at once cannot tell the right one from the others.
    /// </summary>
    [TestMethod]
    public async Task T2a2APasswordCheckThatLosesARaceIsAnsweredAsWrongAndCountsNothingItDidNotSave()
    {
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "t2a2-race-coach@example.test", "Hadi Farah", "T2a2 Race Gym");
        var userId = await N9a1UserIdAsync(coach);
        await T2aExecuteAsync($"""UPDATE identity."Users" SET "AccessFailedCount" = 2 WHERE "Id" = '{userId}'""");

        // Each check reads the account, then another write of it lands before the check saves anything.
        foreach (var password in new[] { Password, "Not-the-password-2026" })
        {
            await using var scope = RequiredFactory.Services.CreateAsyncScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = await users.FindByIdAsync(userId.ToString()) ?? throw new AssertFailedException("No account.");
            await T2aExecuteAsync($"""UPDATE identity."Users" SET "ConcurrencyStamp" = '{Guid.NewGuid()}' WHERE "Id" = '{userId}'""");
            Assert.AreEqual(PasswordAttemptOutcome.Wrong, (await PasswordAttempts.CheckAsync(users, user, password)).Outcome);
            Assert.AreEqual(2, await T2a2FailedCountAsync(userId));
        }

        // Read again with nothing racing it, the right password is right and clears the count.
        await using (var scope = RequiredFactory.Services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = await users.FindByIdAsync(userId.ToString()) ?? throw new AssertFailedException("No account.");
            Assert.AreEqual(PasswordAttemptOutcome.Right, (await PasswordAttempts.CheckAsync(users, user, Password)).Outcome);
        }

        Assert.AreEqual(0, await T2a2FailedCountAsync(userId));
    }

    // ---------- 2. the password rule ----------

    [TestMethod]
    public async Task T2a2TheRuleAsksTwelveCharactersOfAnyKindAndRefusesACommonPasswordOrTheEmailsName()
    {
        const string email = "t2a2-rule-coach@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "T2a2 Rule Gym");
        var userId = await N9a1UserIdAsync(coach);
        var hash = await T2a2PasswordHashAsync(userId);

        // Refused, each with its own words and nothing else, and nothing changed.
        foreach (var (password, words) in new[]
                 {
                     ("mountainlak", "Use at least 12 characters."),
                     ("Password1234", PasswordRule.TooCommonWords),
                     ("passwordpassword", PasswordRule.TooCommonWords),
                     ("My-T2a2-Rule-Coach-Pass", PasswordRule.HoldsEmailNameWords),
                     (new string('k', 129), PasswordRule.TooLongWords),
                 })
        {
            CollectionAssert.AreEqual(
                new[] { words },
                await T2a2IdentityErrorsAsync(await T2a2ChangeAsync(coach, Password, password)),
                password);
        }

        Assert.AreEqual(hash, await T2a2PasswordHashAsync(userId));
        Assert.IsEmpty(await T2a2NoticesAsync(userId));

        // Twelve small letters are enough: no kinds are asked.
        await AssertStatusAsync(await T2a2ChangeAsync(coach, Password, "mountainlake"), HttpStatusCode.NoContent);
        using var fresh = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(fresh, email, "mountainlake"), HttpStatusCode.OK);

        // A trainee choosing the first password at confirmation is asked the same rule, under the field's own name.
        using var house = await N9a1OpenHouseAsync("t2a2-rule");
        using var visitor = CreateClient();
        var link = await T1aFormAsync(visitor, "t2a2-rule-trainee@example.test", "Dalia", "Mansour", N9a1BirthDate);
        var common = await N9a1ConfirmAsync(visitor, link, "qwertyqwerty");
        await AssertStatusAsync(common, HttpStatusCode.BadRequest);
        CollectionAssert.AreEqual(new[] { PasswordRule.TooCommonWords }, (await RequiredJsonAsync<N9a1Problem>(common)).Errors["password"]);
        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, link, "beirut sunset"), HttpStatusCode.NoContent);
    }

    [TestMethod]
    public async Task T2a2APasswordMadeUnderTheEarlierRuleStillSignsInThoughTheRuleNowRefusesIt()
    {
        const string email = "t2a2-earlier-rule@example.test";
        // Four kinds and fifteen characters, as the earlier rule asked; it holds the email's name, which the rule now refuses.
        const string earlier = "T2a2-Earlier-Rule-2026!";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "T2a2 Earlier Gym");
        var userId = await N9a1UserIdAsync(coach);

        await T2a2SetHashAsync(userId, earlier);
        using var fresh = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(fresh, email, earlier), HttpStatusCode.OK);
        CollectionAssert.AreEqual(
            new[] { PasswordRule.HoldsEmailNameWords },
            await T2a2IdentityErrorsAsync(await T2a2ChangeAsync(fresh, earlier, earlier)));
    }

    // ---------- 3. the email when a password changes ----------

    [TestMethod]
    public async Task T2a2AChangedPasswordTellsTheAccountOnceWithNoTokenAndARefusedOneNever()
    {
        const string email = "t2a2-notice-coach@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "T2a2 Notice Gym");
        var userId = await N9a1UserIdAsync(coach);

        // The first password, given at confirmation (T2c), told nobody; refused changes tell nobody either.
        Assert.IsEmpty(await T2a2NoticesAsync(userId));
        await AssertStatusAsync(await T2a2ChangeAsync(coach, "Not-the-password-2026", T2a2NewPassword), HttpStatusCode.BadRequest);
        await AssertStatusAsync(await T2a2ChangeAsync(coach, Password, "passwordpassword"), HttpStatusCode.BadRequest);
        Assert.IsEmpty(await T2a2NoticesAsync(userId));

        // One change, one notice, asked by the account itself.
        await AssertStatusAsync(await T2a2ChangeAsync(coach, Password, T2a2NewPassword), HttpStatusCode.NoContent);
        CollectionAssert.AreEqual(
            new[] { (AccountActionMailSources.PasswordChange, (Guid?)userId) },
            await T2a2NoticesAsync(userId));

        // It goes even though the change moved the account's stamp, says what to do, links to password recovery, and
        // carries no code, no account and no address; its attempt minted nothing.
        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        var notice = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == email);
        Assert.AreEqual(T2a2ChangedSubject, notice.Subject);
        Assert.AreEqual(T2a2RecoveryLink, notice.ActionUrl);
        Assert.Contains("If this was you, nothing else is needed. If it wasn't, reset your password now.", notice.TextBody);
        foreach (var secret in new[] { "code=", "userId", email, userId.ToString(), "Hadi" })
        {
            Assert.DoesNotContain(secret, notice.TextBody, StringComparison.OrdinalIgnoreCase, secret);
        }

        Assert.AreEqual((1L, 0L), (
            await T1aScalarAsync<long>("""SELECT count(*) FROM identity."ActionMailAttempts" WHERE "ActionKind" = 'PasswordChanged' AND "Outcome" = 'Succeeded'"""),
            await T1aScalarAsync<long>("""SELECT count(*) FROM identity."ActionMailAttempts" WHERE "ActionKind" = 'PasswordChanged' AND "TokenMintedAtUtc" IS NOT NULL""")));

        // The database refuses a mint recorded for it, as for every notice.
        var refused = await Assert.ThrowsAsync<PostgresException>(() => T2aExecuteAsync(
            """UPDATE identity."ActionMailAttempts" SET "TokenMintedAtUtc" = "StartedAtUtc" WHERE "ActionKind" = 'PasswordChanged'""",
            withoutTriggers: true));
        Assert.AreEqual(("23514", "CK_AccountActionMailAttempts_NoticeMintsNothing"), (refused.SqlState, refused.ConstraintName));
        T1aAssertLogNamesNobody(email);
    }

    [TestMethod]
    public async Task T2a2AResetTellsTheAccountOnceAndASpentLinkNever()
    {
        const string email = "t2a2-reset-coach@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "T2a2 Reset Gym");
        var userId = await N9a1UserIdAsync(coach);
        using var visitor = CreateClient();
        var link = await T2a2ResetLinkAsync(visitor, email);

        await AssertStatusAsync(await T2a2ResetAsync(visitor, link, T2a2NewPassword), HttpStatusCode.NoContent);
        CollectionAssert.AreEqual(
            new[] { (AccountActionMailSources.PasswordReset, (Guid?)null) },
            await T2a2NoticesAsync(userId));

        // The spent link changes nothing and tells nobody again.
        await AssertStatusAsync(await T2a2ResetAsync(visitor, link, "another passphrase here"), HttpStatusCode.BadRequest);
        Assert.HasCount(1, await T2a2NoticesAsync(userId));

        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        var notice = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == email);
        Assert.AreEqual((T2a2ChangedSubject, T2a2RecoveryLink), (notice.Subject, notice.ActionUrl));
        await AssertStatusAsync(await T2aSignInAsync(visitor, email, T2a2NewPassword), HttpStatusCode.OK);
        T1aAssertLogNamesNobody(email);
    }

    [TestMethod]
    public async Task T2a2TheFirstPasswordTellsNobody()
    {
        // A coach's confirmation (T2c), an invitation's new account and a trainee's confirmation each give a first password.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "t2a2-first-owner@example.test", "Maya Owner", "T2a2 First Gym");
        using var client = CreateClient();
        await N9eInviteAsync(owner, client, tenant, "t2a2-first-client@example.test", newAccount: true, "Cordelia", "Wintringham");
        using var house = await N9a1OpenHouseAsync("t2a2-first");
        using var visitor = CreateClient();
        var link = await T1aFormAsync(visitor, "t2a2-first-trainee@example.test", "Dalia", "Mansour", N9a1BirthDate);
        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, link, T2a2NewPassword), HttpStatusCode.NoContent);

        Assert.AreEqual(0L, await T1aScalarAsync<long>(
            """SELECT count(*) FROM identity."ActionMailRequests" WHERE "ActionKind" = 'PasswordChanged'"""));
    }

    // ---------- 4. a reset link read first (the trainee fix plan's CX08a) ----------

    [TestMethod]
    public async Task CX08aAResetLinkIsReadWithoutBeingSpentAndEveryRefusalReadsAlike()
    {
        const string email = "cx08a-reset-coach@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, email, "Hadi Farah", "CX08a Reset Gym");
        var userId = await N9a1UserIdAsync(coach);
        using var visitor = CreateClient();
        var link = await T2a2ResetLinkAsync(visitor, email);
        var code = QueryValue(link, "code");
        var hash = await T2a2PasswordHashAsync(userId);

        // Read twice: 204 each time, with nothing written and nothing in the log.
        var logFrom = RequiredEveryLogLine.Text.Length;
        await AssertStatusAsync(await CX08aCheckResetAsync(visitor, userId, code), HttpStatusCode.NoContent);
        await AssertStatusAsync(await CX08aCheckResetAsync(visitor, userId, code), HttpStatusCode.NoContent);
        CX08aAssertLogSince(logFrom, code, userId.ToString());
        Assert.AreEqual(hash, await T2a2PasswordHashAsync(userId));

        // The link then still resets: reading it spent nothing.
        await AssertStatusAsync(await T2a2ResetAsync(visitor, link, T2a2NewPassword), HttpStatusCode.NoContent);

        // Spent now. A made-up code, an unknown account id, an empty one and an empty code answer the same 400, word for
        // word, and so does the reset itself for the spent link.
        logFrom = RequiredEveryLogLine.Text.Length;
        var bodies = new List<string>();
        foreach (var (askedFor, askedWith) in new[]
                 {
                     (userId, code),
                     (userId, CX08aMadeUpCode),
                     (Guid.NewGuid(), code),
                     (Guid.Empty, code),
                     (userId, string.Empty),
                 })
        {
            var refused = await CX08aCheckResetAsync(visitor, askedFor, askedWith);
            await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
            bodies.Add(await refused.Content.ReadAsStringAsync());
        }

        CX08aAssertLogSince(logFrom, code, userId.ToString());
        Assert.HasCount(1, bodies.Distinct(), string.Join(" | ", bodies));
        var answer = System.Text.Json.JsonSerializer.Deserialize<N9a1Answer>(bodies[0], System.Text.Json.JsonSerializerOptions.Web)!;
        Assert.AreEqual(("invalid_or_expired_token", CX08aSpentResetWords), (answer.Code, answer.Message));
        var spentReset = await T2a2ResetAsync(visitor, link, "another passphrase here");
        await AssertStatusAsync(spentReset, HttpStatusCode.BadRequest);
        Assert.AreEqual(bodies[0], await spentReset.Content.ReadAsStringAsync());
        await AssertStatusAsync(await T2aSignInAsync(visitor, email, T2a2NewPassword), HttpStatusCode.OK);
    }

    [TestMethod]
    public async Task CX08aTheResetLinkCheckRefusesAMissingAntiforgeryTokenAndSharesTheResetsLimit()
    {
        // A page elsewhere asking about somebody's link: refused before anything is read.
        using var crossSite = CreateClient();
        foreach (var token in new[] { (string?)null, "forged-token" })
        {
            crossSite.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
            if (token is not null)
            {
                crossSite.DefaultRequestHeaders.Add("X-XSRF-TOKEN", token);
            }

            var refused = await crossSite.PostAsJsonAsync(CX08aResetCheckUrl, new { userId = Guid.NewGuid(), code = CX08aMadeUpCode });
            Assert.AreEqual("antiforgery_token_invalid", (await N9a1AnswerAsync(refused, HttpStatusCode.BadRequest)).Code, token ?? "none");
        }

        // PublicAuthentication's allowance from one network, thirty a minute: thirty checks are answered, the next is
        // refused with the time to wait, and the reset, under the same allowance, is refused alike.
        using var visitor = T1aClient("198.51.100.81");
        await RefreshCsrfAsync(visitor);
        for (var attempt = 1; attempt <= 30; attempt++)
        {
            var response = await visitor.PostAsJsonAsync(CX08aResetCheckUrl, new { userId = Guid.NewGuid(), code = CX08aMadeUpCode });
            Assert.AreEqual("invalid_or_expired_token", (await N9a1AnswerAsync(response, HttpStatusCode.BadRequest)).Code, $"Attempt {attempt}.");
        }

        var limited = await visitor.PostAsJsonAsync(CX08aResetCheckUrl, new { userId = Guid.NewGuid(), code = CX08aMadeUpCode });
        Assert.AreEqual("too_many_attempts", (await N9a1AnswerAsync(limited, HttpStatusCode.TooManyRequests)).Code);
        Assert.IsNotNull(limited.Headers.RetryAfter, "A refused check says when to try again.");
        var reset = await visitor.PostAsJsonAsync("/api/auth/reset-password", new
        {
            userId = Guid.NewGuid(),
            code = CX08aMadeUpCode,
            newPassword = T2a2NewPassword,
        });
        Assert.AreEqual("too_many_attempts", (await N9a1AnswerAsync(reset, HttpStatusCode.TooManyRequests)).Code);
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> T2a2ChangeAsync(HttpClient client, string currentPassword, string newPassword)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword, newPassword });
    }

    /// <summary>A change refused for the new password: 400, and every sentence Identity's refusals gave.</summary>
    private static async Task<string[]> T2a2IdentityErrorsAsync(HttpResponseMessage response)
    {
        await AssertStatusAsync(response, HttpStatusCode.BadRequest);
        var errors = (await RequiredJsonAsync<N9a1Problem>(response)).Errors;
        CollectionAssert.AreEqual(T2a2IdentityField, errors.Keys.ToArray());
        return errors["identity"];
    }

    /// <summary>Sign-in's lock: 429, its code and words, and the time left, close to fifteen minutes.</summary>
    private static async Task T2a2AssertLockedAsync(HttpResponseMessage response)
    {
        await AssertStatusAsync(response, HttpStatusCode.TooManyRequests);
        var seconds = int.Parse(response.Headers.GetValues("Retry-After").Single(), System.Globalization.CultureInfo.InvariantCulture);
        Assert.IsTrue(seconds is > 14 * 60 and <= 15 * 60, $"Retry-After {seconds}.");
        var body = await RequiredJsonAsync<N9eRefusal>(response);
        Assert.AreEqual("account_locked", body.Code);
        StringAssert.StartsWith(body.Message, T2a2LockedWords);
    }

    /// <summary>The password-recovery form, a sweep, and the reset link the mailbox received.</summary>
    private async Task<string> T2a2ResetLinkAsync(HttpClient client, string email)
    {
        await RefreshCsrfAsync(client);
        await AssertStatusAsync(await client.PostAsJsonAsync("/api/auth/forgot-password", new { email }), HttpStatusCode.Accepted);
        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        return CapturedNoticeMail.Captured
            .Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == email && item.Subject == T2a2ResetSubject)
            .ActionUrl!;
    }

    private static async Task<HttpResponseMessage> T2a2ResetAsync(HttpClient client, string link, string newPassword)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/reset-password", new
        {
            userId = Guid.Parse(QueryValue(link, "userId")),
            code = QueryValue(link, "code"),
            newPassword,
        });
    }

    /// <summary>What the reset page asks as it opens (CX08a): the account and the code its link carries.</summary>
    private static async Task<HttpResponseMessage> CX08aCheckResetAsync(HttpClient client, Guid userId, string code)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(CX08aResetCheckUrl, new { userId, code });
    }

    /// <summary>Nothing logged since <paramref name="from"/> holds any of <paramref name="secrets"/>.</summary>
    private void CX08aAssertLogSince(int from, params string[] secrets)
    {
        var log = RequiredEveryLogLine.Text[from..];
        foreach (var secret in secrets)
        {
            Assert.DoesNotContain(secret, log, StringComparison.OrdinalIgnoreCase, $"The log holds '{secret}'.");
        }
    }

    /// <summary>The changed-password notices asked for the account: the flow that asked and who asked.</summary>
    private async Task<(string Source, Guid? RequestedBy)[]> T2a2NoticesAsync(Guid userId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT "RequestSource", "RequestedByUserId" FROM identity."ActionMailRequests" WHERE "SubjectUserId" = @id AND "ActionKind" = 'PasswordChanged' ORDER BY "RequestedAtUtc" """;
        command.Parameters.AddWithValue("id", userId);
        var rows = new List<(string, Guid?)>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            rows.Add((reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetGuid(1)));
        }

        return [.. rows];
    }

    private async Task<int> T2a2FailedCountAsync(Guid userId) =>
        Convert.ToInt32(
            await N9eScalarAsync("""SELECT "AccessFailedCount" FROM identity."Users" WHERE "Id" = @id""", ("id", userId)),
            System.Globalization.CultureInfo.InvariantCulture);

    private async Task<string?> T2a2PasswordHashAsync(Guid userId) =>
        await N9eScalarAsync("""SELECT "PasswordHash" FROM identity."Users" WHERE "Id" = @id""", ("id", userId)) as string;

    /// <summary>The lock runs out, as fifteen minutes on the system clock would make it.</summary>
    private Task<int> T2a2EndLockAsync(Guid userId) =>
        T2aExecuteAsync($"""UPDATE identity."Users" SET "LockoutEnd" = now() - interval '1 minute' WHERE "Id" = '{userId}'""");

    /// <summary>A password set as the earlier rule allowed it, without asking today's rule.</summary>
    private async Task T2a2SetHashAsync(Guid userId, string password)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var user = await context.Users.SingleAsync(item => item.Id == userId);
        user.PasswordHash = users.PasswordHasher.HashPassword(user, password);
        await context.SaveChangesAsync();
    }
}
