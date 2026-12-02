using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Modules.PlatformBilling;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Manual platform billing (ADR 0028), against PostgreSQL: the monthly invoice from membership history
/// and plan coverage, idempotent issuing, immutability, read-only enforcement, the notice emails, and
/// the platform admin's authorization and operations, and the house, which is not billed (PBL-013).
/// Prices are the seeded placeholder plan: $15 a seat including 5 clients, $2 an extra client, a $10 gym
/// fee from 2 seats, a 30-day trial, due in 7 days, read-only 7 days after that.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private static readonly DateTimeOffset BillingWorkspaceCreated = new(2026, 6, 1, 9, 0, 0, TimeSpan.Zero);
    private static readonly BillingMonth BillingJuly = new(2026, 7);

    [TestMethod]
    public async Task PlatformBillingIssuesOneInvoicePerWorkspaceAndMonthFromSeatsAndCoveredClients()
    {
        RequiredTestClock.Set(BillingWorkspaceCreated);
        using var owner = CreateClient();
        var workspaceId = await RegisterCoachAsync(owner, "bill-owner@example.test", "Bill Owner", "Bill Gym");
        using var coachStays = CreateClient();
        await JoinAsCoachAsync(owner, coachStays, "bill-coach-a@example.test", "Stays Coach");
        using var coachLeavesInJuly = CreateClient();
        var leavesInJuly = await JoinAsCoachAsync(owner, coachLeavesInJuly, "bill-coach-b@example.test", "July Coach");
        using var coachLeavesInJune = CreateClient();
        var leavesInJune = await JoinAsCoachAsync(owner, coachLeavesInJune, "bill-coach-c@example.test", "June Coach");
        using var covered = CreateClient();
        var coveredId = await InviteAndAcceptAsync(owner, covered, "bill-client-a@example.test", true);
        using var cancelled = CreateClient();
        var cancelledId = await InviteAndAcceptAsync(owner, cancelled, "bill-client-b@example.test", true);
        using var neverEnrolled = CreateClient();
        await InviteAndAcceptAsync(owner, neverEnrolled, "bill-client-c@example.test", true);
        using var pausedPartOfJuly = CreateClient();
        var pausedPartOfJulyId = await InviteAndAcceptAsync(owner, pausedPartOfJuly, "bill-client-d@example.test", true);
        using var pausedAllJuly = CreateClient();
        var pausedAllJulyId = await InviteAndAcceptAsync(owner, pausedAllJuly, "bill-client-e@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(owner, coveredId, BillingLocalDate());
        var toCancel = await CreateFreeTrainingEnrollmentAsync(owner, cancelledId, BillingLocalDate());
        var partlyPaused = await CreateFreeTrainingEnrollmentAsync(owner, pausedPartOfJulyId, BillingLocalDate());

        RequiredTestClock.Set(new DateTimeOffset(2026, 6, 10, 9, 0, 0, TimeSpan.Zero));
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PostAsJsonAsync(
                $"/api/commercial/enrollments/{toCancel.Id}/cancel",
                new { reason = "Stopped before July", version = toCancel.Version }),
            HttpStatusCode.OK);
        partlyPaused = await PauseEnrollmentForBillingAsync(owner, partlyPaused);
        var wholeJulyPaused = await CreateFreeTrainingEnrollmentAsync(owner, pausedAllJulyId, BillingLocalDate());
        RequiredTestClock.Set(new DateTimeOffset(2026, 6, 20, 9, 0, 0, TimeSpan.Zero));
        await RemoveCoachForBillingAsync(owner, leavesInJune);
        wholeJulyPaused = await PauseEnrollmentForBillingAsync(owner, wholeJulyPaused);
        RequiredTestClock.Set(new DateTimeOffset(2026, 7, 15, 9, 0, 0, TimeSpan.Zero));
        await RemoveCoachForBillingAsync(owner, leavesInJuly);
        await ResumeEnrollmentForBillingAsync(owner, partlyPaused);

        // Resumed just before the run: the plan is active now, but it was paused for all of July.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 5, 0, TimeSpan.Zero));
        await ResumeEnrollmentForBillingAsync(owner, wholeJulyPaused);
        Assert.AreEqual(
            3L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM subscriptions."EnrollmentStatusChanges" WHERE "EnrollmentId" = @id""",
                wholeJulyPaused.Id),
            "The trigger kept the plan's start, its pause and its resume.");

        // The trigger kept every status each membership entered, with the application's clock.
        Assert.AreEqual(
            2L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM tenancy."MembershipStatusChanges" WHERE "UserId" = @id""",
                leavesInJuly));

        // August 1st: two runs at once still bill July once.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 10, 0, TimeSpan.Zero));
        var runs = await Task.WhenAll(IssueBillingAsync(BillingJuly), IssueBillingAsync(BillingJuly));
        Assert.AreEqual(1, runs.Sum(run => run.Issued));
        Assert.AreEqual(1, runs.Sum(run => run.AlreadyIssued));
        Assert.AreEqual(1, (await IssueBillingAsync(BillingJuly)).AlreadyIssued, "Running it again creates nothing.");
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM billing."Invoices" WHERE "TenantId" = @id""", workspaceId));

        // Owner, the coach who stayed and the coach who left mid-July. Two clients had access in July:
        // the covered one and the one resumed mid-month; the one paused all month is not billed.
        var billing = await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"));
        var invoice = billing.Invoices.Single();
        Assert.AreEqual(3, invoice.Amounts.Seats);
        Assert.AreEqual(2, invoice.Amounts.BillableClients);
        Assert.AreEqual(15, invoice.Amounts.IncludedClients);
        Assert.AreEqual(0, invoice.Amounts.ExtraClients);
        Assert.AreEqual(45.00m, invoice.Amounts.SeatAmount);
        Assert.AreEqual(10.00m, invoice.Amounts.GymFeeAmount);
        Assert.AreEqual(55.00m, invoice.Amounts.Total);
        Assert.AreEqual(1, invoice.PricePlanVersion);
        Assert.AreEqual(new DateOnly(2026, 8, 8), invoice.DueOn);
        Assert.AreEqual(new DateOnly(2026, 8, 15), invoice.ReadOnlyFrom);
        Assert.AreEqual("Open", invoice.Status);
        StringAssert.StartsWith(invoice.ReferenceCode, "TBG-202607-");
        Assert.AreEqual("Active", billing.Status);
        Assert.AreEqual(55.00m, billing.UnpaidTotal);
        Assert.AreEqual(2, billing.CurrentMonth.Amounts.Seats, "August so far: the owner and the coach who stayed.");

        // Only the owner sees billing.
        await AssertStatusAsync(await coachStays.GetAsync("/api/billing"), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await covered.GetAsync("/api/billing"), HttpStatusCode.Forbidden);

        // Another workspace sees none of it, and cannot ask for it by header.
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "bill-stranger@example.test", "Stranger", "Other Gym");
        var theirs = await RequiredJsonAsync<BillingView>(await stranger.GetAsync("/api/billing"));
        Assert.IsEmpty(theirs.Invoices);
        Assert.AreEqual("Trial", theirs.Status);
        Assert.IsTrue(theirs.CurrentMonth.InTrial);
        SetTenant(stranger, workspaceId);
        await AssertStatusAsync(await stranger.GetAsync("/api/billing"), HttpStatusCode.Forbidden);

        // The owner is emailed once, in fixed wording without the amount.
        CapturedNoticeMail.Clear();
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);
        var mail = CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.WorkspaceNotice);
        Assert.AreEqual("bill-owner@example.test", mail.RecipientAddress);
        Assert.AreEqual("Your TB Gym invoice is ready", mail.Subject);
        Assert.DoesNotContain("55", mail.TextBody);

        // Issued means immutable, down to the database.
        await AssertSqlStateAsync("55000", """UPDATE billing."Invoices" SET "Total" = 0 WHERE "Id" = @id""", ("id", invoice.Id));
        await AssertSqlStateAsync("55000", """DELETE FROM billing."Invoices" WHERE "Id" = @id""", ("id", invoice.Id));
        await AssertSqlStateAsync("55000", """UPDATE billing."PricePlans" SET "SeatPrice" = 1""");
        await AssertSqlStateAsync(
            "55000",
            """DELETE FROM tenancy."MembershipStatusChanges" WHERE "UserId" = @id""",
            ("id", leavesInJuly));
        await AssertSqlStateAsync(
            "55000",
            """UPDATE subscriptions."EnrollmentStatusChanges" SET "Status" = 'Active' WHERE "EnrollmentId" = @id""",
            ("id", wholeJulyPaused.Id));
    }

    [TestMethod]
    public async Task PlatformBillingMakesAnUnpaidWorkspaceReadOnlyForStaffOnlyAndPayingRestoresIt()
    {
        RequiredTestClock.Set(BillingWorkspaceCreated);
        using var owner = CreateClient();
        var workspaceId = await RegisterCoachAsync(owner, "ro-owner@example.test", "Read Owner", "Read Gym");
        using var coach = CreateClient();
        await JoinAsCoachAsync(owner, coach, "ro-coach@example.test", "Read Coach");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "ro-client@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(coach, clientId, BillingLocalDate());

        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 10, 0, TimeSpan.Zero));
        await IssueBillingAsync(BillingJuly);
        var invoice = (await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"))).Invoices.Single();
        Assert.AreEqual(40.00m, invoice.Amounts.Total, "2 seats, 1 client within the 10 included, and the gym fee.");
        CapturedNoticeMail.Clear();
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);

        // Two days before it is due: one reminder, once.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 6, 8, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(1, await QueueBillingRemindersAsync());
        Assert.AreEqual(0, await QueueBillingRemindersAsync());
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);

        // The day after it was due: overdue, told once, and the owner is warned before anything locks.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 9, 8, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(1, await QueueBillingRemindersAsync());
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);
        CollectionAssert.AreEqual(
            BillingNoticeSubjects,
            CapturedNoticeMail.Captured.Where(item => item.Scope == ActionMailScopes.WorkspaceNotice).Select(item => item.Subject).ToArray());
        var ownerWarning = await RequiredJsonAsync<BillingAccess>(await owner.GetAsync("/api/billing/access"));
        Assert.IsFalse(ownerWarning.IsReadOnly);
        Assert.IsTrue(ownerWarning.HasOverdueInvoice);
        Assert.AreEqual(new DateOnly(2026, 8, 15), ownerWarning.ReadOnlyFrom);
        var coachWarning = await RequiredJsonAsync<BillingAccess>(await coach.GetAsync("/api/billing/access"));
        Assert.IsFalse(coachWarning.HasOverdueInvoice, "A coach never learns about the bill itself.");
        Assert.IsNull(coachWarning.ReadOnlyFrom);
        await AssertStatusAsync(await InviteForBillingAsync(owner, "ro-before@example.test"), HttpStatusCode.Created);

        // Seven days after the due date: read-only for the owner and coaches, in every module.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 15, 8, 0, 0, TimeSpan.Zero));
        await AssertReadOnlyAsync(await InviteForBillingAsync(owner, "ro-owner-try@example.test"));
        await AssertReadOnlyAsync(await InviteForBillingAsync(coach, "ro-coach-try@example.test"));
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync($"/api/clients/{clientId}/coach-notes", new { notes = "x", version = 1 }));
        // The brand is a staff setting like any other (R3.5a): neither saved nor given a new logo.
        await AssertReadOnlyAsync(await R35aPutBrandAsync(owner, "#15233f", "#ffb48c", null, 0));
        await AssertReadOnlyAsync(await R35aPostLogoAsync(owner, R35aLogoPng(32, 32)));
        // "Can see finished programs" too (critique B19).
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync(B19Url(clientId), new { canSeeFinishedPrograms = false, version = 0u }));
        // Saved replies too (R3.5c): kept replies can still be read, not added to.
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R35cRepliesUrl, new { title = "Hi", body = "Hello" }));
        await AssertStatusAsync(await coach.GetAsync(R35cRepliesUrl), HttpStatusCode.OK);
        // Program drafts too (R4.2a): kept ones can still be read, not started, saved or published.
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R42aDraftsUrl, new { content = new { name = "Plan", weeks = Array.Empty<object>() } }));
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync(R42aDraftUrl(Guid.NewGuid()), new { version = 1 }));
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R42aPublishUrl(Guid.NewGuid()), new { version = 1, replaceNewer = false }));
        await AssertStatusAsync(await coach.GetAsync(R42aDraftsUrl), HttpStatusCode.OK);
        // Meal-plan drafts as well (R4.4a), and the plans and their versions stay readable.
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R44aDraftsUrl, new { content = new { name = "Plan", days = Array.Empty<object>() } }));
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync(R44aDraftUrl(Guid.NewGuid()), new { version = 1 }));
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R44aPublishUrl(Guid.NewGuid()), new { version = 1, replaceNewer = false }));
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R44aDiscardUrl(Guid.NewGuid()), new { version = 1 }));
        await AssertStatusAsync(await coach.GetAsync(R44aDraftsUrl), HttpStatusCode.OK);
        await AssertStatusAsync(await coach.GetAsync(R44aPlanUrl(Guid.NewGuid())), HttpStatusCode.NotFound);
        // Recipes (R4.4b): no new photo or version, while a recipe stays readable.
        await AssertReadOnlyAsync(await R44bPostPhotoAsync(coach));
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(R44bVersionsUrl(Guid.NewGuid()), new { instructions = "x", servings = 1m, ingredients = Array.Empty<object>() }));
        await AssertStatusAsync(await coach.GetAsync(R44bRecipeUrl(Guid.NewGuid())), HttpStatusCode.NotFound);
        // Previewing a week's copies saves nothing, so it is a read sent as POST and stays open (P1).
        await AssertStatusAsync(
            await P1PreviewAsync(coach, P1Request(new { label = "Week 1", isPublished = true, sessions = Array.Empty<object>() }, 1)),
            HttpStatusCode.OK);
        // A program's maxes can be read and an update previewed, and the chart read backwards, while
        // applying an update or renaming the program is staff work like any other write (P2).
        var anyProgram = Guid.NewGuid();
        await AssertStatusAsync(await coach.GetAsync(P2MaxesUrl(anyProgram)), HttpStatusCode.NotFound);
        await AssertStatusAsync(
            await P2PreviewAsync(coach, anyProgram, 1, P2Change(Guid.NewGuid(), value: 120m)),
            HttpStatusCode.NotFound);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync(
                "/api/strength/estimate-max-from-rpe",
                new { load = 110m, repetitions = 5, rpe = 7m, unit = "Kilogram" }),
            HttpStatusCode.OK);
        await AssertReadOnlyAsync(await P2ApplyAsync(
            coach, anyProgram, 1, [P2Change(Guid.NewGuid(), value: 120m)], null, new string('a', 64), Guid.NewGuid()));
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync(
            $"/api/training/mesocycles/{anyProgram}/name",
            new { name = "Late name", version = 1 }));
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PostAsJsonAsync(
            $"/api/commercial/offers/{Guid.NewGuid()}/price-changes",
            new { priceAmount = 275m, version = 1, idempotencyKey = Guid.NewGuid() }));
        await RefreshCsrfAsync(owner);
        await AssertReadOnlyAsync(await owner.PostAsJsonAsync(
            $"/api/commercial/products/{Guid.NewGuid()}/offers",
            new { label = "8 weeks", durationCount = 8, durationUnit = "Week", priceAmount = 275m, priceCurrency = "USD", features = Array.Empty<object>() }));
        await RefreshCsrfAsync(coach);
        await AssertReadOnlyAsync(await coach.PutAsJsonAsync(
            $"/api/commercial/offers/{Guid.NewGuid()}/availability", new { isActive = true, version = 1 }));
        await AssertStatusAsync(await owner.GetAsync("/api/clients"), HttpStatusCode.OK);
        await AssertStatusAsync(await coach.GetAsync($"/api/clients/{clientId}"), HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<BillingAccess>(await coach.GetAsync("/api/billing/access"))).IsReadOnly);
        var locked = await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"));
        Assert.AreEqual("ReadOnly", locked.Status);
        Assert.IsTrue(locked.Invoices.Single().LocksWorkspace);

        // Clients keep full use.
        await RefreshCsrfAsync(client);
        await AssertStatusAsync(
            await client.PostAsJsonAsync("/api/progress/me/bodyweight", Weight(80m, BillingLocalDate().ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture))),
            HttpStatusCode.OK);

        // A coach can still leave an unpaid workspace; resigning is on the reviewed list.
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(await coach.PostAsync("/api/team/me/resign", null), HttpStatusCode.OK);

        // Paying lifts it at once.
        using var admin = await SignInPlatformAdminAsync("ro-admin@example.test");
        await RefreshCsrfAsync(admin);
        await AssertStatusAsync(
            await admin.PostAsJsonAsync(
                $"/api/platform-admin/invoices/{invoice.Id}/payments",
                new { amount = 40.00m, reference = "WHISH-778812", note = "Matched by phone" }),
            HttpStatusCode.OK);
        await AssertStatusAsync(await InviteForBillingAsync(owner, "ro-after@example.test"), HttpStatusCode.Created);
        var paid = await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"));
        Assert.AreEqual("Active", paid.Status);
        Assert.AreEqual("Paid", paid.Invoices.Single().Status);
        Assert.AreEqual("WHISH-778812", paid.Invoices.Single().Payment!.Reference);
        Assert.IsNull(paid.Invoices.Single().Payment!.Note, "The admin's note stays on the admin screen.");
        Assert.AreEqual(0, await QueueBillingRemindersAsync());
        Assert.AreNotEqual(Guid.Empty, workspaceId);
    }

    [TestMethod]
    public async Task PlatformAdminEndpointsAreReachableOnlyByAPlatformAdmin()
    {
        using var anonymous = CreateClient();
        await AssertStatusAsync(await anonymous.GetAsync("/api/platform-admin/workspaces"), HttpStatusCode.Unauthorized);
        // Founding status (notes plan N3a) too.
        await AssertStatusAsync(await anonymous.GetAsync("/api/platform-admin/founding-terms"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await anonymous.PostAsync("/api/platform-admin/founding/check", null), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync($"/api/platform-admin/workspaces/{Guid.NewGuid()}/founding", new { foundingSince = new DateOnly(2026, 6, 1), note = "x" }),
            HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync($"/api/platform-admin/founding/{Guid.NewGuid()}/end", new { reason = "x" }),
            HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync(
                "/api/platform-admin/founding-terms",
                new { clientsWithActivePlan = 1, monthsSinceStart = 0, note = "x", expectedCurrentVersion = 1 }),
            HttpStatusCode.Unauthorized);
        // The certificate record (notes plan N4a) too.
        await AssertStatusAsync(await anonymous.GetAsync("/api/platform-admin/coaches"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync(
                $"/api/platform-admin/coaches/{Guid.NewGuid()}/spaces/{Guid.NewGuid()}/lines",
                new { what = "x", shownOn = new DateOnly(2026, 6, 1) }),
            HttpStatusCode.Unauthorized);
        // Extra included clients (notes plan N11a) too.
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync(
                $"/api/platform-admin/workspaces/{Guid.NewGuid()}/included-client-grants",
                new { clients = 4, startsOn = new DateOnly(2026, 7, 1), endsOnExclusive = new DateOnly(2026, 10, 1), note = "x" }),
            HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PostAsync($"/api/platform-admin/included-client-grants/{Guid.NewGuid()}/revoke", null),
            HttpStatusCode.Unauthorized);
        // The house and its settings (notes plan N9a1) too.
        await AssertStatusAsync(await anonymous.GetAsync("/api/platform-admin/house"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(
            await anonymous.PutAsJsonAsync("/api/platform-admin/house/settings/SignUpsPerWeek", new { value = "5", expectedVersion = 0 }),
            HttpStatusCode.Unauthorized);
        // Closing an account on its person's request (notes plan N9e) too.
        await AssertStatusAsync(
            await anonymous.PostAsJsonAsync(
                "/api/platform-admin/accounts/close",
                new { email = "authz-client@example.test", requestedOn = new DateOnly(2026, 11, 1) }),
            HttpStatusCode.Unauthorized);

        using var owner = CreateClient();
        var workspaceId = await RegisterCoachAsync(owner, "authz-owner@example.test", "Authz Owner", "Authz Gym");
        using var coach = CreateClient();
        await JoinAsCoachAsync(owner, coach, "authz-coach@example.test", "Authz Coach");
        using var client = CreateClient();
        await InviteAndAcceptAsync(owner, client, "authz-client@example.test", true);

        // No workspace role reaches it, whatever workspace header is sent.
        foreach (var caller in new[] { owner, coach, client })
        {
            await AssertStatusAsync(await caller.GetAsync("/api/platform-admin/workspaces"), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.GetAsync($"/api/platform-admin/workspaces/{workspaceId}"), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.GetAsync("/api/platform-admin/price-plans"), HttpStatusCode.Forbidden);
            await RefreshCsrfAsync(caller);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync("/api/platform-admin/price-plans", BillingPlanRequest(1, seatPrice: 1m)),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync("/api/platform-admin/invoices/issue", new { periodStart = (DateOnly?)null }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.GetAsync("/api/platform-admin/founding-terms"), HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync(
                    "/api/platform-admin/founding-terms",
                    new { clientsWithActivePlan = 1, monthsSinceStart = 0, note = "x", expectedCurrentVersion = 1 }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync(
                    $"/api/platform-admin/workspaces/{workspaceId}/founding",
                    new { foundingSince = new DateOnly(2026, 6, 1), note = "Self-marked" }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync($"/api/platform-admin/founding/{Guid.NewGuid()}/end", new { reason = "x" }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.PostAsync("/api/platform-admin/founding/check", null), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.GetAsync("/api/platform-admin/coaches"), HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync(
                    $"/api/platform-admin/coaches/{Guid.NewGuid()}/spaces/{workspaceId}/lines",
                    new { what = "Self-recorded", shownOn = new DateOnly(2026, 6, 1) }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync(
                    $"/api/platform-admin/workspaces/{workspaceId}/included-client-grants",
                    new { clients = 4, startsOn = new DateOnly(2026, 7, 1), endsOnExclusive = new DateOnly(2026, 10, 1), note = "Self-granted" }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsync($"/api/platform-admin/included-client-grants/{Guid.NewGuid()}/revoke", null),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(await caller.GetAsync("/api/platform-admin/house"), HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PutAsJsonAsync("/api/platform-admin/house/settings/SignUpsPerWeek", new { value = "5", expectedVersion = 0 }),
                HttpStatusCode.Forbidden);
            await AssertStatusAsync(
                await caller.PostAsJsonAsync(
                    "/api/platform-admin/accounts/close",
                    new { email = "authz-client@example.test", requestedOn = new DateOnly(2026, 11, 1) }),
                HttpStatusCode.Forbidden);
        }

        // The role cannot be had any other way than the command, which needs a confirmed account.
        var output = new StringWriter();
        Assert.AreEqual(2, await RunPlatformAdminCommandAsync(output, "grant", "nobody@example.test"));
        Assert.AreEqual(2, await RunPlatformAdminCommandAsync(output, "promote", "authz-owner@example.test"));
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(output, "grant", "authz-owner@example.test"));

        // Granted: the same session now reaches it, without a workspace header or with one. The clock
        // moves on a minute so "this month so far" includes the memberships made at its frozen instant.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(1));
        var list = await RequiredJsonAsync<BillingAdminWorkspace[]>(await owner.GetAsync("/api/platform-admin/workspaces"));
        Assert.IsTrue(list.Any(item => item.TenantId == workspaceId && item.Status == "Trial" && item.SeatsThisMonth == 2));
        await AssertStatusAsync(await owner.GetAsync("/api/platform-admin/coaches"), HttpStatusCode.OK);
        await AssertStatusAsync(await coach.GetAsync("/api/platform-admin/workspaces"), HttpStatusCode.Forbidden);
        output = new StringWriter();
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(output, "list"));
        StringAssert.Contains(output.ToString(), "authz-owner@example.test");

        // Revoked: refused from the very next request.
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(new StringWriter(), "revoke", "authz-owner@example.test"));
        var afterRevoke = await owner.GetAsync("/api/platform-admin/workspaces");
        Assert.IsTrue(
            afterRevoke.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden,
            $"A revoked admin was answered {(int)afterRevoke.StatusCode}.");
    }

    [TestMethod]
    public async Task PlatformAdminPublishesPlansVoidsAndReissuesRecordsExactPaymentsAndGrantsDiscounts()
    {
        RequiredTestClock.Set(BillingWorkspaceCreated);
        using var owner = CreateClient();
        var workspaceId = await RegisterCoachAsync(owner, "ops-owner@example.test", "Ops Owner", "Ops Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(owner, client, "ops-client@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(owner, clientId, BillingLocalDate());

        // The admin signs up after July, so their own new workspace is still in its trial.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 10, 0, TimeSpan.Zero));
        using var admin = await SignInPlatformAdminAsync("ops-admin@example.test");
        await RefreshCsrfAsync(admin);
        var ran = await RequiredJsonAsync<BillingRun>(
            await admin.PostAsJsonAsync("/api/platform-admin/invoices/issue", new { periodStart = (DateOnly?)null }));
        Assert.AreEqual(new DateOnly(2026, 7, 1), ran.PeriodStart);
        Assert.AreEqual(1, ran.Issued);
        await RefreshCsrfAsync(admin);
        await AssertStatusAsync(
            await admin.PostAsJsonAsync("/api/platform-admin/invoices/issue", new { periodStart = new DateOnly(2026, 8, 1) }),
            HttpStatusCode.BadRequest);
        var july = (await BillingDetailAsync(admin, workspaceId)).Invoices.Single();
        Assert.AreEqual(15.00m, july.Amounts.Total);

        // A new plan version: new invoices use it, the July invoice keeps its own.
        var plans = await RequiredJsonAsync<BillingPlan[]>(await admin.GetAsync("/api/platform-admin/price-plans"));
        Assert.AreEqual(1, plans.Single(plan => plan.IsCurrent).VersionNumber);
        await RefreshCsrfAsync(admin);
        await AssertStatusAsync(
            await admin.PostAsJsonAsync("/api/platform-admin/price-plans", BillingPlanRequest(1, seatPrice: -1m)),
            HttpStatusCode.BadRequest);
        await AssertStatusAsync(
            await admin.PostAsJsonAsync("/api/platform-admin/price-plans", BillingPlanRequest(1, seatPrice: 20m)),
            HttpStatusCode.OK);
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync("/api/platform-admin/price-plans", BillingPlanRequest(1, seatPrice: 25m)),
            "price_plan_changed");
        Assert.AreEqual(15.00m, (await BillingDetailAsync(admin, workspaceId)).Invoices.Single().Amounts.Total);

        // A founding-coach discount, which may not overlap another.
        await AssertStatusAsync(
            await admin.PostAsJsonAsync(
                $"/api/platform-admin/workspaces/{workspaceId}/discounts",
                new { percent = 50m, startsOn = new DateOnly(2026, 7, 1), endsOnExclusive = new DateOnly(2026, 10, 1), note = "Founding coach" }),
            HttpStatusCode.OK);
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync(
                $"/api/platform-admin/workspaces/{workspaceId}/discounts",
                new { percent = 30m, startsOn = new DateOnly(2026, 9, 1), endsOnExclusive = new DateOnly(2027, 9, 1), note = "Overlaps" }),
            "discount_overlap");

        // Void and reissue: both kept; the correction recounts at July's own prices with the discount.
        await AssertStatusAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{july.Id}/void", new { reason = "", reissue = true }),
            HttpStatusCode.BadRequest);
        var voided = await RequiredJsonAsync<BillingVoid>(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{july.Id}/void", new { reason = "Founding discount applied late", reissue = true }));
        Assert.AreEqual("Void", voided.Voided.Status);
        var reissued = voided.Reissued!;
        Assert.AreEqual(july.Id, reissued.ReplacesInvoiceId);
        Assert.AreEqual(1, reissued.PricePlanVersion, "A correction keeps the voided invoice's plan.");
        Assert.AreEqual(50m, reissued.Amounts.DiscountPercent);
        Assert.AreEqual(7.50m, reissued.Amounts.Total);
        Assert.AreNotEqual(july.ReferenceCode, reissued.ReferenceCode);
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{july.Id}/void", new { reason = "Again", reissue = false }),
            "invoice_void");
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{july.Id}/payments", new { amount = 15m, reference = "WH-1" }),
            "invoice_void");
        var history = (await BillingDetailAsync(admin, workspaceId)).Invoices;
        Assert.HasCount(2, history);
        Assert.AreEqual(reissued.Id, history.Single(item => item.Id == july.Id).ReplacedByInvoiceId);
        Assert.AreEqual("Founding discount applied late", history.Single(item => item.Id == july.Id).VoidReason);

        // A payment is exactly the total, once; the same one sent twice is the same payment.
        await AssertStatusAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{reissued.Id}/payments", new { amount = 7m, reference = "WH-2" }),
            HttpStatusCode.BadRequest);
        var payment = await RequiredJsonAsync<BillingPayment>(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{reissued.Id}/payments", new { amount = 7.50m, reference = "WH-2", note = "Whish" }));
        var retried = await RequiredJsonAsync<BillingPayment>(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{reissued.Id}/payments", new { amount = 7.50m, reference = "WH-2" }));
        Assert.AreEqual(payment.Id, retried.Id);
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{reissued.Id}/payments", new { amount = 7.50m, reference = "WH-3" }),
            "invoice_paid");
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{reissued.Id}/void", new { reason = "Refund", reissue = false }),
            "invoice_paid");
        await AssertStatusAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{Guid.NewGuid()}/payments", new { amount = 1m, reference = "WH-4" }),
            HttpStatusCode.NotFound);

        // The database refuses what the service refuses.
        await AssertSqlStateAsync("55000", """UPDATE billing."Payments" SET "Amount" = 1 WHERE "Id" = @id""", ("id", payment.Id));
        await AssertSqlStateAsync("55000", """DELETE FROM billing."InvoiceVoids" WHERE "InvoiceId" = @id""", ("id", july.Id));
        await AssertSqlStateAsync(
            "23514",
            """
            INSERT INTO billing."Payments" ("Id", "TenantId", "InvoiceId", "Amount", "CurrencyCode", "Reference", "ReceivedOn", "RecordedAtUtc", "RecordedByUserId", "CreatedAtUtc", "UpdatedAtUtc")
            SELECT gen_random_uuid(), "TenantId", "Id", "Total", "CurrencyCode", 'raw', DATE '2026-08-01', now(), gen_random_uuid(), now(), now()
            FROM billing."Invoices" WHERE "Id" = @id
            """,
            ("id", july.Id));

        // August is billed with the new plan's $20 seat, still at half price.
        RequiredTestClock.Set(new DateTimeOffset(2026, 9, 1, 0, 10, 0, TimeSpan.Zero));
        await IssueBillingAsync(new BillingMonth(2026, 8));
        var august = (await BillingDetailAsync(admin, workspaceId)).Invoices.Single(item => item.PeriodStart == new DateOnly(2026, 8, 1));
        Assert.AreEqual(2, august.PricePlanVersion);
        Assert.AreEqual(20m, august.PlanSeatPrice);
        Assert.AreEqual(10.00m, august.Amounts.Total);

        // Revoking a discount is kept, and happens once.
        var discount = (await BillingDetailAsync(admin, workspaceId)).Discounts.Single();
        await RefreshCsrfAsync(admin);
        await AssertStatusAsync(await admin.PostAsync($"/api/platform-admin/discounts/{discount.Id}/revoke", null), HttpStatusCode.OK);
        await AssertBillingConflictAsync(await admin.PostAsync($"/api/platform-admin/discounts/{discount.Id}/revoke", null), "discount_revoked");
        Assert.IsNotNull((await BillingDetailAsync(admin, workspaceId)).Discounts.Single().RevokedAtUtc);
        var row = (await RequiredJsonAsync<BillingAdminWorkspace[]>(await admin.GetAsync("/api/platform-admin/workspaces")))
            .Single(item => item.TenantId == workspaceId);
        Assert.AreEqual(10.00m, row.UnpaidTotal);
    }

    /// <summary>
    /// PBL-013 (the trainee fix plan's T18, decision D8): while a space carries the house mark it is issued no
    /// invoice, sent no billing email and is never read-only, an invoice and an email from before its mark
    /// included, while a coach's space beside it is billed and locks as ever.
    /// </summary>
    [TestMethod]
    public async Task PlatformBillingTheHouseIsIssuedNoInvoiceSentNoBillingEmailAndNeverReadOnly()
    {
        RequiredTestClock.Set(BillingWorkspaceCreated);
        using var coachOwner = CreateClient();
        var coachSpaceId = await RegisterCoachAsync(coachOwner, "t18-coach-owner@example.test", "Coach Owner", "Billed Gym");
        using var houseOwner = CreateClient();
        var houseId = await RegisterCoachAsync(houseOwner, "t18-house-owner@example.test", "House Owner", "House Gym");

        // July is billed for both while neither is the house. Then one is marked: it keeps that invoice, unpaid, and
        // the email queued for it.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 10, 0, TimeSpan.Zero));
        var july = await IssueBillingAsync(BillingJuly);
        Assert.AreEqual((2, 0, 0, 0), (july.Issued, july.AlreadyIssued, july.InTrial, july.NotBilled));
        await N9a1MarkHouseAsync(houseOwner, houseId);
        var julyAgain = await IssueBillingAsync(BillingJuly);
        Assert.AreEqual((0, 1, 0, 1), (julyAgain.Issued, julyAgain.AlreadyIssued, julyAgain.InTrial, julyAgain.NotBilled));
        var leftover = (await RequiredJsonAsync<BillingView>(await houseOwner.GetAsync("/api/billing"))).Invoices.Single();

        // The email queued before the mark never goes; the coach's does.
        CapturedNoticeMail.Clear();
        var swept = await SweepWorkspaceNoticesAsync();
        Assert.AreEqual((1, 1), (swept.Materialized, swept.Suppressed));
        Assert.AreEqual(
            "t18-coach-owner@example.test",
            CapturedNoticeMail.Captured.Single(item => item.Scope == ActionMailScopes.WorkspaceNotice).RecipientAddress);

        // Reminders and their emails are the coach's alone: due soon, then overdue.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 6, 8, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(1, await QueueBillingRemindersAsync());
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 9, 8, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(1, await QueueBillingRemindersAsync());
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized);
        Assert.IsTrue(CapturedNoticeMail.Captured
            .Where(item => item.Scope == ActionMailScopes.WorkspaceNotice)
            .All(item => item.RecipientAddress == "t18-coach-owner@example.test"));
        Assert.AreEqual(1L, await BillingNoticesOfAsync(houseId), "Only the one queued before the mark.");

        // Past the read-only day: the coach's space locks, the house never does, and nothing about it says owed.
        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 15, 8, 0, 0, TimeSpan.Zero));
        await AssertReadOnlyAsync(await InviteForBillingAsync(coachOwner, "t18-coach-try@example.test"));
        await AssertStatusAsync(await InviteForBillingAsync(houseOwner, "t18-house-try@example.test"), HttpStatusCode.Created);
        Assert.IsTrue((await RequiredJsonAsync<BillingAccess>(await coachOwner.GetAsync("/api/billing/access"))).IsReadOnly);
        Assert.AreEqual(
            new BillingAccess(false, false, null),
            await RequiredJsonAsync<BillingAccess>(await houseOwner.GetAsync("/api/billing/access")));
        Assert.AreEqual("ReadOnly", (await RequiredJsonAsync<BillingView>(await coachOwner.GetAsync("/api/billing"))).Status);
        var house = await RequiredJsonAsync<BillingView>(await houseOwner.GetAsync("/api/billing"));
        Assert.AreEqual("NotBilled", house.Status);
        Assert.IsNull(house.ReadOnlyFrom, "The house has no read-only day.");
        var kept = house.Invoices.Single();
        Assert.AreEqual((leftover.Id, "Overdue", false), (kept.Id, kept.Status, kept.LocksWorkspace), "Listed as issued; it locks nothing.");

        // The platform admin reads the same: the house not billed, the coach's space read-only.
        using var admin = await SignInPlatformAdminAsync("t18-admin@example.test");
        var spaces = await RequiredJsonAsync<BillingAdminWorkspace[]>(await admin.GetAsync("/api/platform-admin/workspaces"));
        Assert.AreEqual("NotBilled", spaces.Single(item => item.TenantId == houseId).Status);
        Assert.AreEqual("ReadOnly", spaces.Single(item => item.TenantId == coachSpaceId).Status);
        var detail = await BillingDetailAsync(admin, houseId);
        Assert.AreEqual(("NotBilled", false), (detail.Summary.Status, detail.Invoices.Single().LocksWorkspace));

        // L33: voiding the house's invoice with a new one is refused, and writes nothing; a void alone corrects it.
        await RefreshCsrfAsync(admin);
        await AssertBillingConflictAsync(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{leftover.Id}/void", new { reason = "Issued before the mark", reissue = true }),
            "house_not_billed");
        Assert.AreEqual(
            0L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM billing."InvoiceVoids" WHERE "TenantId" = @id""", houseId));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM billing."Invoices" WHERE "TenantId" = @id""", houseId));
        Assert.AreEqual(1L, await BillingNoticesOfAsync(houseId));
        var voided = await RequiredJsonAsync<BillingVoid>(
            await admin.PostAsJsonAsync($"/api/platform-admin/invoices/{leftover.Id}/void", new { reason = "Issued before the mark", reissue = false }));
        Assert.AreEqual("Void", voided.Voided.Status);
        Assert.IsNull(voided.Reissued);

        // September: August is billed for the coach's space alone, by two runs at once, then by a third.
        RequiredTestClock.Set(new DateTimeOffset(2026, 9, 1, 0, 10, 0, TimeSpan.Zero));
        var august = new BillingMonth(2026, 8);
        var runs = await Task.WhenAll(IssueBillingAsync(august), IssueBillingAsync(august));
        Assert.AreEqual(1, runs.Sum(run => run.Issued), "The coach's space; the admin's own is in its trial.");
        Assert.AreEqual(2, runs.Sum(run => run.NotBilled));
        var third = await IssueBillingAsync(august);
        Assert.AreEqual((0, 1, 1), (third.Issued, third.AlreadyIssued, third.NotBilled));
        Assert.AreEqual(
            1L,
            await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM billing."Invoices" WHERE "TenantId" = @id""", houseId));
        Assert.AreEqual(1L, await BillingNoticesOfAsync(houseId));

        // As ever: nobody signed out reads the house's access, nor anyone outside it by naming it.
        using var anonymous = CreateClient();
        anonymous.DefaultRequestHeaders.Add("X-Tenant-Id", houseId.ToString());
        await AssertStatusAsync(await anonymous.GetAsync("/api/billing/access"), HttpStatusCode.Unauthorized);
        SetTenant(coachOwner, houseId);
        await AssertStatusAsync(await coachOwner.GetAsync("/api/billing/access"), HttpStatusCode.Forbidden);
    }

    /// <summary>A space that loses the house mark (<c>house clear</c>, while it holds nobody) is billed from the next run.</summary>
    [TestMethod]
    public async Task PlatformBillingASpaceThatLosesTheHouseMarkIsBilledFromTheNextRun()
    {
        RequiredTestClock.Set(BillingWorkspaceCreated);
        using var owner = CreateClient();
        var houseId = await RegisterCoachAsync(owner, "t18-cleared-owner@example.test", "Cleared Owner", "Cleared Gym");
        await N9a1MarkHouseAsync(owner, houseId);

        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 1, 0, 10, 0, TimeSpan.Zero));
        var marked = await IssueBillingAsync(BillingJuly);
        Assert.AreEqual((0, 1), (marked.Issued, marked.NotBilled));
        Assert.AreEqual("NotBilled", (await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"))).Status);

        RequiredTestClock.Set(new DateTimeOffset(2026, 8, 20, 9, 0, 0, TimeSpan.Zero));
        Assert.AreEqual(0, (await N9a1HouseCommandAsync("clear")).Code);
        RequiredTestClock.Set(new DateTimeOffset(2026, 9, 1, 0, 10, 0, TimeSpan.Zero));
        var cleared = await IssueBillingAsync(new BillingMonth(2026, 8));
        Assert.AreEqual((1, 0), (cleared.Issued, cleared.NotBilled));
        var billing = await RequiredJsonAsync<BillingView>(await owner.GetAsync("/api/billing"));
        Assert.AreEqual(("Active", new DateOnly(2026, 8, 1)), (billing.Status, billing.Invoices.Single().PeriodStart));
        Assert.IsEmpty(await N9a1MarkedAsync(), "No space is the house any more.");
        CapturedNoticeMail.Clear();
        Assert.AreEqual(1, (await SweepWorkspaceNoticesAsync()).Materialized, "Its owner is emailed the invoice.");
    }

    /// <summary>
    /// A state-changing route stays open to staff of an unpaid workspace only if it is on this reviewed
    /// list: reads sent as POST, a person's own settings, and resigning (ADR 0028).
    /// </summary>
    [TestMethod]
    public void PlatformBillingOnlyTheReviewedRoutesStayOpenWhileAWorkspaceIsReadOnly()
    {
        var open = RequiredFactory.Services
            .GetRequiredService<EndpointDataSource>()
            .Endpoints
            .Where(endpoint => endpoint.Metadata.GetMetadata<AllowedWhileWorkspaceReadOnly>() is not null)
            .Select(endpoint => endpoint.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName ?? endpoint.DisplayName)
            .Order(StringComparer.Ordinal)
            .ToArray();

        CollectionAssert.AreEqual(ReviewedReadOnlyExemptions, open);
    }

    // ---------- billing helpers ----------

    private static readonly string[] BillingNoticeSubjects =
    [
        "Your TB Gym invoice is ready",
        "Your TB Gym invoice is due soon",
        "Your TB Gym invoice is overdue",
    ];

    private static readonly string[] ReviewedReadOnlyExemptions =
    [
        "AcknowledgeConversationRealtimeEvents",
        "AdvanceOwnConversationReadCursor",
        "CreatePrivateMediaAccess",
        "CreatePrivateMediaAccessBatch",
        "EstimateMaxFromRpeChart",
        "EstimateOneRepMax",
        "MarkAllOwnNotificationsRead",
        "MarkOwnConversationUnread",
        "MarkOwnNotificationRead",
        "PreviewNutritionEnergy",
        "PreviewProgramEdit",
        "PreviewTrainingMaxes",
        "PreviewTrainingProgression",
        "PreviewWeekProgression",
        "ResignFromTeam",
        // The owner's own switch for showing their Founding coach badge to clients (notes plan N3a).
        "SetFoundingBadgeVisibility",
        // A coach's own switch for showing one of their certificate lines to their clients (notes plan N4b).
        "SetOwnCoachCertificateLineShown",
        "UpdateOwnNotificationPreferences",
    ];

    private static async Task<Enrollment> PauseEnrollmentForBillingAsync(HttpClient owner, Enrollment enrollment)
    {
        await RefreshCsrfAsync(owner);
        var response = await owner.PostAsJsonAsync(
            $"/api/commercial/enrollments/{enrollment.Id}/pause",
            new { reason = "Travelling", version = enrollment.Version });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<Enrollment>(response);
    }

    private static async Task ResumeEnrollmentForBillingAsync(HttpClient owner, Enrollment enrollment)
    {
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PostAsJsonAsync($"/api/commercial/enrollments/{enrollment.Id}/resume", new { version = enrollment.Version }),
            HttpStatusCode.OK);
    }

    private DateOnly BillingLocalDate() =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(
            RequiredTestClock.UtcNow,
            TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut")).DateTime);

    private async Task<InvoiceRunOutcome> IssueBillingAsync(BillingMonth month)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlatformInvoiceRun>().IssueForMonthAsync(month, CancellationToken.None);
    }

    private async Task<int> QueueBillingRemindersAsync()
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlatformInvoiceRun>().QueueRemindersAsync(CancellationToken.None);
    }

    private Task<int> RunPlatformAdminCommandAsync(TextWriter output, params string[] args) =>
        PlatformAdminCommand.RunAsync(RequiredFactory.Services, [PlatformAdminCommand.Name, .. args], output);

    /// <summary>A registered, confirmed account that the command made a platform admin.</summary>
    private async Task<HttpClient> SignInPlatformAdminAsync(string email)
    {
        var admin = CreateClient();
        await RegisterCoachAsync(admin, email, "Platform Admin", $"Admin {Guid.NewGuid():N}");
        admin.DefaultRequestHeaders.Remove("X-Tenant-Id");
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(new StringWriter(), "grant", email));
        return admin;
    }

    private static async Task<BillingAdminDetail> BillingDetailAsync(HttpClient admin, Guid workspaceId) =>
        await RequiredJsonAsync<BillingAdminDetail>(await admin.GetAsync($"/api/platform-admin/workspaces/{workspaceId}"));

    private static object BillingPlanRequest(int expectedCurrentVersion, decimal seatPrice) => new
    {
        seatPrice,
        includedClientsPerSeat = 5,
        extraClientPrice = 2m,
        gymFee = 10m,
        gymFeeMinimumSeats = 2,
        trialDays = 30,
        paymentTermDays = 7,
        graceDays = 7,
        expectedCurrentVersion,
        note = "Test plan",
    };

    private static async Task<HttpResponseMessage> InviteForBillingAsync(HttpClient staff, string email)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync("/api/invitations", new
        {
            email,
            firstName = "Billing",
            lastName = "Invitee",
            phoneNumber = "+96170000000",
            birthDate = "1995-04-02",
        });
    }

    private static async Task RemoveCoachForBillingAsync(HttpClient owner, Guid coachUserId)
    {
        var member = (await TeamMembersAsync(owner)).Single(item => item.UserId == coachUserId);
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PostAsJsonAsync($"/api/team/members/{coachUserId}/remove", new { version = member.Version }),
            HttpStatusCode.OK);
    }

    /// <summary>The billing emails ever queued for a space: issued, due soon and overdue.</summary>
    private Task<long> BillingNoticesOfAsync(Guid tenantId) => Phase6CountAsync(
        RequiredDatabaseConnection,
        """
        SELECT count(*) FROM tenancy."NoticeMailRequests"
        WHERE "TenantId" = @id AND "Kind" IN ('InvoiceIssued', 'InvoiceDueSoon', 'InvoiceOverdue')
        """,
        tenantId);

    private static async Task AssertReadOnlyAsync(HttpResponseMessage response)
    {
        await AssertStatusAsync(response, HttpStatusCode.Forbidden);
        Assert.AreEqual("workspace_read_only", (await RequiredJsonAsync<BillingProblem>(response)).Code);
    }

    private static async Task AssertBillingConflictAsync(HttpResponseMessage response, string code)
    {
        await AssertStatusAsync(response, HttpStatusCode.Conflict);
        Assert.AreEqual(code, (await RequiredJsonAsync<BillingProblem>(response)).Code);
    }

    private sealed record BillingProblem(string Code, string Message);
    private sealed record BillingRun(DateOnly PeriodStart, int Issued, int AlreadyIssued, int InTrial, int NotBilled = 0);
    private sealed record BillingAmounts(
        int Seats,
        int BillableClients,
        int IncludedClients,
        int ExtraClients,
        decimal SeatAmount,
        decimal ExtraClientAmount,
        decimal GymFeeAmount,
        decimal Subtotal,
        decimal DiscountPercent,
        decimal DiscountAmount,
        decimal Total,
        string CurrencyCode);
    private sealed record BillingPayment(Guid Id, decimal Amount, string Reference, string? Note);
    private sealed record BillingInvoice(
        Guid Id,
        string ReferenceCode,
        DateOnly PeriodStart,
        DateOnly DueOn,
        DateOnly ReadOnlyFrom,
        int PricePlanVersion,
        decimal PlanSeatPrice,
        BillingAmounts Amounts,
        string Status,
        bool LocksWorkspace,
        BillingPayment? Payment,
        string? VoidReason,
        Guid? ReplacesInvoiceId,
        Guid? ReplacedByInvoiceId);
    private sealed record BillingEstimate(bool InTrial, int PricePlanVersion, BillingAmounts Amounts);
    private sealed record BillingView(
        string Status,
        BillingEstimate CurrentMonth,
        BillingInvoice[] Invoices,
        decimal UnpaidTotal,
        DateOnly? ReadOnlyFrom = null);
    private sealed record BillingAccess(bool IsReadOnly, bool HasOverdueInvoice, DateOnly? ReadOnlyFrom);
    private sealed record BillingAdminWorkspace(Guid TenantId, string Status, int SeatsThisMonth, int BillableClientsThisMonth, decimal UnpaidTotal);
    private sealed record BillingDiscount(Guid Id, decimal Percent, DateTimeOffset? RevokedAtUtc);
    private sealed record BillingAdminDetail(BillingAdminWorkspace Summary, BillingInvoice[] Invoices, BillingDiscount[] Discounts);
    private sealed record BillingPlan(Guid Id, int VersionNumber, decimal SeatPrice, bool IsCurrent);
    private sealed record BillingVoid(BillingInvoice Voided, BillingInvoice? Reissued);
}
