using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T15 (decision D15, the owner's Q3): in the house, the staff's reads say who is a trainee and on
/// which tier, Free names no end, and This month counts the trainees on a line of their own, with no query more on the
/// list, Today or a client's page. Nothing is set in a coach's space, and a client the house invited is not a trainee.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    // The house's reads before T15, measured on the commit before it with T15CTheHousesReadsCostNoCommandMore's own
    // trainees (artifacts/trainee-plan/T15/head-pins.txt): T15 keeps the tier the scope already read, so none moves.
    // CX14e adds the trainees' weeks to the list and a trainee's page (TraineeWeekTag): their workouts in one read for
    // any staff (23 to 24 and 17 to 18 for the Owner, who coaches none of them), and the starters in a second for the
    // trainees the caller coaches (26 to 28 and 24 to 26 for the Coach every sign-up named). The review fix plan's F10
    // adds the person's other records in this workspace to a client's details, one command whoever reads them (15 to 16
    // and 8 to 9 for the Owner, 16 to 17 and 9 to 10 for the Coach).
    private const int T15HouseTodayOwnerPin = 22;
    private const int T15HouseTodayCoachPin = 26;
    private const int T15HouseListOwnerPin = 24;
    private const int T15HouseListCoachPin = 28;
    private const int T15TraineePageOwnerPin = 18;
    private const int T15TraineePageCoachPin = 26;
    private const int T15TraineeDetailsOwnerPin = 16;
    private const int T15TraineeDetailsCoachPin = 17;
    private const int T15InvitedDetailsOwnerPin = 9;
    private const int T15InvitedDetailsCoachPin = 10;

    // The month page read no trainee before T15 (11 commands for the Owner, B10dMonthQueryPin, and 9 for a Coach); in
    // the house it now reads the caller's current trainees, their access decisions in one batch and their tiers: at most
    // seven commands more, whatever their number (one with no trainee).
    private const int T15HouseMonthOwnerPin = 18;
    private const int T15HouseMonthCoachPin = 16;

    // ---------- 1. the row, the details and the counts say who is a trainee and on which tier ----------

    [TestMethod]
    public async Task T15AEachTraineeNamesTheirTierFreeNamesNoEndAndAnInvitedClientIsNoTrainee()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("t15-rows");
        var house = space.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "t15-rows-maya@example.test", "Maya", "Rahman", address: "10.15.1.1");
        using var paul = await N9a1TraineeAsync(house.TenantId, "t15-rows-paul@example.test", "Paul", "Nader", address: "10.15.1.2");
        using var farah = await N9a1TraineeAsync(house.TenantId, "t15-rows-farah@example.test", "Farah", "Saleh", address: "10.15.1.3");
        using var omar = await N9a1TraineeAsync(house.TenantId, "t15-rows-omar@example.test", "Omar", "Aziz", address: "10.15.1.4");
        await N9c1AskAndBookAsync(space.Space, paul);
        await N9c5OnMaxAsync(space, farah);
        await N9c1RelationshipAsync(house.Owner, omar.ProfileId, "block");
        // A client the house invited is a coach's client, whatever plan the staff book them: no trainee, no tier.
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "t15-rows-rita@example.test", "Rita", "Daher");
        await N9c1PaidPlanAsync(house.Owner, ritaId, space.Space.OfferId, today, N9c1Price);

        foreach (var (caller, who) in new[] { (house.Owner, "the Owner"), (house.Coach!, "the Coach") })
        {
            var rows = (await ReadSliceAsync<ClientOverviewView>(caller, ClientOverviewUrl)).Clients
                .ToDictionary(row => row.Client.ClientProfileId);

            // Free names the row's plan with no end; the plan says it is the house's own.
            var mayas = rows[maya.ProfileId];
            Assert.AreEqual((true, (TraineeTier?)TraineeTier.Free, true), (mayas.Trainee, mayas.HouseTier, mayas.SelfDirected), who);
            Assert.IsTrue(mayas.Plan!.IsHouseFree, who);
            Assert.AreEqual("Free", mayas.Plan.Name, who);
            Assert.IsNull(mayas.PlanEndsOn, $"Free names no end, {who}.");
            Assert.AreEqual(ClientPlanState.Running, mayas.PlanState, who);

            // Pro+ names the row's plan beside Free, with its own end.
            var pauls = rows[paul.ProfileId];
            Assert.AreEqual((true, (TraineeTier?)TraineeTier.ProPlus), (pauls.Trainee, pauls.HouseTier), who);
            Assert.IsFalse(pauls.Plan!.IsHouseFree, who);
            Assert.AreEqual(today.AddDays(27), pauls.PlanEndsOn, who);

            // A trainee on Max is still a trainee, though the house coaches them (SelfDirected false).
            var farahs = rows[farah.ProfileId];
            Assert.AreEqual((true, (TraineeTier?)TraineeTier.Max, false), (farahs.Trainee, farahs.HouseTier, farahs.SelfDirected), who);
            Assert.IsFalse(farahs.Plan!.IsHouseFree, who);
            Assert.IsNotNull(farahs.PlanEndsOn, who);

            // A blocked trainee is on no tier.
            var omars = rows[omar.ProfileId];
            Assert.AreEqual((true, (TraineeTier?)null), (omars.Trainee, omars.HouseTier), $"Blocked, {who}.");

            var ritas = rows[ritaId];
            Assert.AreEqual((false, (TraineeTier?)null), (ritas.Trainee, ritas.HouseTier), $"Invited, {who}.");
            Assert.IsFalse(ritas.Plan!.IsHouseFree, who);
            Assert.AreEqual(today.AddDays(27), ritas.PlanEndsOn, who);

            // The client's details say the same, the business side, to the Owner on a client the Coach coaches too.
            foreach (var (id, trainee, tier) in new[]
            {
                (maya.ProfileId, true, (TraineeTier?)TraineeTier.Free),
                (paul.ProfileId, true, TraineeTier.ProPlus),
                (farah.ProfileId, true, TraineeTier.Max),
                (omar.ProfileId, true, null),
                (ritaId, false, null),
            })
            {
                var details = await ReadSliceAsync<CoachClientDetails>(caller, $"/api/clients/{id}");
                Assert.AreEqual((trainee, tier), (details.Trainee, details.HouseTier), $"{id}, {who}.");
            }

            // This month and the month page count them apart: a blocked trainee in the total alone, the invited client never.
            var expected = new CoachTraineeCountsView(4, 1, 1, 1);
            Assert.AreEqual(expected, (await ReadSliceAsync<CoachTodayView>(caller, CoachTodayUrl)).Month.Trainees, who);
            Assert.AreEqual(expected, (await ReadSliceAsync<CoachMonthReportView>(caller, CoachMonthUrl)).Trainees, who);
        }

        // Unblocked, Omar is on Free again.
        await N9c1RelationshipAsync(house.Owner, omar.ProfileId, "unblock");
        Assert.AreEqual(
            new CoachTraineeCountsView(4, 2, 1, 1),
            (await ReadSliceAsync<CoachTodayView>(house.Owner, CoachTodayUrl)).Month.Trainees);

        // A coach's own space: nothing is set, and nothing is read for it.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "t15-rows-owner@example.test", "Karim Haddad", "T15 Rows");
        using var sami = CreateClient();
        var samiId = await R31InviteAsync(owner, sami, tenant, "t15-rows-sami@example.test", "Sami", "Aoun");
        var samis = (await ReadSliceAsync<ClientOverviewView>(owner, ClientOverviewUrl)).Clients.Single();
        Assert.AreEqual((false, (TraineeTier?)null), (samis.Trainee, samis.HouseTier));
        var samisDetails = await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{samiId}");
        Assert.AreEqual((false, (TraineeTier?)null), (samisDetails.Trainee, samisDetails.HouseTier));
        Assert.IsNull((await ReadSliceAsync<CoachTodayView>(owner, CoachTodayUrl)).Month.Trainees);
        RequiredTodayQueryCounter.Reset();
        Assert.IsNull((await ReadSliceAsync<CoachMonthReportView>(owner, CoachMonthUrl)).Trainees);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(CoachMonthReader.TraineesTag).Commands, "A coach's month page reads no trainee.");
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(HouseTierReader.TiersTag).Commands, "Nor a tier.");
    }

    // ---------- 2. whose trainees a line counts, and who may read them ----------

    [TestMethod]
    public async Task T15BTheTraineesLineCountsTheCallersCurrentTraineesAndNoOneElseReadsThem()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("t15-line");
        var house = space.House;
        // No trainee yet: no line, on Today or the month page.
        Assert.IsNull((await ReadSliceAsync<CoachTodayView>(house.Owner, CoachTodayUrl)).Month.Trainees);
        Assert.IsNull((await ReadSliceAsync<CoachMonthReportView>(house.Owner, CoachMonthUrl)).Trainees);

        using var anna = await N9a1TraineeAsync(house.TenantId, "t15-line-anna@example.test", "Anna", "Karam", address: "10.15.2.1");
        using var badr = await N9a1TraineeAsync(house.TenantId, "t15-line-badr@example.test", "Badr", "Saleh", address: "10.15.2.2");
        const string celineEmail = "t15-line-celine@example.test";
        using var celine = await N9a1TraineeAsync(house.TenantId, celineEmail, "Celine", "Aoun", address: "10.15.2.3");
        using var dani = await N9a1TraineeAsync(house.TenantId, "t15-line-dani@example.test", "Dani", "Nassar", address: "10.15.2.4");
        using var elie = await N9a1TraineeAsync(house.TenantId, "t15-line-elie@example.test", "Elie", "Haddad", address: "10.15.2.5");
        await N9c1AskAndBookAsync(space.Space, dani);
        await N9c5OnMaxAsync(space, elie);
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "t15-line-rita@example.test", "Rita", "Daher");
        await N9c1PaidPlanAsync(house.Owner, ritaId, space.Space.OfferId, today, N9c1Price);

        // 3 Free, 1 Pro, 1 Max and 1 invited client: five trainees, each sign-up named the house's Coach.
        await T15AssertLineAsync(house.Owner, new CoachTraineeCountsView(5, 3, 1, 1), "the Owner");
        await T15AssertLineAsync(house.Coach!, new CoachTraineeCountsView(5, 3, 1, 1), "the Coach");
        // The coaching numbers still count them (D15).
        Assert.AreEqual(6, (await ReadSliceAsync<CoachTodayView>(house.Owner, CoachTodayUrl)).Month.ActiveClientCount);

        // A blocked trainee counts in the total alone.
        await N9c1RelationshipAsync(house.Owner, badr.ProfileId, "block");
        await T15AssertLineAsync(house.Owner, new CoachTraineeCountsView(5, 2, 1, 1), "the Owner, Badr blocked");

        // A second Coach joins; the Owner names them on Anna's record, and the answer carries the tier it read. Each
        // Coach counts their own; the Owner every one.
        using var nour = CreateClient();
        var nourId = await JoinAsCoachAsync(house.Owner, nour, "t15-line-nour@example.test", "Nour Khoury");
        var annasDetails = await ReadSliceAsync<CoachClientDetails>(house.Owner, $"/api/clients/{anna.ProfileId}");
        await RefreshCsrfAsync(house.Owner);
        var moved = await house.Owner.PostAsJsonAsync(
            $"/api/clients/{anna.ProfileId}/coach",
            new { coachUserId = nourId, note = (string?)null, version = annasDetails.Version });
        await AssertStatusAsync(moved, HttpStatusCode.OK);
        var movedDetails = await ReadSlicePayloadAsync<CoachClientDetails>(moved);
        Assert.AreEqual(
            ((Guid?)nourId, true, (TraineeTier?)TraineeTier.Free),
            (movedDetails.AssignedCoachUserId, movedDetails.Trainee, movedDetails.HouseTier));
        await T15AssertLineAsync(nour, new CoachTraineeCountsView(1, 1, 0, 0), "the second Coach");
        await T15AssertLineAsync(house.Coach!, new CoachTraineeCountsView(4, 1, 1, 1), "the first Coach");
        await T15AssertLineAsync(house.Owner, new CoachTraineeCountsView(5, 2, 1, 1), "the Owner, two Coaches");

        // A Coach opening a trainee whose record names another Coach finds nothing there.
        foreach (var url in new[] { $"/api/clients/{anna.ProfileId}", R33bOverviewUrl(anna.ProfileId) })
        {
            var hidden = await house.Coach!.GetAsync(url);
            Assert.AreEqual(HttpStatusCode.NotFound, hidden.StatusCode, url);
            Assert.AreEqual(string.Empty, await hidden.Content.ReadAsStringAsync(), url);
        }

        Assert.IsFalse(
            (await ReadSliceAsync<ClientOverviewView>(house.Coach!, ClientOverviewUrl)).Clients.Any(row => row.Client.ClientProfileId == anna.ProfileId));

        // Another workspace's staff read none of it.
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "t15-line-stranger@example.test", "Sara Mansour", "T15 Elsewhere");
        Assert.IsNull((await ReadSliceAsync<CoachTodayView>(stranger, CoachTodayUrl)).Month.Trainees);
        Assert.IsNull((await ReadSliceAsync<CoachMonthReportView>(stranger, CoachMonthUrl)).Trainees);
        Assert.IsEmpty((await ReadSliceAsync<ClientOverviewView>(stranger, ClientOverviewUrl)).Clients);
        SetTenant(stranger, house.TenantId);
        foreach (var url in new[] { CoachTodayUrl, CoachMonthUrl, ClientOverviewUrl, $"/api/clients/{celine.ProfileId}" })
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await stranger.GetAsync(url)).StatusCode, url);
        }

        // A trainee who left is not counted; one who came back counts once.
        await N9a1LeaveAsync(celine.Client, "Trying it alone");
        await T15AssertLineAsync(house.Owner, new CoachTraineeCountsView(4, 1, 1, 1), "the Owner, Celine gone");
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        var back = await N9a1SignUpAsync(celine.Client, celineEmail, "Celine", "Aoun");
        await AssertStatusAsync(back, HttpStatusCode.OK);
        await T15AssertLineAsync(house.Owner, new CoachTraineeCountsView(5, 2, 1, 1), "the Owner, Celine back");
    }

    /// <summary>Today's This month and the month page carry the same trainees' line for the caller.</summary>
    private static async Task T15AssertLineAsync(HttpClient caller, CoachTraineeCountsView expected, string who)
    {
        Assert.AreEqual(expected, (await ReadSliceAsync<CoachTodayView>(caller, CoachTodayUrl)).Month.Trainees, $"Today, {who}.");
        Assert.AreEqual(expected, (await ReadSliceAsync<CoachMonthReportView>(caller, CoachMonthUrl)).Trainees, $"Month page, {who}.");
    }

    // ---------- 3. what the reads cost ----------

    [TestMethod]
    public async Task T15CTheHousesReadsCostNoCommandMore()
    {
        R61aStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("t15-queries");
        var house = space.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "t15-queries-maya@example.test", "Maya", "Rahman", address: "10.15.0.1");
        using var paul = await N9a1TraineeAsync(house.TenantId, "t15-queries-paul@example.test", "Paul", "Nader", address: "10.15.0.2");
        using var farah = await N9a1TraineeAsync(house.TenantId, "t15-queries-farah@example.test", "Farah", "Saleh", address: "10.15.0.3");
        using var omar = await N9a1TraineeAsync(house.TenantId, "t15-queries-omar@example.test", "Omar", "Aziz", address: "10.15.0.4");
        await N9c1AskAndBookAsync(space.Space, paul);
        await N9c5OnMaxAsync(space, farah);
        await N9c1RelationshipAsync(house.Owner, omar.ProfileId, "block");
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "t15-queries-rita@example.test", "Rita", "Daher");

        // The list, Today, a trainee's page and their details cost what they did before T15, the tiers in one command; the
        // list and the page read the trainees' weeks once, and their starters once more for the Coach who coaches them
        // (CX14e). Today, the details and the month page read neither.
        foreach (var (caller, who, pins, weekReads) in new[]
        {
            (house.Owner, "owner", new[] { T15HouseTodayOwnerPin, T15HouseListOwnerPin, T15TraineePageOwnerPin, T15TraineeDetailsOwnerPin, T15InvitedDetailsOwnerPin, T15HouseMonthOwnerPin }, 1),
            (house.Coach!, "Coach", new[] { T15HouseTodayCoachPin, T15HouseListCoachPin, T15TraineePageCoachPin, T15TraineeDetailsCoachPin, T15InvitedDetailsCoachPin, T15HouseMonthCoachPin }, 2),
        })
        {
            Assert.AreEqual((pins[0], 1), await T15MeasureAsync(caller, CoachTodayUrl, $"T15 house Today, the {who}"), who);
            Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands, who);
            Assert.AreEqual((pins[1], 1), await T15MeasureAsync(caller, ClientOverviewUrl, $"T15 house client list, the {who}"), who);
            Assert.AreEqual(weekReads, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands, who);
            Assert.AreEqual((pins[2], 1), await T15MeasureAsync(caller, R33bOverviewUrl(maya.ProfileId), $"T15 a trainee's page, the {who}"), who);
            Assert.AreEqual(weekReads, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands, who);
            Assert.AreEqual((pins[3], 1), await T15MeasureAsync(caller, $"/api/clients/{maya.ProfileId}", $"T15 a trainee's details, the {who}"), who);
            Assert.AreEqual((pins[4], 0), await T15MeasureAsync(caller, $"/api/clients/{ritaId}", $"T15 an invited client's details, the {who}"), who);
            // The month page reads the caller's trainees once, and their tiers once.
            Assert.AreEqual((pins[5], 1), await T15MeasureAsync(caller, CoachMonthUrl, $"T15 house month page, the {who}"), who);
            Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(CoachMonthReader.TraineesTag).Commands, who);
        }

        // Two more trainees cost none of them a command.
        using var nadia = await N9a1TraineeAsync(house.TenantId, "t15-queries-nadia@example.test", "Nadia", "Haddad", address: "10.15.0.5");
        using var karl = await N9a1TraineeAsync(house.TenantId, "t15-queries-karl@example.test", "Karl", "Saade", address: "10.15.0.6");
        Assert.AreEqual((T15HouseTodayOwnerPin, 1), await T15MeasureAsync(house.Owner, CoachTodayUrl, "T15 house Today, two more trainees, the owner"));
        Assert.AreEqual((T15HouseListOwnerPin, 1), await T15MeasureAsync(house.Owner, ClientOverviewUrl, "T15 house client list, two more trainees, the owner"));
        Assert.AreEqual((T15HouseListCoachPin, 1), await T15MeasureAsync(house.Coach!, ClientOverviewUrl, "T15 house client list, two more trainees, the Coach"));
        Assert.AreEqual((T15HouseMonthOwnerPin, 1), await T15MeasureAsync(house.Owner, CoachMonthUrl, "T15 house month page, two more trainees, the owner"));
        Assert.AreEqual((T15HouseMonthCoachPin, 1), await T15MeasureAsync(house.Coach!, CoachMonthUrl, "T15 house month page, two more trainees, the Coach"));
    }

    /// <summary>Reads one view and returns every command it took and how many of them read the house's tiers.</summary>
    private async Task<(int Queries, int TierReads)> T15MeasureAsync(HttpClient caller, string url, string label)
    {
        RequiredTodayQueryCounter.Reset();
        var response = await caller.GetAsync(url);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var queries = RequiredTodayQueryCounter.Count;
        var tierReads = RequiredTodayQueryCounter.ReadsTagged(HouseTierReader.TiersTag).Commands;
        Console.WriteLine($"MEASURE {label}: {queries} SQL commands, {tierReads} tier reads.");
        return (queries, tierReads);
    }
}
