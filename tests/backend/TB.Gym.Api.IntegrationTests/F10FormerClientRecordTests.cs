using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F10, decision A (ADR 0027, C8): the Owner, a former client's keeper, reads their whole record,
/// read-only, whoever coached them when it ended; chats stay with their participants, a Coach never reads it, and the
/// house keeps the earlier rule. A returning client's record and the old one name each other, the ids for the Owner alone.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    // Pins decision A: every private read of a former client Lea coached opens to the owner, writes answer 409, Lea and
    // another workspace's owner get 404, Lea's thread stays hers, and a current or waiting client's side stays closed.
    [TestMethod]
    public async Task F10TheOwnerReadsAFormerClientsWholeRecordAnotherCoachHadAndNobodyElseDoes()
    {
        var today = R61aStartAtMidday();
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "f10-read-owner@example.test", "Karim Haddad", "F10 Read");
        using var lea = CreateClient();
        await JoinAsCoachAsync(owner, lea, "f10-read-lea@example.test", "Lea Khoury");
        using var omar = CreateClient();
        var omarId = await JoinAsCoachAsync(owner, omar, "f10-read-omar@example.test", "Omar Aziz");
        using var mayaClient = CreateClient();
        var maya = await N9d1aCoachedClientAsync(
            lea, mayaClient, tenant, "f10-read-maya@example.test", "Maya", "Rahman", await N9d1aFormAsync(lea), null, today);
        await GrantFreeFeaturesAsync(lea, maya.Id, "Messaging");
        var thread = await StartChatAsync(lea, maya.Id);
        await SendChatAsync(lea, thread, "How did the week go?");
        using var ramiClient = CreateClient();
        var ramiId = await R31InviteAsync(lea, ramiClient, tenant, "f10-read-rami@example.test", "Rami", "Saliba");
        using var nourClient = CreateClient();
        var nourId = await R31InviteAsync(omar, nourClient, tenant, "f10-read-nour@example.test", "Nour", "Fares");
        await N9d1bRemoveAsync(owner, omarId);

        await ReleaseAsync(owner, maya.Id, "Stopped training");

        // The owner, her keeper, reads every private area, the program and the workout with what they hold.
        foreach (var url in N9d1aPrivateReads(maya))
        {
            await N9d1aAssertReadAsync(owner, "the owner, her keeper", url, HttpStatusCode.OK);
        }

        var program = await ReadSliceAsync<CoachClientProgramView>(owner, $"/api/training/clients/{maya.Id}/program");
        Assert.AreEqual((true, true), (program.IsAllowed, program.Blocks.Any(block => block.Id == maya.Block.Id)), program.AccessReason);
        var workout = await ReadSliceAsync<CoachWorkoutDetailResult>(owner, $"/api/training/clients/{maya.Id}/workouts/{maya.WorkoutId}");
        Assert.AreEqual((true, true), (workout.IsAllowed, workout.Detail is not null), workout.AccessReason);
        Assert.IsTrue((await ReadSliceAsync<ClientPersonalRecordsResult>(owner, $"/api/training/clients/{maya.Id}/personal-records")).IsAllowed);
        var checkIns = await owner.GetStringAsync($"/api/checkins/clients/{maya.Id}/assignments");
        Assert.Contains(maya.FirstAssignmentId.ToString(), checkIns, StringComparison.OrdinalIgnoreCase);
        var dashboard = await ReadSliceAsync<ProgressDashboardView>(owner, $"/api/progress/clients/{maya.Id}/dashboard");
        Assert.AreEqual(
            (DashboardSectionAvailability.Available, DashboardSectionAvailability.Available),
            (dashboard.Training.Availability, dashboard.Nutrition.Availability));
        var record = await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{maya.Id}");
        Assert.AreEqual((true, ClientDepartureKind.ReleasedByOwner), (record.MayCoach, record.Release?.DepartureKind));
        N9d1aAssertPrivateSideShown(record);
        await AssertPhotoReadableAsync(owner, maya.PhotoAssetId, expected: true);

        // Read-only: a private write that answered 404 before now answers 409, as every write to her does.
        await RefreshCsrfAsync(owner);
        var weighIn = await owner.PostAsJsonAsync(
            $"/api/progress/clients/{maya.Id}/bodyweight", new { value = 60m, unit = "Kilogram", measurementDate = today });
        await AssertStatusAsync(weighIn, HttpStatusCode.Conflict);
        Assert.Contains("client_released", await weighIn.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        await RefreshCsrfAsync(owner);
        var notes = await owner.PutAsJsonAsync($"/api/clients/{maya.Id}/coach-notes", new { notes = "Kept", version = record.Version });
        await AssertStatusAsync(notes, HttpStatusCode.Conflict);

        // Her chat stays with Lea and Maya.
        await AssertStatusAsync(await owner.GetAsync($"/api/messaging/conversations/{thread}/messages"), HttpStatusCode.NotFound);

        // Lea, who coached her, reads nothing of her, nor does another workspace's owner in theirs.
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "f10-read-stranger@example.test", "Nadim Aoun", "F10 Elsewhere");
        foreach (var url in N9d1aPrivateReads(maya).Append($"/api/clients/{maya.Id}"))
        {
            await N9d1aAssertReadAsync(lea, "Lea, her old coach", url, HttpStatusCode.NotFound);
            await N9d1aAssertReadAsync(stranger, "another workspace's owner", url, HttpStatusCode.NotFound);
        }

        // Current clients do not change: Lea's client and Omar's, now waiting, stay closed to the owner.
        foreach (var (who, clientId) in new[] { ("Lea's current client", ramiId), ("a waiting client", nourId) })
        {
            foreach (var url in F10PrivateReads(clientId))
            {
                await N9d1aAssertReadAsync(owner, $"the owner, on {who}", url, HttpStatusCode.NotFound);
            }

            Assert.IsFalse((await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{clientId}")).MayCoach, who);
        }
    }

    // Pins coming back: the new record lists the earlier one (its id for the owner alone), the old record names the
    // current one to the owner alone, and neither ever names a record of another workspace.
    [TestMethod]
    public async Task F10EarlierRecordsCarryIdsForTheOwnerAloneAndNeverAnotherWorkspaces()
    {
        R61aStartAtMidday();
        using var stranger = CreateClient();
        var elsewhere = await RegisterCoachAsync(stranger, "f10-back-stranger@example.test", "Nadim Aoun", "F10 Elsewhere");
        using var sara = CreateClient();
        var elsewhereId = await R31InviteAsync(stranger, sara, elsewhere, "f10-back-sara@example.test", "Sara", "Nasr");
        RequiredTestClock.Advance(TimeSpan.FromDays(3));
        await ReleaseAsync(stranger, elsewhereId, "Moved gyms");
        RequiredTestClock.Advance(TimeSpan.FromDays(2));

        using var owner = CreateClient();
        await RegisterCoachAsync(owner, "f10-back-owner@example.test", "Karim Haddad", "F10 Back");
        using var lea = CreateClient();
        await JoinAsCoachAsync(owner, lea, "f10-back-lea@example.test", "Lea Khoury");
        var oldStart = RequiredTestClock.UtcNow;
        var oldId = await F10InviteBackAsync(lea, sara, "f10-back-sara@example.test");
        RequiredTestClock.Advance(TimeSpan.FromDays(30));
        var oldEnd = RequiredTestClock.UtcNow;
        await ReleaseAsync(owner, oldId, "Took a break");
        RequiredTestClock.Advance(TimeSpan.FromDays(10));
        var newStart = RequiredTestClock.UtcNow;
        var newId = await F10InviteBackAsync(lea, sara, "f10-back-sara@example.test");

        // The new record: the owner reads the earlier one with its id, Lea its days alone.
        var byOwner = await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{newId}");
        CollectionAssert.AreEqual(new[] { new EarlierClientRecordView(oldId, oldStart, oldEnd) }, byOwner.EarlierRecords!.ToArray());
        Assert.IsNull(byOwner.CurrentRecord);
        var byLea = await ReadSliceAsync<CoachClientDetails>(lea, $"/api/clients/{newId}");
        CollectionAssert.AreEqual(new[] { new EarlierClientRecordView(null, oldStart, oldEnd) }, byLea.EarlierRecords!.ToArray());
        Assert.IsNull(byLea.CurrentRecord);

        // The old record: the owner reads the current one; Lea does not reach the old record at all.
        var oldByOwner = await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{oldId}");
        Assert.AreEqual(new CurrentClientRecordView(newId, newStart), oldByOwner.CurrentRecord);
        Assert.IsEmpty(oldByOwner.EarlierRecords!);
        await N9d1aAssertReadAsync(lea, "Lea", $"/api/clients/{oldId}", HttpStatusCode.NotFound);

        // The other workspace's record of her names neither of this one's.
        var there = await ReadSliceAsync<CoachClientDetails>(stranger, $"/api/clients/{elsewhereId}");
        Assert.AreEqual((0, (CurrentClientRecordView?)null), (there.EarlierRecords!.Count, there.CurrentRecord));
    }

    // Pins the house's exception (CLI-026, ADR 0044): a former trainee the house's Coach had stays closed to the Owner.
    [TestMethod]
    public async Task F10TheHouseKeepsAFormerTraineesPrivateSideFromAnOwnerWhoDidNotCoachThem()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("f10-house", withCoach: true);
        using var trainee = await N9a1TraineeAsync(
            house.TenantId, "f10-house-talia@example.test", "Talia", "Wexford", address: "10.21.10.1");
        Assert.IsTrue((await ReadSliceAsync<CoachClientDetails>(house.Coach!, $"/api/clients/{trainee.ProfileId}")).MayCoach);

        await N9a1LeaveAsync(trainee.Client, "Training at home for now");

        var record = await ReadSliceAsync<CoachClientDetails>(house.Owner, $"/api/clients/{trainee.ProfileId}");
        Assert.AreEqual((false, ClientDepartureKind.LeftByClient), (record.MayCoach, record.Release?.DepartureKind));
        foreach (var url in F10PrivateReads(trainee.ProfileId))
        {
            await N9d1aAssertReadAsync(house.Owner, "the house's owner", url, HttpStatusCode.NotFound);
        }
    }

    // ---------- F10 helpers ----------

    /// <summary>The private reads about a client that need no other row's id.</summary>
    private static string[] F10PrivateReads(Guid clientId) =>
    [
        $"/api/training/clients/{clientId}/mesocycles",
        $"/api/training/clients/{clientId}/program",
        $"/api/training/clients/{clientId}/personal-records",
        $"/api/strength/clients/{clientId}/maxes",
        $"/api/nutrition/clients/{clientId}/plans",
        $"/api/nutrition/clients/{clientId}/calculations",
        $"/api/nutrition/clients/{clientId}/allergens",
        $"/api/checkins/clients/{clientId}/assignments",
        $"/api/progress/clients/{clientId}",
        $"/api/progress/clients/{clientId}/measurements",
        $"/api/progress/clients/{clientId}/photos",
        $"/api/progress/clients/{clientId}/dashboard",
    ];

    /// <summary>The staff member invites the person by their address and they accept with the account they hold.</summary>
    private static async Task<Guid> F10InviteBackAsync(HttpClient sender, HttpClient person, string email)
    {
        await RefreshCsrfAsync(sender);
        var invited = await sender.PostAsJsonAsync("/api/invitations", new { email, firstName = "Sara", lastName = "Nasr" });
        await AssertStatusAsync(invited, HttpStatusCode.Created);
        var link = (await RequiredJsonAsync<Invitation>(invited)).DevelopmentActionUrl!;
        await RefreshCsrfAsync(person);
        var accepted = await person.PostAsJsonAsync(
            "/api/invitations/accept",
            new { token = QueryValue(link, "token"), displayName = (string?)null, password = (string?)null });
        await AssertStatusAsync(accepted, HttpStatusCode.OK);
        return (await RequiredJsonAsync<InvitationAcceptance>(accepted)).ClientProfileId;
    }
}
