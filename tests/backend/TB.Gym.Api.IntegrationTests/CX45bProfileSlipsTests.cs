using System.Net;
using System.Net.Http.Json;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX45b1 (CLI-006, CLI-024, the lead's call L37): a new or changed phone on a client's intake
/// or on Invite a client holds 7 to 15 digits, with a "+" in front if one likes and spaces, dashes, dots and brackets
/// between groups. It is stored as typed. A stored phone that breaks the rule (as an invitation made before it leaves
/// one) stays until someone edits it and never stops a save of another answer. The house's age refusal on a profile
/// reads "TB Gym is open to people aged {N} or older.". Every name, address and number here is the tests' own.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX45bPhoneWords =
        "Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.";

    private const string CX45bOwnIntakeUrl = "/api/client-profile/me/intake";

    private const string CX45bOwnCompleteUrl = "/api/client-profile/me/complete-onboarding";

    private static readonly string[] CX45bIntakeField = ["intake"];

    private static readonly string[] CX45bOnboardingField = ["onboarding"];

    private static readonly string[] CX45bPhoneField = ["phoneNumber"];

    private static string CX45bStaffIntakeUrl(Guid clientId) => $"/api/clients/{clientId}/intake";

    private static string CX45bStaffCompleteUrl(Guid clientId) => $"/api/clients/{clientId}/complete-onboarding";

    [TestMethod]
    public async Task CX45bANewOrChangedPhoneKeepsToTheRuleAndAStoredOneStaysUntilEdited()
    {
        var today = R61aStartAtMidday();
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx45b-phone-owner@example.test", "Karim Haddad", "CX45b Phone");
        using var maya = CreateClient();
        var mayaId = await R31InviteAsync(owner, maya, tenant, "cx45b-phone-maya@example.test", "Maya", "Fakhoury");
        var before = await CX45bOwnAsync(maya);
        var changesBefore = await CX45bChangesAsync(mayaId);
        Assert.AreEqual("+96170000000", before.PhoneNumber);

        // The client's own intake with words for a phone: the route's 400 in the rule's words, and nothing changes.
        var refused = await CX45bSaveAsync(maya, CX45bOwnIntakeUrl, CX45bIntake("call me maybe", "Run a 10k", before.Version));
        await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
        var problem = await RequiredJsonAsync<CX45bProblem>(refused);
        CollectionAssert.AreEqual(CX45bIntakeField, problem.Errors.Keys.ToArray());
        Assert.AreEqual(CX45bPhoneWords, problem.Errors["intake"].Single());
        Assert.AreEqual(before, await CX45bOwnAsync(maya));
        Assert.AreEqual(changesBefore, await CX45bChangesAsync(mayaId));

        // A phone number, typed with spaces: kept as typed.
        await AssertStatusAsync(
            await CX45bSaveAsync(maya, CX45bOwnIntakeUrl, CX45bIntake(" +961 70 123 456 ", "Run a 10k", before.Version)),
            HttpStatusCode.OK);
        var saved = await CX45bOwnAsync(maya);
        Assert.AreEqual(("+961 70 123 456", "Run a 10k"), (saved.PhoneNumber, saved.Goals));

        // A phone an invitation made before the rule left on the row stays while another answer changes, through the
        // client's route and the staff's.
        await Phase6ExecuteAsync(
            """UPDATE clients."ClientProfiles" SET "PhoneNumber" = 'call me maybe' WHERE "Id" = @id""",
            ("id", mayaId));
        var stored = await CX45bOwnAsync(maya);
        await AssertStatusAsync(
            await CX45bSaveAsync(maya, CX45bOwnIntakeUrl, CX45bIntake("call me maybe", "Run a half marathon", stored.Version)),
            HttpStatusCode.OK);
        var kept = await CX45bOwnAsync(maya);
        Assert.AreEqual(("call me maybe", "Run a half marathon"), (kept.PhoneNumber, kept.Goals));

        await AssertStatusAsync(
            await CX45bSaveAsync(owner, CX45bStaffIntakeUrl(mayaId), CX45bIntake("call me maybe", "Squat her body weight", kept.Version)),
            HttpStatusCode.OK);
        var keptByStaff = await CX45bOwnAsync(maya);
        Assert.AreEqual(("call me maybe", "Squat her body weight"), (keptByStaff.PhoneNumber, keptByStaff.Goals));

        // The staff changing it to another phone that breaks the rule: 400 on the intake, and on finishing the set-up
        // 400 on onboarding. The profile is not set up yet and has no weigh-in, so the finish weighs the phone.
        var byStaff = await CX45bSaveAsync(owner, CX45bStaffIntakeUrl(mayaId), CX45bIntake("call me tomorrow", "Squat her body weight", keptByStaff.Version));
        await AssertStatusAsync(byStaff, HttpStatusCode.BadRequest);
        var staffProblem = await RequiredJsonAsync<CX45bProblem>(byStaff);
        CollectionAssert.AreEqual(CX45bIntakeField, staffProblem.Errors.Keys.ToArray());
        Assert.AreEqual(CX45bPhoneWords, staffProblem.Errors["intake"].Single());

        var finish = await CX45bSaveAsync(
            owner, CX45bStaffCompleteUrl(mayaId), CX45bOnboarding("70-12", keptByStaff.Version, today), post: true);
        await AssertStatusAsync(finish, HttpStatusCode.BadRequest);
        var finishProblem = await RequiredJsonAsync<CX45bProblem>(finish);
        CollectionAssert.AreEqual(CX45bOnboardingField, finishProblem.Errors.Keys.ToArray());
        Assert.AreEqual(CX45bPhoneWords, finishProblem.Errors["onboarding"].Single());

        // The client's own finish, the same; then with the stored phone sent again it finishes, the phone kept.
        var ownFinish = await CX45bSaveAsync(maya, CX45bOwnCompleteUrl, CX45bOnboarding("70-12", keptByStaff.Version, today), post: true);
        await AssertStatusAsync(ownFinish, HttpStatusCode.BadRequest);
        Assert.AreEqual(CX45bPhoneWords, (await RequiredJsonAsync<CX45bProblem>(ownFinish)).Errors["onboarding"].Single());
        Assert.AreEqual(keptByStaff, await CX45bOwnAsync(maya));

        await AssertStatusAsync(
            await CX45bSaveAsync(maya, CX45bOwnCompleteUrl, CX45bOnboarding("call me maybe", keptByStaff.Version, today), post: true),
            HttpStatusCode.OK);
        Assert.AreEqual("call me maybe", (await CX45bOwnAsync(maya)).PhoneNumber);

        // Emptied: it goes.
        var finished = await CX45bOwnAsync(maya);
        await AssertStatusAsync(
            await CX45bSaveAsync(maya, CX45bOwnIntakeUrl, CX45bIntake(null, "Build strength", finished.Version, complete: true)),
            HttpStatusCode.OK);
        Assert.IsNull((await CX45bOwnAsync(maya)).PhoneNumber);
    }

    [TestMethod]
    public async Task CX45bInviteAClientRefusesAPhoneThatBreaksTheRuleBeforeAnythingIsStoredOrMailed()
    {
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx45b-invite-owner@example.test", "Karim Haddad", "CX45b Invite");

        await RefreshCsrfAsync(owner);
        var refused = await owner.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-invite-rana@example.test", "call me maybe"));
        await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
        var problem = await RequiredJsonAsync<CX45bProblem>(refused);
        CollectionAssert.AreEqual(CX45bPhoneField, problem.Errors.Keys.ToArray());
        Assert.AreEqual(CX45bPhoneWords, problem.Errors["phoneNumber"].Single());
        Assert.AreEqual(0L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM invitations."ClientInvitations" WHERE "TenantId" = @id""",
            tenant));
        Assert.AreEqual(0L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM invitations."ActionMailRequests" WHERE "TenantId" = @id""",
            tenant));

        // Sixteen digits, then a good phone: the invitation is made, the phone kept as typed.
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-invite-rana@example.test", "+961 70 123 456 789 01")),
            HttpStatusCode.BadRequest);
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-invite-rana@example.test", " (01) 234-567 ")),
            HttpStatusCode.Created);
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM invitations."ClientInvitations" WHERE "TenantId" = @id AND "PhoneNumber" = '(01) 234-567'""",
            tenant));

        // An invitation made before the rule keeps its phone, and so does the profile its acceptance makes.
        await RefreshCsrfAsync(owner);
        var older = await owner.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-invite-sami@example.test", "+96170000001"));
        await AssertStatusAsync(older, HttpStatusCode.Created);
        var olderInvitation = await RequiredJsonAsync<Invitation>(older);
        await Phase6ExecuteAsync(
            """UPDATE invitations."ClientInvitations" SET "PhoneNumber" = 'ask at the desk' WHERE "TenantId" = @tenant AND "Email" = 'cx45b-invite-sami@example.test'""",
            ("tenant", tenant));
        using var sami = CreateClient();
        await RefreshCsrfAsync(sami);
        await AssertStatusAsync(
            await sami.PostAsJsonAsync("/api/invitations/accept", new
            {
                token = QueryValue(olderInvitation.DevelopmentActionUrl!, "token"),
                displayName = "Sami Nassar",
                password = Password,
            }),
            HttpStatusCode.OK);
        SetTenant(sami, tenant);
        Assert.AreEqual("ask at the desk", (await CX45bOwnAsync(sami)).PhoneNumber);
    }

    [TestMethod]
    public async Task CX45bTheIntakeAndInvitationRoutesStayClosedToWhoeverMayNotWriteThem()
    {
        var today = R61aStartAtMidday();
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx45b-door-owner@example.test", "Karim Haddad", "CX45b Door");
        using var lina = CreateClient();
        await JoinAsCoachAsync(owner, lina, "cx45b-door-lina@example.test", "Lina Saad");
        using var maya = CreateClient();
        var mayaId = await R31InviteAsync(owner, maya, tenant, "cx45b-door-maya@example.test", "Maya", "Fakhoury");
        using var rami = CreateClient();
        var ramiId = await R31InviteAsync(lina, rami, tenant, "cx45b-door-rami@example.test", "Rami", "Saliba");
        var version = (await CX45bOwnAsync(maya)).Version;
        var good = CX45bIntake("+961 70 123 456", "Run a 10k", version);
        var bad = CX45bIntake("call me maybe", "Run a 10k", version);

        // Signed out: 401 on every route.
        using var anonymous = CreateClient();
        await AssertStatusAsync(await anonymous.PutAsJsonAsync(CX45bOwnIntakeUrl, good), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await anonymous.PostAsJsonAsync(CX45bOwnCompleteUrl, CX45bOnboarding("+961 70 123 456", version, today)), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await anonymous.PutAsJsonAsync(CX45bStaffIntakeUrl(mayaId), good), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await anonymous.PostAsJsonAsync(CX45bStaffCompleteUrl(mayaId), CX45bOnboarding("+961 70 123 456", version, today)), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await anonymous.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-door-anon@example.test", "70123456")), HttpStatusCode.Unauthorized);

        // A client on the staff's routes and on invitations: 403.
        await AssertStatusAsync(await CX45bSaveAsync(maya, CX45bStaffIntakeUrl(mayaId), good), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX45bSaveAsync(maya, CX45bStaffCompleteUrl(mayaId), CX45bOnboarding("+961 70 123 456", version, today), post: true), HttpStatusCode.Forbidden);
        await RefreshCsrfAsync(maya);
        await AssertStatusAsync(
            await maya.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-door-friend@example.test", "70123456")),
            HttpStatusCode.Forbidden);

        // Another workspace's coach: the client is unknown in their own space, and they are no member of this one.
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "cx45b-door-stranger@example.test", "Other Owner", "CX45b Elsewhere");
        await AssertStatusAsync(await CX45bSaveAsync(stranger, CX45bStaffIntakeUrl(mayaId), good), HttpStatusCode.NotFound);
        SetTenant(stranger, tenant);
        await AssertStatusAsync(await CX45bSaveAsync(stranger, CX45bStaffIntakeUrl(mayaId), good), HttpStatusCode.Forbidden);
        await RefreshCsrfAsync(stranger);
        await AssertStatusAsync(
            await stranger.PostAsJsonAsync("/api/invitations", CX45bInvitation("cx45b-door-other@example.test", "70123456")),
            HttpStatusCode.Forbidden);

        // A Coach on another Coach's client (ADR 0026): 404, whatever the phone.
        await AssertStatusAsync(await CX45bSaveAsync(lina, CX45bStaffIntakeUrl(mayaId), bad), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX45bSaveAsync(lina, CX45bStaffCompleteUrl(mayaId), CX45bOnboarding("call me maybe", version, today), post: true), HttpStatusCode.NotFound);
        Assert.AreEqual(("+96170000000", version), ((await CX45bOwnAsync(maya)).PhoneNumber, (await CX45bOwnAsync(maya)).Version));

        // Released (ADR 0027): the Owner's own client answers 409 client_released on the staff's route, from the
        // tenant handler, before the phone is weighed; so does Lina's client, released by the Owner, whose whole record
        // the Owner keeps to read since the review fix plan's F10.
        await ReleaseAsync(owner, mayaId, "Moved to Dubai");
        await ReleaseAsync(owner, ramiId, "Stopped training");
        var released = await CX45bSaveAsync(owner, CX45bStaffIntakeUrl(mayaId), bad);
        await AssertStatusAsync(released, HttpStatusCode.Conflict);
        StringAssert.Contains(await released.Content.ReadAsStringAsync(), "client_released");
        var theirs = await CX45bSaveAsync(owner, CX45bStaffIntakeUrl(ramiId), bad);
        await AssertStatusAsync(theirs, HttpStatusCode.Conflict);
        StringAssert.Contains(await theirs.Content.ReadAsStringAsync(), "client_released");

        // Either client, at the workspace's door on their own route: 403.
        await AssertStatusAsync(await CX45bSaveAsync(maya, CX45bOwnIntakeUrl, bad), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX45bSaveAsync(rami, CX45bOwnIntakeUrl, bad), HttpStatusCode.Forbidden);
    }

    [TestMethod]
    public async Task CX45bAHouseTraineesYoungerDateOfBirthIsRefusedInTBGymsWords()
    {
        using var house = await N9a1OpenHouseAsync("cx45b-age", withCoach: true, minimumAge: "21");
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx45b-age-trainee@example.test");
        var self = await RequiredJsonAsync<N9a1Self>(await trainee.Client.GetAsync("/api/client-profile/me"));
        var twenty = N9a1HouseToday().AddYears(-20);

        var own = await N9a1SaveIntakeAsync(trainee.Client, CX45bOwnIntakeUrl, twenty, self.Version);
        await AssertStatusAsync(own, HttpStatusCode.BadRequest);
        Assert.AreEqual("TB Gym is open to people aged 21 or older.", (await RequiredJsonAsync<N9a1Problem>(own)).Errors["intake"].Single());

        var byStaff = await N9a1SaveIntakeAsync(house.Coach!, CX45bStaffIntakeUrl(trainee.ProfileId), twenty, self.Version);
        await AssertStatusAsync(byStaff, HttpStatusCode.BadRequest);
        Assert.AreEqual("TB Gym is open to people aged 21 or older.", (await RequiredJsonAsync<N9a1Problem>(byStaff)).Errors["intake"].Single());

        // A new phone that breaks the rule is refused for a trainee as for any client.
        var phone = await CX45bSaveAsync(trainee.Client, CX45bOwnIntakeUrl, CX45bIntake("call me maybe", "Run a 10k", self.Version));
        await AssertStatusAsync(phone, HttpStatusCode.BadRequest);
        Assert.AreEqual(CX45bPhoneWords, (await RequiredJsonAsync<CX45bProblem>(phone)).Errors["intake"].Single());
    }

    private static async Task<CX45bOwn> CX45bOwnAsync(HttpClient client) =>
        await RequiredJsonAsync<CX45bOwn>(await client.GetAsync("/api/client-profile/me"));

    private async Task<long> CX45bChangesAsync(Guid clientId) =>
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM clients."ClientProfileChanges" WHERE "ClientProfileId" = @id""",
            clientId);

    private static async Task<HttpResponseMessage> CX45bSaveAsync(HttpClient caller, string url, object body, bool post = false)
    {
        await RefreshCsrfAsync(caller);
        return post ? await caller.PostAsJsonAsync(url, body) : await caller.PutAsJsonAsync(url, body);
    }

    /// <summary>The intake with a phone and a goal; the rest as a profile not yet set up holds it.</summary>
    private static object CX45bIntake(string? phoneNumber, string goals, uint version, bool complete = false) => new
    {
        firstName = "Maya",
        lastName = "Fakhoury",
        phoneNumber,
        birthDate = "1995-04-02",
        heightValue = complete ? 168m : (decimal?)null,
        heightUnit = complete ? "Centimeter" : null,
        goals,
        version,
    };

    /// <summary>The set-up's last step, with a phone, as the client's form or the staff's sheet sends it.</summary>
    private static object CX45bOnboarding(string? phoneNumber, uint version, DateOnly today) => new
    {
        intake = new
        {
            firstName = "Maya",
            lastName = "Fakhoury",
            phoneNumber,
            birthDate = "1995-04-02",
            heightValue = 168m,
            heightUnit = "Centimeter",
            goals = "Build strength",
            version,
        },
        initialBodyweightValue = 64.2m,
        initialBodyweightUnit = "Kilogram",
        measurementDate = today,
    };

    private static object CX45bInvitation(string email, string? phoneNumber) => new
    {
        email,
        firstName = "Rana",
        lastName = "Khalil",
        phoneNumber,
        birthDate = "1995-04-02",
    };

    private sealed record CX45bOwn(Guid Id, string? PhoneNumber, string? Goals, uint Version);

    private sealed record CX45bProblem(Dictionary<string, string[]> Errors);
}
