using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// MP4d, a trainee stops a meal plan they picked (NUT-021), against PostgreSQL: the days they logged stay the plan's, read
/// with their log and counted in the week, and the rest go back to the calorie log and the next Start, which begins on the
/// first free day. On Max the coach's list marks the pick, the coach ends it the same way and assigns their own, and the
/// trainee cannot stop the coach's plan. Another trainee finds nothing to stop. Every name and figure is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task MP4dAStopKeepsTheDaysLoggedAndTheNextStartTakesTheFirstFreeDay()
    {
        var today = N9b1FStartAtMidday();
        var yesterday = today.AddDays(-1);
        var tomorrow = today.AddDays(1);
        N9b1FSetHouseDay(yesterday);
        using var house = await N9a1OpenHouseAsync("mp4d-stop", withCoach: true);
        await CX14aWeekStartsTodayAsync(house.TenantId, yesterday);
        var coach = house.Coach!;
        var pro = await MP4bProWithNutritionAsync(house);
        using var talia = await N9a1TraineeAsync(house.TenantId, "mp4d-stop-talia@example.test", "Talia", "Wexford", CX39aBirthDate(yesterday, 28), address: "198.51.100.217");
        var ask = await N9c1AskedAsync(talia.Client, pro.Offers[0].Id);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, yesterday, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var oats = await R44aRecipeAsync(coach, "MP4d Overnight oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4d Chicken bowl", 40m);
        var plan = await MP4bPlanAsync(coach, oats, chicken, "MP4d Lean plates", 2100m);
        var listing = await MP4aOfferedAsync(coach, plan.Id, "Anyone starting out");

        // Yesterday she starts the plan and logs a meal; today she stops it.
        var first = await MP4cStartedAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(yesterday, first.StartDate);
        var loggedYesterday = await MP4dLoggedAsync(talia.Client, yesterday);
        N9b1FSetHouseDay(today);
        Assert.AreEqual(
            new HouseMealPlanStoppedView(first.PlanId, "MP4d Lean plates", yesterday, today),
            await MP4dStoppedAsync(talia.Client, first.Version));

        // Yesterday still reads with its log and counts in the week; today is free for the calorie log.
        var kept = (await MP4cDayAsync(talia.Client, yesterday))!;
        Assert.AreEqual(
            (first.PlanId, loggedYesterday.SelectedCalories, loggedYesterday.Slots[0].SelectedChoiceId),
            (kept.PlanId, kept.SelectedCalories, kept.Slots[0].SelectedChoiceId));
        Assert.IsNull(await MP4cDayAsync(talia.Client, today));
        var week = (await CX17aDayAsync(talia.Client)).Week;
        Assert.AreEqual(
            (true, loggedYesterday.SelectedCalories, false),
            (week.Single(item => item.Date == yesterday).MealPlanDay, week.Single(item => item.Date == yesterday).Calories, week.Single(item => item.Date == today).MealPlanDay));
        var shelf = await MP4bShelfAsync(talia.Client);
        Assert.AreEqual(
            ((HouseMealPlanOwnPlanView?)null, (DateOnly?)today, first.PlanId, yesterday, today, true),
            (shelf.Running, shelf.StartsOn, shelf.EndedLast!.PlanId, shelf.EndedLast.StartDate, shelf.EndedLast.EndDateExclusive, shelf.EndedLast.Stopped));

        // The next Start begins today. She logs today's meal and stops again: today stays the plan's, so it frees from tomorrow.
        var second = await MP4cStartedAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(today, second.StartDate);
        await MP4dLoggedAsync(talia.Client, today);
        var stopped = await MP4dStoppedAsync(talia.Client, second.Version);
        Assert.AreEqual(new HouseMealPlanStoppedView(second.PlanId, "MP4d Lean plates", today, tomorrow), stopped);
        Assert.AreEqual((DateOnly?)tomorrow, (await MP4bShelfAsync(talia.Client)).StartsOn);

        // Asked again, the stop answers what it ended; the next Start begins tomorrow and runs from there.
        Assert.AreEqual(stopped, await MP4dStoppedAsync(talia.Client, second.Version));
        var third = await MP4cStartedAsync(talia.Client, listing.ListingId);
        Assert.AreEqual(tomorrow, third.StartDate);
        var running = (await MP4bShelfAsync(talia.Client)).Running!;
        Assert.AreEqual(
            (third.PlanId, tomorrow, true, (Guid?)listing.ListingId, false),
            (running.PlanId, running.StartDate, running.PickedByClient, running.ListingId, running.Stopped));
        Assert.AreEqual(second.PlanId, (await MP4cDayAsync(talia.Client, today))!.PlanId);
        Assert.AreEqual(third.PlanId, (await MP4cDayAsync(talia.Client, tomorrow))!.PlanId);
    }

    [TestMethod]
    public async Task MP4dTheCoachSeesAMaxTraineesPickEndsItAndAssignsTheirOwnWhichTheTraineeCannotStop()
    {
        var today = N9b1FStartAtMidday();
        var tomorrow = today.AddDays(1);
        using var space = await N9c5MaxSpaceAsync("mp4d-coach");
        var house = space.House;
        var coach = house.Coach!;
        using var lina = await N9a1TraineeAsync(house.TenantId, "mp4d-coach-lina@example.test", "Lina", "Khoury", CX39aBirthDate(today, 28), address: "198.51.100.218");
        var maxId = (await N9c5OnMaxAsync(space, lina)).Outcome!.EnrollmentId!.Value;
        await AssertStatusAsync(await CX43WeighAsync(lina.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(lina.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var oats = await R44aRecipeAsync(coach, "MP4d Max oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4d Max chicken", 40m);
        var plan = await MP4bPlanAsync(coach, oats, chicken, "MP4d Max plates", 2100m);
        var listing = await MP4aOfferedAsync(coach, plan.Id, "Anyone starting out");

        // She picks a plan: her coach's list marks it as hers, with its own target and no calculation.
        var started = await MP4cStartedAsync(lina.Client, listing.ListingId);
        var listed = (await ReadSliceAsync<ClientNutritionPlanSummary[]>(coach, R53dPlansUrl(lina.ProfileId))).Single();
        Assert.AreEqual(
            (started.PlanId, true, (Guid?)null, 2100m, (DateTimeOffset?)null),
            (listed.Id, listed.PickedByClient, listed.CalculationSnapshotId, listed.CalorieTarget, listed.StoppedAtUtc));

        // She logs today; her coach ends the pick, which keeps today, and the list says why.
        await MP4dLoggedAsync(lina.Client, today);
        await RefreshCsrfAsync(coach);
        var response = await coach.PostAsJsonAsync(A6CancelUrl(lina.ProfileId, listed.Id), new { reason = "Moving Lina to a plan of mine.", listed.Version });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var ended = await ReadSlicePayloadAsync<ClientNutritionPlanSummary>(response);
        Assert.AreEqual(
            (ClientNutritionPlanStatus.Active, today, tomorrow, true, "Moving Lina to a plan of mine."),
            (ended.Status, ended.StartDate, ended.EndDateExclusive, ended.PickedByClient, ended.StopReason));
        Assert.IsNotNull(ended.StoppedAtUtc);
        Assert.AreEqual(ended, (await ReadSliceAsync<ClientNutritionPlanSummary[]>(coach, R53dPlansUrl(lina.ProfileId))).Single());

        // The coach assigns their own from the first free day; today stays the pick's, tomorrow is the coach's.
        await CX17aMealPlanAsync(coach, lina.ProfileId, maxId, tomorrow, 2);
        var coachs = (await ReadSliceAsync<ClientNutritionPlanSummary[]>(coach, R53dPlansUrl(lina.ProfileId))).Single(item => !item.PickedByClient);
        Assert.AreEqual((tomorrow, false), (coachs.StartDate, coachs.CalculationSnapshotId is null));
        Assert.AreEqual(started.PlanId, (await MP4cDayAsync(lina.Client, today))!.PlanId);
        Assert.AreEqual(coachs.Id, (await MP4cDayAsync(lina.Client, tomorrow))!.PlanId);

        // She cannot stop her coach's plan, and another trainee finds nothing of theirs to stop.
        var shelf = await MP4bShelfAsync(lina.Client);
        Assert.AreEqual((coachs.Id, false), (shelf.Running!.PlanId, shelf.Running.PickedByClient));
        await A6AssertConflictAsync(await MP4dStopAsync(lina.Client, shelf.Running.Version), HouseMealPlanRules.FromCoachCode);
        using var omar = await N9a1TraineeAsync(house.TenantId, "mp4d-coach-omar@example.test", "Omar", "Jaber", address: "198.51.100.219");
        await AssertStatusAsync(await MP4dStopAsync(omar.Client, shelf.Running.Version), HttpStatusCode.NotFound);
    }

    private static async Task<HttpResponseMessage> MP4dStopAsync(HttpClient trainee, uint version)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync($"{MP4bShelfUrl}/running/stop", new { version });
    }

    private static async Task<HouseMealPlanStoppedView> MP4dStoppedAsync(HttpClient trainee, uint version)
    {
        var response = await MP4dStopAsync(trainee, version);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<HouseMealPlanStoppedView>(response);
    }

    /// <summary>The trainee logs one serving of the first option of the day's first meal; the day as the answer reads it.</summary>
    private static async Task<ClientNutritionDayView> MP4dLoggedAsync(HttpClient trainee, DateOnly day)
    {
        var planDay = await MP4cDayAsync(trainee, day) ?? throw new AssertFailedException($"No meal plan holds {Iso(day)}.");
        var slot = planDay.Slots[0];
        await RefreshCsrfAsync(trainee);
        var response = await trainee.PutAsJsonAsync("/api/nutrition/me/choices", new
        {
            planDayId = planDay.PlanDayId,
            planSlotId = slot.Id,
            choiceId = slot.Choices[0].Id,
            actualServings = 1m,
            dailyLogVersion = planDay.DailyLogVersion,
        });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var logged = await ReadSlicePayloadAsync<ClientNutritionDayView>(response);
        Assert.IsGreaterThan(0m, logged.SelectedCalories);
        return logged;
    }
}
