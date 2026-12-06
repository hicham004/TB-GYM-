using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX39a (NUT-017) in the database, past the API: a trainee's targets are append-only, numbered
/// once and keyed once, hold their kind's columns, and belong, with the numbers-off preference, to the house's
/// self-directed trainees alone. The migration reverts until a trainee kept a target.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX39aDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class
             WHERE oid IN (to_regclass('nutrition."OwnNutritionTargets"'), to_regclass('nutrition."OwnNutritionPreferences"')))
          + (SELECT count(*) FROM pg_proc WHERE proname = 'guard_own_numbers_row')
          + (SELECT count(*) FROM pg_trigger
             WHERE tgname IN ('TR_OwnNutritionTargets_Guard', 'TR_OwnNutritionTargets_AppendOnly', 'TR_OwnNutritionPreferences_Guard'))
        """;

    private const long CX39aDSchemaObjects = 6;

    private const string CX39aDInsertPreferenceSql = """
        INSERT INTO nutrition."OwnNutritionPreferences" ("Id", "TenantId", "ClientProfileId", "NumbersOff")
        VALUES (gen_random_uuid(), @tenant, @profile, true)
        """;

    private static readonly string[] CX39aDTargetColumns =
    [
        "Id", "TenantId", "ClientProfileId", "Sequence", "Kind", "MethodKey", "MethodVersion", "EffectiveOn", "TargetCalories",
        "ShownCalories", "ProteinGrams", "ProteinMissing", "FloorCalories", "FloorKind", "Guard", "Goal", "PacePercent",
        "ProteinGramsPerKilogram", "RestingCalories", "Pal", "BurnCalories", "Bmi", "GoalAdjustment", "OverTargetId", "Inputs",
        "IdempotencyKey", "Fingerprint",
    ];

    [TestMethod]
    public async Task CX39aDATraineesTargetsAreAppendOnly()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-d-append");
        using var talia = await CX39aDTraineeWithTargetAsync(space, "cx39a-d-append-talia@example.test", today, "198.51.100.211");
        var target = await CX39aDTargetIdAsync(talia.ProfileId);

        foreach (var sql in new[]
        {
            """UPDATE nutrition."OwnNutritionTargets" SET "ShownCalories" = 2400 WHERE "Id" = @id""",
            """DELETE FROM nutrition."OwnNutritionTargets" WHERE "Id" = @id""",
        })
        {
            var refused = await N9a1RefusedBySqlAsync(sql, ("id", target));
            Assert.AreEqual(("55000", "OwnNutritionTargets is append-only"), (refused.SqlState, refused.MessageText), sql);
        }

        // The preference is the one row that changes: numbers off and on again, in place.
        await CX39aSetNumbersAsync(talia.Client, true, null);
        await Phase6ExecuteAsync(
            """UPDATE nutrition."OwnNutritionPreferences" SET "NumbersOff" = false WHERE "ClientProfileId" = @profile""",
            ("profile", talia.ProfileId));
        Assert.AreEqual((1L, 1L), await CX39aKeptAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX39aDOnlyASelfDirectedTraineeKeepsNumbersAndATargetIsNumberedAndKeyedOnce()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-d-guard");
        var house = space.House;
        using var talia = await CX39aDTraineeWithTargetAsync(space, "cx39a-d-guard-talia@example.test", today, "198.51.100.212");
        var target = await CX39aDTargetIdAsync(talia.ProfileId);

        // A client the house invited is not self-directed: the trigger refuses their target and their preference.
        using var invited = CreateClient();
        var invitedId = await R31InviteAsync(house.Owner, invited, house.TenantId, "cx39a-d-guard-rana@example.test", "Rana", "Aoun");
        const string notTheirs = "Only a self-directed trainee of the house keeps their own numbers";
        var theirTarget = await N9a1RefusedBySqlAsync(
            CX39aDCopySql(new() { ["ClientProfileId"] = "@profile", ["IdempotencyKey"] = "gen_random_uuid()" }),
            ("id", target),
            ("profile", invitedId));
        Assert.AreEqual(("23514", notTheirs), (theirTarget.SqlState, theirTarget.MessageText));
        var preference = await N9a1RefusedBySqlAsync(CX39aDInsertPreferenceSql, ("tenant", house.TenantId), ("profile", invitedId));
        Assert.AreEqual(("23514", notTheirs), (preference.SqlState, preference.MessageText));

        // A preference cannot be moved onto that client either.
        await CX39aSetNumbersAsync(talia.Client, true, null);
        var moved = await N9a1RefusedBySqlAsync(
            """UPDATE nutrition."OwnNutritionPreferences" SET "ClientProfileId" = @invited WHERE "ClientProfileId" = @profile""",
            ("invited", invitedId),
            ("profile", talia.ProfileId));
        Assert.AreEqual(("23514", notTheirs), (moved.SqlState, moved.MessageText));

        // One preference a trainee, one target a number, one target a key.
        var second = await N9a1RefusedBySqlAsync(CX39aDInsertPreferenceSql, ("tenant", house.TenantId), ("profile", talia.ProfileId));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneOwnNutritionPreferencePerClient), (second.SqlState, second.ConstraintName));
        var sequence = await N9a1RefusedBySqlAsync(CX39aDCopySql(new() { ["IdempotencyKey"] = "gen_random_uuid()" }), ("id", target));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneOwnTargetPerSequence), (sequence.SqlState, sequence.ConstraintName));
        var key = await N9a1RefusedBySqlAsync(CX39aDCopySql(new() { ["Sequence"] = "9" }), ("id", target));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneOwnTargetPerKey), (key.SqlState, key.ConstraintName));

        // The checks hold a target's numbers and its kind's columns, whatever writes it.
        foreach (var (overrides, constraint) in new (Dictionary<string, string>, string)[]
        {
            (new() { ["ShownCalories"] = "1000" }, "CK_OwnNutritionTargets_Numbers"),
            (new() { ["ProteinGrams"] = "NULL" }, "CK_OwnNutritionTargets_Numbers"),
            (new() { ["TargetCalories"] = "20001", ["ShownCalories"] = "20001" }, "CK_OwnNutritionTargets_Numbers"),
            (new() { ["PacePercent"] = "NULL" }, "CK_OwnNutritionTargets_Kind"),
            (new() { ["Pal"] = "1.2" }, "CK_OwnNutritionTargets_Kind"),
            (new() { ["Kind"] = "'OwnNumber'", ["MethodKey"] = "'PersonChosenTarget'" }, "CK_OwnNutritionTargets_Kind"),
            (new() { ["Sequence"] = "0" }, "CK_OwnNutritionTargets_Sequence"),
            (new() { ["IdempotencyKey"] = "'00000000-0000-0000-0000-000000000000'" }, "CK_OwnNutritionTargets_Key"),
        })
        {
            overrides.TryAdd("Sequence", "9");
            overrides.TryAdd("IdempotencyKey", "gen_random_uuid()");
            var refused = await N9a1RefusedBySqlAsync(CX39aDCopySql(overrides), ("id", target));
            Assert.AreEqual(("23514", constraint), (refused.SqlState, refused.ConstraintName), string.Join(", ", overrides));
        }

        // A number of one's own sits over a target of its own trainee: another trainee's is not there.
        using var jad = await CX39aDTraineeWithTargetAsync(space, "cx39a-d-guard-jad@example.test", today, "198.51.100.213");
        var stolen = await N9a1RefusedBySqlAsync(
            CX39aDCopySql(new()
            {
                ["ClientProfileId"] = "@profile",
                ["Sequence"] = "9",
                ["IdempotencyKey"] = "gen_random_uuid()",
                ["Kind"] = "'OwnNumber'",
                ["MethodKey"] = "'PersonChosenTarget'",
                ["MethodVersion"] = "'1.0'",
                ["TargetCalories"] = "2400",
                ["ShownCalories"] = "2400",
                ["Guard"] = "NULL",
                ["Goal"] = "NULL",
                ["PacePercent"] = "NULL",
                ["ProteinGramsPerKilogram"] = "NULL",
                ["RestingCalories"] = "NULL",
                ["Pal"] = "NULL",
                ["BurnCalories"] = "NULL",
                ["Bmi"] = "NULL",
                ["GoalAdjustment"] = "NULL",
                ["OverTargetId"] = "@id",
                ["Inputs"] = "'{\"calories\":2400}'",
            }),
            ("id", target),
            ("profile", jad.ProfileId));
        Assert.AreEqual("23503", stolen.SqlState);
        Assert.AreEqual(((1L, 1L), (1L, 0L)), (await CX39aKeptAsync(talia.ProfileId), await CX39aKeptAsync(jad.ProfileId)));
    }

    [TestMethod]
    public async Task CX39aDTheMigrationRevertsWhileNoTargetIsKeptAndRefusesOnceOneIs()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39a-d-migration");
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx39a-d-migration-talia@example.test", "Talia", "Wexford", CX39aBirthDate(today, 28), address: "198.51.100.214");
        await CX39aOnProAsync(space, talia);
        Assert.AreEqual(CX39aDSchemaObjects, await A7ScalarAsync(CX39aDSchemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_OwnNutritionTargets", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // A preference alone is no target: going back drops both tables, the guard and its triggers; reapplied, all is back.
        await CX39aSetNumbersAsync(talia.Client, true, null);
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(CX39aDSchemaSql));
        Assert.DoesNotContain(migration, await context.Database.GetAppliedMigrationsAsync());
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX39aDSchemaObjects, await A7ScalarAsync(CX39aDSchemaSql));

        // Once a trainee kept a target, the way back stops with a plain message and the migration stays.
        await AssertStatusAsync(await CX43WeighAsync(talia.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(talia.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX39aDSchemaObjects, await A7ScalarAsync(CX39aDSchemaSql));
        await migrator.MigrateAsync();
        Assert.AreEqual((1L, 0L), await CX39aKeptAsync(talia.ProfileId));
    }

    /// <summary>A trainee on Pro with today's weigh-in and the reference target worked out.</summary>
    private async Task<N9a1Trainee> CX39aDTraineeWithTargetAsync(N9c1Space space, string email, DateOnly today, string address)
    {
        var trainee = await N9a1TraineeAsync(space.House.TenantId, email, "Talia", "Wexford", CX39aBirthDate(today, 28), address: address);
        await CX39aOnProAsync(space, trainee);
        await AssertStatusAsync(await CX43WeighAsync(trainee.Client, today, 80m), HttpStatusCode.OK);
        await CX39aWorkedAsync(trainee.Client, CX39aReference(Guid.NewGuid(), height: 178m));
        return trainee;
    }

    private async Task<Guid> CX39aDTargetIdAsync(Guid clientProfileId) =>
        await CX39aScalarAsync<Guid>("""SELECT "Id" FROM nutrition."OwnNutritionTargets" WHERE "ClientProfileId" = @id""", clientProfileId);

    /// <summary>An insert copying the target <c>@id</c> under a new id, each column in <paramref name="overrides"/> replaced.</summary>
    private static string CX39aDCopySql(Dictionary<string, string> overrides)
    {
        overrides.TryAdd("Id", "gen_random_uuid()");
        var columns = string.Join(", ", CX39aDTargetColumns.Select(column => $"\"{column}\""));
        var values = string.Join(", ", CX39aDTargetColumns.Select(column => overrides.TryGetValue(column, out var value) ? value : $"\"{column}\""));
        return $"""INSERT INTO nutrition."OwnNutritionTargets" ({columns}) SELECT {values} FROM nutrition."OwnNutritionTargets" WHERE "Id" = @id""";
    }
}
