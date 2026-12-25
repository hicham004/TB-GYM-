using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// MP2b: the client reads the plan's notes (NUT-019). Assigning a plan copies the version's notes onto the client's
/// own plan with the rest of their copy (NUT-006); the client's day and the coach's list of the client's plans read
/// that copy, so a later version with other notes never reaches a plan already assigned. Who may read either is
/// unchanged and tested with the routes.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task MP2bTheClientReadsTheNotesTheirPlanCopiedWhenItWasAssigned()
    {
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "mp2b-notes-owner@example.test", "Hicham Haddad", "MP2b Notes");
        var oats = await R44aRecipeAsync(owner, "Overnight oats", 20m);
        var chicken = await R44aRecipeAsync(owner, "Chicken & rice", 40m);
        var content = R44aContent(oats.VersionId, chicken.VersionId);
        const string Written = "Drink 3 L of water a day.\nاشرب الماء قبل كل وجبة.";

        // A plan assigned from a version with notes: the client reads them on every day of it, the coach the same.
        using var maya = CreateClient();
        var mayaId = await InviteAndAcceptAsync(owner, maya, "mp2b-notes-maya@example.test", true);
        SetTenant(maya, tenant);
        var draft = await R44aCreateAsync(owner, new(null, null, null, content with { Notes = Written }));
        var plan = await R44aPublishAsync(owner, draft.Id, draft.Version, replaceNewer: false);
        var start = await MP2bAssignAsync(owner, mayaId, plan.VersionId);
        Assert.AreEqual(Written, (await ReadSliceAsync<ClientNutritionDayView>(maya, R44dDayUrl(start))).PlanNotes);
        Assert.AreEqual(Written, (await ReadSliceAsync<ClientNutritionDayView>(maya, R44dDayUrl(start.AddDays(1)))).PlanNotes);
        Assert.AreEqual(Written, (await ReadSliceAsync<ClientNutritionPlanSummary[]>(owner, MP2bPlansUrl(mayaId))).Single().Notes);

        // A newer version with other notes changes nothing for her: she reads her copy, never the library's.
        var change = await R44aCreateAsync(owner, new(plan.Id, plan.VersionId, 1, content with { Notes = "Swap the rice for potatoes." }));
        await R44aPublishAsync(owner, change.Id, change.Version, replaceNewer: false);
        Assert.AreEqual(Written, (await ReadSliceAsync<ClientNutritionDayView>(maya, R44dDayUrl(start))).PlanNotes);
        Assert.AreEqual(Written, (await ReadSliceAsync<ClientNutritionPlanSummary[]>(owner, MP2bPlansUrl(mayaId))).Single().Notes);

        // A plan from a version without notes reads none.
        using var sara = CreateClient();
        var saraId = await InviteAndAcceptAsync(owner, sara, "mp2b-notes-sara@example.test", true);
        SetTenant(sara, tenant);
        var plain = await R44aCreateAsync(owner, new(null, null, null, content with { Name = "Plain plan" }));
        var plainPlan = await R44aPublishAsync(owner, plain.Id, plain.Version, replaceNewer: false);
        var saraStart = await MP2bAssignAsync(owner, saraId, plainPlan.VersionId);
        Assert.IsNull((await ReadSliceAsync<ClientNutritionDayView>(sara, R44dDayUrl(saraStart))).PlanNotes);
        Assert.IsNull((await ReadSliceAsync<ClientNutritionPlanSummary[]>(owner, MP2bPlansUrl(saraId))).Single().Notes);
    }

    private static string MP2bPlansUrl(Guid clientId) => $"/api/nutrition/clients/{clientId}/plans";

    /// <summary>Assigns a published version from today, under a fresh two-week Nutrition enrollment.</summary>
    private static async Task<DateOnly> MP2bAssignAsync(HttpClient coach, Guid clientId, Guid mealPlanVersionId)
    {
        var start = TenantToday();
        var startText = start.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var enrollment = await CreateFreeNutritionEnrollmentAsync(coach, clientId, 14, startText);
        await RefreshCsrfAsync(coach);
        var calculationResponse = await coach.PostAsJsonAsync($"/api/nutrition/clients/{clientId}/calculations", new
        {
            bmrMethodKey = "MifflinStJeor",
            weightKilograms = 70m,
            heightCentimeters = 168m,
            ageYears = 29,
            sex = "Female",
            bodyFatPercentage = (decimal?)null,
            occupationType = "Seated",
            averageDailySteps = 8000,
            coachGoalAdjustment = 0m,
            calorieTarget = (decimal?)null,
            proteinGrams = 120m,
            fatPercentage = 25m,
            isEnergyDeficit = false,
        });
        await AssertStatusAsync(calculationResponse, HttpStatusCode.OK);
        var calculation = await RequiredJsonAsync<Phase4Calculation>(calculationResponse);
        await RefreshCsrfAsync(coach);
        var assigned = await coach.PostAsJsonAsync(MP2bPlansUrl(clientId), new
        {
            mealPlanTemplateVersionId = mealPlanVersionId,
            enrollmentId = enrollment.Id,
            calculationSnapshotId = calculation.Id,
            startDate = startText,
            acknowledgeAllergenWarnings = false,
        });
        await AssertStatusAsync(assigned, HttpStatusCode.OK);
        return start;
    }
}
