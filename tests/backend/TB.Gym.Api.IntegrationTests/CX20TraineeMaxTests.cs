using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;
using MaxFromSetView = TB.Gym.Modules.Strength.MaxFromSetView;
using OneRepMaxEstimateView = TB.Gym.Modules.Strength.OneRepMaxEstimateView;
using StrengthLoadUnit = TB.Gym.Modules.Strength.LoadUnit;
using StrengthMaxFromEstimateView = TB.Gym.Modules.Strength.StrengthMaxFromEstimateView;
using StrengthMaxKind = TB.Gym.Modules.Strength.StrengthMaxKind;
using StrengthMaxSetView = TB.Gym.Modules.Strength.StrengthMaxSetView;
using StrengthMaxSource = TB.Gym.Modules.Strength.StrengthMaxSource;
using StrengthMaxView = TB.Gym.Modules.Strength.StrengthMaxView;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a4, against PostgreSQL: a trainee's own max goes under an idempotency key bound to the
/// trainee, the lift and the numbers (STR-022, the lead's calls L164, L165 and L167), and the coaches' max calculator
/// opens to them (STR-023, decision D18): a set's weight × reps gives the estimate (Epley v1) and the training max at
/// 90 % (TrainingMaxShare v1), the coach's two records, under a typed max's bounds (L166), with a preview that records
/// nothing (L168). Coaches' spaces do not change: every route answers 404 outside the house, and on Max the coach records
/// the maxes. Every name is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20MFromSetUrl = "/api/strength/me/maxes/from-set";

    private const string CX20MPreviewUrl = "/api/strength/me/maxes/from-set/preview";

    private const string CX20MKeyRequired = "A non-empty idempotency key is required.";

    private const string CX20MKeyUsed = "This idempotency key was already used for another max.";

    private const string CX20MRepetitions =
        "A max from a set takes 1 to 10 reps: past 10, an estimate from reps is too rough to use.";

    private const string CX20MKilogramWeight = "Enter a weight above 0 and at most 500 kg, with two decimals at most.";

    private const string CX20MKilogramCeiling = "That set works out to a training max above 500 kg. Enter a lighter set.";

    private const string CX20MPoundCeiling = "That set works out to a training max above 1,100 lb. Enter a lighter set.";

    private static readonly string[] CX20MRouteNames =
        ["RecordMyStrengthMax", "RecordMyStrengthMaxFromSet", "PreviewMyStrengthMaxFromSet"];

    /// <summary>A copy of a max (@id) under another id (@copy) and a key (@key), as crafted SQL would write one.</summary>
    private const string CX20MCopySql =
        """
        INSERT INTO strength."MaxHistory"
            ("Id", "TenantId", "ClientProfileId", "ExerciseId", "Kind", "Value", "Unit", "EffectiveDate", "Source",
             "MethodKey", "MethodVersion", "CreatedAtUtc", "UpdatedAtUtc", "IdempotencyKey")
        SELECT @copy, "TenantId", "ClientProfileId", "ExerciseId", "Kind", "Value", "Unit", "EffectiveDate", "Source",
               "MethodKey", "MethodVersion", "CreatedAtUtc", "UpdatedAtUtc", @key
        FROM strength."MaxHistory" WHERE "Id" = @id
        """;

    // ---------- 1. a typed max under a key ----------

    [TestMethod]
    public async Task CX20a4ATypedMaxUnderAKeyIsWrittenOnceAndAnythingElseUnderItConflicts()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-typed");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-typed-talia@example.test", "Talia", "Wexford", address: "10.20.40.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx20m-typed-nour@example.test", "Nour", "Khoury", address: "10.20.40.2");
        await N9c1AskAndBookAsync(house.Space, talia);
        await N9c1AskAndBookAsync(house.Space, nour);
        var key = Guid.NewGuid();

        // Recorded under the key, as a typed max always was, the key on its row.
        var typed = await CX20MTypedAsync(talia.Client, house.SquatId, 110m, key);
        Assert.AreEqual(
            (talia.ProfileId, house.SquatId, StrengthMaxKind.CoachWorkingMax, 110m, StrengthLoadUnit.Kilogram, today, "TraineeTyped"),
            (typed.ClientProfileId, typed.ExerciseId, typed.Kind, typed.Value, typed.Unit, typed.EffectiveDate, typed.MethodKey));
        Assert.AreEqual(1L, await A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "Id" = '{typed.Id}' AND "IdempotencyKey" = '{key}'"""));

        // Sent again: the first record, nothing written.
        Assert.AreEqual(typed, await CX20MTypedAsync(talia.Client, house.SquatId, 110m, key));
        Assert.AreEqual(1L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // Another number, lift or unit under the key, or another trainee's use of it: a conflict, nothing written.
        foreach (var (caller, exerciseId, value, unit, what) in new[]
        {
            (talia.Client, house.SquatId, 112.5m, "Kilogram", "another number"),
            (talia.Client, house.RowId, 110m, "Kilogram", "another lift"),
            (talia.Client, house.SquatId, 110m, "Pound", "another unit"),
            (nour.Client, house.SquatId, 110m, "Kilogram", "another trainee"),
        })
        {
            Assert.AreEqual(
                ("idempotency_conflict", CX20MKeyUsed),
                await A7ConflictAsync(await CX20MTypeAsync(caller, exerciseId, value, key, unit)),
                what);
        }

        Assert.AreEqual((1L, 0L), (await N9c3AMaxesOfAsync(talia.ProfileId), await N9c3AMaxesOfAsync(nour.ProfileId)));

        // The empty id is no key; with none sent, a max is recorded as before, with no key.
        Assert.AreEqual(
            CX20MKeyRequired,
            await A7FieldErrorAsync(await CX20MTypeAsync(talia.Client, house.SquatId, 115m, Guid.Empty), "idempotencyKey"));
        var keyless = await CX20MTypedAsync(talia.Client, house.SquatId, 115m, null);
        var again = await CX20MTypedAsync(talia.Client, house.SquatId, 115m, null);
        Assert.AreNotEqual(keyless.Id, again.Id, "With no key, each save is a record, as before.");
        Assert.AreEqual(
            0L,
            await A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "Id" IN ('{keyless.Id}', '{again.Id}') AND "IdempotencyKey" IS NOT NULL"""));
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX20a4ASaveThatWentThroughAnswersTheSameOnceItsPlanIsCancelled()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-cancelled");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-cancelled-talia@example.test", "Talia", "Wexford");
        var planId = (await N9c1AskAndBookAsync(house.Space, talia)).Outcome!.EnrollmentId!.Value;
        var typedKey = Guid.NewGuid();
        var setKey = Guid.NewGuid();
        var typed = await CX20MTypedAsync(talia.Client, house.SquatId, 110m, typedKey);
        var fromSet = await CX20MRecordedAsync(talia.Client, house.RowId, 80m, 8, setKey);

        await N9c3SStatusAsync(house.Owner, talia.ProfileId, planId, "cancel");

        // A retry is answered before the plan is asked; a new key meets Pro's refusal.
        Assert.AreEqual(typed, await CX20MTypedAsync(talia.Client, house.SquatId, 110m, typedKey));
        CX20MAssertSame(fromSet, await CX20MRecordedAsync(talia.Client, house.RowId, 80m, 8, setKey));
        Assert.AreEqual(
            ("house_program_needs_pass", N9c3AMaxNeedsPass),
            await A7ConflictAsync(await CX20MTypeAsync(talia.Client, house.SquatId, 110m, Guid.NewGuid())));
        Assert.AreEqual(
            ("house_program_needs_pass", N9c3AMaxNeedsPass),
            await A7ConflictAsync(await CX20MFromSetAsync(talia.Client, house.RowId, 80m, 8, Guid.NewGuid())));
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX20a4TwoSavesAtOnceUnderOneKeyLeaveOneMaxAndBothAnswerIt()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-race");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-race-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);

        // A typed max: one row, both answers it. The token is refreshed once, before the race.
        var typedKey = Guid.NewGuid();
        await RefreshCsrfAsync(talia.Client);
        var typedBody = new { exerciseId = house.SquatId, value = 110m, unit = "Kilogram", idempotencyKey = typedKey };
        var typed = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(N9c3AMaxUrl, typedBody),
            talia.Client.PostAsJsonAsync(N9c3AMaxUrl, typedBody));
        var typedIds = new List<Guid>();
        foreach (var response in typed)
        {
            await AssertStatusAsync(response, HttpStatusCode.OK);
            typedIds.Add((await ReadSlicePayloadAsync<StrengthMaxView>(response)).Id);
        }

        Assert.AreEqual(typedIds[0], typedIds[1]);
        Assert.AreEqual(1L, await CX20MKeyedAsync(typedKey));

        // A max from a set: its two rows, both answers them.
        var setKey = Guid.NewGuid();
        await RefreshCsrfAsync(talia.Client);
        var setBody = new { exerciseId = house.RowId, load = 80m, repetitions = 8, unit = "Kilogram", idempotencyKey = setKey };
        var sets = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(CX20MFromSetUrl, setBody),
            talia.Client.PostAsJsonAsync(CX20MFromSetUrl, setBody));
        var answers = new List<MaxFromSetView>();
        foreach (var response in sets)
        {
            await AssertStatusAsync(response, HttpStatusCode.OK);
            answers.Add(await ReadSlicePayloadAsync<MaxFromSetView>(response));
        }

        CX20MAssertSame(answers[0], answers[1]);
        Assert.AreEqual(1L, await CX20MKeyedAsync(setKey));
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    // ---------- 2. a max from a set ----------

    [TestMethod]
    public async Task CX20a4AMaxFromASetRecordsTheCoachsTwoRecordsUnderTheKeyDatedTheHousesToday()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-set");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-set-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);
        var key = Guid.NewGuid();

        // 100 kg × 5: the estimate by Epley v1 under the key, and the training max at 90 % of it, both today, no note.
        var saved = await CX20MRecordedAsync(talia.Client, house.SquatId, 100m, 5, key);
        var estimate = saved.Estimate;
        Assert.AreEqual(
            (StrengthMaxKind.EstimatedOneRepMax, 116.667m, StrengthLoadUnit.Kilogram, StrengthMaxSource.Calculation, "Epley", "1.0", today),
            (estimate.Kind, estimate.Value, estimate.Unit, estimate.Source, estimate.MethodKey, estimate.MethodVersion, estimate.EffectiveDate));
        Assert.AreEqual(
            (new StrengthMaxSetView(100m, 5), (StrengthMaxFromEstimateView?)null, (string?)null, talia.ProfileId, N9c3ASquat),
            (estimate.Basis, estimate.FromEstimate, estimate.Note, estimate.ClientProfileId, estimate.ExerciseName));
        var trainingMax = saved.TrainingMax!;
        Assert.AreEqual(
            (StrengthMaxKind.CoachWorkingMax, 105m, StrengthLoadUnit.Kilogram, StrengthMaxSource.Calculation, "TrainingMaxShare", "1.0", today),
            (trainingMax.Kind, trainingMax.Value, trainingMax.Unit, trainingMax.Source, trainingMax.MethodKey, trainingMax.MethodVersion, trainingMax.EffectiveDate));
        Assert.AreEqual(
            (new StrengthMaxFromEstimateView(estimate.Id, 116.667m, 90m), (StrengthMaxSetView?)null, (string?)null),
            (trainingMax.FromEstimate, trainingMax.Basis, trainingMax.Note));

        // The key is the estimate's row alone.
        Assert.AreEqual(
            1L,
            await A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "IdempotencyKey" = '{key}' AND "Id" = '{estimate.Id}'"""));
        Assert.AreEqual(2L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // Sent again: both records, nothing written.
        CX20MAssertSame(saved, await CX20MRecordedAsync(talia.Client, house.SquatId, 100m, 5, key));
        Assert.AreEqual(2L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // A changed set, another lift, or the key used for a typed max: a conflict either way, nothing written.
        foreach (var (exerciseId, load, repetitions, unit, what) in new[]
        {
            (house.SquatId, 100m, 6, "Kilogram", "other reps"),
            (house.SquatId, 102.5m, 5, "Kilogram", "another weight"),
            (house.SquatId, 100m, 5, "Pound", "another unit"),
            (house.RowId, 100m, 5, "Kilogram", "another lift"),
        })
        {
            Assert.AreEqual(
                ("idempotency_conflict", CX20MKeyUsed),
                await A7ConflictAsync(await CX20MFromSetAsync(talia.Client, exerciseId, load, repetitions, key, unit)),
                what);
        }

        Assert.AreEqual(
            ("idempotency_conflict", CX20MKeyUsed),
            await A7ConflictAsync(await CX20MTypeAsync(talia.Client, house.SquatId, 116.667m, key)),
            "the estimate's key on a typed max");
        var typedKey = Guid.NewGuid();
        await CX20MTypedAsync(talia.Client, house.SquatId, 110m, typedKey);
        Assert.AreEqual(
            ("idempotency_conflict", CX20MKeyUsed),
            await A7ConflictAsync(await CX20MFromSetAsync(talia.Client, house.SquatId, 110m, 1, typedKey)),
            "a typed max's key on a set");
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // A coach's route records the same two for the same set, in every field but the client, the key and the note (a
        // coach's client in a space of their own, for a lift of the same name: the house's trainees have no coach's route).
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx20m-set-zeina@example.test", "Zeina Aoun", "CX20M Set Gym");
        using var karim = CreateClient();
        var karimId = await R31InviteAsync(coach, karim, outside, "cx20m-set-karim@example.test", "Karim", "Saleh");
        var theirSquat = await CreateExerciseAsync(coach, N9c3ASquat, [], []);
        await RefreshCsrfAsync(coach);
        var coachsResponse = await coach.PostAsJsonAsync(
            B7bFromSetUrl(karimId), B7bSet(theirSquat.Id, 100m, 5, today, note: "Belt, after the deload."));
        await AssertStatusAsync(coachsResponse, HttpStatusCode.OK);
        var coachs = await ReadSlicePayloadAsync<MaxFromSetView>(coachsResponse);
        Assert.AreEqual(CX20MFacts(coachs.Estimate), CX20MFacts(estimate));
        Assert.AreEqual(CX20MFacts(coachs.TrainingMax!), CX20MFacts(trainingMax));
        Assert.AreEqual(
            (karimId, theirSquat.Id, "Belt, after the deload."),
            (coachs.Estimate.ClientProfileId, coachs.Estimate.ExerciseId, coachs.Estimate.Note));
        Assert.AreEqual(
            0L,
            await A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "ClientProfileId" = '{karimId}' AND "IdempotencyKey" IS NOT NULL"""));

        // Pounds stay pounds; a training max from a set may have three decimals, as a coach's does.
        var pounds = await CX20MRecordedAsync(talia.Client, house.RowId, 195m, 4, Guid.NewGuid(), "Pound");
        Assert.AreEqual((221m, 198.9m, StrengthLoadUnit.Pound), (pounds.Estimate.Value, pounds.TrainingMax!.Value, pounds.TrainingMax.Unit));
        var thirds = await CX20MRecordedAsync(talia.Client, house.RowId, 102.5m, 5, Guid.NewGuid());
        Assert.AreEqual((119.583m, 107.625m), (thirds.Estimate.Value, thirds.TrainingMax!.Value));
    }

    [TestMethod]
    public async Task CX20a4AMaxFromASetPastItsBoundsIsRefusedInWordsAndRecordsNothing()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-bounds");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-bounds-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);

        foreach (var (load, repetitions, unit, field, words) in CX20MRefusals)
        {
            Assert.AreEqual(
                words,
                await A7FieldErrorAsync(await CX20MFromSetAsync(talia.Client, house.SquatId, load, repetitions, Guid.NewGuid(), unit), field),
                $"{load} × {repetitions} {unit}");
        }

        // A unit no one lifts in, a key missing or empty.
        Assert.AreEqual(
            HttpStatusCode.BadRequest,
            (await CX20MFromSetAsync(talia.Client, house.SquatId, 100m, 5, Guid.NewGuid(), "Stone")).StatusCode);
        await RefreshCsrfAsync(talia.Client);
        Assert.AreEqual(
            CX20MKeyRequired,
            await A7FieldErrorAsync(
                await talia.Client.PostAsJsonAsync(CX20MFromSetUrl, new { exerciseId = house.SquatId, load = 100m, repetitions = 5, unit = "Kilogram" }),
                "idempotencyKey"));
        Assert.AreEqual(
            CX20MKeyRequired,
            await A7FieldErrorAsync(await CX20MFromSetAsync(talia.Client, house.SquatId, 100m, 5, Guid.Empty), "idempotencyKey"));
        Assert.AreEqual(0L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // A lift of another space is none here; an archived lift of the house is taken, as typing a max takes it.
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx20m-bounds-zeina@example.test", "Zeina Aoun", "CX20M Bounds Gym");
        var theirs = await CreateExerciseAsync(coach, "CX20M Their Squat", [], []);
        Assert.AreEqual(
            HttpStatusCode.NotFound,
            (await CX20MFromSetAsync(talia.Client, theirs.Id, 100m, 5, Guid.NewGuid())).StatusCode);
        var archived = await CreateExerciseAsync(house.Owner, "CX20M Pause Squat", [], []);
        await N9c3AArchiveAsync(house.Owner, archived);
        var kept = await CX20MRecordedAsync(talia.Client, archived.Id, 90m, 3, Guid.NewGuid());
        Assert.AreEqual((archived.Id, 99m, 89.1m), (kept.Estimate.ExerciseId, kept.Estimate.Value, kept.TrainingMax!.Value));
        Assert.AreEqual(2L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    // ---------- 3. the preview ----------

    [TestMethod]
    public async Task CX20a4ThePreviewGivesTheNumbersAndMethodNamesTheWriteRecordsAndRecordsNothing()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-preview");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-preview-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);

        var preview = await CX20MPreviewedAsync(talia.Client, 100m, 5);
        Assert.AreEqual(
            (116.667m, StrengthLoadUnit.Kilogram, "Epley", "1.0", "Epley v1: 100 kg × (1 + 5 / 30) = 116.667 kg."),
            (preview.Estimate, preview.Unit, preview.MethodKey, preview.MethodVersion, preview.Explanation));
        Assert.AreEqual(
            "Population-level estimate only; individual response varies and the value is not physiologically exact.",
            preview.Qualification);
        Assert.AreEqual(
            (105m, 90m, "TrainingMaxShare", "1.0", "TrainingMaxShare v1: 90% of 116.667 kg = 105 kg."),
            (preview.TrainingMax!.Value, preview.TrainingMax.Percent, preview.TrainingMax.MethodKey, preview.TrainingMax.MethodVersion, preview.TrainingMax.Explanation));
        Assert.AreEqual(0L, await N9c3AMaxesOfAsync(talia.ProfileId));

        // "Use": the write records what the preview said.
        var saved = await CX20MRecordedAsync(talia.Client, house.SquatId, 100m, 5, Guid.NewGuid());
        Assert.AreEqual(
            (preview.Estimate, preview.MethodKey, preview.MethodVersion),
            (saved.Estimate.Value, saved.Estimate.MethodKey, saved.Estimate.MethodVersion));
        Assert.AreEqual(
            (preview.TrainingMax.Value, preview.TrainingMax.Percent, preview.TrainingMax.MethodKey, preview.TrainingMax.MethodVersion),
            (saved.TrainingMax!.Value, saved.TrainingMax.FromEstimate!.Percent, saved.TrainingMax.MethodKey, saved.TrainingMax.MethodVersion));

        // In pounds, and a single: the max itself.
        var pounds = await CX20MPreviewedAsync(talia.Client, 195m, 4, "Pound");
        Assert.AreEqual((221m, StrengthLoadUnit.Pound, 198.9m), (pounds.Estimate, pounds.Unit, pounds.TrainingMax!.Value));
        Assert.AreEqual(
            (102.5m, "Epley v1: a single of 102.5 kg is the max itself.", 92.25m),
            CX20MOf(await CX20MPreviewedAsync(talia.Client, 102.5m, 1)));

        // Its refusals are the write's, in the write's words, and nothing is ever recorded.
        foreach (var (load, repetitions, unit, field, words) in CX20MRefusals)
        {
            Assert.AreEqual(
                words,
                await A7FieldErrorAsync(await CX20MPreviewAsync(talia.Client, load, repetitions, unit), field),
                $"{load} × {repetitions} {unit}");
        }

        Assert.AreEqual(HttpStatusCode.BadRequest, (await CX20MPreviewAsync(talia.Client, 100m, 5, "Stone")).StatusCode);
        Assert.AreEqual(2L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    // ---------- 4. the shelf reads it ----------

    [TestMethod]
    public async Task CX20a4AfterUseTheShelfReadsTheNewTrainingMaxTypedTodayAndStartCopiesIt()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-shelf", withCoach: true);
        var baseOne = await PublishProgramAsync(house.Owner, N9c3AProgram("CX20M Base One", 2, house.SquatId, house.RowId));
        var listing = await N9c3AOfferedAsync(house.Owner, baseOne.TemplateId, "Lifters with a year of squatting");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-shelf-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);
        Assert.AreEqual(
            new HouseProgramMaxView(house.SquatId, N9c3ASquat, TrainingLoadUnit.Kilogram, null, null, null),
            (await N9c3AReadAsync(talia.Client)).Programs.Single().Maxes.Single());

        var saved = await CX20MRecordedAsync(talia.Client, house.SquatId, 100m, 5, Guid.NewGuid());

        // The lift's max is the new training max, dated today, said as typed as any recorded max is.
        var program = (await N9c3AReadAsync(talia.Client)).Programs.Single();
        Assert.AreEqual(
            new HouseProgramMaxView(house.SquatId, N9c3ASquat, TrainingLoadUnit.Kilogram, 105m, HouseProgramMaxSource.Typed, today),
            program.Maxes.Single());
        Assert.AreEqual((true, (string?)null), (program.CanStart, program.Refusal));

        // Start copies it as the program's training max.
        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, baseOne.Id, Guid.NewGuid());
        var max = (await N9c3ABlockAsync(house.House.Coach!, started.ProgramId)).WorkingMaxes.Single();
        Assert.AreEqual(
            (house.SquatId, (Guid?)saved.TrainingMax!.Id, 105m, TrainingLoadUnit.Kilogram, TrainingMaxSource.SavedMax),
            (max.ExerciseId, max.SourceMaxRecordId, max.Value, max.Unit, max.Source));
    }

    // ---------- 5. who reaches the three routes ----------

    [TestMethod]
    public async Task CX20a4OnlyTheHousesOwnTraineeOnProReachesTheThreeRoutes()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-who", withCoach: true);
        var squat = house.SquatId;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-who-talia@example.test", "Talia", "Wexford", address: "10.20.42.1");
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx20m-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx20m-who-zeina@example.test", "Zeina Aoun", "CX20M Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx20m-who-karim@example.test", true);
        var theirSquat = await CreateExerciseAsync(coach, "CX20M Their Squat", [], []);
        SetTenant(karim, outside);

        async Task AssertEachAsync(HttpClient caller, Guid exerciseId, HttpStatusCode status, string who)
        {
            Assert.AreEqual(status, (await CX20MTypeAsync(caller, exerciseId, 110m, Guid.NewGuid())).StatusCode, $"{who}: typed");
            Assert.AreEqual(status, (await CX20MFromSetAsync(caller, exerciseId, 100m, 5, Guid.NewGuid())).StatusCode, $"{who}: from a set");
            Assert.AreEqual(status, (await CX20MPreviewAsync(caller, 100m, 5)).StatusCode, $"{who}: preview");
        }

        async Task AssertNeedsProAsync(HttpClient caller, string who)
        {
            Assert.AreEqual(("house_program_needs_pass", N9c3AMaxNeedsPass), await A7ConflictAsync(await CX20MTypeAsync(caller, squat, 110m, Guid.NewGuid())), who);
            Assert.AreEqual(("house_program_needs_pass", N9c3AMaxNeedsPass), await A7ConflictAsync(await CX20MFromSetAsync(caller, squat, 100m, 5, Guid.NewGuid())), who);
            Assert.AreEqual(("house_program_needs_pass", N9c3AMaxNeedsPass), await A7ConflictAsync(await CX20MPreviewAsync(caller, 100m, 5)), who);
        }

        // On Free: Pro's refusal on each, whatever the set.
        await AssertNeedsProAsync(talia.Client, "on Free");
        Assert.AreEqual(
            ("house_program_needs_pass", N9c3AMaxNeedsPass),
            await A7ConflictAsync(await CX20MPreviewAsync(talia.Client, 0m, 11)),
            "Free is answered before the set");

        // A client the house invited and a coach's client in their own space: as if nothing were there.
        await AssertEachAsync(rita, squat, HttpStatusCode.NotFound, "a client the house invited");
        await AssertEachAsync(karim, theirSquat.Id, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff; someone signed out; the coach's client naming the house.
        await AssertEachAsync(house.Owner, squat, HttpStatusCode.Forbidden, "the owner");
        await AssertEachAsync(house.House.Coach!, squat, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PostAsJsonAsync(CX20MFromSetUrl, new { exerciseId = squat, load = 100m, repetitions = 5, unit = "Kilogram", idempotencyKey = Guid.NewGuid() })).StatusCode);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PostAsJsonAsync(CX20MPreviewUrl, new { load = 100m, repetitions = 5, unit = "Kilogram" })).StatusCode);
        SetTenant(karim, house.TenantId);
        await AssertEachAsync(karim, squat, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // On Pro: each route answers; without the antiforgery token, refused.
        await N9c1AskAndBookAsync(house.Space, talia);
        await CX20MPreviewedAsync(talia.Client, 100m, 5);
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        foreach (var (url, body) in new (string, object)[]
        {
            (CX20MFromSetUrl, new { exerciseId = squat, load = 100m, repetitions = 5, unit = "Kilogram", idempotencyKey = Guid.NewGuid() }),
            (CX20MPreviewUrl, new { load = 100m, repetitions = 5, unit = "Kilogram" }),
        })
        {
            Assert.AreEqual(
                "antiforgery_token_invalid",
                await N9c3ACodeAsync(await talia.Client.PostAsJsonAsync(url, body), HttpStatusCode.BadRequest),
                url);
        }

        // Training closed: forbidden on each.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        await AssertEachAsync(talia.Client, squat, HttpStatusCode.Forbidden, "blocked");
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");
        Assert.AreEqual(0L, await N9c3AMaxesOfAsync(talia.ProfileId), "Nothing was written for anyone.");

        // Once she leaves, her membership is gone: refused at the workspace.
        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        await AssertEachAsync(talia.Client, squat, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(0L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX20a4OnMaxTheCoachRecordsTheMaxesAndTheThreeRoutesSayPro()
    {
        N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20m-max");
        var house = max.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx20m-max-maya@example.test", "Maya", "Rahman");
        await N9c5OnMaxAsync(max, maya);
        var squat = await CreateExerciseAsync(house.Owner, "CX20M Max Squat", [], []);

        foreach (var response in new[]
        {
            await CX20MTypeAsync(maya.Client, squat.Id, 110m, Guid.NewGuid()),
            await CX20MFromSetAsync(maya.Client, squat.Id, 100m, 5, Guid.NewGuid()),
            await CX20MPreviewAsync(maya.Client, 100m, 5),
        })
        {
            Assert.AreEqual(("house_program_needs_pass", N9c3AMaxNeedsPass), await A7ConflictAsync(response));
        }

        Assert.AreEqual(0L, await N9c3AMaxesOfAsync(maya.ProfileId));
    }

    [TestMethod]
    public void CX20a4TheThreeRoutesAreATraineesPostsNotOpenWhileAWorkspaceIsReadOnly()
    {
        var routes = A10bApiRoutes().Where(route => CX20MRouteNames.Contains(A10bName(route))).ToArray();
        CollectionAssert.AreEquivalent(CX20MRouteNames, routes.Select(A10bName).ToArray());
        foreach (var route in routes)
        {
            var name = A10bName(route);
            Assert.StartsWith("/api/strength/me/maxes", route.RoutePattern.RawText!, name);
            CollectionAssert.AreEqual(
                N9b2ATenantClientPolicy,
                route.Metadata.GetOrderedMetadata<IAuthorizeData>().Select(data => data.Policy).OfType<string>().ToArray(),
                name);
            Assert.IsNull(route.Metadata.GetMetadata<IAllowAnonymous>(), name);
            Assert.IsNull(route.Metadata.GetMetadata<AllowedWhileWorkspaceReadOnly>(), name);
            CollectionAssert.AreEqual(
                N9b2APostOnly,
                route.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.ToArray() ?? [],
                name);
        }
    }

    // ---------- 6. the database ----------

    [TestMethod]
    public async Task CX20a4TheDatabaseHoldsAKeyOnceInASpaceNeverTheEmptyIdAndNeverChangesIt()
    {
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-db");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-db-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);
        var key = Guid.NewGuid();
        var typed = await CX20MTypedAsync(talia.Client, house.SquatId, 110m, key);
        var keyless = await CX20MTypedAsync(talia.Client, house.SquatId, 112.5m, null);

        // A second max under the key in the house: refused by the index. The empty id: refused by the check.
        var duplicate = await Assert.ThrowsExactlyAsync<PostgresException>(
            () => Phase6ExecuteAsync(CX20MCopySql, ("id", typed.Id), ("copy", Guid.NewGuid()), ("key", key)));
        Assert.AreEqual(("23505", "UX_StrengthMaxHistory_Key"), (duplicate.SqlState, duplicate.ConstraintName));
        var empty = await Assert.ThrowsExactlyAsync<PostgresException>(
            () => Phase6ExecuteAsync(CX20MCopySql, ("id", typed.Id), ("copy", Guid.NewGuid()), ("key", Guid.Empty)));
        Assert.AreEqual(("23514", "CK_StrengthMaxHistory_Key"), (empty.SqlState, empty.ConstraintName));

        // Another space takes the same key: a key is the space's own.
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx20m-db-zeina@example.test", "Zeina Aoun", "CX20M Database Gym");
        using var karim = CreateClient();
        var karimId = await R31InviteAsync(coach, karim, outside, "cx20m-db-karim@example.test", "Karim", "Saleh");
        var bench = await CreateExerciseAsync(coach, "CX20M Bench", [], []);
        var theirs = await RecordWorkingMaxAsync(coach, karimId, bench.Id, 100m);
        await Phase6ExecuteAsync(CX20MCopySql, ("id", theirs.Id), ("copy", Guid.NewGuid()), ("key", key));
        Assert.AreEqual(2L, await CX20MKeyedAsync(key));

        // The trainee's route reads only its own space's: the key still answers the first record there.
        Assert.AreEqual(typed, await CX20MTypedAsync(talia.Client, house.SquatId, 110m, key));

        // A key is set at the insert alone: never changed, cleared or set after.
        foreach (var (id, change) in new[]
        {
            (typed.Id, "gen_random_uuid()"),
            (typed.Id, "NULL"),
            (keyless.Id, "gen_random_uuid()"),
        })
        {
            var refused = await Assert.ThrowsExactlyAsync<PostgresException>(
                () => Phase6ExecuteAsync($"""UPDATE strength."MaxHistory" SET "IdempotencyKey" = {change} WHERE "Id" = @id""", ("id", id)));
            Assert.AreEqual("55000", refused.SqlState, $"{id} {change}");
        }
    }

    [TestMethod]
    public async Task CX20a4TheKeyMigrationRevertsKeepingEveryMaxAndRunsAgain()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM information_schema.columns
                    WHERE table_schema = 'strength' AND table_name = 'MaxHistory' AND column_name = 'IdempotencyKey')
                 + (SELECT count(*) FROM pg_indexes WHERE schemaname = 'strength' AND indexname = 'UX_StrengthMaxHistory_Key')
                 + (SELECT count(*) FROM pg_constraint WHERE conname = 'CK_StrengthMaxHistory_Key')
            """;
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx20m-migration");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20m-migration-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(house.Space, talia);
        var typed = await CX20MTypedAsync(talia.Client, house.SquatId, 110m, Guid.NewGuid());
        await CX20MRecordedAsync(talia.Client, house.RowId, 80m, 8, Guid.NewGuid());
        Assert.AreEqual(3L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_TraineeMaxKeys", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // Down: the column, its index and its check go; every max stays as it was.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));
        Assert.AreEqual(
            1L,
            await A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "Id" = '{typed.Id}' AND "Value" = 110 AND "MethodKey" = 'TraineeTyped'"""));

        // Up again: the three are back, the maxes kept, and a key guards the next write.
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(3L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(3L, await N9c3AMaxesOfAsync(talia.ProfileId));
        var key = Guid.NewGuid();
        var after = await CX20MTypedAsync(talia.Client, house.SquatId, 115m, key);
        Assert.AreEqual(after, await CX20MTypedAsync(talia.Client, house.SquatId, 115m, key));
        Assert.AreEqual(4L, await N9c3AMaxesOfAsync(talia.ProfileId));
    }

    // ---------- helpers ----------

    /// <summary>Each refusal of a set, the write's and the preview's alike: the field and the words.</summary>
    private static readonly (decimal Load, int Repetitions, string Unit, string Field, string Words)[] CX20MRefusals =
    [
        (100m, 0, "Kilogram", "repetitions", CX20MRepetitions),
        (100m, 11, "Kilogram", "repetitions", CX20MRepetitions),
        (0m, 5, "Kilogram", "load", CX20MKilogramWeight),
        (500.01m, 1, "Kilogram", "load", CX20MKilogramWeight),
        (100.125m, 5, "Kilogram", "load", CX20MKilogramWeight),
        (500m, 4, "Kilogram", "load", CX20MKilogramCeiling),
        (1100m, 4, "Pound", "load", CX20MPoundCeiling),
    ];

    private static async Task<HttpResponseMessage> CX20MTypeAsync(
        HttpClient trainee,
        Guid exerciseId,
        decimal value,
        Guid? idempotencyKey,
        string unit = "Kilogram")
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(N9c3AMaxUrl, new { exerciseId, value, unit, idempotencyKey });
    }

    private static async Task<StrengthMaxView> CX20MTypedAsync(
        HttpClient trainee,
        Guid exerciseId,
        decimal value,
        Guid? idempotencyKey,
        string unit = "Kilogram")
    {
        var response = await CX20MTypeAsync(trainee, exerciseId, value, idempotencyKey, unit);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<StrengthMaxView>(response);
    }

    private static async Task<HttpResponseMessage> CX20MFromSetAsync(
        HttpClient trainee,
        Guid exerciseId,
        decimal load,
        int repetitions,
        Guid? idempotencyKey,
        string unit = "Kilogram")
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX20MFromSetUrl, new { exerciseId, load, repetitions, unit, idempotencyKey });
    }

    private static async Task<MaxFromSetView> CX20MRecordedAsync(
        HttpClient trainee,
        Guid exerciseId,
        decimal load,
        int repetitions,
        Guid idempotencyKey,
        string unit = "Kilogram")
    {
        var response = await CX20MFromSetAsync(trainee, exerciseId, load, repetitions, idempotencyKey, unit);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<MaxFromSetView>(response);
    }

    private static async Task<HttpResponseMessage> CX20MPreviewAsync(
        HttpClient trainee,
        decimal load,
        int repetitions,
        string unit = "Kilogram")
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX20MPreviewUrl, new { load, repetitions, unit });
    }

    private static async Task<OneRepMaxEstimateView> CX20MPreviewedAsync(
        HttpClient trainee,
        decimal load,
        int repetitions,
        string unit = "Kilogram")
    {
        var response = await CX20MPreviewAsync(trainee, load, repetitions, unit);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<OneRepMaxEstimateView>(response);
    }

    private static (decimal Estimate, string Explanation, decimal? TrainingMax) CX20MOf(OneRepMaxEstimateView preview) =>
        (preview.Estimate, preview.Explanation, preview.TrainingMax?.Value);

    /// <summary>Two answers name the same two records (a view's lists compare by reference, so each record is compared).</summary>
    private static void CX20MAssertSame(MaxFromSetView expected, MaxFromSetView actual)
    {
        Assert.AreEqual(expected.Estimate, actual.Estimate);
        Assert.AreEqual(expected.TrainingMax, actual.TrainingMax);
    }

    /// <summary>A record's facts but its id, its client and lift's ids, its note and when it was written.</summary>
    private static object CX20MFacts(StrengthMaxView max) =>
        (max.ExerciseName, max.Kind, max.Value, max.Unit, max.EffectiveDate, max.Source, max.MethodKey,
            (max.MethodVersion, max.SourceWorkoutExecutionId, max.Basis, max.FromEstimate?.Estimate, max.FromEstimate?.Percent, max.Program));

    /// <summary>How many maxes, in every space, hold the key.</summary>
    private Task<long> CX20MKeyedAsync(Guid key) =>
        A7ScalarAsync($"""SELECT count(*) FROM strength."MaxHistory" WHERE "IdempotencyKey" = '{key}'""");
}
