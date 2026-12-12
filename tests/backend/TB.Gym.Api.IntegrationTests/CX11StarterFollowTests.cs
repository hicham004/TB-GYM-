using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX11a1, following TB Gym's starter (TRN-038), against PostgreSQL: Start refuses a program marked
/// Start here on Free and under Pro, even once a newer version needs a max; the staff read how often each listing was
/// followed; a self-directed trainee follows an offered starter at its latest version from a day this week, once under
/// one key and one at a time (the other place's starter included), and stops it; a refused follow writes nothing; a
/// follow writes no enrollment, payment, program or start, never blocks a program and outlives Free's renewal; and only
/// the house's own trainee reaches the two routes. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX11aFollowUrl = "/api/training/me/starter";

    private const string CX11aGymStarter = "CX11a Gym Starter";

    private const string CX11aHomeStarter = "CX11a Home Starter";

    private const string CX11aKeyReused = "This idempotency key was already used for another follow.";

    private const string CX11aNotOffered = "TB Gym's starter isn't offered now. Pick a program from the list.";

    private const string CX11aStarterRefusal = "TB Gym's starter is free: start it from its card, no plan needed.";

    // ---------- 1. Start refuses the starter, and the staff count its follows ----------

    [TestMethod]
    public async Task CX11aStartRefusesTheStarterOnFreeAndUnderProAndTheStaffReadHowOftenItWasFollowed()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("count");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-count-talia@example.test", "Talia", "Wexford", address: "198.51.100.11");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a-count-jad@example.test", "Jad", "Saliba", address: "198.51.100.12");

        // On Free and under Pro: the read refuses both starters with their own code, and Start answers it.
        foreach (var what in new[] { "on Free", "under Pro" })
        {
            if (what == "under Pro")
            {
                await N9c1AskAndBookAsync(house.Space, talia);
            }

            var read = await N9c3AReadAsync(talia.Client);
            Assert.AreEqual(what == "under Pro", read.Pass is not null, what);
            foreach (var (listing, version) in new[] { (gymListing, gym), (homeListing, home) })
            {
                var entry = read.Programs.Single(item => item.ListingId == listing.ListingId);
                Assert.AreEqual((true, false, (string?)"house_program_starter"), (entry.StartsHere, entry.CanStart, entry.Refusal), what);
                Assert.AreEqual(
                    ("house_program_starter", CX11aStarterRefusal),
                    await A7ConflictAsync(await N9c3AStartAsync(talia.Client, listing.ListingId, version.Id, Guid.NewGuid())),
                    what);
            }
        }

        // The follows of each listing, ended ones included: Talia follows the gym's; Jad follows it, stops, and follows
        // the home one. Nobody started either.
        var taliaFollow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        var jadFollow = await CX11aFollowedAsync(jad.Client, gymListing.ListingId, gym.Id, today.AddDays(2), Guid.NewGuid());
        await CX11aStoppedAsync(jad.Client, jadFollow.FollowId, jadFollow.Version);
        await CX11aFollowedAsync(jad.Client, homeListing.ListingId, home.Id, today.AddDays(1), Guid.NewGuid());
        foreach (var staff in new[] { house.Owner, house.House.Coach! })
        {
            var listings = await N9c3AListingsAsync(staff);
            CollectionAssert.AreEquivalent(
                new[] { (gymListing.ListingId, 2, 0), (homeListing.ListingId, 1, 0) },
                listings.Select(item => (item.ListingId, item.TimesFollowed, item.TimesStarted)).ToArray());
        }

        // A newer version of the gym's starter works its weights out from a max: out of the trainee's slot, and still
        // never started as a dated program; Talia's follow keeps the version she followed.
        var heavier = await PublishProgramAsync(house.Owner, N9c3AProgram(CX11aGymStarter, 1, house.SquatId, house.RowId), gym, 1);
        var gymEntry = (await N9c3AReadAsync(talia.Client)).Programs.Single(item => item.ListingId == gymListing.ListingId);
        Assert.AreEqual((false, false, (string?)"house_program_starter"), (gymEntry.StartsHere, gymEntry.CanStart, gymEntry.Refusal));
        Assert.AreEqual(
            ("house_program_starter", CX11aStarterRefusal),
            await A7ConflictAsync(await N9c3AStartAsync(talia.Client, gymListing.ListingId, heavier.Id, Guid.NewGuid())));
        Assert.AreEqual(
            1L,
            await N9c3ACountAsync(
                $"""SELECT count(*) FROM training."StarterFollows" WHERE "Id" = @id AND "TemplateVersionId" = '{gym.Id}' AND "EndedAtUtc" IS NULL""",
                taliaFollow.FollowId));
        Assert.AreEqual((0L, 0L), (await N9c3AProgramsOfAsync(talia.ProfileId), await N9c3AStartsOfAsync(talia.ProfileId)));
    }

    // ---------- 2. a follow from a day this week, once under one key, and its stop ----------

    [TestMethod]
    public async Task CX11aATraineeFollowsTheStarterFromADayThisWeekUnderOneKeyAndStopsIt()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("follow");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-follow-talia@example.test", "Talia", "Wexford", address: "198.51.100.21");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a-follow-jad@example.test", "Jad", "Saliba", address: "198.51.100.22");

        // Yesterday and seven days on are refused in plain words, as is an empty key; nothing is kept.
        var window = $"Pick a day from today to {HouseProgramRules.Day(today.AddDays(6))}.";
        foreach (var day in new[] { today.AddDays(-1), today.AddDays(7) })
        {
            Assert.AreEqual(
                window,
                await A7FieldErrorAsync(await CX11aFollowAsync(talia.Client, gymListing.ListingId, gym.Id, day, Guid.NewGuid()), "startsOn"),
                N9c3ADay(day));
        }

        Assert.AreEqual(
            "A non-empty idempotency key is required.",
            await A7FieldErrorAsync(await CX11aFollowAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.Empty), "idempotencyKey"));
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(talia.ProfileId));

        // Six days on: the latest version followed, with no end.
        var key = Guid.NewGuid();
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today.AddDays(6), key);
        Assert.AreEqual(
            (gymListing.ListingId, gym.TemplateId, gym.Id, CX11aGymStarter, today.AddDays(6), (DateTimeOffset?)null, (StarterFollowEndReason?)null),
            (follow.ListingId, follow.TemplateId, follow.TemplateVersionId, follow.ProgramName, follow.StartsOn, follow.EndedAtUtc, follow.EndReason));

        // The key replayed answers the first follow; under another day, listing or version, or by another trainee, it
        // is refused.
        Assert.AreEqual(follow, await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today.AddDays(6), key));
        foreach (var (caller, listingId, versionId, day) in new[]
        {
            (talia.Client, gymListing.ListingId, gym.Id, today),
            (talia.Client, homeListing.ListingId, home.Id, today.AddDays(6)),
            (talia.Client, gymListing.ListingId, home.Id, today.AddDays(6)),
            (jad.Client, gymListing.ListingId, gym.Id, today.AddDays(6)),
        })
        {
            Assert.AreEqual(
                ("idempotency_conflict", CX11aKeyReused),
                await A7ConflictAsync(await CX11aFollowAsync(caller, listingId, versionId, day, key)));
        }

        // While it is live, neither starter is followed again, the other place's included, and the words name the one
        // followed.
        var followed = $"You've started {CX11aGymStarter} already. Carry on with it, or stop it to start again from week 1.";
        foreach (var (listingId, versionId) in new[] { (gymListing.ListingId, gym.Id), (homeListing.ListingId, home.Id) })
        {
            Assert.AreEqual(
                ("starter_followed", followed),
                await A7ConflictAsync(await CX11aFollowAsync(talia.Client, listingId, versionId, today, Guid.NewGuid())));
        }

        Assert.AreEqual((1L, 0L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aFollowsOfAsync(jad.ProfileId)));

        // Another person's follow and one that does not exist are not found; a stale version is refused.
        await AssertStatusAsync(await CX11aStopAsync(jad.Client, follow.FollowId, follow.Version), HttpStatusCode.NotFound);
        await AssertStatusAsync(await CX11aStopAsync(talia.Client, Guid.NewGuid(), follow.Version), HttpStatusCode.NotFound);
        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11aStopAsync(talia.Client, follow.FollowId, follow.Version + 1))).Code);

        // Its own version stops it, now: the answer is the starter's read with no follow live (CX11a3), and the row is
        // ended as stopped. Stopped twice, under any version, it answers the same and writes nothing; the key replayed
        // answers the read as it stands.
        var stopped = await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        Assert.AreEqual((true, (StarterFollowView?)null, 0, 0), (stopped.IsAllowed, stopped.Follow, stopped.SessionCount, stopped.Sessions.Count));
        var end = await CX11aEndOfAsync(follow.FollowId);
        Assert.AreEqual(
            ((DateTimeOffset?)RequiredTestClock.UtcNow, (StarterFollowEndReason?)StarterFollowEndReason.Stopped, today.AddDays(6)),
            end);
        foreach (var version in new uint[] { 0, follow.Version })
        {
            Assert.IsNull((await CX11aStoppedAsync(talia.Client, follow.FollowId, version)).Follow, $"{version}");
            Assert.AreEqual(end, await CX11aEndOfAsync(follow.FollowId), $"{version}");
        }

        var replayed = await CX11aStarterOkAsync(await CX11aFollowAsync(talia.Client, gymListing.ListingId, gym.Id, today.AddDays(6), key));
        Assert.IsNull(replayed.Follow, "The key answers the starter's read as it stands.");
        Assert.AreEqual(1L, await CX11aFollowsOfAsync(talia.ProfileId));

        // Stopped, either starter can be followed again: the home one, from today.
        var again = await CX11aFollowedAsync(talia.Client, homeListing.ListingId, home.Id, today, Guid.NewGuid());
        Assert.AreEqual(
            (homeListing.ListingId, CX11aHomeStarter, today, (DateTimeOffset?)null),
            (again.ListingId, again.ProgramName, again.StartsOn, again.EndedAtUtc));
        Assert.AreNotEqual(follow.FollowId, again.FollowId);
        Assert.AreEqual((2L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));
    }

    // ---------- 3. at once ----------

    [TestMethod]
    public async Task CX11aTwoFollowsAtOnceLeaveOneAndOneKeySentTwiceAtOnceAnswersTheFirst()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("race");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-race-talia@example.test", "Talia", "Wexford");

        // The first follow is held at its insert, holding the trainee's record; the second, of the other place's starter
        // under its own key, waits on that lock and then finds the first live.
        await RefreshCsrfAsync(talia.Client);
        RequiredInsertBarrier.Arm("training.\"StarterFollows\"", 2);
        HttpResponseMessage byFirst;
        HttpResponseMessage bySecond;
        try
        {
            var a = talia.Client.PostAsJsonAsync(
                CX11aFollowUrl,
                CX11aBody(gymListing.ListingId, gym.Id, today, Guid.NewGuid()));
            if (await Task.WhenAny(a, RequiredInsertBarrier.ArrivedAsync(1)) == a)
            {
                Assert.Fail($"The first follow ended before its insert: {(await a).StatusCode} {await (await a).Content.ReadAsStringAsync()}");
            }

            var b = talia.Client.PostAsJsonAsync(
                CX11aFollowUrl,
                CX11aBody(homeListing.ListingId, home.Id, today, Guid.NewGuid()));
            await N9b1FAwaitLockWaitAsync("starter-follow", b);
            RequiredInsertBarrier.Disarm();
            byFirst = await a;
            bySecond = await b;
            Assert.AreEqual(1, RequiredInsertBarrier.Arrived, "Only the first follow's insert was held.");
        }
        finally
        {
            RequiredInsertBarrier.Disarm();
        }

        await AssertStatusAsync(byFirst, HttpStatusCode.OK);
        var first = (await ReadSlicePayloadAsync<StarterView>(byFirst)).Follow!;
        Assert.AreEqual(gymListing.ListingId, first.ListingId);
        Assert.AreEqual(
            ("starter_followed", $"You've started {CX11aGymStarter} already. Carry on with it, or stop it to start again from week 1."),
            await A7ConflictAsync(bySecond));
        Assert.AreEqual((1L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));

        // Stopped, one key sent twice at once: one follow, answered both times.
        await CX11aStoppedAsync(talia.Client, first.FollowId, first.Version);
        await RefreshCsrfAsync(talia.Client);
        var body = CX11aBody(homeListing.ListingId, home.Id, today.AddDays(3), Guid.NewGuid());
        var answers = await Task.WhenAll(
            talia.Client.PostAsJsonAsync(CX11aFollowUrl, body),
            talia.Client.PostAsJsonAsync(CX11aFollowUrl, body));
        foreach (var answer in answers)
        {
            await AssertStatusAsync(answer, HttpStatusCode.OK);
        }

        var once = (await ReadSlicePayloadAsync<StarterView>(answers[0])).Follow!;
        Assert.AreEqual(once, (await ReadSlicePayloadAsync<StarterView>(answers[1])).Follow);
        Assert.AreEqual((homeListing.ListingId, today.AddDays(3)), (once.ListingId, once.StartsOn));
        Assert.AreEqual((2L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));
    }

    // ---------- 4. only an offered starter, at its latest version ----------

    [TestMethod]
    public async Task CX11aOnlyAnOfferedStarterAtItsLatestVersionIsFollowedAndARefusalWritesNothing()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("offered");
        var (house, gym, gymListing, home, homeListing) = starter;
        var owner = house.Owner;
        var plain = await PublishProgramAsync(owner, N9c3ADirectProgram("CX11a Strength Base 1", 1, house.RowId));
        var plainListing = await CX19aOfferedAsync(owner, plain.TemplateId, level: "NewToTheGym", place: "Gym");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-offered-talia@example.test", "Talia", "Wexford");

        async Task AssertNotOfferedAsync(Guid listingId, Guid versionId, string what) =>
            Assert.AreEqual(
                ("starter_not_offered", CX11aNotOffered),
                await A7ConflictAsync(await CX11aFollowAsync(talia.Client, listingId, versionId, today, Guid.NewGuid())),
                what);

        // An offered program that does not start here, and a listing that does not exist.
        await AssertNotOfferedAsync(plainListing.ListingId, plain.Id, "a program not marked Start here");
        await AssertStatusAsync(await CX11aFollowAsync(talia.Client, Guid.NewGuid(), gym.Id, today, Guid.NewGuid()), HttpStatusCode.NotFound);

        // A version no longer the latest: refused in Start's words; the latest is followed later.
        var homeTwo = await PublishProgramAsync(owner, N9c3ADirectProgram(CX11aHomeStarter, 2, house.RowId), home, 1);
        Assert.AreEqual(
            ("house_program_changed", "TB Gym changed this program since you read it. Read it again, then start it."),
            await A7ConflictAsync(await CX11aFollowAsync(talia.Client, homeListing.ListingId, home.Id, today, Guid.NewGuid())));

        // The gym's starter: once its newest version works a weight out from a max, once withdrawn, once archived.
        var heavier = await PublishProgramAsync(owner, N9c3AProgram(CX11aGymStarter, 1, house.SquatId, house.RowId), gym, 1);
        await AssertNotOfferedAsync(gymListing.ListingId, heavier.Id, "its latest version needs a max");
        await AssertNotOfferedAsync(gymListing.ListingId, gym.Id, "its older version, the latest needing a max");
        var light = await PublishProgramAsync(owner, N9c3ADirectProgram(CX11aGymStarter, 1, house.RowId), heavier, 2);
        var withdrawn = await N9c3AWithdrawnAsync(owner, gym.TemplateId, (await N9c3AListingsAsync(owner)).Single(item => item.ListingId == gymListing.ListingId).Version);
        await AssertNotOfferedAsync(gymListing.ListingId, light.Id, "withdrawn");
        await CX19aOfferedAsync(owner, gym.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true, version: withdrawn.Version);
        await Phase6ExecuteAsync("""UPDATE training."ProgramTemplates" SET "IsArchived" = true WHERE "Id" = @id""", ("id", gym.TemplateId));
        await AssertNotOfferedAsync(gymListing.ListingId, light.Id, "archived");
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(talia.ProfileId), "Nothing was kept for a refusal.");

        // Back in use, the gym's starter is followed at its latest version, and its name is that version's.
        await Phase6ExecuteAsync("""UPDATE training."ProgramTemplates" SET "IsArchived" = false WHERE "Id" = @id""", ("id", gym.TemplateId));
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, light.Id, today, Guid.NewGuid());
        Assert.AreEqual((light.Id, CX11aGymStarter), (follow.TemplateVersionId, follow.ProgramName));
        await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version);
        Assert.AreEqual(homeTwo.Id, (await CX11aFollowedAsync(talia.Client, homeListing.ListingId, homeTwo.Id, today, Guid.NewGuid())).TemplateVersionId);
    }

    // ---------- 5. no money, no block on a program, and Free's renewal ----------

    [TestMethod]
    public async Task CX11aAFollowWritesNoMoneyRowNeverBlocksAProgramAndOutlivesFreesRenewal()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("money");
        var (house, gym, gymListing, home, homeListing) = starter;
        var plain = await PublishProgramAsync(house.Owner, N9c3ADirectProgram("CX11a Strength Base 1", 1, house.RowId));
        var plainListing = await N9c3AOfferedAsync(house.Owner, plain.TemplateId, "Lifters past the basics");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-money-talia@example.test", "Talia", "Wexford", address: "198.51.100.51");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a-money-jad@example.test", "Jad", "Saliba", address: "198.51.100.52");
        await N9c1AskAndBookAsync(house.Space, talia);

        // A follow and a stop write no enrollment, payment, program or start.
        var before = await CX11aMoneyRowsAsync();
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        Assert.AreEqual(before, await CX11aMoneyRowsAsync(), "The follow.");
        Assert.IsNull((await CX11aStoppedAsync(talia.Client, follow.FollowId, follow.Version)).Follow);
        Assert.AreEqual(before, await CX11aMoneyRowsAsync(), "The stop.");

        // A live follow never blocks a Pro program's Start, and a running program never blocks a follow.
        var live = await CX11aFollowedAsync(talia.Client, homeListing.ListingId, home.Id, today, Guid.NewGuid());
        var started = await N9c3AStartedAsync(talia.Client, plainListing.ListingId, plain.Id, Guid.NewGuid());
        Assert.AreEqual(plainListing.ListingId, started.ListingId);
        Assert.AreEqual((1L, 1L), (await N9c3AProgramsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));
        await CX11aStoppedAsync(talia.Client, live.FollowId, live.Version);
        await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today.AddDays(1), Guid.NewGuid());
        Assert.AreEqual((3L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));

        // On Free, a follow outlives Free's yearly renewal: still live on the renewed row's first day, and stopped then.
        var jadFollow = await CX11aFollowedAsync(jad.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        var free = (await N9b1FRowsAsync(jad.ProfileId)).Single();
        N9b1FSetHouseDay(free.EndDateExclusive.AddDays(-30));
        await N9b1FSweepAsync();
        Assert.HasCount(2, await N9b1FRowsAsync(jad.ProfileId));
        N9b1FSetHouseDay(free.EndDateExclusive);
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(jad.ProfileId));
        await CX11aStoppedAsync(jad.Client, jadFollow.FollowId, jadFollow.Version);
        Assert.AreEqual((StarterFollowEndReason?)StarterFollowEndReason.Stopped, (await CX11aEndOfAsync(jadFollow.FollowId)).EndReason);
        Assert.AreEqual(0L, await N9c3AProgramsOfAsync(jad.ProfileId));
    }

    // ---------- 6. the house's own trainee alone ----------

    [TestMethod]
    public async Task CX11aOnlyTheHousesOwnTraineeFollowsOrStopsTheStarter()
    {
        var today = N9b1FStartAtMidday();
        using var starter = await CX11aStarterHouseAsync("who");
        var (house, gym, gymListing, home, homeListing) = starter;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a-who-talia@example.test", "Talia", "Wexford");
        var key = Guid.NewGuid();
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, key);
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx11a-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a-who-zeina@example.test", "Zeina Aoun", "CX11a Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx11a-who-karim@example.test", true);

        async Task AssertBothAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(
                status,
                (await CX11aFollowAsync(caller, homeListing.ListingId, home.Id, today, Guid.NewGuid())).StatusCode,
                $"{who}: follow");
            Assert.AreEqual(status, (await CX11aStopAsync(caller, follow.FollowId, follow.Version)).StatusCode, $"{who}: stop");
        }

        // A client the house invited and a coach's client in their own space: as if nothing were there.
        await AssertBothAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertBothAsync(karim, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff, and someone signed out.
        await AssertBothAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertBothAsync(house.House.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PostAsJsonAsync(CX11aFollowUrl, CX11aBody(gymListing.ListingId, gym.Id, today, Guid.NewGuid()))).StatusCode);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PostAsJsonAsync(CX11aStopUrl(follow.FollowId), new { version = follow.Version })).StatusCode);

        // The trainee naming the coach's space, and the coach's client naming the house: refused where they are nobody.
        SetTenant(talia.Client, outside);
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertBothAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Without the antiforgery token: refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PostAsJsonAsync(CX11aFollowUrl, CX11aBody(homeListing.ListingId, home.Id, today, Guid.NewGuid())),
                HttpStatusCode.BadRequest));
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PostAsJsonAsync(CX11aStopUrl(follow.FollowId), new { version = follow.Version }),
                HttpStatusCode.BadRequest));

        // Blocked: Training is closed, so neither write goes through; the first key still answers, with the starter's read
        // giving the reason alone (CX11a3).
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "blocked");
        var closed = await CX11aStarterOkAsync(await CX11aFollowAsync(talia.Client, gymListing.ListingId, gym.Id, today, key));
        Assert.AreEqual((false, (StarterFollowView?)null), (closed.IsAllowed, closed.Follow));
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");

        // Nothing was written for anyone else, and the follow stands.
        Assert.AreEqual((0L, 0L), (await CX11aFollowsOfAsync(ritaId), await CX11aFollowsOfAsync(karimId)));
        Assert.AreEqual((1L, 1L), (await CX11aFollowsOfAsync(talia.ProfileId), await CX11aLiveFollowsOfAsync(talia.ProfileId)));

        // Once she leaves, her membership is gone: refused, and the follow is kept on the old profile.
        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "left");
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
    }

    // ---------- 7. following again leaves the round before as it was (trainee plan CX22a, TRN-051) ----------

    [TestMethod]
    public async Task CX11aCX22aFollowingAgainLeavesTheFinishedFollowsWorkoutsAndSetsAsTheyWere()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx22-again");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a-cx22-again-talia@example.test", "Talia", "Wexford", address: "10.22.13.1");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        foreach (var session in await CX11a2SessionsAsync(setup.Starter.Id))
        {
            await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, session));
        }

        var before = await CX11aCX22aRoundAsync(follow.FollowId);
        Assert.AreEqual(4, before.Split(' ').Select(item => item.Split(':')[0]).Distinct().Count(), "Four workouts of the round.");

        // Followed again the next day: a new follow from week 1; the round before keeps its workouts and sets untouched.
        N9b1FSetHouseDay(today.AddDays(1));
        var again = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today.AddDays(1), Guid.NewGuid());
        Assert.AreNotEqual(follow.FollowId, again.FollowId);
        Assert.AreEqual(before, await CX11aCX22aRoundAsync(follow.FollowId));
        Assert.AreEqual(string.Empty, await CX11aCX22aRoundAsync(again.FollowId));
    }

    /// <summary>
    /// A follow's workouts and their sets as stored, each with its row version: "workout:status:day:set:reps:load:version",
    /// in a fixed order; empty with none.
    /// </summary>
    private async Task<string> CX11aCX22aRoundAsync(Guid followId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT coalesce(string_agg(
                concat_ws(':', workout."Id", workout."Status", workout."StartedOn", workout.xmin::text, exercise.xmin::text,
                    logged."Id", logged."ActualRepetitions", logged."ActualLoad", logged."IsCompleted", logged.xmin::text),
                ' ' ORDER BY workout."Id", exercise."Position", logged."Position"), '')
            FROM training."WorkoutExecutions" workout
            JOIN training."WorkoutExercisePerformances" exercise
                ON exercise."TenantId" = workout."TenantId" AND exercise."WorkoutExecutionId" = workout."Id"
            JOIN training."WorkoutSetPerformances" logged
                ON logged."TenantId" = exercise."TenantId" AND logged."WorkoutExercisePerformanceId" = exercise."Id"
            WHERE workout."StarterFollowId" = @id
            """;
        command.Parameters.AddWithValue("id", followId);
        return (string)(await command.ExecuteScalarAsync())!;
    }

    // ---------- helpers ----------

    /// <summary>The house of N9c3 with a gym's and a home starter offered, each a one-week program of rows by weight.</summary>
    private async Task<CX11aHouse> CX11aStarterHouseAsync(string tag)
    {
        var house = await N9c3AOpenAsync($"cx11a-{tag}", withCoach: true);
        var gym = await PublishProgramAsync(house.Owner, N9c3ADirectProgram(CX11aGymStarter, 1, house.RowId));
        var home = await PublishProgramAsync(house.Owner, N9c3ADirectProgram(CX11aHomeStarter, 1, house.RowId));
        var gymListing = await CX19aOfferedAsync(house.Owner, gym.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var homeListing = await CX19aOfferedAsync(house.Owner, home.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true);
        return new CX11aHouse(house, gym, gymListing, home, homeListing);
    }

    private static string CX11aStopUrl(Guid followId) => $"{CX11aFollowUrl}/{followId}/stop";

    private static object CX11aBody(Guid listingId, Guid templateVersionId, DateOnly startsOn, Guid key) =>
        new { listingId, templateVersionId, startsOn = N9c3ADay(startsOn), idempotencyKey = key };

    private static async Task<HttpResponseMessage> CX11aFollowAsync(
        HttpClient trainee,
        Guid listingId,
        Guid templateVersionId,
        DateOnly startsOn,
        Guid key)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX11aFollowUrl, CX11aBody(listingId, templateVersionId, startsOn, key));
    }

    /// <summary>A follow that stands, as the starter's read names it live (CX11a3).</summary>
    private static async Task<StarterFollowView> CX11aFollowedAsync(
        HttpClient trainee,
        Guid listingId,
        Guid templateVersionId,
        DateOnly startsOn,
        Guid key) =>
        (await CX11aStarterOkAsync(await CX11aFollowAsync(trainee, listingId, templateVersionId, startsOn, key))).Follow
        ?? throw new AssertFailedException("The follow's answer names no live follow.");

    /// <summary>A 200 answering with the starter's read (CX11a3).</summary>
    private static async Task<StarterView> CX11aStarterOkAsync(HttpResponseMessage response)
    {
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<StarterView>(response);
    }

    private static async Task<HttpResponseMessage> CX11aStopAsync(HttpClient trainee, Guid followId, uint version)
    {
        await RefreshCsrfAsync(trainee);
        return await trainee.PostAsJsonAsync(CX11aStopUrl(followId), new { version });
    }

    /// <summary>A stop that stands, answered with the starter's read as it stands after it (CX11a3).</summary>
    private static async Task<StarterView> CX11aStoppedAsync(HttpClient trainee, Guid followId, uint version) =>
        await CX11aStarterOkAsync(await CX11aStopAsync(trainee, followId, version));

    /// <summary>A follow's end and first day as the database holds them.</summary>
    private async Task<(DateTimeOffset? EndedAtUtc, StarterFollowEndReason? EndReason, DateOnly StartsOn)> CX11aEndOfAsync(Guid followId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """SELECT "EndedAtUtc", "EndReason", "StartsOn" FROM training."StarterFollows" WHERE "Id" = @id""";
        command.Parameters.AddWithValue("id", followId);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), "No such follow.");
        return (
            reader.IsDBNull(0) ? null : reader.GetFieldValue<DateTimeOffset>(0),
            reader.IsDBNull(1) ? null : Enum.Parse<StarterFollowEndReason>(reader.GetString(1)),
            reader.GetFieldValue<DateOnly>(2));
    }

    private Task<long> CX11aFollowsOfAsync(Guid clientProfileId) => N9c3ACountAsync(
        """SELECT count(*) FROM training."StarterFollows" WHERE "ClientProfileId" = @id""",
        clientProfileId);

    private Task<long> CX11aLiveFollowsOfAsync(Guid clientProfileId) => N9c3ACountAsync(
        """SELECT count(*) FROM training."StarterFollows" WHERE "ClientProfileId" = @id AND "EndedAtUtc" IS NULL""",
        clientProfileId);

    /// <summary>Every enrollment, payment, program and house program start in this test's database.</summary>
    private async Task<(long Enrollments, long Payments, long Programs, long Starts)> CX11aMoneyRowsAsync() =>
        (await A7ScalarAsync("""SELECT count(*) FROM subscriptions."ClientEnrollments" """),
            await A7ScalarAsync("""SELECT count(*) FROM subscriptions."PaymentRecords" """),
            await A7ScalarAsync("""SELECT count(*) FROM training."Mesocycles" """),
            await A7ScalarAsync("""SELECT count(*) FROM training."HouseProgramStarts" """));

    /// <summary>The ids of a version's first week's sessions, by their place in the week.</summary>
    private async Task<Guid[]> CX11aWeekOneSessionsAsync(Guid templateVersionId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT session."Id"
            FROM training."ProgramTemplateSessions" session
            JOIN training."ProgramTemplateWeeks" week
                ON week."TenantId" = session."TenantId" AND week."Id" = session."TemplateWeekId"
            WHERE week."TemplateVersionId" = @id
              AND week."WeekNumber" = (SELECT min("WeekNumber") FROM training."ProgramTemplateWeeks" WHERE "TemplateVersionId" = @id)
            ORDER BY session."Position"
            """;
        command.Parameters.AddWithValue("id", templateVersionId);
        var ids = new List<Guid>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            ids.Add(reader.GetGuid(0));
        }

        return [.. ids];
    }

    private sealed record CX11aHouse(
        N9c3AHouse House,
        TemplateVersion Gym,
        HouseProgramListingView GymListing,
        TemplateVersion Home,
        HouseProgramListingView HomeListing) : IDisposable
    {
        public void Dispose() => House.Dispose();
    }
}
