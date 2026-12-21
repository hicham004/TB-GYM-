using System.Net;
using System.Net.Http.Json;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F9: a numeric scale says which end is good, Neither by default. The coach's word is saved with
/// the draft, frozen with the published version and carried into the next draft; any other kind of question is refused
/// one, by the API and by the database.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private static readonly string[] F9LowerThenNeither = ["Lower", "Neither", "Neither"];

    [TestMethod]
    public async Task F9AScalesGoodEndIsSavedPublishedCarriedAndRefusedOnAnyOtherQuestion()
    {
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "f9-good-end-coach@example.test", "F9 Coach", "F9 Gym");

        // Saved with the draft: the coach's word on one scale, Neither on a scale without one and on a text question.
        var form = await Phase6CreateFormAsync(
            coach,
            "Weekly check-in",
            new
            {
                questionType = "NumericScale",
                prompt = "How stressed did you feel?",
                isRequired = true,
                scaleMinimum = 1m,
                scaleMaximum = 10m,
                scaleStep = 1m,
                goodEnd = "Lower",
            },
            Phase6Scale("How well did you sleep?", 1m, 10m, 1m),
            Phase6ShortText("How was your week?"));
        var draft = await F9VersionAsync(coach, form.Form.Id, form.Versions[0].Id);
        CollectionAssert.AreEqual(F9LowerThenNeither, draft.Questions.Select(question => question.GoodEnd).ToArray());

        // Published and read back, then carried into the next draft.
        var published = await Phase6PublishAsync(coach, form.Form.Id, form.Versions[0]);
        var frozen = await F9VersionAsync(coach, form.Form.Id, published.Id);
        CollectionAssert.AreEqual(F9LowerThenNeither, frozen.Questions.Select(question => question.GoodEnd).ToArray());
        var derived = await Phase6DeriveDraftAsync(coach, await Phase6GetFormAsync(coach, form.Form.Id), published.Id);
        var next = await F9VersionAsync(coach, form.Form.Id, derived.Id);
        CollectionAssert.AreEqual(F9LowerThenNeither, next.Questions.Select(question => question.GoodEnd).ToArray());

        // Refused on another kind of question, and nothing is saved.
        await RefreshCsrfAsync(coach);
        var refused = await coach.PostAsJsonAsync(
            "/api/checkins/forms",
            new
            {
                title = "Refused",
                questions = new object[]
                {
                    new { questionType = "ShortText", prompt = "How was your week?", isRequired = true, goodEnd = "Higher" },
                },
            });
        await AssertStatusAsync(refused, HttpStatusCode.BadRequest);
        var library = await coach.GetAsync("/api/checkins/forms");
        await AssertStatusAsync(library, HttpStatusCode.OK);
        Assert.AreEqual(1L, (await RequiredJsonAsync<Phase6FormPage>(library)).Total);

        // The database refuses a good end on a text question, and changing a published question's.
        await Phase6AssertRejectedAsync(
            "UPDATE checkins.\"CheckInQuestions\" SET \"GoodEnd\" = 'Higher' WHERE \"Id\" = @id",
            next.Questions[2].Id);
        await Phase6AssertRejectedAsync(
            "UPDATE checkins.\"CheckInQuestions\" SET \"GoodEnd\" = 'Higher' WHERE \"Id\" = @id",
            frozen.Questions[0].Id);
    }

    private static async Task<F9Version> F9VersionAsync(HttpClient coach, Guid formId, Guid versionId)
    {
        var response = await coach.GetAsync($"/api/checkins/forms/{formId}/versions/{versionId}");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<F9Version>(response);
    }

    private sealed record F9Question(Guid Id, string QuestionType, string GoodEnd);

    private sealed record F9Version(Guid Id, F9Question[] Questions);
}
