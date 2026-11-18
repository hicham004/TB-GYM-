using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T4a, the server of the first run: the account remembers that its weight unit was chosen
/// (CLI-017, TRN-016) and the migration counts an account on pounds as chosen; the database refuses a logged load with no
/// unit, which only the domain refused before; while the house's library holds no exercise in use a workout of one's own
/// is refused with nothing stored and sign-up stays closed (CLI-024 v2, TRN-033); and the House page reads how many
/// exercises are in use and how many documents a person who signs up is asked to accept. Every name and address here is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T4aMeUrl = "/api/auth/me";

    private const string T4aUnitUrl = "/api/auth/me/weight-unit";

    private const string T4aLoadCheck = "CK_WorkoutSetPerformances_ActualLoadHasUnit";

    private static readonly (string Code, string Message) T4aLibraryEmpty =
        ("exercise_library_empty", "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back soon.");

    // ---------- 1. the unit, asked once ----------

    [TestMethod]
    public async Task T4aTheAccountSaysItsUnitWasChosenFromTheFirstChoiceAndThatMomentNeverMoves()
    {
        const string email = "t4a-unit-maya@example.test";
        using var account = CreateClient();
        await RegisterCoachAsync(account, email, "Maya Daher", "T4a Unit Gym");
        Assert.AreEqual(("Kilogram", false), T4aUnit(await ReadSliceAsync<T4aUnitView>(account, T4aMeUrl)));
        Assert.IsNull(await T4aChosenAtAsync(email));

        // A refused choice chooses nothing, and neither does a change of light or dark mode.
        await RefreshCsrfAsync(account);
        await AssertStatusAsync(await account.PutAsJsonAsync(T4aUnitUrl, new { unit = "Stone" }), HttpStatusCode.BadRequest);
        await RefreshCsrfAsync(account);
        await AssertStatusAsync(await account.PutAsJsonAsync("/api/auth/me/theme", new { mode = "dark" }), HttpStatusCode.OK);
        Assert.AreEqual(("Kilogram", false), T4aUnit(await ReadSliceAsync<T4aUnitView>(account, T4aMeUrl)));
        Assert.IsNull(await T4aChosenAtAsync(email));

        // Saying kilograms is a choice too: the answer says so, and the moment is kept, on a whole minute so the
        // database's microseconds compare.
        var now = RequiredTestClock.UtcNow.UtcDateTime;
        var chosenAt = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, now.Minute, 0, TimeSpan.Zero).AddMinutes(1);
        RequiredTestClock.Set(chosenAt);
        await RefreshCsrfAsync(account);
        var saved = await account.PutAsJsonAsync(T4aUnitUrl, new { unit = "Kilogram" });
        await AssertStatusAsync(saved, HttpStatusCode.OK);
        Assert.AreEqual(("Kilogram", true), T4aUnit(await RequiredJsonAsync<T4aUnitView>(saved)));
        Assert.AreEqual(chosenAt, await T4aChosenAtAsync(email));

        // A later change moves the unit, never the moment, and a new device signing in reads it chosen.
        RequiredTestClock.Advance(TimeSpan.FromHours(3));
        await RefreshCsrfAsync(account);
        await AssertStatusAsync(await account.PutAsJsonAsync(T4aUnitUrl, new { unit = "Pound" }), HttpStatusCode.OK);
        Assert.AreEqual(chosenAt, await T4aChosenAtAsync(email));
        using var phone = CreateClient();
        await RefreshCsrfAsync(phone);
        var login = await phone.PostAsJsonAsync("/api/auth/login", new { email, password = Password, rememberMe = false });
        await AssertStatusAsync(login, HttpStatusCode.OK);
        Assert.AreEqual(("Pound", true), T4aUnit(await RequiredJsonAsync<T4aUnitView>(login)));

        // Another person's account is theirs alone: nothing chosen there.
        using var other = CreateClient();
        await RegisterCoachAsync(other, "t4a-unit-rami@example.test", "Rami Saade", "T4a Other Gym");
        Assert.AreEqual(("Kilogram", false), T4aUnit(await ReadSliceAsync<T4aUnitView>(other, T4aMeUrl)));
        Assert.AreEqual(("Pound", true), T4aUnit(await ReadSliceAsync<T4aUnitView>(account, T4aMeUrl)));
    }

    /// <summary>
    /// The migration: reverted, the column and the load check are gone; applied again, only an account on pounds is
    /// marked chosen, since kilograms is the default nobody had to choose, and the check is back as written.
    /// </summary>
    [TestMethod]
    public async Task T4aTheMigrationMarksOnlyAnAccountOnPoundsAsChosenAndItsLoadCheckComesBackWithIt()
    {
        using var pounds = CreateClient();
        await RegisterCoachAsync(pounds, "t4a-migration-pounds@example.test", "Lina Haddad", "T4a Pounds Gym");
        await RefreshCsrfAsync(pounds);
        await AssertStatusAsync(await pounds.PutAsJsonAsync(T4aUnitUrl, new { unit = "Pound" }), HttpStatusCode.OK);
        using var kilograms = CreateClient();
        await RegisterCoachAsync(kilograms, "t4a-migration-kilograms@example.test", "Jad Rizk", "T4a Kilograms Gym");
        await RefreshCsrfAsync(kilograms);
        await AssertStatusAsync(await kilograms.PutAsJsonAsync(T4aUnitUrl, new { unit = "Kilogram" }), HttpStatusCode.OK);
        using var never = CreateClient();
        await RegisterCoachAsync(never, "t4a-migration-never@example.test", "Nour Fares", "T4a Never Gym");

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WeightUnitAskedOnce", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_RegistrationAttemptedNotice", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(T4aChosenColumnSql));
        Assert.AreEqual(0L, await A7ScalarAsync(T4aLoadCheckSql));

        await migrator.MigrateAsync(migration);
        Assert.AreEqual(1L, await A7ScalarAsync(T4aChosenColumnSql));
        Assert.AreEqual(1L, await A7ScalarAsync(T4aLoadCheckSql));
        Assert.IsNotNull(await T4aChosenAtAsync("t4a-migration-pounds@example.test"));
        Assert.IsNull(await T4aChosenAtAsync("t4a-migration-kilograms@example.test"), "Its moment went with the revert.");
        Assert.IsNull(await T4aChosenAtAsync("t4a-migration-never@example.test"));
        await using (var connection = new NpgsqlConnection(RequiredDatabaseConnection))
        {
            await connection.OpenAsync();
            Assert.AreEqual(
                "CHECK (((\"ActualLoad\" IS NULL) OR (\"ActualLoadUnit\" IS NOT NULL)))",
                await N6aConstraintAsync(connection, T4aLoadCheck));
        }

        // The API reads the newest model, so the migrations after this one go back on before it is asked.
        await migrator.MigrateAsync();
        Assert.AreEqual(("Pound", true), T4aUnit(await ReadSliceAsync<T4aUnitView>(pounds, T4aMeUrl)));
        Assert.AreEqual(("Kilogram", false), T4aUnit(await ReadSliceAsync<T4aUnitView>(kilograms, T4aMeUrl)));
        Assert.AreEqual(("Kilogram", false), T4aUnit(await ReadSliceAsync<T4aUnitView>(never, T4aMeUrl)));
    }

    // ---------- 2. a load names its unit ----------

    /// <summary>
    /// TRN-016: on a program's workout and on a workout of one's own, the set route refuses a load with no unit with its
    /// sentence and changes nothing, and the database's check refuses the same row written past the route (a copy, and the
    /// set itself changed), while reps alone and a unit with no load are taken.
    /// </summary>
    [TestMethod]
    public async Task T4aALoadWithNoUnitIsRefusedByTheSetRouteAndByTheDatabaseOnEitherKindOfWorkout()
    {
        using var shapes = await N9b2DBothShapesAsync("t4a-load");
        var client = shapes.Trainee.Client;
        foreach (var (workoutId, setId, which) in new[]
        {
            (shapes.ProgramWorkoutId, shapes.ProgramSetId, "a program's workout"),
            (shapes.Own.WorkoutExecutionId, shapes.Own.Exercises[0].Sets[0].PerformanceId, "a workout of one's own"),
        })
        {
            var before = await T4aSetAsync(setId);
            await RefreshCsrfAsync(client);
            var refused = await client.PutAsJsonAsync($"/api/training/me/workouts/{workoutId}/sets/{setId}", new
            {
                repetitions = 5,
                load = 80m,
                loadUnit = (string?)null,
                rpe = (decimal?)null,
                rir = (decimal?)null,
                isCompleted = true,
                clientNote = (string?)null,
                version = 0u,
            });
            Assert.Contains(
                "A load unit is required when actual load is recorded.",
                await A3RefusalAsync(refused, HttpStatusCode.BadRequest),
                which);
            Assert.AreEqual(before, await T4aSetAsync(setId), which);

            await N10bAssertRefusedByAsync(
                "23514",
                T4aLoadCheck,
                N6aCopySql("WorkoutSetPerformances", setId, 20, "r.\"ActualLoad\" := 80; r.\"ActualLoadUnit\" := NULL;"));
            await N10bAssertRefusedByAsync(
                "23514",
                T4aLoadCheck,
                """UPDATE training."WorkoutSetPerformances" SET "ActualLoad" = 80, "ActualLoadUnit" = NULL WHERE "Id" = @id""",
                ("id", setId));
            Assert.AreEqual(before, await T4aSetAsync(setId), which);

            await Phase6ExecuteAsync(N6aCopySql(
                "WorkoutSetPerformances",
                setId,
                30,
                "r.\"ActualRepetitions\" := 5; r.\"ActualLoad\" := NULL; r.\"ActualLoadUnit\" := NULL;"));
            await Phase6ExecuteAsync(N6aCopySql(
                "WorkoutSetPerformances",
                setId,
                40,
                "r.\"ActualLoad\" := NULL; r.\"ActualLoadUnit\" := 'Pound';"));
            await Phase6ExecuteAsync(N6aCopySql(
                "WorkoutSetPerformances",
                setId,
                50,
                "r.\"ActualLoad\" := 80; r.\"ActualLoadUnit\" := 'Kilogram';"));
        }
    }

    // ---------- 3. an empty library ----------

    /// <summary>
    /// TRN-033 (T4): while the house's library holds no exercise in use, a start of a workout of one's own answers 409
    /// exercise_library_empty with nothing stored, so the day's count stays where it was; with one back in use it
    /// starts, and once one is unfinished that answer comes first, as it did before.
    /// </summary>
    [TestMethod]
    public async Task T4aNoWorkoutOfOnesOwnStartsWhileTheHousesLibraryHoldsNoExerciseInUse()
    {
        using var house = await N9a1OpenHouseAsync("t4a-empty");
        using var trainee = await N9a1TraineeAsync(
            house.TenantId, "t4a-empty-hala@example.test", "Hala", "Saad", address: "203.0.113.181");
        var exercise = house.Exercise!;
        // Another coaching space's exercises are never the house's.
        using var elsewhere = CreateClient();
        await RegisterCoachAsync(elsewhere, "t4a-empty-elsewhere@example.test", "Rana Aoun", "T4a Empty Elsewhere");
        await N9a1HouseExerciseAsync(elsewhere);
        var archived = await N9b1PSetArchivedAsync(house.Owner, exercise.Id, archived: true, exercise.Version);

        foreach (var attempt in new[] { "the first", "the second" })
        {
            Assert.AreEqual(T4aLibraryEmpty, await A7ConflictAsync(await N9b2AStartAsync(trainee.Client)), attempt);
        }

        Assert.AreEqual(0L, await N9b2AOwnRowsAsync(trainee.ProfileId));

        var restored = await N9b1PSetArchivedAsync(house.Owner, exercise.Id, archived: false, archived.Version);
        var started = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(trainee.Client));
        Assert.AreEqual(1L, await N9b2AOwnRowsAsync(trainee.ProfileId));

        // Emptied again while it runs: the unfinished one is the answer, and it can still be finished.
        await N9b1PSetArchivedAsync(house.Owner, exercise.Id, archived: true, restored.Version);
        Assert.AreEqual(N9b2AInProgress, await A7ConflictAsync(await N9b2AStartAsync(trainee.Client)));
        await AssertStatusAsync(
            await N9b2AFinishAsync(trainee.Client, started.WorkoutExecutionId, started.Version),
            HttpStatusCode.OK);
        Assert.AreEqual(T4aLibraryEmpty, await A7ConflictAsync(await N9b2AStartAsync(trainee.Client)));
        Assert.AreEqual(1L, await N9b2AOwnRowsAsync(trainee.ProfileId));
    }

    /// <summary>
    /// CLI-024 v2 (T4, the lead's call L3): with both settings filled, sign-up stays closed until the house's own library
    /// holds an exercise in use (another space's never counts, an archived one neither). A sign-up sent while open whose
    /// email is proven once the library emptied waits, and the Worker lets it in only once an exercise is back (D13). The
    /// House page reads the count and how many documents a person who signs up today is asked to accept: one of each
    /// kind in force for a trainee, never the health consent.
    /// </summary>
    [TestMethod]
    public async Task T4aSignUpWaitsForAnExerciseInUseAndTheHousePageSaysHowManyAndWhatASignUpAccepts()
    {
        const string email = "t4a-door-lina@example.test";
        using var house = await N9a1OpenHouseAsync("t4a-door", withCoach: true, withExercise: false);
        using var elsewhere = CreateClient();
        await RegisterCoachAsync(elsewhere, "t4a-door-elsewhere@example.test", "Rana Aoun", "T4a Door Elsewhere");
        await N9a1HouseExerciseAsync(elsewhere);
        using var visitor = CreateClient();
        Assert.AreEqual(("Closed", 0, 0), T4aCounts(await T4aHouseAsync(house.Admin)));
        Assert.AreEqual("Closed", (await N9a1StatusAsync(visitor)).Status);
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());

        // One in use opens it; the page counts what is in use, never what is archived.
        var getUp = await N9a1HouseExerciseAsync(house.Coach!);
        var carry = await N9b1PExerciseAsync(house.Coach!, N9b1PBody(
            "Farmer Carry", "Conditioning", "Kettlebell", "Carry", [("Forearms", "Primary")], null, []));
        Assert.AreEqual(("Open", 2, 0), T4aCounts(await T4aHouseAsync(house.Admin)));
        await N9b1PSetArchivedAsync(house.Coach!, carry.Id, archived: true, carry.Version);
        Assert.AreEqual(("Open", 1, 0), T4aCounts(await T4aHouseAsync(house.Admin)));

        // Sent while open; proven once the library emptied: the sign-up waits, told so, and the Worker passes it over.
        using var person = T1aClient("198.51.100.41");
        var link = await T1aFormAsync(person, email, "Lina", "Haddad", "1994-04-04");
        var archived = await N9b1PSetArchivedAsync(house.Coach!, getUp.Id, archived: true, getUp.Version);
        Assert.AreEqual(("Closed", 0, 0), T4aCounts(await T4aHouseAsync(house.Admin)));
        await AssertStatusAsync(await N9a1ConfirmAsync(person, link), HttpStatusCode.NoContent);
        Assert.IsNull((await N9a1PersonAsync(email)).SignUps.Single().ConfirmedAtUtc);
        Assert.IsEmpty((await N9a1PersonAsync(email)).Memberships);
        await N9a1SignInAsync(person, email);
        var waiting = await N9a1StatusAsync(person);
        Assert.AreEqual(("Closed", (string?)"Waiting"), (waiting.Status, waiting.CallerSignUp));
        Assert.AreEqual(new TraineeAdmissionResult(0, 0), await T1aAdmitAsync());
        Assert.IsEmpty((await N9a1PersonAsync(email)).Memberships);

        // Back in use: the Worker lets the waiting sign-up in on its next tick.
        await N9b1PSetArchivedAsync(house.Coach!, getUp.Id, archived: false, archived.Version);
        Assert.AreEqual(1, (await T1aAdmitAsync()).Admitted);
        Assert.AreEqual((house.TenantId, "Client", "Active"), (await N9a1PersonAsync(email)).Memberships.Single());

        // The documents: none published asks for none; then the three a trainee accepts, one of each kind, a new version
        // replacing its kind rather than adding to it.
        var terms = await A16aPublishAsync(house.Admin, "TermsOfService", "Platform", "t4a-1", null);
        Assert.AreEqual(("Open", 1, 1), T4aCounts(await T4aHouseAsync(house.Admin)));
        await A16aPublishAsync(house.Admin, "PrivacyPolicy", "Workspace", "t4a-1", null);
        await A16aPublishAsync(house.Admin, "ConsumerTerms", "Workspace", "t4a-1", null);
        await A16aPublishAsync(house.Admin, "HealthIntakeConsent", "Workspace", "t4a-1", null);
        Assert.AreEqual(("Open", 1, 3), T4aCounts(await T4aHouseAsync(house.Admin)));
        await A16aPublishAsync(house.Admin, "TermsOfService", "Platform", "t4a-2", terms.Id);
        Assert.AreEqual(("Open", 1, 3), T4aCounts(await T4aHouseAsync(house.Admin)));

        // Only the platform admin reads the page.
        Assert.AreEqual(HttpStatusCode.Forbidden, (await house.Owner.GetAsync(N9a1HouseUrl)).StatusCode);
        using var nobody = CreateClient();
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await nobody.GetAsync(N9a1HouseUrl)).StatusCode);
    }

    /// <summary>The platform-admin command says why sign-up stays closed when the settings stand but the library is empty.</summary>
    [TestMethod]
    public async Task T4aTheHouseCommandSaysSignUpStaysClosedUntilTheLibraryHoldsAnExercise()
    {
        using var house = await N9a1OpenHouseAsync("t4a-said", withExercise: false);
        var slug = await N9a1SlugAsync(house.Owner, house.TenantId);
        var output = new StringWriter();
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(output, "house", "set", slug), output.ToString());
        StringAssert.Contains(
            output.ToString(),
            "Its settings from an earlier mark still stand, but sign-up stays closed until its exercise library holds an exercise in use.");

        await N9a1HouseExerciseAsync(house.Owner);
        output = new StringWriter();
        Assert.AreEqual(0, await RunPlatformAdminCommandAsync(output, "house", "set", slug), output.ToString());
        StringAssert.Contains(output.ToString(), "sign-up is open");
    }

    // ---------- helpers ----------

    private const string T4aChosenColumnSql =
        """SELECT count(*) FROM information_schema.columns WHERE table_schema = 'identity' AND table_name = 'Users' AND column_name = 'WeightUnitChosenAtUtc'""";

    private const string T4aLoadCheckSql =
        """SELECT count(*) FROM pg_constraint WHERE conname = 'CK_WorkoutSetPerformances_ActualLoadHasUnit'""";

    private static (string Unit, bool Chosen) T4aUnit(T4aUnitView view) => (view.PreferredWeightUnit, view.WeightUnitChosen);

    private static (string Status, int ExercisesInUse, int DocumentsToAccept) T4aCounts(T4aHouseRead read) =>
        (read.SignUp!.Status, read.SignUp.ExercisesInUse, read.SignUp.DocumentsToAccept);

    private static async Task<T4aHouseRead> T4aHouseAsync(HttpClient admin)
    {
        var response = await admin.GetAsync(N9a1HouseUrl);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await RequiredJsonAsync<T4aHouseRead>(response);
    }

    /// <summary>When the account first chose its unit, read past the API; null while nobody chose.</summary>
    private async Task<DateTimeOffset?> T4aChosenAtAsync(string email)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """SELECT "WeightUnitChosenAtUtc" FROM identity."Users" WHERE "Email" = @email""";
        command.Parameters.AddWithValue("email", email);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), $"No account {email}.");
        return await reader.IsDBNullAsync(0) ? null : reader.GetFieldValue<DateTimeOffset>(0);
    }

    /// <summary>What a set holds of its actuals, read past the API.</summary>
    private async Task<(int? Reps, decimal? Load, string? Unit)> T4aSetAsync(Guid setId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT "ActualRepetitions", "ActualLoad", "ActualLoadUnit" FROM training."WorkoutSetPerformances" WHERE "Id" = @id""";
        command.Parameters.AddWithValue("id", setId);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), $"No set {setId}.");
        return (
            await reader.IsDBNullAsync(0) ? null : reader.GetInt32(0),
            await reader.IsDBNullAsync(1) ? null : reader.GetDecimal(1),
            await reader.IsDBNullAsync(2) ? null : reader.GetString(2));
    }

    private sealed record T4aUnitView(string PreferredWeightUnit, bool WeightUnitChosen);

    private sealed record T4aHouseRead(T4aHouseSignUp? SignUp);

    private sealed record T4aHouseSignUp(string Status, int ExercisesInUse, int DocumentsToAccept);
}
