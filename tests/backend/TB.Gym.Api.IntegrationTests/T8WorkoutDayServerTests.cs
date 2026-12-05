using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T8: the day a workout was done (`WorkoutDay` v1, TRN-035) and what comes next. A workout keeps
/// the day it started, in its program's zone, and history, records, the coach's history of a lift and last time read it,
/// while the week and the coach keep a session on its planned day; a session done early is neither next nor on Today's
/// list again on its own day (the second review's R1 and R2); last time reads the latest day holding a logged set (E23);
/// each side writes at most 30 notes on a workout, counted under the workout's lock, and a client's read carries the
/// newest 60 (X2); the migration fills the day of every workout that was started before it.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T8Zone = "Asia/Beirut";

    /// <summary>
    /// SR1 and SR2: a trainee does Monday's session early, on Saturday. History, the records and the coach's history of
    /// the lift date it Saturday, history keeping Monday beside it; Upcoming names Wednesday's session next; the week
    /// counts it as trained on Saturday and done on Monday, which lies in the next calendar week; on Monday Today does not
    /// list it again, and last time for Wednesday's session is Saturday's.
    /// </summary>
    [TestMethod]
    public async Task T8ASessionDoneEarlyIsDatedTheDayItWasDoneAndIsNeitherNextNorOnTodayAgain()
    {
        var first = N9b1FStartAtMidday();
        var saturday = first.AddDays(((int)DayOfWeek.Saturday - (int)first.DayOfWeek + 7) % 7);
        N9b1FSetHouseDay(saturday);
        var monday = saturday.AddDays(2);
        using var space = await N9c1OpenAsync("t8-early", withCoach: true);
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "t8-early-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(house.Owner, "T8 Early Squat", [], []);
        var version = await PublishProgramAsync(
            house.Owner,
            N9c3SProgram("T8 Early Block", squat.Id, [[0, 2, 4]], N9c3SDirectSet(1)));
        await N9c3SOfferAsync(house.Owner, version.TemplateId);
        await N9c3SStartedAsync(talia.Client, (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single());
        var byDay = (await N9c3SSessionsAsync(talia.Client))
            .ToDictionary(item => item.ScheduledDate.DayNumber - saturday.DayNumber, item => item.SessionId);
        Assert.AreEqual((Guid?)byDay[2], (await T8UpcomingAsync(talia.Client)).NextSession?.SessionId);

        // Saturday: Monday's session is started early, a set logged, and finished.
        var starting = await N9c3SSessionAsync(talia.Client, byDay[2]);
        await AssertStatusAsync(starting, HttpStatusCode.OK);
        var early = await ReadSlicePayloadAsync<WorkoutExecutionView>(starting);
        var set = (await N9b2ATodayAsync(talia.Client)).Workouts
            .Single(item => item.SessionId == byDay[2]).Exercises.Single().Sets[0];
        var saved = await A3LogAsync(talia.Client, early.Id, set.PerformanceId!.Value, 5, 60m, null, early.Version);
        await A3FinishAsync(talia.Client, early.Id, saved.ExecutionVersion);

        // R2: what comes next is Wednesday's session, not the one just done.
        var upcoming = await T8UpcomingAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)byDay[4], (DateOnly?)saturday.AddDays(4)),
            (upcoming.NextSession?.SessionId, upcoming.NextSession?.Date));

        // R1: the day it was done is Saturday wherever a workout is dated; history keeps Monday beside it.
        var item = (await T8HistoryAsync(talia.Client)).Items.Single();
        Assert.AreEqual((early.Id, monday, saturday), (item.WorkoutExecutionId, item.Date, item.StartedOn));
        Assert.AreEqual(
            (saturday, saturday),
            ((await T8RecordsAsync(talia.Client, "/api/training/me/personal-records")).Items.Single().Date,
                (await T8RecordsAsync(house.Coach!, $"/api/training/clients/{talia.ProfileId}/personal-records")).Items.Single().Date));
        var lift = await ReadSliceAsync<ExerciseHistoryPage>(
            house.Coach!, $"/api/training/clients/{talia.ProfileId}/exercises/{squat.Id}/history");
        Assert.AreEqual((1, early.Id, saturday), (lift.Total, lift.Items.Single().WorkoutExecutionId, lift.Items.Single().Date));

        // The week: trained on Saturday; Monday lies in the next calendar week, where it counts as done.
        var week = await T8WeekAsync(talia.Client);
        Assert.AreEqual("1 0 0 1", T8Day(week, saturday));
        Assert.IsFalse(week.Days.Any(day => day.Date == monday), "Monday lies in the next calendar week.");
        Assert.AreEqual(1, week.Days.Sum(day => day.Trained));

        // Monday: Today leaves out the session done on Saturday, the week counts it done that day, Wednesday is next.
        N9b1FSetHouseDay(monday);
        Assert.IsEmpty((await N9b2ATodayAsync(talia.Client)).Workouts, "A session done before its day is not listed again on it.");
        Assert.AreEqual("1 1 0 0", T8Day(await T8WeekAsync(talia.Client), monday));
        Assert.AreEqual((Guid?)byDay[4], (await T8UpcomingAsync(talia.Client)).NextSession?.SessionId);

        // Wednesday: last time for its lift is Saturday's workout.
        N9b1FSetHouseDay(saturday.AddDays(4));
        var wednesday = (await N9b2ATodayAsync(talia.Client)).Workouts.Single();
        Assert.AreEqual(byDay[4], wednesday.SessionId);
        var lastTime = wednesday.Exercises.Single().PreviousPerformance;
        Assert.AreEqual(((DateOnly?)saturday, "60x5"), (lastTime?.Date, N9c3SLastTime(lastTime)));
    }

    /// <summary>
    /// A coach's client does Monday's session late, on Wednesday: history dates it Wednesday "planned for" Monday, the
    /// records and the coach's history of the lift say Wednesday, and the week and the program keep it on Monday. A
    /// workout started at 23:30 and finished after midnight stays on the day it started, and is not late.
    /// </summary>
    [TestMethod]
    public async Task T8ASessionDoneLateOrAcrossMidnightIsDatedTheDayItStarted()
    {
        var first = R61aStartAtMidday();
        var monday = first.AddDays(((int)DayOfWeek.Monday - (int)first.DayOfWeek + 7) % 7);
        N9b1FSetHouseDay(monday);
        var wednesday = monday.AddDays(2);
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t8-late-coach@example.test", "Coach", "T8 Late");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t8-late-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 3, monday);
        await AssignAsync(coach, clientId, resources, monday);

        // Wednesday: Monday's session is done now, late.
        N9b1FSetHouseDay(wednesday);
        var missed = (await T8ProgramAsync(client)).Weeks[0].Sessions.Single();
        Assert.AreEqual(ClientSessionState.Missed, missed.State);
        await RefreshCsrfAsync(client);
        var starting = await client.PostAsync($"/api/training/me/sessions/{missed.SessionId}/start", null);
        await AssertStatusAsync(starting, HttpStatusCode.OK);
        var late = await ReadSlicePayloadAsync<WorkoutExecutionView>(starting);
        var lateSet = (await T8UpcomingAsync(client)).UnfinishedWorkouts.Single().Workout.Exercises.Single().Sets[0];
        var saved = await A3LogAsync(client, late.Id, lateSet.PerformanceId!.Value, 5, 80m, null, late.Version);
        await A3FinishAsync(client, late.Id, saved.ExecutionVersion);

        var item = (await T8HistoryAsync(client)).Items.Single();
        Assert.AreEqual((monday, wednesday), (item.Date, item.StartedOn));
        Assert.AreEqual(
            (wednesday, wednesday),
            ((await T8RecordsAsync(client, "/api/training/me/personal-records")).Items.Single().Date,
                (await T8RecordsAsync(coach, $"/api/training/clients/{clientId}/personal-records")).Items.Single().Date));
        var lift = await ReadSliceAsync<ExerciseHistoryPage>(
            coach, $"/api/training/clients/{clientId}/exercises/{resources.Exercise.Id}/history");
        Assert.IsTrue(
            lift.Items.Count > 0 && lift.Items.All(row => row.WorkoutExecutionId == late.Id && row.Date == wednesday),
            "The coach's history of the lift dates it Wednesday.");
        var week = await T8WeekAsync(client);
        Assert.AreEqual(("1 1 0 0", "0 0 0 1"), (T8Day(week, monday), T8Day(week, wednesday)));
        var done = (await T8ProgramAsync(client)).Weeks[0].Sessions.Single();
        Assert.AreEqual(
            (ClientSessionState.Completed, monday, (DateOnly?)wednesday, true),
            (done.State, done.ScheduledDate, done.StartedOn, done.IsLate));

        // The next Monday: the session is started at 23:30 and finished at 00:30 on Tuesday.
        var nextMonday = monday.AddDays(7);
        T8SetLocal(nextMonday, 23, 30);
        var (acrossMidnight, day) = await A3StartTodayAsync(client);
        RequiredTestClock.Advance(TimeSpan.FromHours(1));
        saved = await A3LogAsync(
            client, acrossMidnight.Id, day.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 82.5m, null, acrossMidnight.Version);
        await A3FinishAsync(client, acrossMidnight.Id, saved.ExecutionVersion);

        var history = await T8HistoryAsync(client);
        Assert.AreEqual(
            $"{acrossMidnight.Id} {N9a1Day(nextMonday)} {N9a1Day(nextMonday)} | {late.Id} {N9a1Day(monday)} {N9a1Day(wednesday)}",
            string.Join(" | ", history.Items.Select(row => $"{row.WorkoutExecutionId} {N9a1Day(row.Date)} {N9a1Day(row.StartedOn)}")),
            "Newest first by the day each was done; the one across midnight stays on Monday.");
        week = await T8WeekAsync(client);
        Assert.AreEqual(("1 1 0 1", "0 0 0 0"), (T8Day(week, nextMonday), T8Day(week, nextMonday.AddDays(1))));
        var acrossSession = (await T8ProgramAsync(client)).Weeks[1].Sessions.Single();
        Assert.AreEqual(((DateOnly?)nextMonday, false), (acrossSession.StartedOn, acrossSession.IsLate));

        // Week 3: last time is the workout started on Monday the week before.
        N9b1FSetHouseDay(monday.AddDays(14));
        var weekThree = (await N9b2ATodayAsync(client)).Workouts.Single();
        var lastTime = weekThree.Exercises.Single().PreviousPerformance;
        Assert.AreEqual(((DateOnly?)nextMonday, (decimal?)82.5m), (lastTime?.Date, lastTime?.BestLoad));
    }

    /// <summary>
    /// E23: last time is the latest earlier day holding a logged set of the lift. A workout finished with the lift not
    /// logged does not blank it, and a set of reps alone counts, bringing no weight and no unit.
    /// </summary>
    [TestMethod]
    public async Task T8LastTimeSkipsAWorkoutWithNothingLoggedAndCountsASetOfRepsAlone()
    {
        var start = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t8-last-coach@example.test", "Coach", "T8 Last");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t8-last-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 4, start);
        await AssignAsync(coach, clientId, resources, start);

        // Week 1: 80 kg for 5. Week 2: finished with nothing logged.
        var (one, oneDay) = await A3StartTodayAsync(client);
        var saved = await A3LogAsync(client, one.Id, oneDay.Exercises.Single().Sets[0].PerformanceId!.Value, 5, 80m, null, one.Version);
        await A3FinishAsync(client, one.Id, saved.ExecutionVersion);
        N9b1FSetHouseDay(start.AddDays(7));
        var (two, _) = await A3StartTodayAsync(client);
        await A3FinishAsync(client, two.Id, two.Version);

        // Week 3: last time is week 1's, not blank. Its set is logged with reps alone.
        N9b1FSetHouseDay(start.AddDays(14));
        var (three, threeDay) = await A3StartTodayAsync(client);
        var weekThree = threeDay.Exercises.Single().PreviousPerformance;
        Assert.AreEqual(
            ((DateOnly?)start, (decimal?)80m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (int?)5),
            (weekThree?.Date, weekThree?.BestLoad, weekThree?.Unit, weekThree?.Repetitions));
        await RefreshCsrfAsync(client);
        var repsAlone = await client.PutAsJsonAsync(
            $"/api/training/me/workouts/{three.Id}/sets/{threeDay.Exercises.Single().Sets[0].PerformanceId}",
            new { repetitions = 8, load = (decimal?)null, loadUnit = (string?)null, rpe = (decimal?)null,
                isCompleted = true, clientNote = (string?)null, version = three.Version });
        await AssertStatusAsync(repsAlone, HttpStatusCode.OK);
        await A3FinishAsync(client, three.Id, (await ReadSlicePayloadAsync<WorkoutSetSaveView>(repsAlone)).ExecutionVersion);

        // Week 4: last time is week 3's set of 8, with no weight and no unit.
        N9b1FSetHouseDay(start.AddDays(21));
        var weekFour = (await N9b2ATodayAsync(client)).Workouts.Single().Exercises.Single().PreviousPerformance;
        Assert.AreEqual(
            ((DateOnly?)start.AddDays(14), (decimal?)null, (TrainingLoadUnit?)null, (int?)8),
            (weekFour?.Date, weekFour?.BestLoad, weekFour?.Unit, weekFour?.Repetitions));
    }

    /// <summary>
    /// X2: each side writes at most 30 notes on a workout, counted under the workout's lock: of two notes sent at once
    /// past the 29th, one lands and the other answers 409 <c>workout_note_limit</c>; the coach's room is their own; the
    /// cap holds once the workout is finished. Today and history then carry the newest 60 of a workout's notes, oldest
    /// first, however many an older workout holds.
    /// </summary>
    [TestMethod]
    public async Task T8EachSideWritesThirtyNotesAndTheClientReadsTheNewestSixty()
    {
        var start = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t8-notes-coach@example.test", "Coach", "T8 Notes");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t8-notes-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 2, start);
        await AssignAsync(coach, clientId, resources, start);
        var (workout, _) = await A3StartTodayAsync(client);
        var notesUrl = $"/api/training/workouts/{workout.Id}/notes";

        await RefreshCsrfAsync(client);
        for (var index = 1; index <= 29; index++)
        {
            await AssertStatusAsync(await client.PostAsJsonAsync(notesUrl, new { text = $"Note {index}" }), HttpStatusCode.OK);
        }

        // Two at once past the 29th: the first holds the lock at its insert, so the second waits, then counts 30.
        RequiredInsertBarrier.Arm("training.\"WorkoutNotes\"", 2);
        Task<HttpResponseMessage> firstNote;
        Task<HttpResponseMessage> secondNote;
        try
        {
            firstNote = client.PostAsJsonAsync(notesUrl, new { text = "Note 30" });
            await RequiredInsertBarrier.ArrivedAsync(1).WaitAsync(TimeSpan.FromSeconds(20));
            secondNote = client.PostAsJsonAsync(notesUrl, new { text = "Note 31" });
            Assert.AreNotSame(
                secondNote,
                await Task.WhenAny(secondNote, Task.Delay(TimeSpan.FromSeconds(2))),
                "The second note waits for the first one's lock on the workout.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(await firstNote, HttpStatusCode.OK);
        Assert.AreEqual(
            ("workout_note_limit", "You've added 30 notes to this workout, the most it holds."),
            await A7ConflictAsync(await secondNote));
        Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "The second note never reached its insert.");
        Assert.AreEqual(30L, await A7ScalarAsync(T8NotesSql(workout.Id, "Client")));

        // The coach's room is their own, and the cap holds on a finished workout.
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(await coach.PostAsJsonAsync(notesUrl, new { text = "Coach's note" }), HttpStatusCode.OK);
        var today = await N9b2ATodayAsync(client);
        await A3FinishAsync(client, workout.Id, today.Workouts.Single().ExecutionVersion!.Value);
        await RefreshCsrfAsync(client);
        Assert.AreEqual("workout_note_limit", (await A7ConflictAsync(await client.PostAsJsonAsync(notesUrl, new { text = "Late" }))).Code);
        Assert.AreEqual((30L, 1L), (await A7ScalarAsync(T8NotesSql(workout.Id, "Client")), await A7ScalarAsync(T8NotesSql(workout.Id, "Coach"))));

        // Seventy older notes from before the cap: the client's reads carry the newest 60, oldest first.
        await A7SqlAsync($"""
            INSERT INTO training."WorkoutNotes" ("Id", "TenantId", "WorkoutExecutionId", "AuthorUserId", "AuthorRole", "Text", "CreatedAtUtc", "UpdatedAtUtc")
            SELECT gen_random_uuid(), note."TenantId", note."WorkoutExecutionId", note."AuthorUserId", 'Client', 'Old note ' || step,
                   timestamptz '2026-01-01 08:00:00+00' + step * interval '1 minute', timestamptz '2026-01-01 08:00:00+00' + step * interval '1 minute'
            FROM (SELECT * FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = '{workout.Id}' AND "AuthorRole" = 'Client' LIMIT 1) AS note
            CROSS JOIN generate_series(1, 70) AS step
            """);
        var listed = (await N9b2ATodayAsync(client)).Workouts.Single().Notes.Select(note => note.Text).ToArray();
        var expected = Enumerable.Range(42, 29).Select(step => $"Old note {step}")
            .Concat(Enumerable.Range(1, 30).Select(index => $"Note {index}"))
            .Append("Coach's note")
            .ToArray();
        CollectionAssert.AreEqual(expected, listed, "Today carries the newest 60, oldest first.");
        CollectionAssert.AreEqual(
            expected,
            (await T8HistoryAsync(client)).Items.Single().Notes.Select(note => note.Text).ToArray(),
            "History carries the same 60.");
    }

    /// <summary>
    /// The migration: reverted, the day is gone; applied again, every workout gets the day its start fell on in its
    /// program's zone, the one the start stored, among them one started at 00:30 in Beirut, the day before in UTC; the
    /// history trigger is back and keeps the day as it keeps the start.
    /// </summary>
    [TestMethod]
    public async Task T8TheMigrationFillsTheDayEachWorkoutWasStartedInItsProgramsZone()
    {
        var day = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t8-migration-coach@example.test", "Coach", "T8 Migration");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t8-migration-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 2, day);
        await AssignAsync(coach, clientId, resources, day);

        // Week 1's workout starts at 23:30 and is finished after midnight; week 2's starts at 00:30 and stays open.
        T8SetLocal(day, 23, 30);
        var (late, _) = await A3StartTodayAsync(client);
        RequiredTestClock.Advance(TimeSpan.FromMinutes(40));
        await A3FinishAsync(client, late.Id, late.Version);
        T8SetLocal(day.AddDays(7), 0, 30);
        var (early, _) = await A3StartTodayAsync(client);
        var stored = await T8DaysAsync(clientId);
        Assert.AreEqual(
            (day, day.AddDays(7)),
            (stored[late.Id].StartedOn, stored[early.Id].StartedOn),
            "The start stores the day in the program's zone.");
        Assert.AreEqual(
            day.AddDays(6),
            DateOnly.FromDateTime(stored[early.Id].StartedAtUtc.UtcDateTime),
            "00:30 in Beirut is the day before in UTC.");

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutDayStartedOn", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_ProgramExerciseInstructions", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // Reverted, the column is gone; nothing asks the API anything until the migrations are back.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(T8ColumnSql));
        await migrator.MigrateAsync(migration);
        var filled = await T8DaysAsync(clientId);
        foreach (var (id, row) in filled)
        {
            Assert.AreEqual(ClientSessionStatePolicy.StartedOn(row.StartedAtUtc, T8Zone), row.StartedOn, $"Workout {id}");
            Assert.AreEqual(stored[id].StartedOn, row.StartedOn, $"Workout {id} keeps the day its start stored.");
        }

        Assert.AreEqual(
            (1L, 1L, 1L, 1L, 1L),
            (await A7ScalarAsync(T8ColumnSql + """ AND is_nullable = 'NO'"""),
                await A7ScalarAsync("""SELECT count(*) FROM pg_constraint WHERE conname = 'CK_WorkoutExecutions_OwnWorkoutDay'"""),
                await A7ScalarAsync("""SELECT count(*) FROM pg_indexes WHERE indexname = 'IX_WorkoutExecutions_TenantId_ClientProfileId_StartedOn'"""),
                await A7ScalarAsync("""SELECT count(*) FROM pg_trigger WHERE tgname = 'TR_WorkoutExecutions_ProtectHistory' AND tgenabled = 'O'"""),
                await A7ScalarAsync("""SELECT count(*) FROM pg_proc WHERE proname = 'protect_workout_execution' AND prosrc LIKE '%"StartedOn"%'""")));
        var open = await A7RefusedAsync($"""UPDATE training."WorkoutExecutions" SET "StartedOn" = "StartedOn" + 1 WHERE "Id" = '{early.Id}'""");
        var finished = await A7RefusedAsync($"""UPDATE training."WorkoutExecutions" SET "StartedOn" = "StartedOn" + 1 WHERE "Id" = '{late.Id}'""");
        Assert.AreEqual(
            ("55000", "Workout prescription snapshots are immutable", "55000", "Completed workout history is immutable"),
            (open.SqlState, open.MessageText, finished.SqlState, finished.MessageText));

        await migrator.MigrateAsync();
        var item = (await T8HistoryAsync(client)).Items.Single();
        Assert.AreEqual((late.Id, day, day), (item.WorkoutExecutionId, item.Date, item.StartedOn));
    }

    /// <summary>
    /// An unfinished workout read through Upcoming, once its day has passed, carries the same newest 60 notes, oldest
    /// first, as Today did on its day; the coach's page of it keeps its pages of 50, newest first.
    /// </summary>
    [TestMethod]
    public async Task T8AnUnfinishedWorkoutOnALaterDayCarriesItsNewestSixtyNotesOldestFirst()
    {
        var start = R61aStartAtMidday();
        using var coach = CreateClient();
        var tenant = await RegisterCoachAsync(coach, "t8-open-notes-coach@example.test", "Coach", "T8 Open Notes");
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "t8-open-notes-client@example.test", true);
        SetTenant(client, tenant);
        var resources = await CreateTrainingResourcesAsync(coach, clientId, 8, 2, start);
        await AssignAsync(coach, clientId, resources, start);
        var (workout, _) = await A3StartTodayAsync(client);
        await RefreshCsrfAsync(client);
        await AssertStatusAsync(
            await client.PostAsJsonAsync($"/api/training/workouts/{workout.Id}/notes", new { text = "Newest" }),
            HttpStatusCode.OK);
        await A7SqlAsync($"""
            INSERT INTO training."WorkoutNotes" ("Id", "TenantId", "WorkoutExecutionId", "AuthorUserId", "AuthorRole", "Text", "CreatedAtUtc", "UpdatedAtUtc")
            SELECT gen_random_uuid(), note."TenantId", note."WorkoutExecutionId", note."AuthorUserId", 'Client', 'Old note ' || step,
                   timestamptz '2026-01-01 08:00:00+00' + step * interval '1 minute', timestamptz '2026-01-01 08:00:00+00' + step * interval '1 minute'
            FROM (SELECT * FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = '{workout.Id}' LIMIT 1) AS note
            CROSS JOIN generate_series(1, 70) AS step
            """);

        N9b1FSetHouseDay(start.AddDays(1));
        var unfinished = (await T8UpcomingAsync(client)).UnfinishedWorkouts.Single();
        CollectionAssert.AreEqual(
            Enumerable.Range(12, 59).Select(step => $"Old note {step}").Append("Newest").ToArray(),
            unfinished.Workout.Notes.Select(note => note.Text).ToArray(),
            "Upcoming carries the newest 60, oldest first.");
        var page = await ReadSliceAsync<CoachWorkoutDetailResult>(coach, $"/api/training/clients/{clientId}/workouts/{workout.Id}");
        Assert.AreEqual(
            ("Newest", 50, (int?)50),
            (page.Detail!.Workout.Notes[0].Text, page.Detail.Workout.Notes.Count, page.NextNotesSkip),
            "The coach's page keeps its pages of 50, newest first.");
    }

    /// <summary>
    /// Today reads last time for a workout started on an earlier day from before that day, as Upcoming does: a trainee
    /// who starts day 2's session early on day 0, then does day 0's with the same lift, reads no last time in the open
    /// one on day 1 or day 2, since nothing came before the day it was started.
    /// </summary>
    [TestMethod]
    public async Task T8TodayReadsLastTimeOfAWorkoutStartedEarlierFromBeforeTheDayItStarted()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("t8-open-last");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "t8-open-last-talia@example.test", "Talia", "Wexford");
        await N9c1AskAndBookAsync(space, talia);
        var squat = await CreateExerciseAsync(house.Owner, "T8 Open Squat", [], []);
        var version = await PublishProgramAsync(
            house.Owner,
            N9c3SProgram("T8 Open Block", squat.Id, [[0, 2]], N9c3SDirectSet(1)));
        await N9c3SOfferAsync(house.Owner, version.TemplateId);
        await N9c3SStartedAsync(talia.Client, (await N9c3SHouseProgramsAsync(talia.Client)).Programs.Single());
        var byDay = (await N9c3SSessionsAsync(talia.Client))
            .ToDictionary(item => item.ScheduledDate.DayNumber - today.DayNumber, item => item.SessionId);

        // Day 0: day 2's session is started early and left open; then day 0's is done at 100 kg for 5.
        await AssertStatusAsync(await N9c3SSessionAsync(talia.Client, byDay[2]), HttpStatusCode.OK);
        var starting = await N9c3SSessionAsync(talia.Client, byDay[0]);
        await AssertStatusAsync(starting, HttpStatusCode.OK);
        var dayZero = await ReadSlicePayloadAsync<WorkoutExecutionView>(starting);
        var set = (await N9b2ATodayAsync(talia.Client)).Workouts
            .Single(item => item.SessionId == byDay[0]).Exercises.Single().Sets[0];
        var saved = await A3LogAsync(talia.Client, dayZero.Id, set.PerformanceId!.Value, 5, 100m, null, dayZero.Version);
        await A3FinishAsync(talia.Client, dayZero.Id, saved.ExecutionVersion);

        // Day 1 and day 2, its own day: Today lists the open workout, whose last time is from before day 0, so none.
        foreach (var day in new[] { 1, 2 })
        {
            N9b1FSetHouseDay(today.AddDays(day));
            var open = (await N9b2ATodayAsync(talia.Client)).Workouts.Single(item => item.SessionId == byDay[2]);
            Assert.AreEqual("none", N9c3SLastTime(open.Exercises.Single().PreviousPerformance), $"Day {day}");
        }
    }

    /// <summary>
    /// The trainee fix plan's CX14a (its CX14a2 half, PRG-009, R11): the week read's standing counts a trainee's week
    /// against their own target: the starter's program week, a program's sessions this week, or a logger's days against
    /// their days a week ("not sure yet" and no answer count with no target). A coach's client reads the strip alone, and
    /// Upcoming names no session of theirs still here. The house's week is moved to start today.
    /// </summary>
    [TestMethod]
    public async Task T8CX14aTheWeeksStandingCountsTheStarterAProgramOrALoggersDaysAgainstTheirOwnTarget()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14a2-standing");
        var house = setup.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);

        // The starter with today and three days on chosen: week 1 of 2, Day A today and Day B on the other day.
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx14a2-standing-talia@example.test", "Talia", "Wexford", address: "198.51.100.170");
        await CX14aChooseDaysAsync(talia.Client, today, today.AddDays(3));
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var a1 = (await CX11a2SessionsAsync(setup.Starter.Id))[0];
        var standing = await CX14aStandingAsync(talia.Client);
        Assert.AreEqual(
            (WeekStandingKind.Starter, (int?)2, 0, (DateOnly?)null, false, (string?)CX11a2Starter, (int?)1, (int?)2, (string?)StarterWeek.Key, (string?)"2.0"),
            (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.Paused, standing.ProgramName, standing.Week,
                standing.Weeks, standing.Rule, standing.RuleVersion));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("A", today, false, false), new ClientWeekPairView("B", today.AddDays(3), false, false) },
            standing.Pairs.ToArray());
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, a1));
        standing = await CX14aStandingAsync(talia.Client);
        Assert.AreEqual((1, true, (DateOnly?)null), (standing.Done, standing.Pairs[0].Done, standing.DoneOn));

        // A Pro program running today: this week's two sessions, named after it, no rule of the starter's.
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx14a2-standing-maya@example.test", "Maya", "Haddad", address: "198.51.100.171");
        await N9c1AskAndBookAsync(house.Space, maya);
        await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual(
            (WeekStandingKind.Program, (int?)2, 0, (DateOnly?)null, (string?)CX11a2Plain, (int?)1, (int?)2, (string?)null),
            (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.ProgramName, standing.Week, standing.Weeks,
                standing.Rule));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("A", today, false, false), new ClientWeekPairView("B", today.AddDays(2), false, false) },
            standing.Pairs.ToArray());

        // Loggers: three days a week, one done; "not sure yet" and no answer, counted with no target.
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx14a2-standing-jad@example.test", "Jad", "Saliba", address: "198.51.100.172");
        using var rana = await N9a1TraineeAsync(house.TenantId, "cx14a2-standing-rana@example.test", "Rana", "Khoury", address: "198.51.100.173");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx14a2-standing-omar@example.test", "Omar", "Farah", address: "198.51.100.174");
        await CX14aDaysPerWeekAsync(jad.Client, 3);
        await CX14aNotSureAsync(rana.Client);
        await T12aFinishedOwnAsync(jad.Client, (house.SquatId, [(5, 40m)]));
        await T12aFinishedOwnAsync(rana.Client, (house.SquatId, [(5, 40m)]));
        foreach (var (who, trainee, target, done) in new[] { ("three days", jad, (int?)3, 1), ("not sure yet", rana, null, 1), ("no answer", omar, null, 0) })
        {
            standing = await CX14aStandingAsync(trainee.Client);
            Assert.AreEqual(
                (WeekStandingKind.Logger, target, done, (DateOnly?)null, (string?)null, (int?)null, 0),
                (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.ProgramName, standing.Week, standing.Pairs.Count),
                who);
        }

        // A coach's client with a session missed: the strip alone, and nothing still here.
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx14a2-standing-zeina@example.test", "Zeina Aoun", "CX14a2 Standing Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx14a2-standing-karim@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 8, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        N9b1FSetHouseDay(today.AddDays(2));
        var week = await T8WeekAsync(karim);
        Assert.AreEqual((true, 7, (ClientWeekStandingView?)null), (week.IsAllowed, week.Days.Count, week.Standing));
        var upcoming = await T8UpcomingAsync(karim);
        Assert.AreEqual((true, (UpcomingTrainingSessionView?)null), (upcoming.HasAssignedProgram, upcoming.StillHere));
    }

    // ---------- helpers ----------

    private static async Task<ClientWeekStandingView> CX14aStandingAsync(HttpClient trainee) =>
        (await T8WeekAsync(trainee)).Standing ?? throw new AssertFailedException("The week read holds no standing.");

    private const string T8ColumnSql =
        """SELECT count(*) FROM information_schema.columns WHERE table_schema = 'training' AND table_name = 'WorkoutExecutions' AND column_name = 'StartedOn'""";

    private static string T8NotesSql(Guid workoutId, string role) =>
        $"""SELECT count(*) FROM training."WorkoutNotes" WHERE "WorkoutExecutionId" = '{workoutId}' AND "AuthorRole" = '{role}'""";

    /// <summary>Puts the frozen clock at that local time of <paramref name="day"/> in Beirut, in UTC.</summary>
    private void T8SetLocal(DateOnly day, int hour, int minute)
    {
        var local = day.ToDateTime(new TimeOnly(hour, minute));
        var zone = TimeZoneInfo.FindSystemTimeZoneById(T8Zone);
        RequiredTestClock.Set(new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime());
    }

    private static Task<ClientTrainingUpcomingView> T8UpcomingAsync(HttpClient client) =>
        ReadSliceAsync<ClientTrainingUpcomingView>(client, "/api/training/me/upcoming");

    private static Task<ClientWorkoutHistoryPage> T8HistoryAsync(HttpClient client) =>
        ReadSliceAsync<ClientWorkoutHistoryPage>(client, "/api/training/me/history");

    private static Task<ClientPersonalRecordsResult> T8RecordsAsync(HttpClient reader, string url) =>
        ReadSliceAsync<ClientPersonalRecordsResult>(reader, url);

    private static Task<ClientTrainingWeekView> T8WeekAsync(HttpClient client) =>
        ReadSliceAsync<ClientTrainingWeekView>(client, "/api/training/me/week");

    private static async Task<ClientProgramView> T8ProgramAsync(HttpClient client) =>
        (await ReadSliceAsync<ClientTrainingProgramView>(client, "/api/training/me/program")).Program
        ?? throw new AssertFailedException("The Training page describes no program.");

    /// <summary>"scheduled completed own trained" for a day of the week read.</summary>
    private static string T8Day(ClientTrainingWeekView week, DateOnly date)
    {
        var day = week.Days.Single(item => item.Date == date);
        return string.Create(CultureInfo.InvariantCulture, $"{day.Scheduled} {day.Completed} {day.OwnCompleted} {day.Trained}");
    }

    /// <summary>Each of the client's workouts, its start and the day stored for it, read from the database.</summary>
    private async Task<Dictionary<Guid, (DateTimeOffset StartedAtUtc, DateOnly StartedOn)>> T8DaysAsync(Guid clientProfileId)
    {
        await using var connection = new Npgsql.NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """SELECT "Id", "StartedAtUtc", "StartedOn" FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""";
        command.Parameters.AddWithValue("id", clientProfileId);
        await using var reader = await command.ExecuteReaderAsync();
        var days = new Dictionary<Guid, (DateTimeOffset, DateOnly)>();
        while (await reader.ReadAsync())
        {
            days[reader.GetGuid(0)] = (reader.GetFieldValue<DateTimeOffset>(1), reader.GetFieldValue<DateOnly>(2));
        }

        return days;
    }
}
