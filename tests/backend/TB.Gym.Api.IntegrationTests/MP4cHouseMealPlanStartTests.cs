using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// MP4c, a trainee starts a meal plan of the house's shelf (NUT-021), against PostgreSQL: a Pro trainee with a worked-out
/// target starts an offered plan as their own copy from the house's today until their paid plan ends, the version's days
/// repeating, with the plan's own daily target and notes on the day and on Food; a retry answers the same plan, and another
/// plan while it runs is refused. Start is refused on Free, without a target, under the lowest TB Gym goes and with numbers
/// off; a withdrawn plan and a coach's client in a coach's own space find nothing; and the database refuses a client plan
/// with neither a calculation nor targets of its own. Every name and figure is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    /// <summary>A started plan copied as a cancelled one with neither a calculation nor targets of its own.</summary>
    private const string MP4cCopyWithoutTargetsSql = """
        INSERT INTO nutrition."ClientNutritionPlans" (
            "Id", "TenantId", "ClientProfileId", "EnrollmentId", "SourceMealPlanTemplateVersionId", "NutritionCalculationSnapshotId",
            "TargetCalories", "TargetProteinGrams", "TargetCarbohydrateGrams", "TargetFatGrams",
            "StartDate", "EndDateExclusive", "Status", "BlocksOverlap", "Notes",
            "CreatedAtUtc", "CreatedByUserId", "UpdatedAtUtc", "UpdatedByUserId")
        SELECT gen_random_uuid(), "TenantId", "ClientProfileId", "EnrollmentId", "SourceMealPlanTemplateVersionId", NULL,
            NULL, NULL, NULL, NULL,
            "StartDate", "EndDateExclusive", 'Cancelled', FALSE, "Notes",
            "CreatedAtUtc", "CreatedByUserId", "UpdatedAtUtc", "UpdatedByUserId"
        FROM nutrition."ClientNutritionPlans" WHERE "Id" = @id
        """;

    /// <summary>R44a's first day and second day: each meal with its options' recipes in order.</summary>
    private static readonly string[] MP4cFirstDay = ["Breakfast: MP4c Overnight oats", "Lunch: MP4c Overnight oats, MP4c Chicken bowl"];

    private static readonly string[] MP4cSecondDay = ["Breakfast: MP4c Chicken bowl"];

    [TestMethod]
    public async Task MP4cAProTraineeStartsAPlanWhoseDaysRepeatUntilTheirPaidPlanEnds()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4c-start", withCoach: true);
        var coach = house.Coach!;
        var pro = await MP4bProWithNutritionAsync(house);
        using var talia = await N9a1TraineeAsync(house.TenantId, "mp4c-start-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.211");
        var ask = await N9c1AskedAsync(talia.Client, pro.Offers[0].Id);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));

        var oats = await R44aRecipeAsync(coach, "MP4c Overnight oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4c Chicken bowl", 40m);
        var lean = await MP4bPlanAsync(coach, oats, chicken, "MP4c Lean plates", 2100m, MP4bNotes);
        var steady = await MP4bPlanAsync(coach, oats, chicken, "MP4c Steady plates", 2600m);
        var leanListing = await MP4aOfferedAsync(coach, lean.Id, "Anyone starting out");
        var steadyListing = await MP4aOfferedAsync(coach, steady.Id, "Long days on your feet");

        // From today until the day the paid plan of four weeks ends, with the plan's own daily target.
        var started = await MP4cStartedAsync(talia.Client, leanListing.ListingId);
        Assert.AreEqual(
            (leanListing.ListingId, "MP4c Lean plates", today, today.AddDays(28), 2100m, 150m, 250m, 70m),
            (started.ListingId, started.PlanName, started.StartDate, started.EndDateExclusive, started.Calories, started.ProteinGrams, started.CarbohydrateGrams, started.FatGrams));

        // Today is the plan's day 1 with its meals, its own target and its notes, and Food takes the day's target from it.
        var first = (await MP4cDayAsync(talia.Client, today))!;
        Assert.AreEqual(
            (started.PlanId, 2100m, 150m, 250m, 70m, MP4bNotes),
            (first.PlanId, first.TargetCalories, first.TargetProteinGrams, first.TargetCarbohydrateGrams, first.TargetFatGrams, first.PlanNotes));
        CollectionAssert.AreEqual(MP4cFirstDay, MP4cMeals(first));
        Assert.AreEqual(new FoodLogDayTargetView(2100m, 150m, true), (await ReadSliceAsync<FoodLogDayView>(talia.Client, CX17aDayUrl)).Target);

        // Day 2 tomorrow, and the day after the version's last is day 1 again.
        CollectionAssert.AreEqual(MP4cSecondDay, MP4cMeals((await MP4cDayAsync(talia.Client, today.AddDays(1)))!));
        CollectionAssert.AreEqual(MP4cFirstDay, MP4cMeals((await MP4cDayAsync(talia.Client, today.AddDays(2)))!));

        // The last day is the one before the paid plan ends.
        Assert.IsNotNull(await MP4cDayAsync(talia.Client, today.AddDays(27)));
        Assert.IsNull(await MP4cDayAsync(talia.Client, today.AddDays(28)));

        // A retry answers the same plan, and another plan while it runs is refused.
        Assert.AreEqual(started, await MP4cStartedAsync(talia.Client, leanListing.ListingId));
        await A6AssertConflictAsync(await MP4cStartAsync(talia.Client, steadyListing.ListingId), HouseMealPlanRules.RunningCode);

        // The database refuses a client plan with neither a calculation nor targets of its own.
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = MP4cCopyWithoutTargetsSql;
        command.Parameters.AddWithValue("id", started.PlanId);
        var refused = await Assert.ThrowsAsync<PostgresException>(async () => await command.ExecuteNonQueryAsync());
        Assert.AreEqual(
            (PostgresErrorCodes.CheckViolation, "CK_ClientNutritionPlans_Targets"),
            (refused.SqlState, refused.ConstraintName),
            refused.MessageText);
    }

    [TestMethod]
    public async Task MP4cStartIsRefusedOnFreeWithoutATargetUnderTheFloorWithNumbersOffAndToAnyOtherClient()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4c-refused", withCoach: true);
        var coach = house.Coach!;
        var pro = await MP4bProWithNutritionAsync(house);
        var oats = await R44aRecipeAsync(coach, "MP4c Refused oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4c Refused chicken", 40m);
        var plan = await MP4bPlanAsync(coach, oats, chicken, "MP4c Refused plates", 2100m);
        var listing = await MP4aOfferedAsync(coach, plan.Id, "Anyone starting out");

        // Free: meal plans come with Pro.
        using var sana = await N9a1TraineeAsync(house.TenantId, "mp4c-refused-sana@example.test", "Sana", "Haddad", address: "198.51.100.212");
        await A6AssertConflictAsync(await MP4cStartAsync(sana.Client, listing.ListingId), HouseMealPlanRules.NeedsProCode);

        // Pro without a target: the numbers come first.
        using var rami = await N9a1TraineeAsync(house.TenantId, "mp4c-refused-rami@example.test", "Rami", "Saab", CX39aBirthDate(today, 28), address: "198.51.100.213");
        var ask = await N9c1AskedAsync(rami.Client, pro.Offers[0].Id);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, rami.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);
        await A6AssertConflictAsync(await MP4cStartAsync(rami.Client, listing.ListingId), "target_needed");

        // With a target: a plan under the lowest TB Gym goes for him is refused.
        await AssertStatusAsync(await CX43WeighAsync(rami.Client, today, 80m), HttpStatusCode.OK);
        var worked = await CX39aWorkedAsync(rami.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var under = await MP4bPlanAsync(coach, oats, chicken, "MP4c Under plates", Math.Floor(worked.Target!.FloorCalories) - 1m);
        var underListing = await MP4aOfferedAsync(coach, under.Id, "Smaller appetites");
        await A6AssertConflictAsync(await MP4cStartAsync(rami.Client, underListing.ListingId), HouseMealPlanRules.UnderFloorCode);

        // A withdrawn plan is not found.
        var gone = await MP4bPlanAsync(coach, oats, chicken, "MP4c Gone plates", 2200m);
        var goneListing = await MP4aOfferedAsync(coach, gone.Id, "Nobody now");
        await MP4aWithdrawnAsync(coach, gone.Id, goneListing.Version);
        await AssertStatusAsync(await MP4cStartAsync(rami.Client, goneListing.ListingId), HttpStatusCode.NotFound);

        // Numbers off.
        await CX39aSetNumbersAsync(rami.Client, true, null);
        await A6AssertConflictAsync(await MP4cStartAsync(rami.Client, listing.ListingId), "numbers_off");

        // A coach's client in a coach's own space finds no shelf to start from.
        using var owner = CreateClient();
        var elsewhere = await RegisterCoachAsync(owner, "mp4c-refused-owner@example.test", "Hadi Nasr", "MP4c Other Gym");
        using var client = CreateClient();
        await R31InviteAsync(owner, client, elsewhere, "mp4c-refused-jad@example.test", "Jad", "Karam");
        await AssertStatusAsync(await MP4cStartAsync(client, listing.ListingId), HttpStatusCode.NotFound);
    }

    private static async Task<HttpResponseMessage> MP4cStartAsync(HttpClient trainee, Guid listingId)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync($"{MP4bShelfUrl}/{listingId}/start", new { acknowledgeAllergenWarnings = false });
    }

    private static async Task<HouseMealPlanStartedView> MP4cStartedAsync(HttpClient trainee, Guid listingId)
    {
        var response = await MP4cStartAsync(trainee, listingId);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<HouseMealPlanStartedView>(response);
    }

    /// <summary>The trainee's nutrition day on <paramref name="day"/>; null when no plan of theirs holds it.</summary>
    private static async Task<ClientNutritionDayView?> MP4cDayAsync(HttpClient trainee, DateOnly day)
    {
        var response = await trainee.GetAsync(A6DayUrl(day));
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<ClientNutritionDayView?>(SliceReadJson);
    }

    private static string[] MP4cMeals(ClientNutritionDayView day) =>
        day.Slots.Select(slot => $"{slot.Name}: " + string.Join(", ", slot.Choices.Select(choice => choice.RecipeName))).ToArray();
}
