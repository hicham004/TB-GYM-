using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// MP4a, the house's meal plans for its trainees (NUT-020), against PostgreSQL: the house's coach offers a published
/// plan with whom it suits and an order, reads it back, changes it and withdraws it by the listing's version; a stale
/// version, a plan never published and a plan without a protein target are refused; a coach of another workspace finds
/// none of the three routes, with the house's plan id too, and a client of the house is refused them. Every name is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string MP4aStaffUrl = "/api/nutrition/house-meal-plans";

    [TestMethod]
    public async Task MP4aTheHousesCoachOffersAPublishedMealPlanAndChangesOrWithdrawsItByVersion()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4a-offer", withCoach: true);
        var coach = house.Coach!;
        var oats = await R44aRecipeAsync(coach, "MP4a Overnight oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4a Chicken & rice", 40m);
        var content = R44aContent(oats.VersionId, chicken.VersionId, "MP4a Everyday plates", 2000m);
        var draft = await R44aCreateAsync(coach, new(null, null, null, content));
        var plan = await R44aPublishAsync(coach, draft.Id, draft.Version, replaceNewer: false);
        Assert.IsEmpty(await MP4aListingsAsync(coach));

        // Offered with whom it suits, trimmed, and an order: the plan's newest published version, on the shelf.
        var offered = await MP4aOfferedAsync(coach, plan.Id, "  Busy people who cook once a day  ", 2);
        Assert.AreEqual(
            (plan.Id, "MP4a Everyday plates", plan.VersionId, 2, 2000m, 150m, 250m, 70m),
            (offered.MealPlanTemplateId, offered.PlanName, offered.MealPlanVersionId, offered.DayCount, offered.TargetCalories,
                offered.TargetProteinGrams, offered.TargetCarbohydrateGrams, offered.TargetFatGrams));
        Assert.AreEqual(
            ("Busy people who cook once a day", (int?)2, true, (string?)null),
            (offered.Suits, offered.ShelfOrder, offered.IsOffered, offered.OffShelfCode));
        CollectionAssert.AreEqual(new[] { offered }, await MP4aListingsAsync(coach));

        // Changed under its version; the version it was read at is then stale, for a change and for a withdrawal.
        var changed = await MP4aOfferedAsync(coach, plan.Id, "Anyone eating 2,000 kcal a day", null, offered.Version);
        Assert.AreEqual((offered.ListingId, "Anyone eating 2,000 kcal a day", (int?)null), (changed.ListingId, changed.Suits, changed.ShelfOrder));
        Assert.AreNotEqual(offered.Version, changed.Version);
        Assert.AreEqual("concurrency_conflict", (await A7ConflictAsync(await MP4aOfferAsync(coach, plan.Id, "Stale words", 1, offered.Version))).Code);
        Assert.AreEqual("concurrency_conflict", (await A7ConflictAsync(await MP4aWithdrawAsync(coach, plan.Id, offered.Version))).Code);
        CollectionAssert.AreEqual(new[] { changed }, await MP4aListingsAsync(coach), "Only the change under the newest version was kept.");

        // Withdrawn, it stays on the staff's list; offered again under its version, it is the same listing.
        var withdrawn = await MP4aWithdrawnAsync(coach, plan.Id, changed.Version);
        Assert.AreEqual(changed with { IsOffered = false, Version = withdrawn.Version }, withdrawn);
        CollectionAssert.AreEqual(new[] { withdrawn }, await MP4aListingsAsync(coach));
        var again = await MP4aOfferedAsync(coach, plan.Id, "Anyone eating 2,000 kcal a day", 1, withdrawn.Version);
        Assert.AreEqual((withdrawn.ListingId, true, (int?)1), (again.ListingId, again.IsOffered, again.ShelfOrder));

        // A plan never published, and one whose newest published version has no protein target, are not offered.
        var neverPublished = Guid.NewGuid();
        await Phase6ExecuteAsync(
            """
            INSERT INTO nutrition."MealPlanTemplates" ("Id", "TenantId", "Name", "NormalizedName", "CurrentRevision")
            VALUES (@id, @tenant, 'MP4a Never published', 'MP4A NEVER PUBLISHED', 0)
            """,
            ("id", neverPublished),
            ("tenant", house.TenantId));
        Assert.AreEqual("meal_plan_not_published", (await A7ConflictAsync(await MP4aOfferAsync(coach, neverPublished, "Anyone"))).Code);
        var noProteinDraft = await R44aCreateAsync(
            coach,
            new(null, null, null, content with { Name = "MP4a No protein target", TargetProteinGrams = 0m }));
        var noProtein = await R44aPublishAsync(coach, noProteinDraft.Id, noProteinDraft.Version, replaceNewer: false);
        Assert.AreEqual("meal_plan_targets_needed", (await A7ConflictAsync(await MP4aOfferAsync(coach, noProtein.Id, "Anyone"))).Code);
        CollectionAssert.AreEqual(new[] { again }, await MP4aListingsAsync(coach), "Nothing was listed for either.");
    }

    [TestMethod]
    public async Task MP4aHouseMealPlansAreTheHousesAloneAndItsStaffsAlone()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("mp4a-where", withCoach: true);
        var coach = house.Coach!;
        var oats = await R44aRecipeAsync(coach, "MP4a Overnight oats", 20m);
        var chicken = await R44aRecipeAsync(coach, "MP4a Chicken & rice", 40m);
        var draft = await R44aCreateAsync(coach, new(null, null, null, R44aContent(oats.VersionId, chicken.VersionId, "MP4a House plates")));
        var plan = await R44aPublishAsync(coach, draft.Id, draft.Version, replaceNewer: false);
        var listing = await MP4aOfferedAsync(coach, plan.Id, "Anyone starting out");

        // A coach of another workspace finds none of the three routes, for their own plan and for the house's.
        using var outsider = CreateClient();
        await RegisterCoachAsync(outsider, "mp4a-where-zeina@example.test", "Zeina Aoun", "MP4a Where Gym");
        var theirOats = await R44aRecipeAsync(outsider, "MP4a Outside oats", 20m);
        var theirChicken = await R44aRecipeAsync(outsider, "MP4a Outside chicken", 40m);
        var theirDraft = await R44aCreateAsync(outsider, new(null, null, null, R44aContent(theirOats.VersionId, theirChicken.VersionId, "MP4a Outside plates")));
        var theirs = await R44aPublishAsync(outsider, theirDraft.Id, theirDraft.Version, replaceNewer: false);
        await AssertStatusAsync(await outsider.GetAsync(MP4aStaffUrl), HttpStatusCode.NotFound);
        await AssertStatusAsync(await MP4aOfferAsync(outsider, theirs.Id, "Anyone"), HttpStatusCode.NotFound);
        await AssertStatusAsync(await MP4aOfferAsync(outsider, plan.Id, "Anyone"), HttpStatusCode.NotFound);
        await AssertStatusAsync(await MP4aWithdrawAsync(outsider, plan.Id, listing.Version), HttpStatusCode.NotFound);

        // A client of the house: the staff's routes are not theirs.
        using var trainee = await N9a1TraineeAsync(house.TenantId, "mp4a-where-talia@example.test", "Talia", "Wexford");
        await AssertStatusAsync(await trainee.Client.GetAsync(MP4aStaffUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await MP4aOfferAsync(trainee.Client, plan.Id, "Changed by the trainee", null, listing.Version), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await MP4aWithdrawAsync(trainee.Client, plan.Id, listing.Version), HttpStatusCode.Forbidden);

        Assert.AreEqual(listing, (await MP4aListingsAsync(coach)).Single(), "Nothing changed.");
    }

    private static string MP4aListingUrl(Guid mealPlanTemplateId) => $"/api/nutrition/meal-plans/{mealPlanTemplateId}/house-listing";

    private static async Task<HouseMealPlanListingView[]> MP4aListingsAsync(HttpClient staff) =>
        await ReadSliceAsync<HouseMealPlanListingView[]>(staff, MP4aStaffUrl);

    private static async Task<HttpResponseMessage> MP4aOfferAsync(
        HttpClient staff,
        Guid mealPlanTemplateId,
        string? suits,
        int? shelfOrder = null,
        uint? version = null)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PutAsJsonAsync(MP4aListingUrl(mealPlanTemplateId), new { suits, shelfOrder, version });
    }

    private static async Task<HouseMealPlanListingView> MP4aOfferedAsync(
        HttpClient staff,
        Guid mealPlanTemplateId,
        string? suits,
        int? shelfOrder = null,
        uint? version = null)
    {
        var response = await MP4aOfferAsync(staff, mealPlanTemplateId, suits, shelfOrder, version);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<HouseMealPlanListingView>(response);
    }

    private static async Task<HttpResponseMessage> MP4aWithdrawAsync(HttpClient staff, Guid mealPlanTemplateId, uint version)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync($"{MP4aListingUrl(mealPlanTemplateId)}/withdraw", new { version });
    }

    private static async Task<HouseMealPlanListingView> MP4aWithdrawnAsync(HttpClient staff, Guid mealPlanTemplateId, uint version)
    {
        var response = await MP4aWithdrawAsync(staff, mealPlanTemplateId, version);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<HouseMealPlanListingView>(response);
    }
}
