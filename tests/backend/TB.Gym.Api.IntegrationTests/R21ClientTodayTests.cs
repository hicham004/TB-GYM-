using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task R21WeekAndCoachReadsStayWithTheCurrentClientAndWorkspace()
    {
        var today = TenantToday();
        using var coachA = CreateClient();
        var tenantA = await RegisterCoachAsync(coachA, "r21-coach-a@example.test", "Coach", "Alpha");
        using var client = CreateClient();
        var clientA = await InviteAndAcceptAsync(coachA, client, "r21-client@example.test", true);
        SetTenant(client, tenantA);
        var resources = await CreateTrainingResourcesAsync(coachA, clientA, 8, 1, today);
        var block = await AssignAsync(coachA, clientA, resources, today);

        var week = await ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week");
        Assert.IsTrue(week.IsAllowed);
        Assert.HasCount(7, week.Days);
        Assert.AreEqual(today, week.LocalDate);
        Assert.AreEqual(1, week.Days.Single(day => day.Date == today).Scheduled);
        Assert.AreEqual(0, week.Days.Single(day => day.Date == today).Completed);
        var coach = await ReadSliceAsync<OwnCoachView>(client, "/api/client-profile/me/coach");
        Assert.AreEqual("Coach", coach.Name);

        var blockView = await ReadSliceAsync<TrainingMesocycleView>(coachA,
            $"/api/training/mesocycles/{block.Id}");
        await RefreshCsrfAsync(coachA);
        await AssertStatusAsync(await coachA.PutAsJsonAsync(
            $"/api/training/mesocycles/{block.Id}/weeks/{blockView.Weeks[0].Id}/publish",
            new { isPublished = false, blockView.Version }), HttpStatusCode.OK);
        week = await ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week");
        Assert.AreEqual(0, week.Days.Sum(day => day.Scheduled), "An unshared week is private.");

        using var coachB = CreateClient();
        var tenantB = await RegisterCoachAsync(coachB, "r21-coach-b@example.test", "Beta Coach", "Beta");
        await InviteAndAcceptAsync(coachB, client, "r21-client@example.test", false);
        SetTenant(client, tenantB);
        Assert.AreEqual("Beta Coach",
            (await ReadSliceAsync<OwnCoachView>(client, "/api/client-profile/me/coach")).Name);
        Assert.IsFalse((await ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week")).IsAllowed);

        using var stranger = CreateClient();
        await AssertStatusAsync(await stranger.GetAsync("/api/training/me/week"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await stranger.GetAsync("/api/client-profile/me/coach"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await coachA.GetAsync("/api/training/me/week"), HttpStatusCode.Forbidden);
        SetTenant(client, Guid.NewGuid());
        await AssertStatusAsync(await client.GetAsync("/api/training/me/week"), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await client.GetAsync("/api/client-profile/me/coach"), HttpStatusCode.Forbidden);
    }

    [TestMethod]
    public async Task R21ThemeModeIsValidatedAndRememberedOnTheAccount()
    {
        using var account = CreateClient();
        await RegisterCoachAsync(account, "r21-theme@example.test", "Theme", "Owner");
        Assert.AreEqual("system", (await ReadSliceAsync<ThemeUser>(account, "/api/auth/me")).PreferredThemeMode);
        await RefreshCsrfAsync(account);
        await AssertStatusAsync(await account.PutAsJsonAsync("/api/auth/me/theme", new { mode = "neon" }),
            HttpStatusCode.BadRequest);
        Assert.AreEqual("system", (await ReadSliceAsync<ThemeUser>(account, "/api/auth/me")).PreferredThemeMode);
        var saved = await account.PutAsJsonAsync("/api/auth/me/theme", new { mode = "dark" });
        await AssertStatusAsync(saved, HttpStatusCode.OK);
        Assert.AreEqual("dark", (await RequiredJsonAsync<ThemeUser>(saved)).PreferredThemeMode);
        Assert.AreEqual("dark", (await ReadSliceAsync<ThemeUser>(account, "/api/auth/me")).PreferredThemeMode);

        using var stranger = CreateClient();
        await AssertStatusAsync(await stranger.PutAsJsonAsync("/api/auth/me/theme", new { mode = "light" }),
            HttpStatusCode.Unauthorized);
    }

    /// <summary>
    /// The trainee fix plan's CX14a (its CX14a2 half): the day read carries this house week's workouts for a trainee of the
    /// house on Free, Pro and Max, as the plate reads them (TRN-035), and the day their own target was reached; a coach's
    /// client reads none. The house's week is moved to start today.
    /// </summary>
    [TestMethod]
    public async Task R21CX14aTheDayReadCarriesTheWeekForEachTraineeOfTheHouseAndNoneForACoachsClient()
    {
        var today = N9b1FStartAtMidday();
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "r21-cx14a2-zeina@example.test", "Zeina Aoun", "R21 CX14a2 Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "r21-cx14a2-karim@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(coach, karimId, today);
        var karims = await CX14aDayAsync(karim);
        Assert.AreEqual((true, (ClientDayWeekView?)null), (karims.IsAllowed, karims.Week), "a coach's client");

        using var space = await N9c5MaxSpaceAsync("r21-cx14a2");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        var squat = await CreateExerciseAsync(house.Owner, "R21 CX14a2 Squat", [], []);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "r21-cx14a2-dalia@example.test", "Dalia", "Nassar", address: "198.51.100.150");
        using var rami = await N9a1TraineeAsync(house.TenantId, "r21-cx14a2-rami@example.test", "Rami", "Saleh", address: "198.51.100.151");
        using var maya = await N9a1TraineeAsync(house.TenantId, "r21-cx14a2-maya@example.test", "Maya", "Rahman", address: "198.51.100.152");
        await N9c1AskAndBookAsync(space.Space, rami);
        await N9c5OnMaxAsync(space, maya);

        // Free, Pro and Max: the week, nothing done yet.
        foreach (var (who, trainee) in new[] { ("Free", dalia), ("Pro", rami), ("Max", maya) })
        {
            Assert.AreEqual(new ClientDayWeekView(0, false, null), (await CX14aDayAsync(trainee.Client)).Week, who);
        }

        // Dalia means to train two days a week. Two workouts of her own today: trained today twice, one day of two.
        await CX14aDaysPerWeekAsync(dalia.Client, 2);
        await T12aFinishedOwnAsync(dalia.Client, (squat.Id, [(5, 60m)]));
        Assert.AreEqual(new ClientDayWeekView(1, false, null), (await CX14aDayAsync(dalia.Client)).Week);
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        await T12aFinishedOwnAsync(dalia.Client, (squat.Id, [(5, 62.5m)]));
        Assert.AreEqual(new ClientDayWeekView(2, false, null), (await CX14aDayAsync(dalia.Client)).Week);

        // The next day: trained earlier this week; one more reaches her two days, that day.
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.AreEqual(new ClientDayWeekView(0, true, null), (await CX14aDayAsync(dalia.Client)).Week);
        await T12aFinishedOwnAsync(dalia.Client, (squat.Id, [(5, 65m)]));
        Assert.AreEqual(new ClientDayWeekView(1, true, today.AddDays(1)), (await CX14aDayAsync(dalia.Client)).Week);
    }

    /// <summary>A trainee with no days kept says how many days a week they mean to train (CX13a's answers).</summary>
    private static async Task CX14aDaysPerWeekAsync(HttpClient trainee, int days) =>
        await CX13aChangedAsync(trainee, CX13aBody((await CX13aSelfAsync(trainee)).Version, daysPerWeek: days));

    /// <summary>A trainee with no days kept answers "Not sure yet".</summary>
    private static async Task CX14aNotSureAsync(HttpClient trainee) =>
        await CX13aChangedAsync(trainee, CX13aBody((await CX13aSelfAsync(trainee)).Version, notSure: true));

    private sealed record ThemeUser(string PreferredThemeMode);
}
