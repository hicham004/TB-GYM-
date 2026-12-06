using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX17a (NUT-016) in the database, past the API: the calorie log's three tables are append-only,
/// hold rows of the house's self-directed trainees alone, end an item once, spend a key once, and keep a correction on
/// its item's profile and day. The migration reverts until a trainee kept an item.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX17aDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class
             WHERE oid IN (to_regclass('nutrition."FoodLogEntries"'), to_regclass('nutrition."FoodLogEntryRemovals"'),
                           to_regclass('nutrition."FoodLogCommands"')))
          + (SELECT count(*) FROM pg_proc WHERE proname = 'guard_food_log_entry')
          + (SELECT count(*) FROM pg_trigger
             WHERE tgname IN ('TR_FoodLogEntries_Guard', 'TR_FoodLogEntries_AppendOnly', 'TR_FoodLogEntryRemovals_AppendOnly',
                              'TR_FoodLogCommands_AppendOnly'))
        """;

    private const long CX17aDSchemaObjects = 8;

    private const string CX17aDInsertEntrySql = """
        INSERT INTO nutrition."FoodLogEntries" ("Id", "TenantId", "ClientProfileId", "Date", "Name", "Calories", "CorrectsEntryId")
        VALUES (gen_random_uuid(), @tenant, @profile, @date, 'Crafted', 100, @corrects)
        """;

    [TestMethod]
    public async Task CX17aDTheThreeTablesAreAppendOnly()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-d-append");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-d-append-talia@example.test", "Talia", "Wexford", address: "198.51.100.183");
        var entry = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 300m))).Entries.Single();
        await AssertStatusAsync(await CX17aRemoveAsync(talia.Client, entry.Id, Guid.NewGuid()), HttpStatusCode.OK);

        foreach (var (table, sql) in new[]
        {
            ("FoodLogEntries", """UPDATE nutrition."FoodLogEntries" SET "Calories" = 1 WHERE "Id" = @id"""),
            ("FoodLogEntries", """DELETE FROM nutrition."FoodLogEntries" WHERE "Id" = @id"""),
            ("FoodLogEntryRemovals", """UPDATE nutrition."FoodLogEntryRemovals" SET "Reason" = 'Corrected' WHERE "FoodLogEntryId" = @id"""),
            ("FoodLogEntryRemovals", """DELETE FROM nutrition."FoodLogEntryRemovals" WHERE "FoodLogEntryId" = @id"""),
            ("FoodLogCommands", """UPDATE nutrition."FoodLogCommands" SET "Kind" = 'Remove' WHERE "FoodLogEntryId" = @id"""),
            ("FoodLogCommands", """DELETE FROM nutrition."FoodLogCommands" WHERE "FoodLogEntryId" = @id"""),
        })
        {
            var refused = await N9a1RefusedBySqlAsync(sql, ("id", entry.Id));
            Assert.AreEqual(("55000", $"{table} is append-only"), (refused.SqlState, refused.MessageText), sql);
        }

        Assert.AreEqual((1L, 1L, 2L), await CX17aKeptAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX17aDOnlyASelfDirectedTraineeKeepsALogAndEachItemEndsOnceAndEachKeyIsSpentOnce()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-d-guard");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-d-guard-talia@example.test", "Talia", "Wexford", address: "198.51.100.184");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx17a-d-guard-jad@example.test", "Jad", "Saliba", address: "198.51.100.185");

        // A client the house invited is not self-directed: the trigger refuses their entry.
        using var invited = CreateClient();
        var invitedId = await R31InviteAsync(house.Owner, invited, house.TenantId, "cx17a-d-guard-rana@example.test", "Rana", "Aoun");
        var notTheirs = await N9a1RefusedBySqlAsync(
            CX17aDInsertEntrySql,
            ("tenant", house.TenantId),
            ("profile", invitedId),
            ("date", today),
            ("corrects", DBNull.Value));
        Assert.AreEqual(("23514", "Only a self-directed trainee of the house keeps a calorie log"), (notTheirs.SqlState, notTheirs.MessageText));

        // The checks hold an item's bounds, whatever writes it.
        foreach (var (sql, constraint) in new[]
        {
            ($"""INSERT INTO nutrition."FoodLogEntries" ("Id", "TenantId", "ClientProfileId", "Date", "Name", "Calories") VALUES (gen_random_uuid(), @tenant, @profile, @date, '{new string('n', 201)}', 1)""", "CK_FoodLogEntries_Name"),
            ("""INSERT INTO nutrition."FoodLogEntries" ("Id", "TenantId", "ClientProfileId", "Date", "Name", "Calories") VALUES (gen_random_uuid(), @tenant, @profile, @date, 'Crafted', 20001)""", "CK_FoodLogEntries_Calories"),
            ("""INSERT INTO nutrition."FoodLogEntries" ("Id", "TenantId", "ClientProfileId", "Date", "Name", "Calories", "Amount") VALUES (gen_random_uuid(), @tenant, @profile, @date, 'Crafted', 1, 2)""", "CK_FoodLogEntries_Amount"),
            ("""INSERT INTO nutrition."FoodLogEntries" ("Id", "TenantId", "ClientProfileId", "Date", "Name", "Calories", "ProteinGrams") VALUES (gen_random_uuid(), @tenant, @profile, @date, 'Crafted', 1, 2)""", "CK_FoodLogEntries_Macros"),
        })
        {
            var refused = await N9a1RefusedBySqlAsync(sql, ("tenant", house.TenantId), ("profile", talia.ProfileId), ("date", today));
            Assert.AreEqual(("23514", constraint), (refused.SqlState, refused.ConstraintName), sql);
        }

        // An item ends once: a second removal is refused by its unique index.
        var kept = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 300m))).Entries.Single();
        await AssertStatusAsync(await CX17aRemoveAsync(talia.Client, kept.Id, Guid.NewGuid()), HttpStatusCode.OK);
        var twice = await N9a1RefusedBySqlAsync(
            """
            INSERT INTO nutrition."FoodLogEntryRemovals" ("Id", "TenantId", "FoodLogEntryId", "Reason", "ActorUserId", "OccurredAtUtc")
            VALUES (gen_random_uuid(), @tenant, @entry, 'Removed', @actor, now())
            """,
            ("tenant", house.TenantId),
            ("entry", kept.Id),
            ("actor", talia.UserId));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneEndPerFoodLogEntry), (twice.SqlState, twice.ConstraintName));

        // A key is spent once, whoever spends it.
        var spent = await Phase6CountAsync(
            RequiredDatabaseConnection,
            """SELECT count(*) FROM nutrition."FoodLogCommands" WHERE "FoodLogEntryId" = @id""",
            kept.Id);
        Assert.AreEqual(2L, spent);
        var jadsEntry = (await CX17aAddedAsync(jad.Client, CX17aTyped(Guid.NewGuid(), "Fattoush", 210m))).Entries.Single();
        var reused = await N9a1RefusedBySqlAsync(
            """
            INSERT INTO nutrition."FoodLogCommands" ("Id", "TenantId", "IdempotencyKey", "Kind", "ClientProfileId", "Fingerprint", "FoodLogEntryId", "RecordedAtUtc")
            SELECT gen_random_uuid(), "TenantId", "IdempotencyKey", 'Add', @profile, repeat('0', 64), @entry, now()
            FROM nutrition."FoodLogCommands" WHERE "FoodLogEntryId" = @kept AND "Kind" = 'Add'
            """,
            ("profile", jad.ProfileId),
            ("entry", jadsEntry.Id),
            ("kept", kept.Id));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneFoodLogCommandPerKey), (reused.SqlState, reused.ConstraintName));

        // A correction stays on its item's profile and day, and an item is corrected once.
        var kafta = (await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kafta", 390m))).Entries.Single();
        foreach (var (profile, date, because) in new[]
        {
            (jad.ProfileId, today, "another trainee"),
            (talia.ProfileId, today.AddDays(-1), "another day"),
        })
        {
            var moved = await N9a1RefusedBySqlAsync(
                CX17aDInsertEntrySql,
                ("tenant", house.TenantId),
                ("profile", profile),
                ("date", date),
                ("corrects", kafta.Id));
            Assert.AreEqual("23503", moved.SqlState, because);
        }

        await Phase6ExecuteAsync(
            CX17aDInsertEntrySql,
            ("tenant", house.TenantId),
            ("profile", talia.ProfileId),
            ("date", today),
            ("corrects", kafta.Id));
        var second = await N9a1RefusedBySqlAsync(
            CX17aDInsertEntrySql,
            ("tenant", house.TenantId),
            ("profile", talia.ProfileId),
            ("date", today),
            ("corrects", kafta.Id));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneCorrectionPerFoodLogEntry), (second.SqlState, second.ConstraintName));
    }

    [TestMethod]
    public async Task CX17aDTheMigrationRevertsWhileNoItemIsKeptAndRefusesOnceOneIs()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx17a-d-migration");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx17a-d-migration-talia@example.test", "Talia", "Wexford", address: "198.51.100.186");
        Assert.AreEqual(CX17aDSchemaObjects, await A7ScalarAsync(CX17aDSchemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_FoodLog", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With no item kept, going back drops the tables, the guard and its triggers; reapplied, all of it is back.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(CX17aDSchemaSql));
        Assert.DoesNotContain(migration, await context.Database.GetAppliedMigrationsAsync());
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX17aDSchemaObjects, await A7ScalarAsync(CX17aDSchemaSql));

        // Once a trainee kept one, the way back stops with a plain message and the migration stays (Npgsql retries
        // 55000 first, each time rolled back).
        await CX17aAddedAsync(talia.Client, CX17aTyped(Guid.NewGuid(), "Kibbeh", 300m));
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX17aDSchemaObjects, await A7ScalarAsync(CX17aDSchemaSql));
        await migrator.MigrateAsync();
        Assert.AreEqual((1L, 0L, 1L), await CX17aKeptAsync(talia.ProfileId));
    }
}
