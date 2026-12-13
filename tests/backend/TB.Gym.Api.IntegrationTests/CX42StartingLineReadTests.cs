using System.Net;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX42a (TRN-019, the lead's call L99) through its routes: the records list says when every set
/// behind it is one workout's, its starting line (`startingLineOnly`). True after the first workout holding a counted
/// set, a trainee's own or a coach's client's program workout; false with none and from a second finished one, weighted
/// or with no weight; true again once that second is removed; a discarded or unfinished one never counts, nor do another
/// person's workouts or another space's. Staff read the same answer and the items do not change; the read costs one
/// tagged command, asked only of a list with an item. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task CX42aATraineesRecordsListIsTheirStartingLineUntilASecondFinishedWorkoutCounts()
    {
        var dayZero = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx42a-lines", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        var squat = library.Squat.Id;
        var hold = library.Hold.Id;

        // Another trainee of the same space finished two workouts first: theirs never count for Dalia.
        using var rami = await N9a1TraineeAsync(
            house.TenantId, "cx42a-lines-rami@example.test", "Rami", "Saleh", address: "203.0.113.241");
        await T12aFinishedOwnAsync(rami.Client, (squat, [(5, 140m)]));
        RequiredTestClock.Advance(TimeSpan.FromMinutes(30));
        await T12aFinishedOwnAsync(rami.Client, (squat, [(5, 145m)]));
        Assert.IsFalse((await CX42aRecordsAsync(rami.Client)).StartingLineOnly, "Rami has two workouts behind his list.");

        // Before any workout: no record, not a starting line, and the read never asks.
        using var dalia = await N9a1TraineeAsync(house.TenantId, "cx42a-lines-dalia@example.test", address: "203.0.113.242");
        var client = dalia.Client;
        RequiredTodayQueryCounter.Reset();
        var none = await CX42aRecordsAsync(client);
        Assert.AreEqual((true, 0, false), (none.IsAllowed, none.Items.Count, none.StartingLineOnly));
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.StartingLineTag).Commands,
            "An empty list asks nothing more.");
        Assert.IsFalse((await CX42aCoachRecordsAsync(house.Coach!, dalia.ProfileId)).StartingLineOnly);

        // The first workout, a weighted squat and a hold with no weight: its starting line, read in one tagged command.
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        await T12aFinishedOwnAsync(client, (squat, [(8, 60m), (6, 62.5m)]), (hold, [(10, null)]));
        RequiredTodayQueryCounter.Reset();
        var first = await CX42aRecordsAsync(client);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.StartingLineTag).Commands);
        Assert.IsTrue(first.StartingLineOnly, "Every counted set is the first workout's.");
        var firstAll = await CX42aRecordsAsync(client, all: true);
        Assert.AreEqual((true, 0), (firstAll.StartingLineOnly, firstAll.MoreExercises), "Asked for every lift (CX37a), the same answer.");
        CollectionAssert.AreEqual(first.Items.ToArray(), firstAll.Items.ToArray());
        var day = N9a1Day(dayZero);
        Assert.AreEqual(
            $"StrongestSet 8x60 Kilogram - {day} | HeaviestWeight 6x62.5 Kilogram - {day}",
            T12aList(first.Items, squat),
            "The items are as before: 62.5 kg is heavier than the PR's 60.");
        Assert.AreEqual($"MostReps 10x- - - {day}", T12aList(first.Items, hold));

        // TB Gym's coach reads the same answer, and the same records with the PR's estimate (D6).
        var staff = await CX42aCoachRecordsAsync(house.Coach!, dalia.ProfileId);
        Assert.IsTrue(staff.StartingLineOnly);
        Assert.AreEqual(
            $"StrongestSet 8x60 Kilogram 76.000 {day} | HeaviestWeight 6x62.5 Kilogram - {day}",
            T12aList(staff.Items, squat));

        // A second workout left open, then discarded, never counts.
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        var open = await N9b2ABuildAsync(client, new N9b2ALift(squat, [new N9b2ADone(5, 100m)]));
        Assert.IsTrue((await CX42aRecordsAsync(client)).StartingLineOnly, "An unfinished workout holds no counted set.");
        await AssertStatusAsync(await T9aDiscardAsync(client, open.WorkoutExecutionId, open.Version), HttpStatusCode.NoContent);
        Assert.IsTrue((await CX42aRecordsAsync(client)).StartingLineOnly, "A discarded one neither.");

        // A second finished weighted workout: no longer one workout's, for the coach too.
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        await T9bFinishedOwnAsync(client, new N9b2ALift(squat, [new N9b2ADone(8, 65m)]));
        Assert.IsFalse((await CX42aRecordsAsync(client)).StartingLineOnly);
        Assert.IsFalse((await CX42aRecordsAsync(client, all: true)).StartingLineOnly);
        Assert.IsFalse((await CX42aCoachRecordsAsync(house.Coach!, dalia.ProfileId)).StartingLineOnly);

        // Removed, it leaves every count (T9b): the list is the first workout's again.
        var second = (await ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history")).Items[0].WorkoutExecutionId;
        await AssertStatusAsync(
            await T9bRemoveAsync(client, second, (await T9bReadAsync(client, second)).Own!.Version), HttpStatusCode.NoContent);
        Assert.IsTrue((await CX42aRecordsAsync(client)).StartingLineOnly, "The second was removed.");
        Assert.IsTrue((await CX42aCoachRecordsAsync(house.Coach!, dalia.ProfileId)).StartingLineOnly);

        // A second finished with no-weight sets alone counts as much as a weighted one.
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        await T12aFinishedOwnAsync(client, (hold, [(12, null)]));
        Assert.IsFalse((await CX42aRecordsAsync(client)).StartingLineOnly);

        // Dalia's workouts never moved Rami's answer.
        Assert.IsFalse((await CX42aRecordsAsync(rami.Client)).StartingLineOnly);
    }

    [TestMethod]
    public async Task CX42aACoachsClientsFirstProgramWorkoutIsTheirStartingLineAndAnotherSpaceNeverCounts()
    {
        var today = R61aStartAtMidday();

        // Another coaching space, where another client already finished a workout.
        using var otherCoach = CreateClient();
        var otherTenant = await RegisterCoachAsync(otherCoach, "cx42a-other-coach@example.test", "Coach", "Elsewhere");
        using var rana = CreateClient();
        var ranaId = await InviteAndAcceptAsync(otherCoach, rana, "cx42a-other-rana@example.test", true);
        SetTenant(rana, otherTenant);
        var otherResources = await CreateTrainingResourcesAsync(otherCoach, ranaId, 4, 3, today);
        await AssignAsync(otherCoach, ranaId, otherResources, today);
        await T12aProgramSetAsync(rana, 5, 150m);
        Assert.IsTrue((await CX42aRecordsAsync(rana)).StartingLineOnly, "Rana's first program workout.");

        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "cx42a-coached-coach@example.test", "Coach", "Strength");
        using var maya = CreateClient();
        var mayaId = await InviteAndAcceptAsync(coach, maya, "cx42a-coached-maya@example.test", true);
        SetTenant(maya, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, mayaId, 4, 3, today);
        await AssignAsync(coach, mayaId, resources, today);
        Assert.IsFalse((await CX42aRecordsAsync(maya)).StartingLineOnly, "No workout yet.");

        // Rana's finished workout is made to carry Maya's profile and squat, a state no route makes (triggers off), so
        // only the tenant filter keeps it out: read across spaces, Maya would have two workouts behind her list.
        await CX04RanasSquatAsync(otherTenant, (resources.Exercise.Id, mayaId));
        await T12aProgramSetAsync(maya, 10, 100m);
        var own = await CX42aRecordsAsync(maya);
        var staff = await CX42aCoachRecordsAsync(coach, mayaId);
        await CX04RanasSquatAsync(otherTenant, (otherResources.Exercise.Id, ranaId));
        Assert.IsTrue(own.StartingLineOnly, "Maya's first program workout is her starting line.");
        Assert.IsTrue(staff.StartingLineOnly, "Her coach reads the same.");
        CollectionAssert.AreEqual(own.Items.ToArray(), staff.Items.ToArray(), "The client and the coach read one list.");
        Assert.AreEqual(
            $"StrongestSet 10x100 Kilogram 133.333 {N9a1Day(today)}",
            T12aList(own.Items, resources.Exercise.Id));

        // The next week's workout makes two.
        RequiredTestClock.Advance(TimeSpan.FromDays(7));
        await T12aProgramSetAsync(maya, 12, 100m);
        Assert.IsFalse((await CX42aRecordsAsync(maya)).StartingLineOnly);
        Assert.IsFalse((await CX42aCoachRecordsAsync(coach, mayaId)).StartingLineOnly);
        Assert.IsTrue((await CX42aRecordsAsync(rana)).StartingLineOnly, "Rana's answer never moved.");
    }

    // ---------- helpers ----------

    private static Task<ClientPersonalRecordsResult> CX42aRecordsAsync(HttpClient client, bool all = false) =>
        ReadSliceAsync<ClientPersonalRecordsResult>(client, $"/api/training/me/personal-records{(all ? "?all=true" : string.Empty)}");

    private static Task<ClientPersonalRecordsResult> CX42aCoachRecordsAsync(HttpClient coach, Guid clientId) =>
        ReadSliceAsync<ClientPersonalRecordsResult>(coach, $"/api/training/clients/{clientId}/personal-records");
}
