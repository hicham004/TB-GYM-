using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX39b (NUT-018) in the database, past the API: a week weighed is append-only, one a target and
/// week, holds its outcome's columns, and belongs only to a worked-out target of a self-directed trainee from that target's
/// third week. The migration reverts until a week was weighed.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX39bDSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class WHERE oid = to_regclass('nutrition."OwnTargetWeeklyChecks"'))
          + (SELECT count(*) FROM pg_proc WHERE proname = 'guard_own_target_weekly_check')
          + (SELECT count(*) FROM pg_trigger WHERE tgname IN ('TR_OwnTargetWeeklyChecks_Guard', 'TR_OwnTargetWeeklyChecks_AppendOnly'))
        """;

    private const long CX39bDSchemaObjects = 4;

    private static readonly string[] CX39bDCheckColumns =
    [
        "Id", "TenantId", "ClientProfileId", "OwnNutritionTargetId", "WeekStart", "Outcome", "StoppedAtFloor", "Guard",
        "BeforeCalories", "AfterCalories", "ShownCalories", "MoveCalories", "FloorCalories", "MethodKey", "MethodVersion", "Facts",
    ];

    [TestMethod]
    public async Task CX39bDAWeekWeighedIsAppendOnlyOnceATargetAndWeekAndOnlyAWorkedOutTargetsFromItsThirdWeek()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39b-d-guard");
        await CX14aWeekStartsTodayAsync(space.House.TenantId, today);
        using var talia = await CX39aDTraineeWithTargetAsync(space, "cx39b-d-guard-talia@example.test", today, "198.51.100.227");
        N9b1FSetHouseDay(today.AddDays(14));
        await CX39bCheckedAsync(talia.Client);
        var check = await CX39aScalarAsync<Guid>("""SELECT "Id" FROM nutrition."OwnTargetWeeklyChecks" WHERE "ClientProfileId" = @id""", talia.ProfileId);

        foreach (var sql in new[]
        {
            """UPDATE nutrition."OwnTargetWeeklyChecks" SET "AfterCalories" = 2400 WHERE "Id" = @id""",
            """DELETE FROM nutrition."OwnTargetWeeklyChecks" WHERE "Id" = @id""",
        })
        {
            var refused = await N9a1RefusedBySqlAsync(sql, ("id", check));
            Assert.AreEqual(("55000", "OwnTargetWeeklyChecks is append-only"), (refused.SqlState, refused.MessageText), sql);
        }

        // One check a target and week.
        var twice = await N9a1RefusedBySqlAsync(CX39bDCopySql([]), ("id", check));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneOwnTargetWeeklyCheckPerWeek), (twice.SqlState, twice.ConstraintName));

        // The checks hold an outcome's columns, whatever writes it (a week later, so the unique index is not what refuses);
        // a floor stop or AtFloor with no guard is refused too, though a NULL guard makes IN unknown.
        foreach (var (overrides, constraint) in new (Dictionary<string, string>, string)[]
        {
            (new() { ["Outcome"] = "'Moved'" }, "CK_OwnTargetWeeklyChecks_Outcome"),
            (new() { ["MoveCalories"] = "-200", ["AfterCalories"] = "\"BeforeCalories\" - 200", ["Outcome"] = "'Moved'" }, "CK_OwnTargetWeeklyChecks_Outcome"),
            (new() { ["AfterCalories"] = "\"BeforeCalories\" - 60" }, "CK_OwnTargetWeeklyChecks_Numbers"),
            (new() { ["FloorCalories"] = "\"BeforeCalories\" - 50", ["AfterCalories"] = "\"BeforeCalories\" - 100", ["MoveCalories"] = "-100", ["Outcome"] = "'Moved'" }, "CK_OwnTargetWeeklyChecks_Numbers"),
            (new() { ["Guard"] = "'LowBmi'" }, "CK_OwnTargetWeeklyChecks_Guard"),
            (new() { ["Outcome"] = "'AtFloor'" }, "CK_OwnTargetWeeklyChecks_Guard"),
            (new() { ["Outcome"] = "'Moved'", ["MoveCalories"] = "-100", ["AfterCalories"] = "\"BeforeCalories\" - 100", ["StoppedAtFloor"] = "true" }, "CK_OwnTargetWeeklyChecks_Guard"),
            (new() { ["MethodKey"] = "'SelfServeTarget'" }, "CK_OwnTargetWeeklyChecks_Method"),
        })
        {
            overrides.TryAdd("WeekStart", "\"WeekStart\" + 7");
            var refused = await N9a1RefusedBySqlAsync(CX39bDCopySql(overrides), ("id", check));
            Assert.AreEqual(("23514", constraint), (refused.SqlState, refused.ConstraintName), string.Join(", ", overrides));
        }

        // Not before 14 days after the target took effect, and never for a number of one's own.
        const string notWeighed = "Only a worked-out target of a self-directed trainee is weighed, from 14 days after it took effect";
        var early = await N9a1RefusedBySqlAsync(CX39bDCopySql(new() { ["WeekStart"] = "\"WeekStart\" - 1" }), ("id", check));
        Assert.AreEqual(("23514", notWeighed), (early.SqlState, early.MessageText));
        await CX39aOwnedAsync(talia.Client, Guid.NewGuid(), 2_400m);
        var own = await CX39aScalarAsync<Guid>(
            """SELECT "Id" FROM nutrition."OwnNutritionTargets" WHERE "ClientProfileId" = @id AND "Kind" = 'OwnNumber'""",
            talia.ProfileId);
        var ownWeek = await N9a1RefusedBySqlAsync(
            CX39bDCopySql(new() { ["OwnNutritionTargetId"] = "@own", ["WeekStart"] = "\"WeekStart\" + 28" }),
            ("id", check),
            ("own", own));
        Assert.AreEqual(("23514", notWeighed), (ownWeek.SqlState, ownWeek.MessageText));
        Assert.AreEqual(1L, await CX39bChecksAsync(talia.ProfileId));
    }

    [TestMethod]
    public async Task CX39bDTheMigrationRevertsWhileNoWeekIsWeighedAndRefusesOnceOneIs()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx39b-d-migration");
        await CX14aWeekStartsTodayAsync(space.House.TenantId, today);
        using var talia = await CX39aDTraineeWithTargetAsync(space, "cx39b-d-migration-talia@example.test", today, "198.51.100.228");
        Assert.AreEqual(CX39bDSchemaObjects, await A7ScalarAsync(CX39bDSchemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_OwnTargetWeeklyChecks", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // A target alone is no week weighed: going back drops the table, the guard and its triggers; reapplied, all is back.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(CX39bDSchemaSql));
        Assert.DoesNotContain(migration, await context.Database.GetAppliedMigrationsAsync());
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX39bDSchemaObjects, await A7ScalarAsync(CX39bDSchemaSql));

        // Once a week was weighed, the way back stops with a plain message and the migration stays.
        N9b1FSetHouseDay(today.AddDays(14));
        await CX39bCheckedAsync(talia.Client);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(CX39bDSchemaObjects, await A7ScalarAsync(CX39bDSchemaSql));
        await migrator.MigrateAsync();
        Assert.AreEqual(1L, await CX39bChecksAsync(talia.ProfileId));
    }

    /// <summary>An insert copying the check <c>@id</c> under a new id, each column in <paramref name="overrides"/> replaced.</summary>
    private static string CX39bDCopySql(Dictionary<string, string> overrides)
    {
        overrides.TryAdd("Id", "gen_random_uuid()");
        var columns = string.Join(", ", CX39bDCheckColumns.Select(column => $"\"{column}\""));
        var values = string.Join(", ", CX39bDCheckColumns.Select(column => overrides.TryGetValue(column, out var value) ? value : $"\"{column}\""));
        return $"""INSERT INTO nutrition."OwnTargetWeeklyChecks" ({columns}) SELECT {values} FROM nutrition."OwnTargetWeeklyChecks" WHERE "Id" = @id""";
    }
}
