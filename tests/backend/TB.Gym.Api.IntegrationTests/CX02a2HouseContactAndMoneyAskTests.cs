using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX02a2 (CX02a items 6 to 8): TB Gym's WhatsApp, two house settings the platform admin alone
/// fills, sent on the trainee's plans read to every trainee of the house who is not blocked (decision D11, widened by
/// the owner's Q2 (a) of 3 December 2026, trainee plan CX30); the facts CX02b's screens read (the own profile's tier, each plan's own, Pro+ before Max); and the house's money
/// asks under Needs you, Coach attention v10 (decision D14), read once in the house and never in a coach's space.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX02a2ContactSetting = "ContactWhatsApp";

    private const string CX02a2HoursSetting = "ContactWhatsAppHours";

    private const string CX02a2OwnProfileUrl = "/api/client-profile/me";

    private const string CX02a2OwnPlansUrl = "/api/client-plan/me";

    private const string CX02a2Hours = "Every day, 9:00 to 21:00";

    private static readonly CoachAttentionKind[] CX02a2AskKinds =
        [CoachAttentionKind.PlanAskMoneySent, CoachAttentionKind.PlanAskWaiting];

    // ---------- 1. the two settings ----------

    [TestMethod]
    public async Task CX02a2AThePlatformAdminAloneSetsTheContactAndItIsKeptInItsOneForm()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx02a2-settings", withCoach: true);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "cx02a2-settings-lina@example.test", "Lina", "Haddad");

        // Nobody signed in is 401; the house's staff and its trainee are 403, and nothing is kept.
        using var anonymous = CreateClient();
        await RefreshCsrfAsync(anonymous);
        await AssertStatusAsync(
            await anonymous.PutAsJsonAsync($"{N9a1HouseUrl}/settings/{CX02a2ContactSetting}", new { value = "+96170123456", expectedVersion = 0 }),
            HttpStatusCode.Unauthorized);
        foreach (var caller in new[] { house.Owner, house.Coach!, trainee.Client })
        {
            await RefreshCsrfAsync(caller);
            foreach (var (setting, value) in new[] { (CX02a2ContactSetting, "+96170123456"), (CX02a2HoursSetting, CX02a2Hours) })
            {
                await AssertStatusAsync(
                    await caller.PutAsJsonAsync($"{N9a1HouseUrl}/settings/{setting}", new { value, expectedVersion = 0 }),
                    HttpStatusCode.Forbidden);
            }
        }

        // What is not a number in international form, or not one line of 80 characters, is refused in its sentence.
        foreach (var typed in new[] { "70 123 456", "+0961 70 123 456", "+961-70-123456", "+12345", "+1234567890123456" })
        {
            var refused = await N9a1PutSettingAsync(house.Admin, CX02a2ContactSetting, typed, 0);
            Assert.AreEqual(HouseSettingRule.ContactWhatsAppRefusal, await A7FieldErrorAsync(refused, "value"), typed);
        }

        foreach (var typed in new[] { new string('x', 81), "Mon to Fri" + (char)10 + "Sat" })
        {
            var refused = await N9a1PutSettingAsync(house.Admin, CX02a2HoursSetting, typed, 0);
            Assert.AreEqual(HouseSettingRule.ContactWhatsAppHoursRefusal, await A7FieldErrorAsync(refused, "value"), typed);
        }

        Assert.IsEmpty((await N9a1StoredChangesAsync(house.TenantId)).Where(CX02a2IsContact).ToArray(), "A refusal keeps nothing.");

        // Kept: the number with nothing between its digits, the hours trimmed and as typed inside; emptied, they hold none.
        var number = await N9a1ChangedAsync(house.Admin, CX02a2ContactSetting, " +961 70 123 456 ", 0);
        Assert.AreEqual((CX02a2ContactSetting, "+96170123456", 1), (number.Setting, number.Value, number.Version));
        var hours = await N9a1ChangedAsync(house.Admin, CX02a2HoursSetting, $"  {CX02a2Hours} ", 0);
        Assert.AreEqual((CX02a2HoursSetting, CX02a2Hours, 1), (hours.Setting, hours.Value, hours.Version));
        var emptied = await N9a1ChangedAsync(house.Admin, CX02a2HoursSetting, "", 1);
        Assert.AreEqual(((string?)null, 2), (emptied.Value, emptied.Version));

        CollectionAssert.AreEqual(
            new[] { "ContactWhatsApp 1 +96170123456", $"ContactWhatsAppHours 1 {CX02a2Hours}", "ContactWhatsAppHours 2 " },
            (await N9a1StoredChangesAsync(house.TenantId))
                .Where(CX02a2IsContact)
                .Select(item => $"{item.Setting} {item.Sequence} {item.Value}")
                .ToArray(),
            "Each change is kept, the emptied one too.");
        var read = (await N9a1HouseReadAsync(house.Admin)).Settings;
        Assert.AreEqual("+96170123456", read.Single(item => item.Setting == CX02a2ContactSetting).Value);
        Assert.IsNull(read.Single(item => item.Setting == CX02a2HoursSetting).Value);
    }

    // ---------- 2. the contact on the trainee's plans read ----------

    [TestMethod]
    public async Task CX02a2BTheContactShowsToEveryTraineeOfTheHouseWhoIsNotBlockedWhateverTheirAskOrPlan()
    {
        // Trainee plan CX30 widened decision D11 (the owner's Q2 (a) of 3 December 2026): no ask or plan decides it.
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx02a2-contact");
        var space = max.Space;
        var house = space.House;
        using var amal = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-amal@example.test", "Amal", "Haddad");
        using var bilal = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-bilal@example.test", "Bilal", "Nassar");
        using var carla = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-carla@example.test", "Carla", "Aoun");
        using var dina = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-dina@example.test", "Dina", "Zein");
        using var elie = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-elie@example.test", "Elie", "Saab");
        using var fadi = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-fadi@example.test", "Fadi", "Karam");
        using var ghada = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-ghada@example.test", "Ghada", "Rizk");
        using var hala = await N9a1TraineeAsync(house.TenantId, "cx02a2-contact-hala@example.test", "Hala", "Moussa");

        // The number empty, as the house starts: nobody reads a contact, an open ask or not.
        var amalsAsk = await N9c1AskedAsync(amal.Client, space.OfferId);
        Assert.IsNull((await N9c1OwnAsync(amal.Client)).Contact, "No number, no contact.");
        Assert.IsNull((await N9c1OwnAsync(ghada.Client)).Contact, "No number, no contact on Free.");

        await N9a1SettingAsync(house.Admin, CX02a2ContactSetting, "+961 3 123 456");
        Assert.AreEqual(new HouseContactView("+9613123456", null), (await N9c1OwnAsync(amal.Client)).Contact, "The number alone.");
        await N9a1SettingAsync(house.Admin, CX02a2HoursSetting, CX02a2Hours);
        var contact = new HouseContactView("+9613123456", CX02a2Hours);
        Assert.AreEqual(contact, (await N9c1OwnAsync(amal.Client)).Contact, "An open ask.");
        Assert.AreEqual(contact, (await N9c1OwnAsync(ghada.Client)).Contact, "Free, with nothing open.");

        await AssertStatusAsync(await N9c1SayMoneySentAsync(amal.Client, amalsAsk.Id), HttpStatusCode.OK);
        Assert.AreEqual(contact, (await N9c1OwnAsync(amal.Client)).Contact, "The money said sent.");
        await AssertStatusAsync(
            await N9c1CloseAsync(house.Owner, amal.ProfileId, amalsAsk.Id, "No transfer reached TB Gym this week."),
            HttpStatusCode.OK);
        Assert.AreEqual(contact, (await N9c1OwnAsync(amal.Client)).Contact, "Closed, with no plan.");

        // The staff's ordinary route: a Pro+ plan waiting for its money.
        await AssertStatusAsync(
            await N9c1EnrollAsync(house.Owner, bilal.ProfileId, space.OfferId, today, Guid.NewGuid()),
            HttpStatusCode.OK);
        Assert.AreEqual(contact, (await N9c1OwnAsync(bilal.Client)).Contact, "Waiting for payment.");

        // Booked from an ask: running, then paused, then cancelled.
        var carlasPlan = (await N9c1AskAndBookAsync(space, carla)).Outcome!.EnrollmentId!.Value;
        Assert.AreEqual(contact, (await N9c1OwnAsync(carla.Client)).Contact, "Running.");
        await N9c3SStatusAsync(house.Owner, carla.ProfileId, carlasPlan, "pause");
        Assert.AreEqual(contact, (await N9c1OwnAsync(carla.Client)).Contact, "Paused.");
        await N9c3SStatusAsync(house.Owner, carla.ProfileId, carlasPlan, "cancel");
        Assert.AreEqual(contact, (await N9c1OwnAsync(carla.Client)).Contact, "Cancelled.");

        // Paid in full today, and still to come.
        var toCome = await N9c1EnrollAsync(house.Owner, dina.ProfileId, space.OfferId, today.AddDays(10), Guid.NewGuid());
        await AssertStatusAsync(toCome, HttpStatusCode.OK);
        var dinasPlan = await RequiredJsonAsync<RenewalEnrollment>(toCome);
        await RefreshCsrfAsync(house.Owner);
        await AssertStatusAsync(
            await house.Owner.PostAsJsonAsync(
                $"/api/commercial/enrollments/{dinasPlan.Id}/payments",
                A7PaymentRequest(N9c1Price, today, Guid.NewGuid())),
            HttpStatusCode.OK);
        Assert.AreEqual(contact, (await N9c1OwnAsync(dina.Client)).Contact, "To come.");
        await N9c1AskAndBookAsync(space, elie);

        // On Max, as on Pro+.
        await N9c5OnMaxAsync(max, hala);
        Assert.AreEqual(contact, (await N9c1OwnAsync(hala.Client)).Contact, "On Max.");

        // Blocked by the house: nothing, though an ask is open; again once unblocked.
        await N9c1AskedAsync(fadi.Client, space.OfferId);
        await N9c1RelationshipAsync(house.Owner, fadi.ProfileId, "block");
        var blocked = await N9c1OwnAsync(fadi.Client);
        Assert.AreEqual((false, (HouseContactView?)null), (blocked.AsksOpen, blocked.Contact), "Blocked.");
        await N9c1RelationshipAsync(house.Owner, fadi.ProfileId, "unblock");
        Assert.AreEqual(contact, (await N9c1OwnAsync(fadi.Client)).Contact, "Unblocked.");

        // The contact is a setting of its own: with the Whish number emptied asks close, and every trainee keeps it.
        await N9a1SettingAsync(house.Admin, N9c1WhishSetting, "");
        var noWhish = await N9c1OwnAsync(dina.Client);
        Assert.AreEqual((false, (string?)null, contact), (noWhish.AsksOpen, noWhish.WhishNumber, noWhish.Contact));
        Assert.AreEqual(contact, (await N9c1OwnAsync(ghada.Client)).Contact, "Free, with asks closed.");

        // A plan's end changes nothing.
        N9b1FSetHouseDay(today.AddDays(27));
        Assert.AreEqual(contact, (await N9c1OwnAsync(elie.Client)).Contact, "The plan's last day.");
        N9b1FSetHouseDay(today.AddDays(28));
        Assert.AreEqual(contact, (await N9c1OwnAsync(elie.Client)).Contact, "Ended.");
        Assert.AreEqual(contact, (await N9c1OwnAsync(bilal.Client)).Contact, "The unpaid plan's days are over too.");

        // The hours emptied: the number alone. The number emptied: nobody reads one.
        await N9a1SettingAsync(house.Admin, CX02a2HoursSetting, "");
        Assert.AreEqual(new HouseContactView("+9613123456", null), (await N9c1OwnAsync(ghada.Client)).Contact, "No hours.");
        await N9a1SettingAsync(house.Admin, CX02a2ContactSetting, "");
        foreach (var trainee in new[] { amal, ghada, dina, hala, fadi })
        {
            Assert.IsNull((await N9c1OwnAsync(trainee.Client)).Contact, "No number again.");
        }
    }

    // ---------- 3. the tier on the own profile and on each plan; Pro+ before Max ----------

    [TestMethod]
    public async Task CX02a2CTheOwnProfileNamesTheTierEachPlanItsOwnAndProPlusListsBeforeMax()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx02a2-tier");
        var house = space.House;
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx02a2-tier-farah@example.test", "Farah", "Saleh");
        using var paul = await N9a1TraineeAsync(house.TenantId, "cx02a2-tier-paul@example.test", "Paul", "Nader");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx02a2-tier-maya@example.test", "Maya", "Rahman");

        // Max's plan is named "Max Coaching", before "N9c1 Strength Pass": the tier orders, Pro+ first (Q3).
        CollectionAssert.AreEqual(
            new[] { HouseTier.ProPlus, HouseTier.Max },
            (await N9c1OwnAsync(farah.Client)).Plans.Select(item => item.Tier).ToArray());

        await N9c1AskAndBookAsync(space.Space, paul);
        await N9c5OnMaxAsync(space, maya);
        Assert.AreEqual(TraineeTier.Free, (await CX02a2SelfAsync(farah.Client)).HouseTier);
        Assert.AreEqual(TraineeTier.ProPlus, (await CX02a2SelfAsync(paul.Client)).HouseTier);
        Assert.AreEqual(TraineeTier.Max, (await CX02a2SelfAsync(maya.Client)).HouseTier);

        // Each plan names the tier it was sold as; Free stands apart and names none.
        var paulsPlans = await ReadSliceAsync<OwnPlansView>(paul.Client, CX02a2OwnPlansUrl);
        Assert.AreEqual((HouseTier?)HouseTier.ProPlus, paulsPlans.Plans.Single().HouseTier);
        Assert.AreEqual((HouseTier?)HouseTier.Max, (await ReadSliceAsync<OwnPlansView>(maya.Client, CX02a2OwnPlansUrl)).Plans.Single().HouseTier);
        Assert.IsEmpty((await ReadSliceAsync<OwnPlansView>(farah.Client, CX02a2OwnPlansUrl)).Plans);

        // Blocked, a trainee is on no tier; unblocked, Free again.
        await N9c1RelationshipAsync(house.Owner, farah.ProfileId, "block");
        Assert.IsNull((await CX02a2SelfAsync(farah.Client)).HouseTier, "Blocked.");
        await N9c1RelationshipAsync(house.Owner, farah.ProfileId, "unblock");
        Assert.AreEqual(TraineeTier.Free, (await CX02a2SelfAsync(farah.Client)).HouseTier);

        // A client the house invited is a coach's client: no tier, read with no query, whatever plan the staff book.
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "cx02a2-tier-rita@example.test", "Rita", "Daher");
        await N9c1PaidPlanAsync(house.Owner, ritaId, space.Space.OfferId, today, N9c1Price);
        Assert.IsNull((await CX02a2SelfAsync(rita)).HouseTier, "A coach's client in the house.");
        Assert.AreEqual(
            (HouseTier?)HouseTier.ProPlus,
            (await ReadSliceAsync<OwnPlansView>(rita, CX02a2OwnPlansUrl)).Plans.Single().HouseTier,
            "The plan still names what it was sold as.");
        await N9c5CMeasureTiersAsync(rita, CX02a2OwnProfileUrl, "CX02a2 an invited client's own profile", 0);
        await N9c5CMeasureTiersAsync(paul.Client, CX02a2OwnProfileUrl, "CX02a2 a trainee's own profile", 1);

        // A coach's client in a coach's own space: no tier, and a plan of none.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx02a2-tier-owner@example.test", "Karim Haddad", "CX02a2 Tiers");
        using var sami = CreateClient();
        var samiId = await R31InviteAsync(owner, sami, tenant, "cx02a2-tier-sami@example.test", "Sami", "Aoun");
        var coachsPlan = await N9c1TieredProductAsync(owner, "CX02a2 Coaching", 4, 60m, null, "Training");
        await N9c1PaidPlanAsync(owner, samiId, coachsPlan.Offers[0].Id, today, 60m);
        Assert.IsNull((await CX02a2SelfAsync(sami)).HouseTier, "Outside the house.");
        Assert.IsNull((await ReadSliceAsync<OwnPlansView>(sami, CX02a2OwnPlansUrl)).Plans.Single().HouseTier);

        // Max's four weeks end: Free again, and the ended plan still names Max.
        N9b1FSetHouseDay(today.AddDays(28));
        Assert.AreEqual(TraineeTier.Free, (await CX02a2SelfAsync(maya.Client)).HouseTier);
        Assert.AreEqual((HouseTier?)HouseTier.Max, (await ReadSliceAsync<OwnPlansView>(maya.Client, CX02a2OwnPlansUrl)).Plans.Single().HouseTier);
    }

    // ---------- 4. money asks under Needs you (Coach attention v10) ----------

    [TestMethod]
    public async Task CX02a2DMoneyAsksWaitUnderNeedsYouForWhoeverReachesTheTrainee()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx02a2-needs", places: "1");
        var house = space.House;
        using var amal = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-amal@example.test", "Amal", "Haddad");
        using var bilal = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-bilal@example.test", "Bilal", "Haddad");
        using var carla = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-carla@example.test", "Carla", "Aoun");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-maya@example.test", "Maya", "Rahman");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-nour@example.test", "Nour", "Khoury");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-omar@example.test", "Omar", "Saleh");
        using var rami = await N9a1TraineeAsync(house.TenantId, "cx02a2-needs-rami@example.test", "Rami", "Zein");

        // Maya on Max takes its one place; Rami's ask is booked; neither has an ask open.
        await N9c5OnMaxAsync(space, maya);
        await N9c1AskAndBookAsync(space.Space, rami);

        // Bilal and Carla ask at the same instant, Amal, Nour (for Max, with no place) and Omar five minutes on.
        var asked = RequiredTestClock.UtcNow;
        var bilalsAsk = await N9c1AskedAsync(bilal.Client, space.Space.OfferId);
        var carlasAsk = await N9c1AskedAsync(carla.Client, space.Space.OfferId);
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var askedLater = RequiredTestClock.UtcNow;
        var amalsAsk = await N9c1AskedAsync(amal.Client, space.Space.OfferId);
        var noursAsk = await N9c5AskForMaxAsync(space, nour);
        Assert.IsFalse(noursAsk.PlaceOpen ?? true, "Max has no place open for Nour.");
        await N9c1AskedAsync(omar.Client, space.Space.OfferId);
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var sent = RequiredTestClock.UtcNow;
        await AssertStatusAsync(await N9c1SayMoneySentAsync(amal.Client, amalsAsk.Id), HttpStatusCode.OK);
        // Omar leaves the house with his ask open: a former trainee's ask never lists.
        await N9a1LeaveAsync(omar.Client, "Trying another gym");

        // The Owner and the Coach the records name both read them: money said sent first of all, then the asks still
        // waiting by when they were asked, a tie by name; each with the ask, the day asked and when it last moved.
        var expected = new[]
        {
            (CoachAttentionKind.PlanAskMoneySent, amal.ProfileId, sent, amalsAsk.Id),
            (CoachAttentionKind.PlanAskWaiting, carla.ProfileId, asked, carlasAsk.Id),
            (CoachAttentionKind.PlanAskWaiting, bilal.ProfileId, asked, bilalsAsk.Id),
            (CoachAttentionKind.PlanAskWaiting, nour.ProfileId, askedLater, noursAsk.Id),
        };
        foreach (var (caller, who) in new[] { (house.Owner, "the owner"), (house.Coach!, "the Coach") })
        {
            var view = await ReadSliceAsync<CoachTodayView>(caller, CoachTodayUrl);
            Assert.AreEqual((CoachAttentionPolicy.Key, 10), (view.AttentionRuleKey, view.AttentionRuleVersion), who);
            var asks = view.Attention.Where(item => CX02a2AskKinds.Contains(item.Kind)).ToArray();
            CollectionAssert.AreEqual(
                expected,
                asks.Select(item => (item.Kind, item.Client.ClientProfileId, item.Since!.Value, item.SubjectId!.Value)).ToArray(),
                who);
            Assert.IsTrue(asks.All(item => item.Date == today && item.Count is null), who);
            Assert.AreEqual(CoachAttentionKind.PlanAskMoneySent, view.Attention[0].Kind, $"{who}: first of all.");

            var list = await ReadSliceAsync<ClientOverviewView>(caller, ClientOverviewUrl);
            var amalsRow = list.Clients.Single(row => row.Client.ClientProfileId == amal.ProfileId);
            Assert.AreEqual(
                (true, ClientOverviewStatus.NeedsAttention),
                (amalsRow.SelfDirected, amalsRow.Status),
                $"{who}: money said sent needs the staff.");
            CollectionAssert.AreEqual(new[] { CoachAttentionKind.PlanAskMoneySent }, amalsRow.Attention.ToArray(), who);
            Assert.AreEqual(amalsAsk.Id, amalsRow.AttentionItems.Single().SubjectId, who);
            var bilalsRow = list.Clients.Single(row => row.Client.ClientProfileId == bilal.ProfileId);
            Assert.AreEqual(ClientOverviewStatus.OnTrack, bilalsRow.Status, $"{who}: an ask waiting for money is not Needs attention.");
            CollectionAssert.AreEqual(new[] { CoachAttentionKind.PlanAskWaiting }, bilalsRow.Attention.ToArray(), who);
            Assert.IsFalse(list.Clients.Any(row => row.Client.ClientProfileId == omar.ProfileId), $"{who}: a former trainee.");
            Assert.IsFalse(
                list.Clients.Single(row => row.Client.ClientProfileId == maya.ProfileId).Attention.Intersect(CX02a2AskKinds).Any(),
                $"{who}: Maya's plan is booked.");
            Assert.IsEmpty(list.Clients.Single(row => row.Client.ClientProfileId == rami.ProfileId).Attention, who);

            var page = await ReadSliceAsync<ClientProfileOverviewView>(caller, R33bOverviewUrl(amal.ProfileId));
            var item = page.Attention.Single();
            Assert.AreEqual(
                (CoachAttentionKind.PlanAskMoneySent, sent, (DateOnly?)today, (Guid?)amalsAsk.Id),
                (item.Kind, item.Since!.Value, item.Date, item.SubjectId),
                who);
        }

        // A second Coach reaches none of them, until Bilal's record names them: then Bilal's ask is theirs alone.
        using var zeina = CreateClient();
        var zeinaId = await JoinAsCoachAsync(house.Owner, zeina, "cx02a2-needs-zeina@example.test", "Zeina Coach");
        Assert.IsFalse((await ReadSliceAsync<CoachTodayView>(zeina, CoachTodayUrl)).Attention.Any(item => CX02a2AskKinds.Contains(item.Kind)));
        await ReassignAsync(house.Owner, bilal.ProfileId, zeinaId, null);
        CollectionAssert.AreEqual(
            new[] { (CoachAttentionKind.PlanAskWaiting, bilal.ProfileId) },
            (await ReadSliceAsync<CoachTodayView>(zeina, CoachTodayUrl)).Attention
                .Where(item => CX02a2AskKinds.Contains(item.Kind))
                .Select(item => (item.Kind, item.Client.ClientProfileId))
                .ToArray());
        Assert.IsFalse((await ReadSliceAsync<CoachTodayView>(house.Coach!, CoachTodayUrl)).Attention
            .Any(item => item.Client.ClientProfileId == bilal.ProfileId));

        // A blocked trainee's ask still waits for its close; a booked one and a closed one leave the queue.
        await N9c1RelationshipAsync(house.Owner, carla.ProfileId, "block");
        await N9c1BookedAsync(house.Owner, amal.ProfileId, amalsAsk.Id, Guid.NewGuid());
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, nour.ProfileId, noursAsk.Id, "Max is full this month."), HttpStatusCode.OK);
        CollectionAssert.AreEqual(
            new[] { (CoachAttentionKind.PlanAskWaiting, carla.ProfileId), (CoachAttentionKind.PlanAskWaiting, bilal.ProfileId) },
            (await ReadSliceAsync<CoachTodayView>(house.Owner, CoachTodayUrl)).Attention
                .Where(item => CX02a2AskKinds.Contains(item.Kind))
                .Select(item => (item.Kind, item.Client.ClientProfileId))
                .ToArray());

        // Two house days on, an ask still waiting keeps the day it was asked and when, not the view's today.
        N9b1FSetHouseDay(today.AddDays(2));
        CollectionAssert.AreEqual(
            new[] { (carla.ProfileId, asked, (DateOnly?)today), (bilal.ProfileId, asked, (DateOnly?)today) },
            (await ReadSliceAsync<CoachTodayView>(house.Owner, CoachTodayUrl)).Attention
                .Where(item => CX02a2AskKinds.Contains(item.Kind))
                .Select(item => (item.Client.ClientProfileId, item.Since!.Value, item.Date))
                .ToArray());

        // A coach's own space raises none and reads none.
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "cx02a2-needs-owner@example.test", "Karim Haddad", "CX02a2 Needs");
        using var sami = CreateClient();
        await R31InviteAsync(owner, sami, tenant, "cx02a2-needs-sami@example.test", "Sami", "Aoun");
        Assert.IsFalse((await ReadSliceAsync<CoachTodayView>(owner, CoachTodayUrl)).Attention.Any(item => CX02a2AskKinds.Contains(item.Kind)));
        await CX02a2MeasureAsksAsync(owner, CoachTodayUrl, "CX02a2 a coach's Today", 0);
        await CX02a2MeasureAsksAsync(owner, ClientOverviewUrl, "CX02a2 a coach's client list", 0);
    }

    [TestMethod]
    public async Task CX02a2ETheHouseReadsItsOpenAsksOnceWithATraineeInScopeAndNeverInACoachsSpace()
    {
        N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx02a2-queries");
        var house = space.House;

        // No trainee yet: nothing to read.
        await CX02a2MeasureAsksAsync(house.Owner, CoachTodayUrl, "CX02a2 house Today, no trainee", 0);

        using var farah = await N9a1TraineeAsync(house.TenantId, "cx02a2-queries-farah@example.test", "Farah", "Saleh");
        using var paul = await N9a1TraineeAsync(house.TenantId, "cx02a2-queries-paul@example.test", "Paul", "Nader");
        await N9c1AskedAsync(farah.Client, space.Space.OfferId);
        await N9c1AskAndBookAsync(space.Space, paul);
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "cx02a2-queries-rita@example.test", "Rita", "Daher");

        // One read for every trainee in scope, on Today, the list and a trainee's page alike; none for an invited client.
        var fewer = 0;
        foreach (var (caller, who) in new[] { (house.Owner, "owner"), (house.Coach!, "Coach") })
        {
            fewer = await CX02a2MeasureAsksAsync(caller, CoachTodayUrl, $"CX02a2 house Today, the {who}", 1);
            await CX02a2MeasureAsksAsync(caller, ClientOverviewUrl, $"CX02a2 house client list, the {who}", 1);
            await CX02a2MeasureAsksAsync(caller, R33bOverviewUrl(farah.ProfileId), $"CX02a2 a trainee's page, the {who}", 1);
            await CX02a2MeasureAsksAsync(caller, R33bOverviewUrl(ritaId), $"CX02a2 an invited client's page, the {who}", 0);
        }

        // Another trainee with an ask, and one with the money said sent, cost Today no command.
        using var nadia = await N9a1TraineeAsync(house.TenantId, "cx02a2-queries-nadia@example.test", "Nadia", "Haddad");
        var nadiasAsk = await N9c1AskedAsync(nadia.Client, space.Space.OfferId);
        await AssertStatusAsync(await N9c1SayMoneySentAsync(nadia.Client, nadiasAsk.Id), HttpStatusCode.OK);
        var more = await CX02a2MeasureAsksAsync(house.Coach!, CoachTodayUrl, "CX02a2 house Today, one more ask, the Coach", 1);
        Assert.AreEqual(fewer, more, "An ask more costs the house's Today no command.");
        Assert.AreEqual(2, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.OpenPlanAsksTag).Reads - 1, "Two asks open.");
    }

    // ---------- helpers ----------

    private static bool CX02a2IsContact(N9a1StoredChange change) =>
        change.Setting is CX02a2ContactSetting or CX02a2HoursSetting;

    private static Task<ClientSelfProfile> CX02a2SelfAsync(HttpClient client) =>
        ReadSliceAsync<ClientSelfProfile>(client, CX02a2OwnProfileUrl);

    /// <summary>Reads one view, checks how many commands read the house's open asks, and returns every command it took.</summary>
    private async Task<int> CX02a2MeasureAsksAsync(HttpClient caller, string url, string label, int askReads)
    {
        RequiredTodayQueryCounter.Reset();
        var response = await caller.GetAsync(url);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var queries = RequiredTodayQueryCounter.Count;
        Console.WriteLine($"{label}: {queries} SQL commands.");
        Assert.AreEqual(askReads, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.OpenPlanAsksTag).Commands, label);
        return queries;
    }
}
