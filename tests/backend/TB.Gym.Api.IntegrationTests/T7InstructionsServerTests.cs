using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T7, instructions where the lifting happens (TRN-012): an assigned program keeps how to do
/// each of its lifts, prescribed and approved swaps alike, as the library read when the lift came into it, so a later
/// library edit never reaches it; the client's workout reads the copy of the lift actually done, the swapped one after a
/// swap, on Today, Upcoming and the coach's detail; Edit weeks, Replace session and Build next block copy only lifts new
/// to the program; the house's Start copies as Assign program does; a workout of one's own reads the pool as it is now,
/// as its demos are (MED-017); the copies stay in their workspace and are append-only in the database; and the migration
/// backfills running and coming programs only and refuses a revert that would lose a copy. Every name and address here is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T7TodayUrl = "/api/training/me/today";
    private const string T7TableSql =
        """SELECT count(*) FROM information_schema.tables WHERE table_schema = 'training' AND table_name = 'ProgramExerciseInstructions'""";
    private const string T7LiftText = "Brace before you unrack.\nSit between the hips.\nDrive the floor away.";
    private const string T7SwapText = "Front foot flat.\nBack knee to the floor.";

    // ---------- 1. the program's copy, a swap's copy, and the three reads ----------

    /// <summary>
    /// A program assigned keeps each lift's words as the library had them: a coach's later rewrite of the lift and of its
    /// swap reaches neither Today before the start nor the running workout; the client who swaps reads the swap's words,
    /// and the lift's again on swapping back; Upcoming's unfinished workout and the coach's detail read the swap's words
    /// too; and a program assigned after the rewrite copies the library as it is then.
    /// </summary>
    [TestMethod]
    public async Task T7AnAssignedProgramKeepsHowToDoEachLiftAndALaterLibraryEditNeverReachesIt()
    {
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t7-copy-coach@example.test", "Rania Khoury", "T7 Copy Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t7-copy-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await T7ResourcesAsync(coach, clientId, T7LiftText, T7SwapText);
        var block = await AssignAsync(coach, clientId, resources, TenantToday());

        // Before the start: the lift's words, line breaks kept; one copy for the lift and one for its swap.
        Assert.AreEqual(T7LiftText, (await T7TodayExerciseAsync(client)).Instructions);
        Assert.AreEqual(2L, await T7CopiesAsync(block.Id));

        // The coach rewrites both after the program was given: nothing of it reaches the program.
        await T7EditAsync(coach, resources.Exercise.Id, "T7 back squat", "Rewritten lift.", [resources.Alternative.Id]);
        await T7EditAsync(coach, resources.Alternative.Id, "T7 split squat", "Rewritten swap.", []);
        Assert.AreEqual(T7LiftText, (await T7TodayExerciseAsync(client)).Instructions);

        // Started, the workout reads the same copy; a swap reads the swap's, and swapping back the lift's.
        var (workout, day) = await A3StartTodayAsync(client);
        var started = day.Exercises.Single();
        Assert.AreEqual(T7LiftText, started.Instructions);
        var swapped = await A3SwapAsync(client, workout.Id, started.PerformanceId!.Value, resources.Alternative.Id, workout.Version);
        await AssertStatusAsync(swapped, HttpStatusCode.OK);
        var afterSwap = await T7TodayExerciseAsync(client);
        Assert.AreEqual(
            (true, resources.Alternative.Id, T7SwapText),
            (afterSwap.WasSubstituted, afterSwap.ActualExerciseId, afterSwap.Instructions));
        var back = await A3SwapAsync(client, workout.Id, started.PerformanceId!.Value, resources.Exercise.Id,
            (await ReadSlicePayloadAsync<WorkoutExecutionView>(swapped)).Version);
        await AssertStatusAsync(back, HttpStatusCode.OK);
        var afterBack = await T7TodayExerciseAsync(client);
        Assert.AreEqual((false, T7LiftText), (afterBack.WasSubstituted, afterBack.Instructions));
        var again = await A3SwapAsync(client, workout.Id, started.PerformanceId!.Value, resources.Alternative.Id,
            (await ReadSlicePayloadAsync<WorkoutExecutionView>(back)).Version);
        await AssertStatusAsync(again, HttpStatusCode.OK);

        // Another client's program, given after the rewrite, copies the library as it reads now.
        using var second = CreateClient();
        var secondId = await InviteAndAcceptAsync(coach, second, "t7-copy-second@example.test", true);
        SetTenant(second, tenant);
        await T7AssignAgainAsync(coach, secondId, resources, TenantToday());
        Assert.AreEqual("Rewritten lift.", (await T7TodayExerciseAsync(second)).Instructions);

        // A day on, Upcoming's unfinished workout and the coach's detail read the swap's copy.
        RequiredTestClock.Advance(TimeSpan.FromDays(1));
        var upcoming = await ReadSliceAsync<ClientTrainingUpcomingView>(client, "/api/training/me/upcoming");
        Assert.AreEqual(T7SwapText, upcoming.UnfinishedWorkouts.Single().Workout.Exercises.Single().Instructions);
        var detail = await ReadSliceAsync<CoachWorkoutDetailResult>(coach, $"/api/training/clients/{clientId}/workouts/{workout.Id}");
        Assert.AreEqual(T7SwapText, detail.Detail!.Workout.Exercises.Single().Instructions);
        Assert.AreEqual(2L, await T7CopiesAsync(block.Id), "Nothing was copied again.");
    }

    /// <summary>
    /// A lift with no words when the program was given keeps none, even once the library gives it some, as its row stands
    /// for it. Replace session and Edit weeks copy only a lift new to the program, from the library as it reads then; a
    /// lift already in it keeps its first copy; Build next block, which brings in no new lift, copies nothing.
    /// </summary>
    [TestMethod]
    public async Task T7EditWeeksReplaceSessionAndNextBlockCopyOnlyLiftsNewToTheProgram()
    {
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t7-new-coach@example.test", "Karim Aoun", "T7 New Lifts Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t7-new-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await T7ResourcesAsync(coach, clientId, null, T7SwapText);
        var block = await AssignAsync(coach, clientId, resources, TenantToday());
        Assert.IsNull((await T7TodayExerciseAsync(client)).Instructions);
        Assert.AreEqual(
            ("NULL", T7SwapText),
            (await T7CopyAsync(block.Id, resources.Exercise.Id), await T7CopyAsync(block.Id, resources.Alternative.Id)));

        // The library gives the lift words, rewrites the swap's, and gains two lifts the program does not hold yet.
        await T7EditAsync(coach, resources.Exercise.Id, "T7 back squat", "Written after.", [resources.Alternative.Id]);
        await T7EditAsync(coach, resources.Alternative.Id, "T7 split squat", "Swap rewritten.", []);
        var hinge = await CreateExerciseAsync(coach, "T7 Romanian deadlift", [], [], "Soft knees.\nHips back.");
        var thrust = await CreateExerciseAsync(coach, "T7 hip thrust", [], [], "Chin tucked.");

        // Replace session: week 2's session gains the hinge.
        var program = await ReadSliceAsync<TrainingMesocycleView>(coach, P2MesocycleUrl(block.Id));
        var target = program.Weeks.Single(week => week.WeekNumber == 2).Sessions.Single();
        var replacement = P3bRequest(target);
        replacement = replacement with { Exercises = [.. replacement.Exercises, T7DirectLift(hinge.Id, 2)] };
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PutAsJsonAsync(
                $"/api/training/mesocycles/{block.Id}/sessions/{target.Id}",
                new ReplaceTrainingSessionRequest(replacement, program.Version),
                SliceReadJson),
            HttpStatusCode.OK);
        Assert.AreEqual(
            (3L, "NULL", T7SwapText, "Soft knees.\nHips back."),
            (await T7CopiesAsync(block.Id), await T7CopyAsync(block.Id, resources.Exercise.Id),
                await T7CopyAsync(block.Id, resources.Alternative.Id), await T7CopyAsync(block.Id, hinge.Id)));

        // Edit weeks: week 2's session also gains the thrust; the hinge, already held, keeps its first copy.
        await T7EditAsync(coach, hinge.Id, "T7 Romanian deadlift", "Hinge rewritten.", []);
        program = await ReadSliceAsync<TrainingMesocycleView>(coach, P2MesocycleUrl(block.Id));
        var grid = P3bGrid(program, TenantToday());
        var second = grid.Single(week => week.WeekId == program.Weeks.Single(item => item.WeekNumber == 2).Id);
        var edited = second.Sessions.Single();
        grid[Array.IndexOf(grid, second)] = second with
        {
            Sessions =
            [
                edited with
                {
                    Session = edited.Session with
                    {
                        Exercises = [.. edited.Session.Exercises, T7DirectLift(thrust.Id, edited.Session.Exercises.Count + 1)],
                    },
                },
            ],
        };
        var preview = await P3bPreviewOkAsync(coach, program, grid);
        program = await P3bApplyOkAsync(coach, program, grid, preview.PreviewHash);
        Assert.AreEqual(
            (4L, "NULL", "Soft knees.\nHips back.", "Chin tucked."),
            (await T7CopiesAsync(block.Id), await T7CopyAsync(block.Id, resources.Exercise.Id),
                await T7CopyAsync(block.Id, hinge.Id), await T7CopyAsync(block.Id, thrust.Id)));

        // Build next block copies the program's own weeks: no new lift, no new copy.
        var source = program.Weeks.Single(week => week.WeekNumber == 1);
        var next = await P3PreviewOkAsync(coach, program, [source.Id], 1, rpe: 0.5m);
        await P3ApplyOkAsync(coach, program, [source.Id], 1, next.PreviewHash, rpe: 0.5m);
        Assert.AreEqual(4L, await T7CopiesAsync(block.Id));

        // Today still reads the lift's first copy: none.
        Assert.IsNull((await T7TodayExerciseAsync(client)).Instructions);
    }

    /// <summary>
    /// Two replacements of one session sent at once under the same version, each bringing in the same new lift: one is
    /// saved, the other is a conflict (never a server error), and the lift is copied once.
    /// </summary>
    [TestMethod]
    public async Task T7TwoReplacementsAtOnceCopyANewLiftOnceAndTheOtherIsAConflict()
    {
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "t7-race-coach@example.test", "Hala Saab", "T7 Race Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t7-race-client@example.test", true);
        var resources = await T7ResourcesAsync(coach, clientId, T7LiftText, T7SwapText);
        var block = await AssignAsync(coach, clientId, resources, TenantToday());
        var hinge = await CreateExerciseAsync(coach, "T7 race deadlift", [], [], "Hips back.");
        var program = await ReadSliceAsync<TrainingMesocycleView>(coach, P2MesocycleUrl(block.Id));
        var target = program.Weeks.Single(week => week.WeekNumber == 2).Sessions.Single();
        var replacement = P3bRequest(target);
        replacement = replacement with { Exercises = [.. replacement.Exercises, T7DirectLift(hinge.Id, 2)] };

        await RefreshCsrfAsync(coach);
        var answers = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => coach.PutAsJsonAsync(
            $"/api/training/mesocycles/{block.Id}/sessions/{target.Id}",
            new ReplaceTrainingSessionRequest(replacement, program.Version),
            SliceReadJson)));
        CollectionAssert.AreEquivalent(
            new[] { HttpStatusCode.OK, HttpStatusCode.Conflict },
            answers.Select(item => item.StatusCode).ToArray());
        Assert.AreEqual((3L, "Hips back."), (await T7CopiesAsync(block.Id), await T7CopyAsync(block.Id, hinge.Id)));
    }

    // ---------- 2. the house's Start, and a workout of one's own ----------

    /// <summary>
    /// The house's Start makes the program by the same snapshot step as Assign program: it copies the lift's words, and a
    /// staff rewrite afterwards reaches neither the session still to start nor the running workout.
    /// </summary>
    [TestMethod]
    public async Task T7TheHousesStartCopiesHowToDoEachLiftAndAStaffEditAfterwardsStaysOut()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("t7-house-start");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "t7-house-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(house.Owner, "T7 House Squat", [], [], "Feet under the hips.\nSit tall.");
        var version = await PublishProgramAsync(
            house.Owner,
            N9c3SProgram("T7 House Block", squat.Id, [[0]], N9c3SDirectSet(1)));
        await N9c3SOfferAsync(house.Owner, version.TemplateId);
        var started = await N9c3SStartedAsync(talia.Client, (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single());
        Assert.AreEqual(1L, await T7CopiesAsync(started.ProgramId));

        await T7EditAsync(house.Owner, squat.Id, "T7 House Squat", "Staff rewrite.", []);
        Assert.AreEqual("Feet under the hips.\nSit tall.", (await T7TodayExerciseAsync(talia.Client)).Instructions);
        var (_, day) = await A3StartTodayAsync(talia.Client);
        Assert.AreEqual("Feet under the hips.\nSit tall.", day.Exercises.Single().Instructions);
    }

    /// <summary>
    /// A workout of one's own holds no copy: it reads each exercise's words from the pool as it is now, as it reads its
    /// demos (MED-017). A staff rewrite shows on the next read, an exercise with none reads none, and an exercise taken
    /// out of use reads none, as its demos close.
    /// </summary>
    [TestMethod]
    public async Task T7AWorkoutOfOnesOwnReadsHowToDoEachExerciseFromThePoolAsItIsNow()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t7-own", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "t7-own-dalia@example.test", address: "203.0.113.171");
        var workout = await N9b2DOwnWorkoutAsync(trainee.Client, (library.Squat.Id, 1), (library.Hold.Id, 1));
        Assert.AreEqual(
            ("Brace, then sit between the hips.", (string?)null),
            (workout.Exercises[0].Instructions, workout.Exercises[1].Instructions));

        var rewritten = await T7EditAsync(house.Coach!, library.Squat.Id, "Back Squat", "Brace.\nSit.\nStand.", []);
        Assert.AreEqual("Brace.\nSit.\nStand.", (await N9b2ACarryOnAsync(trainee.Client)).Exercises[0].Instructions);

        await N9b1PSetArchivedAsync(house.Coach!, library.Squat.Id, archived: true, rewritten.Version);
        var after = await N9b2ACarryOnAsync(trainee.Client);
        Assert.AreEqual((library.Squat.Id, (string?)null), (after.Exercises[0].ExerciseId, after.Exercises[0].Instructions));
    }

    // ---------- 3. its workspace, and the database ----------

    /// <summary>
    /// One person, a client of two coaches, each program holding its own coach's words: under each workspace's header the
    /// read carries that workspace's words alone, and another coach reaches neither copy.
    /// </summary>
    [TestMethod]
    public async Task T7HowToDoALiftStaysInItsWorkspace()
    {
        using var coachA = CreateClient();
        var workspaceA = await RegisterCoachAsync(coachA, "t7-tenant-a@example.test", "Maya Haddad", "T7 Workspace A");
        using var shared = CreateClient();
        var clientA = await InviteAndAcceptAsync(coachA, shared, "t7-tenant-shared@example.test", newAccount: true);
        await AssignAsync(coachA, clientA, await T7ResourcesAsync(coachA, clientA, "Workspace A words.", null), TenantToday());
        using var coachB = CreateClient();
        var workspaceB = await RegisterCoachAsync(coachB, "t7-tenant-b@example.test", "Nadim Saad", "T7 Workspace B");
        var clientB = await InviteAndAcceptAsync(coachB, shared, "t7-tenant-shared@example.test", newAccount: false);
        await AssignAsync(coachB, clientB, await T7ResourcesAsync(coachB, clientB, "Workspace B words.", null), TenantToday());

        SetTenant(shared, workspaceA);
        var rawA = await shared.GetStringAsync(T7TodayUrl);
        Assert.AreEqual("Workspace A words.", (await T7TodayExerciseAsync(shared)).Instructions);
        Assert.DoesNotContain("Workspace B words.", rawA);
        SetTenant(shared, workspaceB);
        var rawB = await shared.GetStringAsync(T7TodayUrl);
        Assert.AreEqual("Workspace B words.", (await T7TodayExerciseAsync(shared)).Instructions);
        Assert.DoesNotContain("Workspace A words.", rawB);

        var (workout, _) = await A3StartTodayAsync(shared);
        await AssertStatusAsync(
            await coachA.GetAsync($"/api/training/clients/{clientB}/workouts/{workout.Id}"),
            HttpStatusCode.NotFound);
    }

    /// <summary>
    /// The database keeps one copy per program and exercise, never rewritten or deleted, in its own workspace: an update
    /// and a delete are refused (55000), a second copy of a lift is refused (23505), a copy naming another workspace's
    /// exercise is refused by the foreign key (23503), and blank words by the check (23514).
    /// </summary>
    [TestMethod]
    public async Task T7TheDatabaseKeepsOneCopyPerProgramAndExerciseNeverChangedAndInItsWorkspace()
    {
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t7-db-coach@example.test", "Joelle Fares", "T7 Database Gym");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t7-db-client@example.test", true);
        var resources = await T7ResourcesAsync(coach, clientId, T7LiftText, T7SwapText);
        var block = await AssignAsync(coach, clientId, resources, TenantToday());
        using var other = CreateClient();
        await RegisterCoachAsync(other, "t7-db-other@example.test", "Omar Nassar", "T7 Other Gym");
        var foreign = await CreateExerciseAsync(other, "T7 foreign squat", [], [], "Not yours.");
        var unused = await CreateExerciseAsync(coach, "T7 unused squat", [], [], "Unused.");

        foreach (var sql in new[]
        {
            $"""UPDATE training."ProgramExerciseInstructions" SET "Text" = 'Changed.' WHERE "MesocycleId" = '{block.Id}'""",
            $"""DELETE FROM training."ProgramExerciseInstructions" WHERE "MesocycleId" = '{block.Id}'""",
        })
        {
            Assert.AreEqual("55000", (await A7RefusedAsync(sql)).SqlState);
        }

        Assert.AreEqual("23505", (await A7RefusedAsync(T7InsertSql(tenant, block.Id, resources.Exercise.Id, "'Again.'"))).SqlState);
        var crossed = await A7RefusedAsync(T7InsertSql(tenant, block.Id, foreign.Id, "'Crossed.'"));
        Assert.AreEqual(
            ("23503", "FK_ProgramExerciseInstructions_Exercises_TenantId_ExerciseId"),
            (crossed.SqlState, crossed.ConstraintName));
        var blank = await A7RefusedAsync(T7InsertSql(tenant, block.Id, unused.Id, "'   '"));
        Assert.AreEqual(("23514", "CK_ProgramExerciseInstructions_Text"), (blank.SqlState, blank.ConstraintName));
        Assert.AreEqual(
            (2L, T7LiftText),
            (await T7CopiesAsync(block.Id), await T7CopyAsync(block.Id, resources.Exercise.Id)));
    }

    /// <summary>
    /// The migration: while every copy is one Up would rebuild as it is, it reverts and the copies are gone; applied again,
    /// a running program and one still to come get a copy of each lift and swap as the library reads then, and a stopped
    /// one gets none, so it shows none. Once a copy is one Up would not rebuild (here the library changed after it), a
    /// revert is refused with a plain message, keeps everything and stays applied (ADR 0040).
    /// </summary>
    [TestMethod]
    public async Task T7TheMigrationCopiesRunningAndComingProgramsOnlyAndRefusesToLoseACopy()
    {
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t7-migration-coach@example.test", "Lina Aoun", "T7 Migration Gym");
        using var running = CreateClient();
        var runningId = await InviteAndAcceptAsync(coach, running, "t7-migration-running@example.test", true);
        SetTenant(running, tenant);
        var resources = await T7ResourcesAsync(coach, runningId, T7LiftText, null);
        var runningBlock = await AssignAsync(coach, runningId, resources, TenantToday());
        using var coming = CreateClient();
        var comingId = await InviteAndAcceptAsync(coach, coming, "t7-migration-coming@example.test", true);
        var comingBlock = await T7AssignAgainAsync(coach, comingId, resources, TenantToday().AddDays(14));
        using var stopped = CreateClient();
        var stoppedId = await InviteAndAcceptAsync(coach, stopped, "t7-migration-stopped@example.test", true);
        var stoppedBlock = await T7AssignAgainAsync(coach, stoppedId, resources, TenantToday());

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_ProgramExerciseInstructions", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_WeightUnitAskedOnce", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // Every copy is one Up would rebuild: the revert drops the table. Nothing asks the API anything until it is back;
        // the program is stopped and the library rewritten in the database itself meanwhile.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(T7TableSql));
        await T7RunAsync($"""UPDATE training."Mesocycles" SET "Status" = 'Cancelled', "BlocksPrimaryOverlap" = false WHERE "Id" = '{stoppedBlock.Id}'""");
        await T7RunAsync($"""UPDATE exercise_library."Exercises" SET "Instructions" = 'Read at the migration.' WHERE "Id" = '{resources.Exercise.Id}'""");

        await migrator.MigrateAsync(migration);
        Assert.AreEqual(
            (2L, 2L, 0L),
            (await T7CopiesAsync(runningBlock.Id), await T7CopiesAsync(comingBlock.Id), await T7CopiesAsync(stoppedBlock.Id)));
        Assert.AreEqual(
            ("Read at the migration.", "NULL"),
            (await T7CopyAsync(runningBlock.Id, resources.Exercise.Id), await T7CopyAsync(runningBlock.Id, resources.Alternative.Id)));
        Assert.AreEqual("55000", (await A7RefusedAsync(
            $"""DELETE FROM training."ProgramExerciseInstructions" WHERE "MesocycleId" = '{runningBlock.Id}'""")).SqlState);

        // The API reads the newest model, so the migrations after this one go back on before it is asked.
        await migrator.MigrateAsync();
        Assert.AreEqual("Read at the migration.", (await T7TodayExerciseAsync(running)).Instructions);

        // The library changes again: the copies are now ones Up would not rebuild as they are, so a revert is refused,
        // rolled back, and the copies stay as they were. Npgsql counts 55000 as transient, so the retrying strategy
        // hands over PostgreSQL's refusal inside its own.
        await T7EditAsync(coach, resources.Exercise.Id, "T7 back squat", "Changed after the copy.", [resources.Alternative.Id]);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as Npgsql.PostgresException ?? thrown.InnerException as Npgsql.PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual(
            ("55000", "Programs keep how to do their exercises as they were given; roll forward instead of reverting this migration."),
            (refused.SqlState, refused.MessageText));
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(
            (1L, 4L, "Read at the migration."),
            (await A7ScalarAsync(T7TableSql), await A7ScalarAsync("""SELECT count(*) FROM training."ProgramExerciseInstructions" """),
                await T7CopyAsync(runningBlock.Id, resources.Exercise.Id)));
        // The migrations after this one may have gone back before the refusal: they go on again before the API is asked.
        await migrator.MigrateAsync();
        Assert.AreEqual("Read at the migration.", (await T7TodayExerciseAsync(running)).Instructions);
    }

    // ---------- helpers ----------

    /// <summary>A lift and its approved swap with the words given, a max, a two-week program of the lift, and a plan.</summary>
    private static async Task<TrainingResources> T7ResourcesAsync(
        HttpClient coach,
        Guid clientId,
        string? liftText,
        string? swapText)
    {
        var enrollment = await CreateTrainingEnrollmentAsync(coach, clientId, TenantToday(), 8);
        var alternative = await CreateExerciseAsync(coach, "T7 split squat", [], [], swapText);
        var exercise = await CreateExerciseAsync(coach, "T7 back squat", [alternative.Id], [], liftText);
        var max = await RecordWorkingMaxAsync(coach, clientId, exercise.Id, 100m);
        var template = await CreateTemplateWithWeeksAsync(coach, exercise.Id, alternative.Id, 2);
        return new TrainingResources(enrollment, null, alternative, exercise, max, template);
    }

    /// <summary>The same program given to another client of the coach, with a plan and a max of their own.</summary>
    private static async Task<ScenarioMesocycle> T7AssignAgainAsync(
        HttpClient coach,
        Guid clientId,
        TrainingResources resources,
        DateOnly start)
    {
        var enrollment = await CreateTrainingEnrollmentAsync(coach, clientId, TenantToday(), 8);
        var max = await RecordWorkingMaxAsync(coach, clientId, resources.Exercise.Id, 100m);
        return await AssignAsync(coach, clientId, resources with { Enrollment = enrollment, Max = max }, start);
    }

    /// <summary>The library's editor saves an exercise with new words; the answer carries the version.</summary>
    private static async Task<ExerciseView> T7EditAsync(
        HttpClient staff,
        Guid exerciseId,
        string name,
        string? instructions,
        Guid[] alternatives)
    {
        var current = await ReadSliceAsync<ExerciseView>(staff, $"/api/exercises/{exerciseId}");
        await RefreshCsrfAsync(staff);
        var response = await staff.PutAsJsonAsync($"/api/exercises/{exerciseId}", new
        {
            name,
            instructions,
            equipment = current.Equipment.ToString(),
            movementPattern = current.MovementPattern.ToString(),
            classification = current.Classification.ToString(),
            muscles = current.Muscles.Select(item => new { muscle = item.Muscle.ToString(), role = item.Role.ToString() }).ToArray(),
            tags = current.Tags,
            alternatives = alternatives.Select(id => new { exerciseId = id, note = "Coach-approved" }).ToArray(),
            mediaAssetIds = current.MediaAssetIds,
            version = current.Version,
            typeName = current.TypeName,
        });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<ExerciseView>(response);
    }

    /// <summary>A lift of one typed 60 kg set of five, which needs no max.</summary>
    private static ExercisePrescriptionRequest T7DirectLift(Guid exerciseId, int position) =>
        new(exerciseId, position, false, PrescriptionModificationPolicy.Locked, null, [],
        [
            new SetPrescriptionRequest(1, TrainingSetType.Normal, 5, 5, TrainingLoadStrategy.Direct, 60m,
                TrainingLoadUnit.Kilogram, null, null, 8m, null, ExertionDisplayPreference.Rpe, 120, null, null),
        ]);

    /// <summary>Today's one workout's one exercise, as the client reads it.</summary>
    private static async Task<ClientExerciseView> T7TodayExerciseAsync(HttpClient client) =>
        (await ReadSliceAsync<ClientTrainingDayResult>(client, T7TodayUrl)).Workouts.Single().Exercises.Single();

    private async Task<long> T7CopiesAsync(Guid mesocycleId) =>
        await A7ScalarAsync($"""SELECT count(*) FROM training."ProgramExerciseInstructions" WHERE "MesocycleId" = '{mesocycleId}'""");

    /// <summary>The program's copy of a lift's words, "NULL" for a copy with none; fails when there is no copy.</summary>
    private async Task<string> T7CopyAsync(Guid mesocycleId, Guid exerciseId)
    {
        await using var connection = new Npgsql.NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT coalesce("Text", 'NULL') FROM training."ProgramExerciseInstructions" WHERE "MesocycleId" = @program AND "ExerciseId" = @exercise""";
        command.Parameters.AddWithValue("program", mesocycleId);
        command.Parameters.AddWithValue("exercise", exerciseId);
        return await command.ExecuteScalarAsync() is { } text
            ? Convert.ToString(text, CultureInfo.InvariantCulture)!
            : throw new AssertFailedException("The program holds no copy of that lift.");
    }

    private async Task T7RunAsync(string sql)
    {
        await using var connection = new Npgsql.NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        await command.ExecuteNonQueryAsync();
    }

    private static string T7InsertSql(Guid tenantId, Guid mesocycleId, Guid exerciseId, string text) =>
        $"""
        INSERT INTO training."ProgramExerciseInstructions" ("Id", "TenantId", "MesocycleId", "ExerciseId", "Text")
        VALUES (uuidv7(), '{tenantId}', '{mesocycleId}', '{exerciseId}', {text})
        """;
}
