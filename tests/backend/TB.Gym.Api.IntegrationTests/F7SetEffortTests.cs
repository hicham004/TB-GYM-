using System.Net;
using System.Net.Http.Json;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F7 (TRN-023): "Ask how hard each set felt" is a yes or no on a client's program, off by
/// default, which its coach changes exactly as "The client sees it": the client's coach may, another coach reaches the
/// program as a missing one, a released client's program is read-only, and a stale version conflicts.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task F7AskSetEffortIsChangedAsTheProgramsVisibilityIs()
    {
        using var owner = CreateClient();
        await RegisterCoachAsync(owner, "f7-effort-owner@example.test", "F7 Owner", "F7 Gym");
        using var coach = CreateClient();
        await JoinAsCoachAsync(owner, coach, "f7-effort-coach@example.test", "F7 Coach");
        using var otherCoach = CreateClient();
        await JoinAsCoachAsync(owner, otherCoach, "f7-effort-other@example.test", "F7 Other");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "f7-effort-client@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 1, TenantToday());
        var block = await AssignAsync(coach, clientId, resources, TenantToday());
        var url = $"/api/training/mesocycles/{block.Id}/set-effort";

        // Off by default; the client's coach switches it on, and the program's version moves on.
        Assert.IsFalse((await RequiredJsonAsync<F7Program>(await coach.GetAsync($"/api/training/mesocycles/{block.Id}"))).AskSetEffort);
        await RefreshCsrfAsync(coach);
        var on = await coach.PutAsJsonAsync(url, new { askSetEffort = true, version = block.Version });
        await AssertStatusAsync(on, HttpStatusCode.OK);
        var asked = await RequiredJsonAsync<F7Program>(on);
        Assert.IsTrue(asked.AskSetEffort);
        Assert.AreNotEqual(block.Version, asked.Version);

        // The version read before that change conflicts.
        await AssertStatusAsync(
            await coach.PutAsJsonAsync(url, new { askSetEffort = false, version = block.Version }),
            HttpStatusCode.Conflict);

        // Another coach's client: the program is missing to them (ADR 0026), and stays as it was.
        await RefreshCsrfAsync(otherCoach);
        await AssertStatusAsync(
            await otherCoach.PutAsJsonAsync(url, new { askSetEffort = false, version = asked.Version }),
            HttpStatusCode.NotFound);
        Assert.IsTrue((await RequiredJsonAsync<F7Program>(await coach.GetAsync($"/api/training/mesocycles/{block.Id}"))).AskSetEffort);

        // A released client's program is read-only (ADR 0027), even for the owner who coached them.
        using var ownClient = CreateClient();
        var ownId = await InviteAndAcceptAsync(owner, ownClient, "f7-effort-own@example.test", true);
        var ownResources = resources with
        {
            Enrollment = await CreateTrainingEnrollmentAsync(owner, ownId, TenantToday(), 8),
            Max = await RecordWorkingMaxAsync(owner, ownId, resources.Exercise.Id, 100m),
        };
        var ownBlock = await AssignAsync(owner, ownId, ownResources, TenantToday());
        await ReleaseAsync(owner, ownId, "Moved away");
        await RefreshCsrfAsync(owner);
        var refused = await owner.PutAsJsonAsync(
            $"/api/training/mesocycles/{ownBlock.Id}/set-effort",
            new { askSetEffort = true, version = ownBlock.Version });
        await AssertStatusAsync(refused, HttpStatusCode.Conflict);
        StringAssert.Contains(await refused.Content.ReadAsStringAsync(), "client_released");
    }

    private sealed record F7Program(Guid Id, bool AskSetEffort, uint Version);
}
