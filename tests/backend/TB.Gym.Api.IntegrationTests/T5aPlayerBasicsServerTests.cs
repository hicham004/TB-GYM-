using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T5a, the player's basics on the server: on a workout of one's own a set ticked done with
/// neither reps nor a weight is refused with one sentence and nothing stored (TRN-033), while a program's tick with
/// nothing typed, a mobility set, is still taken. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T5aNothingTyped = "Type your reps or a weight before logging this set.";

    /// <summary>
    /// TRN-033 (T5a): through the set route both kinds of workout share, an empty tick on a workout of one's own answers
    /// 400 set with the sentence and changes nothing, also with an effort or a note alone; reps alone, a weight alone (0
    /// is typed) and an untick are taken; a program's empty tick is saved as done; another trainee's set stays missing
    /// and a finished workout answers workout_immutable first.
    /// </summary>
    [TestMethod]
    public async Task T5aAnEmptyTickIsRefusedOnAWorkoutOfOnesOwnAndTakenOnAProgramsWorkout()
    {
        using var shapes = await N9b2DBothShapesAsync("t5a-tick");
        var client = shapes.Trainee.Client;
        var own = shapes.Own;
        var id = own.WorkoutExecutionId;
        var (first, second) = (own.Exercises[0].Sets[0].PerformanceId, own.Exercises[0].Sets[1].PerformanceId);
        var hold = own.Exercises[1].Sets[0].PerformanceId;
        var empty = await T5aSetAsync(first);
        Assert.AreEqual(((int?)null, (decimal?)null, (string?)null, (decimal?)null, false, (string?)null), empty);

        foreach (var (which, rpe, note) in new (string, decimal?, string?)[]
        {
            ("nothing typed", null, null),
            ("an effort alone", 8m, null),
            ("a note alone", null, "Felt quick"),
        })
        {
            var refused = await N9b2ALogAsync(client, id, first, null, null, rpe, own.Version, note);
            Assert.AreEqual(T5aNothingTyped, (await B7bErrorsAsync(refused))["set"].Single(), which);
            Assert.AreEqual(empty, await T5aSetAsync(first), which);
        }

        var unchanged = await N9b2ACarryOnAsync(client);
        Assert.AreEqual((own.Version, N9b2ALine(own)), (unchanged.Version, N9b2ALine(unchanged)));

        // An untick with nothing typed, reps alone and a weight alone of 0 are each taken.
        await RefreshCsrfAsync(client);
        var untick = await N9b2AOkAsync<WorkoutSetSaveView>(client.PutAsJsonAsync($"{N9b2AWorkoutsUrl}/{id}/sets/{first}", new
        {
            repetitions = (int?)null,
            load = (decimal?)null,
            loadUnit = (string?)null,
            rpe = (decimal?)null,
            rir = (decimal?)null,
            isCompleted = false,
            clientNote = (string?)null,
            version = own.Version,
        }));
        Assert.IsFalse(untick.IsCompleted);
        var reps = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, id, first, 8, null, null, untick.ExecutionVersion));
        Assert.AreEqual(((int?)8, (decimal?)null, true), (reps.ActualRepetitions, reps.ActualLoad, reps.IsCompleted));
        var weight = await N9b2AOkAsync<WorkoutSetSaveView>(N9b2ALogAsync(client, id, second, null, 0m, null, reps.ExecutionVersion));
        Assert.AreEqual(
            ((int?)null, (decimal?)0m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, true),
            (weight.ActualRepetitions, weight.ActualLoad, weight.ActualLoadUnit, weight.IsCompleted));
        Assert.AreEqual(((int?)null, (decimal?)0m, (string?)"Kilogram", (decimal?)null, true, (string?)null), await T5aSetAsync(second));

        // A program's set ticked with nothing typed is saved as done.
        var programVersion = (await N9b2ATodayAsync(client)).Workouts
            .Single(workout => workout.WorkoutExecutionId == shapes.ProgramWorkoutId).ExecutionVersion!.Value;
        var mobility = await N9b2AOkAsync<WorkoutSetSaveView>(
            N9b2ALogAsync(client, shapes.ProgramWorkoutId, shapes.ProgramSetId, null, null, null, programVersion));
        Assert.AreEqual(((int?)null, (decimal?)null, true), (mobility.ActualRepetitions, mobility.ActualLoad, mobility.IsCompleted));
        Assert.AreEqual(
            ((int?)null, (decimal?)null, (string?)null, (decimal?)null, true, (string?)null),
            await T5aSetAsync(shapes.ProgramSetId));

        // Another trainee of the house finds the set missing, not refused.
        using var karim = await N9a1TraineeAsync(
            shapes.House.TenantId, "t5a-tick-karim@example.test", "Karim", "Nassar", address: "203.0.113.192");
        await AssertStatusAsync(
            await N9b2ALogAsync(karim.Client, id, hold, null, null, null, weight.ExecutionVersion),
            HttpStatusCode.NotFound);

        // Once finished, an empty tick is completed history first.
        await AssertStatusAsync(await N9b2AFinishAsync(client, id, weight.ExecutionVersion), HttpStatusCode.OK);
        Assert.AreEqual(
            ("workout_immutable", "Completed workout history is immutable."),
            await A7ConflictAsync(await N9b2ALogAsync(client, id, hold, null, null, null, weight.ExecutionVersion)));
    }

    /// <summary>What a set holds of its actuals and its tick, read past the API.</summary>
    private async Task<(int? Reps, decimal? Load, string? Unit, decimal? Rpe, bool IsCompleted, string? Note)> T5aSetAsync(Guid setId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT "ActualRepetitions", "ActualLoad", "ActualLoadUnit", "ActualRpe", "IsCompleted", "ClientNote"
            FROM training."WorkoutSetPerformances" WHERE "Id" = @id
            """;
        command.Parameters.AddWithValue("id", setId);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), $"No set {setId}.");
        return (
            await reader.IsDBNullAsync(0) ? null : reader.GetInt32(0),
            await reader.IsDBNullAsync(1) ? null : reader.GetDecimal(1),
            await reader.IsDBNullAsync(2) ? null : reader.GetString(2),
            await reader.IsDBNullAsync(3) ? null : reader.GetDecimal(3),
            reader.GetBoolean(4),
            await reader.IsDBNullAsync(5) ? null : reader.GetString(5));
    }
}
