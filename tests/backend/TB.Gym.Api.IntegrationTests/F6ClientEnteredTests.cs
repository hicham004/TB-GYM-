using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F6 (decision B, PRG-001): a coach adds a client's weigh-ins, measurements and photos and changes
/// what a coach entered, but an entry whose current value the client entered is the client's alone. Each coach route
/// answers 403 <c>client_entered</c> with the client's name and changes nothing.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task F6ACoachChangesNothingTheClientEntered()
    {
        using var coach = CreateClient();
        var workspaceId = await RegisterCoachAsync(coach, "f6-entered-coach@example.test", "F6 Coach", "F6 Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "f6-entered-client@example.test", true);
        SetTenant(client, workspaceId);

        // A weigh-in the coach added and the client then corrected is the client's now.
        await RefreshCsrfAsync(coach);
        var added = await coach.PostAsJsonAsync(
            $"/api/progress/clients/{clientId}/bodyweight",
            new { value = 80m, unit = "Kilogram", measurementDate = "2026-08-17" });
        await AssertStatusAsync(added, HttpStatusCode.OK);
        var weighIn = await RequiredJsonAsync<Phase5B6Observation>(added);
        await RefreshCsrfAsync(client);
        var clientCorrected = await client.PutAsJsonAsync(
            $"/api/progress/me/bodyweight/{weighIn.Id}",
            new { value = 80.4m, unit = "Kilogram", reason = "Read the scale again.", weighIn.Version });
        await AssertStatusAsync(clientCorrected, HttpStatusCode.OK);
        var corrected = await RequiredJsonAsync<A9History>(clientCorrected);
        await RefreshCsrfAsync(coach);
        await F6RefusedAsync(await coach.PutAsJsonAsync(
            $"/api/progress/clients/{clientId}/bodyweight/{weighIn.Id}",
            new { value = 81m, unit = "Kilogram", reason = "Scale was misread.", corrected.Current.Version }));

        // A weigh-in, a measurement and a photo the client logged.
        var logged = await Phase5B6RecordAsync(client, 79m, "2026-08-19");
        await RefreshCsrfAsync(coach);
        await F6RefusedAsync(await coach.PostAsJsonAsync(
            $"/api/progress/clients/{clientId}/bodyweight/{logged.Id}/replace-date",
            new { measurementDate = "2026-08-20", reason = "Logged on the wrong day.", logged.Version }));

        await RefreshCsrfAsync(client);
        var measured = await client.PostAsJsonAsync(
            "/api/progress/me/measurements",
            Measurement("Waist", 80m, "Centimetre", "2026-08-19"));
        await AssertStatusAsync(measured, HttpStatusCode.OK);
        var waist = await RequiredJsonAsync<Phase5B1Measurement>(measured);
        await RefreshCsrfAsync(coach);
        await F6RefusedAsync(await coach.PutAsJsonAsync(
            $"/api/progress/clients/{clientId}/measurements/{waist.Id}",
            MeasurementCorrection(81m, "Centimetre", waist.Version, "Tape was misread.")));

        var photo = await UploadProgressPhotoAsync(client, "/api/progress/me/photos?pose=Front&photoDate=2026-08-19");
        await RefreshCsrfAsync(coach);
        await F6RefusedAsync(await coach.PostAsJsonAsync(
            $"/api/progress/clients/{clientId}/photos/{photo.Id}/remove",
            new { reason = "Wrong pose.", photo.Version }));

        // Nothing changed: the client's own correction is the one change kept, and nothing was moved or removed.
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """
            SELECT (SELECT count(*) FROM progress."BodyweightCorrections" WHERE "ClientProfileId" = @id)
                 + (SELECT count(*) FROM progress."BodyweightObservationVoids" WHERE "ClientProfileId" = @id)
                 + (SELECT count(*) FROM progress."BodyMeasurementCorrections" WHERE "ClientProfileId" = @id)
                 + (SELECT count(*) FROM progress."ProgressPhotoRemovals" WHERE "ClientProfileId" = @id)
            """,
            clientId));
        var history = await RequiredJsonAsync<A9History>(
            await client.GetAsync($"/api/progress/me/bodyweight/{weighIn.Id}/history"));
        Assert.AreEqual((80.4m, corrected.Current.Version), (history.Current.EnteredValue, history.Current.Version));
    }

    private static async Task F6RefusedAsync(HttpResponseMessage response)
    {
        await AssertStatusAsync(response, HttpStatusCode.Forbidden);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.AreEqual(
            ("client_entered", "Training entered this. Only they can change it."),
            (body.RootElement.GetProperty("code").GetString(), body.RootElement.GetProperty("title").GetString()));
    }
}
