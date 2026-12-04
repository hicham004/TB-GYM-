using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX11a1 at the database (TRN-038), with crafted SQL: the follows' guard takes a live follow of an
/// offered listing marked Start here, by a self-directed profile, at a published version of that listing's program, and
/// nothing else; a live follow changes only its first day and its end, an ended one nothing, and none is deleted; the end
/// and its reason go together; one live follow a trainee and each key once; the rows stay in the house; and the migration,
/// which reverts while no follow exists and then refuses. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX11aDInsertSql =
        """
        INSERT INTO training."StarterFollows"
            ("Id", "TenantId", "ClientProfileId", "ListingId", "TemplateId", "TemplateVersionId", "StartsOn", "IdempotencyKey",
             "MutationSequence")
        VALUES (@id, @tenant, @profile, @listing, @template, @version, @startsOn, @key, 0)
        """;

    private const string CX11aDNotSelfDirected = "A self-directed trainee follows the starter";

    private const string CX11aDNotAStarter = "A follow names an offered listing marked Start here, of its program";

    private const string CX11aDNotPublished = "A follow names a published version of its program";

    private const string CX11aDLiveChanges = "A live follow of the starter changes only its first day and its end";

    private const string CX11aDEndedFrozen = "An ended follow of the starter never changes";

    private const string CX11aDNeverDeleted = "A follow of the starter is never deleted";

    [TestMethod]
    public async Task CX11aDTheGuardTakesOnlyALiveFollowOfAnOfferedStarterAtAPublishedVersionByASelfDirectedTrainee()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("d-insert");
        var (house, gym, gymListing, home, homeListing) = starter;
        var plain = await PublishProgramAsync(house.Owner, N9c3ADirectProgram("CX11a Strength Base 1", 1, house.RowId));
        var plainListing = await N9c3AOfferedAsync(house.Owner, plain.TemplateId, "Lifters past the basics");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-d-insert-talia@example.test", "Talia", "Wexford", address: "198.51.100.61");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a-d-insert-jad@example.test", "Jad", "Saliba", address: "198.51.100.62");
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx11a-d-insert-rita@example.test", true);

        (string Name, object Value)[] Row(Guid profile, Guid listing, Guid template, Guid version, Guid? id = null, Guid? key = null) =>
        [
            ("id", id ?? Guid.NewGuid()), ("tenant", house.TenantId), ("profile", profile), ("listing", listing),
            ("template", template), ("version", version), ("startsOn", today), ("key", key ?? Guid.NewGuid()),
        ];

        // A client the house invited is no self-directed trainee.
        await CX11aDAssertGuardAsync(CX11aDNotSelfDirected, CX11aDInsertSql, Row(ritaId, gymListing.ListingId, gym.TemplateId, gym.Id));

        // A listing that does not start here, one that names another program, and a withdrawn starter.
        await CX11aDAssertGuardAsync(CX11aDNotAStarter, CX11aDInsertSql, Row(jad.ProfileId, plainListing.ListingId, plain.TemplateId, plain.Id));
        await CX11aDAssertGuardAsync(CX11aDNotAStarter, CX11aDInsertSql, Row(jad.ProfileId, gymListing.ListingId, plain.TemplateId, plain.Id));
        await N9c3AWithdrawnAsync(house.Owner, home.TemplateId, homeListing.Version);
        await CX11aDAssertGuardAsync(CX11aDNotAStarter, CX11aDInsertSql, Row(jad.ProfileId, homeListing.ListingId, home.TemplateId, home.Id));

        // A version of another program, and an unpublished version of its own.
        await CX11aDAssertGuardAsync(CX11aDNotPublished, CX11aDInsertSql, Row(jad.ProfileId, gymListing.ListingId, gym.TemplateId, plain.Id));
        var unpublished = Guid.NewGuid();
        await Phase6ExecuteAsync(
            """
            INSERT INTO training."ProgramTemplateVersions"
            SELECT (jsonb_populate_record(
                NULL::training."ProgramTemplateVersions",
                to_jsonb(version) || jsonb_build_object('Id', @unpublished, 'VersionNumber', version."VersionNumber" + 100, 'IsPublished', false))).*
            FROM training."ProgramTemplateVersions" version
            WHERE version."Id" = @id
            """,
            ("unpublished", unpublished),
            ("id", gym.Id));
        await CX11aDAssertGuardAsync(CX11aDNotPublished, CX11aDInsertSql, Row(jad.ProfileId, gymListing.ListingId, gym.TemplateId, unpublished));

        // A follow begins live.
        await CX11aDAssertGuardAsync(
            "A follow of the starter begins live",
            """
            INSERT INTO training."StarterFollows"
                ("Id", "TenantId", "ClientProfileId", "ListingId", "TemplateId", "TemplateVersionId", "StartsOn", "IdempotencyKey",
                 "MutationSequence", "EndedAtUtc", "EndReason")
            VALUES (@id, @tenant, @profile, @listing, @template, @version, @startsOn, @key, 0, now(), 'Stopped')
            """,
            Row(jad.ProfileId, gymListing.ListingId, gym.TemplateId, gym.Id));
        Assert.AreEqual(0L, await A7ScalarAsync("""SELECT count(*) FROM training."StarterFollows" """), "Nothing was kept.");

        // Everything right: kept. A second live follow of the same trainee, the other place's included, is refused by the
        // partial unique index.
        await Phase6ExecuteAsync(CX11aDInsertSql, Row(jad.ProfileId, gymListing.ListingId, gym.TemplateId, gym.Id));
        await CX19aOfferedAsync(house.Owner, home.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true,
            version: (await N9c3AListingsAsync(house.Owner)).Single(item => item.ListingId == homeListing.ListingId).Version);
        var second = await CX11aDRefusedAsync(CX11aDInsertSql, Row(jad.ProfileId, homeListing.ListingId, home.TemplateId, home.Id));
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneLiveStarterFollow), (second.SqlState, second.ConstraintName));

        // A key is used once in the house: Talia's key, once her follow is stopped, refused under a crafted row of hers.
        var key = Guid.NewGuid();
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, key);
        await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        var reused = await CX11aDRefusedAsync(CX11aDInsertSql, Row(talia.ProfileId, homeListing.ListingId, home.TemplateId, home.Id, key: key));
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneStarterFollowPerKey), (reused.SqlState, reused.ConstraintName));
        Assert.AreEqual(2L, await A7ScalarAsync("""SELECT count(*) FROM training."StarterFollows" """));
    }

    [TestMethod]
    public async Task CX11aDALiveFollowChangesOnlyItsDayAndItsEndAnEndedOneNothingAndNoneIsDeleted()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("d-update");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-d-update-talia@example.test", "Talia", "Wexford");
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        (string Name, object Value)[] byId = [("id", follow.FollowId)];

        // A live follow keeps its trainee, listing, program, version, key and creation.
        foreach (var change in new[]
        {
            $"\"ListingId\" = '{homeListing.ListingId}'",
            $"\"TemplateId\" = '{home.TemplateId}'",
            $"\"TemplateVersionId\" = '{home.Id}'",
            "\"IdempotencyKey\" = gen_random_uuid()",
            "\"ClientProfileId\" = gen_random_uuid()",
            "\"CreatedAtUtc\" = now() - interval '1 day'",
        })
        {
            await CX11aDAssertGuardAsync(
                CX11aDLiveChanges,
                $"""UPDATE training."StarterFollows" SET {change} WHERE "Id" = @id""",
                byId);
        }

        // Its first day (CX11a3's), its sequence and its update stamps may change.
        await Phase6ExecuteAsync(
            """
            UPDATE training."StarterFollows"
            SET "StartsOn" = "StartsOn" + 2, "MutationSequence" = "MutationSequence" + 1, "UpdatedAtUtc" = now()
            WHERE "Id" = @id
            """,
            byId);
        Assert.AreEqual(
            1L,
            await N9c3ACountAsync(
                $"""SELECT count(*) FROM training."StarterFollows" WHERE "Id" = @id AND "StartsOn" = '{N9c3ADay(today.AddDays(2))}'""",
                follow.FollowId));

        // The end and its reason go together, the reason one of two.
        foreach (var end in new[] { "\"EndedAtUtc\" = now()", "\"EndReason\" = 'Stopped'", "\"EndedAtUtc\" = now(), \"EndReason\" = 'Paused'" })
        {
            var refused = await CX11aDRefusedAsync($"""UPDATE training."StarterFollows" SET {end} WHERE "Id" = @id""", byId);
            Assert.AreEqual(("23514", (string?)"CK_StarterFollows_End"), (refused.SqlState, refused.ConstraintName), end);
        }

        // Ended, it changes nothing, its end included; and no follow is ever deleted, live or ended.
        var live = Guid.NewGuid();
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a-d-update-jad@example.test", "Jad", "Saliba", address: "198.51.100.71");
        await Phase6ExecuteAsync(
            CX11aDInsertSql,
            ("id", live), ("tenant", house.TenantId), ("profile", jad.ProfileId), ("listing", homeListing.ListingId),
            ("template", home.TemplateId), ("version", home.Id), ("startsOn", today), ("key", Guid.NewGuid()));
        await CX11aDAssertGuardAsync(CX11aDNeverDeleted, """DELETE FROM training."StarterFollows" WHERE "Id" = @id""", [("id", live)]);
        await Phase6ExecuteAsync(
            """UPDATE training."StarterFollows" SET "EndedAtUtc" = now(), "EndReason" = 'Stopped' WHERE "Id" = @id""",
            byId);
        foreach (var change in new[] { "\"StartsOn\" = \"StartsOn\" + 1", "\"EndedAtUtc\" = NULL, \"EndReason\" = NULL", "\"EndReason\" = 'FollowedAgain'", "\"UpdatedAtUtc\" = now()" })
        {
            await CX11aDAssertGuardAsync(
                CX11aDEndedFrozen,
                $"""UPDATE training."StarterFollows" SET {change} WHERE "Id" = @id""",
                byId);
        }

        await CX11aDAssertGuardAsync(CX11aDNeverDeleted, """DELETE FROM training."StarterFollows" WHERE "Id" = @id""", byId);
        Assert.AreEqual(2L, await A7ScalarAsync("""SELECT count(*) FROM training."StarterFollows" """));

        // The route answers the follow ended as it stands.
        var stopped = await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        Assert.AreEqual((today.AddDays(2), (StarterFollowEndReason?)StarterFollowEndReason.Stopped), (stopped.StartsOn, stopped.EndReason));
    }

    [TestMethod]
    public async Task CX11aDAFollowBelongsToTheHouseAlone()
    {
        N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("d-house");
        var (_, gym, gymListing, _, _) = starter;
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a-d-house-zeina@example.test", "Zeina Aoun", "CX11a House Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx11a-d-house-karim@example.test", true);

        // In a coach's space, refused before anything else is weighed.
        await CX11aDAssertGuardAsync(
            "StarterFollows rows belong to the house alone",
            CX11aDInsertSql,
            [
                ("id", Guid.NewGuid()), ("tenant", outside), ("profile", karimId), ("listing", gymListing.ListingId),
                ("template", gym.TemplateId), ("version", gym.Id), ("startsOn", N9a1HouseToday()), ("key", Guid.NewGuid()),
            ]);
        Assert.AreEqual(0L, await A7ScalarAsync("""SELECT count(*) FROM training."StarterFollows" """));
    }

    [TestMethod]
    public async Task CX11aDTheFollowsMigrationRevertsWhileNoFollowExistsAndThenStops()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM pg_tables WHERE schemaname = 'training' AND tablename = 'StarterFollows')
                 + (SELECT count(*) FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'training' AND p.proname = 'guard_starter_follow')
                 + (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('TR_StarterFollows_House', 'TR_StarterFollows_Protect'))
            """;
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("d-migration");
        var (house, gym, gymListing, _, _) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-d-migration-talia@example.test", "Talia", "Wexford");
        Assert.AreEqual(4L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_StarterFollows", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With no follow: back to the schema before it, every listing kept; then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(2L, await A7ScalarAsync("""SELECT count(*) FROM training."HouseProgramListings" """));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(4L, await A7ScalarAsync(schemaSql));

        // Once a follow exists, the way back stops with a plain message and the migration stays.
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(4L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
        Assert.AreEqual(follow.FollowId, (await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version)).FollowId);
    }

    /// <summary>PostgreSQL's refusal of <paramref name="sql"/>, whatever it is.</summary>
    private async Task<PostgresException> CX11aDRefusedAsync(string sql, params (string Name, object Value)[] parameters) =>
        await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(sql, parameters));

    /// <summary>A trigger's refusal of <paramref name="sql"/> (23514) in exactly <paramref name="words"/>.</summary>
    private async Task CX11aDAssertGuardAsync(string words, string sql, (string Name, object Value)[] parameters)
    {
        var refused = await CX11aDRefusedAsync(sql, parameters);
        Assert.AreEqual(("23514", words), (refused.SqlState, refused.MessageText), sql);
    }
}
