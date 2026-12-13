using System.Diagnostics;
using System.Net;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Modules.ExerciseLibrary;
using FoldMigration = TB.Gym.Infrastructure.Persistence.Migrations.ExerciseOtherNames;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX35a, TB Gym's exercise library searched in plain words (LIB-010) with other names (LIB-009),
/// against PostgreSQL: a body word finds the exercises whose main muscle it names, in English, Arabic and Arabizi; a kind
/// word finds its kind; fillers are dropped; an other name finds its exercise as typed, with or without the article or a
/// mark; Legs and Arms filter by main muscle; one count and one page whatever the words; the migration's SQL folds as
/// <see cref="SearchFold"/> does; a coach's own search stays names and tags; the house's trainees alone read it, a
/// trainee Max coaches the same; and it writes nothing. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX35Legs = "Back Squat | Dumbbell Lunge | Romanian Deadlift | Standing Calf Raise";

    private const string CX35Belly = "Crunch | Hanging Leg Raise";

    private const string CX35Arms = "Cable Pushdown | Dumbbell Curl";

    private const string CX35Row = "Rowing Intervals";

    private static readonly string[] CX35SquatNames = ["سكوات", "skwat"];

    private static readonly string[] CX35OtherSquatNames = ["Squat arrière"];

    /// <summary>
    /// The domain test's reference strings for <see cref="SearchFold"/> 1.0 (CX35PlainSearchDomainTests), which the
    /// migration's SQL must fold alike, and a no-break space, which neither treats as a space.
    /// </summary>
    private static readonly (string Text, string Folded)[] CX35FoldReference =
    [
        ("أرجل", "ارجل"),
        ("ارجل", "ارجل"),
        ("إجرين", "اجرين"),
        ("آلة", "اله"),
        ("ٱلبطن", "البطن"),
        ("ب\u064Eط\u0652ن", "بطن"),
        ("س\u064Fك\u0652و\u064Eات", "سكوات"),
        ("ر\u0651\u064Bج\u0670ل", "رجل"),
        ("معدة", "معده"),
        ("م\u0640\u0640ش\u0640ي", "مشي"),
        ("ى", "ي"),
        ("ی", "ي"),
        ("ک", "ك"),
        ("٣", "3"),
        ("۳", "3"),
        ("٠١٢٣٤٥٦٧٨٩", "0123456789"),
        ("۰۱۲۳۴۵۶۷۸۹", "0123456789"),
        ("Squat", "Squat"),
        ("ra2bé", "ra2bé"),
        ("Élévations latérales", "Élévations latérales"),
        ("Back  squat", "Back squat"),
        ("  Back \t\r\n squat  ", "Back squat"),
        ("سكوات \u064B بالدمبل", "سكوات بالدمبل"),
        ("\u0640\u064B", ""),
        ("", ""),
        ("Back\u00A0squat", "Back\u00A0squat"),
    ];

    /// <summary>
    /// 1,400 exercises in use in a workspace, as a sheet loads the partner's library: "Seeded move n", other name "Seed n",
    /// each with one main muscle in turn: Quadriceps, Back, Biceps.
    /// </summary>
    private const string CX35SeedSql =
        """
        WITH made AS (
            INSERT INTO exercise_library."Exercises"
                ("Id", "TenantId", "Name", "NormalizedName", "Equipment", "MovementPattern", "Classification",
                 "IsArchived", "OtherNames", "SearchNames")
            SELECT gen_random_uuid(), @tenant, 'Seeded move ' || n, 'SEEDED MOVE ' || n, 'Barbell', 'Squat', 'Strength',
                   false, ARRAY['Seed ' || n], 'Seeded move ' || n || chr(10) || 'Seed ' || n
            FROM generate_series(1, 1400) AS n
            RETURNING "Id", "TenantId", "Name")
        INSERT INTO exercise_library."ExerciseMuscles" ("Id", "TenantId", "ExerciseId", "Muscle", "Role")
        SELECT gen_random_uuid(), "TenantId", "Id",
               (ARRAY['Quadriceps', 'Back', 'Biceps'])[1 + substring("Name" from '[0-9]+$')::int % 3], 'Primary'
        FROM made
        """;

    // ---------- 1. plain words and the filter ----------

    [TestMethod]
    public async Task CX35aATraineeFindsExercisesByBodyWordsAndKindWordsAndFiltersLegsAndArmsByTheMainMuscle()
    {
        using var house = await N9a1OpenHouseAsync("cx35a-words", withCoach: true, withExercise: false);
        await CX35LibraryAsync(house.Coach!);
        using var rima = await N9a1TraineeAsync(
            house.TenantId, "cx35a-words-rima@example.test", "Rima", "Khoury", address: "198.51.100.35");

        // Rima's own words (L28), in any case, in Arabic and in Arabizi: a body word finds the exercises whose main muscle
        // it names, so Barbell Row, which works the hamstrings second to the back, is no leg exercise; a kind word finds
        // its kind; "back" finds the name and the main muscle alike, "leg" the name too; nothing reads the staff's tag.
        foreach (var (query, names) in new[]
                 {
                     ("legs", CX35Legs),
                     ("LEGS", CX35Legs),
                     ("أرجل", CX35Legs),
                     ("ارجل", CX35Legs),
                     ("ijrein", CX35Legs),
                     ("belly", CX35Belly),
                     ("abs", CX35Belly),
                     ("بطن", CX35Belly),
                     ("البطن", CX35Belly),
                     ("تمارين البطن", CX35Belly),
                     ("ba6n", CX35Belly),
                     ("arms", CX35Arms),
                     ("إيدين", CX35Arms),
                     ("zned", CX35Arms),
                     ("cardio", CX35Row),
                     ("كارديو", CX35Row),
                     ("chest", "Bench Press"),
                     ("treadmill", string.Empty),
                     ("lose weight", string.Empty),
                     ("legs dumbbell", "Dumbbell Lunge"),
                     ("back", "Back Squat | Barbell Row"),
                     ("leg", "Back Squat | Dumbbell Lunge | Hanging Leg Raise | Romanian Deadlift | Standing Calf Raise"),
                     ("lower", string.Empty),
                 })
        {
            Assert.AreEqual(names, await CX35NamesAsync(rima.Client, $"?query={Uri.EscapeDataString(query)}"), query);
        }

        // Fillers alone are a search of no words: the whole library.
        Assert.AreEqual(11, (await N9b1PPageAsync(rima.Client, $"?query={Uri.EscapeDataString("my exercises تمارين")}")).Total);

        // Legs and Arms by the main muscle, with the muscle filter (any role, as before), the equipment and words.
        foreach (var (filter, names) in new[]
                 {
                     ("?part=Legs", CX35Legs),
                     ("?part=Arms", CX35Arms),
                     ("?part=Legs&muscle=Glutes", "Back Squat | Romanian Deadlift"),
                     ("?part=Arms&muscle=Triceps", "Cable Pushdown"),
                     ("?part=Legs&equipment=Dumbbell", "Dumbbell Lunge"),
                     ("?part=Arms&query=dumbbell", "Dumbbell Curl"),
                     ("?part=Legs&query=belly", string.Empty),
                 })
        {
            Assert.AreEqual(names, await CX35NamesAsync(rima.Client, filter), filter);
        }

        // A part it does not know answers 400, as a muscle it does not know does.
        foreach (var filter in new[] { "?part=Feet", "?part=0", "?part=3", "?muscle=Feet" })
        {
            Assert.AreEqual(HttpStatusCode.BadRequest, (await rima.Client.GetAsync($"{N9b1PPoolUrl}{filter}")).StatusCode, filter);
        }
    }

    // ---------- 2. other names ----------

    [TestMethod]
    public async Task CX35aOtherNamesFindTheirExerciseAsTypedWhileTheCoachsSearchStaysNamesAndTags()
    {
        using var house = await N9a1OpenHouseAsync("cx35a-names", withCoach: true, withExercise: false);
        var library = await CX35LibraryAsync(house.Coach!);
        using var rima = await N9a1TraineeAsync(
            house.TenantId, "cx35a-names-rima@example.test", "Rima", "Khoury", address: "198.51.100.36");
        var named = await CX35SetOtherNamesAsync(house.CoachUserId, house.TenantId, library.Squat.Id, CX35SquatNames, library.Squat.Version);
        Assert.AreEqual(ExerciseCommandStatus.Success, named.Status, named.Message);

        // Found by each other name, with the article or a mark, in any case, and by its name; its view carries them in
        // their order, on the search and on its one read; the others carry none; the search key goes to no one.
        foreach (var query in new[] { "سكوات", "السكوات", "سك\u064Fوات", "skwat", "SKWAT", "back squat", "سكوات legs" })
        {
            var page = await N9b1PPageAsync(rima.Client, $"?query={Uri.EscapeDataString(query)}");
            Assert.AreEqual("Back Squat", N9b1PNames(page), query);
            CollectionAssert.AreEqual(CX35SquatNames, page.Items[0].OtherNames, query);
        }

        CollectionAssert.AreEqual(CX35SquatNames, (await N9b1POneAsync(rima.Client, library.Squat.Id)).Exercise!.OtherNames);
        var all = await N9b1PPageAsync(rima.Client, string.Empty);
        Assert.AreEqual(11, all.Total);
        Assert.IsTrue(all.Items.Where(item => item.Id != library.Squat.Id).All(item => item.OtherNames.Length == 0));
        var text = await rima.Client.GetStringAsync(N9b1PPoolUrl);
        Assert.IsFalse(text.Contains("searchNames", StringComparison.OrdinalIgnoreCase), "The search key is sent to no one.");

        // The coach's library search is LIB-003's, unchanged: every word in a name or a tag, never an other name or a
        // body word, and the coach's view carries no other names.
        foreach (var (query, names) in new[]
                 {
                     ("legs", "Standing Calf Raise"),
                     ("lower", "Standing Calf Raise"),
                     ("squat", "Back Squat"),
                     ("skwat", string.Empty),
                     ("سكوات", string.Empty),
                     ("belly", string.Empty),
                 })
        {
            Assert.AreEqual(
                names,
                (await A13cSearchAsync(house.Coach!, $"/api/exercises?query={Uri.EscapeDataString(query)}", patterns: false)).Names,
                query);
        }

        var coachView = await house.Coach!.GetStringAsync($"/api/exercises/{library.Squat.Id}");
        Assert.IsFalse(coachView.Contains("otherNames", StringComparison.OrdinalIgnoreCase) || coachView.Contains("skwat", StringComparison.Ordinal));

        // Another trainee's exercise of their own, "Legs day", is in no trainee's results, theirs included.
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var jad = await N9a1TraineeAsync(
            house.TenantId, "cx35a-names-jad@example.test", "Jad", "Saliba", address: "198.51.100.37");
        var legsDay = await T11aAddedAsync(jad.Client, "Legs day", "Strength");
        foreach (var (client, who) in new[] { (rima.Client, "Rima"), (jad.Client, "Jad") })
        {
            Assert.AreEqual(CX35Legs, await CX35NamesAsync(client, "?query=legs"), who);
            Assert.AreEqual(string.Empty, await CX35NamesAsync(client, "?query=day"), who);
            Assert.AreEqual(CX35Legs, await CX35NamesAsync(client, "?part=Legs"), who);
        }

        // The loader's write: under a stale version refused, the names as they were; a coach of another space finds no
        // such exercise, as UpdateAsync answers them.
        var stale = await CX35SetOtherNamesAsync(
            house.CoachUserId, house.TenantId, library.Squat.Id, CX35OtherSquatNames, library.Squat.Version);
        Assert.AreEqual((ExerciseCommandStatus.Conflict, "concurrency_conflict"), (stale.Status, stale.Code));
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "cx35a-names-zeina@example.test", "Zeina Rahme", "CX35a Names Elsewhere");
        var elsewhere = await CX35SetOtherNamesAsync(
            await N9a1UserIdAsync(zeina), zeinaSpace, library.Squat.Id, CX35OtherSquatNames, named.Exercise!.Version);
        Assert.AreEqual(ExerciseCommandStatus.NotFound, elsewhere.Status);
        CollectionAssert.AreEqual(CX35SquatNames, (await N9b1POneAsync(rima.Client, library.Squat.Id)).Exercise!.OtherNames);

        // The database keeps ten other names at most, and an exercise of one's own none, whatever writes to it.
        foreach (var (sql, id, constraint) in new[]
                 {
                     ("UPDATE exercise_library.\"Exercises\" SET \"OtherNames\" = array_fill('Squat'::text, ARRAY[11]) WHERE \"Id\" = @id",
                         library.Squat.Id, "CK_Exercises_OtherNames"),
                     ("UPDATE exercise_library.\"Exercises\" SET \"OtherNames\" = ARRAY['Leg day'] WHERE \"Id\" = @id",
                         legsDay.ExerciseId, "CK_Exercises_OwnExercise"),
                 })
        {
            var refused = await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(sql, ("id", id)));
            Assert.AreEqual(("23514", constraint), (refused.SqlState, refused.ConstraintName), constraint);
        }
    }

    // ---------- 3. what it costs ----------

    [TestMethod]
    public async Task CX35aTheSearchIsOneCountAndOnePageWhateverItsWordsAndStaysQuickOverThousandsOfExercises()
    {
        using var house = await N9a1OpenHouseAsync("cx35a-cost", withCoach: true, withExercise: false);
        var library = await CX35LibraryAsync(house.Coach!);
        await CX35SetOtherNamesAsync(house.CoachUserId, house.TenantId, library.Squat.Id, CX35SquatNames, library.Squat.Version);
        using var rima = await N9a1TraineeAsync(
            house.TenantId, "cx35a-cost-rima@example.test", "Rima", "Khoury", address: "198.51.100.38");

        // One word or eight, a body word, Arabic with a filler, an other name, a word that finds nothing: one count and
        // one page each, and the same commands on the library's tables, so no command a word and none a row.
        int? libraryCommands = null;
        foreach (var query in new[]
                 {
                     "squat",
                     "back squat barbell dumbbell lunge curl press raise",
                     "legs",
                     "تمارين البطن",
                     "سكوات",
                     "treadmill",
                 })
        {
            RequiredTodayQueryCounter.Reset();
            await N9b1PPageAsync(rima.Client, $"?query={Uri.EscapeDataString(query)}&part=Legs");
            Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(ExercisePoolService.CountTag).Commands, query);
            Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(ExercisePoolService.PageTag).Commands, query);
            var touching = RequiredTodayQueryCounter.Commands.Count(command =>
                command.Contains("exercise_library.\"Exercises\"", StringComparison.Ordinal));
            libraryCommands ??= touching;
            Assert.AreEqual(libraryCommands, touching, query);
        }

        // 1,400 more exercises in the house, as many as the partner's library: the second, warmed call of each answers
        // within two seconds (a bound for a slow test machine, not a target) and returns no more than it was asked for.
        await Phase6ExecuteAsync(CX35SeedSql, ("tenant", house.TenantId));
        foreach (var (filter, total) in new[]
                 {
                     ("?query=legs&take=25", 470),
                     ($"?query={Uri.EscapeDataString("seed 140")}&take=25", 3),
                     ($"?query={Uri.EscapeDataString("السكوات")}&take=25", 1),
                     ("?part=Arms&take=25", 469),
                 })
        {
            await N9b1PPageAsync(rima.Client, filter);
            var watch = Stopwatch.StartNew();
            var page = await N9b1PPageAsync(rima.Client, filter);
            watch.Stop();
            Assert.IsLessThan(TimeSpan.FromSeconds(2), watch.Elapsed, filter);
            Assert.AreEqual(total, page.Total, filter);
            Assert.HasCount(Math.Min(total, 25), page.Items, filter);
        }
    }

    // ---------- 4. the migration's fold ----------

    [TestMethod]
    public async Task CX35aTheMigrationsSqlFoldsAsSearchFoldDoes()
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        foreach (var (text, folded) in CX35FoldReference)
        {
            await using var command = connection.CreateCommand();
            command.CommandText = $"SELECT {FoldMigration.SearchFoldSql("@text::text")}";
            command.Parameters.AddWithValue("text", text);
            var sql = (string?)await command.ExecuteScalarAsync();
            Assert.AreEqual(folded, SearchFold.Apply(text), text);
            Assert.AreEqual(folded, sql, text);
        }
    }

    // ---------- 5. who reads it, and that it writes nothing ----------

    [TestMethod]
    public async Task CX35aTheHousesTraineesAloneSearchItAMaxTraineeReadsTheSameAndTheSearchWritesNothing()
    {
        N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx35a-who");
        var house = max.House;
        var library = await CX35LibraryAsync(house.Coach!);
        await CX35SetOtherNamesAsync(house.CoachUserId, house.TenantId, library.Squat.Id, CX35SquatNames, library.Squat.Version);
        using var rima = await N9a1TraineeAsync(house.TenantId, "cx35a-who-rima@example.test", "Rima", "Khoury", address: "198.51.100.41");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx35a-who-omar@example.test", "Omar", "Aziz", address: "198.51.100.42");
        await N9c5OnMaxAsync(max, omar);
        string[] filters =
        [
            "?query=legs",
            "?query=belly",
            $"?query={Uri.EscapeDataString("السكوات")}",
            "?part=Arms",
            "?part=Legs&query=dumbbell",
        ];

        // A trainee Max coaches reads TB Gym's library as any trainee does (LIB-006): the same answers. Searching, again
        // and again, and reading one exercise write nothing anywhere.
        var rows = await CX22EveryRowAsync();
        foreach (var filter in filters)
        {
            var free = await N9b1PPageAsync(rima.Client, filter);
            Assert.AreNotEqual(0, free.Total, filter);
            Assert.AreEqual(N9b1PNames(free), N9b1PNames(await N9b1PPageAsync(omar.Client, filter)), filter);
        }

        await N9b1POneAsync(omar.Client, library.Squat.Id);
        Assert.AreEqual(rows, await CX22EveryRowAsync(), "The search wrote nothing.");

        // Someone signed out; the house's staff; a member of another space sending the house's X-Tenant-Id.
        var url = $"{N9b1PPoolUrl}?query=legs&part=Legs";
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        await AssertStatusAsync(await anonymous.GetAsync(url), HttpStatusCode.Unauthorized);
        foreach (var (staff, who) in new[] { (house.Owner, "owner"), (house.Coach!, "coach") })
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await staff.GetAsync(url)).StatusCode, who);
        }

        using var zeina = CreateClient();
        await RegisterCoachAsync(zeina, "cx35a-who-zeina@example.test", "Zeina Rahme", "CX35a Who Elsewhere");

        // A coach's client, with Training open there: the coach's space has no library to search.
        using var maya = CreateClient();
        var mayaId = await InviteAndAcceptAsync(zeina, maya, "cx35a-who-maya@example.test", newAccount: true);
        await CreateFreeTrainingEnrollmentAsync(zeina, mayaId, N9a1HouseToday());
        Assert.AreEqual("Granted", await N9b1PTrainingAsync(maya));
        await AssertStatusAsync(await maya.GetAsync(url), HttpStatusCode.NotFound);

        SetTenant(zeina, house.TenantId);
        await AssertStatusAsync(await zeina.GetAsync(url), HttpStatusCode.Forbidden);

        // Training closed: the search says why and lists nothing, whatever its words and part.
        await B4aSetBlockedAsync(house.Owner, rima.ProfileId, blocked: true);
        var closed = await N9b1PPageAsync(rima.Client, "?query=legs&part=Legs");
        Assert.AreEqual((false, "RelationshipBlocked", 0), (closed.IsAllowed, closed.AccessReason, closed.Total));
        Assert.IsEmpty(closed.Items);

        // A released trainee is a former client, refused by the tenant check before the library is read (CX21a).
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx35a-who-nour@example.test", "Nour", "Fares", address: "198.51.100.43");
        Assert.AreEqual(CX35Legs, await CX35NamesAsync(nour.Client, "?query=legs&part=Legs"));
        await ReleaseAsync(house.Owner, nour.ProfileId, "Moved away");
        await AssertStatusAsync(await nour.Client.GetAsync(url), HttpStatusCode.Forbidden);
    }

    // ---------- helpers ----------

    /// <summary>
    /// The house's library for CX35a, made by its staff: four exercises whose main muscle is a leg muscle (and Barbell
    /// Row, which works the hamstrings second to the back), two of the arms, two of the belly, a chest press with the
    /// triceps second, and one Conditioning; Standing Calf Raise carries the staff's tag "lower-legs".
    /// </summary>
    private static async Task<CX35Library> CX35LibraryAsync(HttpClient staff)
    {
        var squat = await N9b1PExerciseAsync(staff, N9b1PBody(
            "Back Squat", "Strength", "Barbell", "Squat",
            [("Quadriceps", "Primary"), ("Glutes", "Secondary"), ("Hamstrings", "Secondary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Romanian Deadlift", "Strength", "Barbell", "Hinge", [("Hamstrings", "Primary"), ("Glutes", "Secondary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Dumbbell Lunge", "Strength", "Dumbbell", "Squat", [("Quadriceps", "Primary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Standing Calf Raise", "Strength", "Machine", "Isolation", [("Calves", "Primary")], null, ["lower-legs"]));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Barbell Row", "Strength", "Barbell", "HorizontalPull", [("Back", "Primary"), ("Hamstrings", "Secondary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Dumbbell Curl", "Strength", "Dumbbell", "Isolation", [("Biceps", "Primary"), ("Forearms", "Secondary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Cable Pushdown", "Strength", "Cable", "Isolation", [("Triceps", "Primary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Crunch", "Strength", "Bodyweight", "Isolation", [("Abdominals", "Primary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Hanging Leg Raise", "Strength", "Bodyweight", "Isolation", [("Abdominals", "Primary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Rowing Intervals", "Conditioning", "Machine", "Locomotion", [("FullBody", "Primary")], null, []));
        await N9b1PExerciseAsync(staff, N9b1PBody(
            "Bench Press", "Strength", "Barbell", "HorizontalPush", [("Chest", "Primary"), ("Triceps", "Secondary")], null, []));
        return new CX35Library(squat);
    }

    /// <summary>The names a search answers, in order, joined by " | "; empty for none.</summary>
    private static async Task<string> CX35NamesAsync(HttpClient trainee, string filter)
    {
        var page = await N9b1PPageAsync(trainee, filter);
        Assert.AreEqual((true, page.Items.Length), (page.IsAllowed, page.Total), filter);
        return N9b1PNames(page);
    }

    /// <summary>
    /// The house library loader's write of other names (LIB-009), called as one person in one workspace: no route reaches
    /// it.
    /// </summary>
    private Task<ExerciseCommandResult> CX35SetOtherNamesAsync(
        Guid? userId,
        Guid tenantId,
        Guid exerciseId,
        IReadOnlyList<string> names,
        uint version) =>
        new DemoRequests(RequiredFactory.Services).AsAsync<IExerciseLibraryApplicationService, ExerciseCommandResult>(
            new DemoActor(userId, tenantId),
            library => ((ExerciseLibraryApplicationService)library).SetOtherNamesAsync(
                exerciseId,
                names,
                version,
                CancellationToken.None));

    private sealed record CX35Library(ExerciseView Squat);
}
