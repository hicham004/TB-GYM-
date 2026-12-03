using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T2a1, the public sign-up made safe on the server (CLI-024, CLI-025, CLI-010, ADR 0041,
/// ADR 0021), against PostgreSQL: the form sets no password and records no document, so a stranger who typed somebody
/// else's email holds nothing the owner's tap brings to life; the link is read without being spent, and confirming it
/// chooses the password, accepts the documents, signs the person in and spends every older link; the form answers alike
/// whether the address is new, waits for its confirmation or has an account, and the owner of a confirmed one is told by
/// a notice with no token; and one mailbox takes one place of a house week. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T2aOwnersPassword = "The-Owner's-Own-Passphrase-1";

    private const string T2aStrangersPassword = "Stranger-Chosen-2026!";

    private const string T2aCheckUrl = "/api/auth/confirm-email/check";

    private const string T2aNoticeSubject = "Somebody tried to sign up with your TB Gym email";

    private static readonly string[] T2aChooseAPassword = ["Choose a password to finish."];

    // ---------- 1. nothing set before the mailbox is proven ----------

    [TestMethod]
    public async Task T2aAStrangersFormLeavesNoPasswordAndTheOwnersLinkSetsTheirOwnAndSignsThemIn()
    {
        const string email = "t2a-stranger-owner@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-stranger");
        using var stranger = CreateClient();
        var stamp = (await N9a1StatusAsync(stranger)).FormStamp;
        RequiredTestClock.Advance(TimeSpan.FromSeconds(5));

        // The form as it was before T2a, password and all: the password is read nowhere and the account has none.
        var response = await N9a1PostAsync(stranger, new
        {
            firstName = "Somebody",
            lastName = "Else",
            email,
            birthDate = N9a1BirthDate,
            password = T2aStrangersPassword,
            formStamp = stamp,
        });
        await AssertStatusAsync(response, HttpStatusCode.Accepted);
        var link = (await RequiredJsonAsync<N9a1Answer>(response)).DevelopmentConfirmationUrl!;
        Assert.IsTrue(await T2aHasNoPasswordAsync(email));

        // Signing in with it is a wrong password, as for any address, never "confirm your email".
        var refused = await T2aSignInAsync(stranger, email, T2aStrangersPassword);
        await AssertStatusAsync(refused, HttpStatusCode.Unauthorized);
        Assert.AreEqual("invalid_credentials", (await RequiredJsonAsync<N9a1Answer>(refused)).Code);

        // The owner opens the link: it asks for a password and, with no document published, for nothing else.
        using var owner = CreateClient();
        var check = await T2aCheckAsync(owner, link);
        Assert.IsTrue(check.PasswordNeeded);
        Assert.IsEmpty(check.Documents);

        // They choose their own and are signed in at once, in the house.
        await AssertStatusAsync(await N9a1ConfirmAsync(owner, link, password: T2aOwnersPassword), HttpStatusCode.NoContent);
        var me = await RequiredJsonAsync<T2aMe>(await owner.GetAsync("/api/auth/me"));
        Assert.AreEqual((email, true), (me.Email, me.EmailConfirmed));
        var placed = await N9a1PersonAsync(email);
        Assert.AreEqual((house.TenantId, "Client", "Active"), placed.Memberships.Single());

        // The stranger's password opens nothing; the owner's does.
        using var again = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(again, email, T2aStrangersPassword), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await T2aSignInAsync(again, email, T2aOwnersPassword), HttpStatusCode.OK);
        T1aAssertLogNamesNobody(email, T2aStrangersPassword, T2aOwnersPassword);
    }

    [TestMethod]
    public async Task T2aALinkIsReadWithoutBeingSpentAndAPasswordRefusedSpendsNothing()
    {
        const string email = "t2a-refused@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-refused");
        using var visitor = CreateClient();
        var link = await T1aFormAsync(visitor, email, "Dalia", "Mansour", N9a1BirthDate);

        // Read twice: the same answer, nothing spent.
        Assert.IsTrue((await T2aCheckAsync(visitor, link)).PasswordNeeded);
        Assert.IsTrue((await T2aCheckAsync(visitor, link)).PasswordNeeded);

        // No password, or one the rule refuses, comes back under "password", and nothing changes.
        var missing = await N9a1ConfirmAsync(visitor, link, password: string.Empty);
        await AssertStatusAsync(missing, HttpStatusCode.BadRequest);
        CollectionAssert.AreEqual(T2aChooseAPassword, (await RequiredJsonAsync<N9a1Problem>(missing)).Errors["password"]);
        var weak = await N9a1ConfirmAsync(visitor, link, password: "short");
        await AssertStatusAsync(weak, HttpStatusCode.BadRequest);
        var problem = await RequiredJsonAsync<N9a1Problem>(weak);
        CollectionAssert.AreEqual(N9a1PasswordField, problem.Errors.Keys.ToArray());
        Assert.IsNotEmpty(problem.Errors["password"]);

        var person = await N9a1PersonAsync(email);
        Assert.IsFalse(person.EmailConfirmed);
        Assert.IsEmpty(person.Memberships);
        Assert.IsTrue(await T2aHasNoPasswordAsync(email));
        Assert.AreEqual("null", await visitor.GetStringAsync("/api/auth/me"), "A refusal signs nobody in.");

        // The same link then confirms with a good one.
        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, link), HttpStatusCode.NoContent);
        Assert.AreEqual((house.TenantId, "Client", "Active"), (await N9a1PersonAsync(email)).Memberships.Single());
    }

    [TestMethod]
    public async Task T2aOnceThePasswordIsChosenEveryEarlierLinkIsSpent()
    {
        const string email = "t2a-two-links@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-links");
        using var visitor = CreateClient();
        var first = await T1aFormAsync(visitor, email, "Dalia", "Mansour", N9a1BirthDate);

        // A second link, asked for once the first is two minutes old.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(3));
        await RefreshCsrfAsync(visitor);
        await AssertStatusAsync(
            await visitor.PostAsJsonAsync(T1aConfirmationLinkUrl, new { email }),
            HttpStatusCode.Accepted);
        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        var second = CapturedNoticeMail.Captured
            .Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == email)
            .ActionUrl!;
        Assert.AreNotEqual(first, second);

        // Both read; the second confirms; then neither reads or confirms again.
        Assert.IsTrue((await T2aCheckAsync(visitor, first)).PasswordNeeded);
        Assert.IsTrue((await T2aCheckAsync(visitor, second)).PasswordNeeded);
        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, second), HttpStatusCode.NoContent);
        foreach (var link in new[] { first, second })
        {
            await T2aAssertLinkSpentAsync(visitor, link);
        }

        Assert.AreEqual((house.TenantId, "Client", "Active"), (await N9a1PersonAsync(email)).Memberships.Single());
    }

    [TestMethod]
    public async Task T2aConfirmingABlockedAccountSetsItsPasswordAndSignsNobodyIn()
    {
        const string email = "t2a-blocked@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-blocked");
        using var visitor = CreateClient();
        var link = await T1aFormAsync(visitor, email, "Dalia", "Mansour", N9a1BirthDate);
        await using (var scope = RequiredFactory.Services.CreateAsyncScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            Assert.AreEqual(1, await context.Database.ExecuteSqlAsync(
                $"""UPDATE identity."Users" SET "IsPlatformBlocked" = true WHERE "NormalizedEmail" = {email.ToUpperInvariant()}"""));
        }

        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, link), HttpStatusCode.NoContent);
        Assert.AreEqual("null", await visitor.GetStringAsync("/api/auth/me"));
        var person = await N9a1PersonAsync(email);
        Assert.IsTrue(person.EmailConfirmed);
        Assert.IsEmpty(person.Memberships, "A blocked account joins nothing.");
        Assert.IsFalse(await T2aHasNoPasswordAsync(email));
    }

    // ---------- 2. one answer at sign-up ----------

    [TestMethod]
    public async Task T2aANewAWaitingAndAConfirmedAddressAreAnsweredAlikeAndOnlyTheMailboxIsTold()
    {
        const string fresh = "t2a-alike-new@example.test";
        const string waiting = "t2a-alike-waiting@example.test";
        const string known = "t2a-alike-known@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-alike");
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, known, "Hadi Farah", "T2a Alike Hadi Gym");
        var knownId = await N9a1UserIdAsync(coach);
        using var earlier = CreateClient();
        var waitingLink = await T1aFormAsync(earlier, waiting, "Somebody", "Else", "1970-01-01");
        var waitingRow = (await N9a1PersonAsync(waiting)).SignUps.Single();
        var formSentAt = (await T1aMomentsAsync(waitingRow.Id)).RequestedAtUtc;
        var waitingId = (await N9a1PersonAsync(waiting)).UserId!.Value;

        // Past the link's two minutes, each address is sent from a browser of its own, with the same details.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(3));
        var answers = new Dictionary<string, (HttpStatusCode Status, string[] Fields, N9a1Answer Body)>();
        foreach (var address in new[] { fresh, waiting, known })
        {
            using var visitor = CreateClient();
            var before = await T2aRequestCountAsync();
            var response = await N9a1SignUpAsync(visitor, address, "Dalia", "Mansour", N9a1BirthDate);
            var text = await response.Content.ReadAsStringAsync();
            using var json = System.Text.Json.JsonDocument.Parse(text);
            answers[address] = (
                response.StatusCode,
                [.. json.RootElement.EnumerateObject().Select(item => item.Name).Order(StringComparer.Ordinal)],
                System.Text.Json.JsonSerializer.Deserialize<N9a1Answer>(text, System.Text.Json.JsonSerializerOptions.Web)!);
            Assert.AreEqual(before + 1, await T2aRequestCountAsync(), $"One mail request for {address}.");
        }

        foreach (var (address, answer) in answers)
        {
            Assert.AreEqual(HttpStatusCode.Accepted, answer.Status, address);
            CollectionAssert.AreEqual(N9a1AnswerFields, answer.Fields, address);
            Assert.AreEqual((address, (bool?)true, (bool?)false), (answer.Body.Email, answer.Body.EmailAvailable, answer.Body.Joined), address);
        }

        // Only a new address's own link comes back, and only from the development capture: it is the one address whose
        // link nobody else's mailbox holds.
        Assert.IsNotNull(answers[fresh].Body.DevelopmentConfirmationUrl);
        Assert.IsNull(answers[waiting].Body.DevelopmentConfirmationUrl);
        Assert.IsNull(answers[known].Body.DevelopmentConfirmationUrl);

        // The waiting address holds the latest details, its form's moment unchanged; the known one gained nothing.
        var replaced = (await N9a1PersonAsync(waiting)).SignUps.Single();
        Assert.AreEqual(
            (waitingRow.Id, "Dalia", "Mansour", (DateOnly?)DateOnly.Parse(N9a1BirthDate, System.Globalization.CultureInfo.InvariantCulture)),
            (replaced.Id, replaced.FirstName, replaced.LastName, replaced.BirthDate));
        Assert.AreEqual(formSentAt, (await T1aMomentsAsync(waitingRow.Id)).RequestedAtUtc);
        Assert.IsEmpty((await N9a1PersonAsync(known)).SignUps);

        // Each named request is the one its address calls for.
        CollectionAssert.AreEquivalent(
            new[]
            {
                ((Guid?)waitingId, "ConfirmEmail", AccountActionMailSources.TraineeSignUpAgain),
                ((Guid?)knownId, "SignUpAttempted", AccountActionMailSources.TraineeSignUpExistingAccount),
            },
            (await T2aRequestsSinceAsync(RequiredTestClock.UtcNow.AddMinutes(-1)))
                .Where(item => item.Source != AccountActionMailSources.TraineeSignUp)
                .ToArray());

        // The notice goes even after the owner signed out everywhere (a token's stamp does not hold it back), says what
        // to do, links to Train with TB Gym, and repeats nothing typed on the form.
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(await coach.PostAsync("/api/auth/sessions/revoke-all", null), HttpStatusCode.NoContent);
        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        var notice = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == known);
        Assert.AreEqual(T2aNoticeSubject, notice.Subject);
        Assert.AreEqual("http://localhost:4200/train", notice.ActionUrl);
        foreach (var typed in new[] { "Dalia", "Mansour", N9a1BirthDate, house.Name, "userId", "code=" })
        {
            Assert.DoesNotContain(typed, notice.TextBody, StringComparison.OrdinalIgnoreCase, typed);
        }

        // The waiting address gets its link again, which the mailbox's owner confirms with the latest details.
        var resent = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == waiting);
        Assert.AreNotEqual(waitingLink, resent.ActionUrl);
        using var mailboxOwner = CreateClient();
        await AssertStatusAsync(await N9a1ConfirmAsync(mailboxOwner, resent.ActionUrl!), HttpStatusCode.NoContent);
        var joined = await N9a1PersonAsync(waiting);
        Assert.AreEqual(("Dalia", "Mansour"), (joined.Profiles.Single().FirstName, joined.Profiles.Single().LastName));
        Assert.AreEqual("Dalia Mansour", (await RequiredJsonAsync<T2aMe>(await mailboxOwner.GetAsync("/api/auth/me"))).DisplayName);

        // A second form the same day names nobody: one notice a day, and the link's own limit.
        foreach (var address in new[] { known, fresh })
        {
            using var visitor = CreateClient();
            await AssertStatusAsync(await N9a1SignUpAsync(visitor, address, "Dalia", "Mansour", N9a1BirthDate), HttpStatusCode.Accepted);
            Assert.IsNull((await T2aRequestsSinceAsync(RequiredTestClock.UtcNow)).Single().Subject, address);
        }

        T1aAssertLogNamesNobody(fresh, waiting, known, "t2a-alike-new", "t2a-alike-waiting", "t2a-alike-known");
    }

    // ---------- 3. one mailbox, one place a week ----------

    [TestMethod]
    public async Task T2aASecondAddressOfOneGmailMailboxWaitsForTheNextWeekAndTwoOutlookAddressesAreTwo()
    {
        // A Wednesday morning in Beirut: the house week runs Monday 16 to Sunday 22 November.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 18, 9, 0, 0, TimeSpan.Zero));
        using var house = await N9a1OpenHouseAsync("t2a-alias", signUpsPerWeek: "4");
        using var first = await N9a1TraineeAsync(house.TenantId, "dalia.mansour@gmail.com", address: "10.20.0.1");

        // The same mailbox under another spelling: the email is proven and the password chosen, but it waits.
        using var alias = T1aClient("10.20.0.2");
        const string aliasEmail = "DaliaMansour+again@googlemail.com";
        var link = await T1aFormAsync(alias, aliasEmail, "Dalia", "Mansour", N9a1BirthDate);
        await AssertStatusAsync(await N9a1ConfirmAsync(alias, link), HttpStatusCode.NoContent);
        var waiting = await N9a1PersonAsync(aliasEmail);
        Assert.IsTrue(waiting.EmailConfirmed);
        Assert.IsEmpty(waiting.Memberships);
        Assert.IsNull(waiting.SignUps.Single().ConfirmedAtUtc);
        // Its page reads the week as full for it, with the day the next one starts, though places are left for others.
        var read = await N9a1StatusAsync(alias);
        Assert.AreEqual(("Full", (DateOnly?)new DateOnly(2026, 11, 23), "Waiting", (string?)null), (read.Status, read.OpensAgainOn, read.CallerSignUp, read.FormStamp));
        using var stranger = T1aClient("10.20.0.9");
        Assert.AreEqual("Open", (await N9a1StatusAsync(stranger)).Status);

        // A tap all the same is told the mailbox has this week's place; the Worker passes it over.
        var tap = await T1aJoinWithNothingTypedAsync(alias, aliasEmail, (await N9a1StatusAsync(stranger)).FormStamp);
        var refused = await N9a1AnswerAsync(tap, HttpStatusCode.Conflict);
        Assert.AreEqual(("trainee_sign_up_once_a_week", (DateOnly?)new DateOnly(2026, 11, 23)), (refused.Code, refused.OpensAgainOn));
        Assert.AreEqual(new TraineeAdmissionResult(0, 1), await T1aAdmitAsync(), "Weighed under the house's lock, and passed over.");

        // Two Outlook addresses with tags are two mailboxes, and both take a place.
        using var one = await N9a1TraineeAsync(house.TenantId, "dalia.mansour+one@outlook.com", address: "10.20.0.3");
        using var two = await N9a1TraineeAsync(house.TenantId, "dalia.mansour+two@outlook.com", address: "10.20.0.4");
        Assert.IsEmpty((await N9a1PersonAsync(aliasEmail)).Memberships);

        // The next house week, the mailbox may take a place again: the Worker lets the waiting address in.
        RequiredTestClock.Advance(TimeSpan.FromDays(6));
        Assert.AreEqual(1, (await T1aAdmitAsync()).Admitted);
        Assert.AreEqual((house.TenantId, "Client", "Active"), (await N9a1PersonAsync(aliasEmail)).Memberships.Single());
        T1aAssertLogNamesNobody("dalia.mansour", "daliamansour", "googlemail", "outlook.com");
    }

    [TestMethod]
    public async Task T2aTwoAddressesOfOneMailboxConfirmingAtOnceTakeOnePlace()
    {
        using var house = await N9a1OpenHouseAsync("t2a-race", signUpsPerWeek: "5");
        using var left = T1aClient("10.21.0.1");
        using var right = T1aClient("10.21.0.2");
        var leftLink = await T1aFormAsync(left, "rana.karam@gmail.com", "Rana", "Karam", "1990-02-11");
        var rightLink = await T1aFormAsync(right, "ranakaram+2@gmail.com", "Rana", "Karam", "1990-02-11");

        await RefreshCsrfAsync(left);
        await RefreshCsrfAsync(right);
        var answers = await Task.WhenAll(
            left.PostAsJsonAsync("/api/auth/confirm-email", N9a1ConfirmationBody(leftLink)),
            right.PostAsJsonAsync("/api/auth/confirm-email", N9a1ConfirmationBody(rightLink)));
        CollectionAssert.AreEqual(N9a1BothConfirmed, answers.Select(item => item.StatusCode).ToArray());

        var people = new[] { await N9a1PersonAsync("rana.karam@gmail.com"), await N9a1PersonAsync("ranakaram+2@gmail.com") };
        Assert.AreEqual(1, people.Count(person => person.Memberships.Length == 1), "One mailbox, one place.");
        Assert.AreEqual(1, people.Count(person => person.Memberships.Length == 0 && person.SignUps.Single().ConfirmedAtUtc is null));
        Assert.IsTrue(people.All(person => person.EmailConfirmed));
    }

    [TestMethod]
    public async Task T2aBothLinkRoutesRefuseAMissingOrForgedAntiforgeryTokenAndSpendNothing()
    {
        const string email = "t2a-csrf@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-csrf");
        using var visitor = CreateClient();
        var link = await T1aFormAsync(visitor, email, "Dalia", "Mansour", N9a1BirthDate);

        // A page elsewhere posting somebody's link with a password of its own: refused before anything is read.
        using var crossSite = CreateClient();
        foreach (var token in new[] { (string?)null, "forged-token" })
        {
            crossSite.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
            if (token is not null)
            {
                crossSite.DefaultRequestHeaders.Add("X-XSRF-TOKEN", token);
            }

            foreach (var response in new[]
                     {
                         await crossSite.PostAsJsonAsync(T2aCheckUrl, new
                         {
                             userId = Guid.Parse(QueryValue(link, "userId")),
                             code = QueryValue(link, "code"),
                         }),
                         await crossSite.PostAsJsonAsync("/api/auth/confirm-email", N9a1ConfirmationBody(link, T2aOwnersPassword)),
                     })
            {
                Assert.AreEqual("antiforgery_token_invalid", (await N9a1AnswerAsync(response, HttpStatusCode.BadRequest)).Code, token ?? "none");
            }
        }

        Assert.AreEqual("null", await crossSite.GetStringAsync("/api/auth/me"));
        Assert.IsFalse((await N9a1PersonAsync(email)).EmailConfirmed);
        Assert.IsTrue(await T2aHasNoPasswordAsync(email));
        Assert.IsTrue((await T2aCheckAsync(visitor, link)).PasswordNeeded, "The link is unspent.");
    }

    [TestMethod]
    public async Task T2aAStrangersWrongPasswordsLockNobodyOutOnceTheOwnerConfirms()
    {
        const string email = "t2a-locked-out@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-locked");
        using var owner = CreateClient();
        var link = await T1aFormAsync(owner, email, "Dalia", "Mansour", N9a1BirthDate);

        // A stranger types the address five times: the waiting account locks, as any account does.
        using var stranger = CreateClient();
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            await AssertStatusAsync(await T2aSignInAsync(stranger, email, T2aStrangersPassword), HttpStatusCode.Unauthorized);
        }

        Assert.AreEqual("account_locked", (await N9a1AnswerAsync(await T2aSignInAsync(stranger, email, T2aStrangersPassword), HttpStatusCode.TooManyRequests)).Code);

        // The owner proves the mailbox: the count and the lock go with it, and they sign in at once, the clock unmoved.
        await AssertStatusAsync(await N9a1ConfirmAsync(owner, link, password: T2aOwnersPassword), HttpStatusCode.NoContent);
        using var later = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(later, email, T2aOwnersPassword), HttpStatusCode.OK);
        using var typo = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(typo, email, T2aStrangersPassword), HttpStatusCode.Unauthorized);
    }

    // ---------- 4. the database's guards ----------

    [TestMethod]
    public async Task T2aTheDatabaseRefusesAMintRecordedForANoticeAndLetsAnUnprovenSignUpTakeNewDetailsOnly()
    {
        const string known = "t2a-guard-known@example.test";
        using var house = await N9a1OpenHouseAsync("t2a-guard");
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, known, "Hadi Farah", "T2a Guard Hadi Gym");
        using var visitor = CreateClient();
        await AssertStatusAsync(await N9a1SignUpAsync(visitor, known), HttpStatusCode.Accepted);
        await T2aSweepAccountMailAsync();
        // With the lifecycle triggers set aside for the one statement, the check itself refuses it.
        var refused = await Assert.ThrowsAsync<PostgresException>(() => T2aExecuteAsync(
            """UPDATE identity."ActionMailAttempts" SET "TokenMintedAtUtc" = "StartedAtUtc" WHERE "ActionKind" = 'SignUpAttempted'""",
            withoutTriggers: true));
        Assert.AreEqual(("23514", "CK_AccountActionMailAttempts_NoticeMintsNothing"), (refused.SqlState, refused.ConstraintName));

        // A sign-up still waiting for its email may take new details; once proven, never.
        var link = await T1aFormAsync(visitor, "t2a-guard-new@example.test", "Dalia", "Mansour", N9a1BirthDate);
        var row = (await N9a1PersonAsync("t2a-guard-new@example.test")).SignUps.Single();
        Assert.AreEqual(1, await T2aExecuteAsync(
            $"""UPDATE tenancy."TraineeSignUps" SET "FirstName" = 'Somebody' WHERE "Id" = '{row.Id}'"""));
        RequiredTestClock.Advance(TimeSpan.FromMinutes(1));
        await AssertStatusAsync(await N9a1ConfirmAsync(visitor, link), HttpStatusCode.NoContent);
        Assert.AreEqual("Somebody", (await N9a1PersonAsync("t2a-guard-new@example.test")).Profiles.Single().FirstName);
    }

    // ---------- 4. staying signed in (the trainee fix plan's CX08a, Q8) ----------

    [TestMethod]
    public async Task CX08aATraineesLinkSaysSoAndItsConfirmationSignsInForThirtyDaysOnlyWhenKept()
    {
        using var house = await N9a1OpenHouseAsync("cx08a-kept");

        // The link of a sign-up into the house says so, read before and after a refusal alike.
        using var kept = CreateClient();
        var keptLink = await T1aFormAsync(kept, "cx08a-kept@example.test", "Dalia", "Mansour", N9a1BirthDate);
        Assert.IsTrue((await T2aCheckAsync(kept, keptLink)).TraineeSignUp);

        // Confirmed with the box kept ticked: a sign-in cookie with its own date, about 30 days out, and the person is in.
        var keptConfirmation = await CX08aConfirmAsync(kept, keptLink, keepSignedIn: true);
        await AssertStatusAsync(keptConfirmation, HttpStatusCode.NoContent);
        SignInCookie.AssertExpiresAbout(keptConfirmation, DateTimeOffset.UtcNow.AddDays(30));
        Assert.AreEqual("cx08a-kept@example.test", (await RequiredJsonAsync<T2aMe>(await kept.GetAsync("/api/auth/me"))).Email);

        // Unticked, and as every confirmation sent before CX08a: a cookie with no date, which the browser drops on close.
        using var session = CreateClient();
        var sessionLink = await T1aFormAsync(session, "cx08a-session@example.test", "Rami", "Haddad", N9a1BirthDate);
        Assert.IsTrue((await T2aCheckAsync(session, sessionLink)).TraineeSignUp);
        var unticked = await CX08aConfirmAsync(session, sessionLink, keepSignedIn: false);
        await AssertStatusAsync(unticked, HttpStatusCode.NoContent);
        SignInCookie.AssertBrowserSession(unticked, "An unticked confirmation must stay a browser session.");
        using var older = CreateClient();
        var olderLink = await T1aFormAsync(older, "cx08a-older@example.test", "Nour", "Khalil", N9a1BirthDate);
        var withoutTheFlag = await N9a1ConfirmAsync(older, olderLink);
        await AssertStatusAsync(withoutTheFlag, HttpStatusCode.NoContent);
        SignInCookie.AssertBrowserSession(withoutTheFlag, "A confirmation that sends no flag must stay a browser session.");
        foreach (var email in new[] { "cx08a-kept@example.test", "cx08a-session@example.test", "cx08a-older@example.test" })
        {
            Assert.AreEqual((house.TenantId, "Client", "Active"), (await N9a1PersonAsync(email)).Memberships.Single(), email);
        }
    }

    [TestMethod]
    public async Task CX08aABlockedAccountsConfirmationSetsNoSignInCookieWhetherKeptOrNot()
    {
        using var house = await N9a1OpenHouseAsync("cx08a-blocked");
        foreach (var keepSignedIn in new[] { true, false })
        {
            var email = $"cx08a-blocked-{keepSignedIn.ToString().ToLowerInvariant()}@example.test";
            using var visitor = CreateClient();
            var link = await T1aFormAsync(visitor, email, "Dalia", "Mansour", N9a1BirthDate);
            Assert.IsTrue((await T2aCheckAsync(visitor, link)).TraineeSignUp);
            await using (var scope = RequiredFactory.Services.CreateAsyncScope())
            {
                var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
                Assert.AreEqual(1, await context.Database.ExecuteSqlAsync(
                    $"""UPDATE identity."Users" SET "IsPlatformBlocked" = true WHERE "NormalizedEmail" = {email.ToUpperInvariant()}"""));
            }

            var confirmed = await CX08aConfirmAsync(visitor, link, keepSignedIn);
            await AssertStatusAsync(confirmed, HttpStatusCode.NoContent);
            Assert.IsNull(SignInCookie.Find(confirmed), $"A blocked account is signed in nowhere (kept: {keepSignedIn}).");
            Assert.AreEqual("null", await visitor.GetStringAsync("/api/auth/me"));
            Assert.IsTrue((await N9a1PersonAsync(email)).EmailConfirmed);
        }
    }

    // ---------- helpers ----------

    private static async Task<T2aCheck> T2aCheckAsync(HttpClient client, string confirmationUrl)
    {
        var response = await T2aCheckResponseAsync(client, confirmationUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<T2aCheck>(response);
    }

    private static async Task<HttpResponseMessage> T2aCheckResponseAsync(HttpClient client, string confirmationUrl)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(T2aCheckUrl, new
        {
            userId = Guid.Parse(QueryValue(confirmationUrl, "userId")),
            code = QueryValue(confirmationUrl, "code"),
        });
    }

    /// <summary>A spent link neither reads nor confirms, and both say so in the link's own words.</summary>
    private static async Task T2aAssertLinkSpentAsync(HttpClient client, string confirmationUrl)
    {
        foreach (var response in new[]
                 {
                     await T2aCheckResponseAsync(client, confirmationUrl),
                     await N9a1ConfirmAsync(client, confirmationUrl),
                 })
        {
            await AssertStatusAsync(response, HttpStatusCode.BadRequest);
            Assert.AreEqual("invalid_or_expired_token", (await RequiredJsonAsync<N9a1Answer>(response)).Code);
        }
    }

    /// <summary>What the password page posts since CX08a: the link, a good password and "Keep me signed in" as it stands.</summary>
    private static async Task<HttpResponseMessage> CX08aConfirmAsync(HttpClient client, string confirmationUrl, bool keepSignedIn)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/confirm-email", new
        {
            userId = Guid.Parse(QueryValue(confirmationUrl, "userId")),
            code = QueryValue(confirmationUrl, "code"),
            password = T2aOwnersPassword,
            keepSignedIn,
        });
    }

    private static async Task<HttpResponseMessage> T2aSignInAsync(HttpClient client, string email, string password)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/login", new { email, password, rememberMe = false });
    }

    /// <summary>One sweep of the account mail queue, as the Worker runs it.</summary>
    private async Task T2aSweepAccountMailAsync()
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IAccountActionMailDispatchService>()
            .DispatchDueAsync(CancellationToken.None);
    }

    private async Task<bool> T2aHasNoPasswordAsync(string email)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var normalized = email.ToUpperInvariant();
        return await context.Users.AsNoTracking()
            .Where(user => user.NormalizedEmail == normalized)
            .Select(user => user.PasswordHash == null)
            .SingleAsync();
    }

    private Task<long> T2aRequestCountAsync() =>
        T1aScalarAsync<long>("""SELECT count(*) FROM identity."ActionMailRequests" """);

    /// <summary>The account mail requests asked for since a moment: whom each names, its kind and the flow that asked.</summary>
    private async Task<(Guid? Subject, string Kind, string Source)[]> T2aRequestsSinceAsync(DateTimeOffset since)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT "SubjectUserId", "ActionKind", "RequestSource" FROM identity."ActionMailRequests" WHERE "RequestedAtUtc" >= @since ORDER BY "RequestedAtUtc" """;
        command.Parameters.AddWithValue("since", since.UtcDateTime);
        var rows = new List<(Guid?, string, string)>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            rows.Add((reader.IsDBNull(0) ? null : reader.GetGuid(0), reader.GetString(1), reader.GetString(2)));
        }

        return [.. rows];
    }

    /// <summary>One statement as the database's owner sends it; <paramref name="withoutTriggers"/> sets the row triggers aside for it alone.</summary>
    private async Task<int> T2aExecuteAsync(string sql, bool withoutTriggers = false)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = withoutTriggers ? string.Concat("SET LOCAL session_replication_role = replica; ", sql) : sql;
        var changed = await command.ExecuteNonQueryAsync();
        await transaction.CommitAsync();
        return changed;
    }

    /// <param name="TraineeSignUp">Null when the answer left it out, so a missing flag never reads as false (CX08a).</param>
    private sealed record T2aCheck(
        bool PasswordNeeded,
        A16aToAccept[] Documents,
        string? Email = null,
        bool? TraineeSignUp = null);

    private sealed record T2aMe(Guid Id, string Email, string DisplayName, bool EmailConfirmed);
}
