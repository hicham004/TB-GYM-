using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Modules.Clients;
using TB.Gym.SharedKernel;
using ClientEnrollmentView = TB.Gym.Modules.Subscriptions.ClientEnrollmentView;
using CommercialOverview = TB.Gym.Modules.Subscriptions.ClientCommercialOverview;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F11 (SUB-023, ADR 0051; decision C of 2026-12-20): free time after a coaching plan is a free plan
/// the app makes in one step, 1 to 28 days from the day after the plan's last day, opening what the plan opens on exactly
/// those days, with no payment, no money and no sale; refused where the rule says, by whoever may not start a plan, and
/// renewed by the paid plan's option.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task F11FreeTimeRunsOneTo28DaysAfterThePlanOpensItOnThoseDaysAndIsNeitherPaidNorSold()
    {
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "f11-days-owner@example.test", "Hicham Haddad", "F11 Days");
        using var maya = CreateClient();
        var mayaId = await R31InviteAsync(owner, maya, tenant, "f11-days-maya@example.test", "Maya", "Rahman");
        var day0 = TenantToday();
        var product = await A7ProductAsync(owner, "Online Coaching", 130m, 4, "Training");
        var plan = await A7EnrollAsync(owner, mayaId, product.Offers.Single().Id, day0);
        plan = await A7PayAsync(owner, plan.Id, 130m, day0, Guid.NewGuid());

        // 1 to 28 days, or 1 to 4 weeks; 0 and 29 days and 5 weeks are refused, and nothing is made.
        foreach (var (count, unit) in new[] { (0, "Day"), (29, "Day"), (5, "Week") })
        {
            Assert.AreEqual("Choose 1 to 28 days, or 1 to 4 weeks.", await A7FieldErrorAsync(
                await F11GiveAsync(owner, plan, count, unit, Guid.NewGuid()), "durationCount"), $"{count} {unit}");
        }

        // One day while the plan runs starts the day after its last day, at no price, with the plan's features.
        var key = Guid.NewGuid();
        var oneDay = await F11GivenAsync(owner, plan, 1, key);
        Assert.AreEqual((plan.EndDateExclusive, plan.EndDateExclusive.AddDays(1)), (oneDay.StartDate, oneDay.EndDateExclusive));
        Assert.AreEqual(("Online Coaching", "Free time", 0m, "USD"), (oneDay.ProductName, oneDay.OfferLabel, oneDay.PriceAmount, oneDay.PriceCurrency));
        Assert.AreEqual(("Active", 0m, 0m, 0), (oneDay.StoredStatus.ToString(), oneDay.PaidAmount, oneDay.BalanceAmount, oneDay.Payments.Count));
        CollectionAssert.AreEqual(new[] { CoachingFeature.Training }, oneDay.Features.ToArray());
        Assert.AreEqual((plan.Id, plan.Id, plan.OfferId, "Hicham Haddad"),
            (oneDay.FreeTime!.FollowsEnrollmentId, oneDay.FreeTime.PlanEnrollmentId, oneDay.FreeTime.PlanOfferId, oneDay.FreeTime.GivenByName));
        Assert.IsNull(oneDay.RenewedFromEnrollmentId);

        // A retry answers the same row; the same key with another length is another request (SUB-011).
        Assert.AreEqual(oneDay.Id, (await F11GivenAsync(owner, plan, 1, key)).Id);
        Assert.AreEqual("idempotency_key_reused", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 2, "Day", key))).Code);

        // No payment row, no money received and no sale: the paid plan is the month's one sale and its 130 the money.
        Assert.AreEqual(1L, await A7ScalarAsync($"SELECT count(*) FROM subscriptions.\"PaymentRecords\" WHERE \"TenantId\" = '{tenant}'"));
        var month = (await ReadSliceAsync<CoachMonthReportView>(owner, "/api/coach-month")).ThisMonth;
        Assert.AreEqual((1, 130m, 1), (month.PlansSold, month.MoneyReceived.Single().Amount, month.MoneyReceived.Single().PaymentCount));

        // Its option is never for sale: Plans you sell lists the plan's own option alone, and a direct write cannot put it
        // on sale or change what the free time follows.
        Assert.AreEqual(product.Offers.Single().Id, (await A7CatalogProductAsync(owner, product.Id)).Offers.Single().Id);
        Assert.AreEqual(PostgresErrorCodes.CheckViolation, (await A7RefusedAsync(
            $"UPDATE subscriptions.\"ProductOffers\" SET \"IsActive\" = true WHERE \"Id\" = '{oneDay.OfferId}'")).SqlState);
        Assert.AreEqual("55000", (await A7RefusedAsync(
            $"UPDATE subscriptions.\"ClientEnrollments\" SET \"FreeTimeFollowsEnrollmentId\" = NULL, \"FreeTimeGivenByUserId\" = NULL WHERE \"Id\" = '{oneDay.Id}'")).SqlState);

        // The plan opens Training through its last day, the free time on its one day, and nothing the day after.
        RequiredTestClock.Advance(TimeSpan.FromDays(27));
        Assert.AreEqual(plan.Id, (await F11TrainingAsync(owner, mayaId)).EnrollmentId);
        RequiredTestClock.Advance(TimeSpan.FromDays(1));
        var onFreeDay = await F11TrainingAsync(owner, mayaId);
        Assert.AreEqual((true, (Guid?)oneDay.Id), (onFreeDay.IsAllowed, onFreeDay.EnrollmentId));
        RequiredTestClock.Advance(TimeSpan.FromDays(1));
        Assert.IsFalse((await F11TrainingAsync(owner, mayaId)).IsAllowed);

        // Two days after it ended, 28 more days follow that free time from today, through any free time to the paid plan.
        RequiredTestClock.Advance(TimeSpan.FromDays(2));
        var today = day0.AddDays(31);
        var more = await F11GivenAsync(owner, oneDay, 28, Guid.NewGuid());
        Assert.AreEqual((today, today.AddDays(28)), (more.StartDate, more.EndDateExclusive));
        Assert.AreEqual((oneDay.Id, plan.Id, plan.OfferId),
            (more.FreeTime!.FollowsEnrollmentId, more.FreeTime.PlanEnrollmentId, more.FreeTime.PlanOfferId));
        Assert.AreEqual(more.Id, (await F11TrainingAsync(owner, mayaId)).EnrollmentId);
        Assert.AreEqual(0, (await ReadSliceAsync<CoachMonthReportView>(owner, "/api/coach-month")).ThisMonth.PlansSold);

        // Renew goes by the paid plan's option: the next plan follows on from the free time at the paid price.
        await RefreshCsrfAsync(owner);
        var renewed = await owner.PostAsJsonAsync($"/api/commercial/enrollments/{more.Id}/renew", new
        {
            offerId = more.FreeTime.PlanOfferId,
            startDate = more.EndDateExclusive.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
            idempotencyKey = Guid.NewGuid(),
        });
        await AssertStatusAsync(renewed, HttpStatusCode.OK);
        var renewal = await ReadSlicePayloadAsync<ClientEnrollmentView>(renewed);
        Assert.AreEqual((plan.OfferId, 130m, (Guid?)more.Id, more.EndDateExclusive, "PendingPayment"),
            (renewal.OfferId, renewal.PriceAmount, renewal.RenewedFromEnrollmentId, renewal.StartDate, renewal.StoredStatus.ToString()));
        Assert.IsNull(renewal.FreeTime);
    }

    [TestMethod]
    public async Task F11FreeTimeIsRefusedAfterAPackAnUnpaidPausedOrCancelledPlanALaterPlanAnOverlapAndInTheHouse()
    {
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "f11-refused-owner@example.test", "Hicham Haddad", "F11 Refused");
        using var rami = CreateClient();
        var ramiId = await R31InviteAsync(owner, rami, tenant, "f11-refused-rami@example.test", "Rami", "Tabet");
        var day0 = TenantToday();
        var coaching = await A7ProductAsync(owner, "Online Coaching", 130m, 4, "Training");

        // A session pack is no coaching plan.
        var packs = await B10bPackProductAsync(owner, "Studio sessions", B10bPackOffer(5, 30, 0m));
        var pack = await A7EnrollAsync(owner, ramiId, packs.Offers.Single().Id, day0);
        Assert.AreEqual("free_time_not_a_coaching_plan", (await A7ConflictAsync(await F11GiveAsync(owner, pack, 7))).Code);

        // Waiting for payment, then paused.
        var plan = await A7EnrollAsync(owner, ramiId, coaching.Offers.Single().Id, day0);
        Assert.AreEqual("free_time_plan_unpaid", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 7))).Code);
        plan = await A7PayAsync(owner, plan.Id, 130m, day0, Guid.NewGuid());
        plan = await F11StatusAsync(owner, plan, "pause", new { reason = "Injury", version = plan.Version });
        Assert.AreEqual("free_time_plan_paused", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 7))).Code);
        plan = await F11StatusAsync(owner, plan, "resume", new { version = plan.Version });

        // A pack covering Training two days after the plan overlaps the free time; SUB-004 judges, and names it.
        var trainingPacks = await B10bPackProductAsync(owner, "Gym floor sessions", B10bPackOffer(4, 30, 0m, "USD", "Training"));
        var overlapping = await A7EnrollAsync(owner, ramiId, trainingPacks.Offers.Single().Id, plan.EndDateExclusive.AddDays(2));
        var overlap = await A7ConflictAsync(await F11GiveAsync(owner, plan, 7));
        Assert.AreEqual("entitlement_overlap", overlap.Code);
        StringAssert.StartsWith(overlap.Message, "Rami already has Gym floor sessions from ");
        await F11StatusAsync(owner, overlapping, "cancel", new { reason = "Booked by mistake", version = overlapping.Version });

        // A coaching plan booked after it: free time only follows the client's last plan; a cancelled plan takes none.
        var later = await A7EnrollAsync(owner, ramiId, coaching.Offers.Single().Id, plan.EndDateExclusive);
        Assert.AreEqual("free_time_later_plan", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 7))).Code);
        later = await F11StatusAsync(owner, later, "cancel", new { reason = "Changed their mind", version = later.Version });
        Assert.AreEqual("free_time_plan_cancelled", (await A7ConflictAsync(await F11GiveAsync(owner, later, 7))).Code);

        // In the house no plan takes free time, the one that could a moment ago included.
        await N9a1MarkHouseAsync(owner, tenant);
        Assert.AreEqual("free_time_house_plan", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 7))).Code);
        Assert.AreEqual(0L, await A7ScalarAsync(
            $"SELECT count(*) FROM subscriptions.\"ClientEnrollments\" WHERE \"TenantId\" = '{tenant}' AND \"FreeTimeFollowsEnrollmentId\" IS NOT NULL"));
    }

    [TestMethod]
    public async Task F11OnlyWhoMayStartAPlanForTheClientGivesFreeTime()
    {
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "f11-scope-owner@example.test", "Hicham Haddad", "F11 Scope");
        using var lea = CreateClient();
        await JoinAsCoachAsync(owner, lea, "f11-scope-lea@example.test", "Lea Khoury");
        using var maya = CreateClient();
        var mayaId = await R31InviteAsync(owner, maya, tenant, "f11-scope-maya@example.test", "Maya", "Rahman");
        var product = await A7ProductAsync(owner, "Online Coaching", 0m, 4, "Training");
        var plan = await A7EnrollAsync(owner, mayaId, product.Offers.Single().Id, TenantToday());

        // Another coach's client and another workspace's plan are missing ones.
        await AssertStatusAsync(await F11GiveAsync(lea, plan, 7), HttpStatusCode.NotFound);
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "f11-scope-stranger@example.test", "Omar Saleh", "F11 Elsewhere");
        await AssertStatusAsync(await F11GiveAsync(stranger, plan, 7), HttpStatusCode.NotFound);

        // A released client's plans take no change (ADR 0027).
        await ReleaseAsync(owner, mayaId, "Moved away");
        Assert.AreEqual("client_released", (await A7ConflictAsync(await F11GiveAsync(owner, plan, 7))).Code);
        Assert.AreEqual(0L, await A7ScalarAsync(
            $"SELECT count(*) FROM subscriptions.\"ClientEnrollments\" WHERE \"FreeTimeFollowsEnrollmentId\" = '{plan.Id}'"));
    }

    private static async Task<HttpResponseMessage> F11GiveAsync(
        HttpClient staff, ClientEnrollmentView plan, int count, string unit = "Day", Guid? key = null)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync(
            $"/api/commercial/enrollments/{plan.Id}/free-time",
            new { durationCount = count, durationUnit = unit, version = plan.Version, idempotencyKey = key ?? Guid.NewGuid() });
    }

    private static async Task<ClientEnrollmentView> F11GivenAsync(HttpClient staff, ClientEnrollmentView plan, int days, Guid key)
    {
        var response = await F11GiveAsync(staff, plan, days, "Day", key);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<ClientEnrollmentView>(response);
    }

    private static async Task<ClientEnrollmentView> F11StatusAsync(HttpClient staff, ClientEnrollmentView plan, string action, object body)
    {
        await RefreshCsrfAsync(staff);
        var response = await staff.PostAsJsonAsync($"/api/commercial/enrollments/{plan.Id}/{action}", body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<ClientEnrollmentView>(response);
    }

    private static async Task<FeatureAccessDecision> F11TrainingAsync(HttpClient staff, Guid clientId) =>
        (await ReadSliceAsync<CommercialOverview>(staff, $"/api/commercial/clients/{clientId}")).FeatureAccess
            .Single(item => item.Feature == CoachingFeature.Training);
}
