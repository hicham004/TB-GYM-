using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T1a, sign-up's dead ends on the server (CLI-024, CLI-025, D13), against PostgreSQL: the
/// status read tells a signed-in person their own sign-up waits, and the house day it is kept to, even while sign-up is
/// closed; a person whose sign-up waits joins with one tap, nothing typed, on what the sign-up holds and with the age
/// weighed again; the Worker lets waiting sign-ups in, oldest confirmation first, while sign-up is open and the week
/// has room, and emails each once; a sign-up whose email is confirmed is kept for its days and removed after them, and a
/// link asked for again restarts the days of one that is not; a trainee's date of birth is corrected but never
/// emptied; and an emptied age setting keeps the age last in force for a trainee's profile.
/// Every name and address here is invented, and every figure (the week's places, the ages) is the test's own.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T1aConfirmationLinkUrl = "/api/auth/confirmation-link";

    private const string T1aBirthDateStays = "Your date of birth stays on your profile. Change it if it is wrong.";

    private const string T1aPlaceOpenedSubject = "Your place at TB Gym is open";

    private const string T1aPlaceOpenedBody =
        "A place opened and your account is ready. Sign in to start training.\n\nhttp://localhost:4200/auth/sign-in\n";

    private const string T1aAdmittedOne = "Trainee admission: 1 sign-ups that waited for a place were let into the house.";

    private static readonly string[] T1aStatusOnly = ["status"];

    private static readonly string[] T1aClosedReadForTheWaiting = ["callerSignUp", "status", "waitingUntil"];

    private static readonly string[] T1aEveryMissingDetail = ["birthDate", "firstName", "lastName"];

    private static readonly string[] T1aBirthDateStaysWords = [T1aBirthDateStays];

    private static readonly HttpStatusCode[] T1aOneJoinedOneRefused = [HttpStatusCode.OK, HttpStatusCode.Conflict];

    // ---------- 1. the status read ----------

    [TestMethod]
    public async Task T1aAWaitingPersonIsToldTheirSignUpIsKeptAndUntilWhenEvenWhileSignUpIsClosed()
    {
        // Wednesday 11 November 2026, 11:00 in Beirut: the house's week runs Monday the 9th to Monday the 16th.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-status-lamia@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-status", signUpsPerWeek: "1");
        using var person = T1aClient("198.51.100.11");
        var link = await T1aFormAsync(person, email, "Lamia", "Fakhoury", "1993-02-02");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-status-first@example.test", address: "198.51.100.12");

        // Half past midnight on Thursday in Beirut, still Wednesday in UTC: the link confirms the email into the full
        // week, and the sign-up keeps that moment.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 22, 30, 0, TimeSpan.Zero));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        Assert.IsNull(row.ConfirmedAtUtc);
        Assert.AreEqual((DateTimeOffset?)RequiredTestClock.UtcNow, (await T1aMomentsAsync(row.Id)).EmailConfirmedAtUtc);

        // Ninety days on is 00:30 on Wednesday 10 February 2027 in Beirut, still the 9th in UTC: the house's day is named.
        var keptUntil = new DateOnly(2027, 2, 10);
        await N9a1SignInAsync(person, email);
        var full = await N9a1StatusAsync(person);
        Assert.AreEqual(
            ("Full", (string?)"Waiting", (DateOnly?)new DateOnly(2026, 11, 16), (DateOnly?)keptUntil),
            (full.Status, full.CallerSignUp, full.OpensAgainOn, full.WaitingUntil));
        using var stranger = CreateClient();
        var toStranger = await N9a1StatusAsync(stranger);
        Assert.AreEqual(("Full", (string?)null, (DateOnly?)null), (toStranger.Status, toStranger.CallerSignUp, toStranger.WaitingUntil));
        var toFirst = await N9a1StatusAsync(first.Client);
        Assert.AreEqual(("Full", (string?)"Joined", (DateOnly?)null), (toFirst.Status, toFirst.CallerSignUp, toFirst.WaitingUntil));

        // The admin closes sign-up. The waiting person is still told theirs is kept, and until when, and nothing else.
        await N9a1SettingAsync(house.Admin, N9a1PlacesSetting, null);
        var closed = await T1aStatusJsonAsync(person);
        Assert.AreEqual(
            ("Closed", "Waiting", N9a1Day(keptUntil)),
            (closed.GetProperty("status").GetString(), closed.GetProperty("callerSignUp").GetString(), closed.GetProperty("waitingUntil").GetString()));
        CollectionAssert.AreEqual(T1aClosedReadForTheWaiting, T1aFilledFields(closed));

        // Anybody else reads the bare closed answer: someone signed out, the trainee who joined, the house's owner.
        foreach (var (reader, who) in new[] { (stranger, "someone signed out"), (first.Client, "the trainee who joined"), (house.Owner, "the house's owner") })
        {
            var read = await T1aStatusJsonAsync(reader);
            Assert.AreEqual("Closed", read.GetProperty("status").GetString(), who);
            CollectionAssert.AreEqual(T1aStatusOnly, T1aFilledFields(read), $"{who}: the closed read tells more than that it is closed.");
        }

        // Open again in the house's next week: the form is offered, and the day the sign-up is kept to with it.
        await N9a1SettingAsync(house.Admin, N9a1PlacesSetting, "1");
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        var open = await N9a1StatusAsync(person);
        Assert.AreEqual(("Open", (string?)"Waiting", (DateOnly?)keptUntil), (open.Status, open.CallerSignUp, open.WaitingUntil));
        Assert.IsNotNull(open.FormStamp);
        Assert.AreEqual(row, (await N9a1PersonAsync(email)).SignUps.Single(), "Reading changes nothing.");
        T1aAssertLogNamesNobody("t1a-status-lamia", "t1a-status-first", "Lamia", "Fakhoury", "1993-02-02");
    }

    // ---------- 2. one tap, nothing typed ----------

    [TestMethod]
    public async Task T1aASignedInPersonWhoseSignUpWaitsJoinsWithNothingTypedAndTheAgeIsWeighedAgain()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-tap-tarek@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-tap", withCoach: true, signUpsPerWeek: "1");
        using var person = T1aClient("198.51.100.21");
        var link = await T1aFormAsync(person, email, "Tarek", "Abboud", "1989-04-27");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-tap-first@example.test", address: "198.51.100.22");
        RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        Assert.IsNull(row.ConfirmedAtUtc);
        await N9a1SignInAsync(person, email);

        // Monday 16 November, half past midnight in Beirut: the house's next week has its place.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));

        // Somebody signed in with no sign-up of their own waiting sends the same: each missing field is refused by its
        // key, in the form's own words, and nothing is made.
        const string ramiEmail = "t1a-tap-rami@example.test";
        using var rami = T1aClient("198.51.100.23");
        var ramisSpace = await RegisterCoachAsync(rami, ramiEmail, "Rami Tabet", "T1a Tap Rami Gym");
        var nothing = await T1aJoinWithNothingTypedAsync(rami, ramiEmail);
        await AssertStatusAsync(nothing, HttpStatusCode.BadRequest);
        var problem = await RequiredJsonAsync<N9a1Problem>(nothing);
        CollectionAssert.AreEqual(T1aEveryMissingDetail, problem.Errors.Keys.Order(StringComparer.Ordinal).ToArray());
        Assert.AreEqual("First name is required and cannot exceed 100 characters.", problem.Errors["firstName"].Single());
        Assert.AreEqual("Last name is required and cannot exceed 100 characters.", problem.Errors["lastName"].Single());
        Assert.AreEqual("Enter your date of birth.", problem.Errors["birthDate"].Single());
        Assert.AreEqual((ramisSpace, "Owner", "Active"), (await N9a1PersonAsync(ramiEmail)).Memberships.Single());

        // The admin raised the age since the form: the date the sign-up holds is weighed again and refused, and the
        // sign-up waits on as it was.
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, "40");
        var tooYoung = await N9a1AnswerAsync(await T1aJoinWithNothingTypedAsync(person, email), HttpStatusCode.Conflict);
        Assert.AreEqual(
            ("trainee_sign_up_age_not_met", "Sign-up is open to people aged 40 or older.", (int?)40),
            (tooYoung.Code, tooYoung.Message, tooYoung.MinimumAge));
        var stillWaiting = await N9a1PersonAsync(email);
        Assert.AreEqual(row, stillWaiting.SignUps.Single());
        Assert.IsEmpty(stillWaiting.Memberships);
        Assert.IsEmpty(stillWaiting.Profiles);

        // Back at 19, one tap with nothing typed joins on the name and the date the sign-up holds.
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, N9a1Age);
        var response = await T1aJoinWithNothingTypedAsync(person, email);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var answer = await RequiredJsonAsync<N9a1Answer>(response);
        Assert.AreEqual((email, (bool?)true), (answer.Email, answer.Joined));
        var profile = await T1aAssertJoinedAsync(house, email, row.Id, ("Tarek", "Abboud", new DateOnly(1989, 4, 27)));
        Assert.AreEqual(RequiredTestClock.UtcNow, (await T1aMomentsAsync(row.Id)).ConfirmedAtUtc, "The place is taken in the week they joined.");
        Assert.AreEqual(2, await N9a1ProfilesInAsync(house.TenantId));
        var told = await N9a1StatusAsync(person);
        Assert.AreEqual(("Full", (string?)"Joined", (DateOnly?)null), (told.Status, told.CallerSignUp, told.WaitingUntil));
        SetTenant(person, house.TenantId);
        Assert.AreEqual(profile, (await RequiredJsonAsync<N9a1Self>(await person.GetAsync("/api/client-profile/me"))).Id);
        T1aAssertLogNamesNobody("t1a-tap-tarek", "t1a-tap-first", "t1a-tap-rami", "Tarek", "Abboud", "1989-04-27");
    }

    [TestMethod]
    public async Task T1aTwoTapsAtOnceOfTheJoinWithNothingTypedGiveOnePlace()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-twice-hana@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-twice", signUpsPerWeek: "1");
        using var person = T1aClient("198.51.100.31");
        var link = await T1aFormAsync(person, email, "Hana", "Sleiman", "1995-05-21");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-twice-first@example.test", address: "198.51.100.32");
        RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        await N9a1SignInAsync(person, email);
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));

        // The button tapped twice at once: one joins, and the other is told the person is part of the house already,
        // which the page treats as done.
        var stamp = (await N9a1StatusAsync(person)).FormStamp;
        RequiredTestClock.Advance(TimeSpan.FromSeconds(5));
        await RefreshCsrfAsync(person);
        var body = new { email, formStamp = stamp };
        var answers = await Task.WhenAll(
            person.PostAsJsonAsync(N9a1SignUpUrl, body),
            person.PostAsJsonAsync(N9a1SignUpUrl, body));
        var said = string.Join(" | ", await Task.WhenAll(answers.Select(async item => $"{(int)item.StatusCode} {await item.Content.ReadAsStringAsync()}")));
        CollectionAssert.AreEquivalent(T1aOneJoinedOneRefused, answers.Select(item => item.StatusCode).ToArray(), said);
        var refused = await N9a1AnswerAsync(answers.Single(item => item.StatusCode == HttpStatusCode.Conflict), HttpStatusCode.Conflict);
        Assert.AreEqual(("trainee_already_joined", "You are already part of this coaching space."), (refused.Code, refused.Message));

        // One place: one membership, one profile, and the one sign-up confirmed.
        await T1aAssertJoinedAsync(house, email, row.Id, ("Hana", "Sleiman", new DateOnly(1995, 5, 21)));
        Assert.AreEqual(2, await N9a1ProfilesInAsync(house.TenantId));
        Assert.AreEqual(2, await N9a1SignUpRowsAsync());
    }

    [TestMethod]
    public async Task T1aSomeoneTheWorkerLetInWhoThenTapsToJoinIsToldTheyArePartOfTheHouseAlready()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-late-tap-joud@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-late-tap", signUpsPerWeek: "1");
        using var person = T1aClient("198.51.100.36");
        var link = await T1aFormAsync(person, email, "Joud", "Azar", "1996-03-08");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-late-tap-first@example.test", address: "198.51.100.37");
        RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        await N9a1SignInAsync(person, email);

        // The next week the page offers the one tap; before it is tapped, the Worker's tick lets the person in.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        var page = await N9a1StatusAsync(person);
        Assert.AreEqual(("Open", (string?)"Waiting"), (page.Status, page.CallerSignUp));
        Assert.AreEqual(new TraineeAdmissionResult(1, 0), await T1aAdmitAsync());

        // The tap from that page is the loser of the race: told they are part of the house, and nothing more is made.
        var tapped = await T1aJoinWithNothingTypedAsync(person, email, page.FormStamp);
        var refused = await N9a1AnswerAsync(tapped, HttpStatusCode.Conflict);
        Assert.AreEqual(("trainee_already_joined", "You are already part of this coaching space."), (refused.Code, refused.Message));
        await T1aAssertJoinedAsync(house, email, row.Id, ("Joud", "Azar", new DateOnly(1996, 3, 8)));
        Assert.AreEqual(1L, await T1aPlacesOpenedAsync(row.Id));
    }

    // ---------- 3. the Worker lets the line in ----------

    [TestMethod]
    public async Task T1aAdmissionLetsTheOldestConfirmationInFirstStopsAtTheWeeksPlacesAndEmailsEachOnce()
    {
        // Wednesday 11 November 2026, 11:00 in Beirut: the house's week runs Monday the 9th to Monday the 16th.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string carlaEmail = "t1a-line-carla@example.test";
        const string bilalEmail = "t1a-line-bilal@example.test";
        const string adelEmail = "t1a-line-adel@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-line", withCoach: true, signUpsPerWeek: "1");

        // Three forms while the week's one place is free, Carla's first and Adel's last; then somebody else confirms
        // and takes the place.
        using var carla = T1aClient("198.51.100.41");
        var carlaLink = await T1aFormAsync(carla, carlaEmail, "Carla", "Ghanem", "1990-01-15");
        using var bilal = T1aClient("198.51.100.42");
        var bilalLink = await T1aFormAsync(bilal, bilalEmail, "Bilal", "Nassif", "1991-01-19");
        using var adel = T1aClient("198.51.100.43");
        var adelLink = await T1aFormAsync(adel, adelEmail, "Adel", "Rahme", "1988-07-07");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-line-first@example.test", address: "198.51.100.44");

        // The three confirm into the full week an hour apart, in the other order: Adel, then Bilal, then Carla.
        foreach (var (client, confirmationLink) in new[] { (adel, adelLink), (bilal, bilalLink), (carla, carlaLink) })
        {
            RequiredTestClock.Advance(TimeSpan.FromHours(1));
            await AssertStatusAsync(await N9a1ConfirmAsync(client, confirmationLink), HttpStatusCode.NoContent);
        }

        var adelRow = (await N9a1PersonAsync(adelEmail)).SignUps.Single();
        var bilalRow = (await N9a1PersonAsync(bilalEmail)).SignUps.Single();
        var carlaRow = (await N9a1PersonAsync(carlaEmail)).SignUps.Single();
        Assert.AreEqual(1, await N9a1ProfilesInAsync(house.TenantId), "Only the one who took the place has a profile.");

        // While the week is full nobody is let in, to its last second (Sunday 23:59:59 in Beirut).
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 21, 59, 59, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        Assert.AreEqual(1, await N9a1ProfilesInAsync(house.TenantId));
        Assert.AreEqual(0L, await T1aAllPlacesOpenedAsync());

        // Monday 16 November, 00:00 in Beirut: the house's next week has one place, and the oldest confirmation, Adel's,
        // takes it, with the name and the date his sign-up holds, the house's Coach and Free, as at any join.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(1, 0), await T1aAdmitAsync());
        await T1aAssertJoinedAsync(house, adelEmail, adelRow.Id, ("Adel", "Rahme", new DateOnly(1988, 7, 7)));
        Assert.AreEqual(RequiredTestClock.UtcNow, (await T1aMomentsAsync(adelRow.Id)).ConfirmedAtUtc);

        // The cap stops it there: Bilal and Carla wait on, each with what they typed.
        Assert.AreEqual(bilalRow, (await N9a1PersonAsync(bilalEmail)).SignUps.Single());
        Assert.AreEqual(carlaRow, (await N9a1PersonAsync(carlaEmail)).SignUps.Single());
        Assert.AreEqual(2, await N9a1ProfilesInAsync(house.TenantId));
        Assert.AreEqual((1L, 1L), (await T1aPlacesOpenedAsync(adelRow.Id), await T1aAllPlacesOpenedAsync()));

        // Run again in the same week: nobody else, and no second email.
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        Assert.AreEqual(1L, await T1aAllPlacesOpenedAsync());

        // Bilal, signed in, is told he still waits, and until when: ninety days from his confirmation, on the house's day.
        await N9a1SignInAsync(bilal, bilalEmail);
        var told = await N9a1StatusAsync(bilal);
        Assert.AreEqual(
            ("Full", (string?)"Waiting", (DateOnly?)new DateOnly(2027, 2, 9)),
            (told.Status, told.CallerSignUp, told.WaitingUntil));

        // Adel's one email: a place opened, the sign-in page's link, and nothing of him.
        CapturedNoticeMail.Clear();
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);
        var mail = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.WorkspaceNotice);
        Assert.AreEqual((adelEmail, T1aPlaceOpenedSubject), (mail.RecipientAddress, mail.Subject));
        Assert.AreEqual(T1aPlaceOpenedBody, mail.TextBody);
        Assert.AreEqual("http://localhost:4200/auth/sign-in", mail.ActionUrl);
        Assert.AreEqual("Materialized", await T1aNoticeStatusAsync(adelRow.Id));
        Assert.AreEqual(0, (await SweepWorkspaceNoticesAsync()).Total, "It is sent once.");

        // The week after, the next in line, Bilal.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 22, 22, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(1, 0), await T1aAdmitAsync());
        await T1aAssertJoinedAsync(house, bilalEmail, bilalRow.Id, ("Bilal", "Nassif", new DateOnly(1991, 1, 19)));
        Assert.AreEqual(carlaRow, (await N9a1PersonAsync(carlaEmail)).SignUps.Single());
        Assert.AreEqual((1L, 2L), (await T1aPlacesOpenedAsync(bilalRow.Id), await T1aAllPlacesOpenedAsync()));

        // Bilal leaves the house before his email goes: he is not told a place is open.
        await N9a1SignInAsync(bilal, bilalEmail);
        SetTenant(bilal, house.TenantId);
        await N9a1LeaveAsync(bilal, "Training elsewhere");
        CapturedNoticeMail.Clear();
        var outcome = await SweepWorkspaceNoticesAsync();
        Assert.AreEqual((0, 1), (outcome.Materialized, outcome.Suppressed));
        Assert.IsFalse(CapturedNoticeMail.Captured.Any(item => item.Scope == ActionMailScopes.WorkspaceNotice));
        Assert.AreEqual("Suppressed", await T1aNoticeStatusAsync(bilalRow.Id));

        // Counts only, twice, and nothing of who.
        Assert.Contains(T1aAdmittedOne, RequiredEveryLogLine.Text);
        T1aAssertLogNamesNobody(
            "t1a-line-carla", "t1a-line-bilal", "t1a-line-adel", "t1a-line-first",
            "Carla", "Ghanem", "Bilal", "Nassif", "Adel", "Rahme", "1990-01-15", "1991-01-19", "1988-07-07");
    }

    [TestMethod]
    public async Task T1aAdmissionLetsNobodyInWhileSignUpIsClosedAndPassesOverSomeoneTooYoungForTheAgeInForce()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string yaraEmail = "t1a-passed-yara@example.test";
        const string ziadEmail = "t1a-passed-ziad@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-passed", signUpsPerWeek: "1");

        // Two forms while the place is free: Yara, who is 25, and Ziad, who is 41. Somebody else takes the place, and the
        // two confirm into the full week, Yara first.
        using var yara = T1aClient("198.51.100.51");
        var yaraLink = await T1aFormAsync(yara, yaraEmail, "Yara", "Khalil", "2001-06-01");
        using var ziad = T1aClient("198.51.100.52");
        var ziadLink = await T1aFormAsync(ziad, ziadEmail, "Ziad", "Fares", "1985-03-03");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-passed-first@example.test", address: "198.51.100.53");
        foreach (var (client, confirmationLink) in new[] { (yara, yaraLink), (ziad, ziadLink) })
        {
            RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
            await AssertStatusAsync(await N9a1ConfirmAsync(client, confirmationLink), HttpStatusCode.NoContent);
        }

        var yaraRow = (await N9a1PersonAsync(yaraEmail)).SignUps.Single();
        var ziadRow = (await N9a1PersonAsync(ziadEmail)).SignUps.Single();

        // The house's next week has its place, but each way the admin closes sign-up lets nobody in.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        foreach (var (setting, closedBy, restoredTo) in new[]
        {
            (N9a1PlacesSetting, (string?)null, "1"),
            (N9a1PlacesSetting, "0", "1"),
            (N9a1AgeSetting, (string?)null, N9a1Age),
        })
        {
            await N9a1SettingAsync(house.Admin, setting, closedBy);
            Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync(), $"{setting} at {closedBy ?? "nothing"}");
            Assert.AreEqual(yaraRow, (await N9a1PersonAsync(yaraEmail)).SignUps.Single(), setting);
            Assert.AreEqual(ziadRow, (await N9a1PersonAsync(ziadEmail)).SignUps.Single(), setting);
            Assert.AreEqual(1, await N9a1ProfilesInAsync(house.TenantId), setting);
            await N9a1SettingAsync(house.Admin, setting, restoredTo);
        }

        Assert.AreEqual(0L, await T1aAllPlacesOpenedAsync());

        // The admin raises the age to 30. Yara, first in line, is too young for it: passed over, and she waits on with
        // what she typed. Ziad, next, takes the week's place.
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, "30");
        Assert.AreEqual(new TraineeAdmissionResult(1, 1), await T1aAdmitAsync());
        await T1aAssertJoinedAsync(house, ziadEmail, ziadRow.Id, ("Ziad", "Fares", new DateOnly(1985, 3, 3)));
        var passedOver = await N9a1PersonAsync(yaraEmail);
        Assert.AreEqual(yaraRow, passedOver.SignUps.Single());
        Assert.IsEmpty(passedOver.Memberships);
        Assert.IsEmpty(passedOver.Profiles);
        Assert.AreEqual((1L, 0L), (await T1aPlacesOpenedAsync(ziadRow.Id), await T1aPlacesOpenedAsync(yaraRow.Id)));
        var log = RequiredEveryLogLine.Text;
        Assert.Contains(T1aAdmittedOne, log);
        Assert.Contains("Trainee admission: 1 waiting sign-ups were passed over, or removed as spent.", log);

        // The week after, with the age back at 19, Yara is let in.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 22, 22, 30, 0, TimeSpan.Zero));
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, N9a1Age);
        Assert.AreEqual(new TraineeAdmissionResult(1, 0), await T1aAdmitAsync());
        await T1aAssertJoinedAsync(house, yaraEmail, yaraRow.Id, ("Yara", "Khalil", new DateOnly(2001, 6, 1)));
        Assert.AreEqual(1L, await T1aPlacesOpenedAsync(yaraRow.Id));
        T1aAssertLogNamesNobody("t1a-passed-yara", "t1a-passed-ziad", "t1a-passed-first", "Yara", "Khalil", "Ziad", "Fares", "2001-06-01", "1985-03-03");
    }

    [TestMethod]
    public async Task T1aTheWorkerLettingSomeoneInAndTheirOwnTapAtOnceGiveOnePlace()
    {
        // Wednesday 11 November 2026, 11:00 in Beirut. Each round is a week after the one before, on a Wednesday too.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        using var house = await N9a1OpenHouseAsync("t1a-race", signUpsPerWeek: "1");
        var met = new List<string>();
        for (var round = 1; round <= 3; round++)
        {
            // The form while the week's place is free; the admin closes sign-up before the link is tapped, so the
            // sign-up waits. Opened again, the place is free for it.
            var email = $"t1a-race-{round}@example.test";
            using var person = T1aClient($"198.51.100.{60 + round}");
            var link = await T1aFormAsync(person, email, "Rania", "Saab", "1992-05-05");
            await N9a1SettingAsync(house.Admin, N9a1AgeSetting, null);
            await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
            var row = (await N9a1PersonAsync(email)).SignUps.Single();
            Assert.IsNull(row.ConfirmedAtUtc, $"Round {round}.");
            await N9a1SignInAsync(person, email);
            await N9a1SettingAsync(house.Admin, N9a1AgeSetting, N9a1Age);

            // The person's own tap with nothing typed and the Worker's tick meet: the tick starts a little later each
            // round (0, 30, 60 milliseconds), so the rounds meet at different points; every one must hold.
            var stamp = (await N9a1StatusAsync(person)).FormStamp;
            RequiredTestClock.Advance(TimeSpan.FromSeconds(5));
            await RefreshCsrfAsync(person);
            var joining = person.PostAsJsonAsync(N9a1SignUpUrl, new { email, formStamp = stamp });
            await Task.Delay(TimeSpan.FromMilliseconds(30 * (round - 1)));
            var admitting = T1aAdmitAsync();
            await Task.WhenAll(joining, admitting);
            var (joined, admission) = (await joining, await admitting);
            met.Add($"{(int)joined.StatusCode} with {admission.Admitted} admitted and {admission.Skipped} passed over");

            if (joined.StatusCode == HttpStatusCode.OK)
            {
                // The tap got there first: the tick found the place given, let nobody in and sent no email.
                Assert.AreEqual(0, admission.Admitted, $"Round {round}.");
                Assert.AreEqual(0L, await T1aPlacesOpenedAsync(row.Id), $"Round {round}.");
            }
            else
            {
                // The tick got there first: the tap is told the person is part of the house already, and one email goes.
                var refused = await N9a1AnswerAsync(joined, HttpStatusCode.Conflict);
                Assert.AreEqual("trainee_already_joined", refused.Code, $"Round {round}.");
                Assert.AreEqual(new TraineeAdmissionResult(1, 0), admission, $"Round {round}.");
                Assert.AreEqual(1L, await T1aPlacesOpenedAsync(row.Id), $"Round {round}.");
            }

            // Either way one place was given, once.
            await T1aAssertJoinedAsync(house, email, row.Id, ("Rania", "Saab", new DateOnly(1992, 5, 5)));
            Assert.AreEqual(round, await N9a1ProfilesInAsync(house.TenantId), $"Round {round}.");
            Assert.AreEqual(round, await N9a1SignUpRowsAsync(), $"Round {round}.");
            RequiredTestClock.Advance(TimeSpan.FromDays(7));
        }

        TestContext.WriteLine($"T1a admission against the person's own tap: {string.Join("; ", met)}.");
    }

    [TestMethod]
    public async Task T1aTheWorkersTickLetsAWaitingSignUpInWhileItsRemovalSweepIsSwitchedOff()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-tick-hiba@example.test";
        const string neverEmail = "t1a-tick-never@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-tick", signUpsPerWeek: "1");
        using var person = T1aClient("198.51.100.71");
        var link = await T1aFormAsync(person, email, "Hiba", "Chamoun", "1994-09-09");
        using var never = T1aClient("198.51.100.72");
        await T1aFormAsync(never, neverEmail, "Samir", "Tannous", "1990-10-10");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-tick-first@example.test", address: "198.51.100.73");
        RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        Assert.IsNull(row.ConfirmedAtUtc);

        // Monday 16 November, half past midnight in Beirut: the house's next week has its place, and the form never
        // confirmed is past its two days.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        var scopes = RequiredFactory.Services.GetRequiredService<IServiceScopeFactory>();
        var logger = RequiredFactory.Services.GetRequiredService<ILogger<TB.Gym.Worker.TraineeSignUpSweepWorker>>();
        using (var worker = new TB.Gym.Worker.TraineeSignUpSweepWorker(
                   scopes,
                   Microsoft.Extensions.Options.Options.Create(new TraineeSignUpOptions { SweepEnabled = false }),
                   logger))
        {
            // The Worker runs once as it starts: stopped as soon as the person is in, rather than awaited to an end.
            await worker.StartAsync(CancellationToken.None);
            try
            {
                var waited = Stopwatch.StartNew();
                while ((await N9a1PersonAsync(email)).Profiles.Length == 0 && waited.Elapsed < TimeSpan.FromSeconds(30))
                {
                    await Task.Delay(100);
                }
            }
            finally
            {
                await worker.StopAsync(CancellationToken.None);
            }
        }

        // The removal sweep was off, and the tick let the person in all the same, with the one email.
        await T1aAssertJoinedAsync(house, email, row.Id, ("Hiba", "Chamoun", new DateOnly(1994, 9, 9)));
        Assert.AreEqual(1L, await T1aPlacesOpenedAsync(row.Id));
        Assert.HasCount(1, (await N9a1PersonAsync(neverEmail)).SignUps, "The switch kept the removal sweep off.");
        var log = RequiredEveryLogLine.Text;
        Assert.Contains("The trainee sign-up sweep is disabled by configuration. Admission and Free's renewal still run on every tick.", log);
        Assert.Contains(T1aAdmittedOne, log);
        Assert.DoesNotContain("Letting waiting sign-ups into the house failed", log);
        Assert.DoesNotContain("sign-ups never confirmed were removed", log);
        T1aAssertLogNamesNobody("t1a-tick-hiba", "t1a-tick-never", "t1a-tick-first", "Hiba", "Chamoun", "Samir", "Tannous", "1994-09-09", "1990-10-10");
    }

    [TestMethod]
    public async Task T1aTheAdmissionRemovesTheWaitingSignUpOfSomeoneWhoJoinedByInvitationAndLeftAndLetsTheNextInLineIn()
    {
        // Wednesday 11 November 2026, 11:00 in Beirut: the house's week runs Monday the 9th to Monday the 16th.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string leftEmail = "t1a-spent-maher@example.test";
        const string nextEmail = "t1a-spent-nayla@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-spent", signUpsPerWeek: "1");

        // Two forms while the week's place is free; somebody else takes it, and the two confirm into the full week,
        // Maher first: he is first in line, Nayla behind him.
        using var left = T1aClient("198.51.100.101");
        var leftLink = await T1aFormAsync(left, leftEmail, "Maher", "Saliba", "1990-02-14");
        using var next = T1aClient("198.51.100.102");
        var nextLink = await T1aFormAsync(next, nextEmail, "Nayla", "Chidiac", "1992-08-08");
        using var first = await N9a1TraineeAsync(house.TenantId, "t1a-spent-first@example.test", address: "198.51.100.103");
        foreach (var (client, confirmationLink) in new[] { (left, leftLink), (next, nextLink) })
        {
            RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
            await AssertStatusAsync(await N9a1ConfirmAsync(client, confirmationLink), HttpStatusCode.NoContent);
        }

        var leftRow = (await N9a1PersonAsync(leftEmail)).SignUps.Single();
        var nextRow = (await N9a1PersonAsync(nextEmail)).SignUps.Single();
        Assert.IsNull(leftRow.ConfirmedAtUtc);

        // The house's owner invites Maher, who accepts signed in to the account his form made, and later leaves. His
        // sign-up still waits, first in line, and leaving on his own would let him sign up again.
        await N9a1SignInAsync(left, leftEmail);
        var invitedProfile = await InviteAndAcceptAsync(house.Owner, left, leftEmail, newAccount: false);
        Assert.AreEqual(leftRow, (await N9a1PersonAsync(leftEmail)).SignUps.Single(), "Joining by invitation leaves the sign-up as it was.");
        await N9a1LeaveAsync(left, "Training elsewhere");
        var gone = await N9a1PersonAsync(leftEmail);
        Assert.AreEqual((house.TenantId, "Client", "Removed"), gone.Memberships.Single());
        Assert.AreEqual(invitedProfile, gone.Profiles.Single().Id);
        Assert.IsNotNull(gone.Profiles.Single().ReleasedAtUtc);
        Assert.AreEqual(leftRow, gone.SignUps.Single());

        // Monday 16 November, half past midnight in Beirut: the next week has one place. Maher's sign-up is spent, so
        // it is removed and counted as passed over, and he is not let back in by it; Nayla, behind him, takes the place.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(1, 1), await T1aAdmitAsync());
        var after = await N9a1PersonAsync(leftEmail);
        Assert.IsEmpty(after.SignUps, "The spent sign-up is removed.");
        CollectionAssert.AreEqual(gone.Memberships, after.Memberships, "His membership stays ended.");
        CollectionAssert.AreEqual(gone.Profiles, after.Profiles, "No new profile, and the ended one as it was.");
        CollectionAssert.AreEqual(gone.Assignments, after.Assignments);
        CollectionAssert.AreEqual(gone.Changes, after.Changes);
        Assert.AreEqual(0L, await T1aPlacesOpenedAsync(leftRow.Id), "He is told of no place.");
        await T1aAssertJoinedAsync(house, nextEmail, nextRow.Id, ("Nayla", "Chidiac", new DateOnly(1992, 8, 8)));
        Assert.AreEqual((1L, 1L), (await T1aPlacesOpenedAsync(nextRow.Id), await T1aAllPlacesOpenedAsync()));
        Assert.AreEqual(3, await N9a1ProfilesInAsync(house.TenantId), "The first trainee, Maher's ended profile, and Nayla.");

        // A week on there is room again and nobody waits: the removed sign-up never comes back.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 22, 22, 30, 0, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        var later = await N9a1PersonAsync(leftEmail);
        Assert.AreEqual((0, 1), (later.SignUps.Length, later.Profiles.Length));
        Assert.AreEqual((house.TenantId, "Client", "Removed"), later.Memberships.Single());
        Assert.AreEqual(1L, await T1aAllPlacesOpenedAsync());
        T1aAssertLogNamesNobody(
            "t1a-spent-maher", "t1a-spent-nayla", "t1a-spent-first", "Maher", "Saliba", "Nayla", "Chidiac", "1990-02-14", "1992-08-08");
    }

    [TestMethod]
    public async Task T1aTheWaitingSignUpOfSomeoneWhoJoinedByInvitationIsSpentAndTheWorkerRemovesIt()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-again-member-ghada@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-again-member", signUpsPerWeek: "1");
        var (person, link, row, invitedProfile) = await T1aWaitingThenInvitedAsync(house, email, "198.51.100.111", "198.51.100.112");
        using var personClient = person;

        // Their link tapped again is spent by the password they chose with it (T2a) and changes nothing.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var spent = await N9a1ConfirmAsync(person, link);
        Assert.AreEqual("invalid_or_expired_token", (await N9a1AnswerAsync(spent, HttpStatusCode.BadRequest)).Code);
        Assert.AreEqual(row, (await N9a1PersonAsync(email)).SignUps.Single());

        // The admin opens a second place in the week: the Worker weighs where the person stands, and the sign-up,
        // spent, is removed rather than let in.
        await N9a1SettingAsync(house.Admin, N9a1PlacesSetting, "2");
        Assert.AreEqual(new TraineeAdmissionResult(0, 1), await T1aAdmitAsync());
        var after = await N9a1PersonAsync(email);
        Assert.IsEmpty(after.SignUps, "The spent sign-up is removed.");
        Assert.AreEqual((house.TenantId, "Client", "Active"), after.Memberships.Single());
        var profile = after.Profiles.Single();
        Assert.AreEqual((invitedProfile, false, (DateTimeOffset?)null), (profile.Id, profile.IsSelfDirected, profile.ReleasedAtUtc));
        Assert.AreEqual(2, await N9a1ProfilesInAsync(house.TenantId));
        Assert.AreEqual(0L, await T1aPlacesOpenedAsync(row.Id));

        // Leaving later, and a week on with room, nothing lets the sign-up in: there is none.
        await N9a1LeaveAsync(person, "Training elsewhere");
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 15, 22, 30, 0, TimeSpan.Zero));
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        var gone = await N9a1PersonAsync(email);
        Assert.AreEqual((0, 1), (gone.SignUps.Length, gone.Profiles.Length));
        Assert.AreEqual((house.TenantId, "Client", "Removed"), gone.Memberships.Single());
    }

    [TestMethod]
    public async Task T1aAfterLeavingAHouseJoinedByInvitationTheSpentSignUpLetsNobodyIn()
    {
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 11, 9, 0, 0, TimeSpan.Zero));
        const string email = "t1a-again-left-wissam@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-again-left", signUpsPerWeek: "1");
        var (person, link, row, invitedProfile) = await T1aWaitingThenInvitedAsync(house, email, "198.51.100.121", "198.51.100.122");
        using var personClient = person;

        // The person leaves the house they joined by invitation; the admin then opens a second place in the week.
        await N9a1LeaveAsync(person, "Training elsewhere");
        var gone = await N9a1PersonAsync(email);
        Assert.AreEqual((house.TenantId, "Client", "Removed"), gone.Memberships.Single());
        Assert.AreEqual(invitedProfile, gone.Profiles.Single().Id);
        Assert.AreEqual(row, gone.SignUps.Single());
        await N9a1SettingAsync(house.Admin, N9a1PlacesSetting, "2");

        // The old link tapped again is spent (T2a). The Worker finds the sign-up spent too, so it is removed and lets
        // nobody back in. Coming back is a sign-up of the person's own.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var spent = await N9a1ConfirmAsync(person, link);
        Assert.AreEqual("invalid_or_expired_token", (await N9a1AnswerAsync(spent, HttpStatusCode.BadRequest)).Code);
        Assert.AreEqual(new TraineeAdmissionResult(0, 1), await T1aAdmitAsync());
        var after = await N9a1PersonAsync(email);
        Assert.AreEqual(
            (0, "Removed", 1),
            (after.SignUps.Length, after.Memberships.Single().Status, after.Profiles.Length),
            "(waiting or confirmed sign-up rows, the membership's status, profiles) after the Worker's tick.");
        CollectionAssert.AreEqual(gone.Profiles, after.Profiles);
        Assert.AreEqual(2, await N9a1ProfilesInAsync(house.TenantId));
    }

    // ---------- 4. a link asked for again ----------

    [TestMethod]
    public async Task T1aALinkAskedForAgainRestartsTheDaysAnUnconfirmedSignUpIsKept()
    {
        // A whole minute on a Monday morning in Beirut, so the instants the database keeps read back exactly.
        RequiredTestClock.Set(new DateTimeOffset(2026, 11, 2, 7, 0, 0, TimeSpan.Zero));
        const string silentEmail = "t1a-resend-nadia@example.test";
        const string askingEmail = "t1a-resend-fadi@example.test";
        using var house = await N9a1OpenHouseAsync("t1a-resend");
        var days = RequiredFactory.Services.GetRequiredService<IOptions<TraineeSignUpOptions>>().Value.RemoveUnconfirmedAfterDays;
        Assert.AreEqual(2, days, "The test host sweeps on the default days.");

        // Two forms a few seconds apart, neither link ever tapped: Nadia's, then Fadi's.
        using var silent = T1aClient("198.51.100.81");
        await T1aFormAsync(silent, silentEmail, "Nadia", "Karam", "1992-12-12");
        using var asking = T1aClient("198.51.100.82");
        await T1aFormAsync(asking, askingEmail, "Fadi", "Moukarzel", "1987-07-30");
        var silentPerson = await N9a1PersonAsync(silentEmail);
        var askingPerson = await N9a1PersonAsync(askingEmail);
        var askingUserId = askingPerson.UserId!.Value;
        var silentFormAt = await N9a1RequestedAtAsync(silentPerson.SignUps.Single().Id);
        var askingFormAt = await N9a1RequestedAtAsync(askingPerson.SignUps.Single().Id);
        var askingAccount = await N9a1AccountAsync(askingUserId);

        // A day later Fadi, signed out, asks for a new link: the one answer anybody gets, and a request naming his account.
        RequiredTestClock.Set(askingFormAt.AddDays(1));
        using var page = T1aClient("198.51.100.83");
        await RefreshCsrfAsync(page);
        var asked = await page.PostAsJsonAsync(T1aConfirmationLinkUrl, new { email = askingEmail });
        await AssertStatusAsync(asked, HttpStatusCode.Accepted);
        var answer = await RequiredJsonAsync<T1aEmailAction>(asked);
        Assert.AreEqual(
            ("If that account is still waiting to be confirmed, a new link is on its way. It works for one day.", (string?)null),
            (answer.Message, answer.DevelopmentActionUrl));
        var resentAt = RequiredTestClock.UtcNow;
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM identity."ActionMailRequests" WHERE "SubjectUserId" = @id AND "ActionKind" = 'ConfirmEmail' AND "RequestSource" = 'confirmation-resend'""",
                askingUserId));

        // Two days after Nadia's form neither is due; a second later hers has waited longer than the days and goes, as
        // before, and Fadi's is kept.
        RequiredTestClock.Set(silentFormAt.AddDays(days));
        Assert.AreEqual(new TraineeSignUpSweepResult(0, 0), await N9a1SweepAsync());
        RequiredTestClock.Advance(TimeSpan.FromSeconds(1));
        Assert.AreEqual(new TraineeSignUpSweepResult(1, 0), await N9a1SweepAsync());
        Assert.AreEqual(0, await N9a1AccountsAsync(silentEmail));

        // An hour past two days from Fadi's own form, which removed it before: the link he asked for restarted the
        // count, so it is kept, and his account is as it was.
        RequiredTestClock.Set(askingFormAt.AddDays(days).AddHours(1));
        Assert.AreEqual(new TraineeSignUpSweepResult(0, 0), await N9a1SweepAsync());
        Assert.AreEqual(askingPerson.SignUps.Single(), (await N9a1PersonAsync(askingEmail)).SignUps.Single());
        Assert.AreEqual(askingAccount, await N9a1AccountAsync(askingUserId));

        // Two days from the link he asked for, to the second: still kept. A second later it goes, and the account is
        // emptied as any never-confirmed one is.
        RequiredTestClock.Set(resentAt.AddDays(days));
        Assert.AreEqual(new TraineeSignUpSweepResult(0, 0), await N9a1SweepAsync());
        Assert.AreEqual(1, await N9a1SignUpRowsAsync());
        RequiredTestClock.Advance(TimeSpan.FromSeconds(1));
        Assert.AreEqual(new TraineeSignUpSweepResult(1, 0), await N9a1SweepAsync());
        Assert.AreEqual(0, await N9a1SignUpRowsAsync());
        Assert.AreEqual(0, await N9a1AccountsAsync(askingEmail));
        var emptied = await N9a1AccountAsync(askingUserId);
        Assert.AreEqual(
            ($"removed-{askingUserId:N}@signup.tbgym.invalid", false, false),
            (emptied.Email, emptied.HasPassword, emptied.EmailConfirmed));
        Assert.Contains("Trainee sign-up sweep: 1 sign-ups never confirmed were removed.", RequiredEveryLogLine.Text);
        T1aAssertLogNamesNobody("t1a-resend-nadia", "t1a-resend-fadi", "Nadia", "Karam", "Fadi", "Moukarzel", "1992-12-12", "1987-07-30");
    }

    // ---------- 5. the date of birth stays ----------

    [TestMethod]
    public async Task T1aATraineesDateOfBirthIsCorrectedButNeverEmptiedByTheTraineeTheStaffOrTheDatabase()
    {
        using var house = await N9a1OpenHouseAsync("t1a-born", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "t1a-born-trainee@example.test", birthDate: "1991-08-23", address: "198.51.100.91");
        const string selfUrl = "/api/client-profile/me/intake";
        var staffUrl = $"/api/clients/{trainee.ProfileId}/intake";
        var self = await T1aSelfAsync(trainee.Client);
        Assert.AreEqual((DateOnly?)new DateOnly(1991, 8, 23), self.BirthDate);

        // Saved with no date, by the trainee and by the house's Coach: refused in the form's words, and nothing changes.
        foreach (var (caller, url, who) in new[] { (trainee.Client, selfUrl, "the trainee"), (house.Coach!, staffUrl, "the house's Coach") })
        {
            var emptied = await T1aSaveIntakeAsync(caller, url, null, self.Version);
            await AssertStatusAsync(emptied, HttpStatusCode.BadRequest);
            var problem = await RequiredJsonAsync<N9a1Problem>(emptied);
            CollectionAssert.AreEqual(N9a1IntakeField, problem.Errors.Keys.ToArray(), who);
            CollectionAssert.AreEqual(T1aBirthDateStaysWords, problem.Errors["intake"], who);
            var unchanged = await T1aSelfAsync(trainee.Client);
            Assert.AreEqual(((DateOnly?)new DateOnly(1991, 8, 23), self.Version), (unchanged.BirthDate, unchanged.Version), who);
        }

        // Corrected, by either, it changes.
        await AssertStatusAsync(await T1aSaveIntakeAsync(trainee.Client, selfUrl, new DateOnly(1991, 8, 24), self.Version), HttpStatusCode.OK);
        self = await T1aSelfAsync(trainee.Client);
        Assert.AreEqual((DateOnly?)new DateOnly(1991, 8, 24), self.BirthDate);
        await AssertStatusAsync(await T1aSaveIntakeAsync(house.Coach!, staffUrl, new DateOnly(1991, 8, 25), self.Version), HttpStatusCode.OK);
        Assert.AreEqual((DateOnly?)new DateOnly(1991, 8, 25), (await T1aSelfAsync(trainee.Client)).BirthDate);

        // Emptied by SQL, whoever writes: the database's own check refuses it, by name. It was added NOT VALID, so a row
        // blanked before it stopped no migration.
        var blanked = await N9a1RefusedBySqlAsync(
            """UPDATE clients."ClientProfiles" SET "BirthDate" = NULL WHERE "Id" = @id""",
            ("id", trainee.ProfileId));
        Assert.AreEqual((PostgresErrorCodes.CheckViolation, "CK_ClientProfiles_TraineeBirthDate"), (blanked.SqlState, blanked.ConstraintName));
        Assert.IsFalse(await T1aScalarAsync<bool>("""SELECT convalidated FROM pg_constraint WHERE conname = 'CK_ClientProfiles_TraineeBirthDate'"""));
        Assert.AreEqual((DateOnly?)new DateOnly(1991, 8, 25), (await T1aSelfAsync(trainee.Client)).BirthDate);

        // A client the house's owner invited is no trainee: their date is emptied by SQL and by their own intake alike.
        using var invited = CreateClient();
        invited.DefaultRequestHeaders.Add("X-Test-Remote-Ip", "198.51.100.92");
        var invitedId = await R31InviteAsync(house.Owner, invited, house.TenantId, "t1a-born-invited@example.test", "Rita", "Daher");
        await Phase6ExecuteAsync("""UPDATE clients."ClientProfiles" SET "BirthDate" = NULL WHERE "Id" = @id""", ("id", invitedId));
        var own = await T1aSelfAsync(invited);
        Assert.AreEqual((false, (DateOnly?)null), (own.SelfDirected, own.BirthDate));
        await AssertStatusAsync(await T1aSaveIntakeAsync(invited, selfUrl, new DateOnly(1995, 4, 2), own.Version), HttpStatusCode.OK);
        own = await T1aSelfAsync(invited);
        await AssertStatusAsync(await T1aSaveIntakeAsync(invited, selfUrl, null, own.Version), HttpStatusCode.OK);
        Assert.IsNull((await T1aSelfAsync(invited)).BirthDate);
    }

    [TestMethod]
    public async Task T1aWithTheAgeSettingEmptiedATraineesIntakeKeepsToTheLastAgeInForce()
    {
        // A house whose age was never filled: a client its owner invited saves a date that makes them 19, under the
        // platform's own 18 alone.
        using var house = await N9a1OpenHouseAsync("t1a-last-age", withCoach: true, minimumAge: null);
        var houseToday = N9a1HouseToday();
        using var invited = CreateClient();
        invited.DefaultRequestHeaders.Add("X-Test-Remote-Ip", "198.51.100.95");
        await R31InviteAsync(house.Owner, invited, house.TenantId, "t1a-last-age-invited@example.test", "Rita", "Daher");
        var own = await T1aSelfAsync(invited);
        await AssertStatusAsync(
            await N9a1SaveIntakeAsync(invited, "/api/client-profile/me/intake", houseToday.AddYears(-19), own.Version),
            HttpStatusCode.OK);

        // The admin fills the age with 21, a trainee joins, and the admin empties it again: sign-up is closed.
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, "21");
        using var trainee = await N9a1TraineeAsync(house.TenantId, "t1a-last-age-trainee@example.test", birthDate: "1991-08-23", address: "198.51.100.96");
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, null);
        using var visitor = CreateClient();
        Assert.AreEqual("Closed", (await N9a1StatusAsync(visitor)).Status);

        // A date that makes the trainee 19 is refused against the 21 last in force, not the platform's 18, on both routes.
        var self = await T1aSelfAsync(trainee.Client);
        foreach (var (caller, url, who) in new[]
        {
            (trainee.Client, "/api/client-profile/me/intake", "the trainee"),
            (house.Coach!, $"/api/clients/{trainee.ProfileId}/intake", "the house's Coach"),
        })
        {
            var young = await N9a1SaveIntakeAsync(caller, url, houseToday.AddYears(-19), self.Version);
            await AssertStatusAsync(young, HttpStatusCode.BadRequest);
            Assert.AreEqual(
                "This coaching space is open to people aged 21 or older.",
                (await RequiredJsonAsync<N9a1Problem>(young)).Errors["intake"].Single(),
                who);
        }

        var unchanged = await T1aSelfAsync(trainee.Client);
        Assert.AreEqual(((DateOnly?)new DateOnly(1991, 8, 23), self.Version), (unchanged.BirthDate, unchanged.Version));

        // 21 on the house's day is taken.
        await AssertStatusAsync(
            await N9a1SaveIntakeAsync(trainee.Client, "/api/client-profile/me/intake", houseToday.AddYears(-21), self.Version),
            HttpStatusCode.OK);
        self = await T1aSelfAsync(trainee.Client);
        Assert.AreEqual((DateOnly?)houseToday.AddYears(-21), self.BirthDate);

        // Filled with 24 and emptied once more: the last value in force is now 24.
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, "24");
        await N9a1SettingAsync(house.Admin, N9a1AgeSetting, null);
        var under = await N9a1SaveIntakeAsync(trainee.Client, "/api/client-profile/me/intake", houseToday.AddYears(-22), self.Version);
        await AssertStatusAsync(under, HttpStatusCode.BadRequest);
        Assert.AreEqual(
            "This coaching space is open to people aged 24 or older.",
            (await RequiredJsonAsync<N9a1Problem>(under)).Errors["intake"].Single());

        // The invited client is held to no house age, then or now.
        own = await T1aSelfAsync(invited);
        await AssertStatusAsync(
            await N9a1SaveIntakeAsync(invited, "/api/client-profile/me/intake", houseToday.AddYears(-19).AddDays(-1), own.Version),
            HttpStatusCode.OK);
    }

    // ---------- helpers ----------

    /// <summary>A browser of its own, from an address of its own, so a test with many people stays inside the limits.</summary>
    private HttpClient T1aClient(string address)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-Remote-Ip", address);
        return client;
    }

    /// <summary>A new person's form, taken; returns the link the confirmation email carries.</summary>
    private async Task<string> T1aFormAsync(HttpClient client, string email, string firstName, string lastName, string birthDate)
    {
        var response = await N9a1SignUpAsync(client, email, firstName, lastName, birthDate);
        await AssertStatusAsync(response, HttpStatusCode.Accepted);
        return (await RequiredJsonAsync<N9a1Answer>(response)).DevelopmentConfirmationUrl!;
    }

    /// <summary>
    /// The one tap a signed-in person whose sign-up waits sends: their email and the form's stamp, no name and no date.
    /// Five seconds on the clock first, as a person takes.
    /// </summary>
    private async Task<HttpResponseMessage> T1aJoinWithNothingTypedAsync(HttpClient client, string email, string? formStamp = null)
    {
        var stamp = formStamp ?? (await N9a1StatusAsync(client)).FormStamp;
        RequiredTestClock.Advance(TimeSpan.FromSeconds(5));
        return await N9a1PostAsync(client, new { email, formStamp = stamp });
    }

    /// <summary>
    /// A person whose sign-up waits: the form, somebody else taking the week's one place, and the email confirmed into
    /// the full week. The house's owner then invites them, and they accept signed in to the account the form made.
    /// Returns their browser (the caller disposes it), the confirmation link, the waiting row and the invitation's profile.
    /// </summary>
    private async Task<(HttpClient Person, string Link, N9a1SignUpRow Row, Guid InvitedProfileId)> T1aWaitingThenInvitedAsync(
        N9a1House house,
        string email,
        string address,
        string firstAddress)
    {
        var person = T1aClient(address);
        var link = await T1aFormAsync(person, email, "Ghada", "Moawad", "1993-03-03");
        using var first = await N9a1TraineeAsync(house.TenantId, $"first-{email}", address: firstAddress);
        RequiredTestClock.Advance(TimeSpan.FromMinutes(10));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        var row = (await N9a1PersonAsync(email)).SignUps.Single();
        Assert.IsNull(row.ConfirmedAtUtc, "The week is full: the sign-up waits.");
        await N9a1SignInAsync(person, email);
        var invitedProfile = await InviteAndAcceptAsync(house.Owner, person, email, newAccount: false);
        var joined = await N9a1PersonAsync(email);
        Assert.AreEqual((house.TenantId, "Client", "Active"), joined.Memberships.Single());
        Assert.AreEqual(row, joined.SignUps.Single(), "Joining by invitation leaves the sign-up waiting.");
        return (person, link, row, invitedProfile);
    }

    /// <summary>The Worker's admission, from a scope of its own on the test host.</summary>
    private async Task<TraineeAdmissionResult> T1aAdmitAsync()
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ITraineeAdmission>().RunAsync(CancellationToken.None);
    }

    /// <summary>
    /// The person is a trainee of the house through the sign-up that waited: one active Client membership, one
    /// self-directed profile with the name and date the sign-up held, the first entry of its coach history naming the
    /// house's Coach, and Free started from the house's day. Returns the profile.
    /// </summary>
    private async Task<Guid> T1aAssertJoinedAsync(N9a1House house, string email, Guid signUpId, (string First, string Last, DateOnly Born) typed)
    {
        var joined = await N9a1PersonAsync(email);
        Assert.AreEqual((house.TenantId, "Client", "Active"), joined.Memberships.Single(), email);
        var profile = joined.Profiles.Single();
        Assert.AreEqual(
            (house.TenantId, true, (DateTimeOffset?)null, house.CoachUserId),
            (profile.TenantId, profile.IsSelfDirected, profile.ReleasedAtUtc, profile.AssignedCoachUserId),
            email);
        Assert.AreEqual((typed.First, typed.Last, email, (DateOnly?)typed.Born), (profile.FirstName, profile.LastName, profile.Email, profile.BirthDate), email);
        Assert.AreEqual((profile.Id, 1, house.CoachUserId, (Guid?)null, "SignUp"), joined.Assignments.Single(), email);
        Assert.AreEqual((profile.Id, "SignUp"), joined.Changes.Single(), email);
        var signUp = joined.SignUps.Single();
        Assert.AreEqual((signUpId, (Guid?)profile.Id), (signUp.Id, signUp.ClientProfileId), email);
        Assert.IsNotNull(signUp.ConfirmedAtUtc, email);
        Assert.AreEqual(((string?)null, (string?)null, (DateOnly?)null), (signUp.FirstName, signUp.LastName, signUp.BirthDate), email);
        var free = (await N9b1FRowsAsync(profile.Id)).Single();
        Assert.AreEqual(
            ("Free", (HouseTier?)HouseTier.Free, EnrollmentStatus.Active, N9a1HouseToday(), HouseFreePlanRule.StartCommandId(profile.Id)),
            (free.ProductName, free.Tier, free.Status, free.StartDate, free.AssignmentCommandId),
            email);
        return profile.Id;
    }

    /// <summary>The three moments a sign-up row keeps: the form, the email proven, and the place given.</summary>
    private async Task<T1aMoments> T1aMomentsAsync(Guid signUpId)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var row = await context.TraineeSignUps.IgnoreQueryFilters().AsNoTracking().SingleAsync(item => item.Id == signUpId);
        return new T1aMoments(row.RequestedAtUtc, row.EmailConfirmedAtUtc, row.ConfirmedAtUtc);
    }

    /// <summary>The "a place opened" emails asked for about one sign-up, as the notice table holds them.</summary>
    private Task<long> T1aPlacesOpenedAsync(Guid signUpId) => Phase6CountAsync(
        RequiredDatabaseConnection,
        """SELECT count(*) FROM tenancy."NoticeMailRequests" WHERE "Kind" = 'PlaceOpened' AND "SubjectId" = @id""",
        signUpId);

    private Task<long> T1aAllPlacesOpenedAsync() =>
        T1aScalarAsync<long>("""SELECT count(*) FROM tenancy."NoticeMailRequests" WHERE "Kind" = 'PlaceOpened'""");

    private Task<string> T1aNoticeStatusAsync(Guid signUpId) => T1aScalarAsync<string>(
        """SELECT "Status" FROM tenancy."NoticeMailRequests" WHERE "Kind" = 'PlaceOpened' AND "SubjectId" = @id""",
        ("id", signUpId));

    private async Task<T> T1aScalarAsync<T>(string sql, params (string Name, object Value)[] parameters)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        foreach (var (name, value) in parameters)
        {
            command.Parameters.AddWithValue(name, value);
        }

        return (T)(await command.ExecuteScalarAsync() ?? throw new AssertFailedException($"Nothing answered: {sql}"));
    }

    /// <summary>The status read as the page gets it, every property as sent.</summary>
    private static async Task<JsonElement> T1aStatusJsonAsync(HttpClient client)
    {
        var response = await client.GetAsync(N9a1SignUpUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        Assert.IsTrue(response.Headers.CacheControl is { NoStore: true }, "The sign-up status must never be cached.");
        return await RequiredJsonAsync<JsonElement>(response);
    }

    /// <summary>The names of the properties a read gives a value, in order.</summary>
    private static string[] T1aFilledFields(JsonElement read) =>
        [.. read.EnumerateObject()
            .Where(item => item.Value.ValueKind != JsonValueKind.Null)
            .Select(item => item.Name)
            .Order(StringComparer.Ordinal)];

    private static async Task<N9a1Self> T1aSelfAsync(HttpClient client) =>
        await RequiredJsonAsync<N9a1Self>(await client.GetAsync("/api/client-profile/me"));

    /// <summary>The intake with its names, as a form sends it, and a date of birth or none.</summary>
    private static async Task<HttpResponseMessage> T1aSaveIntakeAsync(HttpClient caller, string url, DateOnly? birthDate, uint version)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PutAsJsonAsync(url, new
        {
            firstName = "Dalia",
            lastName = "Mansour",
            birthDate = birthDate is { } day ? N9a1Day(day) : null,
            version,
        });
    }

    /// <summary>No email, name or date of birth of the people a test made reached a log line.</summary>
    private void T1aAssertLogNamesNobody(params string[] secrets)
    {
        var log = RequiredEveryLogLine.Text;
        foreach (var secret in secrets)
        {
            Assert.DoesNotContain(secret, log, StringComparison.OrdinalIgnoreCase, $"The log holds '{secret}'.");
        }
    }

    private sealed record T1aMoments(DateTimeOffset RequestedAtUtc, DateTimeOffset? EmailConfirmedAtUtc, DateTimeOffset? ConfirmedAtUtc);

    private sealed record T1aEmailAction(string Message, string? DevelopmentActionUrl, bool EmailAvailable);
}
