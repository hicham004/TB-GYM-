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
/// which reverts while no follow exists and then refuses. CX11a3's paused weeks and moved sessions: one a week and one a
/// session, a moved session of the follow's version, only a move's day changing, nothing of them written, changed or
/// deleted once the follow ends, the rows the house's alone, and their migration's way down refused once one exists.
/// Every name and address is invented.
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

        // The route answers the starter's read, with no follow live, and the row stays ended as it stands (CX11a3).
        Assert.IsNull((await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version)).Follow);
        var ended = await CX11aEndOfAsync(follow.FollowId);
        Assert.AreEqual((today.AddDays(2), (StarterFollowEndReason?)StarterFollowEndReason.Stopped), (ended.StartsOn, ended.EndReason));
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
        // A refused way back still reverted the later migrations, each in its own transaction: up again before the app
        // is used (trainee plan CX13a1's TraineeAnswers is one of them).
        await migrator.MigrateAsync();
        Assert.IsNull((await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version)).Follow);
        Assert.AreEqual(0L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
    }

    // ---------- CX11a3: a follow's paused weeks and moved sessions ----------

    private const string CX11a3DPauseSql =
        """
        INSERT INTO training."StarterFollowPauses" ("Id", "TenantId", "StarterFollowId", "WeekOf")
        VALUES (@id, @tenant, @follow, @day)
        """;

    private const string CX11a3DMoveSql =
        """
        INSERT INTO training."StarterFollowMoves" ("Id", "TenantId", "StarterFollowId", "TemplateSessionId", "MovedTo")
        VALUES (@id, @tenant, @follow, @session, @day)
        """;

    [TestMethod]
    public async Task CX11a3DADayIsOneAWeekOrASessionOfTheFollowsVersionOnlyItsDayMovesAndEndedItIsFrozen()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3d-rows");
        var tenant = setup.House.TenantId;
        using var talia = await N9a1TraineeAsync(tenant, "cx11a3-d-rows-talia@example.test", "Talia", "Wexford", address: "198.51.100.231");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var plainDayA = (await CX11a2SessionsAsync(setup.Plain.Id))[0];
        var (pauseId, moveId) = (Guid.NewGuid(), Guid.NewGuid());

        (string Name, object Value)[] Pause(DateOnly weekOf, Guid? id = null) =>
            [("id", id ?? Guid.NewGuid()), ("tenant", tenant), ("follow", follow.FollowId), ("day", weekOf)];
        (string Name, object Value)[] Move(Guid session, DateOnly movedTo, Guid? id = null) =>
            [("id", id ?? Guid.NewGuid()), ("tenant", tenant), ("follow", follow.FollowId), ("session", session), ("day", movedTo)];

        // One a week and one a session: the second refused by the unique index.
        await Phase6ExecuteAsync(CX11a3DPauseSql, Pause(today, pauseId));
        var week = await CX11aDRefusedAsync(CX11a3DPauseSql, Pause(today));
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneStarterPausePerWeek), (week.SqlState, week.ConstraintName));
        await Phase6ExecuteAsync(CX11a3DMoveSql, Move(sessions[1], today, moveId));
        var session = await CX11aDRefusedAsync(CX11a3DMoveSql, Move(sessions[1], today.AddDays(1)));
        Assert.AreEqual(("23505", (string?)DatabaseConstraintNames.OneStarterMovePerSession), (session.SqlState, session.ConstraintName));

        // A moved session is one of the follow's version, not another program's.
        await CX11aDAssertGuardAsync("A moved day names a session of the version its follow follows", CX11a3DMoveSql, Move(plainDayA, today));

        // A pause keeps its week and a move its session, its follow and its creation; the move's day alone changes.
        const string onlyTheDay = "A paused week keeps its week and a moved day its session; only the day moves";
        foreach (var (table, change) in new[]
        {
            ("StarterFollowPauses", "\"WeekOf\" = \"WeekOf\" + 7"),
            ("StarterFollowPauses", "\"CreatedAtUtc\" = now() - interval '1 day'"),
            ("StarterFollowMoves", $"\"TemplateSessionId\" = '{sessions[3]}'"),
            ("StarterFollowMoves", "\"StarterFollowId\" = gen_random_uuid()"),
        })
        {
            var id = table == "StarterFollowPauses" ? pauseId : moveId;
            await CX11aDAssertGuardAsync(onlyTheDay, $"""UPDATE training."{table}" SET {change} WHERE "Id" = @id""", [("id", id)]);
        }

        await Phase6ExecuteAsync(
            """UPDATE training."StarterFollowMoves" SET "MovedTo" = "MovedTo" + 2, "UpdatedAtUtc" = now() WHERE "Id" = @id""",
            ("id", moveId));
        Assert.AreEqual(
            1L,
            await N9c3ACountAsync(
                $"""SELECT count(*) FROM training."StarterFollowMoves" WHERE "Id" = @id AND "MovedTo" = '{N9c3ADay(today.AddDays(2))}'""",
                moveId));

        // Under a live follow a pause is taken back and a move put back.
        var spare = Guid.NewGuid();
        await Phase6ExecuteAsync(CX11a3DPauseSql, Pause(today.AddDays(7), spare));
        await Phase6ExecuteAsync("""DELETE FROM training."StarterFollowPauses" WHERE "Id" = @id""", ("id", spare));
        await Phase6ExecuteAsync(CX11a3DMoveSql, Move(sessions[2], today, spare));
        await Phase6ExecuteAsync("""DELETE FROM training."StarterFollowMoves" WHERE "Id" = @id""", ("id", spare));

        // Ended, nothing of either is written, changed or deleted.
        Assert.IsNull((await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version)).Follow);
        const string frozen = "The days of an ended follow of the starter stay as they were";
        foreach (var (sql, parameters) in new (string, (string Name, object Value)[])[]
        {
            (CX11a3DPauseSql, Pause(today.AddDays(14))),
            (CX11a3DMoveSql, Move(sessions[2], today)),
            ("""UPDATE training."StarterFollowPauses" SET "UpdatedAtUtc" = now() WHERE "Id" = @id""", [("id", pauseId)]),
            ("""UPDATE training."StarterFollowMoves" SET "MovedTo" = "MovedTo" + 1 WHERE "Id" = @id""", [("id", moveId)]),
            ("""DELETE FROM training."StarterFollowPauses" WHERE "Id" = @id""", [("id", pauseId)]),
            ("""DELETE FROM training."StarterFollowMoves" WHERE "Id" = @id""", [("id", moveId)]),
        })
        {
            await CX11aDAssertGuardAsync(frozen, sql, parameters);
        }

        Assert.AreEqual((1L, 1L), await CX11a3DaysOfAsync(follow.FollowId));
    }

    [TestMethod]
    public async Task CX11a3DAFollowsDaysBelongToTheHouseAlone()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3d-house");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-d-house-talia@example.test", "Talia", "Wexford", address: "198.51.100.232");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var session = (await CX11a2SessionsAsync(setup.Starter.Id))[1];
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a3-d-house-zeina@example.test", "Zeina Aoun", "CX11a3 House Gym");

        // In a coach's space, refused before anything else is weighed.
        await CX11aDAssertGuardAsync(
            "StarterFollowPauses rows belong to the house alone",
            CX11a3DPauseSql,
            [("id", Guid.NewGuid()), ("tenant", outside), ("follow", follow.FollowId), ("day", today)]);
        await CX11aDAssertGuardAsync(
            "StarterFollowMoves rows belong to the house alone",
            CX11a3DMoveSql,
            [("id", Guid.NewGuid()), ("tenant", outside), ("follow", follow.FollowId), ("session", session), ("day", today)]);
        Assert.AreEqual(
            0L,
            await A7ScalarAsync("""SELECT (SELECT count(*) FROM training."StarterFollowPauses") + (SELECT count(*) FROM training."StarterFollowMoves")"""));
    }

    [TestMethod]
    public async Task CX11a3DTheDaysMigrationRevertsWhileNoDayIsKeptAndThenStops()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM pg_tables WHERE schemaname = 'training' AND tablename IN ('StarterFollowPauses', 'StarterFollowMoves'))
                 + (SELECT count(*) FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'training' AND p.proname = 'guard_starter_follow_day')
                 + (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN (
                    'TR_StarterFollowPauses_House', 'TR_StarterFollowPauses_Protect',
                    'TR_StarterFollowMoves_House', 'TR_StarterFollowMoves_Protect'))
            """;
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3d-migration");
        var thisWeek = await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-d-migration-talia@example.test", "Talia", "Wexford", address: "198.51.100.233");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        // Day A: the session this week places (today), which CX14a's checks let move.
        var dayA = (await CX11a2SessionsAsync(setup.Starter.Id))[0];
        Assert.AreEqual(7L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_StarterDays", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        async Task AssertStopsAsync(string what)
        {
            var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
            var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
                ?? throw new AssertFailedException($"{what}: expected PostgreSQL's refusal, not {thrown}");
            Assert.AreEqual("55000", refused.SqlState, $"{what}: {refused.MessageText}");
            Assert.Contains("roll forward", refused.MessageText);
            Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
            Assert.AreEqual(7L, await A7ScalarAsync(schemaSql), what);
            // A refused way back still reverted the later migrations, each in its own transaction: up again before the app
            // is used (trainee plan CX13a1's TraineeAnswers is one of them).
            await migrator.MigrateAsync();
        }

        // With no day kept: back to the schema before it, the follow kept; then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(7L, await A7ScalarAsync(schemaSql));

        // A paused week stops the way back; taken back, a moved session stops it too, and both stay as they are.
        var paused = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, follow.FollowId, thisWeek, follow.Version));
        await AssertStopsAsync("a paused week");
        var back = await CX11a3OkAsync(CX11a3ResumeAsync(talia.Client, follow.FollowId, thisWeek, paused.Follow!.Version));
        await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, follow.FollowId, dayA, today, back.Follow!.Version));
        await AssertStopsAsync("a moved session");
        Assert.AreEqual((0L, 1L), await CX11a3DaysOfAsync(follow.FollowId));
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
