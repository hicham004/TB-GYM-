using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Progress;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX43a against PostgreSQL (PRG-017, ADR 0044; the owner's Q9 (a) of 2 Dec 2026). Until the
/// platform admin publishes a body-data consent, a trainee's weigh-ins, measurements, photos and set-up start are kept as
/// before. Once one is in force, each new one is refused 409 <c>body_data_consent_required</c> and nothing is stored
/// (no row, no media, nothing counted) until the trainee's own account accepts the version in force, once per person or
/// in the house; the staff's entries for the trainee too, in words of their own. A replaced version asks again, a
/// withdrawn one asks nothing, and corrections, date moves, a start's correction and a photo's removal never ask. A
/// coach's client and a client the house invited are never asked, and only the house's clients may accept it. Every
/// document's words here are a test's placeholder, not legal wording; every name, address and figure is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX43ReadUrl = "/api/progress/me/body-data-consent";

    private const string CX43Code = "body_data_consent_required";

    private const string CX43TraineeSentence =
        "TB Gym keeps weigh-ins, measurements and photos only after you say yes. Add one on Progress to be asked.";

    private const string CX43StaffSentence =
        "This trainee hasn’t said yes yet to TB Gym keeping their weigh-ins, measurements and photos. They are asked at their first one.";

    private const string CX43Text = "Section 1\n\nPlaceholder body-data text written for a test, not legal wording.";

    private const string CX43Kind = "BodyDataConsent";

    // Figures no other test types, so a log line or a body holding one can only have come from here.
    private const decimal CX43Weight = 83.417m;

    private const decimal CX43Waist = 91.37m;

    [TestMethod]
    public async Task CX43NothingPublishedKeepsATraineesBodyDataAsBefore()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-none", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-none-maya@example.test", "Maya", "Rahman");

        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(trainee.Client));
        await AssertStatusAsync(await CX43SetUpAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43MeasureAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43PhotoAsync(trainee.Client, today), HttpStatusCode.OK);
        Assert.AreEqual((2, 1, 1, 1, 1), await CX43KeptAsync(trainee.ProfileId));
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(trainee.Client));
        Assert.DoesNotContain(CX43Code, RequiredEveryLogLine.Text);
    }

    [TestMethod]
    public async Task CX43APublishedConsentRefusesEveryNewEntryUntilTheTraineeSaysYesOnce()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-yes", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-yes-maya@example.test", "Maya", "Rahman");
        var published = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "2026-12", null, content: CX43Text);

        var due = await CX43ReadAsync(trainee.Client);
        Assert.AreEqual(
            new BodyDataConsentView(
                true,
                new BodyDataConsentDocumentView(
                    published.Id,
                    "2026-12",
                    "Placeholder sentence to tick.",
                    $"/legal/{published.Id:D}",
                    false)),
            due);

        // Each of the four is refused after its own checks, in the trainee's words, and nothing of it is kept.
        var setUpBefore = await CX43OnboardingAsync(trainee.Client);
        Assert.AreNotEqual("Completed", setUpBefore);
        RequiredTodayQueryCounter.Reset();
        await CX43AssertRefusedAsync(await CX43WeighAsync(trainee.Client, today), CX43TraineeSentence);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged("body-data-consent").Commands, "One tagged query asks.");
        await CX43AssertRefusedAsync(await CX43MeasureAsync(trainee.Client, today), CX43TraineeSentence);
        await CX43AssertRefusedAsync(await CX43PhotoAsync(trainee.Client, today), CX43TraineeSentence);
        await CX43AssertRefusedAsync(await CX43SetUpAsync(trainee.Client, today), CX43TraineeSentence);
        Assert.AreEqual((0, 0, 0, 0, 0), await CX43KeptAsync(trainee.ProfileId));
        Assert.AreEqual(0, await CX43ProgressMediaAsync(house.TenantId), "No photo's bytes reached the media store.");
        Assert.AreEqual(setUpBefore, await CX43OnboardingAsync(trainee.Client), "The set-up stays unfinished.");

        // A day in the future and a value out of range are refused for themselves first: no yes is asked for them.
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today.AddDays(1)), HttpStatusCode.BadRequest);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today, 2m), HttpStatusCode.BadRequest);

        // The trainee says yes: one acceptance, whatever is sent again, also two at once.
        var accepted = await CX43AcceptAsync(trainee.Client, published.Id, null);
        await AssertStatusAsync(accepted, HttpStatusCode.OK);
        var first = await RequiredJsonAsync<CX43Acceptance>(accepted);
        Assert.AreEqual((published.Id, "Platform", (Guid?)null), (first.DocumentVersionId, first.Context, first.TenantId));
        Assert.AreEqual(first.Id, (await RequiredJsonAsync<CX43Acceptance>(await CX43AcceptAsync(trainee.Client, published.Id, null))).Id);
        await RefreshCsrfAsync(trainee.Client);
        var both = await Task.WhenAll(
            trainee.Client.PostAsJsonAsync("/api/legal/consents", new { documentVersionId = published.Id, tenantId = (Guid?)null }),
            trainee.Client.PostAsJsonAsync("/api/legal/consents", new { documentVersionId = published.Id, tenantId = (Guid?)null }));
        foreach (var response in both)
        {
            await AssertStatusAsync(response, HttpStatusCode.OK);
            Assert.AreEqual(first.Id, (await RequiredJsonAsync<CX43Acceptance>(response)).Id);
        }

        Assert.AreEqual(1, (await A16aAcceptancesAsync("cx43-yes-maya@example.test")).Count(item => item.DocumentVersionId == published.Id));
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(trainee.Client));

        // Now everything is kept, the set-up's first weigh-in and start included.
        await AssertStatusAsync(await CX43SetUpAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43MeasureAsync(trainee.Client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43PhotoAsync(trainee.Client, today), HttpStatusCode.OK);
        Assert.AreEqual((2, 1, 1, 1, 1), await CX43KeptAsync(trainee.ProfileId));
        Assert.AreEqual("Completed", await CX43OnboardingAsync(trainee.Client));

        // The refusals were logged by the profile's id and the code alone, never a value typed.
        var refusals = RequiredEveryLogLine.Text.Split(Environment.NewLine).Where(line => line.Contains(CX43Code, StringComparison.Ordinal)).ToArray();
        Assert.HasCount(4, refusals);
        foreach (var line in refusals)
        {
            Assert.AreEqual(
                $"Body data for client profile {trainee.ProfileId} was refused until the trainee's yes: {CX43Code}.",
                line);
        }
    }

    [TestMethod]
    public async Task CX43AMaxTraineeIsAskedTooAtAWeighInAndAtTheirSetUp()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx43-max");
        using var trainee = await N9a1TraineeAsync(space.House.TenantId, "cx43-max-mira@example.test", "Mira", "Saab", address: "198.51.100.43");
        await N9c5OnMaxAsync(space, trainee);
        var published = await A16aPublishAsync(space.House.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);

        Assert.IsTrue((await CX43ReadAsync(trainee.Client)).Due);
        await CX43AssertRefusedAsync(await CX43WeighAsync(trainee.Client, today), CX43TraineeSentence);
        await CX43AssertRefusedAsync(await CX43SetUpAsync(trainee.Client, today), CX43TraineeSentence);
        Assert.AreEqual((0, 0, 0, 0, 0), await CX43KeptAsync(trainee.ProfileId));

        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, published.Id, null), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43SetUpAsync(trainee.Client, today), HttpStatusCode.OK);
        Assert.AreEqual((1, 1, 0, 0, 0), await CX43KeptAsync(trainee.ProfileId));
    }

    [TestMethod]
    public async Task CX43AReplacedVersionIsAskedAgainAndAWithdrawnOneAsksNothing()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-again", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-again-maya@example.test", "Maya", "Rahman");
        var first = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, first.Id, null), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today.AddDays(-2)), HttpStatusCode.OK);

        // A new version: the yes to the old words no longer counts.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var second = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "2", first.Id, content: CX43Text + "\n\nSection 2.");
        var due = await CX43ReadAsync(trainee.Client);
        Assert.AreEqual((true, second.Id, "2"), (due.Due, due.Document!.DocumentVersionId, due.Document.Version));
        await CX43AssertRefusedAsync(await CX43WeighAsync(trainee.Client, today.AddDays(-1)), CX43TraineeSentence);
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, first.Id, null), HttpStatusCode.NotFound);

        // Withdrawn with nothing in its place: nothing is asked, and the next entry is kept.
        await RefreshCsrfAsync(house.Admin);
        await AssertStatusAsync(await house.Admin.PostAsync($"{A16aAdminUrl}/{second.Id}/withdraw", null), HttpStatusCode.OK);
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(trainee.Client));
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today.AddDays(-1)), HttpStatusCode.OK);
        Assert.AreEqual(2, (await CX43KeptAsync(trainee.ProfileId)).WeighIns);
    }

    [TestMethod]
    public async Task CX43TheStaffAreRefusedATraineesNewBodyDataUntilTheTraineeSaysYes()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-staff", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-staff-maya@example.test", "Maya", "Rahman");
        var published = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);
        var coach = house.Coach!;
        var staffUrl = $"/api/progress/clients/{trainee.ProfileId}";

        await CX43AssertRefusedAsync(await CX43WeighAsync(coach, today, url: staffUrl), CX43StaffSentence);
        await CX43AssertRefusedAsync(await CX43MeasureAsync(coach, today, url: staffUrl), CX43StaffSentence);
        await CX43AssertRefusedAsync(await CX43PhotoAsync(coach, today, url: staffUrl), CX43StaffSentence);
        await CX43AssertRefusedAsync(await CX43StaffSetUpAsync(coach, trainee.ProfileId, today), CX43StaffSentence);
        Assert.AreEqual((0, 0, 0, 0, 0), await CX43KeptAsync(trainee.ProfileId));
        Assert.AreEqual(0, await CX43ProgressMediaAsync(house.TenantId));

        // Staff never stand for the trainee: the document is not theirs to accept, and their entries stay refused.
        await AssertStatusAsync(await CX43AcceptAsync(coach, published.Id, null), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX43AcceptAsync(house.Owner, published.Id, null), HttpStatusCode.NotFound);
        await CX43AssertRefusedAsync(await CX43WeighAsync(coach, today, url: staffUrl), CX43StaffSentence);

        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, published.Id, null), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43StaffSetUpAsync(coach, trainee.ProfileId, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(coach, today, url: staffUrl), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43MeasureAsync(coach, today, url: staffUrl), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43PhotoAsync(coach, today, url: staffUrl), HttpStatusCode.OK);
        Assert.AreEqual((2, 1, 1, 1, 1), await CX43KeptAsync(trainee.ProfileId));
    }

    [TestMethod]
    public async Task CX43CorrectionsDateMovesAStartsCorrectionAndAPhotosRemovalNeverAsk()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-kept", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-kept-maya@example.test", "Maya", "Rahman");

        // Kept before any version was published.
        await AssertStatusAsync(await CX43SetUpAsync(trainee.Client, today), HttpStatusCode.OK);
        var weighIn = await ReadSlicePayloadAsync<BodyweightObservationView>(await CX43WeighAsync(trainee.Client, today));
        var waist = await ReadSlicePayloadAsync<BodyMeasurementView>(await CX43MeasureAsync(trainee.Client, today));
        var photo = await RequiredJsonAsync<Phase5B2Photo>(await CX43PhotoAsync(trainee.Client, today));
        await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);
        Assert.IsTrue((await CX43ReadAsync(trainee.Client)).Due);

        await RefreshCsrfAsync(trainee.Client);
        var corrected = await trainee.Client.PutAsJsonAsync(
            $"/api/progress/me/bodyweight/{weighIn.Id}",
            new { value = 82.9m, unit = "Kilogram", reason = "Typed wrong", version = weighIn.Version });
        await AssertStatusAsync(corrected, HttpStatusCode.OK);
        var moved = await trainee.Client.PostAsJsonAsync(
            $"/api/progress/me/bodyweight/{weighIn.Id}/replace-date",
            new { measurementDate = Iso(today.AddDays(-3)), reason = "Wrong day", version = (await ReadSlicePayloadAsync<BodyweightHistoryView>(corrected)).Current.Version });
        await AssertStatusAsync(moved, HttpStatusCode.OK);
        await AssertStatusAsync(
            await trainee.Client.PutAsJsonAsync(
                $"/api/progress/me/measurements/{waist.Id}",
                new { value = 90.1m, unit = "Centimetre", reason = "Typed wrong", version = waist.Version }),
            HttpStatusCode.OK);
        await AssertStatusAsync(
            await trainee.Client.PostAsJsonAsync(
                $"/api/progress/me/photos/{photo.Id}/remove",
                new { reason = "Blurry", version = photo.Version }),
            HttpStatusCode.OK);
        var start = await B6StartAsync(house.Coach!, trainee.ProfileId);
        await RefreshCsrfAsync(house.Coach!);
        await AssertStatusAsync(
            await house.Coach!.PutAsJsonAsync(
                B6StartUrl(trainee.ProfileId),
                B6Correction(63.8m, today.AddDays(-1), "Typed wrong", start.Current!.Version)),
            HttpStatusCode.OK);

        // A new entry still asks.
        await CX43AssertRefusedAsync(await CX43WeighAsync(trainee.Client, today), CX43TraineeSentence);
    }

    [TestMethod]
    public async Task CX43ACoachsClientAndAClientTheHouseInvitedAreNeverAsked()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-others", withCoach: true);
        var published = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);

        // A client the house's Owner invited is a coach's client: never asked.
        using var invited = CreateClient();
        var invitedId = await R31InviteAsync(house.Owner, invited, house.TenantId, "cx43-others-rana@example.test", "Rana", "Aoun");
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(invited));
        await AssertStatusAsync(await CX43WeighAsync(invited, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43MeasureAsync(invited, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(house.Owner, today.AddDays(-1), url: $"/api/progress/clients/{invitedId}"), HttpStatusCode.OK);
        Assert.AreEqual((2, 0, 1, 0, 0), await CX43KeptAsync(invitedId));

        // A coach's own client elsewhere: never asked, the gate sends no query, and the document does not exist for them.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx43-others-owner@example.test", "Hadi Nasr", "CX43 Other Gym");
        using var client = CreateClient();
        var clientId = await R31InviteAsync(owner, client, tenant, "cx43-others-jad@example.test", "Jad", "Karam");
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(client));
        await AssertStatusAsync(await CX43SetUpAsync(client, today), HttpStatusCode.OK);
        RequiredTodayQueryCounter.Reset();
        await AssertStatusAsync(await CX43WeighAsync(client, today), HttpStatusCode.OK);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged("body-data-consent").Commands, "Outside the house the gate asks nothing.");
        await AssertStatusAsync(await CX43PhotoAsync(client, today), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43AcceptAsync(client, published.Id, null), HttpStatusCode.NotFound);
        Assert.AreEqual((2, 1, 0, 1, 1), await CX43KeptAsync(clientId));
        Assert.IsEmpty((await A16aAcceptancesAsync("cx43-others-jad@example.test")).Where(item => item.DocumentVersionId == published.Id));
    }

    [TestMethod]
    public async Task CX43AVersionAskedInTheHouseAndOneAskedOncePerPersonBothWork()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-where", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-where-maya@example.test", "Maya", "Rahman");
        using var elsewhere = CreateClient();
        var otherSpace = await RegisterCoachAsync(elsewhere, "cx43-where-owner@example.test", "Hadi Nasr", "CX43 Where Gym");

        // Asked in each space: the acceptance must name the house, never another workspace.
        var inHouse = await A16aPublishAsync(house.Admin, CX43Kind, "Workspace", "1", null, content: CX43Text);
        var due = await CX43ReadAsync(trainee.Client);
        Assert.AreEqual((true, inHouse.Id, true), (due.Due, due.Document!.DocumentVersionId, due.Document.InTheHouse));
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, inHouse.Id, otherSpace), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, inHouse.Id, null), HttpStatusCode.NotFound);
        Assert.IsTrue((await CX43ReadAsync(trainee.Client)).Due);
        var accepted = await RequiredJsonAsync<CX43Acceptance>(await CX43AcceptAsync(trainee.Client, inHouse.Id, house.TenantId));
        Assert.AreEqual(("Workspace", (Guid?)house.TenantId), (accepted.Context, accepted.TenantId));
        Assert.AreEqual(new BodyDataConsentView(false), await CX43ReadAsync(trainee.Client));
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today.AddDays(-1)), HttpStatusCode.OK);

        // Moved to once per person: a new version, asked once more with no workspace named.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var once = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "2", inHouse.Id, content: CX43Text);
        due = await CX43ReadAsync(trainee.Client);
        Assert.AreEqual((true, once.Id, false), (due.Due, due.Document!.DocumentVersionId, due.Document.InTheHouse));
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, once.Id, house.TenantId), HttpStatusCode.BadRequest);
        await AssertStatusAsync(await CX43AcceptAsync(trainee.Client, once.Id, null), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today), HttpStatusCode.OK);
        Assert.AreEqual(2, (await CX43KeptAsync(trainee.ProfileId)).WeighIns);
    }

    [TestMethod]
    public async Task CX43TheReadIsTheTraineesOwnAndTheDoorRefusesEveryoneElse()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx43-door", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx43-door-maya@example.test", "Maya", "Rahman");
        await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);

        using var anonymous = CreateClient();
        await AssertStatusAsync(await anonymous.GetAsync(CX43ReadUrl), HttpStatusCode.Unauthorized);

        // A coach's client elsewhere naming the house, and the house's staff on a client's read.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx43-door-owner@example.test", "Hadi Nasr", "CX43 Door Gym");
        using var stranger = CreateClient();
        await R31InviteAsync(owner, stranger, tenant, "cx43-door-jad@example.test", "Jad", "Karam");
        SetTenant(stranger, house.TenantId);
        await AssertStatusAsync(await stranger.GetAsync(CX43ReadUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await house.Owner.GetAsync(CX43ReadUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await house.Coach!.GetAsync(CX43ReadUrl), HttpStatusCode.Forbidden);
        Assert.IsTrue((await CX43ReadAsync(trainee.Client)).Due);

        // A trainee who left is refused at the door, before any question of a yes.
        await N9a1LeaveAsync(trainee.Client, "Moving away");
        await AssertStatusAsync(await trainee.Client.GetAsync(CX43ReadUrl), HttpStatusCode.Forbidden);
        var refused = await CX43WeighAsync(trainee.Client, today);
        await AssertStatusAsync(refused, HttpStatusCode.Forbidden);
        Assert.DoesNotContain(CX43Code, await refused.Content.ReadAsStringAsync());
    }

    private static async Task<BodyDataConsentView> CX43ReadAsync(HttpClient client)
    {
        var response = await client.GetAsync(CX43ReadUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<BodyDataConsentView>(response);
    }

    private static async Task<HttpResponseMessage> CX43AcceptAsync(HttpClient person, Guid documentVersionId, Guid? tenantId)
    {
        await RefreshCsrfAsync(person);
        return await person.PostAsJsonAsync("/api/legal/consents", new { documentVersionId, tenantId });
    }

    /// <summary>A weigh-in on the person's own route, or on the staff's route for a client when <paramref name="url"/> names it.</summary>
    private static async Task<HttpResponseMessage> CX43WeighAsync(
        HttpClient caller,
        DateOnly day,
        decimal kilograms = CX43Weight,
        string url = "/api/progress/me")
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsJsonAsync(
            $"{url}/bodyweight",
            new { value = kilograms, unit = "Kilogram", measurementDate = Iso(day) });
    }

    private static async Task<HttpResponseMessage> CX43MeasureAsync(HttpClient caller, DateOnly day, string url = "/api/progress/me")
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsJsonAsync(
            $"{url}/measurements",
            new { measurementType = "Waist", value = CX43Waist, unit = "Centimetre", measurementDate = Iso(day) });
    }

    private static Task<HttpResponseMessage> CX43PhotoAsync(HttpClient caller, DateOnly day, string url = "/api/progress/me") =>
        PostProgressPhotoAsync(caller, $"{url}/photos?pose=Front&photoDate={Iso(day)}");

    /// <summary>"Where you start" on the person's own route: the first weigh-in, the day before <paramref name="today"/>.</summary>
    private static async Task<HttpResponseMessage> CX43SetUpAsync(HttpClient client, DateOnly today)
    {
        var self = await RequiredJsonAsync<A8OwnProfile>(await client.GetAsync("/api/client-profile/me"));
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            "/api/client-profile/me/complete-onboarding",
            B6Onboarding("Maya", self.Version, 64.2m, "Kilogram", today.AddDays(-1)));
    }

    /// <summary>The same step filled in by the house's staff for the trainee.</summary>
    private static async Task<HttpResponseMessage> CX43StaffSetUpAsync(HttpClient staff, Guid clientId, DateOnly today)
    {
        var profile = await RequiredJsonAsync<TeamClientDetails>(await staff.GetAsync($"/api/clients/{clientId}"));
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync(
            $"/api/clients/{clientId}/complete-onboarding",
            B6Onboarding("Maya", profile.Version, 64.2m, "Kilogram", today.AddDays(-1)));
    }

    /// <summary>
    /// The refusal: a conflict with the code and the sentence for whoever typed it (a problem's title on Progress's routes,
    /// a message on the set-up's), repeating no value that was sent.
    /// </summary>
    private static async Task CX43AssertRefusedAsync(HttpResponseMessage response, string sentence)
    {
        var body = await response.Content.ReadAsStringAsync();
        Assert.AreEqual(HttpStatusCode.Conflict, response.StatusCode, body);
        using var json = JsonDocument.Parse(body);
        var root = json.RootElement;
        var said = root.TryGetProperty("message", out var message) ? message.GetString() : root.GetProperty("title").GetString();
        Assert.AreEqual((CX43Code, sentence), (root.GetProperty("code").GetString(), said));
        foreach (var typed in new[] { "83.417", "91.37", "64.2" })
        {
            Assert.DoesNotContain(typed, body);
        }
    }

    /// <summary>What is kept of a profile's body data: weigh-ins, starts, measurements, photos and their uploads.</summary>
    private async Task<(int WeighIns, int Starts, int Measurements, int Photos, int Uploads)> CX43KeptAsync(Guid clientProfileId)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        return (
            await context.BodyweightObservations.IgnoreQueryFilters().CountAsync(item => item.ClientProfileId == clientProfileId),
            await context.StartingWeights.IgnoreQueryFilters().CountAsync(item => item.ClientProfileId == clientProfileId),
            await context.BodyMeasurements.IgnoreQueryFilters().CountAsync(item => item.ClientProfileId == clientProfileId),
            await context.ProgressPhotos.IgnoreQueryFilters().CountAsync(item => item.ClientProfileId == clientProfileId),
            await context.MediaIngestObjects.IgnoreQueryFilters().CountAsync(item => item.ClientProfileId == clientProfileId));
    }

    /// <summary>The progress photos' media assets in a workspace, whatever their state: what its allowance counts.</summary>
    private async Task<int> CX43ProgressMediaAsync(Guid tenantId)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        return await context.MediaAssets.IgnoreQueryFilters()
            .CountAsync(item => item.TenantId == tenantId && item.Purpose == MediaPurpose.ProgressPhoto);
    }

    private static async Task<string> CX43OnboardingAsync(HttpClient client) =>
        (await RequiredJsonAsync<JsonElement>(await client.GetAsync("/api/client-profile/me")))
            .GetProperty("onboardingStatus").GetString()!;

    private sealed record CX43Acceptance(Guid Id, Guid DocumentVersionId, string Context, Guid? TenantId);
}
