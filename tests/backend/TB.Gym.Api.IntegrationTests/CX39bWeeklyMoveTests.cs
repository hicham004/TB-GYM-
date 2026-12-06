using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Progress;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX39b against PostgreSQL (NUT-018, ADR 0008 amended, ADR 0045; the owner's food ladder of 3
/// December 2026): a worked-out target of a trainee on Pro or Max is weighed once a house week when Food asks, from the
/// weigh-ins' trend and what was eaten in the 14 days before the week, never in its first two weeks, never for a number of
/// one's own, with numbers off, on Free or while the body-data yes is due; missed weeks are not made up; the calorie log
/// and the target read count the move from the week's first day. Every name and figure here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX39bCheckUrl = "/api/nutrition/me/target/weekly-check";

    private const string CX39bNotDueMessage = "Your next weekly check isn't due yet.";

    // A weight no other test types, so a log line holding it can only have come from here.
    private const decimal CX39bWeight = 79.417m;

    [TestMethod]
    public async Task CX39bAWeekIsWeighedOnceFromItsThirdWeekAndBothReadsCountTheMoveFromItsFirstDay()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39b-move");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39b-move-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.221");
        await CX39aOnProAsync(space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        var set = (await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m))).Target!;

        // In its first two weeks no week is due.
        var fresh = await CX39aReadAsync(talia.Client);
        Assert.AreEqual((false, (OwnTargetWeeklyCheckView?)null), (fresh.WeeklyCheckDue, fresh.LatestWeeklyCheck));
        Assert.AreEqual(("weekly_check_not_due", CX39bNotDueMessage), await A7ConflictAsync(await CX39bCheckAsync(talia.Client)));
        N9b1FSetHouseDay(today.AddDays(13));
        Assert.IsFalse((await CX39aReadAsync(talia.Client)).WeeklyCheckDue, "Day 13 is still the week before.");

        // Day 14 starts the first week due. Its facts are the 14 days before it: six weigh-ins and 2,400 kcal every day.
        var week = today.AddDays(14);
        N9b1FSetHouseDay(week);
        var weights = new (int Day, decimal Kilograms)[] { (0, 80m), (3, 79.9m), (5, 79.8m), (8, 79.7m), (10, 79.6m), (13, CX39bWeight) };
        foreach (var (day, kilograms) in weights.Skip(1))
        {
            await AssertStatusAsync(await CX43WeighAsync(talia.Client, today.AddDays(day), kilograms), HttpStatusCode.OK);
        }

        await CX39bEatAsync(talia.Client, today, 14, 2_400m);
        var due = await CX39aReadAsync(talia.Client);
        Assert.AreEqual((true, (OwnTargetWeeklyCheckView?)null, 2_350m), (due.WeeklyCheckDue, due.LatestWeeklyCheck, due.Target!.ShownCalories));

        // What SelfServeWeeklyMove makes of the same facts: the trend Progress works out, every day logged.
        var trend = BodyweightTrendEwma.Calculate(weights.Select(item => new BodyweightTrendSample(today.AddDays(item.Day), item.Kilograms)), today, week)
            .Select(point => new OwnTargetTrendPoint(point.Date, point.EstimateKilograms));
        var expected = SelfServeWeeklyMove.Weigh(
            new OwnTargetWeeklyTarget(2_332.9m, 1_777.5m, OwnTargetGuard.RestingFloor, -440m, 178m, today),
            week,
            SelfServeWeeklyMove.Facts(week, trend, Enumerable.Range(0, 14).ToDictionary(day => today.AddDays(day), _ => 2_400m)));
        Assert.AreEqual(OwnTargetWeeklyOutcome.Moved, expected.Outcome);

        var weighed = await CX39bCheckedAsync(talia.Client);
        var check = weighed.LatestWeeklyCheck!;
        Assert.AreEqual(
            ("SelfServeWeeklyMove", "1.0", week, OwnTargetWeeklyOutcome.Moved, 2_332.9m, expected.AfterCalories, expected.ShownCalories, expected.MoveCalories),
            (check.MethodKey, check.MethodVersion, check.WeekStart, check.Outcome, check.BeforeCalories, check.AfterCalories, check.ShownCalories, check.MoveCalories));
        Assert.AreEqual((1_777.5m, expected.StoppedAtFloor, expected.Guard), (check.FloorCalories, check.StoppedAtFloor, check.Guard));
        Assert.AreEqual(
            (today, week, 6, 7, 7, (decimal?)2_400m, expected.EnergyCalories, expected.BurnedCalories, expected.WantedCalories, expected.Bmi),
            (check.Facts.WindowStart, check.Facts.WindowEnd, check.Facts.WeighIns.Count, check.Facts.FirstHalfLoggedDays, check.Facts.SecondHalfLoggedDays,
                check.Facts.MeanIntakeCalories, check.Facts.EnergyCalories, check.Facts.BurnedCalories, check.Facts.WantedCalories, check.Facts.Bmi));
        CollectionAssert.AreEqual(
            expected.Facts.WeighIns.Select(point => new OwnTargetTrendPointView(point.Date, point.TrendKilograms)).ToArray(),
            check.Facts.WeighIns.ToArray());

        // The target read stands at the move, with the numbers it was set at beside it; protein does not move.
        Assert.IsFalse(weighed.WeeklyCheckDue);
        var target = weighed.Target!;
        Assert.AreEqual(
            (set.Id, expected.AfterCalories, expected.ShownCalories, 2_332.9m, 2_350m, (decimal?)128m, today),
            (target.Id, target.TargetCalories, target.ShownCalories, target.CaloriesAsSet, target.ShownCaloriesAsSet, target.ProteinGrams, target.EffectiveOn));

        // The calorie log counts it from the week's first day; the day before keeps the target as it was.
        Assert.AreEqual(new FoodLogDayTargetView(expected.ShownCalories, 128m, false), (await CX17aDayAsync(talia.Client)).Target);
        Assert.AreEqual(new FoodLogDayTargetView(2_350m, 128m, false), (await CX17aDayAsync(talia.Client, week.AddDays(-1))).Target);

        // A second call answers with the check already kept, and a meal logged late changes nothing already weighed.
        await AssertStatusAsync(await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Late manoushe", 900m, today.AddDays(13))), HttpStatusCode.OK);
        var again = await CX39bCheckedAsync(talia.Client);
        Assert.AreEqual((check.Id, check.AfterCalories, (decimal?)2_400m), (again.LatestWeeklyCheck!.Id, again.LatestWeeklyCheck.AfterCalories, again.LatestWeeklyCheck.Facts.MeanIntakeCalories));
        Assert.AreEqual(1L, await CX39bChecksAsync(talia.ProfileId));

        // No weight or number reaches a log line.
        foreach (var figure in new[] { CX39bWeight, expected.AfterCalories, expected.Facts.WeighIns[^1].TrendKilograms })
        {
            Assert.DoesNotContain(figure.ToString(CultureInfo.InvariantCulture), RequiredSensitiveLogCapture.Text);
        }
    }

    [TestMethod]
    public async Task CX39bMissedWeeksAreNotMadeUpAndTwoCallsAtOnceKeepOneCheck()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39b-once");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx39b-once-jad@example.test", "Jad", "Saliba", CX39aBirthDate(today, 28), address: "198.51.100.222");
        await CX39aOnProAsync(space, jad);
        await AssertStatusAsync(await CX43WeighAsync(jad.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(jad.Client, CX39aReference(Guid.NewGuid(), height: 178m));

        // Away from day 14's week, back on day 23: only this week, from day 21, is weighed. Its 14 days before hold no
        // weigh-in, so it pauses, and the target stays.
        N9b1FSetHouseDay(today.AddDays(23));
        Assert.IsTrue((await CX39aReadAsync(jad.Client)).WeeklyCheckDue);

        // Two at once: the first is held at its insert, holding the trainee's lock; the second waits on that lock, then
        // answers with the first's check.
        HttpResponseMessage held;
        HttpResponseMessage waited;
        await RefreshCsrfAsync(jad.Client);
        RequiredInsertBarrier.Arm("nutrition.\"OwnTargetWeeklyChecks\"", 2);
        try
        {
            var a = jad.Client.PostAsync(CX39bCheckUrl, null);
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first check ended before its insert: {(await a).StatusCode}");
            }

            var b = jad.Client.PostAsync(CX39bCheckUrl, null);
            await N9b1FAwaitLockWaitAsync("food-log", b);
            RequiredInsertBarrier.Disarm();
            held = await a;
            waited = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first check's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(held, HttpStatusCode.OK);
        await AssertStatusAsync(waited, HttpStatusCode.OK);
        var first = (await ReadSlicePayloadAsync<OwnNumbersView>(held)).LatestWeeklyCheck!;
        Assert.AreEqual(first.Id, (await ReadSlicePayloadAsync<OwnNumbersView>(waited)).LatestWeeklyCheck!.Id);
        Assert.AreEqual(
            (today.AddDays(21), OwnTargetWeeklyOutcome.PausedWeighIns, 2_332.9m, 2_332.9m, 0m, (OwnTargetGuard?)null, 0, (decimal?)null),
            (first.WeekStart, first.Outcome, first.BeforeCalories, first.AfterCalories, first.MoveCalories, first.Guard, first.Facts.WeighIns.Count, first.Facts.BurnedCalories));
        // The one check kept is day 21's: day 14's week is never made up.
        Assert.AreEqual(1L, await CX39bChecksAsync(jad.ProfileId));
        var read = await CX39aReadAsync(jad.Client);
        Assert.AreEqual((false, first.Id, 2_350m), (read.WeeklyCheckDue, read.LatestWeeklyCheck!.Id, read.Target!.ShownCalories));

        // One after the other: the same check again.
        Assert.AreEqual(first.Id, (await CX39bCheckedAsync(jad.Client)).LatestWeeklyCheck!.Id);
        Assert.AreEqual(1L, await CX39bChecksAsync(jad.ProfileId));
    }

    [TestMethod]
    public async Task CX39bNothingIsWeighedForAnOwnNumberWithNumbersOffOnFreeOrWhileTheBodyDataYesIsDue()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39b-none", withCoach: true);
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39b-none-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.223");
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx39b-none-mira@example.test", "Mira", "Saab", CX39aBirthDate(today, 34), address: "198.51.100.224");
        foreach (var trainee in new[] { talia, mira })
        {
            await CX39aOnProAsync(space, trainee);
            await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today, 80m), HttpStatusCode.OK);
            await CX39aWorkedAsync(trainee.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        }

        using var jad = await N9a1TraineeAsync(house.TenantId, "cx39b-none-jad@example.test", "Jad", "Saliba", address: "198.51.100.225");
        N9b1FSetHouseDay(today.AddDays(14));

        // A number of one's own is never weighed, and the read says no week is due.
        await CX39aOwnedAsync(talia.Client, Guid.NewGuid(), 2_400m);
        var own = await CX39aReadAsync(talia.Client);
        Assert.AreEqual((false, (OwnTargetWeeklyCheckView?)null, OwnTargetKind.OwnNumber), (own.WeeklyCheckDue, own.LatestWeeklyCheck, own.Target!.Kind));
        Assert.AreEqual(("weekly_check_not_due", "Your own number stays as you set it."), await A7ConflictAsync(await CX39bCheckAsync(talia.Client)));

        // Working it out again sets new numbers and starts the two weeks again.
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        Assert.IsFalse((await CX39aReadAsync(talia.Client)).WeeklyCheckDue);
        Assert.AreEqual(("weekly_check_not_due", CX39bNotDueMessage), await A7ConflictAsync(await CX39bCheckAsync(talia.Client)));

        // Numbers off: nothing due, the call refused; on again, the week is due.
        Assert.IsTrue((await CX39aReadAsync(mira.Client)).WeeklyCheckDue);
        var off = await CX39aSetNumbersAsync(mira.Client, true, null);
        Assert.IsFalse((await CX39aReadAsync(mira.Client)).WeeklyCheckDue);
        Assert.AreEqual(("numbers_off", "Your numbers are off. Turn them on first."), await A7ConflictAsync(await CX39bCheckAsync(mira.Client)));
        await CX39aSetNumbersAsync(mira.Client, false, off.NumbersOffVersion);

        // Free: the read is closed and the call names Pro.
        await AssertStatusAsync(await jad.Client.GetAsync(CX39aTargetUrl), HttpStatusCode.Forbidden);
        Assert.AreEqual(("house_numbers_need_pro", "Your numbers come with Pro."), await A7ConflictAsync(await CX39bCheckAsync(jad.Client)));

        // The door: signed out 401; the house's staff 403; a client the house invited and a coach's client elsewhere 404;
        // that client naming the house 403; a blocked trainee 403.
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await anonymous.PostAsync(CX39bCheckUrl, null), HttpStatusCode.Unauthorized);
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await AssertStatusAsync(await CX39bCheckAsync(staff), HttpStatusCode.Forbidden);
        }

        using var invited = CreateClient();
        await R31InviteAsync(house.Owner, invited, house.TenantId, "cx39b-none-rana@example.test", "Rana", "Aoun");
        using var owner = CreateClient();
        var elsewhere = await RegisterCoachAsync(owner, "cx39b-none-owner@example.test", "Hadi Nasr", "CX39b Other Gym");
        using var client = CreateClient();
        await R31InviteAsync(owner, client, elsewhere, "cx39b-none-karam@example.test", "Jad", "Karam");
        Assert.AreEqual(HttpStatusCode.NotFound, (await CX39bCheckAsync(invited)).StatusCode, "invited by the house");
        Assert.AreEqual(HttpStatusCode.NotFound, (await CX39bCheckAsync(client)).StatusCode, "a coach's client");
        SetTenant(client, house.TenantId);
        await AssertStatusAsync(await CX39bCheckAsync(client), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, mira.ProfileId, true);
        await AssertStatusAsync(await CX39bCheckAsync(mira.Client), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, mira.ProfileId, false);
        Assert.AreEqual((0L, 0L), (await CX39bChecksAsync(talia.ProfileId), await CX39bChecksAsync(mira.ProfileId)));

        // A body-data consent published and no yes: nothing due, the call refused, nothing kept; the target still reads.
        var published = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);
        var waiting = await CX39aReadAsync(mira.Client);
        // Mira is six years older than Talia: 30 kcal less resting, times her activity, shows 2,300.
        Assert.AreEqual((false, 2_300m), (waiting.WeeklyCheckDue, waiting.Target!.ShownCalories));
        await CX43AssertRefusedAsync(await CX39bCheckAsync(mira.Client), CX43TraineeSentence);
        Assert.AreEqual(0L, await CX39bChecksAsync(mira.ProfileId));

        // After the yes the week is due and weighed (no facts since the target: paused, the target as it was).
        await AssertStatusAsync(await CX43AcceptAsync(mira.Client, published.Id, null), HttpStatusCode.OK);
        Assert.IsTrue((await CX39aReadAsync(mira.Client)).WeeklyCheckDue);
        Assert.AreEqual(OwnTargetWeeklyOutcome.PausedWeighIns, (await CX39bCheckedAsync(mira.Client)).LatestWeeklyCheck!.Outcome);
        Assert.AreEqual(1L, await CX39bChecksAsync(mira.ProfileId));
    }

    [TestMethod]
    public async Task CX39bOnMaxAMealPlanDaysDailyLogCountsAsEaten()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx39b-max");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx39b-max-mira@example.test", "Mira", "Saab", CX39aBirthDate(today, 28), address: "198.51.100.226");
        var maxId = (await N9c5OnMaxAsync(space, mira)).Outcome!.EnrollmentId!.Value;
        await AssertStatusAsync(await CX43WeighAsync(mira.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(mira.Client, CX39aReference(Guid.NewGuid(), height: 178m));

        // Her coach's meal plan covers the first seven days, and she logs its meal on each, on its day.
        await CX17aMealPlanAsync(house.Coach!, mira.ProfileId, maxId, today, 7);
        var planCalories = new List<decimal>();
        for (var day = 0; day < 7; day++)
        {
            N9b1FSetHouseDay(today.AddDays(day));
            var planDay = await mira.Client.GetFromJsonAsync<Phase4Day>($"/api/nutrition/me/day?localDate={Iso(today.AddDays(day))}")
                ?? throw new AssertFailedException("The meal plan's day was empty.");
            var slot = planDay.Slots.Single();
            await RefreshCsrfAsync(mira.Client);
            var logged = await RequiredJsonAsync<Phase4Day>(await mira.Client.PutAsJsonAsync("/api/nutrition/me/choices", new
            {
                planDayId = planDay.PlanDayId,
                planSlotId = slot.Id,
                choiceId = slot.Choices.Single().Id,
                actualServings = 1m,
                dailyLogVersion = planDay.DailyLogVersion,
            }));
            planCalories.Add(logged.SelectedCalories);
        }

        // The second seven days on Food, weigh-ins through the fortnight, then the week from day 14.
        N9b1FSetHouseDay(today.AddDays(14));
        await CX39bEatAsync(mira.Client, today.AddDays(7), 7, 2_400m);
        foreach (var day in new[] { 4, 8, 11, 13 })
        {
            await AssertStatusAsync(await CX43WeighAsync(mira.Client, today.AddDays(day), 80m - (day * 0.02m)), HttpStatusCode.OK);
        }

        var check = (await CX39bCheckedAsync(mira.Client)).LatestWeeklyCheck!;
        var mean = decimal.Round((planCalories.Sum() + (7 * 2_400m)) / 14, 6, MidpointRounding.AwayFromZero);
        Assert.AreEqual((7, 7, (decimal?)mean, 5), (check.Facts.FirstHalfLoggedDays, check.Facts.SecondHalfLoggedDays, check.Facts.MeanIntakeCalories, check.Facts.WeighIns.Count));
        Assert.AreNotEqual(OwnTargetWeeklyOutcome.PausedFood, check.Outcome);
    }

    /// <summary>One typed item of <paramref name="calories"/> on each of <paramref name="days"/> days from <paramref name="first"/>.</summary>
    private static async Task CX39bEatAsync(HttpClient trainee, DateOnly first, int days, decimal calories)
    {
        for (var day = 0; day < days; day++)
        {
            await AssertStatusAsync(
                await CX17aAddAsync(trainee, CX17aTyped(Guid.NewGuid(), "Day's food", calories, first.AddDays(day))),
                HttpStatusCode.OK);
        }
    }

    private static async Task<HttpResponseMessage> CX39bCheckAsync(HttpClient caller)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsync(CX39bCheckUrl, null);
    }

    private static async Task<OwnNumbersView> CX39bCheckedAsync(HttpClient trainee)
    {
        var response = await CX39bCheckAsync(trainee);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<OwnNumbersView>(response);
    }

    private async Task<long> CX39bChecksAsync(Guid clientProfileId) =>
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."OwnTargetWeeklyChecks" WHERE "ClientProfileId" = @id""",
            clientProfileId);
}
