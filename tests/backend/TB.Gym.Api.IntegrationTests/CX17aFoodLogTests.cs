using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX17a against PostgreSQL (NUT-016, ADR 0045; the owner's food ladder of 3 December 2026): a
/// self-directed trainee of the house keeps a calorie log of their own. Free keeps calories, Pro and Max protein, carbs
/// and fat too; a list item copies the house's food in proportion and keeps its four numbers on every tier, shown by the
/// read alone. Corrections and removals keep their history, every write's key is bound to its command, one trainee's
/// writes run one at a time, a day holds 50 items, and a day an open meal plan covers takes nothing new while its
/// Nutrition is allowed. Nobody else reaches any of it. Every name and figure here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX17aDayUrl = "/api/nutrition/me/food-log";

    private const string CX17aEntriesUrl = "/api/nutrition/me/food-log/entries";

    private const string CX17aFoodsUrl = "/api/nutrition/me/foods";

    private const string CX17aMealPlanDayCode = "food_log_meal_plan_day";

    private const string CX17aMealPlanDayMessage = "Your meal plan covers this day. Log it there.";

    private const string CX17aChangedMessage = "This item changed in another tab. Reload your day.";

    private const string CX17aKeyReusedMessage = "That clashes with an earlier request. Reload the page to see what was saved.";

    private const string CX17aDayMessage = "Choose a day from the day you joined to today.";

    // Figures and a name no other test types, so a log line holding one can only have come from here.
    private const decimal CX17aCalories = 412.37m;

    private const string CX17aTypedName = "Manakish zaatar";

    private static readonly string[] CX17aCorrectedDay = ["Tabbouleh", "Kibbeh"];

    private static readonly string[] CX17aFirstPage = ["CX17a Page A", "CX17a Page B"];

    [TestMethod]
    public async Task CX17aFreeKeepsCaloriesAloneAndAMoveToProReadsTheListsMacros()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx17a-free");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-free-talia@example.test", "Talia", "Wexford", address: "198.51.100.171");
        var soup = await CX17aStaffFoodAsync(house.Owner, "CX17a Lentil Soup");
        var basis = soup.CurrentVersion;

        // Nothing logged yet: an empty day in its house week.
        var empty = await CX17aDayAsync(talia.Client);
        Assert.AreEqual((today, today, false, 0), (empty.Date, empty.Today, empty.MacrosShown, empty.Entries.Count));
        Assert.AreEqual(new FoodLogTotalsView(0m, null, null, null, 0, 0), empty.Totals);
        Assert.HasCount(7, empty.Week);
        Assert.AreEqual(empty.WeekStart, empty.Week[0].Date);
        Assert.IsTrue(empty.Week.Any(item => item.Date == today));

        // A typed name and its calories, trimmed and kept.
        var typed = await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), $"  {CX17aTypedName} ", CX17aCalories));
        var manakish = typed.Entries.Single();
        Assert.AreEqual(
            (CX17aTypedName, CX17aCalories, (decimal?)null, (FoodQuantityUnit?)null, (decimal?)null, false, (Guid?)null),
            (manakish.Name, manakish.Calories, manakish.Amount, manakish.Unit, manakish.ProteinGrams, manakish.FromList, manakish.CorrectsEntryId));
        Assert.AreEqual(new FoodLogTotalsView(CX17aCalories, null, null, null, 1, 1), typed.Totals);
        Assert.AreEqual(new FoodLogWeekDayView(today, CX17aCalories, null, null, null, 1, false), typed.Week.Single(item => item.Date == today));

        // Protein, carbs and fat are Pro's: refused, and nothing is kept.
        var macros = await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Labneh", 180m, protein: 10m, carbs: 6m, fat: 12m));
        Assert.AreEqual(("food_log_macros_need_pro", "Protein, carbs and fat come with Pro."), await A7ConflictAsync(macros));
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));

        // The house's foods without their macros, and a list item counting the food's calories in proportion.
        var listed = (await CX17aFoodsAsync(talia.Client, "lentil")).Items.Single();
        Assert.AreEqual(
            new FoodLogFoodView(basis.Id, "CX17a Lentil Soup", 100m, FoodQuantityUnit.Gram, PreparationBasis.Prepared, basis.ComputedCalories, null, null, null),
            listed);
        var withList = await CX17aAddedAsync(talia.Client, CX17aListed(Guid.NewGuid(), basis.Id, 150m));
        var bowl = withList.Entries.Single(item => item.FromList);
        var bowlCalories = Math.Round(basis.ComputedCalories * 1.5m, 6, MidpointRounding.AwayFromZero);
        Assert.AreEqual(
            ("CX17a Lentil Soup", (decimal?)150m, (FoodQuantityUnit?)FoodQuantityUnit.Gram, bowlCalories, (decimal?)null, (decimal?)null, (decimal?)null),
            (bowl.Name, bowl.Amount, bowl.Unit, bowl.Calories, bowl.ProteinGrams, bowl.CarbohydrateGrams, bowl.FatGrams));
        Assert.AreEqual(new FoodLogTotalsView(CX17aCalories + bowlCalories, null, null, null, 2, 1), withList.Totals);

        // The list's macros are kept with the item (L111), shown by no read on Free.
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            $"""
            SELECT count(*) FROM nutrition."FoodLogEntries"
            WHERE "Id" = @id AND "ProteinGrams" = {CX17aSql(basis.ProteinGrams * 1.5m)}
              AND "CarbohydrateGrams" = {CX17aSql(basis.CarbohydrateGrams * 1.5m)} AND "FatGrams" = {CX17aSql(basis.FatGrams * 1.5m)}
            """,
            bowl.Id));

        // A new version or an archive never changes what was logged.
        await CX17aNewVersionAsync(house.Owner, soup);
        await CX17aArchiveAsync(house.Owner, soup.Id);
        Assert.AreEqual(bowl, (await CX17aDayAsync(talia.Client)).Entries.Single(item => item.FromList));

        // On Pro the list item reads its four numbers, the typed Free item none, and the food list its macros.
        var ask = await N9c1AskedAsync(talia.Client, space.OfferId);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
        var pro = await CX17aDayAsync(talia.Client);
        Assert.IsTrue(pro.MacrosShown);
        var (protein, carbs, fat) = (basis.ProteinGrams * 1.5m, basis.CarbohydrateGrams * 1.5m, basis.FatGrams * 1.5m);
        var proBowl = pro.Entries.Single(item => item.FromList);
        Assert.AreEqual(((decimal?)protein, (decimal?)carbs, (decimal?)fat), (proBowl.ProteinGrams, proBowl.CarbohydrateGrams, proBowl.FatGrams));
        Assert.IsNull(pro.Entries.Single(item => !item.FromList).ProteinGrams);
        Assert.AreEqual(new FoodLogTotalsView(CX17aCalories + bowlCalories, protein, carbs, fat, 2, 1), pro.Totals);

        // Pro types macros, all three or none.
        var labneh = await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Labneh", 180m, protein: 10m, carbs: 6m, fat: 12m));
        Assert.AreEqual(
            new FoodLogTotalsView(CX17aCalories + bowlCalories + 180m, protein + 10m, carbs + 6m, fat + 12m, 3, 1),
            labneh.Totals);
        Assert.AreEqual(
            new FoodLogWeekDayView(today, CX17aCalories + bowlCalories + 180m, protein + 10m, carbs + 6m, fat + 12m, 3, false),
            labneh.Week.Single(item => item.Date == today));
        Assert.AreEqual(
            "Give protein, carbs and fat together, or none of them.",
            await A7FieldErrorAsync(await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Halloumi", 320m, protein: 21m)), "carbohydrateGrams"));
        var bread = await CX17aStaffFoodAsync(house.Owner, "CX17a Lentil Bread");
        var proList = (await CX17aFoodsAsync(talia.Client, "lentil")).Items.Single();
        Assert.AreEqual(
            (bread.CurrentVersion.Id, (decimal?)bread.CurrentVersion.ProteinGrams, (decimal?)bread.CurrentVersion.CarbohydrateGrams, (decimal?)bread.CurrentVersion.FatGrams),
            (proList.FoodItemVersionId, proList.ProteinGrams, proList.CarbohydrateGrams, proList.FatGrams));
        Assert.AreEqual((3L, 0L, 3L), await CX17aKeptAsync(talia.ProfileId));

        // No food's name or number reaches a log line.
        Assert.DoesNotContain(CX17aTypedName, RequiredSensitiveLogCapture.Text);
        Assert.DoesNotContain("Lentil", RequiredSensitiveLogCapture.Text);
        Assert.DoesNotContain(CX17aCalories.ToString(CultureInfo.InvariantCulture), RequiredSensitiveLogCapture.Text);
    }

    [TestMethod]
    public async Task CX17aMaxReadsMacrosAndAMealPlansDayTakesNothingNewWhileItsNutritionIsAllowed()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx17a-max");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx17a-max-mira@example.test", "Mira", "Saab", address: "198.51.100.172");
        var maxId = (await N9c5OnMaxAsync(space, mira)).Outcome!.EnrollmentId!.Value;

        // On Max typed macros are kept and read.
        var first = await CX17aAddedAsync(mira.Client, CX17aTyped(Guid.NewGuid(), "Shish taouk", 520m, protein: 48m, carbs: 12m, fat: 30m));
        var taouk = first.Entries.Single();
        Assert.AreEqual((true, (decimal?)48m, (decimal?)12m, (decimal?)30m), (first.MacrosShown, taouk.ProteinGrams, taouk.CarbohydrateGrams, taouk.FatGrams));
        Assert.IsFalse(first.Week.Single(item => item.Date == today).MealPlanDay);

        // Her coach assigns a meal plan of two days from today: neither day takes a new item or a correction.
        await CX17aMealPlanAsync(house.Coach!, mira.ProfileId, maxId, today, 2);
        Assert.AreEqual(
            (CX17aMealPlanDayCode, CX17aMealPlanDayMessage),
            await A7ConflictAsync(await CX17aAddAsync(mira.Client, CX17aTyped(Guid.NewGuid(), "Falafel", 333m))));
        Assert.AreEqual(
            (CX17aMealPlanDayCode, CX17aMealPlanDayMessage),
            await A7ConflictAsync(await CX17aCorrectAsync(mira.Client, taouk.Id, CX17aTyped(Guid.NewGuid(), "Shish taouk", 500m))));
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(mira.ProfileId));

        // The week marks both days, and counts the meal plan's daily log once she logs a meal there.
        var planDay = await mira.Client.GetFromJsonAsync<Phase4Day>($"/api/nutrition/me/day?localDate={Iso(today)}")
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
        Assert.IsGreaterThan(0m, logged.SelectedCalories);
        var read = await CX17aDayAsync(mira.Client);
        var row = read.Week.Single(item => item.Date == today);
        Assert.AreEqual((true, 520m + logged.SelectedCalories, 1), (row.MealPlanDay, row.Calories, row.Items));
        Assert.AreEqual((520m + logged.SelectedCalories, 1, 0), (read.Totals.Calories, read.Totals.Items, read.Totals.ItemsWithoutMacros));
        Assert.IsGreaterThan(48m, read.Totals.ProteinGrams!.Value);
        Assert.AreEqual((true, false), (read.Week.Single(item => item.Date == today.AddDays(1)).MealPlanDay, read.Week.Single(item => item.Date == today.AddDays(2)).MealPlanDay));

        // A removal stays open on the plan's day.
        var removed = await CX17aRemoveAsync(mira.Client, taouk.Id, Guid.NewGuid());
        await AssertStatusAsync(removed, HttpStatusCode.OK);
        var afterRemoval = await ReadSlicePayloadAsync<FoodLogDayView>(removed);
        Assert.AreEqual((0, logged.SelectedCalories), (afterRemoval.Entries.Count, afterRemoval.Totals.Calories));

        // Paused, Max grants no Nutrition: she logs as Free does on the plan's day, calories alone.
        await N9c5PChangeStatusAsync(house.Owner, mira.ProfileId, maxId, "pause");
        var paused = await CX17aAddedAsync(mira.Client, CX17aTyped(Guid.NewGuid(), "Falafel", 333m));
        Assert.AreEqual(
            (false, false, new FoodLogTotalsView(333m, null, null, null, 1, 1)),
            (paused.MacrosShown, paused.Week.Single(item => item.Date == today).MealPlanDay, paused.Totals));
        Assert.AreEqual(
            "food_log_macros_need_pro",
            (await A7ConflictAsync(await CX17aAddAsync(mira.Client, CX17aTyped(Guid.NewGuid(), "Hummus", 166m, protein: 8m, carbs: 14m, fat: 9m)))).Code);

        // A Pro plan the staff made with Nutrition, with a meal plan assigned, is refused on its days as Max is.
        var foodPass = await N9c1TieredProductAsync(house.Owner, "CX17a Food Pass", 4, 39.25m, "ProPlus", "Nutrition");
        using var noor = await N9a1TraineeAsync(house.TenantId, "cx17a-max-noor@example.test", "Noor", "Haidar", address: "198.51.100.173");
        var noorAsk = await N9c1AskedAsync(noor.Client, foodPass.Offers[0].Id);
        var booked = await N9c1BookAsync(house.Owner, noor.ProfileId, noorAsk.Id, Guid.NewGuid(), 39.25m, "USD");
        await AssertStatusAsync(booked, HttpStatusCode.OK);
        var proId = (await ReadSlicePayloadAsync<HousePlanAskView>(booked)).Outcome!.EnrollmentId!.Value;
        await CX17aMealPlanAsync(house.Coach!, noor.ProfileId, proId, today, 1);
        Assert.AreEqual(
            (CX17aMealPlanDayCode, CX17aMealPlanDayMessage),
            await A7ConflictAsync(await CX17aAddAsync(noor.Client, CX17aTyped(Guid.NewGuid(), "Fattoush", 210m))));
        var noorDay = await CX17aDayAsync(noor.Client);
        Assert.AreEqual((true, true), (noorDay.MacrosShown, noorDay.Week.Single(item => item.Date == today).MealPlanDay));
        Assert.AreEqual((0L, 0L, 0L), await CX17aKeptAsync(noor.ProfileId));
    }

    [TestMethod]
    public async Task CX17aCorrectionsAndRemovalsKeepTheirHistoryAndOnlyTheTraineesOwnLiveItemEnds()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-history");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-history-talia@example.test", "Talia", "Wexford", address: "198.51.100.174");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx17a-history-jad@example.test", "Jad", "Saliba", address: "198.51.100.175");

        var kibbeh = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 300m))).Entries.Single();
        RequiredTestClock.Advance(TimeSpan.FromMinutes(1));
        var tabbouleh = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Tabbouleh", 120m))).Entries.Single(item => item.Name == "Tabbouleh");

        // A correction ends the item and names it from the new one, on the same day.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(1));
        var corrected = await CX17aCorrectAsync(talia.Client, kibbeh.Id, CX17aTyped(Guid.NewGuid(), "Kibbeh", 280m, amount: 2m, unit: "Serving"));
        await AssertStatusAsync(corrected, HttpStatusCode.OK);
        var afterCorrection = await ReadSlicePayloadAsync<FoodLogDayView>(corrected);
        Assert.AreEqual(today, afterCorrection.Date);
        CollectionAssert.AreEqual(CX17aCorrectedDay, afterCorrection.Entries.Select(item => item.Name).ToArray());
        var replacement = afterCorrection.Entries[1];
        Assert.AreEqual(
            ((Guid?)kibbeh.Id, (decimal?)2m, (FoodQuantityUnit?)FoodQuantityUnit.Serving, 280m),
            (replacement.CorrectsEntryId, replacement.Amount, replacement.Unit, replacement.Calories));
        Assert.AreEqual(new FoodLogTotalsView(400m, null, null, null, 2, 2), afterCorrection.Totals);

        // A removal ends the other; both ended items stay as history with why, who and when.
        var removed = await CX17aRemoveAsync(talia.Client, tabbouleh.Id, Guid.NewGuid());
        await AssertStatusAsync(removed, HttpStatusCode.OK);
        var afterRemoval = await ReadSlicePayloadAsync<FoodLogDayView>(removed);
        Assert.AreEqual(replacement.Id, afterRemoval.Entries.Single().Id);
        Assert.AreEqual(new FoodLogTotalsView(280m, null, null, null, 1, 1), afterRemoval.Totals);
        Assert.AreEqual((3L, 2L, 4L), await CX17aKeptAsync(talia.ProfileId));
        foreach (var (entryId, reason) in new[] { (kibbeh.Id, "Corrected"), (tabbouleh.Id, "Removed") })
        {
            Assert.AreEqual(1L, await Phase6CountAsync(
                RequiredDatabaseConnection,
                $"""
                SELECT count(*) FROM nutrition."FoodLogEntryRemovals"
                WHERE "FoodLogEntryId" = @id AND "Reason" = '{reason}' AND "ActorUserId" = '{talia.UserId}'
                """,
                entryId));
        }

        // An ended item ends no more, by either route.
        Assert.AreEqual(
            ("food_log_entry_changed", CX17aChangedMessage),
            await A7ConflictAsync(await CX17aRemoveAsync(talia.Client, tabbouleh.Id, Guid.NewGuid())));
        Assert.AreEqual(
            ("food_log_entry_changed", CX17aChangedMessage),
            await A7ConflictAsync(await CX17aCorrectAsync(talia.Client, kibbeh.Id, CX17aTyped(Guid.NewGuid(), "Kibbeh", 260m))));

        // Another trainee's item, and an id nobody holds, are not there.
        await AssertStatusAsync(await CX17aRemoveAsync(jad.Client, replacement.Id, Guid.NewGuid()), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX17aCorrectAsync(jad.Client, replacement.Id, CX17aTyped(Guid.NewGuid(), "Kibbeh", 1m)), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX17aRemoveAsync(talia.Client, Guid.NewGuid(), Guid.NewGuid()), HttpStatusCode.NotFound);
        Assert.IsEmpty((await CX17aDayAsync(jad.Client)).Entries);
        Assert.AreEqual((3L, 2L, 4L), await CX17aKeptAsync(talia.ProfileId));
        Assert.AreEqual((0L, 0L, 0L), await CX17aKeptAsync(jad.ProfileId));
    }

    [TestMethod]
    public async Task CX17aAKeyAnswersItsFirstResultAndRefusesAnyOtherCommandOrTrainee()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-keys");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-keys-talia@example.test", "Talia", "Wexford", address: "198.51.100.176");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx17a-keys-jad@example.test", "Jad", "Saliba", address: "198.51.100.177");

        // Sent again, even with other white space or 2 typed as 2.0, the key answers the first result.
        var key = Guid.NewGuid();
        var first = await CX17aAddedAsync(talia.Client, CX17aTyped(key, "Fattoush", 2m));
        var again = await CX17aAddedAsync(talia.Client, CX17aTyped(key, "  Fattoush ", 2.0m));
        Assert.AreEqual(first.Entries.Single().Id, again.Entries.Single().Id);
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));

        // The key with another command: another name, a removal, or another trainee's own add.
        Assert.AreEqual(
            ("idempotency_key_reused", CX17aKeyReusedMessage),
            await A7ConflictAsync(await CX17aAddAsync(talia.Client, CX17aTyped(key, "Fattoush salad", 2m))));
        Assert.AreEqual(
            ("idempotency_key_reused", CX17aKeyReusedMessage),
            await A7ConflictAsync(await CX17aRemoveAsync(talia.Client, first.Entries.Single().Id, key)));
        var stolen = await CX17aAddAsync(jad.Client, CX17aTyped(key, "Fattoush", 2m));
        var body = await stolen.Content.ReadAsStringAsync();
        Assert.AreEqual(("idempotency_key_reused", CX17aKeyReusedMessage), await A7ConflictAsync(stolen));
        Assert.DoesNotContain("Fattoush", body);
        Assert.DoesNotContain(first.Entries.Single().Id.ToString(), body, StringComparison.OrdinalIgnoreCase);
        Assert.AreEqual((0L, 0L, 0L), await CX17aKeptAsync(jad.ProfileId));
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));

        // An empty key is refused for itself.
        Assert.AreEqual(
            "A non-empty idempotency key is required.",
            await A7FieldErrorAsync(await CX17aAddAsync(talia.Client, CX17aTyped(Guid.Empty, "Fattoush", 2m)), "idempotencyKey"));

        // Two at once under one key: the first is held at its insert, holding the trainee's lock; the second waits on
        // that lock, then answers the first's result.
        var both = Guid.NewGuid();
        HttpResponseMessage held;
        HttpResponseMessage waited;
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("nutrition.\"FoodLogEntries\"", 2);
        try
        {
            var a = talia.Client.PostAsJsonAsync(CX17aEntriesUrl, CX17aTyped(both, "Mujadara", 410m));
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first add ended before its insert: {(await a).StatusCode}");
            }

            var b = talia.Client.PostAsJsonAsync(CX17aEntriesUrl, CX17aTyped(both, "Mujadara", 410m));
            await N9b1FAwaitLockWaitAsync("food-log", b);
            RequiredInsertBarrier.Disarm();
            held = await a;
            waited = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first add's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(held, HttpStatusCode.OK);
        await AssertStatusAsync(waited, HttpStatusCode.OK);
        var heldDay = await ReadSlicePayloadAsync<FoodLogDayView>(held);
        var waitedDay = await ReadSlicePayloadAsync<FoodLogDayView>(waited);
        Assert.AreEqual(
            heldDay.Entries.Single(item => item.Name == "Mujadara").Id,
            waitedDay.Entries.Single(item => item.Name == "Mujadara").Id);
        Assert.AreEqual((2L, 0L, 2L), await CX17aKeptAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX17aOneTraineesWritesRunOneAtATimeSoARaceKeepsOneEndAndFiftyItems()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-race");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-race-talia@example.test", "Talia", "Wexford", address: "198.51.100.178");
        var kafta = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kafta", 390m))).Entries.Single();

        // A correction and a removal of one item at once: the correction is held at its insert under the trainee's lock,
        // the removal waits on the lock and then finds the item ended.
        HttpResponseMessage correction;
        HttpResponseMessage removal;
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("nutrition.\"FoodLogEntryRemovals\"", 2);
        try
        {
            var a = talia.Client.PostAsJsonAsync($"{CX17aEntriesUrl}/{kafta.Id}/correct", CX17aTyped(Guid.NewGuid(), "Kafta", 350m));
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The correction ended before its insert: {(await a).StatusCode}");
            }

            var b = talia.Client.PostAsJsonAsync($"{CX17aEntriesUrl}/{kafta.Id}/remove", new { idempotencyKey = Guid.NewGuid() });
            await N9b1FAwaitLockWaitAsync("food-log", b);
            RequiredInsertBarrier.Disarm();
            correction = await a;
            removal = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the correction's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(correction, HttpStatusCode.OK);
        Assert.AreEqual(("food_log_entry_changed", CX17aChangedMessage), await A7ConflictAsync(removal));
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."FoodLogEntryRemovals" WHERE "FoodLogEntryId" = @id""",
            kafta.Id));

        // A day holds 50 items, ended ones included: 49 kept (one of them ended), then two adds at once keep one.
        for (var item = 2; item < 49; item++)
        {
            await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), $"Olive {item}", 7m));
        }

        Assert.AreEqual((49L, 1L, 49L), await CX17aKeptAsync(talia.ProfileId));
        HttpResponseMessage fiftieth;
        HttpResponseMessage refused;
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("nutrition.\"FoodLogEntries\"", 2);
        try
        {
            var a = talia.Client.PostAsJsonAsync(CX17aEntriesUrl, CX17aTyped(Guid.NewGuid(), "Olive 49", 7m));
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The 50th add ended before its insert: {(await a).StatusCode}");
            }

            var b = talia.Client.PostAsJsonAsync(CX17aEntriesUrl, CX17aTyped(Guid.NewGuid(), "Olive 50", 7m));
            await N9b1FAwaitLockWaitAsync("food-log", b);
            RequiredInsertBarrier.Disarm();
            fiftieth = await a;
            refused = await b;
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(fiftieth, HttpStatusCode.OK);
        Assert.AreEqual(("food_log_day_full", "A day holds 50 items."), await A7ConflictAsync(refused));
        Assert.AreEqual((50L, 1L, 50L), await CX17aKeptAsync(talia.ProfileId));
        Assert.AreEqual(49, (await CX17aDayAsync(talia.Client, today)).Totals.Items);

        // A removal still ends an item on a full day; a correction, being a new item, does not fit.
        var day = await CX17aDayAsync(talia.Client);
        Assert.AreEqual(
            ("food_log_day_full", "A day holds 50 items."),
            await A7ConflictAsync(await CX17aCorrectAsync(talia.Client, day.Entries[0].Id, CX17aTyped(Guid.NewGuid(), "Olive", 6m))));
        await AssertStatusAsync(await CX17aRemoveAsync(talia.Client, day.Entries[0].Id, Guid.NewGuid()), HttpStatusCode.OK);
    }

    [TestMethod]
    public async Task CX17aADayIsAHouseDayFromTheRecordsFirstToToday()
    {
        var start = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-days");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-days-talia@example.test", "Talia", "Wexford", address: "198.51.100.179");

        // 23:30 in Beirut: still the record's first day, which a day with no date takes; tomorrow is refused.
        CX17aSetHouseTime(start, new TimeOnly(23, 30));
        var late = await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Knefeh", 450m));
        Assert.AreEqual((start, start), (late.Date, late.Today));
        Assert.AreEqual(CX17aDayMessage, await A7FieldErrorAsync(
            await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Knefeh", 450m, date: start.AddDays(1))), "date"));
        Assert.AreEqual(CX17aDayMessage, await A7FieldErrorAsync(
            await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Knefeh", 450m, date: start.AddDays(-1))), "date"));

        // 00:30 the next morning: a new day, and yesterday still open.
        CX17aSetHouseTime(start.AddDays(1), new TimeOnly(0, 30));
        var morning = await CX17aDayAsync(talia.Client);
        Assert.AreEqual((start.AddDays(1), start.AddDays(1), 0), (morning.Date, morning.Today, morning.Entries.Count));
        var early = await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Ka'ak", 290m));
        Assert.AreEqual(start.AddDays(1), early.Date);
        var yesterday = await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Sfiha", 240m, date: start));
        Assert.AreEqual((start, 2, 690m), (yesterday.Date, yesterday.Entries.Count, yesterday.Totals.Calories));

        // A correction keeps its item's day; any day can be read, an empty one empty.
        var corrected = await CX17aCorrectAsync(talia.Client, late.Entries.Single().Id, CX17aTyped(Guid.NewGuid(), "Knefeh", 430m));
        await AssertStatusAsync(corrected, HttpStatusCode.OK);
        Assert.AreEqual(start, (await ReadSlicePayloadAsync<FoodLogDayView>(corrected)).Date);
        Assert.IsEmpty((await CX17aDayAsync(talia.Client, start.AddDays(-30))).Entries);
    }

    [TestMethod]
    public async Task CX17aTheLogIsTheTraineesOwnAndTheDoorRefusesEveryoneElse()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-door", withCoach: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-door-talia@example.test", "Talia", "Wexford", address: "198.51.100.180");
        await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh nayyeh", 260m));

        // Signed out: 401. The house's staff: no client route is theirs.
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await anonymous.GetAsync(CX17aDayUrl), HttpStatusCode.Unauthorized);
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await AssertStatusAsync(await staff.GetAsync(CX17aDayUrl), HttpStatusCode.Forbidden);
            await AssertStatusAsync(await CX17aAddAsync(staff, CX17aTyped(Guid.NewGuid(), "Kibbeh", 1m)), HttpStatusCode.Forbidden);
        }

        // A client the house invited and a coach's own client elsewhere keep their Nutrition, and get 404 here.
        using var invited = CreateClient();
        await R31InviteAsync(house.Owner, invited, house.TenantId, "cx17a-door-rana@example.test", "Rana", "Aoun");
        using var owner = CreateClient();
        var elsewhere = await RegisterCoachAsync(owner, "cx17a-door-owner@example.test", "Hadi Nasr", "CX17a Other Gym");
        using var client = CreateClient();
        await R31InviteAsync(owner, client, elsewhere, "cx17a-door-jad@example.test", "Jad", "Karam");
        foreach (var (caller, who) in new[] { (invited, "invited by the house"), (client, "a coach's client") })
        {
            await AssertStatusAsync(await caller.GetAsync(CX17aDayUrl), HttpStatusCode.NotFound);
            await AssertStatusAsync(await caller.GetAsync(CX17aFoodsUrl), HttpStatusCode.NotFound);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX17aAddAsync(caller, CX17aTyped(Guid.NewGuid(), "Kibbeh", 1m))).StatusCode, who);
        }

        // That client naming the house is refused at the door.
        SetTenant(client, house.TenantId);
        await AssertStatusAsync(await client.GetAsync(CX17aDayUrl), HttpStatusCode.Forbidden);

        // Blocked: no tier, so refused; unblocked, the log is as it was.
        await B4aSetBlockedAsync(house.Owner, talia.ProfileId, true);
        await AssertStatusAsync(await talia.Client.GetAsync(CX17aDayUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 1m)), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await talia.Client.GetAsync(CX17aFoodsUrl), HttpStatusCode.Forbidden);
        await B4aSetBlockedAsync(house.Owner, talia.ProfileId, false);
        Assert.AreEqual("Kibbeh nayyeh", (await CX17aDayAsync(talia.Client)).Entries.Single().Name);

        // Once she leaves her membership is gone: refused, and the items are kept.
        await N9a1LeaveAsync(talia.Client, "Eating at home for now");
        await AssertStatusAsync(await talia.Client.GetAsync(CX17aDayUrl), HttpStatusCode.Forbidden);
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));

        // Back on a new record: none of the old one's items, on their day or any other.
        var back = today.AddDays(8);
        N9b1FSetHouseDay(back);
        await AssertStatusAsync(await N9a1SignUpAsync(talia.Client, "cx17a-door-talia@example.test", "Talia", "Wexford"), HttpStatusCode.OK);
        Assert.IsEmpty((await CX17aDayAsync(talia.Client, today)).Entries);
        Assert.AreEqual(0m, (await CX17aDayAsync(talia.Client, today)).Week.Sum(item => item.Calories));
        Assert.IsEmpty((await CX17aDayAsync(talia.Client)).Entries);
        Assert.AreEqual(CX17aDayMessage, await A7FieldErrorAsync(
            await CX17aAddAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 1m, date: today)), "date"));
    }

    [TestMethod]
    public async Task CX17aTheFoodListIsTheHousesCurrentFoodsAloneAndAStaleOneIsRefused()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-foods");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-foods-talia@example.test", "Talia", "Wexford", address: "198.51.100.181");
        var rice = await CX17aStaffFoodAsync(house.Owner, "CX17a Rice Pudding");
        var archived = await CX17aStaffFoodAsync(house.Owner, "CX17a Rice Cake");
        foreach (var name in new[] { "CX17a Page A", "CX17a Page B", "CX17a Page C" })
        {
            await CX17aStaffFoodAsync(house.Owner, name);
        }

        using var owner = CreateClient();
        await RegisterCoachAsync(owner, "cx17a-foods-owner@example.test", "Hadi Nasr", "CX17a Foods Gym");
        var theirs = await CX17aStaffFoodAsync(owner, "CX17a Rice Elsewhere");

        // Archived and another space's foods are never listed; a new version replaces the old one.
        await CX17aArchiveAsync(house.Owner, archived.Id);
        var newer = await CX17aNewVersionAsync(house.Owner, rice);
        var listed = await CX17aFoodsAsync(talia.Client, "rice");
        Assert.AreEqual(1, listed.Total);
        Assert.AreEqual((newer.CurrentVersion.Id, "CX17a Rice Pudding"), (listed.Items.Single().FoodItemVersionId, listed.Items.Single().Name));

        // Paged as the staff's list is: by name, 25 by default, at most 100, never below the first.
        CollectionAssert.AreEqual(
            CX17aFirstPage,
            (await CX17aFoodsAsync(talia.Client, "page", take: 2)).Items.Select(item => item.Name).ToArray());
        var rest = await CX17aFoodsAsync(talia.Client, "page", skip: 2, take: 2);
        Assert.AreEqual((3, 2, 2, "CX17a Page C"), (rest.Total, rest.Skip, rest.Take, rest.Items.Single().Name));
        var bounds = await CX17aFoodsAsync(talia.Client, "page", skip: -4, take: 500);
        Assert.AreEqual((0, 100, 3), (bounds.Skip, bounds.Take, bounds.Items.Count));
        Assert.AreEqual((25, 1), ((await CX17aFoodsAsync(talia.Client)).Take, (await CX17aFoodsAsync(talia.Client, "page", take: 0)).Take));

        // An older version and an archived food's are stale; another space's version is not there.
        foreach (var stale in new[] { rice.CurrentVersion.Id, archived.CurrentVersion.Id })
        {
            Assert.AreEqual(
                ("food_changed", "This food was updated. Search for it again."),
                await A7ConflictAsync(await CX17aAddAsync(talia.Client, CX17aListed(Guid.NewGuid(), stale, 100m))));
        }

        await AssertStatusAsync(
            await CX17aAddAsync(talia.Client, CX17aListed(Guid.NewGuid(), theirs.CurrentVersion.Id, 100m)),
            HttpStatusCode.NotFound);

        // A list item and a typed name together, or an amount whose numbers pass an item's, are refused for themselves.
        Assert.AreEqual(
            "Send a food from the list or one you type, not both.",
            await A7FieldErrorAsync(
                await CX17aAddAsync(talia.Client, new { idempotencyKey = Guid.NewGuid(), foodItemVersionId = newer.CurrentVersion.Id, amount = 100m, name = "Rice", calories = 1m }),
                "foodItemVersionId"));
        Assert.AreEqual(
            "That amount counts more than one item can hold. Log a smaller amount.",
            await A7FieldErrorAsync(await CX17aAddAsync(talia.Client, CX17aListed(Guid.NewGuid(), newer.CurrentVersion.Id, 99_999m)), "amount"));
        Assert.AreEqual((0L, 0L, 0L), await CX17aKeptAsync(talia.ProfileId));
        await CX17aAddedAsync(talia.Client, CX17aListed(Guid.NewGuid(), newer.CurrentVersion.Id, 100m));
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));
    }

    // ---------- helpers ----------

    private static async Task<HttpResponseMessage> CX17aAddAsync(HttpClient trainee, object body)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX17aEntriesUrl, body);
    }

    private static async Task<FoodLogDayView> CX17aAddedAsync(HttpClient trainee, object body)
    {
        var response = await CX17aAddAsync(trainee, body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<FoodLogDayView>(response);
    }

    private static async Task<HttpResponseMessage> CX17aCorrectAsync(HttpClient trainee, Guid entryId, object body)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync($"{CX17aEntriesUrl}/{entryId}/correct", body);
    }

    private static async Task<HttpResponseMessage> CX17aRemoveAsync(HttpClient trainee, Guid entryId, Guid idempotencyKey)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync($"{CX17aEntriesUrl}/{entryId}/remove", new { idempotencyKey });
    }

    private static async Task<FoodLogDayView> CX17aDayAsync(HttpClient trainee, DateOnly? date = null)
    {
        var response = await trainee.GetAsync(date is { } day ? $"{CX17aDayUrl}?date={Iso(day)}" : CX17aDayUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<FoodLogDayView>(response);
    }

    private static async Task<FoodLogFoodPage> CX17aFoodsAsync(HttpClient trainee, string? query = null, int? skip = null, int? take = null)
    {
        var parts = new List<string>();
        if (query is not null)
        {
            parts.Add($"query={Uri.EscapeDataString(query)}");
        }

        if (skip is not null)
        {
            parts.Add($"skip={skip}");
        }

        if (take is not null)
        {
            parts.Add($"take={take}");
        }

        var response = await trainee.GetAsync(parts.Count == 0 ? CX17aFoodsUrl : $"{CX17aFoodsUrl}?{string.Join('&', parts)}");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<FoodLogFoodPage>(response);
    }

    /// <summary>A typed item's body: a name and calories, an amount with its unit and the three macros when given.</summary>
    private static object CX17aTyped(
        Guid idempotencyKey,
        string name,
        decimal calories,
        DateOnly? date = null,
        decimal? amount = null,
        string? unit = null,
        decimal? protein = null,
        decimal? carbs = null,
        decimal? fat = null) => new
        {
            idempotencyKey,
            date,
            name,
            calories,
            amount,
            unit,
            proteinGrams = protein,
            carbohydrateGrams = carbs,
            fatGrams = fat,
        };

    /// <summary>A list item's body: the food's version and an amount in that version's own unit.</summary>
    private static object CX17aListed(Guid idempotencyKey, Guid foodItemVersionId, decimal amount, DateOnly? date = null) =>
        new { idempotencyKey, date, foodItemVersionId, amount };

    /// <summary>One of the house's foods as its staff add it by hand: 100 g, prepared, with Phase 4's numbers.</summary>
    private static async Task<FoodItemView> CX17aStaffFoodAsync(HttpClient staff, string name)
    {
        await RefreshCsrfAsync(staff);
        var response = await staff.PostAsJsonAsync("/api/nutrition/foods", new
        {
            name,
            provenance = "CoachAuthored",
            externalId = (string?)null,
            externalDataType = (string?)null,
            labelMediaAssetId = (Guid?)null,
            version = FoodVersion(20m, NoAllergens),
        });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<FoodItemView>(response);
    }

    private static async Task<FoodItemView> CX17aNewVersionAsync(HttpClient staff, FoodItemView food)
    {
        await RefreshCsrfAsync(staff);
        var response = await staff.PostAsJsonAsync($"/api/nutrition/foods/{food.Id}/versions", FoodVersion(24m, NoAllergens));
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var newer = await ReadSlicePayloadAsync<FoodItemView>(response);
        Assert.AreNotEqual(food.CurrentVersion.Id, newer.CurrentVersion.Id);
        return newer;
    }

    private static async Task CX17aArchiveAsync(HttpClient staff, Guid foodItemId)
    {
        await RefreshCsrfAsync(staff);
        await AssertStatusAsync(
            await staff.PutAsJsonAsync($"/api/nutrition/foods/{foodItemId}/archive", new { isArchived = true }),
            HttpStatusCode.OK);
    }

    /// <summary>
    /// The trainee's coach assigns a published meal plan of <paramref name="days"/> one-meal days from
    /// <paramref name="startDate"/>, under the plan given, as Phase 4's scenario does.
    /// </summary>
    private static async Task CX17aMealPlanAsync(HttpClient coach, Guid clientProfileId, Guid enrollmentId, DateOnly startDate, int days)
    {
        var food = await CX17aStaffFoodAsync(coach, $"CX17a plan food {Guid.NewGuid():N}");
        await RefreshCsrfAsync(coach);
        var recipeResponse = await coach.PostAsJsonAsync("/api/nutrition/recipes", new
        {
            name = $"Recipe {Guid.NewGuid():N}",
            instructions = "Coach-authored preparation.",
            servings = 1m,
            ingredients = new[] { new { foodItemVersionId = food.CurrentVersion.Id, quantity = 100m, unit = "Gram", basis = "Prepared", yieldFactorId = (Guid?)null, retentionFactorId = (Guid?)null } },
        });
        await AssertStatusAsync(recipeResponse, HttpStatusCode.OK);
        var recipe = await RequiredJsonAsync<Phase4Recipe>(recipeResponse);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(await coach.PostAsync($"/api/nutrition/recipe-versions/{recipe.VersionId}/publish", null), HttpStatusCode.OK);
        var draft = await R44aCreateAsync(coach, new CreateMealPlanDraftRequest(null, null, null, new MealPlanDraftContent(
            $"Plan {Guid.NewGuid():N}",
            2000m,
            150m,
            220m,
            60m,
            [.. Enumerable.Range(0, days).Select(_ =>
                new MealPlanDraftDay([new MealPlanDraftMeal("Meal", [new MealPlanChoiceRequest(recipe.VersionId, 1m)])]))])));
        var plan = await R44aPublishAsync(coach, draft.Id, draft.Version, replaceNewer: false);
        await RefreshCsrfAsync(coach);
        var calculationResponse = await coach.PostAsJsonAsync($"/api/nutrition/clients/{clientProfileId}/calculations", new
        {
            bmrMethodKey = "MifflinStJeor",
            weightKilograms = 80m,
            heightCentimeters = 180m,
            ageYears = 30,
            sex = "Male",
            bodyFatPercentage = (decimal?)null,
            occupationType = "Seated",
            averageDailySteps = 7000,
            coachGoalAdjustment = 0m,
            calorieTarget = (decimal?)null,
            proteinGrams = 150m,
            fatPercentage = 25m,
            isEnergyDeficit = false,
        });
        await AssertStatusAsync(calculationResponse, HttpStatusCode.OK);
        var calculation = await RequiredJsonAsync<Phase4Calculation>(calculationResponse);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync($"/api/nutrition/clients/{clientProfileId}/plans", new
            {
                mealPlanTemplateVersionId = plan.VersionId,
                enrollmentId,
                calculationSnapshotId = calculation.Id,
                startDate = Iso(startDate),
                acknowledgeAllergenWarnings = false,
            }),
            HttpStatusCode.OK);
    }

    /// <summary>The trainee's rows in the three tables: entries, their ends, and the commands that wrote them.</summary>
    private async Task<(long Entries, long Removals, long Commands)> CX17aKeptAsync(Guid clientProfileId) => (
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."FoodLogEntries" WHERE "ClientProfileId" = @id""",
            clientProfileId),
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """
            SELECT count(*) FROM nutrition."FoodLogEntryRemovals" AS removal
            JOIN nutrition."FoodLogEntries" AS entry ON entry."Id" = removal."FoodLogEntryId"
            WHERE entry."ClientProfileId" = @id
            """,
            clientProfileId),
        await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."FoodLogCommands" WHERE "ClientProfileId" = @id""",
            clientProfileId));

    /// <summary>Puts the frozen clock at <paramref name="time"/> of <paramref name="day"/> in the house's zone (Asia/Beirut).</summary>
    private void CX17aSetHouseTime(DateOnly day, TimeOnly time)
    {
        var local = day.ToDateTime(time);
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut");
        RequiredTestClock.Set(new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime());
        Assert.AreEqual(day, N9a1HouseToday(), $"The clock is on {N9a1Day(day)} in the house.");
    }

    private static string CX17aSql(decimal value) => value.ToString(CultureInfo.InvariantCulture);
}
