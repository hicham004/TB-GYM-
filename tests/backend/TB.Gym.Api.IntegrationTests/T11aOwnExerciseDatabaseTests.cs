using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's T11a (LIB-008) in the database, past the API: an exercise of one's own is a name of 2 to 80
/// characters and a type alone, its owner a client of its own workspace; a library name is once per workspace among the
/// library's rows, a trainee's once among their own still kept. The migration reverts until one is added.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T11aDSchemaSql = """
        SELECT
            (SELECT count(*) FROM information_schema.columns
             WHERE table_schema = 'exercise_library' AND table_name = 'Exercises' AND column_name = 'OwnerClientProfileId')
          + (SELECT count(*) FROM pg_constraint
             WHERE conname IN ('CK_Exercises_OwnExercise', 'FK_Exercises_ClientProfiles_TenantId_OwnerClientProfileId'))
          + (SELECT count(*) FROM pg_indexes WHERE indexname = 'UX_Exercises_OneOwnNamePerClient')
          + (SELECT count(*) FROM pg_indexes
             WHERE indexname = 'IX_Exercises_TenantId_NormalizedName' AND indexdef LIKE '%OwnerClientProfileId%')
        """;

    /// <summary>
    /// A copy of the row <c>@id</c> names under another id, its other columns as <paramref name="columns"/> says, and its
    /// search key (CX35a) as it is.
    /// </summary>
    private static string T11aDCopy(string columns) => $"""
        INSERT INTO exercise_library."Exercises"
            ("Id", "TenantId", "Name", "NormalizedName", "Instructions", "Equipment", "MovementPattern", "Classification",
             "TypeName", "IsArchived", "OwnerClientProfileId", "SearchNames")
        SELECT gen_random_uuid(), {columns}, "SearchNames"
        FROM exercise_library."Exercises" WHERE "Id" = @id
        """;

    private const string T11aDSameColumns =
        """ "TenantId", "Name", "NormalizedName", "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """;

    [TestMethod]
    public async Task T11aDAnExerciseOfOnesOwnIsANameAndATypeOfItsOwnersWorkspace()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-d-rows", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-d-rows-dalia@example.test", address: "203.0.113.239");
        using var jad = await N9a1TraineeAsync(house.TenantId, "t11a-d-rows-jad@example.test", "Jad", "Saliba", address: "203.0.113.240");
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        var own = await T11aAddedAsync(dalia.Client, "Sled push", "Strength");
        var id = ("id", (object)own.ExerciseId);
        var squat = ("id", (object)library.Squat.Id);

        // A name and a type alone: no words, no Other's own name, equipment and pattern Other, 2 to 80 characters.
        foreach (var (columns, what) in new[]
                 {
                     (""" "TenantId", 'Sled pull', 'SLED PULL', 'Push it', "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "words"),
                     (""" "TenantId", 'Sled pull', 'SLED PULL', "Instructions", 'Barbell', "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "equipment"),
                     (""" "TenantId", 'Sled pull', 'SLED PULL', "Instructions", "Equipment", 'Squat', "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "pattern"),
                     (""" "TenantId", 'Sled pull', 'SLED PULL', "Instructions", "Equipment", "MovementPattern", 'Other', 'Rehab', "IsArchived", "OwnerClientProfileId" """, "Other's name"),
                     (""" "TenantId", 'S', 'S', "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "one character"),
                     (""" "TenantId", ' Sled pull', ' SLED PULL', "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "untrimmed"),
                     (""" "TenantId", repeat('s', 81), repeat('S', 81), "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """, "81 characters"),
                 })
        {
            var refused = await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(T11aDCopy(columns), id));
            Assert.AreEqual(("23514", "CK_Exercises_OwnExercise"), (refused.SqlState, refused.ConstraintName), what);
        }

        // How it is logged (CX36a1) is one of the three ways, on one's own exercise and on the library's alike.
        foreach (var row in new[] { id, squat })
        {
            await N10bAssertRefusedByAsync(
                "23514",
                "CK_Exercises_Logging",
                """UPDATE exercise_library."Exercises" SET "Logging" = 'Hold' WHERE "Id" = @id""",
                row);
            await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "Logging" = 'Minutes' WHERE "Id" = @id""", row);
        }

        Assert.AreEqual(2L, await A7ScalarAsync(
            $"""SELECT count(*) FROM exercise_library."Exercises" WHERE "Logging" = 'Minutes' AND "Id" IN ('{own.ExerciseId}', '{library.Squat.Id}')"""));
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "Logging" = 'Reps' WHERE "Id" = @id""", id);

        // One name per trainee among those kept; another trainee keeps the same, and so does the library.
        await N10bAssertRefusedByAsync("23505", "UX_Exercises_OneOwnNamePerClient", T11aDCopy(T11aDSameColumns), id);
        await Phase6ExecuteAsync(
            T11aDCopy($""" "TenantId", "Name", "NormalizedName", "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", '{jad.ProfileId}' """),
            id);
        await Phase6ExecuteAsync(
            T11aDCopy(""" "TenantId", 'Back Squat', 'BACK SQUAT', "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """),
            id);
        // A removed one frees its name.
        await Phase6ExecuteAsync(
            T11aDCopy(""" "TenantId", "Name", "NormalizedName", "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", true, "OwnerClientProfileId" """),
            id);

        // The library's name stays once per workspace among the library's rows.
        await N10bAssertRefusedByAsync("23505", "IX_Exercises_TenantId_NormalizedName", T11aDCopy(T11aDSameColumns), squat);

        // Its owner is a client of its own workspace: one of another workspace's is refused.
        using var zeina = CreateClient();
        var zeinaSpace = await RegisterCoachAsync(zeina, "t11a-d-rows-zeina@example.test", "Zeina Rahme", "T11a Rows Gym");
        var refusedOwner = await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(
            T11aDCopy($""" '{zeinaSpace}', "Name", "NormalizedName", "Instructions", "Equipment", "MovementPattern", "Classification", "TypeName", "IsArchived", "OwnerClientProfileId" """),
            id));
        Assert.AreEqual(
            ("23503", "FK_Exercises_ClientProfiles_TenantId_OwnerClientProfileId"),
            (refusedOwner.SqlState, refusedOwner.ConstraintName));
        Assert.AreEqual(4L, await A7ScalarAsync(
            $"""SELECT count(*) FROM exercise_library."Exercises" WHERE "OwnerClientProfileId" IS NOT NULL AND "TenantId" = '{house.TenantId}'"""));
    }

    /// <summary>
    /// The migration: reverted while no trainee has added an exercise, the owner's column, its check, key and index go
    /// and the library's name is unique across the table again; applied again, they return; once one is added, the
    /// revert refuses and nothing is lost.
    /// </summary>
    [TestMethod]
    public async Task T11aDTheMigrationRevertsUntilAnExerciseOfOnesOwnIsAdded()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("t11a-d-migration", withCoach: true, withExercise: false);
        await N9b1PLibraryAsync(house.Coach!);
        using var dalia = await N9a1TraineeAsync(house.TenantId, "t11a-d-migration-dalia@example.test", address: "203.0.113.241");
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_OwnExercises", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        Assert.EndsWith("_WorkoutRoutines", previous);
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();
        Assert.AreEqual(5L, await A7ScalarAsync(T11aDSchemaSql));

        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(T11aDSchemaSql));
        Assert.AreEqual(1L, await A7ScalarAsync(
            """SELECT count(*) FROM pg_indexes WHERE indexname = 'IX_Exercises_TenantId_NormalizedName' AND indexdef NOT LIKE '%WHERE%'"""));
        await migrator.MigrateAsync(migration);
        Assert.AreEqual(5L, await A7ScalarAsync(T11aDSchemaSql));
        await migrator.MigrateAsync();

        var own = await T11aAddedAsync(dalia.Client, "Sled push", "Strength");
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refusal = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"The revert failed for another reason: {thrown}");
        Assert.AreEqual(
            ("55000", "Some trainees added exercises of their own; roll forward instead of reverting this migration."),
            (refusal.SqlState, refusal.MessageText));
        await migrator.MigrateAsync();
        Assert.AreEqual(5L, await A7ScalarAsync(T11aDSchemaSql));
        Assert.AreEqual(T11aRead(own), T11aRead((await T11aListAsync(dalia.Client)).Exercises.Single()));
    }
}
