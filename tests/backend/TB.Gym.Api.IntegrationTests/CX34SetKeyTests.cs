using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX34a (TRN-058, ADR 0050, the lead's calls L385 to L390) through its routes against PostgreSQL:
/// the set's write in every coaching space, and Add set and Remove set of a workout of one's own, take an idempotency key.
/// The same command sent again under it writes nothing and is answered as the workout reads now, whatever version it
/// carries, before Training's 403, a closed plan's 409 and a finished workout's; another command under it is refused with
/// nothing of the first shown; a refusal keeps no key; a write with no key is served as before. Every name, address and
/// figure here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX34KeyReused = "This idempotency key was already used for another set.";

    private const string CX34KeysSql =
        """SELECT count(*) FROM training."WorkoutSetCommands" WHERE "WorkoutExecutionId" = @id""";

    private const string CX34WorkoutVersionSql =
        """SELECT xmin::text::bigint FROM training."WorkoutExecutions" WHERE "Id" = @id""";

    private const string CX34SetVersionSql =
        """SELECT xmin::text::bigint FROM training."WorkoutSetPerformances" WHERE "Id" = @id""";

    // ---------- a trainee's keyed write ----------

    [TestMethod]
    public async Task CX34aATraineesKeyedWriteIsWrittenOnceAndAnsweredAgainAtAnyVersion()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-once", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx34a-once-lina@example.test", "Lina", "Saad", address: "203.0.113.244");
        var client = lina.Client;
        var workout = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [null, null, null]));
        var id = workout.WorkoutExecutionId;
        var sets = workout.Exercises.Single().Sets.Select(item => item.PerformanceId).ToArray();
        var key = Guid.NewGuid();

        // The keyed write: 200, the set as saved, and its key kept.
        var first = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[0], workout.Version, key, 5, 100m));
        Assert.AreEqual((sets[0], (int?)5, (decimal?)100m), (first.SetPerformanceId, first.ActualRepetitions, first.ActualLoad));
        Assert.AreEqual(1L, await N9c1CountAsync(CX34KeysSql, id));
        var version = await N9c1CountAsync(CX34WorkoutVersionSql, id);
        var setVersion = await N9c1CountAsync(CX34SetVersionSql, sets[0]);
        Assert.AreEqual((long)first.ExecutionVersion, version);

        // Sent again on the version it was first sent with, and on the one it moved to: the same set, the version now,
        // nothing written (the workout's and the set's versions stand, one key kept), and no estimate on Free (D10).
        foreach (var sentOn in new[] { workout.Version, first.ExecutionVersion })
        {
            var again = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[0], sentOn, key, 5, 100.00m));
            Assert.AreEqual(first, again, $"sent on {sentOn}");
            Assert.IsNull(again.EstimatedMax);
            Assert.AreEqual(
                (version, setVersion, 1L),
                (await N9c1CountAsync(CX34WorkoutVersionSql, id), await N9c1CountAsync(CX34SetVersionSql, sets[0]), await N9c1CountAsync(CX34KeysSql, id)));
        }

        // The key with another rep count, or for another set: another command, refused with the sentence alone.
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(await CX34WriteAsync(client, id, sets[0], first.ExecutionVersion, key, 6, 100m)));
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(await CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, key, 5, 100m)));

        // An all-zero key is refused before anything is read.
        Assert.AreEqual(
            "A non-empty idempotency key is required.",
            await A7FieldErrorAsync(await CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, Guid.Empty), "idempotencyKey"));
        Assert.AreEqual(
            "A non-empty idempotency key is required.",
            await A7FieldErrorAsync(await CX34WriteAsync(client, Guid.NewGuid(), Guid.NewGuid(), 0, Guid.Empty), "idempotencyKey"));

        // RIR 2 and then RPE 8 under one key are one write: the second is a replay.
        var effortKey = Guid.NewGuid();
        var rir = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, effortKey, 5, 102.5m, rir: 2m));
        var rpe = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, effortKey, 5, 102.5m, rpe: 8m));
        Assert.AreEqual(rir, rpe);
        Assert.AreEqual(((decimal?)8m, 2L), (rpe.ActualRpe, await N9c1CountAsync(CX34KeysSql, id)));

        // With no key, as before: written, nothing kept, and a second send on the old version refused as a changed workout.
        var unkeyed = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[2], rpe.ExecutionVersion, null, 3, 105m));
        Assert.AreEqual((sets[2], 2L), (unkeyed.SetPerformanceId, await N9c1CountAsync(CX34KeysSql, id)));
        Assert.AreEqual(
            ("concurrency_conflict", "Training data was changed by another request."),
            await A7ConflictAsync(await CX34WriteAsync(client, id, sets[2], rpe.ExecutionVersion, null, 3, 105m)));

        // Finished, a replay still answers; a new keyed write is refused as finished history and keeps no key.
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, unkeyed.ExecutionVersion));
        var afterFinish = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(client, id, sets[0], workout.Version, key, 5, 100m));
        Assert.AreEqual(CX34Set(first with { ExecutionVersion = finished.Version }), CX34Set(afterFinish));
        Assert.AreEqual("workout_immutable", (await A7ConflictAsync(await CX34WriteAsync(client, id, sets[2], finished.Version, Guid.NewGuid(), 4, 105m))).Code);
        Assert.AreEqual(2L, await N9c1CountAsync(CX34KeysSql, id));

        // Removed from the record (T9b), every write answers as for a missing workout, a replay too.
        await AssertStatusAsync(await T9bRemoveAsync(client, id, finished.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await CX34WriteAsync(client, id, sets[0], workout.Version, key, 5, 100m), HttpStatusCode.NotFound);
    }

    // ---------- a program's workout in the house, its plan stopped ----------

    [TestMethod]
    public async Task CX34aAHouseProgramsKeyedWriteReplaysPastAClosedPlanAndAFinishWhileNewWritesAreRefusedAndKeepNoKey()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx34a-plan");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx34a-plan-talia@example.test", "Talia", "Wexford", address: "203.0.113.245");
        var plan = (await N9c1AskAndBookAsync(space, talia)).Outcome!.EnrollmentId!.Value;
        var squat = await CreateExerciseAsync(owner, "CX34 Back Squat", [], []);
        var block = await PublishProgramAsync(
            owner, N9c3SProgram("CX34 Plan Block", squat.Id, [[0, 2]], N9c3SDirectSet(1), N9c3SDirectSet(2), N9c3SDirectSet(3)));
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var (workout, day) = await A3StartTodayAsync(talia.Client);
        var sets = day.Exercises.Single().Sets.Select(item => item.PerformanceId!.Value).ToArray();
        var key = Guid.NewGuid();

        // Pro reads the estimate, on the first answer and on its replay alike.
        var first = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(talia.Client, workout.Id, sets[0], workout.Version, key, 5, 40m, rpe: 8m));
        var again = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(talia.Client, workout.Id, sets[0], workout.Version, key, 5, 40m, rpe: 8m));
        Assert.AreEqual(first, again);
        Assert.AreEqual(first.RecordKind == WorkoutRecordKind.StrongestSet, first.EstimatedMax is not null, "A PR's estimate reaches Pro.");

        // A program's workout takes no added set, and the refusal keeps no key.
        Assert.AreEqual(
            OwnWorkoutConflictException.NotOwnCode,
            (await A7ConflictAsync(await CX34AddSetAsync(talia.Client, workout.Id, day.Exercises.Single().PerformanceId!.Value, first.ExecutionVersion, Guid.NewGuid()))).Code);
        Assert.AreEqual(1L, await N9c1CountAsync(CX34KeysSql, workout.Id));

        // Day 1, the plan paused: the workout is finish-only (TRN-040). The earlier write replays; a new one is refused and
        // keeps no key, so the same key, once the plan resumes, writes.
        N9b1FSetHouseDay(today.AddDays(1));
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "pause");
        Assert.AreEqual(
            CX34Set(first),
            CX34Set(await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(talia.Client, workout.Id, sets[0], workout.Version, key, 5, 40m, rpe: 8m))));
        var later = Guid.NewGuid();
        Assert.AreEqual(
            (HouseProgramCodes.PlanClosed, N9c3SClosedMessage),
            await A7ConflictAsync(await CX34WriteAsync(talia.Client, workout.Id, sets[1], first.ExecutionVersion, later, 5, 42.5m)));
        Assert.AreEqual(1L, await N9c1CountAsync(CX34KeysSql, workout.Id));
        await N9c3SStatusAsync(owner, talia.ProfileId, plan, "resume");
        var resumed = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(talia.Client, workout.Id, sets[1], first.ExecutionVersion, later, 5, 42.5m));
        Assert.AreEqual((sets[1], 2L), (resumed.SetPerformanceId, await N9c1CountAsync(CX34KeysSql, workout.Id)));

        // Finished: both replay with the version now; a new keyed write is finished history.
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(talia.Client, workout.Id, resumed.ExecutionVersion));
        var replayed = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(talia.Client, workout.Id, sets[1], workout.Version, later, 5, 42.5m));
        Assert.AreEqual((sets[1], finished.Version), (replayed.SetPerformanceId, replayed.ExecutionVersion));
        Assert.AreEqual(
            "workout_immutable",
            (await A7ConflictAsync(await CX34WriteAsync(talia.Client, workout.Id, sets[2], finished.Version, Guid.NewGuid(), 5, 45m))).Code);
        Assert.AreEqual(2L, await N9c1CountAsync(CX34KeysSql, workout.Id));
    }

    // ---------- who may send a key ----------

    [TestMethod]
    public async Task CX34aAnotherPersonsKeyIsRefusedWithNothingOfTheirsAndOnlyTheTraineeWritesTheirOwnSets()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-who", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx34a-who-lina@example.test", "Lina", "Saad", address: "203.0.113.246");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx34a-who-jad@example.test", "Jad", "Saliba", address: "203.0.113.247");
        var linas = await N9b2ABuildAsync(lina.Client, new N9b2ALift(library.Squat.Id, [null, null]));
        var linasSets = linas.Exercises.Single().Sets.Select(item => item.PerformanceId).ToArray();
        var jads = await N9b2ABuildAsync(jad.Client, new N9b2ALift(library.Squat.Id, [null]));
        var jadsSet = jads.Exercises.Single().Sets.Single().PerformanceId;
        var key = Guid.NewGuid();
        var first = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(lina.Client, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m));

        // Jad sends Lina's key to his own workout: refused with the code and the sentence, nothing of her set or workout.
        var refused = await CX34WriteAsync(jad.Client, jads.WorkoutExecutionId, jadsSet, jads.Version, key, 7, 61.25m);
        var body = await refused.Content.ReadAsStringAsync();
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(refused));
        foreach (var hers in new[] { linas.WorkoutExecutionId.ToString(), linasSets[0].ToString(), "61.25" })
        {
            Assert.DoesNotContain(hers, body);
        }

        Assert.AreEqual(0L, await N9c1CountAsync(CX34KeysSql, jads.WorkoutExecutionId));

        // Lina's workout is missing to Jad, keyed or not; signed out is 401; the house's staff are not its client.
        await AssertStatusAsync(await CX34WriteAsync(jad.Client, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m), HttpStatusCode.NotFound);
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await AssertStatusAsync(await CX34WriteAsync(stranger, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await CX34WriteAsync(house.Owner, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX34AddSetAsync(house.Coach!, linas.WorkoutExecutionId, linas.Exercises.Single().PerformanceId, linas.Version, Guid.NewGuid()), HttpStatusCode.Forbidden);

        // A coach's client naming the house is refused at its door; Lina naming the house, a workout of that space is
        // missing.
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx34a-who-zeina@example.test", "Zeina Aoun", "CX34a Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx34a-who-karim@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 4, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        var (karims, karimsDay) = await A3StartTodayAsync(karim);
        var karimsSet = karimsDay.Exercises.Single().Sets.Single().PerformanceId!.Value;
        await AssertStatusAsync(await CX34WriteAsync(lina.Client, karims.Id, karimsSet, karims.Version, Guid.NewGuid(), 5, 80m), HttpStatusCode.NotFound);
        SetTenant(karim, house.TenantId);
        await AssertStatusAsync(await CX34WriteAsync(karim, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m), HttpStatusCode.Forbidden);

        // Blocked, Training is closed: the earlier write replays; a new keyed write is refused and keeps no key.
        await N9c1RelationshipAsync(house.Owner, lina.ProfileId, "block");
        Assert.AreEqual(first, await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(lina.Client, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m)));
        var closedKey = Guid.NewGuid();
        await AssertStatusAsync(
            await CX34WriteAsync(lina.Client, linas.WorkoutExecutionId, linasSets[1], first.ExecutionVersion, closedKey, 5, 60m),
            HttpStatusCode.Forbidden);
        await AssertStatusAsync(
            await CX34AddSetAsync(lina.Client, linas.WorkoutExecutionId, linas.Exercises.Single().PerformanceId, first.ExecutionVersion, Guid.NewGuid()),
            HttpStatusCode.Forbidden);
        Assert.AreEqual(1L, await N9c1CountAsync(CX34KeysSql, linas.WorkoutExecutionId));
        await N9c1RelationshipAsync(house.Owner, lina.ProfileId, "unblock");
        await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(lina.Client, linas.WorkoutExecutionId, linasSets[1], first.ExecutionVersion, closedKey, 5, 60m));

        // Discarded, the workout is missing to every write, a replay too.
        var current = await N9b2ACarryOnAsync(lina.Client);
        await AssertStatusAsync(await T9aDiscardAsync(lina.Client, current.WorkoutExecutionId, current.Version), HttpStatusCode.NoContent);
        await AssertStatusAsync(await CX34WriteAsync(lina.Client, linas.WorkoutExecutionId, linasSets[0], linas.Version, key, 7, 61.25m), HttpStatusCode.NotFound);
        Assert.AreEqual(2L, await N9c1CountAsync(CX34KeysSql, linas.WorkoutExecutionId), "A discarded workout keeps its keys.");
    }

    // ---------- every coaching space ----------

    [TestMethod]
    public async Task CX34aACoachsClientAndATraineeMaxCoachesKeyTheirSetsOneKeyASpace()
    {
        var today = N9b1FStartAtMidday();
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx34a-spaces-zeina@example.test", "Zeina Aoun", "CX34a Spaces Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx34a-spaces-karim@example.test", true);
        using var rania = CreateClient();
        var raniaId = await InviteAndAcceptAsync(coach, rania, "cx34a-spaces-rania@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 4, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        await AssignAsync(
            coach,
            raniaId,
            resources with
            {
                Enrollment = await CreateTrainingEnrollmentAsync(coach, raniaId, today, 4),
                Max = await RecordWorkingMaxAsync(coach, raniaId, resources.Exercise.Id, 90m),
            },
            today);
        var (karims, karimsDay) = await A3StartTodayAsync(karim);
        var karimsSet = karimsDay.Exercises.Single().Sets.Single().PerformanceId!.Value;
        var (ranias, raniasDay) = await A3StartTodayAsync(rania);
        var raniasSet = raniasDay.Exercises.Single().Sets.Single().PerformanceId!.Value;
        var key = Guid.NewGuid();

        // A coach's client keys a ✓ in their coach's space; its replay answers alike; another client of the coach is refused.
        var first = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(karim, karims.Id, karimsSet, karims.Version, key, 5, 77.5m, rpe: 8m));
        Assert.AreEqual(first, await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(karim, karims.Id, karimsSet, karims.Version, key, 5, 77.5m, rpe: 8m)));
        Assert.AreEqual(
            ("idempotency_conflict", CX34KeyReused),
            await A7ConflictAsync(await CX34WriteAsync(rania, ranias.Id, raniasSet, ranias.Version, key, 5, 77.5m, rpe: 8m)));
        Assert.AreEqual((1L, 0L), (await N9c1CountAsync(CX34KeysSql, karims.Id), await N9c1CountAsync(CX34KeysSql, ranias.Id)));

        // A trainee Max coaches, on their coach's program in the house: the same key is another key in another space.
        using var max = await N9c5MaxSpaceAsync("cx34a-spaces");
        var house = max.House;
        using var mira = await N9a1TraineeAsync(house.TenantId, "cx34a-spaces-mira@example.test", "Mira", "Fares", address: "203.0.113.248");
        var booked = await N9c5OnMaxAsync(max, mira);
        var alternative = await CreateExerciseAsync(house.Coach!, "CX34 Max alternative", [], []);
        var lift = await CreateExerciseAsync(house.Coach!, "CX34 Max squat", [alternative.Id], []);
        await AssignAsync(
            house.Coach!,
            mira.ProfileId,
            new TrainingResources(
                new CoverageEnrollment(booked.Outcome!.EnrollmentId!.Value, today.AddDays(28), 0),
                null,
                alternative,
                lift,
                await RecordWorkingMaxAsync(house.Coach!, mira.ProfileId, lift.Id, 100m),
                await CreateTemplateWithWeeksAsync(house.Coach!, lift.Id, alternative.Id, 1)),
            today);
        var (miras, mirasDay) = await A3StartTodayAsync(mira.Client);
        var mirasSet = mirasDay.Exercises.Single().Sets.Single().PerformanceId!.Value;
        var hers = await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(mira.Client, miras.Id, mirasSet, miras.Version, key, 5, 80m, rpe: 8m));
        Assert.AreEqual(hers, await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(mira.Client, miras.Id, mirasSet, miras.Version, key, 5, 80m, rpe: 8m)));
        Assert.AreEqual((1L, 1L), (await N9c1CountAsync(CX34KeysSql, karims.Id), await N9c1CountAsync(CX34KeysSql, miras.Id)));

        // Released (ADR 0027), Karim is refused at the workspace's door, his replay too.
        await ReleaseAsync(coach, karimId, "Moved away");
        await AssertStatusAsync(await CX34WriteAsync(karim, karims.Id, karimsSet, karims.Version, key, 5, 77.5m, rpe: 8m), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await CX34WriteAsync(karim, karims.Id, karimsSet, first.ExecutionVersion, Guid.NewGuid(), 6, 77.5m), HttpStatusCode.Forbidden);
    }

    // ---------- Add set and Remove set ----------

    [TestMethod]
    public async Task CX34aAKeyedAddNamesItsSetAndAddsItOnceAndAKeyedRemovalRemovesOnce()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-sets", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var sami = await N9a1TraineeAsync(house.TenantId, "cx34a-sets-sami@example.test", "Sami", "Aziz", address: "203.0.113.249");
        var client = sami.Client;
        var workout = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 100m)]));
        var id = workout.WorkoutExecutionId;
        var exercise = workout.Exercises.Single().PerformanceId;
        var addKey = Guid.NewGuid();

        // Added under a key: the answer names the new set, the last; its replay names it again and adds none.
        var added = await N9b2AOkAsync<OwnWorkoutView>(CX34AddSetAsync(client, id, exercise, workout.Version, addKey));
        var newSet = added.Exercises.Single().Sets[^1].PerformanceId;
        Assert.AreEqual((newSet, 2), (added.AddedSetPerformanceId, added.Exercises.Single().Sets.Count));
        var replayed = await N9b2AOkAsync<OwnWorkoutView>(CX34AddSetAsync(client, id, exercise, workout.Version, addKey));
        Assert.AreEqual((newSet, added.Version, 2L), (replayed.AddedSetPerformanceId, replayed.Version, (await N9b2ARowsAsync(id)).Sets));
        Assert.AreEqual(N9b2ALine(added), N9b2ALine(replayed));
        Assert.IsNull((await N9b2ACarryOnAsync(client)).AddedSetPerformanceId, "A read names no added set.");

        // Removed under a key: the set goes once; its replay answers and the set before it stays.
        var removeKey = Guid.NewGuid();
        var removed = await N9b2AOkAsync<OwnWorkoutView>(CX34RemoveSetAsync(client, id, newSet, added.Version, removeKey));
        Assert.AreEqual((1, (Guid?)null), (removed.Exercises.Single().Sets.Count, removed.AddedSetPerformanceId));
        var removedAgain = await N9b2AOkAsync<OwnWorkoutView>(CX34RemoveSetAsync(client, id, newSet, added.Version, removeKey));
        Assert.AreEqual((removed.Version, 1L), (removedAgain.Version, (await N9b2ARowsAsync(id)).Sets));
        Assert.AreEqual(N9b2ALine(removed), N9b2ALine(removedAgain));

        // The add's replay still names the set it made, though it is gone now; and adds nothing.
        var afterRemoval = await N9b2AOkAsync<OwnWorkoutView>(CX34AddSetAsync(client, id, exercise, workout.Version, addKey));
        Assert.AreEqual((newSet, removed.Version, 1), (afterRemoval.AddedSetPerformanceId, afterRemoval.Version, afterRemoval.Exercises.Single().Sets.Count));

        // The add key spent on a removal, or the removal's on an add: other commands.
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(await CX34RemoveSetAsync(client, id, workout.Exercises.Single().Sets[0].PerformanceId, removed.Version, addKey)));
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(await CX34AddSetAsync(client, id, exercise, removed.Version, removeKey)));

        // With no key, an add names its set too and keeps nothing; at twenty sets a keyed add is refused and keeps no key.
        var version = removed.Version;
        for (var count = 2; count <= 20; count++)
        {
            var plain = await N9b2AOkAsync<OwnWorkoutView>(CX34AddSetAsync(client, id, exercise, version, null));
            Assert.AreEqual(plain.Exercises.Single().Sets[^1].PerformanceId, plain.AddedSetPerformanceId);
            version = plain.Version;
        }

        Assert.AreEqual(2L, await N9c1CountAsync(CX34KeysSql, id));
        var limitKey = Guid.NewGuid();
        Assert.AreEqual("own_workout_limit", (await A7ConflictAsync(await CX34AddSetAsync(client, id, exercise, version, limitKey))).Code);
        Assert.AreEqual(2L, await N9c1CountAsync(CX34KeysSql, id));

        // An all-zero key is refused for both, before anything is read.
        Assert.AreEqual("A non-empty idempotency key is required.", await A7FieldErrorAsync(await CX34AddSetAsync(client, id, exercise, version, Guid.Empty), "idempotencyKey"));
        Assert.AreEqual("A non-empty idempotency key is required.", await A7FieldErrorAsync(await CX34RemoveSetAsync(client, id, newSet, version, Guid.Empty), "idempotencyKey"));

        // The last set taken away with the limit's key, which no refusal kept: written.
        var last = (await N9b2ACarryOnAsync(client)).Exercises.Single().Sets[^1].PerformanceId;
        var freed = await N9b2AOkAsync<OwnWorkoutView>(CX34RemoveSetAsync(client, id, last, version, limitKey));
        Assert.AreEqual((19, 3L), (freed.Exercises.Single().Sets.Count, await N9c1CountAsync(CX34KeysSql, id)));

        // Finished: a replay answers as the workout reads now; a new keyed add is finished history.
        var finished = await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, id, freed.Version));
        var late = await N9b2AOkAsync<OwnWorkoutView>(CX34AddSetAsync(client, id, exercise, workout.Version, addKey));
        Assert.AreEqual((WorkoutExecutionStatus.Completed, finished.Version, newSet), (late.Status, late.Version, late.AddedSetPerformanceId));
        Assert.AreEqual("workout_immutable", (await A7ConflictAsync(await CX34AddSetAsync(client, id, exercise, finished.Version, Guid.NewGuid()))).Code);
    }

    // ---------- at once ----------

    [TestMethod]
    public async Task CX34aKeyedCommandsAtOnceWaitOnTheWorkoutAndLeaveOneWrite()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-race", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx34a-race-nour@example.test", "Nour", "Fares", address: "203.0.113.250");
        var client = nour.Client;
        var workout = await N9b2ABuildAsync(client, new N9b2ALift(library.Squat.Id, [null, null, null, null]));
        var id = workout.WorkoutExecutionId;
        var exercise = workout.Exercises.Single().PerformanceId;
        var sets = workout.Exercises.Single().Sets.Select(item => item.PerformanceId).ToArray();

        // One key, one command, twice at once: the second waits on the workout's lock, then answers the first's set.
        var key = Guid.NewGuid();
        var (one, two) = await CX34AtOnceAsync(
            () => CX34WriteAsync(client, id, sets[0], workout.Version, key, 5, 100m),
            () => CX34WriteAsync(client, id, sets[0], workout.Version, key, 5, 100m));
        var first = await N9b2AOkAsync<WorkoutSetSaveView>(Task.FromResult(one));
        Assert.AreEqual(first, await N9b2AOkAsync<WorkoutSetSaveView>(Task.FromResult(two)));
        Assert.AreEqual(((long)first.ExecutionVersion, 1L), (await N9c1CountAsync(CX34WorkoutVersionSql, id), await N9c1CountAsync(CX34KeysSql, id)));

        // One key, two commands at once: one is written, the other is another command.
        var split = Guid.NewGuid();
        var (written, other) = await CX34AtOnceAsync(
            () => CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, split, 5, 100m),
            () => CX34WriteAsync(client, id, sets[1], first.ExecutionVersion, split, 6, 100m));
        var second = await N9b2AOkAsync<WorkoutSetSaveView>(Task.FromResult(written));
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(other));
        Assert.AreEqual(((int?)5, 2L), (second.ActualRepetitions, await N9c1CountAsync(CX34KeysSql, id)));

        // Two adds at once under one key add one set.
        var addKey = Guid.NewGuid();
        var (addOne, addTwo) = await CX34AtOnceAsync(
            () => CX34AddSetAsync(client, id, exercise, second.ExecutionVersion, addKey),
            () => CX34AddSetAsync(client, id, exercise, second.ExecutionVersion, addKey));
        var added = await N9b2AOkAsync<OwnWorkoutView>(Task.FromResult(addOne));
        Assert.AreEqual(added.AddedSetPerformanceId, (await N9b2AOkAsync<OwnWorkoutView>(Task.FromResult(addTwo))).AddedSetPerformanceId);
        Assert.AreEqual((5L, 3L), ((await N9b2ARowsAsync(id)).Sets, await N9c1CountAsync(CX34KeysSql, id)));

        // Two keys at once on one workout from one version: one is written, the other finds the workout changed and keeps
        // no key.
        var (won, lost) = await CX34AtOnceAsync(
            () => CX34WriteAsync(client, id, sets[2], added.Version, Guid.NewGuid(), 5, 100m),
            () => CX34WriteAsync(client, id, sets[3], added.Version, Guid.NewGuid(), 5, 100m));
        await AssertStatusAsync(won, HttpStatusCode.OK);
        Assert.AreEqual("concurrency_conflict", (await A7ConflictAsync(lost)).Code);
        Assert.AreEqual(4L, await N9c1CountAsync(CX34KeysSql, id));
    }

    [TestMethod]
    public async Task CX34aOneKeySentAtOnceToTwoWorkoutsOfOneTraineeIsSpentOnOne()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx34a-two");
        var owner = space.House.Owner;
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx34a-two-talia@example.test", "Talia", "Wexford", address: "203.0.113.251");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(owner, "CX34 Two Squat", [], []);
        var block = await PublishProgramAsync(owner, N9c3SProgram("CX34 Two Block", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        await N9c3SStartedAsync(talia.Client, await N9c3SListedAsync(talia.Client, (await N9c3SOfferAsync(owner, block.TemplateId)).ListingId));
        var (program, day) = await A3StartTodayAsync(talia.Client);
        var programSet = day.Exercises.Single().Sets.Single().PerformanceId!.Value;
        var own = await N9b2ABuildAsync(talia.Client, new N9b2ALift(space.House.Exercise!.Id, [null]));
        var ownSet = own.Exercises.Single().Sets.Single().PerformanceId;

        // Both pass their own workout's lock and find the key unspent; the key's index takes one.
        var key = Guid.NewGuid();
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("training.\"WorkoutSetCommands\"", 2);
        HttpResponseMessage[] sent;
        try
        {
            sent = await Task.WhenAll(
                CX34WriteAsync(talia.Client, program.Id, programSet, program.Version, key, 5, 40m),
                CX34WriteAsync(talia.Client, own.WorkoutExecutionId, ownSet, own.Version, key, 5, 40m));
            Assert.AreEqual(2, RequiredInsertBarrier.Arrived, "The two writes never raced.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        Assert.AreEqual(1, sent.Count(item => item.StatusCode == HttpStatusCode.OK));
        Assert.AreEqual(("idempotency_conflict", CX34KeyReused), await A7ConflictAsync(sent.Single(item => item.StatusCode != HttpStatusCode.OK)));
        Assert.AreEqual(
            1L,
            await N9c1CountAsync(CX34KeysSql, program.Id) + await N9c1CountAsync(CX34KeysSql, own.WorkoutExecutionId));
    }

    // ---------- helpers ----------

    /// <summary>A saved set's own facts on one line, its record left out: "{set} 5x100 Kilogram @8 done v{version}".</summary>
    private static string CX34Set(WorkoutSetSaveView saved) =>
        string.Create(
            System.Globalization.CultureInfo.InvariantCulture,
            $"{saved.SetPerformanceId} {saved.ActualRepetitions}x{saved.ActualLoad:0.###} {saved.ActualLoadUnit} @{saved.ActualRpe:0.#} " +
            $"{(saved.IsCompleted ? "done" : "open")} v{saved.ExecutionVersion}");

    /// <summary>A set's write through the route every coaching space shares, in kilograms, ticked done, under a key or none.</summary>
    private static async Task<HttpResponseMessage> CX34WriteAsync(
        HttpClient client,
        Guid workoutId,
        Guid setId,
        uint version,
        Guid? idempotencyKey,
        int repetitions = 5,
        decimal? load = 80m,
        decimal? rpe = null,
        decimal? rir = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PutAsJsonAsync($"/api/training/me/workouts/{workoutId}/sets/{setId}", new
        {
            repetitions,
            load,
            loadUnit = load is null ? null : "Kilogram",
            rpe,
            rir,
            isCompleted = true,
            clientNote = (string?)null,
            version,
            idempotencyKey,
        });
    }

    private static async Task<HttpResponseMessage> CX34AddSetAsync(
        HttpClient client,
        Guid workoutId,
        Guid exercisePerformanceId,
        uint version,
        Guid? idempotencyKey)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync(
            $"{N9b2AWorkoutsUrl}/{workoutId}/exercises/{exercisePerformanceId}/sets",
            new { version, idempotencyKey });
    }

    private static async Task<HttpResponseMessage> CX34RemoveSetAsync(
        HttpClient client,
        Guid workoutId,
        Guid setPerformanceId,
        uint version,
        Guid? idempotencyKey)
    {
        await RefreshCsrfAsync(client);
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"{N9b2AWorkoutsUrl}/{workoutId}/sets/{setPerformanceId}")
        {
            Content = JsonContent.Create(new { version, idempotencyKey }),
        };
        return await client.SendAsync(request);
    }

    /// <summary>
    /// Sends <paramref name="first"/> and holds it at its key's insert, so it holds the workout's lock; sends
    /// <paramref name="second"/> once it waits on that lock; then lets the first go. Returns both answers.
    /// </summary>
    private async Task<(HttpResponseMessage First, HttpResponseMessage Second)> CX34AtOnceAsync(
        Func<Task<HttpResponseMessage>> first,
        Func<Task<HttpResponseMessage>> second)
    {
        RequiredInsertBarrier.Arm("training.\"WorkoutSetCommands\"", 2);
        Task<HttpResponseMessage> held;
        Task<HttpResponseMessage> waiting;
        try
        {
            held = first();
            await RequiredInsertBarrier.ArrivedAsync(1).WaitAsync(TimeSpan.FromSeconds(30));
            waiting = second();
            await N9b1FAwaitLockWaitAsync("workout-set-key", waiting);
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        return (await held, await waiting);
    }
}
