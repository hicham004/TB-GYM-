using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX22a, against PostgreSQL: a program's end (TRN-050). The finish that completes a house program's
/// block, or does the starter's last session, carries the end's facts: its counts and days, first numbers against last by
/// `ProgramProgress` v1, the entry to run again and what comes next; two reads answer the same for the house's own trainee
/// whom nobody coaches, and 404 for anyone else (a coach's client, a trainee Max coaches). Every name is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX22RunName = "CX22 Run";

    private const string CX22BlockOne = "CX22 Block One";

    private const string CX22BlockTwo = "CX22 Block Two";

    private const string CX22Solo = "CX22 Solo";

    // ---------- 1. a house program run to its end ----------

    [TestMethod]
    public async Task CX22aTheFinishThatCompletesAHouseProgramSaysItsEndAndTheReadSaysTheSameWritingNothing()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX22HouseAsync("end");
        var house = setup.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-end-talia@example.test", "Talia", "Wexford", address: "10.22.1.1");
        await N9c1AskAndBookAsync(house.Space, talia);
        var started = await N9c3AStartedAsync(talia.Client, setup.OneListing.ListingId, setup.One.Id, Guid.NewGuid());
        var url = CX22ProgramEndUrl(started.ProgramId);
        var sessions = await N9c3SSessionsAsync(talia.Client);
        Assert.AreEqual((today, today.AddDays(2)), (sessions[0].ScheduledDate, sessions[1].ScheduledDate));

        // Day A: a finish that ends nothing carries no end and runs neither progress command; while it runs, there is no end.
        var (dayA, dayAVersion) = await CX22ProgramOpenAsync(talia.Client, sessions[0].SessionId, (5, 60m), (10, 30m));
        RequiredTodayQueryCounter.Reset();
        var first = await CX22FinishAsync(talia.Client, dayA, dayAVersion);
        Assert.AreEqual((0, 0), CX22ProgressCommands());
        Assert.AreEqual(((ProgramEndView?)null, (ClientProgramSummaryView?)null), (first.ProgramEnd, first.FinishedProgram));
        await CX22NotFoundAsync(talia.Client, url, "a program running");

        // Day B two days on, both lifts heavier: the finish completes the block and says its end beside the share facts.
        N9b1FSetHouseDay(today.AddDays(2));
        var (dayB, dayBVersion) = await CX22ProgramOpenAsync(talia.Client, sessions[1].SessionId, (5, 65m), (10, 32.5m));
        RequiredTodayQueryCounter.Reset();
        var last = await CX22FinishAsync(talia.Client, dayB, dayBVersion);
        Assert.AreEqual((1, 1), CX22ProgressCommands());
        Assert.AreEqual((Guid?)started.ProgramId, last.FinishedProgram?.Id);
        var end = last.ProgramEnd ?? throw new AssertFailedException("The finish that completed the block said no end.");
        Assert.AreEqual(
            (ProgramEndKind.Program, started.ProgramId, CX22BlockOne, today.AddDays(2), 1, 2, 2),
            (end.Kind, end.Id, end.Name, end.Today, end.WeekCount, end.SessionCount, end.DoneCount));
        Assert.AreEqual(
            ((DateOnly?)today, (DateOnly?)today.AddDays(2), (int?)1, ProgramProgress.Key, ProgramProgress.Version),
            (end.FirstWorkoutOn, end.LastWorkoutOn, end.WeeksTaken, end.ProgressRuleKey, end.ProgressRuleVersion));
        CollectionAssert.AreEqual(
            new[]
            {
                CX22Line(house.SquatId, N9c3ASquat, (today, 5, 60m), (today.AddDays(2), 5, 65m), headline: true),
                CX22Line(house.RowId, N9c3ARow, (today, 10, 30m), (today.AddDays(2), 10, 32.5m)),
            },
            end.Lines.ToArray());
        Assert.AreEqual(
            (CX22Link(setup.OneListing.ListingId, CX22BlockOne), CX22Link(setup.TwoListing.ListingId, CX22BlockTwo)),
            CX22Links(end));

        // The read says the same, each progress command once, and writes nothing.
        var rows = await CX22EveryRowAsync();
        RequiredTodayQueryCounter.Reset();
        CX22AssertSame(end, await CX22EndAsync(talia.Client, url), "the read");
        Assert.AreEqual((1, 1), CX22ProgressCommands());
        Assert.AreEqual(rows, await CX22EveryRowAsync(), "The read wrote nothing.");

        // Once block two is started it is no longer what comes next; block one is still there to run again.
        N9b1FSetHouseDay(today.AddDays(7));
        await N9c3AStartedAsync(talia.Client, setup.TwoListing.ListingId, setup.Two.Id, Guid.NewGuid());
        var later = await CX22EndAsync(talia.Client, url);
        Assert.AreEqual(
            (today.AddDays(7), CX22Link(setup.OneListing.ListingId, CX22BlockOne), (ProgramEndLinkView?)null),
            (later.Today, later.Again, later.Next));
        CollectionAssert.AreEqual(end.Lines.ToArray(), later.Lines.ToArray());
    }

    [TestMethod]
    public async Task CX22aAgainAndNextGoQuietWhileTheEntryRunsAgainOnceTheNextBlockIsStartedAtTheRunsLastBlockAndOnceWithdrawn()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX22HouseAsync("links");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-links-talia@example.test", "Talia", "Wexford", address: "10.22.2.1");
        await N9c1AskAndBookAsync(house.Space, talia);
        var one = await N9c3AStartedAsync(talia.Client, setup.OneListing.ListingId, setup.One.Id, Guid.NewGuid());
        var oneUrl = CX22ProgramEndUrl(one.ProgramId);
        var oneAgain = CX22Link(setup.OneListing.ListingId, CX22BlockOne);
        var twoNext = CX22Link(setup.TwoListing.ListingId, CX22BlockTwo);

        // Block one runs out with nothing done: run it again, or block two next.
        N9b1FSetHouseDay(today.AddDays(7));
        Assert.AreEqual((oneAgain, twoNext), CX22Links(await CX22EndAsync(talia.Client, oneUrl)));

        // Block two started: block one's next goes quiet. Run out, block two is the run's last block: nothing next.
        var two = await N9c3AStartedAsync(talia.Client, setup.TwoListing.ListingId, setup.Two.Id, Guid.NewGuid());
        Assert.AreEqual((oneAgain, (ProgramEndLinkView?)null), CX22Links(await CX22EndAsync(talia.Client, oneUrl)));
        N9b1FSetHouseDay(today.AddDays(14));
        var twoUrl = CX22ProgramEndUrl(two.ProgramId);
        Assert.AreEqual((twoNext, (ProgramEndLinkView?)null), CX22Links(await CX22EndAsync(talia.Client, twoUrl)));

        // Block one started again: while that run is under way, block one is not there to run again; block two still is.
        var second = await N9c3AStartedAsync(talia.Client, setup.OneListing.ListingId, setup.One.Id, Guid.NewGuid());
        Assert.AreNotEqual(one.ProgramId, second.ProgramId);
        Assert.AreEqual(((ProgramEndLinkView?)null, (ProgramEndLinkView?)null), CX22Links(await CX22EndAsync(talia.Client, oneUrl)));
        Assert.AreEqual((twoNext, (ProgramEndLinkView?)null), CX22Links(await CX22EndAsync(talia.Client, twoUrl)));

        // Block two withdrawn from the shelf: nothing to run again.
        var listing = (await N9c3AListingsAsync(house.Owner)).Single(item => item.ListingId == setup.TwoListing.ListingId);
        await N9c3AWithdrawnAsync(house.Owner, setup.Two.TemplateId, listing.Version);
        Assert.AreEqual(((ProgramEndLinkView?)null, (ProgramEndLinkView?)null), CX22Links(await CX22EndAsync(talia.Client, twoUrl)));
    }

    [TestMethod]
    public async Task CX22aAProgramPastItsLastDayAnswersWithWhatWasDoneAndOneWithNothingDoneHasNoDaysOrLines()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX22HouseAsync("missed");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-missed-talia@example.test", "Talia", "Wexford", address: "10.22.3.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx22-missed-nour@example.test", "Nour", "Khoury", address: "10.22.3.2");
        await N9c1AskAndBookAsync(house.Space, talia);
        await N9c1AskAndBookAsync(house.Space, nour);
        var hers = await N9c3AStartedAsync(talia.Client, setup.SoloListing.ListingId, setup.Solo.Id, Guid.NewGuid());
        var his = await N9c3AStartedAsync(nour.Client, setup.SoloListing.ListingId, setup.Solo.Id, Guid.NewGuid());
        var solo = CX22Link(setup.SoloListing.ListingId, CX22Solo);

        // Talia does Day A and misses Day B: her finish ended nothing.
        var (dayA, version) = await CX22ProgramOpenAsync(talia.Client, (await N9c3SSessionsAsync(talia.Client))[0].SessionId, (5, 60m), (10, 30m));
        Assert.IsNull((await CX22FinishAsync(talia.Client, dayA, version)).ProgramEnd);

        // Past its last day it is finished: its counts, the one day done and no line (one workout stands against nothing);
        // in no run, nothing next.
        N9b1FSetHouseDay(today.AddDays(7));
        var hersEnd = await CX22EndAsync(talia.Client, CX22ProgramEndUrl(hers.ProgramId));
        Assert.AreEqual(
            (ProgramEndKind.Program, hers.ProgramId, CX22Solo, today.AddDays(7), 1, 2, 1),
            (hersEnd.Kind, hersEnd.Id, hersEnd.Name, hersEnd.Today, hersEnd.WeekCount, hersEnd.SessionCount, hersEnd.DoneCount));
        Assert.AreEqual(
            ((DateOnly?)today, (DateOnly?)today, (int?)1),
            (hersEnd.FirstWorkoutOn, hersEnd.LastWorkoutOn, hersEnd.WeeksTaken));
        Assert.IsEmpty(hersEnd.Lines);
        Assert.AreEqual((solo, (ProgramEndLinkView?)null), CX22Links(hersEnd));

        // Nour did nothing: no day, no week, no line.
        var hisEnd = await CX22EndAsync(nour.Client, CX22ProgramEndUrl(his.ProgramId));
        Assert.AreEqual(
            (2, 0, (DateOnly?)null, (DateOnly?)null, (int?)null),
            (hisEnd.SessionCount, hisEnd.DoneCount, hisEnd.FirstWorkoutOn, hisEnd.LastWorkoutOn, hisEnd.WeeksTaken));
        Assert.IsEmpty(hisEnd.Lines);
        Assert.AreEqual((solo, (ProgramEndLinkView?)null), CX22Links(hisEnd));
    }

    // ---------- 2. the starter ----------

    [TestMethod]
    public async Task CX22aTheStartersLastSessionSaysItsEndOverItsHouseWeeksAndTheProgramAfterIt()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx22-starter");
        var house = setup.House;
        await CX11a3WeekEndsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-starter-talia@example.test", "Talia", "Wexford", address: "10.22.4.1");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var url = CX22StarterEndUrl(follow.FollowId);
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2, b2) = (sessions[0], sessions[1], sessions[2], sessions[3]);
        var starter = CX22Link(setup.StarterListing.ListingId, CX11a2Starter);
        var plain = CX22Link(setup.PlainListing.ListingId, CX11a2Plain);

        // Week 1's two sessions today, the last day of the house's week: the starter is not done.
        await CX22OwnDoneAsync(talia.Client, a1, (5, 60m), (10, 30m));
        await CX22OwnDoneAsync(talia.Client, b1, (10, 30m));
        await CX22NotFoundAsync(talia.Client, url, "a follow with sessions not done");

        // Tomorrow, a new house week: week 2's Day A ends nothing; its Day B, the last session, ends the starter.
        N9b1FSetHouseDay(today.AddDays(1));
        var (a2Workout, a2Version) = await CX22OwnOpenAsync(talia.Client, a2, (5, 62.5m), (10, 30m));
        RequiredTodayQueryCounter.Reset();
        var beforeLast = await CX22OwnFinishAsync(talia.Client, a2Workout, a2Version);
        Assert.AreEqual((0, 0), CX22ProgressCommands());
        Assert.IsNull(beforeLast.ProgramEnd);
        var (b2Workout, b2Version) = await CX22OwnOpenAsync(talia.Client, b2, (10, 35m));
        RequiredTodayQueryCounter.Reset();
        var last = await CX22OwnFinishAsync(talia.Client, b2Workout, b2Version);
        Assert.AreEqual((1, 1), CX22ProgressCommands());
        var end = last.ProgramEnd ?? throw new AssertFailedException("The starter's last session said no end.");
        Assert.AreEqual(
            (ProgramEndKind.Starter, follow.FollowId, CX11a2Starter, today.AddDays(1), 2, 4, 4),
            (end.Kind, end.Id, end.Name, end.Today, end.WeekCount, end.SessionCount, end.DoneCount));
        Assert.AreEqual(
            ((DateOnly?)today, (DateOnly?)today.AddDays(1), (int?)2),
            (end.FirstWorkoutOn, end.LastWorkoutOn, end.WeeksTaken));

        // The squat last stood in week 2's Day A, the row in its Day B, the last workout: the row is the headline.
        CollectionAssert.AreEqual(
            new[]
            {
                CX22Line(house.SquatId, N9c3ASquat, (today, 5, 60m), (today.AddDays(1), 5, 62.5m)),
                CX22Line(house.RowId, N9c3ARow, (today, 10, 30m), (today.AddDays(1), 10, 35m), headline: true),
            },
            end.Lines.ToArray());
        Assert.AreEqual((starter, plain), CX22Links(end));
        CX22AssertSame(end, await CX22EndAsync(talia.Client, url), "the read");

        // The last session removed, the starter is not done; done again, its finish says the end again, read as it stands.
        var page = await ReadSliceAsync<ClientWorkoutDetailResult>(talia.Client, $"/api/training/me/workouts/{b2Workout}");
        await AssertStatusAsync(await T9bRemoveAsync(talia.Client, b2Workout, page.Own!.Version), HttpStatusCode.NoContent);
        await CX22NotFoundAsync(talia.Client, url, "the last session removed");
        var redone = (await CX22OwnDoneAsync(talia.Client, b2, (10, 37.5m))).ProgramEnd
            ?? throw new AssertFailedException("The last session done again said no end.");
        Assert.AreEqual(CX22Line(house.RowId, N9c3ARow, (today, 10, 30m), (today.AddDays(1), 10, 37.5m), headline: true), redone.Lines[1]);
        Assert.AreEqual(4, redone.DoneCount);

        // Followed again: the ended follow still answers, with nothing to run again while the new one runs; the new one 404.
        var second = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today.AddDays(1), Guid.NewGuid());
        Assert.AreEqual((StarterFollowEndReason?)StarterFollowEndReason.FollowedAgain, (await CX11aEndOfAsync(follow.FollowId)).EndReason);
        var ended = await CX22EndAsync(talia.Client, url);
        Assert.AreEqual(((ProgramEndLinkView?)null, plain), CX22Links(ended));
        CollectionAssert.AreEqual(redone.Lines.ToArray(), ended.Lines.ToArray());
        await CX22NotFoundAsync(talia.Client, CX22StarterEndUrl(second.FollowId), "the new follow, not done");
    }

    // ---------- 3. who reads an end ----------

    [TestMethod]
    public async Task CX22aOnlyTheHousesOwnTraineeReadsTheirEndAndACoachsClientsFinishCarriesNone()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx22-who");
        var house = setup.House;
        var owner = house.Owner;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-who-talia@example.test", "Talia", "Wexford", address: "10.22.5.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx22-who-nour@example.test", "Nour", "Khoury", address: "10.22.5.2");

        // A coach's client in their own space: their program's last finish has the share facts and no end, and no end is read.
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx22-who-zeina@example.test", "Zeina Aoun", "CX22 Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx22-who-karim@example.test", true);
        SetTenant(karim, outside);
        var karimsBlock = await AssignAsync(coach, karimId, await CreateTrainingResourcesAsync(coach, karimId, 8, 1, today), today);
        var karimsLast = await R61aFinishTodaysWorkoutAsync(karim, 80m);
        Assert.AreEqual(((Guid?)karimsBlock.Id, (ProgramEndView?)null), (karimsLast.FinishedProgram?.Id, karimsLast.ProgramEnd));
        await CX22NotFoundAsync(karim, CX22ProgramEndUrl(karimsBlock.Id), "a coach's client's own program");

        // Talia does the starter's four sessions today, then on Pro starts the plain program and lets it run out.
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        foreach (var session in await CX11a2SessionsAsync(setup.Starter.Id))
        {
            await CX22OwnDoneAsync(talia.Client, session, (5, 60m));
        }

        await N9c1AskAndBookAsync(house.Space, talia);
        var program = await N9c3AStartedAsync(talia.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        N9b1FSetHouseDay(today.AddDays(14));
        string[] urls = [CX22ProgramEndUrl(program.ProgramId), CX22StarterEndUrl(follow.FollowId)];
        foreach (var url in urls)
        {
            await CX22EndAsync(talia.Client, url);
        }

        using var rita = CreateClient();
        await InviteAndAcceptAsync(owner, rita, "cx22-who-rita@example.test", true);
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        foreach (var url in urls)
        {
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(url)).StatusCode, $"signed out: {url}");
            Assert.AreEqual(HttpStatusCode.Forbidden, (await owner.GetAsync(url)).StatusCode, $"the owner: {url}");
            Assert.AreEqual(HttpStatusCode.Forbidden, (await house.House.Coach!.GetAsync(url)).StatusCode, $"the coach: {url}");
            await CX22NotFoundAsync(rita, url, "a client the house invited");
            await CX22NotFoundAsync(karim, url, "a coach's client in their own space");
            await CX22NotFoundAsync(nour.Client, url, "another trainee");
        }

        // A coach's client naming the house, and the trainee naming another space: refused at the workspace.
        SetTenant(karim, house.TenantId);
        SetTenant(talia.Client, outside);
        foreach (var url in urls)
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await karim.GetAsync(url)).StatusCode, $"a coach's client naming the house: {url}");
            Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(url)).StatusCode, $"naming another space: {url}");
        }

        // Training closed: the reason and no end, as the share facts answer; open again, the end.
        SetTenant(talia.Client, house.TenantId);
        await N9c1RelationshipAsync(owner, talia.ProfileId, "block");
        foreach (var url in urls)
        {
            var closed = await ReadSliceAsync<ProgramEndResult>(talia.Client, url);
            Assert.AreEqual((false, "RelationshipBlocked", (ProgramEndView?)null), (closed.IsAllowed, closed.AccessReason, closed.End));
        }

        await N9c1RelationshipAsync(owner, talia.ProfileId, "unblock");
        foreach (var url in urls)
        {
            await CX22EndAsync(talia.Client, url);
        }

        // Released: refused at the workspace (ADR 0027).
        await ReleaseAsync(owner, talia.ProfileId, "Moved away");
        foreach (var url in urls)
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(url)).StatusCode, $"released: {url}");
        }
    }

    [TestMethod]
    public async Task CX22aATraineeMaxCoachesReadsNoEndOfARunUnderProOrOfTheStarterAndTheirFinishCarriesNone()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx22-max");
        var house = max.House;
        var owner = house.Owner;
        var squat = await CreateExerciseAsync(owner, N9c3ASquat, [], []);
        var row = await CreateExerciseAsync(owner, N9c3ARow, [], []);
        var starter = await PublishProgramAsync(owner, CX11a2Program(CX11a2Starter, 2, squat.Id, row.Id));
        var plain = await PublishProgramAsync(owner, CX22Program(CX22Solo, 1, squat.Id, row.Id));
        var starterListing = await CX19aOfferedAsync(owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var plainListing = await CX19aOfferedAsync(owner, plain.TemplateId, level: "NewToTheGym", place: "Gym");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx22-max-maya@example.test", "Maya", "Rahman", address: "10.22.6.1");
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx22-max-farah@example.test", "Farah", "Saleh", address: "10.22.6.2");

        // On Free, Maya follows the starter and does its four sessions today; on Pro she starts a program, does its Day A
        // and lets it run out. Both ends are hers to read.
        var follow = await CX11aFollowedAsync(maya.Client, starterListing.ListingId, starter.Id, today, Guid.NewGuid());
        foreach (var session in await CX11a2SessionsAsync(starter.Id))
        {
            await CX22OwnDoneAsync(maya.Client, session, (5, 60m));
        }

        var pro = (await N9c1AskAndBookAsync(max.Space, maya)).Outcome!.EnrollmentId!.Value;
        var program = await N9c3AStartedAsync(maya.Client, plainListing.ListingId, plain.Id, Guid.NewGuid());
        var (dayA, version) = await CX22ProgramOpenAsync(maya.Client, (await N9c3SSessionsAsync(maya.Client))[0].SessionId, (5, 60m), (10, 30m));
        await CX22FinishAsync(maya.Client, dayA, version);
        N9b1FSetHouseDay(today.AddDays(7));
        string[] urls = [CX22ProgramEndUrl(program.ProgramId), CX22StarterEndUrl(follow.FollowId)];
        foreach (var url in urls)
        {
            await CX22EndAsync(maya.Client, url);
        }

        // Pro cancelled and Max booked: Max coaches her today, so neither end is hers to read.
        await N9c3SStatusAsync(owner, maya.ProfileId, pro, "cancel");
        var onMax = (await N9c5OnMaxAsync(max, maya)).Outcome!.EnrollmentId!.Value;
        foreach (var url in urls)
        {
            await CX22NotFoundAsync(maya.Client, url, "a trainee Max coaches");
        }

        // The house's Coach gives her a one-week program of one session on Max (built on Farah's plan, as N9c5's do): its
        // last finish has the share facts and no end.
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 1, today.AddDays(7));
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(onMax, today.AddDays(35), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
        };
        var block = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today.AddDays(7));
        var finish = await R61aFinishTodaysWorkoutAsync(maya.Client, 80m);
        Assert.AreEqual(((Guid?)block.Id, (ProgramEndView?)null), (finish.FinishedProgram?.Id, finish.ProgramEnd));
        await CX22NotFoundAsync(maya.Client, CX22ProgramEndUrl(block.Id), "the coach's program on Max");
    }

    [TestMethod]
    public async Task CX22aAProgramRunningYetToBeginStoppedOrKeptBackHasNoEnd()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX22HouseAsync("closed");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-closed-talia@example.test", "Talia", "Wexford", address: "10.22.7.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx22-closed-nour@example.test", "Nour", "Khoury", address: "10.22.7.2");
        await N9c1AskAndBookAsync(house.Space, talia);
        await N9c1AskAndBookAsync(house.Space, nour);

        // Talia's program: running, then moved by the house's Coach to begin tomorrow, yet to begin.
        var hers = await N9c3AStartedAsync(talia.Client, setup.SoloListing.ListingId, setup.Solo.Id, Guid.NewGuid());
        var hersUrl = CX22ProgramEndUrl(hers.ProgramId);
        await CX22NotFoundAsync(talia.Client, hersUrl, "running");
        var block = await N9c3ABlockAsync(house.House.Coach!, hers.ProgramId);
        await RefreshCsrfAsync(house.House.Coach!);
        await AssertStatusAsync(
            await house.House.Coach!.PutAsJsonAsync(
                $"/api/training/mesocycles/{hers.ProgramId}/schedule",
                new { startDate = N9c3ADay(today.AddDays(1)), version = block.Version }),
            HttpStatusCode.OK);
        await CX22NotFoundAsync(talia.Client, hersUrl, "yet to begin");

        // Nour stops his: no end, even past its last day.
        var his = await N9c3AStartedAsync(nour.Client, setup.SoloListing.ListingId, setup.Solo.Id, Guid.NewGuid());
        await CX20SStoppedAsync(nour.Client, his.ProgramId, (await N9c3SHouseProgramsAsync(nour.Client)).Running!.Version);
        N9b1FSetHouseDay(today.AddDays(8));
        await CX22NotFoundAsync(nour.Client, CX22ProgramEndUrl(his.ProgramId), "stopped");

        // Talia's, past its last day, is finished; kept back by the house's Coach (TRN-031) it has no end; shown again, it has.
        await CX22EndAsync(talia.Client, hersUrl);
        var off = await B19SetAsync(house.House.Coach!, talia.ProfileId, false, 0);
        await CX22NotFoundAsync(talia.Client, hersUrl, "kept back");
        await B19SetAsync(house.House.Coach!, talia.ProfileId, true, off.Version);
        await CX22EndAsync(talia.Client, hersUrl);
    }

    // ---------- 4. a block left open under a cancelled plan (CX20a2, the lead's call L284) ----------

    [TestMethod]
    public async Task CX22aABlockLeftOpenUnderACancelledPlanEndsAsTrn030SaysClosedByAStartItIsNoRun()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX22HouseAsync("cancelled");
        var house = setup.House;
        var owner = house.Owner;
        var once = await PublishProgramAsync(owner, N9c3SProgram("CX22 One Session", house.SquatId, [[0]], N9c3SDirectSet(1)));
        var onceListing = await N9c3AOfferedAsync(owner, once.TemplateId, "Anyone");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-cancelled-talia@example.test", "Talia", "Wexford", address: "10.22.8.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx22-cancelled-nour@example.test", "Nour", "Khoury", address: "10.22.8.2");
        var trainees = new[] { talia, nour };
        var plans = new List<Guid>();
        var programs = new List<Guid>();
        var open = new List<(Guid WorkoutId, uint Version)>();
        foreach (var trainee in trainees)
        {
            plans.Add((await N9c1AskAndBookAsync(house.Space, trainee)).Outcome!.EnrollmentId!.Value);
            programs.Add((await N9c3AStartedAsync(trainee.Client, onceListing.ListingId, once.Id, Guid.NewGuid())).ProgramId);
            open.Add(await CX22ProgramOpenAsync(trainee.Client, (await N9c3SSessionsAsync(trainee.Client))[0].SessionId, (5, 40m)));
        }

        // Day 1: each plan cancelled and booked again; the one session's finish leaves the block open and carries no end.
        N9b1FSetHouseDay(today.AddDays(1));
        for (var index = 0; index < trainees.Length; index++)
        {
            await N9c3SStatusAsync(owner, trainees[index].ProfileId, plans[index], "cancel");
            await N9c1AskAndBookAsync(house.Space, trainees[index]);
            var finish = await CX22FinishAsync(trainees[index].Client, open[index].WorkoutId, open[index].Version);
            Assert.AreEqual(((ClientProgramSummaryView?)null, (ProgramEndView?)null), (finish.FinishedProgram, finish.ProgramEnd));
        }

        // Talia starts another program the same day, which closes hers as cancelled: no end, and no run on the shelf.
        await N9c3AStartedAsync(talia.Client, setup.SoloListing.ListingId, setup.Solo.Id, Guid.NewGuid());
        await CX22NotFoundAsync(talia.Client, CX22ProgramEndUrl(programs[0]), "closed by a Start");

        // Nour leaves his alone: past its last day it is finished like one that ran out, with its end and a last run.
        N9b1FSetHouseDay(today.AddDays(7));
        var hisEnd = await CX22EndAsync(nour.Client, CX22ProgramEndUrl(programs[1]));
        Assert.AreEqual(
            (1, 1, (DateOnly?)today, (DateOnly?)today),
            (hisEnd.SessionCount, hisEnd.DoneCount, hisEnd.FirstWorkoutOn, hisEnd.LastWorkoutOn),
            "A workout is dated by the day it was started (TRN-035).");
        Assert.AreEqual(
            new HouseProgramLastRunView(programs[1], today, today),
            (await N9c3AReadAsync(nour.Client)).Programs.Single(item => item.ListingId == onceListing.ListingId).LastRun);
        Assert.IsNull((await N9c3AReadAsync(talia.Client)).Programs.Single(item => item.ListingId == onceListing.ListingId).LastRun);
    }

    // ---------- 5. the cost whatever the run's length ----------

    [TestMethod]
    public async Task CX22aAnEndOfEightWorkoutsCostsEachProgressCommandOnceAndTheStartersReadWritesNothing()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx22-cost", withCoach: true);
        var four = await PublishProgramAsync(house.Owner, CX11a2Program("CX22 Four Weeks", 4, house.SquatId, house.RowId));
        var listing = await CX19aOfferedAsync(house.Owner, four.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx22-cost-talia@example.test", "Talia", "Wexford", address: "10.22.9.1");
        var follow = await CX11aFollowedAsync(talia.Client, listing.ListingId, four.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(four.Id);
        Assert.HasCount(8, sessions);

        // All eight sessions today: the seventh ends nothing, the eighth ends the starter.
        foreach (var session in sessions.Take(6))
        {
            await CX22OwnDoneAsync(talia.Client, session, (5, 60m));
        }

        var (seventh, seventhVersion) = await CX22OwnOpenAsync(talia.Client, sessions[6], (5, 62.5m));
        RequiredTodayQueryCounter.Reset();
        Assert.IsNull((await CX22OwnFinishAsync(talia.Client, seventh, seventhVersion)).ProgramEnd);
        Assert.AreEqual((0, 0), CX22ProgressCommands(), "a finish that ends nothing");
        var (eighth, eighthVersion) = await CX22OwnOpenAsync(talia.Client, sessions[7], (5, 65m));
        RequiredTodayQueryCounter.Reset();
        var end = (await CX22OwnFinishAsync(talia.Client, eighth, eighthVersion)).ProgramEnd
            ?? throw new AssertFailedException("The eighth session said no end.");
        Assert.AreEqual((1, 1), CX22ProgressCommands(), "an end of eight workouts");
        Assert.AreEqual((4, 8, 8, (int?)1), (end.WeekCount, end.SessionCount, end.DoneCount, end.WeeksTaken));

        // Day A starts with the squat and Day B with the row: both lines stronger, the row's last in the last workout.
        CollectionAssert.AreEqual(
            new[]
            {
                CX22Line(house.SquatId, N9c3ASquat, (today, 5, 60m), (today, 5, 62.5m)),
                CX22Line(house.RowId, N9c3ARow, (today, 5, 60m), (today, 5, 65m), headline: true),
            },
            end.Lines.ToArray());

        // The read: the same, each progress command once, and nothing written.
        var url = CX22StarterEndUrl(follow.FollowId);
        var rows = await CX22EveryRowAsync();
        RequiredTodayQueryCounter.Reset();
        CX22AssertSame(end, await CX22EndAsync(talia.Client, url), "the read");
        Assert.AreEqual((1, 1), CX22ProgressCommands());
        Assert.AreEqual(rows, await CX22EveryRowAsync(), "The read wrote nothing.");
    }

    // ---------- helpers ----------

    private static string CX22ProgramEndUrl(Guid programId) => $"/api/training/me/programs/{programId}/end";

    private static string CX22StarterEndUrl(Guid followId) => $"/api/training/me/starter/{followId}/end";

    /// <summary>An end the caller reads: allowed, granted and present.</summary>
    private static async Task<ProgramEndView> CX22EndAsync(HttpClient trainee, string url)
    {
        var read = await ReadSliceAsync<ProgramEndResult>(trainee, url);
        Assert.AreEqual((true, "Granted"), (read.IsAllowed, read.AccessReason), url);
        return read.End ?? throw new AssertFailedException($"{url} answered no end.");
    }

    private static async Task CX22NotFoundAsync(HttpClient caller, string url, string what)
    {
        var response = await caller.GetAsync(url);
        Assert.AreEqual(HttpStatusCode.NotFound, response.StatusCode, what);
        Assert.AreEqual(string.Empty, await response.Content.ReadAsStringAsync(), $"{what}: a 404 with no body.");
    }

    /// <summary>The two ends say the same: their facts, then their lines one by one.</summary>
    private static void CX22AssertSame(ProgramEndView expected, ProgramEndView actual, string what)
    {
        var none = Array.Empty<ProgramProgressLineView>();
        Assert.AreEqual(expected with { Lines = none }, actual with { Lines = none }, what);
        CollectionAssert.AreEqual(expected.Lines.ToArray(), actual.Lines.ToArray(), what);
    }

    private static (ProgramEndLinkView? Again, ProgramEndLinkView? Next) CX22Links(ProgramEndView end) => (end.Again, end.Next);

    private static ProgramEndLinkView? CX22Link(Guid listingId, string name) => new(listingId, name);

    private static ProgramProgressLineView CX22Line(
        Guid exerciseId,
        string name,
        (DateOnly On, int Repetitions, decimal? Load) first,
        (DateOnly On, int Repetitions, decimal? Load) last,
        (DateOnly On, int Repetitions, decimal? Load)? best = null,
        bool stronger = true,
        bool headline = false) =>
        new(exerciseId, name, TrainingLoadUnit.Kilogram, CX22Mark(first), CX22Mark(last), best is { } mark ? CX22Mark(mark) : null, stronger, headline);

    private static ProgramProgressMarkView CX22Mark((DateOnly On, int Repetitions, decimal? Load) mark) =>
        new(mark.On, mark.Repetitions, mark.Load);

    /// <summary>
    /// The end's two `program-progress` commands as the counter saw them since its reset, the read of the lifts' marks and
    /// the read of their names (whose tag holds the first's).
    /// </summary>
    private (int Marks, int Names) CX22ProgressCommands()
    {
        var names = RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.ProgressNamesTag).Commands;
        return (RequiredTodayQueryCounter.ReadsTagged(WorkoutRecordsReader.ProgressTag).Commands - names, names);
    }

    /// <summary>
    /// A house (with its Coach) offering CX22's run, block one then block two, and a program in no run, each one week of
    /// <see cref="CX22Program"/>.
    /// </summary>
    private async Task<CX22House> CX22HouseAsync(string tag)
    {
        var house = await N9c3AOpenAsync($"cx22-{tag}", withCoach: true);
        var one = await PublishProgramAsync(house.Owner, CX22Program(CX22BlockOne, 1, house.SquatId, house.RowId));
        var two = await PublishProgramAsync(house.Owner, CX22Program(CX22BlockTwo, 1, house.SquatId, house.RowId));
        var solo = await PublishProgramAsync(house.Owner, CX22Program(CX22Solo, 1, house.SquatId, house.RowId));
        return new CX22House(
            house,
            one,
            await N9c3AOfferedAsync(house.Owner, one.TemplateId, "Anyone", CX22RunName, 1),
            two,
            await N9c3AOfferedAsync(house.Owner, two.TemplateId, "Anyone", CX22RunName, 2),
            solo,
            await N9c3AOfferedAsync(house.Owner, solo.TemplateId, "Anyone"));
    }

    /// <summary>
    /// A program of <paramref name="weeks"/> weeks needing no max: Day A squats 60 kg × 5 then rows 30 kg × 10, and Day B two
    /// days on does the same.
    /// </summary>
    private static object CX22Program(string name, int weeks, Guid squatId, Guid rowId) => new
    {
        name,
        description = (string?)null,
        weeks = Enumerable.Range(1, weeks).Select(number => new
        {
            label = $"Week {number}",
            isPublished = true,
            sessions = new[] { CX22Session("Day A", 0, squatId, rowId), CX22Session("Day B", 2, squatId, rowId) },
        }).ToArray(),
    };

    private static object CX22Session(string name, int dayOffset, Guid squatId, Guid rowId) => new
    {
        name,
        dayOffset,
        coachNotes = (string?)null,
        exercises = new[]
        {
            CX11a2Lift(squatId, 1, null, CX11a2Set(1, 5, 5, 60m)),
            CX11a2Lift(rowId, 2, null, CX11a2Set(1, 10, 10, 30m)),
        },
    };

    /// <summary>
    /// A program's session started and each lift's first set logged as given, in the session's order: the workout and its
    /// version, for the finish.
    /// </summary>
    private static async Task<(Guid WorkoutId, uint Version)> CX22ProgramOpenAsync(
        HttpClient trainee,
        Guid sessionId,
        params (int Repetitions, decimal Load)[] sets)
    {
        var start = await N9c3SSessionAsync(trainee, sessionId);
        await AssertStatusAsync(start, HttpStatusCode.OK);
        var workout = await ReadSlicePayloadAsync<WorkoutExecutionView>(start);
        var page = await ReadSliceAsync<ClientWorkoutDetailResult>(trainee, $"/api/training/me/workouts/{workout.Id}");
        var version = workout.Version;
        foreach (var (exercise, (repetitions, load)) in page.Program!.Exercises.Zip(sets))
        {
            version = (await A3LogAsync(trainee, workout.Id, exercise.Sets[0].PerformanceId!.Value, repetitions, load, null, version))
                .ExecutionVersion;
        }

        return (workout.Id, version);
    }

    /// <summary>A program's workout finished: what the finish answered.</summary>
    private static async Task<WorkoutFinishSummaryView> CX22FinishAsync(HttpClient trainee, Guid workoutId, uint version) =>
        (await A3FinishAsync(trainee, workoutId, version)).FinishSummary
        ?? throw new AssertFailedException("A finished workout came back without its summary.");

    /// <summary>
    /// A starter's session started as a coach's workout and each move's first set logged as given, in the workout's order:
    /// the workout and its version, for the finish.
    /// </summary>
    private static async Task<(Guid WorkoutId, uint Version)> CX22OwnOpenAsync(
        HttpClient trainee,
        Guid houseSessionId,
        params (int Repetitions, decimal Load)[] sets)
    {
        var workout = await CX11a2StartedAsync(trainee, houseSessionId);
        var version = workout.Version;
        foreach (var (exercise, (repetitions, load)) in workout.Exercises.OrderBy(item => item.Position).Zip(sets))
        {
            version = (await N9b2AOkAsync<WorkoutSetSaveView>(
                N9b2ALogAsync(trainee, workout.WorkoutExecutionId, exercise.Sets[0].PerformanceId, repetitions, load, null, version)))
                .ExecutionVersion;
        }

        return (workout.WorkoutExecutionId, version);
    }

    /// <summary>A coach's workout finished: what the finish answered.</summary>
    private static async Task<WorkoutFinishSummaryView> CX22OwnFinishAsync(HttpClient trainee, Guid workoutId, uint version) =>
        (await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(trainee, workoutId, version))).FinishSummary
        ?? throw new AssertFailedException("A finished workout came back without its summary.");

    private static async Task<WorkoutFinishSummaryView> CX22OwnDoneAsync(
        HttpClient trainee,
        Guid houseSessionId,
        params (int Repetitions, decimal Load)[] sets)
    {
        var (workoutId, version) = await CX22OwnOpenAsync(trainee, houseSessionId, sets);
        return await CX22OwnFinishAsync(trainee, workoutId, version);
    }

    /// <summary>
    /// Every table of the test's database with its row count and the newest row version PostgreSQL holds for it: a read
    /// that inserts, updates or deletes anything changes this text.
    /// </summary>
    private async Task<string> CX22EveryRowAsync()
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        var tables = new List<string>();
        await using (var list = connection.CreateCommand())
        {
            list.CommandText =
                """
                SELECT format('%I.%I', table_schema, table_name)
                FROM information_schema.tables
                WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
                ORDER BY 1
                """;
            await using var reader = await list.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                tables.Add(reader.GetString(0));
            }
        }

        await using var count = connection.CreateCommand();
        count.CommandText = string.Join(
            " UNION ALL ",
            tables.Select((table, index) =>
                $"SELECT {index} AS place, count(*) AS rows, coalesce(max(xmin::text::bigint), 0) AS stamp FROM {table}"))
            + " ORDER BY place";
        var counted = new List<string>();
        await using (var reader = await count.ExecuteReaderAsync())
        {
            while (await reader.ReadAsync())
            {
                counted.Add($"{tables[reader.GetInt32(0)]}:{reader.GetInt64(1)}:{reader.GetInt64(2)}");
            }
        }

        return string.Join('\n', counted);
    }

    private sealed record CX22House(
        N9c3AHouse House,
        TemplateVersion One,
        HouseProgramListingView OneListing,
        TemplateVersion Two,
        HouseProgramListingView TwoListing,
        TemplateVersion Solo,
        HouseProgramListingView SoloListing) : IDisposable
    {
        public void Dispose() => House.Dispose();
    }
}
