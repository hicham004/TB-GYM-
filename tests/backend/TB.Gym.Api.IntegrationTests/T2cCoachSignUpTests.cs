using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Identity;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T2c, the coach's sign-up through the same door (D19, E18; CLI-010, ADR 0002), against
/// PostgreSQL: the coaches' form sets no password and records no document, so a stranger who typed somebody else's
/// email holds nothing the owner's tap brings to life; the owner's link chooses the password, accepts the documents and
/// signs them in; the form answers alike whether the address is new, waits for its confirmation or has an account, and a
/// confirmed one's owner is told by a notice of its own with no token; a coach left unconfirmed from before T2c chooses
/// a new password; and an invitation to an email whose account waits for its confirmation asks to confirm it first,
/// changing nothing. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T2cStrangersPassword = "Stranger-Chosen-2026!";

    private const string T2cOwnersPassword = "The-Coach's-Own-Passphrase-1";

    private const string T2cNoticeSubject = "Somebody tried to register with your TB Gym email";

    private static readonly string[] T2cAnswerFields = ["developmentConfirmationUrl", "email", "emailAvailable"];

    [TestMethod]
    public async Task T2cAStrangersRegistrationLeavesNoPasswordAndTheOwnersLinkSetsTheirOwnAndSignsThemIn()
    {
        const string email = "t2c-stranger-owner@example.test";
        using var stranger = CreateClient();

        // The form as it was before T2c, password and documents and all: neither is read, and the account has no password.
        await RefreshCsrfAsync(stranger);
        var response = await stranger.PostAsJsonAsync("/api/auth/register/coach", new
        {
            displayName = "Somebody Else",
            email,
            password = T2cStrangersPassword,
            workspaceName = "T2c Stranger Gym",
            timeZoneId = "Asia/Beirut",
            defaultCulture = "en-LB",
            defaultCurrencyCode = "USD",
            weekStartsOn = "Monday",
            legalDocumentIds = new[] { Guid.NewGuid() },
        });
        await AssertStatusAsync(response, HttpStatusCode.Accepted);
        var link = (await RequiredJsonAsync<N9a1Answer>(response)).DevelopmentConfirmationUrl!;
        Assert.IsTrue(await T2cHasNoPasswordAsync(email));
        var stored = await N9a1PersonAsync(email);
        Assert.IsFalse(stored.EmailConfirmed);
        Assert.AreEqual("Owner", stored.Memberships.Single().Role, "The form opens the space and its Owner membership.");

        // Signing in with that password is a wrong password, as for any address, never "confirm your email".
        var refused = await T2aSignInAsync(stranger, email, T2cStrangersPassword);
        await AssertStatusAsync(refused, HttpStatusCode.Unauthorized);
        Assert.AreEqual("invalid_credentials", (await RequiredJsonAsync<N9a1Answer>(refused)).Code);

        // The owner opens the link: it asks for a password and, with no document published, for nothing else.
        using var owner = CreateClient();
        var check = await T2aCheckAsync(owner, link);
        Assert.IsTrue(check.PasswordNeeded);
        Assert.IsEmpty(check.Documents);

        // Without one, nothing is spent; with their own, they are signed in at once, as the space's owner.
        var missing = await CoachSignUp.ConfirmAsync(owner, link, password: null);
        await AssertStatusAsync(missing, HttpStatusCode.BadRequest);
        CollectionAssert.AreEqual(T2aChooseAPassword, (await RequiredJsonAsync<N9a1Problem>(missing)).Errors["password"]);
        Assert.IsTrue(await T2cHasNoPasswordAsync(email));
        await AssertStatusAsync(await CoachSignUp.ConfirmAsync(owner, link, T2cOwnersPassword), HttpStatusCode.NoContent);
        var me = await RequiredJsonAsync<T2aMe>(await owner.GetAsync("/api/auth/me"));
        Assert.AreEqual((email, true, "Somebody Else"), (me.Email, me.EmailConfirmed, me.DisplayName));
        var spaces = await RequiredJsonAsync<TenantMembership[]>(await owner.GetAsync("/api/tenants"));
        Assert.AreEqual(stored.Memberships.Single().TenantId, spaces.Single().TenantId);

        // The link is spent; the stranger's password opens nothing; the owner's does.
        await T2aAssertLinkSpentAsync(owner, link);
        using var again = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(again, email, T2cStrangersPassword), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await T2aSignInAsync(again, email, T2cOwnersPassword), HttpStatusCode.OK);
        T1aAssertLogNamesNobody(email, T2cStrangersPassword, T2cOwnersPassword);
    }

    [TestMethod]
    public async Task T2cANewAWaitingAndAConfirmedAddressAreAnsweredAlikeAndOnlyTheMailboxIsTold()
    {
        const string fresh = "t2c-alike-new@example.test";
        const string waiting = "t2c-alike-waiting@example.test";
        const string known = "t2c-alike-known@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, known, "Hadi Farah", "T2c Alike Hadi Gym");
        var knownId = await N9a1UserIdAsync(coach);
        using var earlier = CreateClient();
        var waitingLink = await CoachSignUp.RegisterAsync(earlier, waiting, "Somebody Else", "T2c First Form Gym");
        var waitingId = (await N9a1PersonAsync(waiting)).UserId!.Value;
        var waitingSpace = (await N9a1PersonAsync(waiting)).Memberships.Single();

        // Past the link's two minutes, each address is sent from a browser of its own, with the same details.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(3));
        var answers = new Dictionary<string, (HttpStatusCode Status, string[] Fields, N9a1Answer Body)>();
        foreach (var address in new[] { fresh, waiting, known })
        {
            using var visitor = CreateClient();
            var before = await T2aRequestCountAsync();
            var response = await CoachSignUp.PostFormAsync(visitor, address, "Dalia Mansour", "T2c Alike Gym");
            var text = await response.Content.ReadAsStringAsync();
            using var json = JsonDocument.Parse(text);
            answers[address] = (
                response.StatusCode,
                [.. json.RootElement.EnumerateObject().Select(item => item.Name).Order(StringComparer.Ordinal)],
                JsonSerializer.Deserialize<N9a1Answer>(text, JsonSerializerOptions.Web)!);
            Assert.AreEqual(before + 1, await T2aRequestCountAsync(), $"One mail request for {address}.");
        }

        foreach (var (address, answer) in answers)
        {
            Assert.AreEqual(HttpStatusCode.Accepted, answer.Status, address);
            CollectionAssert.AreEqual(T2cAnswerFields, answer.Fields, address);
            Assert.AreEqual((address, (bool?)true), (answer.Body.Email, answer.Body.EmailAvailable), address);
        }

        // Only a new address's own link comes back, and only from the development capture.
        Assert.IsNotNull(answers[fresh].Body.DevelopmentConfirmationUrl);
        Assert.IsNull(answers[waiting].Body.DevelopmentConfirmationUrl);
        Assert.IsNull(answers[known].Body.DevelopmentConfirmationUrl);

        // Only the new address got a space: the waiting one keeps its first form's, the known one gained nothing.
        Assert.AreEqual(1L, await T1aScalarAsync<long>("""SELECT count(*) FROM tenancy."Tenants" WHERE "Name" = 'T2c Alike Gym'"""));
        Assert.AreEqual(waitingSpace, (await N9a1PersonAsync(waiting)).Memberships.Single());
        Assert.HasCount(1, (await N9a1PersonAsync(known)).Memberships);
        Assert.IsTrue(await T2cHasNoPasswordAsync(waiting));

        // Each named request is the one its address calls for.
        CollectionAssert.AreEquivalent(
            new[]
            {
                ((Guid?)waitingId, "ConfirmEmail", AccountActionMailSources.CoachRegistrationAgain),
                ((Guid?)knownId, "RegistrationAttempted", AccountActionMailSources.CoachRegistrationExistingAccount),
            },
            (await T2aRequestsSinceAsync(RequiredTestClock.UtcNow.AddMinutes(-1)))
                .Where(item => item.Source != AccountActionMailSources.CoachRegistration)
                .ToArray());

        // The notice says what to do, links to sign-in, and repeats nothing typed on the form.
        CapturedNoticeMail.Clear();
        await T2aSweepAccountMailAsync();
        var notice = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == known);
        Assert.AreEqual(T2cNoticeSubject, notice.Subject);
        Assert.AreEqual("http://localhost:4200/auth/sign-in", notice.ActionUrl);
        foreach (var typed in new[] { "Dalia", "Mansour", "T2c Alike Gym", "userId", "code=", "train" })
        {
            Assert.DoesNotContain(typed, notice.TextBody, StringComparison.OrdinalIgnoreCase, typed);
        }

        // The waiting address gets its link again, which the mailbox's owner confirms: the first form's name and space
        // stay, since the second form stored nothing for an address that has an account.
        var resent = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.Account && item.RecipientAddress == waiting);
        Assert.AreNotEqual(waitingLink, resent.ActionUrl);
        using var mailboxOwner = CreateClient();
        await AssertStatusAsync(await CoachSignUp.ConfirmAsync(mailboxOwner, resent.ActionUrl!, T2cOwnersPassword), HttpStatusCode.NoContent);
        Assert.AreEqual("Somebody Else", (await RequiredJsonAsync<T2aMe>(await mailboxOwner.GetAsync("/api/auth/me"))).DisplayName);
        Assert.AreEqual(waitingSpace.TenantId, (await RequiredJsonAsync<TenantMembership[]>(await mailboxOwner.GetAsync("/api/tenants"))).Single().TenantId);

        // A second form the same day names nobody: one notice a day, and the link's own limit.
        foreach (var address in new[] { known, fresh })
        {
            using var visitor = CreateClient();
            RequiredTestClock.Advance(TimeSpan.FromSeconds(1));
            await AssertStatusAsync(await CoachSignUp.PostFormAsync(visitor, address, "Dalia Mansour", "T2c Alike Gym"), HttpStatusCode.Accepted);
            Assert.IsNull((await T2aRequestsSinceAsync(RequiredTestClock.UtcNow)).Single().Subject, address);
        }

        T1aAssertLogNamesNobody(fresh, waiting, known, "t2c-alike-new", "t2c-alike-waiting", "t2c-alike-known");
    }

    [TestMethod]
    public async Task T2cAFieldOrSettingRefusedReadsAlikeForANewAndAKnownAddressAndStoresNothing()
    {
        const string fresh = "t2c-refused-new@example.test";
        const string known = "t2c-refused-known@example.test";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, known, "Hadi Farah", "T2c Refused Hadi Gym");

        var before = await T2aRequestCountAsync();
        var bodies = new List<string>();
        foreach (var address in new[] { fresh, known })
        {
            using var visitor = CreateClient();
            var response = await CoachSignUp.PostFormAsync(visitor, address, "Dalia Mansour", "T2c Refused Gym", timeZoneId: "Mars/Olympus");
            await AssertStatusAsync(response, HttpStatusCode.BadRequest);
            var problem = await RequiredJsonAsync<N9a1Problem>(response);
            bodies.Add(string.Join("|", problem.Errors.OrderBy(item => item.Key).Select(item => $"{item.Key}={string.Join(";", item.Value)}")));
        }

        Assert.AreEqual(bodies[0], bodies[1], "A refused setting says nothing of whether the address has an account.");
        Assert.AreEqual(before, await T2aRequestCountAsync());
        Assert.IsNull((await N9a1PersonAsync(fresh)).UserId);
    }

    [TestMethod]
    public async Task T2cACoachLeftUnconfirmedWithAPasswordFromBeforeT2cChoosesANewOne()
    {
        const string email = "t2c-legacy@example.test";
        const string legacyPassword = "Typed-Before-T2c-2026!";
        using var stranger = CreateClient();
        var link = await CoachSignUp.RegisterAsync(stranger, email, "Somebody Else", "T2c Legacy Gym");

        // The state a registration before T2c left: a password typed on the form, stored with the account before its
        // link was minted (so the same security stamp), the email never proven.
        await using (var scope = RequiredFactory.Services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = await users.FindByEmailAsync(email) ?? throw new AssertFailedException("No account.");
            var hash = users.PasswordHasher.HashPassword(user, legacyPassword);
            Assert.AreEqual(1, await T2aExecuteAsync($"""UPDATE identity."Users" SET "PasswordHash" = '{hash}' WHERE "Id" = '{user.Id}'"""));
        }

        // The link asks for a password all the same, and confirming without one spends nothing.
        using var owner = CreateClient();
        Assert.IsTrue((await T2aCheckAsync(owner, link)).PasswordNeeded);
        var missing = await CoachSignUp.ConfirmAsync(owner, link, password: null);
        await AssertStatusAsync(missing, HttpStatusCode.BadRequest);
        CollectionAssert.AreEqual(T2aChooseAPassword, (await RequiredJsonAsync<N9a1Problem>(missing)).Errors["password"]);
        Assert.IsFalse((await N9a1PersonAsync(email)).EmailConfirmed);

        // The owner's own password replaces the one typed before, and only theirs signs in.
        await AssertStatusAsync(await CoachSignUp.ConfirmAsync(owner, link, T2cOwnersPassword), HttpStatusCode.NoContent);
        Assert.IsTrue((await RequiredJsonAsync<T2aMe>(await owner.GetAsync("/api/auth/me"))).EmailConfirmed);
        using var again = CreateClient();
        await AssertStatusAsync(await T2aSignInAsync(again, email, legacyPassword), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await T2aSignInAsync(again, email, T2cOwnersPassword), HttpStatusCode.OK);
    }

    [TestMethod]
    public async Task T2cTwoFormsForOneNewAddressAtOnceOpenOneSpaceAndAnswerAlike()
    {
        const string email = "t2c-race@example.test";
        using var first = CreateClient();
        using var second = CreateClient();
        var responses = await Task.WhenAll(
            CoachSignUp.PostFormAsync(first, email, "Dalia Mansour", "T2c Race Gym"),
            CoachSignUp.PostFormAsync(second, email, "Dalia Mansour", "T2c Race Gym"));

        var links = new List<string?>();
        foreach (var response in responses)
        {
            await AssertStatusAsync(response, HttpStatusCode.Accepted);
            links.Add((await RequiredJsonAsync<N9a1Answer>(response)).DevelopmentConfirmationUrl);
        }

        Assert.AreEqual(1, links.Count(link => link is not null), "Only the form that made the account gets its link.");
        Assert.AreEqual(1L, await T1aScalarAsync<long>("""SELECT count(*) FROM tenancy."Tenants" WHERE "Name" = 'T2c Race Gym'"""));
        Assert.HasCount(1, (await N9a1PersonAsync(email)).Memberships);
    }

    [TestMethod]
    public async Task T2cAnInvitationToAnUnconfirmedAccountAsksToConfirmItFirstAndChangesNothing()
    {
        const string invited = "t2c-invited@example.test";
        const string known = "t2c-invited-known@example.test";
        using var inviter = CreateClient();
        var inviterSpace = await RegisterCoachAsync(inviter, "t2c-inviter@example.test", "Rana Haddad", "T2c Inviter Gym");
        using var knownCoach = CreateClient();
        await RegisterCoachAsync(knownCoach, known, "Hadi Farah", "T2c Known Gym");

        // A stranger typed the invited email on the coaches' form first; its account waits for its confirmation.
        using var stranger = CreateClient();
        var link = await CoachSignUp.RegisterAsync(stranger, invited, "Somebody Else", "T2c Stranger's Gym");
        var token = await A16aInviteClientAsync(inviter, invited);

        // The invitation's page is told to confirm the account first, not to sign in.
        using var person = CreateClient();
        var read = await T2cPublicInvitationAsync(person, token);
        Assert.AreEqual((true, false, "Pending"), (read.RequiresEmailConfirmation, read.RequiresExistingAccountSignIn, read.Status));

        // Accepting with a password of one's own is refused in those words, and nothing is written.
        var refused = await A16aAcceptAsync(person, token, newAccount: true, legalDocumentIds: null);
        var answer = await A16aAnswerAsync(refused, HttpStatusCode.Conflict);
        Assert.AreEqual(
            ("existing_account_confirmation_required",
                "This email has an account that isn't confirmed yet. Open the link we emailed to confirm it, then open this invitation again."),
            (answer.Code, answer.Message));
        Assert.AreEqual("Pending", (await T2cPublicInvitationAsync(person, token)).Status);
        var unchanged = await N9a1PersonAsync(invited);
        Assert.IsFalse(unchanged.EmailConfirmed);
        Assert.IsTrue(await T2cHasNoPasswordAsync(invited));
        Assert.AreEqual("Owner", unchanged.Memberships.Single().Role);
        Assert.IsEmpty(unchanged.Profiles);

        // The mailbox's owner confirms with their own password, is signed in, and then accepts as themselves.
        await AssertStatusAsync(await CoachSignUp.ConfirmAsync(person, link, T2cOwnersPassword), HttpStatusCode.NoContent);
        var signedIn = await T2cPublicInvitationAsync(person, token);
        Assert.AreEqual((false, false), (signedIn.RequiresEmailConfirmation, signedIn.RequiresExistingAccountSignIn));
        await AssertStatusAsync(await A16aAcceptAsync(person, token, newAccount: false, legalDocumentIds: null), HttpStatusCode.OK);
        var joined = await N9a1PersonAsync(invited);
        CollectionAssert.Contains(joined.Memberships, (inviterSpace, "Client", "Active"));

        // A confirmed account's invitation still asks its owner to sign in.
        var knownToken = await A16aInviteClientAsync(inviter, known);
        using var visitor = CreateClient();
        var knownRead = await T2cPublicInvitationAsync(visitor, knownToken);
        Assert.AreEqual((false, true), (knownRead.RequiresEmailConfirmation, knownRead.RequiresExistingAccountSignIn));
        var signInFirst = await A16aAcceptAsync(visitor, knownToken, newAccount: true, legalDocumentIds: null);
        Assert.AreEqual("existing_account_sign_in_required", (await A16aAnswerAsync(signInFirst, HttpStatusCode.Conflict)).Code);
        T1aAssertLogNamesNobody(invited, known, T2cOwnersPassword);
    }

    /// <summary>
    /// The trainee fix plan's CX08a: a coach's link is no sign-up into the house, so the page offers no "Keep me signed in
    /// on this phone", and its confirmation, sending no flag, stays the browser session it always was.
    /// </summary>
    [TestMethod]
    public async Task CX08aACoachsLinkIsNoTraineeSignUpAndItsConfirmationStaysABrowserSession()
    {
        const string email = "cx08a-coach@example.test";
        using var owner = CreateClient();
        var link = await CoachSignUp.RegisterAsync(owner, email, "Hadi Farah", "CX08a Gym");

        var check = await T2aCheckAsync(owner, link);
        Assert.AreEqual((true, false), (check.PasswordNeeded, check.TraineeSignUp));

        var confirmed = await CoachSignUp.ConfirmAsync(owner, link, T2cOwnersPassword);
        await AssertStatusAsync(confirmed, HttpStatusCode.NoContent);
        SignInCookie.AssertBrowserSession(confirmed, "A coach's confirmation must stay a browser session.");
        Assert.AreEqual(email, (await RequiredJsonAsync<T2aMe>(await owner.GetAsync("/api/auth/me"))).Email);
    }

    // ---------- helpers ----------

    private static async Task<T2cPublicInvitation> T2cPublicInvitationAsync(HttpClient client, string token)
    {
        var response = await client.GetAsync($"/api/invitations/public/{Uri.EscapeDataString(token)}");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<T2cPublicInvitation>(response);
    }

    private Task<bool> T2cHasNoPasswordAsync(string email) => T2aHasNoPasswordAsync(email);

    private sealed record T2cPublicInvitation(
        string Email,
        string Status,
        bool RequiresExistingAccountSignIn,
        bool RequiresEmailConfirmation);
}
