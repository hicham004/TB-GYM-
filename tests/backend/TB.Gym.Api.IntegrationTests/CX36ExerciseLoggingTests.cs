using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX36a1, how a set of an exercise is logged (TRN-054), through its routes and against PostgreSQL:
/// TB Gym's staff give an exercise of the house reps, seconds or minutes and its trainees read the way; a coach's library
/// refuses seconds and minutes and saves nothing, reps or none working as before; the house library's sheet takes an
/// optional <c>logged</c> column, an empty cell or no column keeping the way; a trainee's own exercise takes a way that
/// locks once a set is logged on it; and the own routes keep every refusal they had. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX36OwnUrl = "/api/exercise-library/me/own";

    private const string CX36SheetHeader = "name,type,equipment,movement,muscles,instructions,link,logged";

    private const string CX36HouseOnly = "Only TB Gym’s own exercise library logs holds and cardio.";

    private static readonly (string Code, string Message) CX36Locked =
        ("own_exercise_logging_locked", "Sets are logged on this exercise, so how it’s logged stays as it is.");

    private static readonly string[] CX36SheetBefore = ["Plank Reps", "Wall sit Seconds"];

    private static readonly string[] CX36SheetAfter =
    [
        "Back squat Reps",
        "Goblet squat Reps",
        "Plank Seconds",
        "Treadmill walk Minutes",
        "Wall sit Seconds",
    ];

    // ---------- the staff's routes ----------

    [TestMethod]
    public async Task CX36aTheHousesStaffSayHowAnExerciseIsLoggedAndItsTraineesReadIt()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36a-staff", withCoach: true, withExercise: false);
        var staff = house.Coach!;

        // Made in seconds and read back so; an exercise sent with no way is logged in reps and a weight.
        var plank = await CX36SavedAsync(await CX36CreateAsync(staff, "Plank", "Seconds"));
        Assert.AreEqual(ExerciseLogging.Seconds, plank.Logging);
        Assert.AreEqual(ExerciseLogging.Seconds, (await CX36ReadAsync(staff, plank.Id)).Logging);
        var squat = await CX36SavedAsync(await CX36CreateAsync(staff, "Back Squat", null));
        Assert.AreEqual(ExerciseLogging.Reps, squat.Logging);

        // Changed to minutes, the version moves as any change does; sent again with no way, the way stays and, nothing
        // else changing, nothing is written.
        var minutes = await CX36SavedAsync(await CX36UpdateAsync(staff, plank.Id, "Plank", "Minutes", plank.Version));
        Assert.AreEqual(ExerciseLogging.Minutes, minutes.Logging);
        Assert.AreNotEqual(plank.Version, minutes.Version);
        var kept = await CX36SavedAsync(await CX36UpdateAsync(staff, plank.Id, "Plank", null, minutes.Version));
        Assert.AreEqual((ExerciseLogging.Minutes, minutes.Version), (kept.Logging, kept.Version));
        var renamed = await CX36SavedAsync(await CX36UpdateAsync(staff, plank.Id, "Forearm Plank", null, kept.Version));
        Assert.AreEqual(("Forearm Plank", ExerciseLogging.Minutes), (renamed.Name, renamed.Logging));
        var held = await CX36SavedAsync(await CX36UpdateAsync(staff, plank.Id, "Forearm Plank", "Seconds", renamed.Version));
        Assert.AreEqual(ExerciseLogging.Seconds, held.Logging);

        // A stale version is refused as before, the way as it was.
        Assert.AreEqual(
            ("concurrency_conflict", "The exercise was changed by another request."),
            await A7ConflictAsync(await CX36UpdateAsync(staff, plank.Id, "Forearm Plank", "Minutes", renamed.Version)));
        Assert.AreEqual(ExerciseLogging.Seconds, (await CX36ReadAsync(staff, plank.Id)).Logging);

        // The trainee's library read and its exercise page carry the way.
        using var rima = await N9a1TraineeAsync(house.TenantId, "cx36a-staff-rima@example.test", "Rima", "Khoury", address: "192.0.2.36");
        var page = await N9b1PPageAsync(rima.Client, string.Empty);
        Assert.AreEqual(
            "Back Squat Reps | Forearm Plank Seconds",
            string.Join(" | ", page.Items.Select(item => $"{item.Name} {item.Logging}")));
        Assert.AreEqual("Seconds", (await N9b1POneAsync(rima.Client, plank.Id)).Exercise!.Logging);
        StringAssert.Contains(await rima.Client.GetStringAsync($"{N9b1PPoolUrl}/{plank.Id}"), "\"logging\":\"Seconds\"");
    }

    [TestMethod]
    public async Task CX36aACoachsLibraryRefusesSecondsAndMinutesAndSavesNothingWhileRepsOrNoneWorkAsBefore()
    {
        using var coach = CreateClient();
        var space = await RegisterCoachAsync(coach, "cx36a-coach@example.test", "Zeina Rahme", "CX36a Coach Gym");

        // Seconds or minutes: 400 on logging with its sentence, and no exercise made.
        foreach (var way in new[] { "Seconds", "Minutes" })
        {
            Assert.AreEqual(CX36HouseOnly, await A7FieldErrorAsync(await CX36CreateAsync(coach, "Plank", way), "logging"), way);
        }

        Assert.AreEqual(0L, await CX36LibraryRowsAsync(space));

        // Reps, or none, as every coach's screen sends: made as before, logged in reps.
        var plank = await CX36SavedAsync(await CX36CreateAsync(coach, "Plank", "Reps"));
        var squat = await CX36SavedAsync(await CX36CreateAsync(coach, "Back Squat", null));
        Assert.AreEqual((ExerciseLogging.Reps, ExerciseLogging.Reps), (plank.Logging, squat.Logging));

        // An update to seconds or minutes is refused and changes nothing, even beside another change; reps or none saves.
        foreach (var way in new[] { "Seconds", "Minutes" })
        {
            Assert.AreEqual(
                CX36HouseOnly,
                await A7FieldErrorAsync(await CX36UpdateAsync(coach, plank.Id, "Front Plank", way, plank.Version), "logging"),
                way);
        }

        var after = await CX36ReadAsync(coach, plank.Id);
        Assert.AreEqual(("Plank", ExerciseLogging.Reps, plank.Version), (after.Name, after.Logging, after.Version));
        var same = await CX36SavedAsync(await CX36UpdateAsync(coach, plank.Id, "Plank", "Reps", plank.Version));
        Assert.AreEqual(plank.Version, same.Version, "Reps on an exercise in reps writes nothing.");
        var front = await CX36SavedAsync(await CX36UpdateAsync(coach, plank.Id, "Front Plank", null, plank.Version));
        Assert.AreEqual(("Front Plank", ExerciseLogging.Reps), (front.Name, front.Logging));
        Assert.AreEqual(2L, await CX36LibraryRowsAsync(space));
        Assert.AreEqual(0L, await A7ScalarAsync(
            $"""SELECT count(*) FROM exercise_library."Exercises" WHERE "TenantId" = '{space}' AND "Logging" <> 'Reps'"""));

        // An unknown way is refused by the route's reading, before anything is asked.
        await CX36AssertStatusAsync(
            await CX36PostAsync(coach, "/api/exercises/", CX36Body("Wall sit", "Hold")),
            HttpStatusCode.BadRequest);
    }

    // ---------- the house library's sheet ----------

    [TestMethod]
    public async Task CX36aTheSheetsLoggedColumnSetsTheWayAndAnEmptyCellOrNoColumnKeepsIt()
    {
        using var house = await N9a1OpenHouseAsync("cx36a-sheet", withCoach: true, withExercise: false);
        var slug = await N9a1SlugAsync(house.Owner, house.TenantId);
        await CX36SavedAsync(await CX36CreateAsync(house.Owner, "Plank", null));
        await CX36SavedAsync(await CX36CreateAsync(house.Owner, "Wall sit", "Seconds"));
        CollectionAssert.AreEqual(CX36SheetBefore, await CX36WaysInAsync(house.TenantId));
        var folder = N9b6Folder();
        var sheet = CX10aSheet(
            folder,
            CX36SheetHeader,
            "Plank,Strength,Bodyweight,Other,Abdominals,,,Seconds",
            "Wall sit,Strength,Bodyweight,Other,Abdominals,,,",
            "Treadmill walk,Conditioning,Machine,Locomotion,Full body,,, MINUTES ",
            "Back squat,Strength,Barbell,Squat,Quadriceps,,,re-ps",
            "Goblet squat,Strength,Kettlebell,Squat,Quadriceps,,,",
            "Bike sprint,Conditioning,Machine,Locomotion,Quadriceps,,,walk");

        // The dry run says the new way as a change, writes nothing, and refuses the wrong word's line alone.
        var dry = await N9b6RunAsync(slug, sheet, HouseLibraryCommand.DryRunFlag);
        Assert.AreEqual(1, dry.Code, dry.Said);
        foreach (var said in new[]
                 {
                     "Line 2, Plank: would be updated (logged).",
                     "Line 3, Wall sit: unchanged.",
                     "Line 4, Treadmill walk: would be added.",
                     "Line 7, Bike sprint: refused. The logged \"walk\" is not one of: reps, seconds, minutes.",
                     "Would be added: 3",
                     "Would be updated: 1",
                     "Refused: 1",
                 })
        {
            StringAssert.Contains(dry.Said, said);
        }

        CollectionAssert.AreEqual(CX36SheetBefore, await CX36WaysInAsync(house.TenantId));

        // The run: Plank to seconds, Wall sit's empty cell keeps seconds, the new ones as their cells say or in reps.
        var run = await N9b6RunAsync(slug, sheet);
        Assert.AreEqual(1, run.Code, run.Said);
        foreach (var said in new[] { "Line 2, Plank: updated (logged).", "Added: 3", "Updated: 1", "Unchanged: 1", "Refused: 1" })
        {
            StringAssert.Contains(run.Said, said);
        }

        CollectionAssert.AreEqual(CX36SheetAfter, await CX36WaysInAsync(house.TenantId));

        // The same sheet again changes nothing; then empty cells, and a sheet without the column, keep every way.
        StringAssert.Contains((await N9b6RunAsync(slug, sheet)).Said, "Unchanged: 5");
        CX10aSheet(
            folder,
            CX36SheetHeader,
            "Plank,Strength,Bodyweight,Other,Abdominals,,,",
            "Treadmill walk,Conditioning,Machine,Locomotion,Full body,,,");
        var emptied = await N9b6RunAsync(slug, sheet);
        Assert.AreEqual((0, true), (emptied.Code, emptied.Said.Contains("Unchanged: 2", StringComparison.Ordinal)), emptied.Said);
        CX10aSheet(
            folder,
            CX10aLinkHeader,
            "Plank,Strength,Bodyweight,Other,Abdominals,,",
            "Treadmill walk,Conditioning,Machine,Locomotion,Full body,,");
        var without = await N9b6RunAsync(slug, sheet);
        Assert.AreEqual((0, true), (without.Code, without.Said.Contains("Unchanged: 2", StringComparison.Ordinal)), without.Said);
        CollectionAssert.AreEqual(CX36SheetAfter, await CX36WaysInAsync(house.TenantId));

        // A way back to reps is a change the sheet makes too.
        CX10aSheet(folder, CX36SheetHeader, "Plank,Strength,Bodyweight,Other,Abdominals,,,reps");
        StringAssert.Contains((await N9b6RunAsync(slug, sheet)).Said, "Line 2, Plank: updated (logged).");
        Assert.AreEqual("Plank Reps", (await CX36WaysInAsync(house.TenantId)).Single(line => line.StartsWith("Plank", StringComparison.Ordinal)));
    }

    // ---------- an exercise of one's own ----------

    [TestMethod]
    public async Task CX36aAnExerciseOfOnesOwnTakesAWayThatLocksOnceASetIsLoggedOnIt()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx36a-own", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx36a-own-lina@example.test", "Lina", "Saad", address: "192.0.2.37");
        var client = lina.Client;
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");

        // Added with a way and listed with it; with none, in reps and a weight.
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Incline walk", "Conditioning", "Minutes"));
        var sled = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(client, "Sled push", "Strength", null));
        Assert.AreEqual((ExerciseLogging.Minutes, ExerciseLogging.Reps), (walk.Logging, sled.Logging));
        Assert.AreEqual(
            "Incline walk Minutes | Sled push Reps",
            string.Join(" | ", (await T11aListAsync(client)).Exercises.Select(item => $"{item.Name} {item.Logging}")));

        // Another way while no set is logged, and back; what already stands writes nothing.
        var held = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, walk.ExerciseId, new { name = "Incline walk", version = walk.Version, logging = "Seconds" }));
        Assert.AreEqual(ExerciseLogging.Seconds, held.Logging);
        Assert.AreNotEqual(walk.Version, held.Version);
        walk = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, walk.ExerciseId, new { name = "Incline walk", version = held.Version, logging = "Minutes" }));
        var same = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, walk.ExerciseId, new { name = "Incline walk", version = 1u, logging = "Minutes" }));
        Assert.AreEqual(T11aRead(walk), T11aRead(same));
        Assert.AreEqual(ExerciseLogging.Minutes, same.Logging);

        // A running workout: the walk's set left empty, the sled's ticked. The walk still changes its way; the sled's way
        // is locked, as its type is, while its name still changes with the way left as it is or unsent.
        var running = await N9b2ABuildAsync(
            client,
            new N9b2ALift(walk.ExerciseId, [null]),
            new N9b2ALift(sled.ExerciseId, [new N9b2ADone(8, 60m)]),
            new N9b2ALift(library.Squat.Id, [new N9b2ADone(5, 80m)]));
        walk = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, walk.ExerciseId, new { name = "Incline walk", version = walk.Version, logging = "Seconds" }));
        Assert.AreEqual(ExerciseLogging.Seconds, walk.Logging);
        sled = (await T11aListAsync(client)).Exercises.Single(item => item.ExerciseId == sled.ExerciseId);
        Assert.IsTrue(sled.IsLogged);
        Assert.AreEqual(CX36Locked, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled push", version = sled.Version, logging = "Seconds" })));
        Assert.AreEqual(CX36Locked, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Heavy sled push", type = "Strength", version = sled.Version, logging = "Minutes" })));
        var renamed = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, sled.ExerciseId, new { name = "Heavy sled push", version = sled.Version, logging = "Reps" }));
        Assert.AreEqual(("Heavy sled push", ExerciseLogging.Reps), (renamed.Name, renamed.Logging));
        renamed = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled push", version = renamed.Version }));
        Assert.AreEqual(("Sled push", ExerciseLogging.Reps), (renamed.Name, renamed.Logging));

        // Finished: the sled's set is logged in a finished workout, so its way stays; the walk's empty set logs nothing.
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(client, running.WorkoutExecutionId, (await N9b2ACarryOnAsync(client)).Version));
        Assert.AreEqual(CX36Locked, await A7ConflictAsync(await T11aChangeAsync(client, sled.ExerciseId, new { name = "Sled push", version = renamed.Version, logging = "Minutes" })));
        walk = await N9b2AOkAsync<OwnExerciseView>(T11aChangeAsync(client, walk.ExerciseId, new { name = "Incline walk", version = walk.Version, logging = "Minutes" }));
        Assert.AreEqual(ExerciseLogging.Minutes, walk.Logging);
        Assert.AreEqual(ExerciseLogging.Reps, (await T11aListAsync(client)).Exercises.Single(item => item.ExerciseId == sled.ExerciseId).Logging);

        // An exercise of one's own keeps equipment and pattern Other whatever its way.
        Assert.AreEqual(0L, await A7ScalarAsync(
            $"""SELECT count(*) FROM exercise_library."Exercises" WHERE "OwnerClientProfileId" = '{lina.ProfileId}' AND ("Equipment" <> 'Other' OR "MovementPattern" <> 'Other')"""));
    }

    [TestMethod]
    public async Task CX36aTheOwnRoutesKeepEveryRefusalWithAWayAndTwoChangesAtOnceLeaveOne()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx36a-reach");
        var house = max.House;
        await N9b1PLibraryAsync(house.Coach!);
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        const string email = "cx36a-reach-lina@example.test";
        using var lina = await N9a1TraineeAsync(house.TenantId, email, "Lina", "Saad", address: "192.0.2.38");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx36a-reach-jad@example.test", "Jad", "Saliba", address: "192.0.2.39");
        var walk = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(lina.Client, "Incline walk", "Conditioning", "Minutes"));

        // An add sent twice: the routes take no key, so the second is a name already taken.
        Assert.AreEqual(T11aNameTaken, await A7ConflictAsync(await CX36AddAsync(lina.Client, "Incline walk", "Conditioning", "Minutes")));

        // Signed out: 401. The house's staff: 403. Another trainee: hers is missing. A member of another space sending
        // the house's X-Tenant-Id: refused before any code.
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await CX36AssertStatusAsync(await stranger.PostAsJsonAsync(CX36OwnUrl, new { name = "Walk", type = "Conditioning", logging = "Minutes" }), HttpStatusCode.Unauthorized);
        foreach (var staff in new[] { house.Owner, house.Coach! })
        {
            await CX36AssertStatusAsync(await CX36AddAsync(staff, "Walk", "Conditioning", "Minutes"), HttpStatusCode.Forbidden);
            await CX36AssertStatusAsync(await T11aChangeAsync(staff, walk.ExerciseId, new { name = "Walk", version = walk.Version, logging = "Seconds" }), HttpStatusCode.Forbidden);
        }

        await CX36AssertStatusAsync(
            await T11aChangeAsync(jad.Client, walk.ExerciseId, new { name = "Incline walk", version = walk.Version, logging = "Seconds" }),
            HttpStatusCode.NotFound);
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "cx36a-reach-zeina@example.test", "Zeina Rahme", "CX36a Reach Gym");
        SetTenant(zeina, house.TenantId);
        await CX36AssertStatusAsync(await CX36AddAsync(zeina, "Walk", "Conditioning", "Minutes"), HttpStatusCode.Forbidden);
        SetTenant(zeina, zeinaSpace);

        // A trainee of the house as a coach's client in that coach's space: no exercise of one's own there.
        const string nourEmail = "cx36a-reach-nour@example.test";
        using var nour = await N9a1TraineeAsync(house.TenantId, nourEmail, "Nour", "Fares", address: "192.0.2.40");
        var nours = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(nour.Client, "Wall sit", "Strength", "Seconds"));
        var nourThere = await InviteAndAcceptAsync(zeina, nour.Client, nourEmail, newAccount: false);
        await CreateFreeTrainingEnrollmentAsync(zeina, nourThere, today);
        SetTenant(nour.Client, zeinaSpace);
        await CX36AssertStatusAsync(await CX36AddAsync(nour.Client, "Walk", "Conditioning", "Minutes"), HttpStatusCode.NotFound);
        await CX36AssertStatusAsync(
            await T11aChangeAsync(nour.Client, nours.ExerciseId, new { name = "Wall sit", version = nours.Version, logging = "Minutes" }),
            HttpStatusCode.NotFound);
        SetTenant(nour.Client, house.TenantId);
        Assert.AreEqual(ExerciseLogging.Seconds, (await T11aListAsync(nour.Client)).Exercises.Single().Logging);

        // Two changes sent at once under one version: one is kept, the other is told the exercise changed.
        await RefreshCsrfAsync(lina.Client);
        var first = lina.Client.PutAsJsonAsync($"{CX36OwnUrl}/{walk.ExerciseId}", new { name = "Incline walk", version = walk.Version, logging = "Seconds" });
        var second = lina.Client.PutAsJsonAsync($"{CX36OwnUrl}/{walk.ExerciseId}", new { name = "Treadmill walk", version = walk.Version, logging = "Reps" });
        var answers = await Task.WhenAll(first, second);
        CollectionAssert.AreEquivalent(
            new[] { HttpStatusCode.OK, HttpStatusCode.Conflict },
            answers.Select(answer => answer.StatusCode).ToArray());
        var loser = answers.Single(answer => answer.StatusCode == HttpStatusCode.Conflict);
        Assert.AreEqual(("concurrency_conflict", "The exercise was changed by another request."), await A7ConflictAsync(loser));
        var kept = (await T11aListAsync(lina.Client)).Exercises.Single();
        Assert.IsTrue(
            (kept.Name, kept.Logging) is ("Incline walk", ExerciseLogging.Seconds) or ("Treadmill walk", ExerciseLogging.Reps),
            $"{kept.Name} {kept.Logging}");

        // A trainee Max coaches adds one with a way as LIB-008 lets them.
        await N9c5OnMaxAsync(max, jad);
        var hold = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(jad.Client, "Dead hang", "Strength", "Seconds"));
        Assert.AreEqual(ExerciseLogging.Seconds, hold.Logging);

        // A trainee who left is refused before any code; back on a new record, the old record's exercise is missing and
        // a new one takes its way.
        await N9a1LeaveAsync(lina.Client, "Trying it alone");
        await CX36AssertStatusAsync(await CX36AddAsync(lina.Client, "Bike", "Conditioning", "Minutes"), HttpStatusCode.Forbidden);
        await CX36AssertStatusAsync(
            await T11aChangeAsync(lina.Client, kept.ExerciseId, new { name = kept.Name, version = kept.Version, logging = "Minutes" }),
            HttpStatusCode.Forbidden);
        N9b1PNextHouseWeek();
        var back = await N9a1SignUpAsync(lina.Client, email, "Lina", "Saad");
        await CX36AssertStatusAsync(back, HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<N9a1Answer>(back)).Joined);
        await CX36AssertStatusAsync(
            await T11aChangeAsync(lina.Client, kept.ExerciseId, new { name = kept.Name, version = kept.Version, logging = "Minutes" }),
            HttpStatusCode.NotFound);
        var bike = await N9b2AOkAsync<OwnExerciseView>(CX36AddAsync(lina.Client, "Bike", "Conditioning", "Minutes"));
        Assert.AreEqual(("Bike Minutes", 1), ($"{bike.Name} {bike.Logging}", (await T11aListAsync(lina.Client)).Exercises.Count));
    }

    // ---------- helpers ----------

    /// <summary>An exercise as the library page saves one, with <c>logging</c> only when one is given.</summary>
    private static Dictionary<string, object?> CX36Body(string name, string? logging, uint? version = null)
    {
        var body = new Dictionary<string, object?>
        {
            ["name"] = name,
            ["instructions"] = null,
            ["equipment"] = "Bodyweight",
            ["movementPattern"] = "Other",
            ["classification"] = "Strength",
            ["muscles"] = new[] { new { muscle = "Abdominals", role = "Primary" } },
            ["tags"] = Array.Empty<string>(),
            ["alternatives"] = Array.Empty<object>(),
            ["mediaAssetIds"] = Array.Empty<Guid>(),
        };
        if (logging is not null)
        {
            body["logging"] = logging;
        }

        if (version is { } kept)
        {
            body["version"] = kept;
        }

        return body;
    }

    private static async Task<HttpResponseMessage> CX36PostAsync(HttpClient staff, string url, object body)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PostAsJsonAsync(url, body);
    }

    private static Task<HttpResponseMessage> CX36CreateAsync(HttpClient staff, string name, string? logging) =>
        CX36PostAsync(staff, "/api/exercises/", CX36Body(name, logging));

    private static async Task<HttpResponseMessage> CX36UpdateAsync(
        HttpClient staff,
        Guid exerciseId,
        string name,
        string? logging,
        uint version)
    {
        await RefreshCsrfAsync(staff);
        return await staff.PutAsJsonAsync($"/api/exercises/{exerciseId}", CX36Body(name, logging, version));
    }

    private static async Task<ExerciseView> CX36SavedAsync(HttpResponseMessage response)
    {
        await CX36AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<ExerciseView>(response);
    }

    private static Task<ExerciseView> CX36ReadAsync(HttpClient staff, Guid exerciseId) =>
        ReadSliceAsync<ExerciseView>(staff, $"/api/exercises/{exerciseId}");

    /// <summary>An exercise of one's own added as the picker's form adds one, with <c>logging</c> or without.</summary>
    private static async Task<HttpResponseMessage> CX36AddAsync(HttpClient client, string name, string type, string? logging)
    {
        await RefreshCsrfAsync(client);
        return logging is null
            ? await client.PostAsJsonAsync(CX36OwnUrl, new { name, type })
            : await client.PostAsJsonAsync(CX36OwnUrl, new { name, type, logging });
    }

    private static Task CX36AssertStatusAsync(HttpResponseMessage response, HttpStatusCode status) =>
        AssertStatusAsync(response, status);

    /// <summary>How many library exercises (none of one's own) a workspace holds.</summary>
    private Task<long> CX36LibraryRowsAsync(Guid tenantId) => A7ScalarAsync(
        $"""SELECT count(*) FROM exercise_library."Exercises" WHERE "TenantId" = '{tenantId}' AND "OwnerClientProfileId" IS NULL""");

    /// <summary>A workspace's library exercises, one line each, "name way", in order of name.</summary>
    private async Task<string[]> CX36WaysInAsync(Guid tenantId)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var exercises = await dbContext.Exercises.IgnoreQueryFilters().AsNoTracking()
            .Where(exercise => exercise.TenantId == tenantId && exercise.OwnerClientProfileId == null)
            .Select(exercise => new { exercise.Name, exercise.NormalizedName, exercise.Logging })
            .ToListAsync();
        return
        [
            .. exercises
                .OrderBy(exercise => exercise.NormalizedName, StringComparer.Ordinal)
                .Select(exercise => $"{exercise.Name} {exercise.Logging}"),
        ];
    }
}
