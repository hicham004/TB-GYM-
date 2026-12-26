using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// MP4b, the house's shelf of meal plans as its trainees read it (NUT-021), against PostgreSQL: a trainee whose Pro plan
/// covers Nutrition reads the offered plans in the staff's order, and neither a withdrawn plan nor one never offered; with
/// a target in force each plan says how far it is from it and the closest is marked, of two equally far the lower, and
/// without one neither; with numbers off no plan is listed; a plan's page adds its notes, allergens and days, and a
/// withdrawn plan's page answers 404. A Free trainee reads the shelf and is told meal plans are not covered; a client the
/// house invited and a coach's client in a coach's own space find neither route. Every name and figure is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string MP4bShelfUrl = "/api/nutrition/me/meal-plans";

    private const string MP4bNotes = "Drink a glass of water with every meal.";

    private static readonly bool[] MP4bLastIsClosest = [false, false, true];

    /// <summary>R44a's two days: each meal by its day, with its options' recipes in order.</summary>
    private static readonly string[] MP4bLeanMeals =
        ["1 Breakfast: MP4b Overnight oats", "1 Lunch: MP4b Overnight oats, MP4b Egg wrap", "2 Breakfast: MP4b Egg wrap"];

    [TestMethod]
    public async Task MP4bAProTraineeReadsTheOfferedPlansInOrderWithHowFarEachIsFromTheirTarget()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4b-shelf", withCoach: true);
        var coach = house.Coach!;
        var pro = await MP4bProWithNutritionAsync(house);
        using var talia = await N9a1TraineeAsync(house.TenantId, "mp4b-shelf-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.201");
        var ask = await N9c1AskedAsync(talia.Client, pro.Offers[0].Id);
        await AssertStatusAsync(await N9c1BookAsync(house.Owner, talia.ProfileId, ask.Id, Guid.NewGuid()), HttpStatusCode.OK);

        // Five plans of the house's coach: three offered, one offered and withdrawn, one never offered.
        var oats = await R44aRecipeAsync(coach, "MP4b Overnight oats", 20m);
        var wrap = await MP4bRecipeAsync(coach, "MP4b Egg wrap", ["Eggs"]);
        var steady = await MP4bPlanAsync(coach, oats, wrap, "MP4b Steady plates", 2600m);
        var light = await MP4bPlanAsync(coach, oats, wrap, "MP4b Light plates", 1900m);
        var lean = await MP4bPlanAsync(coach, oats, wrap, "MP4b Lean plates", 2100m, MP4bNotes);
        var gone = await MP4bPlanAsync(coach, oats, wrap, "MP4b Gone plates", 2350m);
        await MP4bPlanAsync(coach, oats, wrap, "MP4b Kept plates", 2340m);
        var steadyListing = await MP4aOfferedAsync(coach, steady.Id, "Long days on your feet", 1);
        var lightListing = await MP4aOfferedAsync(coach, light.Id, "Smaller appetites", 2);
        var leanListing = await MP4aOfferedAsync(coach, lean.Id, "Anyone starting out");
        var goneListing = await MP4aOfferedAsync(coach, gone.Id, "Nobody now", 3);
        await MP4aWithdrawnAsync(coach, gone.Id, goneListing.Version);

        // No target yet: the three in the staff's order, the one with no order last, and no fit.
        var unmeasured = await MP4bShelfAsync(talia.Client);
        Assert.AreEqual((true, false, (decimal?)null), (unmeasured.MealPlansCovered, unmeasured.NumbersOff, unmeasured.TargetCalories));
        CollectionAssert.AreEqual(
            new[] { steadyListing.ListingId, lightListing.ListingId, leanListing.ListingId },
            unmeasured.Plans.Select(item => item.ListingId).ToArray());
        Assert.AreEqual(
            new HouseMealPlanShelfItemView(steadyListing.ListingId, "MP4b Steady plates", "Long days on your feet", 2, 2, 2600m, 150m, 250m, 70m, null, false),
            unmeasured.Plans[0]);
        Assert.IsTrue(unmeasured.Plans.All(item => item.CaloriesFromTarget is null && !item.Closest), "No target, no fit.");

        // The reference target, shown as 2,350: each plan's calories minus it, and of the two 250 away the lower is closest.
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var measured = await MP4bShelfAsync(talia.Client);
        Assert.AreEqual((decimal?)2350m, measured.TargetCalories);
        CollectionAssert.AreEqual(new decimal?[] { 250m, -450m, -250m }, measured.Plans.Select(item => item.CaloriesFromTarget).ToArray());
        CollectionAssert.AreEqual(MP4bLastIsClosest, measured.Plans.Select(item => item.Closest).ToArray());

        // A plan's page: the list's line, the notes, the allergens its recipes declare, and its days as the version keeps them.
        var page = await MP4bPageAsync(talia.Client, leanListing.ListingId);
        Assert.AreEqual((true, false, (decimal?)2350m), (page.MealPlansCovered, page.NumbersOff, page.TargetCalories));
        var plan = page.Plan!;
        Assert.AreEqual((measured.Plans[2], MP4bNotes), (plan.Summary, plan.Notes));
        CollectionAssert.AreEqual(new[] { AllergenCode.Eggs }, plan.Allergens.ToArray());
        var version = await ReadSliceAsync<MealPlanVersionView>(coach, $"/api/nutrition/meal-plan-versions/{lean.VersionId}");
        CollectionAssert.AreEqual(
            version.Slots.Select(slot => $"{slot.DayOffset + 1} {slot.Name}: " + string.Join(", ", slot.Choices.Select(choice => $"{choice.RecipeName} x{choice.Servings} {choice.Calories}"))).ToArray(),
            plan.Days.SelectMany(day => day.Meals.Select(meal => $"{day.Day} {meal.Name}: " + string.Join(", ", meal.Options.Select(option => $"{option.RecipeName} x{option.Servings} {option.Calories}")))).ToArray());
        CollectionAssert.AreEqual(
            MP4bLeanMeals,
            plan.Days.SelectMany(day => day.Meals.Select(meal => $"{day.Day} {meal.Name}: " + string.Join(", ", meal.Options.Select(option => option.RecipeName)))).ToArray());

        // A withdrawn plan's page is not found.
        await AssertStatusAsync(await talia.Client.GetAsync($"{MP4bShelfUrl}/{goneListing.ListingId}"), HttpStatusCode.NotFound);

        // Numbers off: the read says so and lists no plan, and the page holds none.
        await CX39aSetNumbersAsync(talia.Client, true, null);
        var off = await MP4bShelfAsync(talia.Client);
        Assert.AreEqual((true, true, (decimal?)null, 0), (off.MealPlansCovered, off.NumbersOff, off.TargetCalories, off.Plans.Count));
        var offPage = await MP4bPageAsync(talia.Client, leanListing.ListingId);
        Assert.AreEqual((true, (HouseMealPlanDetailView?)null), (offPage.NumbersOff, offPage.Plan));
    }

    [TestMethod]
    public async Task MP4bFreeReadsTheShelfUncoveredAndNoOtherClientFindsIt()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4b-door", withCoach: true);
        var coach = house.Coach!;
        var oats = await R44aRecipeAsync(coach, "MP4b Door oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4b Door chicken", 40m);
        var plan = await MP4bPlanAsync(coach, oats, chicken, "MP4b Door plates", 2000m);
        var listing = await MP4aOfferedAsync(coach, plan.Id, "Anyone starting out");

        // Free: the shelf and a plan's page, meal plans not covered, and no target to measure from.
        using var rami = await N9a1TraineeAsync(house.TenantId, "mp4b-door-rami@example.test", "Rami", "Saab", address: "198.51.100.202");
        var shelf = await MP4bShelfAsync(rami.Client);
        Assert.AreEqual((false, false, (decimal?)null), (shelf.MealPlansCovered, shelf.NumbersOff, shelf.TargetCalories));
        Assert.AreEqual(
            new HouseMealPlanShelfItemView(listing.ListingId, "MP4b Door plates", "Anyone starting out", 2, 2, 2000m, 150m, 250m, 70m, null, false),
            shelf.Plans.Single());
        var page = await MP4bPageAsync(rami.Client, listing.ListingId);
        Assert.AreEqual((false, shelf.Plans[0]), (page.MealPlansCovered, page.Plan!.Summary));

        // A client the house invited, and a coach's client in a coach's own space: neither route.
        using var invited = CreateClient();
        await R31InviteAsync(house.Owner, invited, house.TenantId, "mp4b-door-rana@example.test", "Rana", "Aoun");
        using var owner = CreateClient();
        var elsewhere = await RegisterCoachAsync(owner, "mp4b-door-owner@example.test", "Hadi Nasr", "MP4b Other Gym");
        using var client = CreateClient();
        await R31InviteAsync(owner, client, elsewhere, "mp4b-door-jad@example.test", "Jad", "Karam");
        foreach (var (caller, who) in new[] { (invited, "invited by the house"), (client, "a coach's client") })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await caller.GetAsync(MP4bShelfUrl)).StatusCode, who);
            Assert.AreEqual(HttpStatusCode.NotFound, (await caller.GetAsync($"{MP4bShelfUrl}/{listing.ListingId}")).StatusCode, who);
        }
    }

    /// <summary>A Pro plan of the house whose option covers Training and Nutrition, with the house's Whish number so it can be asked for.</summary>
    private static async Task<CoachingProductView> MP4bProWithNutritionAsync(N9a1House house)
    {
        await N9a1SettingAsync(house.Admin, N9c1WhishSetting, N9c1HouseWhish);
        await RefreshCsrfAsync(house.Owner);
        var response = await house.Owner.PostAsJsonAsync(A7ProductsUrl, new
        {
            name = "MP4b Pro",
            description = (string?)null,
            initialOffer = B4aOfferRequest(4, N9c1Price, "USD", "Training", "Nutrition"),
            houseTier = "ProPlus",
        });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<CoachingProductView>(response);
    }

    /// <summary>A coach-authored food declaring <paramref name="allergens"/> and a published one-serving recipe of 100 g of it.</summary>
    private static async Task<R44aRecipe> MP4bRecipeAsync(HttpClient coach, string name, string[] allergens)
    {
        await RefreshCsrfAsync(coach);
        var foodResponse = await coach.PostAsJsonAsync("/api/nutrition/foods", new
        {
            name = $"{name} base",
            provenance = "CoachAuthored",
            externalId = (string?)null,
            externalDataType = (string?)null,
            labelMediaAssetId = (Guid?)null,
            version = FoodVersion(30m, allergens),
        });
        await AssertStatusAsync(foodResponse, HttpStatusCode.OK);
        var food = await RequiredJsonAsync<Phase4Food>(foodResponse);
        await RefreshCsrfAsync(coach);
        var recipeResponse = await coach.PostAsJsonAsync("/api/nutrition/recipes", new
        {
            name,
            instructions = "Coach-authored preparation.",
            servings = 1m,
            ingredients = new[] { new { foodItemVersionId = food.CurrentVersion.Id, quantity = 100m, unit = "Gram", basis = "Prepared" } },
        });
        await AssertStatusAsync(recipeResponse, HttpStatusCode.OK);
        var recipe = await RequiredJsonAsync<Phase4Recipe>(recipeResponse);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(await coach.PostAsync($"/api/nutrition/recipe-versions/{recipe.VersionId}/publish", null), HttpStatusCode.OK);
        return new R44aRecipe(recipe.Id, recipe.VersionId, food.CurrentVersion.Id);
    }

    /// <summary>R44a's two-day plan of the two recipes, published under its name and calories, with notes for the client if given.</summary>
    private static async Task<MealPlanTemplateSummary> MP4bPlanAsync(
        HttpClient coach,
        R44aRecipe first,
        R44aRecipe second,
        string name,
        decimal calories,
        string? notes = null)
    {
        var content = R44aContent(first.VersionId, second.VersionId, name, calories) with { Notes = notes };
        var draft = await R44aCreateAsync(coach, new(null, null, null, content));
        return await R44aPublishAsync(coach, draft.Id, draft.Version, replaceNewer: false);
    }

    private static async Task<HouseMealPlanShelfView> MP4bShelfAsync(HttpClient trainee) =>
        await ReadSliceAsync<HouseMealPlanShelfView>(trainee, MP4bShelfUrl);

    private static async Task<HouseMealPlanPageView> MP4bPageAsync(HttpClient trainee, Guid listingId) =>
        await ReadSliceAsync<HouseMealPlanPageView>(trainee, $"{MP4bShelfUrl}/{listingId}");
}
