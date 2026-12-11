using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX21a at the database (TRN-049), with crafted SQL: one answer a day for a trainee, a kind and a
/// subject; the kind one of three names; the rows the house's alone, never changed or deleted (the database and the
/// application each refuse); another space never reads them and a row naming another space's profile is refused; and the
/// migration, which reverts while no answer exists and then refuses. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX21aDInsertSql =
        """
        INSERT INTO training."TraineeOfferAnswers" ("Id", "TenantId", "ClientProfileId", "Kind", "SubjectId", "AnsweredOn")
        VALUES (@id, @tenant, @profile, @kind, @subject, @day)
        """;

    [TestMethod]
    public async Task CX21aDOneAnswerADayOfThreeKindsInTheHouseNeverChangedNorDeletedNorReadElsewhere()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx21a-d-rows", withCoach: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-d-rows-talia@example.test", "Talia", "Wexford", address: "198.51.100.191");
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx21a-d-rows-zeina@example.test", "Zeina Aoun", "CX21a Rows Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx21a-d-rows-karim@example.test", true);
        var answerId = Guid.NewGuid();

        (string Name, object Value)[] Row(Guid tenant, Guid profile, string kind, DateOnly day, Guid? id = null) =>
        [
            ("id", id ?? Guid.NewGuid()), ("tenant", tenant), ("profile", profile), ("kind", kind), ("subject", house.SquatId),
            ("day", day),
        ];

        // One a day: the second refused by the unique index; the next day, or another kind, kept.
        await Phase6ExecuteAsync(CX21aDInsertSql, Row(house.TenantId, talia.ProfileId, "Stall", today, answerId));
        var twice = await CX11aDRefusedAsync(CX21aDInsertSql, Row(house.TenantId, talia.ProfileId, "Stall", today));
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneTraineeOfferAnswerADay), (twice.SqlState, twice.ConstraintName));
        await Phase6ExecuteAsync(CX21aDInsertSql, Row(house.TenantId, talia.ProfileId, "Stall", today.AddDays(1)));
        await Phase6ExecuteAsync(CX21aDInsertSql, Row(house.TenantId, talia.ProfileId, "AfterStarter", today));

        // The kind is one of three names, never another word or a number.
        foreach (var kind in new[] { "Bogus", "stall", "3" })
        {
            var refused = await CX11aDRefusedAsync(CX21aDInsertSql, Row(house.TenantId, talia.ProfileId, kind, today.AddDays(2)));
            Assert.AreEqual(("23514", (string?)"CK_TraineeOfferAnswers_Kind"), (refused.SqlState, refused.ConstraintName), kind);
        }

        // In a coach's space, refused before anything else is weighed; in the house, a profile of another space is refused
        // by the composite key.
        await CX11aDAssertGuardAsync(
            "TraineeOfferAnswers rows belong to the house alone",
            CX21aDInsertSql,
            Row(outside, karimId, "Stall", today));
        var foreign = await CX11aDRefusedAsync(CX21aDInsertSql, Row(house.TenantId, karimId, "Stall", today));
        Assert.AreEqual(
            ("23503", (string?)"FK_TraineeOfferAnswers_ClientProfiles_TenantId_ClientProfileId"),
            (foreign.SqlState, foreign.ConstraintName));

        // Never changed nor deleted, by the database or by the application.
        foreach (var sql in new[]
        {
            """UPDATE training."TraineeOfferAnswers" SET "AnsweredOn" = "AnsweredOn" + 1 WHERE "Id" = @id""",
            """UPDATE training."TraineeOfferAnswers" SET "Kind" = 'ProOn' WHERE "Id" = @id""",
            """DELETE FROM training."TraineeOfferAnswers" WHERE "Id" = @id""",
        })
        {
            var refused = await CX11aDRefusedAsync(sql, ("id", answerId));
            Assert.AreEqual(("55000", "TraineeOfferAnswers is append-only"), (refused.SqlState, refused.MessageText), sql);
        }

        await using (var scope = RequiredFactory.Services.CreateAsyncScope())
        {
            scope.ServiceProvider.GetRequiredService<IMutableTenantContext>().SetTenant(house.TenantId);
            var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
            context.TraineeOfferAnswers.Remove(await context.TraineeOfferAnswers.SingleAsync(item => item.Id == answerId));
            var thrown = await Assert.ThrowsExactlyAsync<InvalidOperationException>(() => context.SaveChangesAsync());
            Assert.AreEqual("Answers to TB Gym's offers are append-only.", thrown.Message);
        }

        // The house reads its three; the coach's space reads none (the tenant filter).
        Assert.AreEqual(3L, await A7ScalarAsync("""SELECT count(*) FROM training."TraineeOfferAnswers" """));
        Assert.AreEqual(3, await CX21aDCountInScopeAsync(house.TenantId));
        Assert.AreEqual(0, await CX21aDCountInScopeAsync(outside));
    }

    [TestMethod]
    public async Task CX21aDTheAnswersMigrationRevertsWhileNoAnswerIsKeptAndThenStops()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM pg_tables WHERE schemaname = 'training' AND tablename = 'TraineeOfferAnswers')
                 + (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('TR_TraineeOfferAnswers_House', 'TR_TraineeOfferAnswers_AppendOnly'))
            """;
        N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx21a-d-migration", withCoach: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx21a-d-migration-talia@example.test", "Talia", "Wexford", address: "198.51.100.192");
        Assert.AreEqual(3L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_TraineeOffers", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With no answer: back to the schema before it, the trainee kept; then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(1L, await N9c3ACountAsync("""SELECT count(*) FROM clients."ClientProfiles" WHERE "Id" = @id""", talia.ProfileId));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(3L, await A7ScalarAsync(schemaSql));

        // Once a trainee answers, the way back stops with a plain message and the migration stays.
        await CX21aDeclinedAsync(talia.Client, "Stall", house.SquatId);
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(3L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(1L, await CX21aAnswersOfAsync(talia.ProfileId));
        await AssertStatusAsync(await talia.Client.GetAsync(CX21aOffersUrl), HttpStatusCode.OK);
    }

    /// <summary>The answers the tenant-filtered set reads in a scope holding <paramref name="tenantId"/>.</summary>
    private async Task<int> CX21aDCountInScopeAsync(Guid tenantId)
    {
        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<IMutableTenantContext>().SetTenant(tenantId);
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        return await context.TraineeOfferAnswers.CountAsync(TestContext.CancellationTokenSource.Token);
    }
}
