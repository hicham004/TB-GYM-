using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Trainee plan CX02a1, the house's plan notices (SUB-012, SUB-020, NOT-006, NOT-009), against PostgreSQL: a booked
/// plan is told at once and ends soon and ends at 09:00 on the house's clock, in TB Gym's words; a cancelled one is told
/// so and nothing else of it goes out; the staff's notices of an ask decided meanwhile are dropped; a plan of a tier
/// followed by another is not told it ends; only a trainee still in the house, linked and unblocked hears any of it; a
/// plan started, renewed, ending or ended speaks as TB Gym to a self-directed trainee (Max keeps the coach for a start);
/// email follows the trainee's own switch with the generic words; and the migration widens the kinds, refusing its way
/// back once a trainee was told. The N9c1 tests pin the booking's and closing's notices under a double tap, a replay,
/// two staff and a lost race. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    /// <summary>Every kind a notice of a plan can be, the house's three included.</summary>
    private const string CX02a1PlanKindsSql =
        "('PaymentRequired', 'EnrollmentActivated', 'EnrollmentEndingSoon', 'EnrollmentExpired', 'EnrollmentRenewed', " +
        "'HousePlanBooked', 'HousePlanAskClosed', 'HousePlanCancelled')";

    private const string CX02a1BookedBody = "Your payment is recorded. Open Membership to see the days it runs.";
    private const string CX02a1EndingSoonBody = "Your own workouts keep going after it. To carry on, open Membership.";
    private const string CX02a1EndedBody =
        "Your own workouts keep going, and everything you logged stays yours. To add a plan again, open Membership.";

    private const string CX02a1CancelledBody =
        "Your own workouts keep going, and everything you logged stays yours. Open Membership.";

    private const string CX02a1Dropped = "InApp Suppressed notification-state-changed";
    private const string CX02a1Delivered = "InApp Materialized -";

    // ---------- 1. a booked plan, told now and at 09:00 ----------

    [TestMethod]
    public async Task CX02a1ABookedPlanIsToldNowThenEndsSoonAndEndsAt0900InTbGymsWordsWhileTheStaffsNoticesOfTheAskAreDropped()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-told", withCoach: true);
        var house = space.House;
        var coachId = house.CoachUserId!.Value;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-told-talia@example.test", "Talia", "Wexford");
        var ask = await N9c1AskedAsync(talia.Client, space.OfferId);
        await AssertStatusAsync(await N9c1SayMoneySentAsync(talia.Client, ask.Id), HttpStatusCode.OK);

        // The staff's two notices carry the ask's id. The Coach's "asked" loses it, as a row queued before CX02a has none.
        foreach (var payload in await N9c1PayloadsAsync(talia.ProfileId))
        {
            using var document = JsonDocument.Parse(payload);
            Assert.AreEqual(ask.Id, document.RootElement.GetProperty("askId").GetGuid());
        }

        await CX02a1RewriteIntentAsync(
            """
            UPDATE notifications."OutboxItems" SET "PayloadJson" = "PayloadJson" - 'askId'
            WHERE "AggregateId" = @id AND "Kind" = 'HousePlanAsked' AND "RecipientUserId" = @coach
            """,
            ("id", talia.ProfileId),
            ("coach", coachId));

        // Booked before any of it went out: the trainee's three notices are queued, the booking's own now.
        var booked = await N9c1BookedAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid());
        var enrollmentId = booked.Outcome!.EnrollmentId!.Value;
        var end = today.AddDays(28);
        Assert.AreEqual(
            CX02a1BookedNotices(talia.UserId, enrollmentId, RequiredTestClock.UtcNow, end),
            await CX02a1NoticesAboutAsync(enrollmentId));

        // The sweep: the trainee reads the booking in TB Gym's words and nothing else yet. The Owner's notices of a
        // decided ask are dropped; the Coach's older row without the ask's id goes out as it always did.
        await Step3SweepNotificationsAsync();
        var told = await CX02a1InboxAsync(talia.Client);
        Assert.AreEqual(
            "HousePlanBooked: TB Gym booked your plan / " + CX02a1BookedBody,
            string.Join('\n', told.Select(item => $"{item.Kind}: {item.Title} / {item.Body}")));
        Assert.AreEqual("commercial.house-plan-booked v1", (await N9d1bTemplatesAsync("HousePlanBooked", talia.UserId)).Single());
        var owners = await CX02a1InboxAsync(house.Owner, plansOnly: false);
        Assert.IsFalse(owners.Any(item => N9c1HouseKinds.Contains(item.Kind)), "The Owner is not told of an ask already booked.");
        CollectionAssert.AreEqual(
            new[] { nameof(CommercialNotificationKind.HousePlanAsked) },
            (await CX02a1InboxAsync(house.Coach!, plansOnly: false)).Where(item => N9c1HouseKinds.Contains(item.Kind)).Select(item => item.Kind).ToArray(),
            "The older row is delivered; the Coach's money-sent, which carries the ask, is dropped.");
        foreach (var (kind, reader, expected) in new[]
        {
            ("HousePlanAsked", house.OwnerUserId, CX02a1Dropped),
            ("HousePlanMoneySent", house.OwnerUserId, CX02a1Dropped),
            ("HousePlanAsked", coachId, CX02a1Delivered),
            ("HousePlanMoneySent", coachId, CX02a1Dropped),
        })
        {
            var notice = (await N9d1bQueuedAsync(kind, reader)).Single();
            CollectionAssert.AreEqual(new[] { expected }, await N9d1bDeliveriesAsync(notice.Id), $"{kind} to {reader}");
        }

        // The day it ends soon, nothing at 08:59 on the house's clock; at 09:00 it goes out.
        RequiredTestClock.Set(CX02a1At(end.AddDays(-3), new TimeOnly(8, 59)));
        await Step3SweepNotificationsAsync();
        Assert.IsFalse((await CX02a1InboxAsync(talia.Client)).Any(item => item.Kind == "EnrollmentEndingSoon"), "Not before 09:00.");
        RequiredTestClock.Set(CX02a1At(end.AddDays(-3), new TimeOnly(9, 0)));
        await Step3SweepNotificationsAsync();
        var endingSoon = (await CX02a1InboxAsync(talia.Client)).Single(item => item.Kind == "EnrollmentEndingSoon");
        Assert.AreEqual(("Your plan ends soon", CX02a1EndingSoonBody), (endingSoon.Title, endingSoon.Body));
        Assert.AreEqual(
            "commercial.trainee-enrollment-ending-soon v1",
            (await N9d1bTemplatesAsync("EnrollmentEndingSoon", talia.UserId)).Single());

        // The day it ends, at 09:00.
        RequiredTestClock.Set(CX02a1At(end, new TimeOnly(9, 0)));
        await Step3SweepNotificationsAsync();
        var ended = (await CX02a1InboxAsync(talia.Client)).Single(item => item.Kind == "EnrollmentExpired");
        Assert.AreEqual(("Your plan has ended", CX02a1EndedBody), (ended.Title, ended.Body));
        Assert.AreEqual("commercial.trainee-enrollment-expired v1", (await N9d1bTemplatesAsync("EnrollmentExpired", talia.UserId)).Single());

        // No "Your plan has started", and no notice names the plan, its price or a day.
        var all = await CX02a1InboxAsync(talia.Client);
        Assert.IsFalse(all.Any(item => item.Kind is "EnrollmentActivated" or "PaymentRequired"));
        foreach (var notice in all)
        {
            foreach (var word in new[] { N9c1PlanName, "Pro", "47", "USD", end.ToString("MMMM", CultureInfo.InvariantCulture) })
            {
                Assert.DoesNotContain(word, notice.Title + " " + notice.Body, StringComparison.Ordinal, $"{notice.Kind} says '{word}'.");
            }
        }
    }

    // ---------- 2. a plan of a tier followed by another ----------

    [TestMethod]
    public async Task CX02a1APlanOfATierFollowedByAnotherIsNotToldItEndsWhileOneFollowedByAnUnpaidPlanIs()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-next");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-next-talia@example.test", "Talia", "Wexford");
        using var corin = await N9a1TraineeAsync(house.TenantId, "cx02a1-next-corin@example.test", "Corin", "Ashgrove");
        var taliasFirst = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var corinsFirst = (await N9c1AskAndBookAsync(space, corin)).Outcome!.EnrollmentId!.Value;

        // Ten days in, Talia books her next Pro+ from the day the first ends; Corin's next waits for its payment.
        N9b1FSetHouseDay(today.AddDays(10));
        var taliasNext = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        await AssertStatusAsync(
            await N9c1EnrollAsync(house.Owner, corin.ProfileId, space.OfferId, today.AddDays(28), Guid.NewGuid()),
            HttpStatusCode.OK);

        // Three days before the first plans end: Talia's is not told it ends soon, for her next ends later; Corin's is,
        // for a plan waiting for payment holds nothing.
        N9b1FSetHouseDay(today.AddDays(25));
        await Step3SweepNotificationsAsync();
        Assert.AreEqual(CX02a1Dropped, await CX02a1DeliveryAsync("EnrollmentEndingSoon", taliasFirst));
        Assert.AreEqual(CX02a1Delivered, await CX02a1DeliveryAsync("EnrollmentEndingSoon", corinsFirst));

        // The day they end: Talia's next grants that day, so hers is not told it ended; Corin's is.
        N9b1FSetHouseDay(today.AddDays(28));
        await Step3SweepNotificationsAsync();
        Assert.AreEqual(CX02a1Dropped, await CX02a1DeliveryAsync("EnrollmentExpired", taliasFirst));
        Assert.AreEqual(CX02a1Delivered, await CX02a1DeliveryAsync("EnrollmentExpired", corinsFirst));

        // Talia's next, with nothing after it, is told both.
        N9b1FSetHouseDay(today.AddDays(53));
        await Step3SweepNotificationsAsync();
        Assert.AreEqual(CX02a1Delivered, await CX02a1DeliveryAsync("EnrollmentEndingSoon", taliasNext));
        N9b1FSetHouseDay(today.AddDays(56));
        await Step3SweepNotificationsAsync();
        Assert.AreEqual(CX02a1Delivered, await CX02a1DeliveryAsync("EnrollmentExpired", taliasNext));
        Assert.AreEqual(
            "EnrollmentEndingSoon EnrollmentExpired HousePlanBooked HousePlanBooked",
            string.Join(' ', (await CX02a1InboxAsync(talia.Client)).Select(item => item.Kind).Order()));
    }

    // ---------- 3. a cancelled plan ----------

    [TestMethod]
    public async Task CX02a1ACancelledPlanOfATraineeIsToldSoAloneWhileACoachsClientAndATraineeWhoLeftAreNot()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-cancel");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-cancel-talia@example.test", "Talia", "Wexford");
        using var corin = await N9a1TraineeAsync(house.TenantId, "cx02a1-cancel-corin@example.test", "Corin", "Ashgrove");
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Owner, rita, house.TenantId, "cx02a1-cancel-rita@example.test", "Rita", "Daher");
        var ritaUserId = await N9a1UserIdAsync(rita);

        // Talia's plan is cancelled before anything of it went out: its notices are withdrawn and one says it was cancelled.
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var now = RequiredTestClock.UtcNow;
        await N9c3SStatusAsync(house.Owner, talia.ProfileId, plan, "cancel");
        var end = $"{today.AddDays(28):yyyy-MM-dd}";
        var soon = $"{today.AddDays(25):yyyy-MM-dd}";
        Assert.AreEqual(
            string.Join(
                '\n',
                $"HousePlanBooked {talia.UserId} {CX02a1Local(now)} house-plan-booked:{plan:N}:v1 clientProfileId,enrollmentId,schemaVersion Cancelled",
                $"HousePlanCancelled {talia.UserId} {CX02a1Local(now)} enrollment:{plan:N}:cancelled:v1 clientProfileId,enrollmentId,schemaVersion",
                $"EnrollmentEndingSoon {talia.UserId} {soon} 09:00 enrollment:{plan:N}:ending-soon:v1 clientProfileId,enrollmentId,schemaVersion,traineeWording Cancelled",
                $"EnrollmentExpired {talia.UserId} {end} 09:00 enrollment:{plan:N}:expired:v1 clientProfileId,enrollmentId,schemaVersion,traineeWording Cancelled"),
            await CX02a1NoticesAboutAsync(plan));
        await Step3SweepNotificationsAsync();
        var told = await CX02a1InboxAsync(talia.Client);
        Assert.AreEqual(
            "HousePlanCancelled: TB Gym cancelled your plan / " + CX02a1CancelledBody,
            string.Join('\n', told.Select(item => $"{item.Kind}: {item.Title} / {item.Body}")));
        Assert.AreEqual("commercial.house-plan-cancelled v1", (await N9d1bTemplatesAsync("HousePlanCancelled", talia.UserId)).Single());

        // Days later nothing more of it goes out.
        N9b1FSetHouseDay(today.AddDays(28));
        await Step3SweepNotificationsAsync();
        Assert.HasCount(1, await CX02a1InboxAsync(talia.Client));

        // A session pack of hers, cancelled, keeps a pack's way: nothing says it was cancelled (SES-009).
        var packProduct = await B10bPackProductAsync(house.Owner, "CX02a1 Sessions", B10bPackOffer(5, 60, 0m));
        var pack = await A7EnrollAsync(house.Owner, talia.ProfileId, packProduct.Offers[0].Id, today.AddDays(28));
        await N9c3SStatusAsync(house.Owner, talia.ProfileId, pack.Id, "cancel");
        Assert.AreEqual(0L, await N9a1QueuedAsync("HousePlanCancelled", "AggregateId", pack.Id));

        // Corin's plan ends with his relationship when he leaves: nothing says it was cancelled.
        N9b1FSetHouseDay(today.AddDays(30));
        var corinsPlan = (await N9c1AskAndBookAsync(space, corin)).Outcome!.EnrollmentId!.Value;
        await Step3SweepNotificationsAsync();
        await N9a1LeaveAsync(corin.Client, "Moving to another city");
        Assert.AreEqual(EnrollmentStatus.Cancelled, (await N9b1FRowsAsync(corin.ProfileId)).Single(item => item.Id == corinsPlan).Status);
        Assert.AreEqual(0L, await N9a1QueuedAsync("HousePlanCancelled", "RecipientUserId", corin.UserId));

        // Rita, a client the Owner invited, keeps the coach's way: her plan cancelled tells her nothing of it.
        var product = await A7ProductAsync(house.Owner, "CX02a1 Coached Plan", 23.17m, 4, "Training");
        var ritasPlan = await A7EnrollAsync(house.Owner, ritaId, product.Offers[0].Id, today.AddDays(30));
        await N9c3SStatusAsync(house.Owner, ritaId, ritasPlan.Id, "cancel");
        Assert.AreEqual(0L, await N9a1QueuedAsync("HousePlanCancelled", "RecipientUserId", ritaUserId));
        var ritas = (await CX02a1NoticesAboutAsync(ritasPlan.Id)).Split('\n');
        Assert.AreEqual(
            "PaymentRequired EnrollmentEndingSoon EnrollmentExpired",
            string.Join(' ', ritas.Select(line => line.Split(' ')[0])),
            "Rita's plan's own three notices, and nothing more.");
        Assert.IsTrue(ritas.All(line => line.EndsWith(" Cancelled", StringComparison.Ordinal) && !line.Contains("traineeWording", StringComparison.Ordinal)));
    }

    [TestMethod]
    public async Task CX02a1TwoStaffClosingOneAskAtOnceTellTheTraineeOnce()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-closing", withCoach: true);
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-closing-talia@example.test", "Talia", "Wexford");
        var ask = await N9c1AskedAsync(talia.Client, space.OfferId);
        var url = $"{N9c1StaffUrl(talia.ProfileId)}/{ask.Id}/close";

        // The Owner's closing is held at its insert, holding the trainee's record; the Coach's waits on that lock and then
        // finds the ask closed.
        await RefreshCsrfAsync(house.Owner);
        await RefreshCsrfAsync(house.Coach!);
        RequiredInsertBarrier.Arm("subscriptions.\"HousePlanAskOutcomes\"", 2);
        HttpResponseMessage byOwner;
        HttpResponseMessage byCoach;
        try
        {
            var owner = house.Owner.PostAsJsonAsync(url, new { reason = "No transfer arrived." });
            if (await Task.WhenAny(owner, RequiredInsertBarrier.ArrivedAsync(1)) == owner)
            {
                Assert.Fail($"The Owner's closing ended before its insert: {(await owner).StatusCode}.");
            }

            var coach = house.Coach!.PostAsJsonAsync(url, new { reason = "No transfer arrived." });
            await N9b1FAwaitLockWaitAsync("house-plan-close", coach);
            RequiredInsertBarrier.Disarm();
            byOwner = await owner;
            byCoach = await coach;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the Owner's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(byOwner, HttpStatusCode.OK);
        Assert.IsTrue(byCoach.StatusCode is HttpStatusCode.OK or HttpStatusCode.Conflict, $"{byCoach.StatusCode}");
        Assert.AreEqual(1L, await N9c1OutcomesOfAsync(talia.ProfileId));
        Assert.AreEqual(
            $"HousePlanAskClosed {talia.UserId} {CX02a1Local(RequiredTestClock.UtcNow)} house-plan-ask-closed:{ask.Id:N}:v1 askId,clientProfileId,schemaVersion",
            await CX02a1NoticesAboutAsync(ask.Id));
        Assert.AreEqual(1, await CX02a1PlanNoticesToAsync(talia.UserId));
    }

    [TestMethod]
    public async Task CX02a1TwoCancelsOfOnePlanAtOnceTellTheTraineeOnceAndAnswerTheSecondWithAConflict()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-cancels");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-cancels-talia@example.test", "Talia", "Wexford");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var version = (await ReadSliceAsync<ClientCommercialOverview>(house.Owner, $"/api/commercial/clients/{talia.ProfileId}"))
            .Enrollments.Single(item => item.Id == plan).Version;
        var url = $"/api/commercial/enrollments/{plan}/cancel";
        var body = new { reason = "Booked twice", version };

        // A double tap: both cancels are held at the insert of the notice that tells the trainee, then let go together.
        // One wins; the other meets the winner's notice or its new version, and either way is told the plan changed.
        await RefreshCsrfAsync(house.Owner);
        RequiredInsertBarrier.Arm("notifications.\"OutboxItems\"", 2);
        HttpResponseMessage[] answers;
        try
        {
            var first = house.Owner.PostAsJsonAsync(url, body);
            if (await Task.WhenAny(first, RequiredInsertBarrier.ArrivedAsync(1)) == first)
            {
                Assert.Fail($"The first cancel ended before its insert: {(await first).StatusCode}.");
            }

            var second = house.Owner.PostAsJsonAsync(url, body);
            answers = await Task.WhenAll(first, second);
            Assert.AreEqual(2, RequiredInsertBarrier.Arrived, "Both cancels were held at the notice's insert.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        var won = answers.Where(answer => answer.StatusCode == HttpStatusCode.OK).ToArray();
        Assert.HasCount(1, won, string.Join(' ', answers.Select(answer => answer.StatusCode)));
        Assert.AreEqual(
            ("concurrency_conflict", "The enrollment was changed by another request."),
            await A7ConflictAsync(answers.Single(answer => answer.StatusCode != HttpStatusCode.OK)));
        Assert.AreEqual(
            $"HousePlanCancelled {talia.UserId} {CX02a1Local(RequiredTestClock.UtcNow)} enrollment:{plan:N}:cancelled:v1 clientProfileId,enrollmentId,schemaVersion",
            (await CX02a1NoticesAboutAsync(plan)).Split('\n').Single(line => line.StartsWith("HousePlanCancelled ", StringComparison.Ordinal)));
        Assert.AreEqual(EnrollmentStatus.Cancelled, (await N9b1FRowsAsync(talia.ProfileId)).Single(item => item.Id == plan).Status);
    }

    // ---------- 4. who hears it ----------

    [TestMethod]
    public async Task CX02a1TheHousesNoticesReachOnlyATraineeStillThereUnblockedAndInTheHouse()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-who");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-talia@example.test", "Talia", "Wexford");
        using var corin = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-corin@example.test", "Corin", "Ashgrove");
        using var dana = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-dana@example.test", "Dana", "Fairbrook");
        using var emil = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-emil@example.test", "Emil", "Thornbury");

        // Talia's plan is booked, then her relationship blocked; Corin's ask is closed, then he is blocked.
        var taliasPlan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        var corinsAsk = await N9c1AskedAsync(corin.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, corin.ProfileId, corinsAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        await N9c1RelationshipAsync(house.Owner, corin.ProfileId, "block");

        // Dana's ask is closed, then she leaves.
        var danasAsk = await N9c1AskedAsync(dana.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, dana.ProfileId, danasAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        await N9a1LeaveAsync(dana.Client, "Training at another gym");
        await Step3SweepNotificationsAsync();
        Assert.AreEqual("InApp Suppressed notification-relationship-blocked", await CX02a1DeliveryAsync("HousePlanBooked", taliasPlan));
        Assert.AreEqual("InApp Suppressed notification-relationship-blocked", await CX02a1DeliveryAsync("HousePlanAskClosed", corinsAsk.Id));
        var danas = await CX02a1DeliveryAsync("HousePlanAskClosed", danasAsk.Id);
        Assert.IsTrue(
            danas is "InApp Suppressed notification-membership-inactive" or CX02a1Dropped,
            $"A trainee who left is told nothing: {danas}");

        // Emil's plan is booked, and the space stops being the house before it goes out (its guard set aside for it).
        var emilsPlan = (await N9c1AskAndBookAsync(space, emil)).Outcome!.EnrollmentId!.Value;
        await Phase6ExecuteAsync(
            """
            ALTER TABLE tenancy."Tenants" DISABLE TRIGGER "TR_Tenants_HouseMark";
            UPDATE tenancy."Tenants" SET "IsHouse" = false WHERE "Id" = @id;
            ALTER TABLE tenancy."Tenants" ENABLE TRIGGER "TR_Tenants_HouseMark";
            """,
            ("id", house.TenantId));
        await Step3SweepNotificationsAsync();
        await Phase6ExecuteAsync("""UPDATE tenancy."Tenants" SET "IsHouse" = true WHERE "Id" = @id""", ("id", house.TenantId));
        Assert.AreEqual(CX02a1Dropped, await CX02a1DeliveryAsync("HousePlanBooked", emilsPlan), "Nobody outside the house is told.");
        Assert.AreEqual(
            0L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM notifications."Notifications" WHERE "TenantId" = @id AND "Kind" IN ('HousePlanBooked', 'HousePlanAskClosed')""",
                house.TenantId));

        // A notice queued to someone the record no longer names is not delivered, whatever its kind.
        using var gina = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-gina@example.test", "Gina", "Holloway");
        var ginasPlan = (await N9c1AskAndBookAsync(space, gina)).Outcome!.EnrollmentId!.Value;
        var ginasAsk = await N9c1AskedAsync(gina.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, gina.ProfileId, ginasAsk.Id, "Booked already."), HttpStatusCode.OK);
        await CX02a1RewriteIntentAsync(
            """
            UPDATE notifications."OutboxItems" SET "RecipientUserId" = @other
            WHERE "RecipientUserId" = @id AND "Kind" IN ('HousePlanBooked', 'HousePlanAskClosed')
            """,
            ("id", gina.UserId),
            ("other", emil.UserId));
        await Step3SweepNotificationsAsync();
        Assert.AreEqual("InApp Suppressed notification-recipient-unlinked", await CX02a1DeliveryAsync("HousePlanBooked", ginasPlan));
        Assert.AreEqual("InApp Suppressed notification-recipient-unlinked", await CX02a1DeliveryAsync("HousePlanAskClosed", ginasAsk.Id));

        // A notice whose payload does not name its own ask is never delivered.
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx02a1-who-farah@example.test", "Farah", "Saleh");
        var farahsAsk = await N9c1AskedAsync(farah.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, farah.ProfileId, farahsAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        await CX02a1RewriteIntentAsync(
            """
            UPDATE notifications."OutboxItems" SET "PayloadJson" = jsonb_set("PayloadJson", '{askId}', to_jsonb(@other::text))
            WHERE "AggregateId" = @id AND "Kind" = 'HousePlanAskClosed'
            """,
            ("id", farahsAsk.Id),
            ("other", corinsAsk.Id.ToString()));
        await Step3SweepNotificationsAsync();
        StringAssert.StartsWith(await CX02a1DeliveryAsync("HousePlanAskClosed", farahsAsk.Id), "InApp DeadLettered");
        Assert.IsFalse((await CX02a1InboxAsync(farah.Client)).Any(item => item.Kind == "HousePlanAskClosed"));

        // Hugo's ask is closed, then he leaves and signs up again the next house week before it goes out: he is a member
        // again, with a new record beside the ended one the notice names (ADR 0027), and is told nothing of the old one.
        const string hugosEmail = "cx02a1-who-hugo@example.test";
        using var hugo = await N9a1TraineeAsync(house.TenantId, hugosEmail, "Hugo", "Lindqvist");
        var hugosAsk = await N9c1AskedAsync(hugo.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, hugo.ProfileId, hugosAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        await N9a1LeaveAsync(hugo.Client, "Trying it alone");
        N9b1PNextHouseWeek();
        var back = await N9a1SignUpAsync(hugo.Client, hugosEmail, "Hugo", "Lindqvist");
        await AssertStatusAsync(back, HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<N9a1Answer>(back)).Joined);
        Assert.HasCount(2, (await N9a1PersonAsync(hugosEmail)).Profiles);
        await Step3SweepNotificationsAsync();
        Assert.AreEqual("InApp Suppressed notification-state-changed", await CX02a1DeliveryAsync("HousePlanAskClosed", hugosAsk.Id));
        Assert.IsFalse((await CX02a1InboxAsync(hugo.Client)).Any(item => item.Kind == "HousePlanAskClosed"));
    }

    [TestMethod]
    public async Task CX02a1AHouseNoticeToAnotherWorkspacesClientOrNamingTheirRecordIsNeverDelivered()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-apart");
        var house = space.House;
        using var hana = await N9a1TraineeAsync(house.TenantId, "cx02a1-apart-hana@example.test", "Hana", "Mercer");
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx02a1-apart-coach@example.test", "Apart Coach", "CX02a1 Apart");
        using var client = CreateClient();
        var clientsProfile = await InviteAndAcceptAsync(coach, client, "cx02a1-apart-client@example.test", newAccount: true);
        var clientsUser = await N9a1UserIdAsync(client);
        var clientsPlan = await CreateFreeTrainingEnrollmentAsync(coach, clientsProfile, today);

        // Hana's plan is booked and a later ask of hers closed. The booked notice is then addressed to a client of another
        // workspace, never a member of the house; the closed one names that client's record, and the booked one their plan.
        var plan = (await N9c1AskAndBookAsync(space, hana)).Outcome!.EnrollmentId!.Value;
        var ask = await N9c1AskedAsync(hana.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, hana.ProfileId, ask.Id, "Booked already."), HttpStatusCode.OK);
        await CX02a1RewriteIntentAsync(
            """
            UPDATE notifications."OutboxItems" SET "RecipientUserId" = @user,
                "PayloadJson" = jsonb_set(jsonb_set("PayloadJson", '{clientProfileId}', to_jsonb(@profile::text)), '{enrollmentId}', to_jsonb(@plan::text))
            WHERE "AggregateId" = @id AND "Kind" = 'HousePlanBooked'
            """,
            ("id", plan),
            ("user", clientsUser),
            ("profile", clientsProfile.ToString()),
            ("plan", clientsPlan.Id.ToString()));
        await CX02a1RewriteIntentAsync(
            """
            UPDATE notifications."OutboxItems" SET "PayloadJson" = jsonb_set("PayloadJson", '{clientProfileId}', to_jsonb(@profile::text))
            WHERE "AggregateId" = @id AND "Kind" = 'HousePlanAskClosed'
            """,
            ("id", ask.Id),
            ("profile", clientsProfile.ToString()));
        await Step3SweepNotificationsAsync();

        // The house reads only its own records: neither notice reaches anyone, in either workspace.
        foreach (var (kind, aggregate) in new[] { ("HousePlanBooked", plan), ("HousePlanAskClosed", ask.Id) })
        {
            var delivery = await CX02a1DeliveryAsync(kind, aggregate);
            Assert.IsTrue(
                delivery.StartsWith("InApp Suppressed ", StringComparison.Ordinal) || delivery.StartsWith("InApp DeadLettered", StringComparison.Ordinal),
                $"{kind}: {delivery}");
        }

        Assert.AreEqual(
            0L,
            await A7ScalarAsync(
                """SELECT count(*) FROM notifications."Notifications" WHERE "Kind" IN ('HousePlanBooked', 'HousePlanAskClosed', 'HousePlanCancelled')"""));
        Assert.IsFalse((await CX02a1InboxAsync(client)).Any(item => item.Kind.StartsWith("HousePlan", StringComparison.Ordinal)));
        Assert.IsEmpty(await CX02a1InboxAsync(hana.Client));
    }

    // ---------- 5. TB Gym's words for a plan started, renewed, ending and ended ----------

    [TestMethod]
    public async Task CX02a1APlanStartedRenewedEndingAndEndedSpeaksAsTbGymToATraineeWithMaxKeepingTheCoachForAStart()
    {
        const decimal price = 37.43m;
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx02a1-voice");
        var house = space.House;
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx02a1-voice-farah@example.test", "Farah", "Saleh");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx02a1-voice-maya@example.test", "Maya", "Rahman");
        await N9c5OnMaxAsync(space, maya);
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "cx02a1-voice-rita@example.test", "Rita", "Daher");
        var ritaUserId = await N9a1UserIdAsync(rita);

        // Start a plan with no price for Farah: it starts at once, told in TB Gym's words.
        var starter = await N9b1FProductAsync(house.Owner, "CX02a1 Starter", 4, 0m, null);
        var starterPlan = await A7EnrollAsync(house.Owner, farah.ProfileId, starter.Offers[0].Id, today);
        Assert.AreEqual(EnrollmentStatus.Active, starterPlan.StoredStatus);

        // A priced plan for each, then its whole price: it starts on the payment.
        var library = await A7ProductAsync(house.Owner, "CX02a1 Video Library", price, 4, "ResourceLibrary");
        var people = new (HttpClient Client, Guid ProfileId, Guid UserId, bool Trainee, bool CoachedByMax, string Who)[]
        {
            (farah.Client, farah.ProfileId, farah.UserId, true, false, "Farah, on Free"),
            (maya.Client, maya.ProfileId, maya.UserId, true, true, "Maya, on Max"),
            (rita, ritaId, ritaUserId, false, false, "Rita, a coach's client"),
        };
        var plans = new Dictionary<Guid, Guid>();
        foreach (var person in people)
        {
            var plan = await A7EnrollAsync(house.Owner, person.ProfileId, library.Offers[0].Id, today);
            await A7PayAsync(house.Owner, plan.Id, price, today, Guid.NewGuid());
            plans[person.UserId] = plan.Id;
        }

        await Step3SweepNotificationsAsync();
        foreach (var (client, _, userId, trainee, coachedByMax, who) in people)
        {
            var started = (await CX02a1InboxAsync(client)).Where(item => item.Kind == "EnrollmentActivated").ToArray();
            var tbGym = trainee && !coachedByMax;
            Assert.IsTrue(
                started.All(item => (item.Title, item.Body) == ("Your plan has started",
                    tbGym ? "Open Today to start using it." : "Open Today to see what your coach has set up for you.")),
                who);
            CollectionAssert.AreEqual(
                Enumerable.Repeat(tbGym ? "commercial.trainee-enrollment-activated v1" : "commercial.enrollment-activated v2", userId == farah.UserId ? 2 : 1).ToArray(),
                await N9d1bTemplatesAsync("EnrollmentActivated", userId),
                who);
            Assert.AreEqual(
                tbGym ? "clientProfileId,enrollmentId,schemaVersion,traineeWording" : "clientProfileId,enrollmentId,schemaVersion",
                await R51cPayloadKeysAsync(plans[userId], "EnrollmentActivated"),
                who);
        }

        // The staff renew each from its end: every self-directed trainee, Max included, hears TB Gym set it up.
        foreach (var person in people)
        {
            await AssertStatusAsync(
                await N9c5PRenewAsync(house.Owner, plans[person.UserId], library.Offers[0].Id, today.AddDays(28)),
                HttpStatusCode.OK);
        }

        await Step3SweepNotificationsAsync();
        foreach (var (client, _, userId, trainee, _, who) in people)
        {
            var renewed = (await CX02a1InboxAsync(client)).Single(item => item.Kind == "EnrollmentRenewed");
            Assert.AreEqual(
                trainee
                    ? ("TB Gym set up your next plan", "It follows on from this one. Open Membership to see where your plan stands.")
                    : ("Your coach set up your next plan", "It follows on from this one. Open My plan to see where your plan stands."),
                (renewed.Title, renewed.Body),
                who);
            CollectionAssert.AreEqual(
                new[] { trainee ? "commercial.trainee-enrollment-renewed v1" : "commercial.enrollment-renewed v3" },
                await N9d1bTemplatesAsync("EnrollmentRenewed", userId),
                who);
        }

        // Ending soon and ended: TB Gym's words to both trainees (Maya's Max says so too), the coach's to Rita.
        foreach (var (day, kind, traineeKey, coachKey) in new[]
        {
            (today.AddDays(25), "EnrollmentEndingSoon", "commercial.trainee-enrollment-ending-soon v1", "commercial.enrollment-ending-soon v2"),
            (today.AddDays(28), "EnrollmentExpired", "commercial.trainee-enrollment-expired v1", "commercial.enrollment-expired v2"),
        })
        {
            N9b1FSetHouseDay(day);
            await Step3SweepNotificationsAsync();
            foreach (var (_, _, userId, trainee, _, who) in people)
            {
                // Farah: the starter and the library; Maya: Max and the library; Rita: the library.
                CollectionAssert.AreEqual(
                    Enumerable.Repeat(trainee ? traineeKey : coachKey, trainee ? 2 : 1).ToArray(),
                    await N9d1bTemplatesAsync(kind, userId),
                    $"{who}: {kind}");
            }
        }
    }

    // ---------- 6. email ----------

    [TestMethod]
    public async Task CX02a1EmailTheHousesNoticesFollowTheTraineesOwnSwitchWithTheGenericWords()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-mail");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx02a1-mail-talia@example.test", "Talia", "Wexford");
        using var corin = await N9a1TraineeAsync(house.TenantId, "cx02a1-mail-corin@example.test", "Corin", "Ashgrove");
        using var dana = await N9a1TraineeAsync(house.TenantId, "cx02a1-mail-dana@example.test", "Dana", "Fairbrook");
        await CX02a1ServiceEmailAsync(talia.Client, true);
        await CX02a1ServiceEmailAsync(dana.Client, true);

        // Talia's plan is booked, then cancelled; Corin, who never turned email on, has his ask closed; Dana has hers
        // closed and turns email off before it goes out.
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        await Step3SweepNotificationsAsync();
        await N9c3SStatusAsync(house.Owner, talia.ProfileId, plan, "cancel");
        var corinsAsk = await N9c1AskedAsync(corin.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, corin.ProfileId, corinsAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        var danasAsk = await N9c1AskedAsync(dana.Client, space.OfferId);
        await AssertStatusAsync(await N9c1CloseAsync(house.Owner, dana.ProfileId, danasAsk.Id, "No transfer arrived."), HttpStatusCode.OK);
        await CX02a1ServiceEmailAsync(dana.Client, false);
        await Step3SweepNotificationsAsync();

        var booked = (await N9d1bOutboxIdsAsync("HousePlanBooked", plan)).Single();
        var cancelled = (await N9d1bOutboxIdsAsync("HousePlanCancelled", plan)).Single();
        CollectionAssert.AreEqual(new[] { "Email Materialized -", CX02a1Delivered }, await N9d1bDeliveriesAsync(booked));
        CollectionAssert.AreEqual(new[] { "Email Materialized -", CX02a1Delivered }, await N9d1bDeliveriesAsync(cancelled));
        CollectionAssert.AreEqual(
            new[] { CX02a1Delivered },
            await N9d1bDeliveriesAsync((await N9d1bOutboxIdsAsync("HousePlanAskClosed", corinsAsk.Id)).Single()),
            "No email was planned for Corin.");
        CollectionAssert.AreEqual(
            new[] { "Email Suppressed notification-email-opted-out", CX02a1Delivered },
            await N9d1bDeliveriesAsync((await N9d1bOutboxIdsAsync("HousePlanAskClosed", danasAsk.Id)).Single()),
            "Dana's own switch, turned off later, stops it.");

        // The emails say only that something is waiting: nothing of the plan, the ask or the house's words.
        var mails = RequiredFactory.Services.GetRequiredService<CapturedNotificationEmailTransport>().Captured
            .Where(mail => mail.OutboxItemId == booked || mail.OutboxItemId == cancelled)
            .ToArray();
        Assert.HasCount(2, mails);
        foreach (var mail in mails)
        {
            Assert.AreEqual("cx02a1-mail-talia@example.test", mail.RecipientAddress);
            Assert.AreEqual(NotificationTemplateCatalog.ServiceEmailV1.Title, mail.Subject);
            foreach (var word in new[] { "booked", "cancelled", "Membership", N9c1PlanName, "47", "Wexford" })
            {
                Assert.DoesNotContain(word, mail.Subject + " " + mail.TextBody, StringComparison.OrdinalIgnoreCase, word);
            }
        }
    }

    // ---------- 7. the migration ----------

    [TestMethod]
    public async Task CX02a1TheMigrationRevertsWhileNoTraineeWasToldAndRefusesOnceOneWas()
    {
        const string kindsSql =
            """
            SELECT count(*) FROM pg_constraint
            WHERE conname = 'CK_NotificationOutboxItems_Vocabulary'
              AND pg_get_constraintdef(oid) LIKE '%HousePlanBooked%'
              AND pg_get_constraintdef(oid) LIKE '%HousePlanAskClosed%'
              AND pg_get_constraintdef(oid) LIKE '%HousePlanCancelled%'
            """;
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx02a1-migration", withCoach: true);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx02a1-migration-talia@example.test", "Talia", "Wexford");
        await N9c1AskedAsync(talia.Client, space.OfferId);
        Assert.AreEqual(1L, await A7ScalarAsync(kindsSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_HousePlanNotices", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With an ask but nothing told: back to the earlier kinds, the ask's notices kept; then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(kindsSql));
        Assert.AreEqual(1L, await A7ScalarAsync("""SELECT count(*) FROM pg_constraint WHERE conname = 'CK_NotificationOutboxItems_Vocabulary'"""));
        Assert.AreEqual(2L, await N9a1QueuedAsync("HousePlanAsked", "AggregateId", talia.ProfileId));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(1L, await A7ScalarAsync(kindsSql));

        // Once a trainee was told, the way back stops with a plain message and the migration stays.
        await N9c1BookedAsync(space.House.Owner, talia.ProfileId, (await N9c1OwnAsync(talia.Client)).Asks.Single().Id, Guid.NewGuid());
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(1L, await A7ScalarAsync(kindsSql));
    }

    // ---------- helpers ----------

    /// <summary>A booked plan's three notices as <see cref="CX02a1NoticesAboutAsync"/> says them.</summary>
    private static string CX02a1BookedNotices(Guid userId, Guid enrollmentId, DateTimeOffset bookedAt, DateOnly endExclusive) =>
        string.Join(
            '\n',
            $"HousePlanBooked {userId} {CX02a1Local(bookedAt)} house-plan-booked:{enrollmentId:N}:v1 clientProfileId,enrollmentId,schemaVersion",
            $"EnrollmentEndingSoon {userId} {endExclusive.AddDays(-3):yyyy-MM-dd} 09:00 enrollment:{enrollmentId:N}:ending-soon:v1 clientProfileId,enrollmentId,schemaVersion,traineeWording",
            $"EnrollmentExpired {userId} {endExclusive:yyyy-MM-dd} 09:00 enrollment:{enrollmentId:N}:expired:v1 clientProfileId,enrollmentId,schemaVersion,traineeWording");

    /// <summary>
    /// Every queued notice about one aggregate, a line each in the order due: its kind, reader, due time on the house's
    /// clock, key and payload's names, and "Cancelled" when withdrawn.
    /// </summary>
    private async Task<string> CX02a1NoticesAboutAsync(Guid aggregateId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT "Kind", "RecipientUserId", "ScheduledAtUtc", "DeduplicationKey", "PayloadJson"::text, "Status"
            FROM notifications."OutboxItems" WHERE "AggregateId" = @id ORDER BY "ScheduledAtUtc", "Kind"
            """;
        command.Parameters.AddWithValue("id", aggregateId);
        var lines = new List<string>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            using var payload = JsonDocument.Parse(reader.GetString(4));
            var names = string.Join(',', payload.RootElement.EnumerateObject().Select(property => property.Name).Order());
            var status = reader.GetString(5) == "Cancelled" ? " Cancelled" : string.Empty;
            lines.Add(
                $"{reader.GetString(0)} {reader.GetGuid(1)} {CX02a1Local(reader.GetFieldValue<DateTimeOffset>(2))} {reader.GetString(3)} {names}{status}");
        }

        return string.Join('\n', lines);
    }

    /// <summary>How many notices of a plan or an ask were ever queued to one reader.</summary>
    private async Task<int> CX02a1PlanNoticesToAsync(Guid recipientUserId) => (int)await Phase6CountAsync(
        RequiredDatabaseConnection,
        $"""SELECT count(*) FROM notifications."OutboxItems" WHERE "RecipientUserId" = @id AND "Kind" IN {CX02a1PlanKindsSql}""",
        recipientUserId);

    /// <summary>The one in-app delivery of the one notice of a kind about an aggregate.</summary>
    private async Task<string> CX02a1DeliveryAsync(string kind, Guid aggregateId) =>
        (await N9d1bDeliveriesAsync((await N9d1bOutboxIdsAsync(kind, aggregateId)).Single())).Single(item => item.StartsWith("InApp ", StringComparison.Ordinal));

    /// <summary>The reader's inbox: its notices of a plan or an ask of their own unless <paramref name="plansOnly"/> is false.</summary>
    private static async Task<RenewalNotice[]> CX02a1InboxAsync(HttpClient reader, bool plansOnly = true) =>
        [
            .. (await RequiredJsonAsync<RenewalInbox>(await reader.GetAsync("/api/notifications"))).Items
                .Where(item => !plansOnly || CX02a1PlanKindsSql.Contains($"'{item.Kind}'", StringComparison.Ordinal)),
        ];

    /// <summary>An instant on the house's clock (Asia/Beirut), to the minute.</summary>
    private static string CX02a1Local(DateTimeOffset instant) =>
        TimeZoneInfo.ConvertTime(instant, TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut"))
            .ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);

    /// <summary>A time of a day on the house's clock, in UTC.</summary>
    private static DateTimeOffset CX02a1At(DateOnly day, TimeOnly time)
    {
        var local = day.ToDateTime(time);
        return new DateTimeOffset(local, TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut").GetUtcOffset(local)).ToUniversalTime();
    }

    /// <summary>
    /// Rewrites a queued notice as a fixture, with the intent's immutability guard off for that one statement and on again
    /// before anything is asserted (three statements, each its own transaction, as the 6B-1 fixtures do).
    /// </summary>
    private async Task CX02a1RewriteIntentAsync(string sql, params (string Name, object Value)[] parameters)
    {
        await Phase6ExecuteAsync("""ALTER TABLE notifications."OutboxItems" DISABLE TRIGGER protect_notification_intent""");
        try
        {
            await Phase6ExecuteAsync(sql, parameters);
        }
        finally
        {
            await Phase6ExecuteAsync("""ALTER TABLE notifications."OutboxItems" ENABLE TRIGGER protect_notification_intent""");
        }
    }

    /// <summary>Turns a member's own service email on or off, from their own session.</summary>
    private static async Task CX02a1ServiceEmailAsync(HttpClient member, bool on)
    {
        var read = await member.GetAsync("/api/notifications/preferences");
        await AssertStatusAsync(read, HttpStatusCode.OK);
        using var current = JsonDocument.Parse(await read.Content.ReadAsStringAsync());
        var root = current.RootElement;
        await RefreshCsrfAsync(member);
        var saved = await member.PutAsJsonAsync("/api/notifications/preferences", new
        {
            emailServiceEnabled = on,
            quietHoursEnabled = root.GetProperty("quietHoursEnabled").GetBoolean(),
            quietHoursStartLocal = root.GetProperty("quietHoursStartLocal").GetString(),
            quietHoursEndLocal = root.GetProperty("quietHoursEndLocal").GetString(),
            idempotencyKey = Guid.NewGuid(),
            version = root.GetProperty("version").GetUInt32(),
        });
        await AssertStatusAsync(saved, HttpStatusCode.OK);
    }
}
