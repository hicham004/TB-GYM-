using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Identity;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T1a, the confirmation link asked for again (CLI-025): <c>POST /api/auth/confirmation-link</c>
/// answers everyone alike and does the same work for everyone, names an account only when it still waits for its
/// confirmation, is not blocked or emptied and is under its own limit (one every two minutes, five a day), and is sent
/// by the queue, never inline. Forgot password for an account still waiting sends that link under the same limit.
/// </summary>
/// <remarks>
/// This fixture has no per-test source address, so every request of a test shares the route's ten-an-hour allowance;
/// each test here asks for a link fewer than ten times. Each test has a host and a database of its own, so the
/// allowance and the request rows start empty.
/// </remarks>
public sealed partial class Phase6B3CActionMailTests
{
    private const string T1aLinkQueued =
        "If that account is still waiting to be confirmed, a new link is on its way. It works for one day.";

    private const string T1aRecoveryQueued =
        "If the account is eligible, password reset instructions have been queued.";

    private const string T1aConfirmationSubject = "Confirm your TB Gym email address";

    private static readonly string[] T1aPostOnly = ["POST"];

    /// <summary>The answer's fields, in order: the same for everyone.</summary>
    private static readonly string[] T1aAnswerFields = ["message", "developmentActionUrl", "emailAvailable"];

    /// <summary>Past the two minutes a link waits after the one before it.</summary>
    private static readonly TimeSpan T1aPastTheSpacing = TimeSpan.FromMinutes(3);

    [TestMethod]
    public async Task T1aALinkAskedForAgainIsSentByTheQueueNotInlineAndConfirmsTheAccountByAddressOrById()
    {
        var byAddress = await T1aRegisterWaitingCoachAsync("again-address");
        var byId = await T1aRegisterWaitingCoachAsync("again-id");
        Clock.Advance(T1aPastTheSpacing);

        foreach (var (person, body) in new (T1aWaiting, object)[]
        {
            (byAddress, new { email = byAddress.Email }),
            (byId, new { userId = byId.UserId }),
        })
        {
            var mailBefore = CapturedMail.Captured.Count;
            var request = await T1aSingleNewRequestAsync(async () =>
            {
                var (status, answer) = await T1aAskForLinkAsync(body);
                T1aAssertLinkQueuedAnswer(status, answer);
            });

            // Queued for the account, and not sent while the caller waited.
            Assert.AreEqual(nameof(AccountActionKind.ConfirmEmail), request.ActionKind);
            Assert.AreEqual(person.UserId, request.SubjectUserId);
            Assert.IsNotNull(request.SubjectSecurityStampHash);
            Assert.AreEqual("confirmation-resend", request.RequestSource);
            Assert.AreEqual(nameof(AccountActionMailStatus.Pending), request.Status);
            Assert.HasCount(mailBefore, CapturedMail.Captured, "A link asked for again is never sent inline.");

            // The sweep sends it, and it confirms the account.
            await SweepAccountMailAsync();
            var sent = CapturedMail.Captured.Skip(mailBefore).ToArray();
            Assert.HasCount(1, sent);
            Assert.AreEqual(ActionMailScopes.Account, sent[0].Scope);
            Assert.AreEqual(request.Id, sent[0].RequestId);
            Assert.AreEqual(person.Email, sent[0].RecipientAddress);
            Assert.AreEqual(T1aConfirmationSubject, sent[0].Subject);
            var link = sent[0].ActionUrl ?? throw new AssertFailedException("The resent mail carried no link.");
            Assert.StartsWith($"{PublicOrigin}/auth/confirm-email?", link);
            Assert.AreEqual(person.UserId, Guid.Parse(QueryValue(link, "userId")));
            Assert.AreEqual(
                nameof(AccountActionMailStatus.Materialized),
                (await AccountRequestsAsync()).Single(row => row.Id == request.Id).Status);

            using var owner = CreateClient();
            await ConfirmEmailAsync(owner, link);
            await SignInAsync(owner, person.Email);
        }

        await AssertNoCredentialReachedStorageOrLogsAsync();
        T1aAssertTheLogNamesNobody(byAddress.Email, byId.Email);
    }

    [TestMethod]
    public async Task T1aEveryoneWhoAsksForALinkGetsTheSameAnswerAndOneRequestButOnlyAnAccountStillWaitingIsSentIt()
    {
        var waiting = await T1aRegisterWaitingCoachAsync("alike-waiting");
        var blocked = await T1aRegisterWaitingCoachAsync("alike-blocked");
        var emptied = await T1aRegisterWaitingCoachAsync("alike-emptied");
        var closed = await T1aRegisterWaitingCoachAsync("alike-closed");
        var confirmed = await CreateWorkspaceAsync("alike-confirmed");
        await ExecuteAsync(
            """UPDATE identity."Users" SET "IsPlatformBlocked" = true WHERE "Id" = @id""",
            ("id", blocked.UserId));
        // The addresses the sign-up sweep and an account's closure leave behind, which no mail reaches.
        await T1aMoveAddressAsync(emptied.UserId, $"removed-{emptied.UserId:N}@signup.tbgym.invalid");
        await T1aMoveAddressAsync(closed.UserId, $"closed-{closed.UserId:N}@closed.tbgym.invalid");
        Clock.Advance(T1aPastTheSpacing);
        // Registered a moment ago: its registration's link went out, so the next one waits two minutes.
        var overItsLimit = await T1aRegisterWaitingCoachAsync("alike-limit");
        var unknownAddress = $"t1a-alike-nobody-{Guid.NewGuid():N}@tbgym.test";

        var answers = new List<string>();
        var mailBefore = CapturedMail.Captured.Count;
        foreach (var (who, body) in new (string, object)[]
        {
            ("an account still waiting", new { email = waiting.Email }),
            ("a confirmed account", new { email = confirmed.CoachEmail }),
            ("an unknown address", new { email = unknownAddress }),
            ("a blocked account", new { email = blocked.Email }),
            ("an account over its limit", new { email = overItsLimit.Email }),
            ("an account the sign-up sweep emptied", new { userId = emptied.UserId }),
            ("an account a closure emptied", new { userId = closed.UserId }),
            ("an unknown id", new { userId = Guid.NewGuid() }),
            ("neither an address nor an id", new { }),
        })
        {
            var before = await T1aRequestCountAsync();
            var (status, answer) = await T1aAskForLinkAsync(body);
            Assert.AreEqual(HttpStatusCode.Accepted, status, $"{who}: {answer}");
            answers.Add(answer);
            Assert.AreEqual(before + 1, await T1aRequestCountAsync(), $"{who} must add exactly one request.");
        }

        Assert.AreEqual(1, answers.Distinct(StringComparer.Ordinal).Count(), string.Join(Environment.NewLine, answers));
        T1aAssertLinkQueuedAnswer(HttpStatusCode.Accepted, answers[0]);

        var resends = (await AccountRequestsAsync())
            .Where(row => row.RequestSource == AccountActionMailSources.ConfirmationResend)
            .ToArray();
        Assert.HasCount(9, resends);
        Assert.IsTrue(resends.All(row => row.ActionKind == nameof(AccountActionKind.ConfirmEmail)));
        Assert.AreEqual(waiting.UserId, resends.Single(row => row.SubjectUserId is not null).SubjectUserId);
        Assert.IsTrue(
            resends.Where(row => row.SubjectUserId is null).All(row => row.SubjectSecurityStampHash is null),
            "A request naming nobody carries nothing that could identify an account.");
        Assert.HasCount(mailBefore, CapturedMail.Captured, "Nothing is sent while the caller waits.");

        // The sweep sends one mail, to the account still waiting, and ends the others without an attempt.
        await SweepAccountMailAsync();
        var sent = CapturedMail.Captured.Skip(mailBefore).ToArray();
        Assert.HasCount(1, sent);
        Assert.AreEqual(waiting.Email, sent[0].RecipientAddress);
        Assert.AreEqual(T1aConfirmationSubject, sent[0].Subject);
        foreach (var unresolved in (await AccountRequestsAsync())
            .Where(row => row.RequestSource == AccountActionMailSources.ConfirmationResend && row.SubjectUserId is null))
        {
            Assert.AreEqual(nameof(AccountActionMailStatus.Suppressed), unresolved.Status);
            Assert.AreEqual(AccountActionMailCodes.SubjectUnresolved, unresolved.FailureCode);
            Assert.AreEqual(0, unresolved.AttemptCount);
        }

        await AssertNoCredentialReachedStorageOrLogsAsync();
        T1aAssertTheLogNamesNobody(
            waiting.Email, blocked.Email, emptied.Email, closed.Email, overItsLimit.Email, confirmed.CoachEmail, unknownAddress);
    }

    [TestMethod]
    public async Task T1aALinkWaitsTwoMinutesAfterTheLastAndFiveADayAreTheMostUntilTheOldestIsMoreThanADayOld()
    {
        var person = await T1aRegisterWaitingCoachAsync("limits");
        var registeredAt = Clock.UtcNow;
        // The registration's own link is the first of the day.
        await T1aAssertLinksAsync(person, named: 1, unresolved: 0, "after the registration");

        // A moment after it, the next one waits.
        await T1aAskAgainAsync(person);
        await T1aAssertLinksAsync(person, named: 1, unresolved: 1, "within two minutes of the registration");

        // Past two minutes each, the next four go: five in the day.
        for (var link = 2; link <= 5; link++)
        {
            Clock.Advance(T1aPastTheSpacing);
            await T1aAskAgainAsync(person);
            await T1aAssertLinksAsync(person, named: link, unresolved: 1, $"link {link} of the day");
        }

        // A sixth in the day waits, however long after the fifth.
        Clock.Advance(TimeSpan.FromMinutes(30));
        await T1aAskAgainAsync(person);
        await T1aAssertLinksAsync(person, named: 5, unresolved: 2, "a sixth link in the day");

        // A minute short of a day after the registration, its link still counts.
        Clock.Advance(registeredAt.AddDays(1).AddMinutes(-1) - Clock.UtcNow);
        await T1aAskAgainAsync(person);
        await T1aAssertLinksAsync(person, named: 5, unresolved: 3, "a minute short of a day");

        // Once it is more than a day old, four are left in the day and the next one goes.
        Clock.Advance(TimeSpan.FromMinutes(2));
        await T1aAskAgainAsync(person);
        await T1aAssertLinksAsync(person, named: 6, unresolved: 3, "once the oldest is more than a day old");
    }

    [TestMethod]
    public async Task T1aSixLinksAskedForAtOnceNameTheAccountOnceAndTheRestNobody()
    {
        const int atOnce = 6;
        var person = await T1aRegisterWaitingCoachAsync("at-once");
        Clock.Advance(T1aPastTheSpacing);
        await T1aAssertLinksAsync(person, named: 1, unresolved: 0, "after the registration");
        var before = await T1aRequestCountAsync();

        // One page's token, fetched once; then six requests sent together. The account's own lock is held from outside
        // while they are sent, so all six are in flight at once and wait at it before any of them counts; released,
        // they go one by one.
        using var visitor = CreateClient();
        await RefreshCsrfAsync(visitor);
        var lockKey = string.Concat("confirmation-link:", person.UserId.ToString("N"));
        Task<HttpResponseMessage>[] asked;
        long waitedTogether;
        await using (var gate = new NpgsqlConnection(RequiredConnection))
        {
            await gate.OpenAsync(TestContext.CancellationToken);
            await T1aAdvisoryAsync(gate, release: false, lockKey);
            try
            {
                asked = [.. Enumerable.Range(0, atOnce).Select(_ => visitor.PostAsJsonAsync(
                    "/api/auth/confirmation-link",
                    new { email = person.Email },
                    TestContext.CancellationToken))];
                waitedTogether = await T1aWaitersAtAnAdvisoryLockAsync(atOnce);
            }
            finally
            {
                await T1aAdvisoryAsync(gate, release: true, lockKey);
            }
        }

        var responses = await Task.WhenAll(asked);
        Assert.AreEqual(atOnce, waitedTogether, "All six requests waited at the account's lock at the same moment.");

        // The one answer for each, and one request each.
        var answers = new List<string>();
        foreach (var response in responses)
        {
            var answer = await response.Content.ReadAsStringAsync(TestContext.CancellationToken);
            T1aAssertLinkQueuedAnswer(response.StatusCode, answer);
            answers.Add(answer);
        }

        Assert.AreEqual(1, answers.Distinct(StringComparer.Ordinal).Count(), string.Join(Environment.NewLine, answers));
        Assert.AreEqual(before + atOnce, await T1aRequestCountAsync());

        // Exactly one names the account; the five after it fall within its two minutes and name nobody.
        var resends = (await AccountRequestsAsync())
            .Where(row => row.RequestSource == AccountActionMailSources.ConfirmationResend)
            .ToArray();
        Assert.HasCount(atOnce, resends);
        Assert.IsTrue(resends.All(row => row.ActionKind == nameof(AccountActionKind.ConfirmEmail)));
        Assert.AreEqual(person.UserId, resends.Single(row => row.SubjectUserId is not null).SubjectUserId);
        Assert.HasCount(atOnce - 1, resends.Where(row => row.SubjectUserId is null).ToArray());
        await T1aAssertLinksAsync(person, named: 2, unresolved: atOnce - 1, "after six at once");

        // One mail goes, to the account.
        var mailBefore = CapturedMail.Captured.Count;
        await SweepAccountMailAsync();
        var sent = CapturedMail.Captured.Skip(mailBefore).ToArray();
        Assert.HasCount(1, sent);
        Assert.AreEqual((person.Email, T1aConfirmationSubject), (sent[0].RecipientAddress, sent[0].Subject));
        T1aAssertTheLogNamesNobody(person.Email);
    }

    [TestMethod]
    public async Task T1aForgotPasswordForAnAccountStillWaitingQueuesItsConfirmationLinkUnderTheSameLimit()
    {
        var waiting = await T1aRegisterWaitingCoachAsync("recover-waiting");
        var confirmed = await CreateWorkspaceAsync("recover-confirmed");
        var confirmedId = await ScalarAsync<Guid>(
            """SELECT "Id" FROM identity."Users" WHERE "Email" = @email""",
            ("email", confirmed.CoachEmail));
        var unknownAddress = $"t1a-recover-nobody-{Guid.NewGuid():N}@tbgym.test";
        var answers = new List<string>();
        var mailBefore = CapturedMail.Captured.Count;

        // Moments after the registration's own link, recovery queues a confirmation that waits like a resend.
        var tooSoon = await T1aRecoverAsync(waiting.Email, answers);
        Assert.AreEqual(nameof(AccountActionKind.ConfirmEmail), tooSoon.ActionKind);
        Assert.IsNull(tooSoon.SubjectUserId);
        Assert.AreEqual("password-recovery-confirmation", tooSoon.RequestSource);

        Clock.Advance(T1aPastTheSpacing);
        var confirmation = await T1aRecoverAsync(waiting.Email, answers);
        Assert.AreEqual(nameof(AccountActionKind.ConfirmEmail), confirmation.ActionKind);
        Assert.AreEqual(waiting.UserId, confirmation.SubjectUserId);
        Assert.AreEqual("password-recovery-confirmation", confirmation.RequestSource);

        // The same limit as a link asked for again: one straight after it waits.
        var (status, answer) = await T1aAskForLinkAsync(new { email = waiting.Email });
        T1aAssertLinkQueuedAnswer(status, answer);
        Assert.AreEqual(2L, await T1aLinksNamingAsync(waiting.UserId), "The registration's link and the recovery's.");

        // A confirmed account is sent reset instructions as before; an unknown address names nobody.
        var reset = await T1aRecoverAsync(confirmed.CoachEmail, answers);
        Assert.AreEqual(nameof(AccountActionKind.ResetPassword), reset.ActionKind);
        Assert.AreEqual(confirmedId, reset.SubjectUserId);
        Assert.AreEqual(AccountActionMailSources.PublicPasswordRecovery, reset.RequestSource);
        var nobody = await T1aRecoverAsync(unknownAddress, answers);
        Assert.AreEqual(nameof(AccountActionKind.ResetPassword), nobody.ActionKind);
        Assert.IsNull(nobody.SubjectUserId);
        Assert.AreEqual(AccountActionMailSources.PublicPasswordRecovery, nobody.RequestSource);

        // One answer for all four, with no link in it, and nothing sent while the caller waited.
        Assert.AreEqual(1, answers.Distinct(StringComparer.Ordinal).Count(), string.Join(Environment.NewLine, answers));
        using (var recovery = JsonDocument.Parse(answers[0]))
        {
            Assert.AreEqual(T1aRecoveryQueued, recovery.RootElement.GetProperty("message").GetString());
            Assert.AreEqual(JsonValueKind.Null, recovery.RootElement.GetProperty("developmentActionUrl").ValueKind);
        }

        Assert.HasCount(mailBefore, CapturedMail.Captured, "Recovery is never sent inline.");

        // The sweep sends the waiting account its confirmation link and the confirmed one its reset link.
        await SweepAccountMailAsync();
        var sent = CapturedMail.Captured.Skip(mailBefore).ToArray();
        Assert.HasCount(2, sent);
        var confirmationMail = sent.Single(mail => mail.RequestId == confirmation.Id);
        Assert.AreEqual(waiting.Email, confirmationMail.RecipientAddress);
        Assert.AreEqual(T1aConfirmationSubject, confirmationMail.Subject);
        Assert.StartsWith($"{PublicOrigin}/auth/confirm-email?", confirmationMail.ActionUrl!);
        var resetMail = sent.Single(mail => mail.RequestId == reset.Id);
        Assert.AreEqual(confirmed.CoachEmail, resetMail.RecipientAddress);
        Assert.StartsWith($"{PublicOrigin}/auth/reset-password?", resetMail.ActionUrl!);

        using var owner = CreateClient();
        await ConfirmEmailAsync(owner, confirmationMail.ActionUrl!);
        await SignInAsync(owner, waiting.Email);

        await AssertNoCredentialReachedStorageOrLogsAsync();
        T1aAssertTheLogNamesNobody(waiting.Email, confirmed.CoachEmail, unknownAddress);
    }

    [TestMethod]
    public async Task T1aTheLinkRouteIsAnAnonymousPostWithALimitOfItsOwnAndRefusesAMissingAntiforgeryToken()
    {
        var route = RequiredFactory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName == "RequestConfirmationLink");
        Assert.AreEqual("/api/auth/confirmation-link", route.RoutePattern.RawText);
        CollectionAssert.AreEqual(
            T1aPostOnly,
            route.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.ToArray());
        Assert.IsNotNull(route.Metadata.GetMetadata<IAllowAnonymous>());
        // A policy of its own, not public authentication's.
        Assert.AreEqual("ConfirmationLink", route.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName);

        // A request without the antiforgery token is refused before anything is looked up or queued.
        var waiting = await T1aRegisterWaitingCoachAsync("antiforgery");
        Clock.Advance(T1aPastTheSpacing);
        var before = await T1aRequestCountAsync();
        using var visitor = CreateClient();
        var refused = await visitor.PostAsJsonAsync(
            "/api/auth/confirmation-link",
            new { email = waiting.Email },
            TestContext.CancellationToken);
        Assert.AreEqual(HttpStatusCode.BadRequest, refused.StatusCode);
        using (var answer = JsonDocument.Parse(await refused.Content.ReadAsStringAsync(TestContext.CancellationToken)))
        {
            Assert.AreEqual("antiforgery_token_invalid", answer.RootElement.GetProperty("code").GetString());
        }

        Assert.AreEqual(before, await T1aRequestCountAsync(), "A refused request queues nothing.");
    }

    /// <summary>
    /// The link a person is sent works for one day because the API, which checks it when it is used, says so itself
    /// rather than leaving it to the framework's default: under a different default it is still one day.
    /// </summary>
    [TestMethod]
    public void T1aTheApiSaysItselfThatAnEmailedLinkWorksForOneDay()
    {
        Assert.AreEqual(
            TimeSpan.FromDays(1),
            RequiredFactory.Services.GetRequiredService<IOptions<DataProtectionTokenProviderOptions>>().Value.TokenLifespan);

        using var otherDefault = RequiredFactory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
            services.Insert(
                0,
                ServiceDescriptor.Singleton<IConfigureOptions<DataProtectionTokenProviderOptions>>(
                    new ConfigureOptions<DataProtectionTokenProviderOptions>(
                        options => options.TokenLifespan = TimeSpan.FromDays(14))))));
        Assert.AreEqual(
            TimeSpan.FromDays(1),
            otherDefault.Services.GetRequiredService<IOptions<DataProtectionTokenProviderOptions>>().Value.TokenLifespan);
    }

    // ---------- helpers used only by the T1a tests ----------

    private sealed record T1aWaiting(Guid UserId, string Email);

    /// <summary>Registers a coach and leaves the account waiting for its confirmation.</summary>
    private async Task<T1aWaiting> T1aRegisterWaitingCoachAsync(string label)
    {
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var email = $"t1a-{label}-{suffix}@tbgym.test";
        using var visitor = CreateClient();
        await RefreshCsrfAsync(visitor);
        var response = await visitor.PostAsJsonAsync(
            "/api/auth/register/coach",
            new
            {
                displayName = $"T1a {label} Coach",
                email,
                password = Password,
                workspaceName = $"T1a {label} {suffix}",
                timeZoneId = "Asia/Beirut",
                defaultCulture = "en-LB",
                defaultCurrencyCode = "USD",
                weekStartsOn = "Monday",
            },
            TestContext.CancellationToken);
        await AssertStatusAsync(response, HttpStatusCode.Accepted);
        var registration = await RequiredJsonAsync<Registration>(response);
        var link = registration.DevelopmentConfirmationUrl
            ?? throw new AssertFailedException("Registration still sends its own link inline under the captured adapter.");
        return new T1aWaiting(Guid.Parse(QueryValue(link, "userId")), email);
    }

    private async Task<(HttpStatusCode Status, string Body)> T1aAskForLinkAsync(object body)
    {
        using var visitor = CreateClient();
        await RefreshCsrfAsync(visitor);
        var response = await visitor.PostAsJsonAsync("/api/auth/confirmation-link", body, TestContext.CancellationToken);
        return (response.StatusCode, await response.Content.ReadAsStringAsync(TestContext.CancellationToken));
    }

    private async Task T1aAskAgainAsync(T1aWaiting person)
    {
        var (status, answer) = await T1aAskForLinkAsync(new { email = person.Email });
        T1aAssertLinkQueuedAnswer(status, answer);
    }

    /// <summary>Asks for password recovery and returns the one request it queued.</summary>
    private async Task<AccountRequestRow> T1aRecoverAsync(string email, List<string> answers) =>
        await T1aSingleNewRequestAsync(async () =>
        {
            using var visitor = CreateClient();
            var response = await RequestPasswordResetAsync(visitor, email);
            var answer = await response.Content.ReadAsStringAsync(TestContext.CancellationToken);
            Assert.AreEqual(HttpStatusCode.Accepted, response.StatusCode, answer);
            answers.Add(answer);
        });

    /// <summary>Runs one call and returns the one account-mail request it added, failing if it added any other number.</summary>
    private async Task<AccountRequestRow> T1aSingleNewRequestAsync(Func<Task> call)
    {
        var before = (await AccountRequestsAsync()).Select(row => row.Id).ToHashSet();
        await call();
        var added = (await AccountRequestsAsync()).Where(row => !before.Contains(row.Id)).ToArray();
        Assert.HasCount(1, added, "One call must queue exactly one request.");
        return added[0];
    }

    private static void T1aAssertLinkQueuedAnswer(HttpStatusCode status, string body)
    {
        Assert.AreEqual(HttpStatusCode.Accepted, status, body);
        using var answer = JsonDocument.Parse(body);
        var root = answer.RootElement;
        CollectionAssert.AreEqual(
            T1aAnswerFields,
            root.EnumerateObject().Select(property => property.Name).ToArray());
        Assert.AreEqual(T1aLinkQueued, root.GetProperty("message").GetString());
        Assert.AreEqual(JsonValueKind.Null, root.GetProperty("developmentActionUrl").ValueKind);
        Assert.IsTrue(root.GetProperty("emailAvailable").GetBoolean());
    }

    private Task<long> T1aRequestCountAsync() =>
        ScalarAsync<long>("""SELECT count(*) FROM identity."ActionMailRequests" """);

    private Task<long> T1aLinksNamingAsync(Guid userId) => ScalarAsync<long>(
        """
        SELECT count(*) FROM identity."ActionMailRequests"
        WHERE "ActionKind" = 'ConfirmEmail' AND "SubjectUserId" = @id
        """,
        ("id", userId));

    private Task<long> T1aUnresolvedLinksAsync() => ScalarAsync<long>(
        """
        SELECT count(*) FROM identity."ActionMailRequests"
        WHERE "ActionKind" = 'ConfirmEmail' AND "SubjectUserId" IS NULL
        """);

    private async Task T1aAssertLinksAsync(T1aWaiting person, long named, long unresolved, string when)
    {
        Assert.AreEqual(named, await T1aLinksNamingAsync(person.UserId), $"Links naming the account, {when}.");
        Assert.AreEqual(unresolved, await T1aUnresolvedLinksAsync(), $"Links naming nobody, {when}.");
    }

    /// <summary>
    /// Takes or releases, on the gate's own session, the advisory lock a link request takes for the account: the same
    /// key, <c>hashtextextended('confirmation-link:' || id, 0)</c>, so a request waits for the gate as for another request.
    /// </summary>
    private async Task T1aAdvisoryAsync(NpgsqlConnection gate, bool release, string key)
    {
        await using var command = gate.CreateCommand();
        command.CommandText = release
            ? "SELECT pg_advisory_unlock(hashtextextended(@key, 0))"
            : "SELECT pg_advisory_lock(hashtextextended(@key, 0))";
        command.Parameters.AddWithValue("key", key);
        await command.ExecuteScalarAsync(TestContext.CancellationToken);
    }

    /// <summary>
    /// Waits, up to half a minute, until this test's database has <paramref name="expected"/> sessions waiting for an
    /// advisory lock, and returns how many there were when it stopped looking.
    /// </summary>
    private async Task<long> T1aWaitersAtAnAdvisoryLockAsync(int expected)
    {
        var waited = System.Diagnostics.Stopwatch.StartNew();
        while (true)
        {
            var waiting = await ScalarAsync<long>(
                """
                SELECT count(*) FROM pg_locks
                WHERE locktype = 'advisory' AND NOT granted
                  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
                """);
            if (waiting >= expected || waited.Elapsed > TimeSpan.FromSeconds(30))
            {
                return waiting;
            }

            await Task.Delay(50, TestContext.CancellationToken);
        }
    }

    /// <summary>Moves an account to another address, as the sign-up sweep or a closure does.</summary>
    private Task T1aMoveAddressAsync(Guid userId, string address) => ExecuteAsync(
        """
        UPDATE identity."Users"
        SET "Email" = @address, "NormalizedEmail" = upper(@address),
            "UserName" = @address, "NormalizedUserName" = upper(@address)
        WHERE "Id" = @id
        """,
        ("address", address),
        ("id", userId));

    private void T1aAssertTheLogNamesNobody(params string[] emails)
    {
        foreach (var email in emails)
        {
            Assert.DoesNotContain(email, Log.Text, StringComparison.OrdinalIgnoreCase, "A log line named an email.");
        }
    }
}
