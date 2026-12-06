using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Npgsql;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX39a against PostgreSQL (NUT-017, ADR 0008 amended, ADR 0045; the owner's food ladder of 3
/// December 2026): a trainee of the house on Pro or Max works out a daily target with SelfServeTarget 1.0 from their latest
/// weigh-in, whatever the coach's energy version, or keeps a number of their own within its guards; numbers off is one flag
/// on every tier; the body-data yes is asked before a target is kept; the calorie log's read carries the day's target, a
/// Max meal plan's own on its days. Every name and figure here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX39aTargetUrl = "/api/nutrition/me/target";

    private const string CX39aOwnUrl = "/api/nutrition/me/target/own";

    private const string CX39aNumbersUrl = "/api/nutrition/me/numbers";

    private const string CX39aFloorSentence = "This is as low as TB Gym goes. A dietitian can set a plan for you.";

    private const string CX39aKeyReusedMessage = "That clashes with an earlier request. Reload the page to see what was saved.";

    // A weight no other test types, so a log line holding it can only have come from here.
    private const decimal CX39aWeight = 63.417m;

    [TestMethod]
    public async Task CX39aFreeIsRefusedAndProAndMaxWorkATargetOutFromTheLatestWeighIn()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx39a-tiers");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-tiers-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.191");

        // Free: a closed feature's read, and the writes name Pro.
        await AssertStatusAsync(await talia.Client.GetAsync(CX39aTargetUrl), HttpStatusCode.Forbidden);
        Assert.AreEqual(("house_numbers_need_pro", "Your numbers come with Pro."), await A7ConflictAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid()))));
        Assert.AreEqual(("house_numbers_need_pro", "Your numbers come with Pro."), await A7ConflictAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 2_100m)));
        var freeDay = await CX17aDayAsync(talia.Client);
        Assert.AreEqual((false, (uint?)null, (FoodLogDayTargetView?)null), (freeDay.NumbersOff, freeDay.NumbersOffVersion, freeDay.Target));

        // On Pro, nothing to start from yet: no weigh-in, no height, no first run's answers.
        var ask = await N9c1AskedAsync(talia.Client, space.Space.OfferId);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
        var empty = await CX39aReadAsync(talia.Client);
        Assert.AreEqual((false, (uint?)null, (OwnTargetView?)null, (OwnTargetWeighInView?)null), (empty.NumbersOff, empty.NumbersOffVersion, empty.Target, empty.LatestWeighIn));
        CollectionAssert.AreEqual(new[] { OwnTargetMissing.WeighIn, OwnTargetMissing.Height }, empty.Missing.ToArray());
        Assert.AreEqual(new OwnTargetStartView(null, null, null, null, null, null, null, null), empty.Start);
        Assert.AreEqual(("weigh_in_needed", "Add your weight on Progress first."), await A7ConflictAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid()))));

        // A weigh-in, but no height anywhere: refused beside the height. A refused answer is refused beside its own field.
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        Assert.AreEqual("Give your height, from 50 to 300 cm.", await A7FieldErrorAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid())), "heightCentimeters"));
        Assert.AreEqual(
            "Choose a pace of 0.25, 0.5 or 0.75% of your weight a week.",
            await A7FieldErrorAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), pace: 0.3m)), "pacePercent"));
        Assert.AreEqual(
            "Choose your kind of day: seated, mixed, on your feet or heavy manual.",
            await A7FieldErrorAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), kind: "Physical")), "kindOfWork"));
        Assert.AreEqual(0L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // The profile's height and steps start the set-up, and a target worked out from them leaves the profile as it was.
        await CX39aSetProfileAsync(talia.Client, CX39aBirthDate(today, 28), 178m, 6_000);
        var start = await CX39aReadAsync(talia.Client);
        Assert.AreEqual(new OwnTargetStartView(178m, null, null, 6_000, null, null, null, null), start.Start);
        Assert.AreEqual((new OwnTargetWeighInView(today, 80m), 0), (start.LatestWeighIn, start.Missing.Count));
        var worked = await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid()));
        CX39aAssertReference(worked.Target!, today, OwnTargetHeightSource.Profile);
        Assert.AreEqual(new OwnTargetStartView(178m, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Lose, 0.5m, 1.6m), worked.Start);
        Assert.AreEqual(178m, await CX39aProfileHeightAsync(talia.ProfileId));

        // A height sent is the target's alone: never written to the profile.
        var sent = await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 180m));
        Assert.AreEqual((180m, OwnTargetHeightSource.Sent), (sent.Target!.Working!.Inputs.HeightCentimeters, sent.Target.Working.Inputs.HeightSource));
        Assert.AreEqual(178m, await CX39aProfileHeightAsync(talia.ProfileId));
        Assert.AreEqual(2L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // Max holds everything in Pro: a woman on Max with no sex given works hers out and reads it.
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx39a-tiers-mira@example.test", "Mira", "Saab", CX39aBirthDate(today, 41), address: "198.51.100.192");
        await N9c5OnMaxAsync(space, mira);
        await AssertStatusAsync(await CX43WeighAsync(mira.Client, today, CX39aWeight), HttpStatusCode.OK);
        var max = await CX39aWorkedAsync(mira.Client, CX39aReference(Guid.NewGuid(), height: 163m, sex: null, goal: "Maintain", pace: null));
        var expected = SelfServeTarget.Work(new SelfServeTargetInput(CX39aWeight, 163m, 41, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null, 1.6m));
        Assert.AreEqual(
            (expected.TargetCalories, expected.ShownCalories, expected.FloorCalories, expected.ProteinGrams),
            (max.Target!.TargetCalories, max.Target.ShownCalories, max.Target.FloorCalories, max.Target.ProteinGrams));
        Assert.AreEqual(((FormulaSex?)null, 41), (max.Target.Working!.Inputs.Sex, max.Target.Working.Inputs.AgeYears));
        CX39aAssertSameTarget(max.Target, (await CX39aReadAsync(mira.Client)).Target);

        // No weight or target reaches a log line.
        foreach (var figure in new[] { CX39aWeight, expected.TargetCalories, 2_332.9m })
        {
            Assert.DoesNotContain(figure.ToString(CultureInfo.InvariantCulture), RequiredSensitiveLogCapture.Text);
        }
    }

    [TestMethod]
    public async Task CX39aV2TheSameTargetWhateverTheCoachsEnergyVersion()
    {
        // This test runs with Nutrition:EnergyModel:Version at 2; the first test's reference runs at 1 (L114).
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-v2");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-v2-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.193");
        await CX39aOnProAsync(space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);

        var worked = await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        CX39aAssertReference(worked.Target!, today, OwnTargetHeightSource.Sent);
    }

    [TestMethod]
    public async Task CX39aANumberOfOnesOwnWinsWithinItsGuardsAndTheNextWorkingOutTakesOver()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-own");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-own-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.194");
        await CX39aOnProAsync(space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);

        // Nothing worked out yet: an own number has nothing to sit over (L118).
        Assert.AreEqual(("target_needed", "Work out your numbers first."), await A7ConflictAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 2_100m)));

        // The reference target: floor 1,777.5, burns 2,772.9, so 2,022.9 is the lowest number of one's own.
        var worked = (await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m))).Target!;
        foreach (var calories in new[] { 2_022m, 1_700m, 1_200m })
        {
            Assert.AreEqual(("own_target_under_floor", CX39aFloorSentence), await A7ConflictAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), calories)), calories.ToString(CultureInfo.InvariantCulture));
        }

        foreach (var calories in new[] { 1_800.5m, 0m, 20_001m })
        {
            Assert.AreEqual("Give a whole number of calories, from 1 to 20,000.", await A7FieldErrorAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), calories), "calories"));
        }

        Assert.AreEqual(1L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // Within the guards it wins: shown as typed, protein and floor the worked-out target's, which it names.
        var own = (await CX39aOwnedAsync(talia.Client, Guid.NewGuid(), 2_100m)).Target!;
        Assert.AreEqual(
            (OwnTargetKind.OwnNumber, "PersonChosenTarget", "1.0", 2_100m, 2_100m, (decimal?)128m, 1_777.5m, (OwnTargetGuard?)null, (OwnTargetWorkingView?)null),
            (own.Kind, own.MethodKey, own.MethodVersion, own.TargetCalories, own.ShownCalories, own.ProteinGrams, own.FloorCalories, own.Guard, own.Working));
        CX39aAssertSameTarget(worked, own.Over);
        Assert.AreEqual(new FoodLogDayTargetView(2_100m, 128m, false), (await CX17aDayAsync(talia.Client)).Target);

        // A second own number sits over the same worked-out target, and the set-up still starts from its answers.
        var again = await CX39aOwnedAsync(talia.Client, Guid.NewGuid(), 2_250m);
        Assert.AreEqual((2_250m, worked.Id), (again.Target!.ShownCalories, again.Target.Over!.Id));
        Assert.AreEqual((OwnTargetGoal?)OwnTargetGoal.Lose, again.Start.Goal);

        // The next target worked out takes over.
        var maintain = (await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m, goal: "Maintain", pace: null))).Target!;
        Assert.AreEqual((OwnTargetKind.WorkedOut, 2_750m, (OwnTargetView?)null), (maintain.Kind, maintain.ShownCalories, maintain.Over));
        Assert.AreEqual(new FoodLogDayTargetView(2_750m, 128m, false), (await CX17aDayAsync(talia.Client)).Target);
        Assert.AreEqual(4L, (await CX39aKeptAsync(talia.ProfileId)).Targets);
    }

    [TestMethod]
    public async Task CX39aNumbersOffIsOneFlagOnEveryTierAndHidesEveryTarget()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx39a-off");
        var house = space.House;

        // Free reads the version on the calorie log's read and turns numbers off and on with it.
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx39a-off-jad@example.test", "Jad", "Saliba", address: "198.51.100.195");
        var first = await CX17aDayAsync(jad.Client);
        Assert.AreEqual((false, (uint?)null), (first.NumbersOff, first.NumbersOffVersion));
        var off = await CX39aSetNumbersAsync(jad.Client, true, null);
        var offDay = await CX17aDayAsync(jad.Client);
        Assert.AreEqual((true, (uint?)off.NumbersOffVersion), (offDay.NumbersOff, offDay.NumbersOffVersion));
        var on = await CX39aSetNumbersAsync(jad.Client, false, offDay.NumbersOffVersion);
        Assert.AreNotEqual(off.NumbersOffVersion, on.NumbersOffVersion);
        Assert.IsFalse((await CX17aDayAsync(jad.Client)).NumbersOff);

        // A stale version, or none once a row is kept, is refused.
        Assert.AreEqual("concurrency_conflict", (await A7ConflictAsync(await CX39aNumbersAsync(jad.Client, true, off.NumbersOffVersion))).Code);
        Assert.AreEqual("concurrency_conflict", (await A7ConflictAsync(await CX39aNumbersAsync(jad.Client, true, null))).Code);
        Assert.AreEqual((0L, 1L), await CX39aKeptAsync(jad.ProfileId));

        // Pro: with numbers off neither read shows a target, and none is worked out or chosen.
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-off-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.196");
        await CX39aOnProAsync(space.Space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var hidden = await CX39aSetNumbersAsync(talia.Client, true, null);
        var read = await CX39aReadAsync(talia.Client);
        Assert.AreEqual((true, (uint?)hidden.NumbersOffVersion, (OwnTargetView?)null), (read.NumbersOff, read.NumbersOffVersion, read.Target));
        var day = await CX17aDayAsync(talia.Client);
        Assert.AreEqual((true, (FoodLogDayTargetView?)null), (day.NumbersOff, day.Target));
        Assert.AreEqual(("numbers_off", "Your numbers are off. Turn them on first."), await A7ConflictAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m))));
        Assert.AreEqual(("numbers_off", "Your numbers are off. Turn them on first."), await A7ConflictAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 2_400m)));
        Assert.AreEqual(1L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // On again, the target kept before reads as it was.
        await CX39aSetNumbersAsync(talia.Client, false, hidden.NumbersOffVersion);
        Assert.AreEqual(2_350m, (await CX39aReadAsync(talia.Client)).Target!.ShownCalories);

        // Max turns them off the same way.
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx39a-off-mira@example.test", "Mira", "Saab", address: "198.51.100.197");
        await N9c5OnMaxAsync(space, mira);
        Assert.IsTrue((await CX39aSetNumbersAsync(mira.Client, true, null)).NumbersOff);
        Assert.IsTrue((await CX39aReadAsync(mira.Client)).NumbersOff);
    }

    [TestMethod]
    public async Task CX39aTheBodyDataYesIsAskedBeforeATargetIsKept()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-yes");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-yes-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.198");
        await CX39aOnProAsync(space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);

        // Nothing published: kept as built (CX43a L103).
        var kept = (await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m))).Target!;

        // A consent published: refused for the yes, nothing kept, and the target kept before still reads (L104).
        var published = await A16aPublishAsync(house.Admin, CX43Kind, "Platform", "1", null, content: CX43Text);
        await CX43AssertRefusedAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m, goal: "Maintain", pace: null)), CX43TraineeSentence);
        await CX43AssertRefusedAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 2_400m), CX43TraineeSentence);
        Assert.AreEqual(1L, (await CX39aKeptAsync(talia.ProfileId)).Targets);
        CX39aAssertSameTarget(kept, (await CX39aReadAsync(talia.Client)).Target);

        // The target's own checks come first: no yes is asked for a write the server would refuse anyway.
        Assert.AreEqual("pacePercent", (await RequiredJsonAsync<N9a1Problem>(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m, pace: 0.3m)))).Errors.Keys.Single());
        Assert.AreEqual("own_target_under_floor", (await A7ConflictAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 1_500m))).Code);

        // After the yes both keep.
        await AssertStatusAsync(await CX43AcceptAsync(talia.Client, published.Id, null), HttpStatusCode.OK);
        Assert.AreEqual(2_750m, (await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m, goal: "Maintain", pace: null))).Target!.ShownCalories);
        Assert.AreEqual(2_400m, (await CX39aOwnedAsync(talia.Client, Guid.NewGuid(), 2_400m)).Target!.ShownCalories);
        Assert.AreEqual(3L, (await CX39aKeptAsync(talia.ProfileId)).Targets);
    }

    [TestMethod]
    public async Task CX39aTheCalorieLogReadsTheDaysTargetAndAMealPlansOwnOnMax()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx39a-day");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);

        // Pro: none until one is worked out, then the shown calories and protein from the day it took effect.
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-day-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.199");
        await CX39aOnProAsync(space.Space, talia);
        Assert.IsNull((await CX17aDayAsync(talia.Client)).Target);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        Assert.AreEqual(new FoodLogDayTargetView(2_350m, 128m, false), (await CX17aDayAsync(talia.Client)).Target);
        Assert.IsNull((await CX17aDayAsync(talia.Client, today.AddDays(-1))).Target, "Not in force the day before it was set.");

        // Max: on a day the meal plan covers, its own calories and protein, since the coach's numbers win there.
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx39a-day-mira@example.test", "Mira", "Saab", CX39aBirthDate(today, 28), address: "198.51.100.200");
        var maxId = (await N9c5OnMaxAsync(space, mira)).Outcome!.EnrollmentId!.Value;
        await AssertStatusAsync(await CX43WeighAsync(mira.Client, today, 80m), HttpStatusCode.OK);
        var own = (await CX39aWorkedAsync(mira.Client, CX39aReference(Guid.NewGuid(), height: 178m))).Target!;
        await CX17aMealPlanAsync(house.Coach!, mira.ProfileId, maxId, today, 1);
        var planCalories = await CX39aMealPlanCaloriesAsync(mira.ProfileId);
        var planDay = await CX17aDayAsync(mira.Client);
        Assert.IsTrue(planDay.Week.Single(item => item.Date == today).MealPlanDay);
        Assert.AreEqual(new FoodLogDayTargetView(planCalories, 150m, true), planDay.Target);

        // The day after, which the plan does not cover, is her own target's; and her own read never changes.
        Assert.AreEqual(new FoodLogDayTargetView(own.ShownCalories, own.ProteinGrams, false), (await CX17aDayAsync(mira.Client, today.AddDays(1))).Target);
        CX39aAssertSameTarget(own, (await CX39aReadAsync(mira.Client)).Target);
    }

    [TestMethod]
    public async Task CX39aAKeyAnswersItsFirstTargetAndRefusesAnyOtherRequestOrTrainee()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-keys");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-keys-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.201");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx39a-keys-jad@example.test", "Jad", "Saliba", CX39aBirthDate(today, 28), address: "198.51.100.202");
        foreach (var trainee in new[] { talia, jad })
        {
            await CX39aOnProAsync(space, trainee);
            await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today, 80m), HttpStatusCode.OK);
        }

        // Sent again, even with 0.50 for 0.5 and protein's default spelled out, the key answers the first target.
        var key = Guid.NewGuid();
        var first = await CX39aWorkedAsync(talia.Client, CX39aReference(key, height: 178m));
        var again = await CX39aWorkedAsync(talia.Client, CX39aReference(key, height: 178m, pace: 0.50m, protein: 1.60m));
        Assert.AreEqual(first.Target!.Id, again.Target!.Id);
        Assert.AreEqual(1L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // The key with another request, as an own number, or as another trainee's: refused, showing nothing of hers.
        Assert.AreEqual(("idempotency_key_reused", CX39aKeyReusedMessage), await A7ConflictAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(key, height: 178m, steps: 7_000))));
        Assert.AreEqual(("idempotency_key_reused", CX39aKeyReusedMessage), await A7ConflictAsync(await CX39aOwnAsync(talia.Client, key, 2_400m)));
        var stolen = await CX39aWorkOutAsync(jad.Client, CX39aReference(key, height: 178m));
        var body = await stolen.Content.ReadAsStringAsync();
        Assert.AreEqual(("idempotency_key_reused", CX39aKeyReusedMessage), await A7ConflictAsync(stolen));
        Assert.DoesNotContain("2350", body);
        Assert.DoesNotContain(first.Target.Id.ToString(), body, StringComparison.OrdinalIgnoreCase);
        Assert.AreEqual((0L, 1L), ((await CX39aKeptAsync(jad.ProfileId)).Targets, (await CX39aKeptAsync(talia.ProfileId)).Targets));

        // A new weigh-in is another request: the key was bound to the weigh-in read.
        N9b1FSetHouseDay(today.AddDays(1));
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today.AddDays(1), 79.6m), HttpStatusCode.OK);
        Assert.AreEqual("idempotency_key_reused", (await A7ConflictAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(key, height: 178m)))).Code);
        Assert.AreEqual("A non-empty idempotency key is required.", await A7FieldErrorAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.Empty, height: 178m)), "idempotencyKey"));

        // Two at once under one key: the first is held at its insert, holding the trainee's lock; the second waits on that
        // lock, then answers the first's target.
        var both = Guid.NewGuid();
        HttpResponseMessage held;
        HttpResponseMessage waited;
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("nutrition.\"OwnNutritionTargets\"", 2);
        try
        {
            var a = talia.Client.PostAsJsonAsync(CX39aTargetUrl, CX39aReference(both, height: 178m, goal: "Maintain", pace: null));
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first target ended before its insert: {(await a).StatusCode}");
            }

            var b = talia.Client.PostAsJsonAsync(CX39aTargetUrl, CX39aReference(both, height: 178m, goal: "Maintain", pace: null));
            await N9b1FAwaitLockWaitAsync("food-log", b);
            RequiredInsertBarrier.Disarm();
            held = await a;
            waited = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first target's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(held, HttpStatusCode.OK);
        await AssertStatusAsync(waited, HttpStatusCode.OK);
        var heldTarget = (await ReadSlicePayloadAsync<OwnNumbersView>(held)).Target!;
        Assert.AreEqual(heldTarget.Id, (await ReadSlicePayloadAsync<OwnNumbersView>(waited)).Target!.Id);
        Assert.AreEqual(2L, (await CX39aKeptAsync(talia.ProfileId)).Targets);

        // Two targets set at once under their own keys both keep, numbered in turn under the lock.
        await RefreshCsrfAsync(talia.Client);
        var pair = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(CX39aTargetUrl, CX39aReference(Guid.NewGuid(), height: 178m, goal: "Gain", pace: 0.25m)),
            talia.Client.PostAsJsonAsync(CX39aTargetUrl, CX39aReference(Guid.NewGuid(), height: 178m, goal: "Gain", pace: 0.5m)));
        foreach (var response in pair)
        {
            await AssertStatusAsync(response, HttpStatusCode.OK);
        }

        Assert.AreEqual(4L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(DISTINCT "Sequence") FROM nutrition."OwnNutritionTargets" WHERE "ClientProfileId" = @id AND "Sequence" BETWEEN 1 AND 4""",
            talia.ProfileId));
    }

    [TestMethod]
    public async Task CX39aTheNumbersAreTheTraineesOwnAndTheDoorRefusesEveryoneElse()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-door", withCoach: true);
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx39a-door-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.203");
        await CX39aOnProAsync(space, talia);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));

        // Signed out: 401. The house's staff: no client route is theirs.
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await anonymous.GetAsync(CX39aTargetUrl), HttpStatusCode.Unauthorized);
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await AssertStatusAsync(await staff.GetAsync(CX39aTargetUrl), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await CX39aWorkOutAsync(staff, CX39aReference(Guid.NewGuid(), height: 178m)), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await CX39aOwnAsync(staff, Guid.NewGuid(), 2_400m), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await CX39aNumbersAsync(staff, true, null), HttpStatusCode.Forbidden);
        }

        // A client the house invited and a coach's own client elsewhere: 404 on every route.
        using var invited = CreateClient();
        await R31InviteAsync(house.Owner, invited, house.TenantId, "cx39a-door-rana@example.test", "Rana", "Aoun");
        using var owner = CreateClient();
        var elsewhere = await RegisterCoachAsync(owner, "cx39a-door-owner@example.test", "Hadi Nasr", "CX39a Other Gym");
        using var client = CreateClient();
        await R31InviteAsync(owner, client, elsewhere, "cx39a-door-jad@example.test", "Jad", "Karam");
        foreach (var (caller, who) in new[] { (invited, "invited by the house"), (client, "a coach's client") })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await caller.GetAsync(CX39aTargetUrl)).StatusCode, who);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX39aWorkOutAsync(caller, CX39aReference(Guid.NewGuid(), height: 178m))).StatusCode, who);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX39aOwnAsync(caller, Guid.NewGuid(), 2_400m)).StatusCode, who);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX39aNumbersAsync(caller, true, null)).StatusCode, who);
        }

        // That client naming the house is refused at the door.
        SetTenant(client, house.TenantId);
        await AssertStatusAsync(await client.GetAsync(CX39aTargetUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX39aNumbersAsync(client, true, null), HttpStatusCode.Forbidden);

        // Blocked: no tier, so refused everywhere; unblocked, the target is as it was.
        await B4aSetBlockedAsync(house.Owner, talia.ProfileId, true);
        await AssertStatusAsync(await talia.Client.GetAsync(CX39aTargetUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX39aWorkOutAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m)), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX39aOwnAsync(talia.Client, Guid.NewGuid(), 2_400m), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX39aNumbersAsync(talia.Client, true, null), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, talia.ProfileId, false);
        Assert.AreEqual(2_350m, (await CX39aReadAsync(talia.Client)).Target!.ShownCalories);
        Assert.AreEqual((1L, 0L), await CX39aKeptAsync(talia.ProfileId));
    }

    /// <summary>The reference set-up of the plan's first case: a man, seated, 6,000 steps, three workouts, Lose 0.5%.</summary>
    private static object CX39aReference(
        Guid idempotencyKey,
        decimal? height = null,
        string? sex = "Male",
        string? kind = "Seated",
        int steps = 6_000,
        int workouts = 3,
        string goal = "Lose",
        decimal? pace = 0.5m,
        decimal? protein = null) => new
        {
            idempotencyKey,
            heightCentimeters = height,
            sex,
            kindOfWork = kind,
            averageDailySteps = steps,
            workoutsPerWeek = workouts,
            goal,
            pacePercent = pace,
            proteinGramsPerKilogram = protein,
        };

    /// <summary>
    /// The plan's first reference case read back (80 kg, 178 cm, 28 years): resting 1,777.5, × 1.56, burns 2,772.9, −440,
    /// target 2,332.9 shown as 2,350 over the resting floor, protein 128 g, no guard.
    /// </summary>
    private static void CX39aAssertReference(OwnTargetView target, DateOnly today, OwnTargetHeightSource heightSource)
    {
        Assert.AreEqual(
            (OwnTargetKind.WorkedOut, "SelfServeTarget", "1.0", today, 2_332.9m, 2_350m),
            (target.Kind, target.MethodKey, target.MethodVersion, target.EffectiveOn, target.TargetCalories, target.ShownCalories));
        Assert.AreEqual(
            ((decimal?)128m, (OwnTargetProteinMissing?)null, 1_777.5m, OwnTargetGuard.RestingFloor, (OwnTargetGuard?)null, (OwnTargetView?)null),
            (target.ProteinGrams, target.ProteinMissing, target.FloorCalories, target.FloorKind, target.Guard, target.Over));
        var working = target.Working!;
        Assert.AreEqual(
            new OwnTargetInputsView(today, 80m, 178m, heightSource, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3),
            working.Inputs);
        CollectionAssert.AreEqual(
            new[]
            {
                new OwnTargetPartView(OwnTargetPartRole.RestingEstimate, "MifflinStJeor", "1.0", 1_777.5m),
                new OwnTargetPartView(OwnTargetPartRole.Activity, "OccupationStepsPal", "2.0", 1.56m),
                new OwnTargetPartView(OwnTargetPartRole.Burn, "BmrTimesPal", "1.0", 2_772.9m),
                new OwnTargetPartView(OwnTargetPartRole.GoalAdjustment, "WeeklyWeightChange", "1.0", -440m),
            },
            working.Parts.ToArray());
        Assert.AreEqual(
            (25.249337m, OwnTargetGoal.Lose, (decimal?)0.5m, -440m, 1.6m, (decimal?)80m),
            (working.Bmi, working.Goal, working.PacePercent, working.GoalAdjustment, working.ProteinGramsPerKilogram, working.ProteinWeightKilograms));
    }

    /// <summary>Two reads of one target, compared whole (a record holding a list compares the list by reference).</summary>
    private static void CX39aAssertSameTarget(OwnTargetView? expected, OwnTargetView? actual) =>
        Assert.AreEqual(JsonSerializer.Serialize(expected), JsonSerializer.Serialize(actual));

    /// <summary>A date of birth that makes the trainee <paramref name="years"/> old on <paramref name="today"/>.</summary>
    private static string CX39aBirthDate(DateOnly today, int years) => Iso(today.AddYears(-years).AddDays(-10));

    private static async Task CX39aOnProAsync(N9c1Space space, N9a1Trainee trainee)
    {
        var ask = await N9c1AskedAsync(trainee.Client, space.OfferId);
        await AssertStatusAsync(await N9c1BookAsync(space.House.Owner, trainee.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
    }

    private static async Task<HttpResponseMessage> CX39aWorkOutAsync(HttpClient trainee, object body)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX39aTargetUrl, body);
    }

    private static async Task<OwnNumbersView> CX39aWorkedAsync(HttpClient trainee, object body)
    {
        var response = await CX39aWorkOutAsync(trainee, body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<OwnNumbersView>(response);
    }

    private static async Task<HttpResponseMessage> CX39aOwnAsync(HttpClient trainee, Guid idempotencyKey, decimal calories)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX39aOwnUrl, new { idempotencyKey, calories });
    }

    private static async Task<OwnNumbersView> CX39aOwnedAsync(HttpClient trainee, Guid idempotencyKey, decimal calories)
    {
        var response = await CX39aOwnAsync(trainee, idempotencyKey, calories);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<OwnNumbersView>(response);
    }

    private static async Task<OwnNumbersView> CX39aReadAsync(HttpClient trainee)
    {
        var response = await trainee.GetAsync(CX39aTargetUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<OwnNumbersView>(response);
    }

    private static async Task<HttpResponseMessage> CX39aNumbersAsync(HttpClient trainee, bool numbersOff, uint? version)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PutAsJsonAsync(CX39aNumbersUrl, new { numbersOff, version });
    }

    private static async Task<OwnNumbersPreferenceView> CX39aSetNumbersAsync(HttpClient trainee, bool numbersOff, uint? version)
    {
        var response = await CX39aNumbersAsync(trainee, numbersOff, version);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var preference = await ReadSlicePayloadAsync<OwnNumbersPreferenceView>(response);
        Assert.AreEqual(numbersOff, preference.NumbersOff);
        return preference;
    }

    /// <summary>The trainee's own My profile: their height in centimetres and their steps, the rest as they signed up.</summary>
    private static async Task CX39aSetProfileAsync(HttpClient trainee, string birthDate, decimal height, int steps)
    {
        var self = await RequiredJsonAsync<N9a1Self>(await trainee.GetAsync("/api/client-profile/me"));
        await RefreshCsrfAsync(trainee);
        await AssertStatusAsync(
            await trainee.PutAsJsonAsync("/api/client-profile/me/intake", new
            {
                firstName = self.FirstName,
                lastName = self.LastName,
                phoneNumber = (string?)null,
                birthDate,
                heightValue = height,
                heightUnit = "Centimeter",
                averageDailySteps = steps,
                goals = "Feel fitter",
                version = self.Version,
            }),
            HttpStatusCode.OK);
    }

    /// <summary>The trainee's kept rows: targets and numbers preferences.</summary>
    private async Task<(long Targets, long Preferences)> CX39aKeptAsync(Guid clientProfileId) => (
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."OwnNutritionTargets" WHERE "ClientProfileId" = @id""",
            clientProfileId),
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."OwnNutritionPreferences" WHERE "ClientProfileId" = @id""",
            clientProfileId));

    private async Task<decimal?> CX39aProfileHeightAsync(Guid clientProfileId) =>
        await CX39aScalarAsync<decimal?>("""SELECT "HeightCentimeters" FROM clients."ClientProfiles" WHERE "Id" = @id""", clientProfileId);

    /// <summary>The calories of the calculation the coach assigned the meal plan with.</summary>
    private async Task<decimal> CX39aMealPlanCaloriesAsync(Guid clientProfileId) =>
        (await CX39aScalarAsync<decimal?>(
            """
            SELECT c."CalorieTarget" FROM nutrition."ClientNutritionPlans" AS p
            JOIN nutrition."CalculationSnapshots" AS c ON c."Id" = p."NutritionCalculationSnapshotId"
            WHERE p."ClientProfileId" = @id
            """,
            clientProfileId)) ?? throw new AssertFailedException("No meal plan was assigned.");

    private async Task<T> CX39aScalarAsync<T>(string sql, Guid id)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.Parameters.AddWithValue("id", id);
        var value = await command.ExecuteScalarAsync();
        return value is null or DBNull ? default! : (T)value;
    }
}
