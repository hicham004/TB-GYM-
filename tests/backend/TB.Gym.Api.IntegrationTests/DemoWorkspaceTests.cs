using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using Npgsql;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.CheckIns;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.Messaging;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// UI-REDESIGN-PLAN.md R0.1: one development-only command fills an empty database with Atlas
/// Performance through the real application services, so every screen is built, screenshotted and
/// demoed on a business that looks real instead of an empty workspace.
/// </summary>
[TestClass]
public sealed class DemoWorkspaceTests
{
    /// <summary>
    /// The full cast takes minutes, almost all of it logging sets through the real workout service.
    /// These seven still reach every path: the hero's workout today and session pack, renewals and a
    /// renewal request, a pause, an overdue and a waiting check-in, a plan ending soon and a client with
    /// no program.
    /// </summary>
    private static readonly string[] CastForTheTest = ["maya", "jad", "sara", "elie", "karl", "rita", "lynn"];

    private static readonly string[] OmarsClients = ["Elie", "Jad", "Karl"];

    private string? adminConnection;
    private string? databaseName;

    [TestCleanup]
    public async Task CleanupAsync()
    {
        NpgsqlConnection.ClearAllPools();
        if (databaseName is null || adminConnection is null)
        {
            return;
        }

        await using var connection = new NpgsqlConnection(adminConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"DROP DATABASE IF EXISTS \"{databaseName}\" WITH (FORCE)";
        await command.ExecuteNonQueryAsync();
    }

    [TestMethod]
    public async Task TheDemoIsRefusedOutsideDevelopment()
    {
        await using var services = new ServiceCollection()
            .AddSingleton<IHostEnvironment>(new HostingEnvironment { EnvironmentName = Environments.Production })
            .BuildServiceProvider();
        using var output = new StringWriter();

        var exitCode = await DemoWorkspaceCommand.RunAsync(services, [DemoWorkspaceCommand.Name], output);

        Assert.AreEqual(2, exitCode);
        Assert.Contains("only runs in Development", output.ToString());
    }

    [TestMethod]
    public async Task OneCommandFillsAnEmptyDatabaseWithACoachingBusinessThatLooksReal()
    {
        adminConnection = PostgreSqlTestEnvironment.RequireAdminConnection();
        databaseName = await PostgreSqlTestEnvironment.CreateDatabaseAsync("tbgym_demo");
        // Pooled even when the admin connection is not: the demo makes tens of thousands of queries,
        // and opening a new server process for each one took this test from minutes to over half an
        // hour in a full run. Cleanup clears the pools before it drops the database.
        var connection = new NpgsqlConnectionStringBuilder(adminConnection)
        {
            Database = databaseName,
            Pooling = true,
        }.ConnectionString;
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("ConnectionStrings:Database", connection);
            builder.UseSetting("Database:ApplyMigrationsOnStartup", "false");
            builder.UseSetting("Seed:Enabled", "false");
            builder.ConfigureTestServices(services =>
            {
                services.AddDemoWorkspaceClock();

                // The command exits before the host would start its background workers; so does this.
                var workers = services
                    .Where(descriptor => descriptor.ServiceType == typeof(IHostedService) &&
                        descriptor.ImplementationType?.Assembly == typeof(GymDbContext).Assembly)
                    .ToList();
                foreach (var worker in workers)
                {
                    services.Remove(worker);
                }
            });
        });
        using var output = new StringWriter();
        var cast = DemoWorkspaceCast.Atlas.Clients.Where(client => CastForTheTest.Contains(client.Key)).ToList();
        var demo = DemoWorkspaceCast.Atlas.WithClients(cast);

        var exitCode = await DemoWorkspaceCommand.RunAsync(
            factory.Services, DemoWorkspaceCommand.DefaultPassword, output, demo, CancellationToken.None);

        Assert.AreEqual(0, exitCode, output.ToString());
        Assert.Contains("Atlas Performance is ready.", output.ToString());
        var clock = factory.Services.GetRequiredService<DemoClock>();
        var today = new DemoCalendar(clock.Ceiling, DemoWorkspaceCast.TimeZoneId).Today;
        Guid mayaProfileId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            var tenant = await db.Tenants.SingleAsync(item => item.Name == DemoWorkspaceCast.WorkspaceName);
            var memberships = await db.TenantMemberships.IgnoreQueryFilters()
                .Where(item => item.TenantId == tenant.Id && item.Status == MembershipStatus.Active)
                .GroupBy(item => item.Role)
                .ToDictionaryAsync(group => group.Key, group => group.Count());
            Assert.AreEqual(1, memberships[TenantRole.Owner]);
            Assert.AreEqual(2, memberships[TenantRole.Coach]);
            Assert.AreEqual(cast.Count, memberships[TenantRole.Client]);

            var clients = await db.ClientProfiles.IgnoreQueryFilters().Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.HasCount(cast.Count, clients);
            Assert.IsTrue(clients.All(client => client.OnboardingStatus == ClientOnboardingStatus.Completed));
            Assert.AreEqual(2, await db.ClientInvitations.IgnoreQueryFilters()
                .CountAsync(item => item.TenantId == tenant.Id && item.Status == InvitationStatus.Pending));

            // Over two months of training, all finished, none of it in the future.
            var workouts = await db.WorkoutExecutions.IgnoreQueryFilters().Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.IsGreaterThan(80, workouts.Count);
            Assert.IsTrue(workouts.All(item => item.Status == WorkoutExecutionStatus.Completed));
            Assert.IsTrue(workouts.All(item => item.CompletedAtUtc <= clock.Ceiling));
            Assert.IsLessThan(today.AddDays(-56), DateOnly.FromDateTime(workouts.Min(item => item.StartedAtUtc).UtcDateTime));

            var weighIns = await db.BodyweightObservations.IgnoreQueryFilters().Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.IsGreaterThan(150, weighIns.Count);
            Assert.IsLessThan(today.AddDays(-56), weighIns.Min(item => item.MeasurementDate));

            // The states the coach screens need: plans ending soon, a pause, a renewal ask.
            var enrollments = await db.ClientEnrollments.IgnoreQueryFilters().Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.AreEqual(1, enrollments.Count(item => item.Status == EnrollmentStatus.Paused));
            Assert.IsGreaterThanOrEqualTo(1, enrollments.Count(item =>
                item.Status == EnrollmentStatus.Active && item.EndDateExclusive > today && item.EndDateExclusive <= today.AddDays(14)));
            Assert.AreEqual(1, await db.RenewalRequests.IgnoreQueryFilters().CountAsync(item => item.TenantId == tenant.Id));

            // One 10-session pack, sold to Maya beside her coaching plan and paid in full, with a few sessions held,
            // the last of them today, so This month always has one to count (critique B17).
            var pack = enrollments.Single(item => item.IsSessionPack);
            var maya = clients.Single(client => client.FirstName == "Maya");
            Assert.AreEqual(
                (maya.Id, 10, EnrollmentStatus.Active, today.AddDays(-20), today.AddDays(70)),
                (pack.ClientProfileId, pack.SessionCountSnapshot, pack.Status, pack.StartDate, pack.EndDateExclusive));
            Assert.AreEqual(2, enrollments.Count(item => item.ClientProfileId == maya.Id), "Her coaching plan and the pack.");
            Assert.AreEqual(pack.PriceAmount, await db.PaymentRecords.IgnoreQueryFilters()
                .Where(item => item.EnrollmentId == pack.Id).SumAsync(item => item.Amount));
            var ledger = await db.SessionLedgerEntries.IgnoreQueryFilters().Where(item => item.EnrollmentId == pack.Id).ToListAsync();
            Assert.AreEqual(6, SessionLedger.Balance(ledger));
            CollectionAssert.AreEqual(
                new[] { today.AddDays(-19), today.AddDays(-12), today.AddDays(-5), today },
                ledger.Where(item => item.Kind == SessionEntryKind.Held).OrderBy(item => item.Day).Select(item => item.Day).ToArray());

            // Check-ins: most reviewed, some waiting, and one client behind.
            var responses = await db.CheckInResponses.IgnoreQueryFilters().Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.IsGreaterThanOrEqualTo(1, responses.Count(item => item.Status == CheckInResponseStatus.Submitted));
            Assert.IsGreaterThan(15, responses.Count(item => item.Status == CheckInResponseStatus.Reviewed));
            var jad = clients.Single(client => client.FirstName == "Jad");
            var answered = responses.Where(item => item.Status != CheckInResponseStatus.Draft).Select(item => item.AssignmentId).ToHashSet();
            Assert.IsTrue(await db.CheckInAssignments.IgnoreQueryFilters()
                .Where(item => item.ClientProfileId == jad.Id && item.DueDate < today)
                .AnyAsync(item => !answered.Contains(item.Id)));

            Assert.IsGreaterThan(40, await db.Messages.IgnoreQueryFilters().CountAsync(item => item.TenantId == tenant.Id));
            Assert.AreEqual(2, await db.ClientNutritionPlans.IgnoreQueryFilters()
                .CountAsync(item => item.TenantId == tenant.Id && item.Status == ClientNutritionPlanStatus.Active));
            Assert.AreEqual(2, await db.DailyNutritionLogs.IgnoreQueryFilters()
                .CountAsync(item => item.TenantId == tenant.Id && item.Date == today));

            // Development works energy out with version 2 (critique B8b): both demo targets come from the new table, at a
            // desk with four workouts a week, and from Mifflin-St Jeor, so no example shows 1.80 or Harris-Benedict.
            var targets = await db.NutritionCalculationSnapshots.IgnoreQueryFilters()
                .Where(item => item.TenantId == tenant.Id).ToListAsync();
            Assert.HasCount(2, targets);
            Assert.IsTrue(targets.All(item =>
                (item.BmrMethodKey, item.ActivityModelKey, item.ActivityModelVersion, item.ActivityModelPal) ==
                (MifflinStJeorBmrStrategy.Key, OccupationStepsActivityModelVersion2.Key, OccupationStepsActivityModelVersion2.Version, 1.58m)));
            mayaProfileId = clients.Single(client => client.FirstName == "Maya").Id;
        }

        // What people see, through the same services and scoping the API uses.
        var requests = new DemoRequests(factory.Services);
        var people = await PeopleAsync(factory.Services);
        var omarClients = await requests.AsAsync<IClientProfileApplicationService, IReadOnlyList<ClientSummary>>(
            new DemoActor(people.OmarId, people.TenantId), service => service.ListAsync(CancellationToken.None));
        CollectionAssert.AreEquivalent(
            OmarsClients,
            omarClients.Select(client => client.FirstName).ToArray(),
            "A coach sees only their own clients.");
        var unread = await requests.AsAsync<IMessagingApplicationService, MessagingUnreadCount>(
            new DemoActor(people.OwnerId, people.TenantId), service => service.CountUnreadAsync(CancellationToken.None));
        Assert.IsGreaterThan(0, unread.Unread, "Sara's message this afternoon is still unread.");

        var mayaToday = await requests.AsAsync<ITrainingApplicationService, ClientTrainingDayResult>(
            new DemoActor(people.MayaId, people.TenantId), service => service.GetTodayAsync(CancellationToken.None));
        Assert.IsTrue(mayaToday.IsAllowed);
        var workout = mayaToday.Workouts.Single();
        Assert.AreEqual("Lower A", workout.Name, "The hero client has a workout waiting today.");
        Assert.IsNull(workout.Status);

        // The demo's one last time + step lift (notes plan N6a): the leg curl steps by 2.5 kg from no starting
        // weight, so Maya picks hers, and nothing else in the workout steps.
        var curl = workout.Exercises.Single(item => item.PrescribedExerciseName == "Seated Leg Curl");
        Assert.IsNotEmpty(curl.Sets);
        Assert.IsTrue(curl.Sets.All(set =>
            set.LoadStrategy == TrainingLoadStrategy.LastTimeStep && set.LoadStep == 2.5m && set.PrescribedLoad is null));
        Assert.IsTrue(workout.Exercises.Where(item => item != curl).SelectMany(item => item.Sets)
            .All(set => set.LoadStrategy != TrainingLoadStrategy.LastTimeStep && set.LoadStep is null));

        var mayaMeals = await requests.AsAsync<INutritionApplicationService, ClientNutritionDayView?>(
            new DemoActor(people.MayaId, people.TenantId),
            service => service.GetOwnDayAsync(today, CancellationToken.None));
        Assert.IsNotNull(mayaMeals);
        Assert.HasCount(4, mayaMeals.Slots);
        Assert.AreEqual(1, mayaMeals.Slots.Count(item => item.SelectedChoiceId is not null));
        Assert.AreEqual("Afternoon coffee", mayaMeals.CustomFoods.Single().Name);
        Assert.IsGreaterThan(0m, mayaMeals.SelectedCalories);

        // Lea, Maya's coach, reads her targets with the words beside the multiplier and what her steps are worth (the
        // owner may not since C8, notes plan N9d1a: Maya's targets are the private side of Lea's client).
        var mayaTargets = await requests.AsAsync<INutritionApplicationService, ClientNutritionRead<NutritionCalculationRecord[]>>(
            new DemoActor(people.LeaId, people.TenantId),
            service => service.ListCalculationsAsync(mayaProfileId, 1, CancellationToken.None));
        var mayaLatest = mayaTargets.Value!.Single().Result;
        Assert.AreEqual(
            "Counts as low active: × 1.58 (seated work with 7,000 steps a day × 1.50, plus 4 workouts a week + 0.08)",
            mayaLatest.Activity?.Words);
        Assert.AreEqual("Their 7,000 steps are inside that, worth about 180 calories a day at 68 kg.", mayaLatest.Walking?.Words);

        // Jad's check-in from last week is overdue (CHK-015): Omar, his coach, reminds him in their chat; the owner,
        // who may not message another coach's client, is not offered it (critique B4a).
        var omarToday = await requests.AsAsync<ICoachOverviewService, CoachTodayView>(
            new DemoActor(people.OmarId, people.TenantId), service => service.GetTodayAsync(CancellationToken.None));
        var ownerToday = await requests.AsAsync<ICoachOverviewService, CoachTodayView>(
            new DemoActor(people.OwnerId, people.TenantId), service => service.GetTodayAsync(CancellationToken.None));
        var overdue = omarToday.Attention.Single(item => item.Kind == CoachAttentionKind.CheckInOverdue);
        Assert.AreEqual(("Jad", true, 1), (overdue.Client.FirstName, overdue.CanMessage, overdue.Count));
        Assert.IsNotNull(overdue.SubjectId, "Remind opens Omar's chat with Jad.");
        Assert.IsTrue(overdue.Date <= today.AddDays(-CheckInAttentionPolicy.OverdueAfterDays), $"Due {overdue.Date}.");
        var ownersItem = ownerToday.Attention.Single(item => item.Kind == CoachAttentionKind.CheckInOverdue);
        Assert.AreEqual(
            (overdue.Client.ClientProfileId, overdue.Date, false, (Guid?)null),
            (ownersItem.Client.ClientProfileId, ownersItem.Date, ownersItem.CanMessage, ownersItem.SubjectId));

        // The sessions screens have something to show (critique B17): Lea's row and Today, her month and the owner's
        // line for her, and what Maya reads. Nineteen days back is this month or the last, whatever day this runs.
        var lea = new DemoActor(people.LeaId, people.TenantId);
        var leaClients = await requests.AsAsync<ICoachOverviewService, ClientOverviewView>(
            lea, service => service.ListAsync(CancellationToken.None));
        Assert.AreEqual(6, leaClients.Clients.Single(row => row.Client.FirstName == "Maya").SessionsLeft);
        var leaToday = await requests.AsAsync<ICoachOverviewService, CoachTodayView>(
            lea, service => service.GetTodayAsync(CancellationToken.None));
        Assert.IsGreaterThanOrEqualTo(1, leaToday.Month.SessionsHeld ?? 0);
        Assert.DoesNotContain(
            CoachAttentionKind.SessionsRunningOut,
            leaToday.Attention.Select(item => item.Kind).ToArray(),
            "A pack with six left is not running out.");
        var leaMonth = await requests.AsAsync<ICoachMonthService, CoachMonthReportView>(
            lea, service => service.GetAsync(CancellationToken.None));
        Assert.AreEqual(4, leaMonth.ThisMonth.SessionsHeld + leaMonth.LastMonth.SessionsHeld);
        Assert.AreEqual(1, leaMonth.ThisMonth.PacksSold + leaMonth.LastMonth.PacksSold);
        var ownerMonth = await requests.AsAsync<ICoachMonthService, CoachMonthReportView>(
            new DemoActor(people.OwnerId, people.TenantId), service => service.GetAsync(CancellationToken.None));
        var leaRow = ownerMonth.Coaches!.Single(row => row.Name == "Lea Khoury");
        Assert.AreEqual(
            (leaMonth.ThisMonth.SessionsHeld, leaMonth.LastMonth.SessionsHeld),
            (leaRow.ThisMonth.SessionsHeld, leaRow.LastMonth.SessionsHeld));
        var mayaPlans = await requests.AsAsync<ICommercialApplicationService, OwnPlansView?>(
            new DemoActor(people.MayaId, people.TenantId), service => service.GetOwnPlansAsync(CancellationToken.None));
        var mayaPack = mayaPlans!.Plans.Single(plan => plan.Sessions is not null);
        Assert.AreEqual(
            ("Personal Training", "10 sessions", 10, 6, 4),
            (mayaPack.Name, mayaPack.OptionLabel, mayaPack.Sessions!.Count, mayaPack.Sessions.Left, mayaPack.Sessions.Sessions.Count));

        // TB Gym's own coaching space beside it (notes plan N9a2), filled since the trainee fix plan's T24a as its people
        // would: a made-up platform admin's settings, its staff's library, programs, foods and plans, and trainees on
        // every plan through the public door, each past the first run. A build on a Monday says why two looks are missing.
        var printed = output.ToString();
        Assert.Contains($"{DemoWorkspaceCast.HouseName} is the house, its sign-up open and this week full at ", printed);
        Assert.Contains($"Admin   {DemoWorkspaceCast.PlatformAdmin.Email} (platform admin: the House page)", printed);
        Assert.Contains($"Coach   {DemoWorkspaceCast.HouseCoach.Email}", printed);
        var houseTrainees = DemoWorkspaceCast.Atlas.HouseTrainees;
        foreach (var trainee in houseTrainees)
        {
            StringAssert.Matches(printed, new Regex($@"Trainee {Regex.Escape(trainee.Email)} +{Regex.Escape(trainee.Shows)}"));
        }

        var weekFirstDay = today.DayOfWeek == DayOfWeek.Monday;
        Assert.AreEqual(weekFirstDay, printed.Contains("Built on the house week's first day", StringComparison.Ordinal), printed);
        Guid houseId;
        Guid adminId;
        Guid nadimId;
        Guid joelleId;
        int joinedThisWeek;
        Dictionary<DemoHouseStory, Guid> house = [];
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            var houseTenant = await db.Tenants.SingleAsync(item => item.IsHouse);
            houseId = houseTenant.Id;
            Assert.AreEqual(
                (DemoWorkspaceCast.HouseName, DemoWorkspaceCast.TimeZoneId, DayOfWeek.Monday),
                (houseTenant.Name, houseTenant.TimeZoneId, houseTenant.WeekStartsOn));
            adminId = (await db.Users.SingleAsync(user => user.Email == DemoWorkspaceCast.PlatformAdmin.Email)).Id;
            nadimId = (await db.Users.SingleAsync(user => user.Email == DemoWorkspaceCast.HouseOwner.Email)).Id;
            joelleId = (await db.Users.SingleAsync(user => user.Email == DemoWorkspaceCast.HouseCoach.Email)).Id;
            var emails = houseTrainees.Select(trainee => trainee.Email).ToArray();
            var traineeUsers = await db.Users.Where(user => emails.Contains(user.Email!)).ToListAsync();
            Assert.HasCount(houseTrainees.Count, traineeUsers);
            house = houseTrainees
                .Where(trainee => trainee.Story != DemoHouseStory.Cohort)
                .ToDictionary(trainee => trainee.Story, trainee => traineeUsers.Single(user => user.Email == trainee.Email).Id);
            var traineeIds = traineeUsers.Select(user => user.Id).ToList();

            // Everyone but the one waiting is a client of the house and of nothing else; nobody of Atlas is in it.
            var houseRoles = await db.TenantMemberships.IgnoreQueryFilters()
                .Where(item => item.TenantId == houseId && item.Status == MembershipStatus.Active)
                .GroupBy(item => item.Role)
                .ToDictionaryAsync(group => group.Key, group => group.Count());
            Assert.AreEqual(
                (3, 1, 1, houseTrainees.Count - 1),
                (houseRoles.Count, houseRoles[TenantRole.Owner], houseRoles[TenantRole.Coach], houseRoles[TenantRole.Client]));
            Assert.AreEqual(0, await db.TenantMemberships.IgnoreQueryFilters()
                .CountAsync(item => item.TenantId != houseId && traineeIds.Contains(item.UserId)));
            var atlasEmails = DemoWorkspaceCast.Atlas.Clients.Select(client => client.Email).ToArray();
            Assert.AreEqual(0, await db.TenantMemberships.IgnoreQueryFilters()
                .Where(item => item.TenantId == houseId)
                .Join(db.Users, item => item.UserId, user => user.Id, (_, user) => user.Email)
                .CountAsync(email => atlasEmails.Contains(email!)));
            var profiles = await db.ClientProfiles.IgnoreQueryFilters().Where(item => item.TenantId == houseId).ToListAsync();
            Assert.HasCount(houseTrainees.Count - 1, profiles);
            Assert.IsTrue(profiles.All(item => item.IsSelfDirected && item.FirstRunEndedAtUtc is not null && item.AssignedCoachUserId == joelleId));

            // The settings: every change the platform admin's, sign-ups a week opened at ten and lowered to this week's
            // joiners, so this week is full; the Whish number and Max's places filled only for the steps that need them.
            var changes = await db.HouseSettingChanges.IgnoreQueryFilters()
                .Where(item => item.TenantId == houseId)
                .OrderBy(item => item.Setting).ThenBy(item => item.Sequence)
                .ToListAsync();
            Assert.IsTrue(changes.All(item => item.ChangedByUserId == adminId));
            foreach (var (setting, value) in DemoWorkspaceCast.HouseSettingsFilled)
            {
                Assert.AreEqual(value, changes.Single(item => item.Setting == setting).Value, setting.ToString());
            }

            var perWeek = changes.Where(item => item.Setting == HouseSetting.SignUpsPerWeek).Select(item => item.Value).ToList();
            Assert.HasCount(2, perWeek);
            Assert.AreEqual(DemoWorkspaceCast.HouseSignUpsPerWeek, perWeek[0]);
            joinedThisWeek = int.Parse(perWeek[1]!, CultureInfo.InvariantCulture);
            Assert.IsTrue(joinedThisWeek is > 0 and < 10, $"Lowered to {joinedThisWeek}.");
            Assert.Contains($"this week full at {joinedThisWeek}:", printed);
            CollectionAssert.AreEqual(
                new[] { DemoWorkspaceCast.HouseWhishNumber, null, DemoWorkspaceCast.HouseWhishNumber, null, DemoWorkspaceCast.HouseWhishNumber, null },
                changes.Where(item => item.Setting == HouseSetting.WhishNumber).Select(item => item.Value).ToArray());
            CollectionAssert.AreEqual(
                new[] { DemoWorkspaceCast.HouseMaxPlaces, null },
                changes.Where(item => item.Setting == HouseSetting.MaxPlaces).Select(item => item.Value).ToArray());

            // The paper's dishes, per 100 g, each crediting it.
            var foods = await db.FoodItemVersions.IgnoreQueryFilters().Where(item => item.TenantId == houseId).ToListAsync();
            Assert.HasCount(DemoWorkspaceCast.HouseFoods.Count, foods);
            Assert.IsTrue(foods.All(item => item.SourceAttribution == DemoWorkspaceCast.HouseFoodSource && item.FibreGrams == 0m));

            // One sign-up each; the one on a full week waits with no profile; one earlier week of five joiners or more
            // and one of fewer (CX23a), counted on the house's weeks.
            var signUps = await db.TraineeSignUps.IgnoreQueryFilters().Where(item => item.TenantId == houseId).ToListAsync();
            Assert.HasCount(houseTrainees.Count, signUps);
            var waiting = signUps.Single(item => item.ConfirmedAtUtc is null);
            Assert.AreEqual(
                (house[DemoHouseStory.Waiting], true, (Guid?)null),
                (waiting.UserId, waiting.EmailConfirmedAtUtc is not null, waiting.ClientProfileId));

            // Plans: Free for everyone with a place, Pro and Max booked from an ask with the exact price in its currency.
            var enrollments = await db.ClientEnrollments.IgnoreQueryFilters().Where(item => item.TenantId == houseId).ToListAsync();
            Assert.AreEqual(houseTrainees.Count - 1, enrollments.Count(item => item.HouseTier == HouseTier.Free));
            var paid = enrollments.Where(item => item.HouseTier is HouseTier.ProPlus or HouseTier.Max).ToList();
            Assert.HasCount(2, paid);
            Assert.IsTrue(paid.All(item =>
                item.Status == EnrollmentStatus.Active && item.StartDate <= today && today < item.EndDateExclusive));
            var receipts = await db.PaymentRecords.IgnoreQueryFilters().Where(item => item.TenantId == houseId).ToListAsync();
            Assert.HasCount(2, receipts);
            foreach (var receipt in receipts)
            {
                var plan = paid.Single(item => item.Id == receipt.EnrollmentId);
                Assert.AreEqual(
                    (PaymentOperation.Receipt, plan.PriceAmount, plan.PriceCurrency),
                    (receipt.Operation, receipt.Amount, receipt.CurrencyCode));
            }

            Assert.AreEqual(
                (10m, 60m, DemoWorkspaceCast.Currency),
                (paid.Single(item => item.HouseTier == HouseTier.ProPlus).PriceAmount,
                    paid.Single(item => item.HouseTier == HouseTier.Max).PriceAmount,
                    paid.Select(item => item.PriceCurrency).Distinct().Single()));
            Assert.AreEqual(
                DemoWorkspaceCast.HouseProWeighIns.Count + DemoWorkspaceCast.HouseMaxWeighIns.Count,
                await db.BodyweightObservations.IgnoreQueryFilters().CountAsync(item => item.TenantId == houseId));
            Assert.AreEqual(1, await db.ClientNutritionPlans.IgnoreQueryFilters()
                .CountAsync(item => item.TenantId == houseId && item.Status == ClientNutritionPlanStatus.Active));
        }

        // What the house's people see.
        var admin = await requests.AsAsync<IHouseAdminService, HouseAdminView>(
            new DemoActor(adminId, null), service => service.GetAsync(CancellationToken.None));
        Assert.AreEqual((TraineeSignUpStatus.Full, joinedThisWeek), (admin.SignUp!.Status, admin.SignUp.SignUpsThisWeek));
        Assert.IsTrue(admin.Settings.Where(item => item.Value is not null || item.Version > 0)
            .All(item => item.ChangedByName == DemoWorkspaceCast.PlatformAdmin.DisplayName));
        var signUp = await requests.AsAsync<ITraineeSignUpService, TraineeSignUpStatusView>(
            DemoActor.Anonymous, service => service.GetStatusAsync(CancellationToken.None));
        Assert.AreEqual(TraineeSignUpStatus.Full, signUp.Status);
        var talaReads = await requests.AsAsync<ITraineeSignUpService, TraineeSignUpStatusView>(
            new DemoActor(house[DemoHouseStory.Waiting], null), service => service.GetStatusAsync(CancellationToken.None));
        Assert.AreEqual(TraineeCallerSignUp.Waiting, talaReads.CallerSignUp);

        var weeks = await requests.AsAsync<ITraineeFirstWeeksService, TraineeFirstWeeksView?>(
            new DemoActor(nadimId, houseId), service => service.GetAsync(CancellationToken.None));
        Assert.IsTrue(weeks!.Weeks.Any(week => week.Joined >= 5), "An earlier week of five joiners or more.");
        Assert.IsTrue(weeks.Weeks.Skip(1).Any(week => week.FewerThanFive), "An earlier week of fewer.");

        foreach (var (story, userId) in house.Where(item => item.Key != DemoHouseStory.Waiting))
        {
            var self = await requests.AsAsync<IClientProfileApplicationService, ClientSelfProfile?>(
                new DemoActor(userId, houseId), service => service.GetSelfAsync(CancellationToken.None));
            Assert.AreEqual((true, false), (self!.SelfDirected, self.FirstRunDue), $"{story} opens on Today.");
            if (story == DemoHouseStory.Max)
            {
                Assert.AreNotEqual(ClientOnboardingStatus.NotStarted, self.OnboardingStatus, "Max's three quick questions are answered.");
            }
        }

        async Task<ClientTrainingDayResult> TodayOf(DemoHouseStory story) =>
            await requests.AsAsync<ITrainingApplicationService, ClientTrainingDayResult>(
                new DemoActor(house[story], houseId), service => service.GetTodayAsync(CancellationToken.None));

        // Joined today: the starter followed, its first session tomorrow. Joined yesterday: Day A due today, nothing logged.
        var lara = (await TodayOf(DemoHouseStory.JoinedToday)).Starter!;
        Assert.AreEqual(((ClientStarterDueView?)null, today.AddDays(1), "Day A"), (lara.Due, lara.Next!.Day, lara.Next.Name));
        var fadi = await TodayOf(DemoHouseStory.StartsToday);
        Assert.AreEqual(("Day A", today, 0), (fadi.Starter!.Due!.Name, fadi.Starter.Due.Day, fadi.Week!.TrainedToday));

        // The full ring and the dinner face need an earlier day of this house week, which a Monday has not.
        var hiba = await TodayOf(DemoHouseStory.WeekDone);
        var rima = await TodayOf(DemoHouseStory.RestDay);
        if (weekFirstDay)
        {
            Assert.AreEqual(("Day A", false), (hiba.Starter!.DoneToday!.Name, hiba.Starter.WeekDoneToday));
            Assert.AreEqual(("Day A", 2), (rima.Starter!.Due!.Name, rima.Starter.ProgramWeek));
        }
        else
        {
            Assert.AreEqual(
                (true, 2, 2, true, (DateOnly?)today),
                (hiba.Starter!.WeekDoneToday, hiba.Starter.WeekDoneCount, hiba.Starter.WeekSessionCount,
                    hiba.Week!.TrainedBeforeToday, hiba.Week.WeekDoneOn));
            Assert.AreEqual(
                (2, (ClientStarterDueView?)null, 0, true),
                (rima.Starter!.ProgramWeek, rima.Starter.Due, rima.Week!.TrainedToday, rima.Week.TrainedBeforeToday));
        }

        // Pro: Strength Base 1's week 2, its Day B today, and a worked-out target with no weekly check yet.
        var sami = await TodayOf(DemoHouseStory.Pro);
        Assert.AreEqual("Day B", sami.Workouts.Single().Name);

        // CX20a6 (TRN-044): Start followed the days Sami answered, the start day's weekday and three days on, so Day A falls
        // on the start day's weekday and Day B three days on in each of the four weeks, and the shelf says they are hers.
        var samiShelf = (await requests.AsAsync<ITrainingApplicationService, HouseProgramsView?>(
            new DemoActor(house[DemoHouseStory.Pro], houseId), service => service.GetHouseProgramsAsync(CancellationToken.None)))!;
        var strengthBase = samiShelf.Programs.Single(item => item.Name == "Strength Base 1");
        Assert.AreEqual((true, 2), (strengthBase.FollowsOwnDays, strengthBase.DaysNeeded));
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            var programId = samiShelf.Running!.ProgramId;
            var started = await db.TrainingMesocycles.IgnoreQueryFilters()
                .Where(item => item.Id == programId).Select(item => item.StartDate).SingleAsync();
            var placed = await (
                from week in db.MesocycleWeeks.IgnoreQueryFilters()
                join session in db.TrainingSessions.IgnoreQueryFilters() on week.Id equals session.MesocycleWeekId
                where week.MesocycleId == programId
                orderby week.WeekNumber, session.Position
                select session.ScheduledDate).ToListAsync();
            CollectionAssert.AreEqual(
                Enumerable.Range(0, 4).SelectMany(week => new[] { started.AddDays(7 * week), started.AddDays((7 * week) + 3) }).ToArray(),
                placed.ToArray());
        }
        var samiNumbers = await requests.AsAsync<INutritionApplicationService, OwnTargetResult>(
            new DemoActor(house[DemoHouseStory.Pro], houseId), service => service.GetOwnTargetAsync(CancellationToken.None));
        Assert.AreEqual((true, false), (samiNumbers.Numbers!.Target is not null, samiNumbers.Numbers.WeeklyCheckDue));

        // The open ask with the money said sent is in Needs you for the house's coach, though asks read closed now and
        // Max reads closed while Mira's runs.
        var joelleToday = await requests.AsAsync<ICoachOverviewService, CoachTodayView>(
            new DemoActor(joelleId, houseId), service => service.GetTodayAsync(CancellationToken.None));
        var askedFor = DemoWorkspaceCast.Atlas.HouseTrainees.Single(trainee => trainee.Story == DemoHouseStory.AskSent);
        Assert.AreEqual(
            askedFor.FirstName,
            joelleToday.Attention.Single(item => item.Kind == CoachAttentionKind.PlanAskMoneySent).Client.FirstName);
        var joePlans = await requests.AsAsync<IHousePlanAskService, HousePlansView?>(
            new DemoActor(house[DemoHouseStory.AskSent], houseId), service => service.GetOwnAsync(CancellationToken.None));
        Assert.AreEqual(
            (false, HouseTier.ProPlus, 1),
            (joePlans!.AsksOpen, joePlans.Plans.Select(plan => plan.Tier).Distinct().Single(), joePlans.Asks.Count));

        using var again = new StringWriter();
        Assert.AreEqual(2, await DemoWorkspaceCommand.RunAsync(
            factory.Services, DemoWorkspaceCommand.DefaultPassword, again, demo, CancellationToken.None));
        Assert.Contains("already in this database", again.ToString());

        // The other cast built into the same database leaves the one house as it was. Lynn alone, who has no
        // program, keeps the second build short. It is built the way a copy that leaves this computer is
        // (--house closed): the house's sign-up closes, its sample WhatsApp number goes, and the admin is no admin.
        var lynnOnly = DemoWorkspaceCast.Sample.WithClients(
            [.. DemoWorkspaceCast.Sample.Clients.Where(client => client.Key == "lynn")]);
        using var second = new StringWriter();
        Assert.AreEqual(0, await DemoWorkspaceCommand.RunAsync(
            factory.Services, DemoWorkspaceCommand.DefaultPassword, second, lynnOnly, CancellationToken.None, closeHouse: true),
            second.ToString());
        Assert.Contains("This database already had a house, which is left as it was.", second.ToString());
        Assert.Contains(
            $"For a copy: {DemoWorkspaceCast.HouseName}'s sign-up is closed, its WhatsApp number emptied, and " +
            $"{DemoWorkspaceCast.PlatformAdmin.Email} is no longer a platform admin.",
            second.ToString());
        var closed = await requests.AsAsync<ITraineeSignUpService, TraineeSignUpStatusView>(
            DemoActor.Anonymous, service => service.GetStatusAsync(CancellationToken.None));
        Assert.AreEqual((TraineeSignUpStatus.Closed, null), (closed.Status, closed.Contact));
        var joeAfter = await requests.AsAsync<IHousePlanAskService, HousePlansView?>(
            new DemoActor(house[DemoHouseStory.AskSent], houseId), service => service.GetOwnAsync(CancellationToken.None));
        Assert.IsNull(joeAfter!.Contact);
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            Assert.AreEqual(houseId, (await db.Tenants.SingleAsync(item => item.IsHouse)).Id);
            var houseRoles = await db.TenantMemberships.IgnoreQueryFilters()
                .Where(item => item.TenantId == houseId && item.Status == MembershipStatus.Active)
                .GroupBy(item => item.Role)
                .ToDictionaryAsync(group => group.Key, group => group.Count());
            Assert.AreEqual(
                (3, 1, 1, houseTrainees.Count - 1),
                (houseRoles.Count, houseRoles[TenantRole.Owner], houseRoles[TenantRole.Coach], houseRoles[TenantRole.Client]));
            Assert.AreEqual(3, await db.CoachingProducts.IgnoreQueryFilters().CountAsync(item => item.TenantId == houseId));
            Assert.AreEqual(houseTrainees.Count, await db.TraineeSignUps.IgnoreQueryFilters().CountAsync(item => item.TenantId == houseId));
            Assert.AreEqual(1, await db.Tenants.CountAsync(item => item.Name == lynnOnly.WorkspaceName));
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.IsEmpty(await users.GetUsersInRoleAsync(SystemRoles.PlatformAdmin));
        }
    }

    private static async Task<(Guid TenantId, Guid OwnerId, Guid OmarId, Guid LeaId, Guid MayaId)> PeopleAsync(IServiceProvider services)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var tenantId = await db.Tenants.Where(item => item.Name == DemoWorkspaceCast.WorkspaceName).Select(item => item.Id).SingleAsync();
        var owner = await db.Users.SingleAsync(user => user.Email == DemoWorkspaceCast.Atlas.Owner.Email);
        var omar = await db.Users.SingleAsync(user => user.Email == "omar@atlas.example");
        var lea = await db.Users.SingleAsync(user => user.Email == "lea@atlas.example");
        var heroEmail = DemoWorkspaceCast.Atlas.Clients.Single(client => client.IsHero).Email;
        var maya = await db.Users.SingleAsync(user => user.Email == heroEmail);
        return (tenantId, owner.Id, omar.Id, lea.Id, maya.Id);
    }
}
