using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX11a3, the starter's read and its days (TRN-038; the coachless plan's default 10), against
/// PostgreSQL: the read says what became of each session of the live follow (a discarded or removed workout counts
/// nothing), which is next, and when the follow was finished, in one tagged query each however many are done; the first
/// day moves in its window until a session is begun; a house week is paused from this one to three ahead and taken back
/// until it is over; a session moves from today to six days on, out of paused weeks, until it is begun; the same change
/// twice writes nothing, also sent twice at once; an ended follow keeps its days; a session reads before it starts, with
/// its guide and the refusal a start would answer; and only the house's own trainee reaches any of it. Every name and
/// address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX11a3PauseWindow = "Pause this week or one of the next three.";

    /// <summary>One query for each of the read's five tags.</summary>
    private static readonly int[] CX11a3OneQueryATag = [1, 1, 1, 1, 1];

    /// <summary>The moves a start of each of <see cref="CX11a2Program"/>'s four sessions takes with the row out of the library.</summary>
    private static readonly int[] CX11a3CountsWithoutTheRow = [1, 0, 1, 0];

    // ---------- 1. the read ----------

    [TestMethod]
    public async Task CX11a3TheReadSaysWhatBecameOfEachSessionAndAFollowAgainStartsClean()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3read");
        await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        var nextWeek = today.AddDays(1);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-read-talia@example.test", "Talia", "Wexford", address: "198.51.100.221");
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2, b2) = (sessions[0], sessions[1], sessions[2], sessions[3]);

        // No follow: the read holds nothing.
        var none = await CX11a3ReadAsync(talia.Client);
        Assert.AreEqual(
            (true, today, (StarterFollowView?)null, 0, (Guid?)null, 0, 0, false, (DateOnly?)null, 0),
            (none.IsAllowed, none.Today, none.Follow, none.Sessions.Count, none.NextSessionId, none.DoneCount, none.SessionCount,
                none.IsFinished, none.FinishedOn, none.PausedWeeks.Count));

        // Followed: its four sessions by week and place, none begun, each with its day in the week and the moves a start
        // would take.
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var read = await CX11a3ReadAsync(talia.Client);
        Assert.AreEqual(follow, read.Follow);
        CollectionAssert.AreEqual(
            new[]
            {
                new StarterSessionView(a1, 1, 0, "Day A", 0, 2, StarterSessionState.NotStarted, null, null, null),
                new StarterSessionView(b1, 1, 1, "Day B", 2, 1, StarterSessionState.NotStarted, null, null, null),
                new StarterSessionView(a2, 2, 0, "Day A", 0, 2, StarterSessionState.NotStarted, null, null, null),
                new StarterSessionView(b2, 2, 1, "Day B", 2, 1, StarterSessionState.NotStarted, null, null, null),
            },
            read.Sessions.ToArray());
        Assert.AreEqual(((Guid?)a1, 0, 4, false), (read.NextSessionId, read.DoneCount, read.SessionCount, read.IsFinished));

        // Day A of week 1, the session this week places (today, CX14a), moved to tomorrow, and next week, which holds it,
        // paused.
        var moved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, follow.FollowId, a1, nextWeek, follow.Version));
        var paused = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, follow.FollowId, nextWeek, moved.Follow!.Version));
        CollectionAssert.AreEqual(new[] { nextWeek }, paused.PausedWeeks.ToArray());
        Assert.AreEqual((DateOnly?)nextWeek, paused.Sessions[0].MovedTo);

        // Day A of week 1 done; week 2's Day A discarded and its Day B removed, neither counting; Day B of week 1 running.
        var a1Done = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, a1));
        var a2Started = await CX11a2StartedAsync(talia.Client, a2);
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, a2Started.WorkoutExecutionId, a2Started.Version), HttpStatusCode.NoContent);
        var b2Done = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, b2));
        await AssertStatusAsync(await T9bRemoveAsync(talia.Client, b2Done.Id, b2Done.Version), HttpStatusCode.NoContent);
        var b1Running = await CX11a2StartedAsync(talia.Client, b1);
        read = await CX11a3ReadAsync(talia.Client);
        CollectionAssert.AreEqual(
            new (Guid, StarterSessionState, Guid?, DateOnly?)[]
            {
                (a1, StarterSessionState.Done, a1Done.Id, today),
                (b1, StarterSessionState.InProgress, b1Running.WorkoutExecutionId, null),
                (a2, StarterSessionState.NotStarted, null, null),
                (b2, StarterSessionState.NotStarted, null, null),
            },
            read.Sessions.Select(item => (item.SessionId, item.State, item.WorkoutExecutionId, item.DoneOn)).ToArray());
        Assert.AreEqual(
            ((Guid?)b1, 1, 4, false, (DateOnly?)null),
            (read.NextSessionId, read.DoneCount, read.SessionCount, read.IsFinished, read.FinishedOn));

        // The row out of the library: each session counts only the moves a start would take now.
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = true WHERE "Id" = @id""", ("id", setup.House.RowId));
        CollectionAssert.AreEqual(CX11a3CountsWithoutTheRow, (await CX11a3ReadAsync(talia.Client)).Sessions.Select(item => item.ExerciseCount).ToArray());
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = false WHERE "Id" = @id""", ("id", setup.House.RowId));

        // Day B of week 1 finished today and week 2 two days on: every session done, finished on the last one's day, the
        // follow still live with its pause and its move.
        await CX11a2DoneAsync(talia.Client, b1Running);
        var later = today.AddDays(2);
        N9b1FSetHouseDay(later);
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, a2));
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, b2));
        var finished = await CX11a3ReadAsync(talia.Client);
        Assert.AreEqual(
            (later, (Guid?)follow.FollowId, (Guid?)null, 4, 4, true, (DateOnly?)later),
            (finished.Today, finished.Follow?.FollowId, finished.NextSessionId, finished.DoneCount, finished.SessionCount,
                finished.IsFinished, finished.FinishedOn));
        CollectionAssert.AreEqual(new DateOnly?[] { today, today, later, later }, finished.Sessions.Select(item => item.DoneOn).ToArray());
        CollectionAssert.AreEqual(new[] { nextWeek }, finished.PausedWeeks.ToArray());
        Assert.AreEqual((DateOnly?)nextWeek, finished.Sessions[0].MovedTo);

        // Followed again: the new follow starts clean, nothing done, paused or moved; the ended one keeps its days.
        var again = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, later, Guid.NewGuid());
        var clean = await CX11a3ReadAsync(talia.Client);
        Assert.AreEqual(
            ((Guid?)again.FollowId, (Guid?)a1, 0, 4, false, 0),
            (clean.Follow?.FollowId, clean.NextSessionId, clean.DoneCount, clean.SessionCount, clean.IsFinished, clean.PausedWeeks.Count));
        Assert.IsTrue(clean.Sessions.All(item =>
            item is { State: StarterSessionState.NotStarted, WorkoutExecutionId: null, DoneOn: null, MovedTo: null }));
        Assert.AreEqual((1L, 1L), await CX11a3DaysOfAsync(follow.FollowId));

        // Training closed: the reason alone.
        await N9c1RelationshipAsync(setup.House.Owner, talia.ProfileId, "block");
        var closed = await CX11a3ReadAsync(talia.Client);
        Assert.AreEqual(
            (false, "RelationshipBlocked", later, (StarterFollowView?)null, 0, (Guid?)null, 0, 0, false, 0),
            (closed.IsAllowed, closed.AccessReason, closed.Today, closed.Follow, closed.Sessions.Count, closed.NextSessionId,
                closed.DoneCount, closed.SessionCount, closed.IsFinished, closed.PausedWeeks.Count));
    }

    [TestMethod]
    public async Task CX11a3TheReadCostsOneQueryATagWhateverIsDone()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx11a3-tags");
        var six = await PublishProgramAsync(house.Owner, CX11a2Program("CX11a3 Six Starter", 3, house.SquatId, house.RowId));
        var listing = await CX19aOfferedAsync(house.Owner, six.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        await CX11a3WeekEndsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a3-tags-talia@example.test", "Talia", "Wexford", address: "198.51.100.222");
        var follow = await CX11aFollowedAsync(talia.Client, listing.ListingId, six.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(six.Id);
        Assert.HasCount(6, sessions);
        string[] tags =
        [
            TrainingApplicationService.StarterFollowTag,
            TrainingApplicationService.StarterSessionsTag,
            TrainingApplicationService.StarterWorkoutsTag,
            TrainingApplicationService.StarterPausesTag,
            TrainingApplicationService.StarterMovesTag,
        ];

        async Task<(int[] Reads, StarterView Read)> ReadsAsync()
        {
            RequiredTodayQueryCounter.Reset();
            var read = await CX11a3ReadAsync(talia.Client);
            return ([.. tags.Select(tag => RequiredTodayQueryCounter.ReadsTagged(tag).Commands)], read);
        }

        var (none, _) = await ReadsAsync();
        CollectionAssert.AreEqual(CX11a3OneQueryATag, none, "none done");

        // A move (Day A, placed today, to a free day of next week), a pause and all six done: the same five reads.
        var moved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, follow.FollowId, sessions[0], today.AddDays(2), follow.Version));
        await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, follow.FollowId, today.AddDays(8), moved.Follow!.Version));
        foreach (var session in sessions)
        {
            await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, session));
        }

        var (sixDone, read) = await ReadsAsync();
        CollectionAssert.AreEqual(CX11a3OneQueryATag, sixDone, "six done");
        Assert.AreEqual((6, 6, true, 1), (read.DoneCount, read.SessionCount, read.IsFinished, read.PausedWeeks.Count));
    }

    // ---------- 2. the start day ----------

    [TestMethod]
    public async Task CX11a3TheStartDayMovesInItsWindowUntilASessionIsBegun()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3start");
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-start-talia@example.test", "Talia", "Wexford", address: "198.51.100.223");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today.AddDays(1), Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var id = follow.FollowId;

        // Out of its window: refused in the follow's words, nothing written.
        foreach (var day in new[] { today.AddDays(-1), today.AddDays(7) })
        {
            Assert.AreEqual(
                StarterFollowRule.DayRefusal(today),
                await A7FieldErrorAsync(await CX11a3MoveStartAsync(talia.Client, id, day, follow.Version), "startsOn"),
                $"{day}");
        }

        Assert.AreEqual(today.AddDays(1), (await CX11aEndOfAsync(id)).StartsOn);

        // Six days on: moved, its version with it. The same day again, whatever version comes, writes nothing.
        var moved = await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today.AddDays(6), follow.Version));
        Assert.AreEqual(today.AddDays(6), moved.Follow!.StartsOn);
        Assert.AreNotEqual(follow.Version, moved.Follow.Version);
        Assert.AreEqual(moved.Follow, (await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today.AddDays(6), follow.Version))).Follow);

        // A stale version: refused.
        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11a3MoveStartAsync(talia.Client, id, today, follow.Version))).Code);

        // A session running refuses it, the same day still answering; discarded, it moves again; one done refuses it.
        var begun = ("starter_begun", $"You've begun {CX11a2Starter}, so its first day stays.");
        var running = await CX11a2StartedAsync(talia.Client, sessions[1]);
        Assert.AreEqual(begun, await A7ConflictAsync(await CX11a3MoveStartAsync(talia.Client, id, today, moved.Follow.Version)));
        Assert.AreEqual(
            moved.Follow,
            (await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today.AddDays(6), moved.Follow.Version))).Follow);
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, running.WorkoutExecutionId, running.Version), HttpStatusCode.NoContent);
        var back = await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today, moved.Follow.Version));
        Assert.AreEqual(today, back.Follow!.StartsOn);
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[0]));
        Assert.AreEqual(begun, await A7ConflictAsync(await CX11a3MoveStartAsync(talia.Client, id, today.AddDays(2), back.Follow.Version)));
        Assert.AreEqual(today, (await CX11aEndOfAsync(id)).StartsOn);
    }

    // ---------- 3. paused weeks ----------

    [TestMethod]
    public async Task CX11a3APauseIsAHouseWeekFromThisOneToThreeAheadTakenBackUntilItIsOver()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3pause");
        var thisWeek = await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-pause-talia@example.test", "Talia", "Wexford", address: "198.51.100.224");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var id = follow.FollowId;

        Task<string> RefusedAsync(DateOnly weekOf, uint version) =>
            CX11a3FieldAsync(CX11a3PauseAsync(talia.Client, id, weekOf, version), "weekOf");

        // The first day moved to next week: this week, before it, is refused; back today, this week is paused.
        var version = (await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today.AddDays(1), follow.Version))).Follow!.Version;
        Assert.AreEqual(CX11a3PauseWindow, await RefusedAsync(thisWeek, version));
        version = (await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today, version))).Follow!.Version;
        var paused = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, thisWeek, version));
        CollectionAssert.AreEqual(new[] { thisWeek }, paused.PausedWeeks.ToArray());
        Assert.AreNotEqual(version, paused.Follow!.Version);
        version = paused.Follow.Version;

        // Twice, whatever version comes: nothing written.
        var twice = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, thisWeek, follow.Version));
        Assert.AreEqual((version, 1L), (twice.Follow!.Version, (await CX11a3DaysOfAsync(id)).Pauses));

        // The fourth week ahead, last week and a day that is no week's first: refused.
        Assert.AreEqual(CX11a3PauseWindow, await RefusedAsync(thisWeek.AddDays(28), version));
        Assert.AreEqual(CX11a3PauseWindow, await RefusedAsync(thisWeek.AddDays(-7), version));
        Assert.AreEqual($"Name the week by its first day, a {today.AddDays(1).DayOfWeek}.", await RefusedAsync(today, version));

        // The next two paused; a stale version refused; then the third.
        foreach (var weeks in new[] { 1, 2 })
        {
            version = (await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, thisWeek.AddDays(7 * weeks), version))).Follow!.Version;
        }

        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11a3PauseAsync(talia.Client, id, thisWeek.AddDays(21), follow.Version))).Code);
        var all = await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, thisWeek.AddDays(21), version));
        CollectionAssert.AreEqual(
            new[] { thisWeek, thisWeek.AddDays(7), thisWeek.AddDays(14), thisWeek.AddDays(21) },
            all.PausedWeeks.ToArray());
        version = all.Follow!.Version;

        // Taken back: gone; again, whatever version comes, nothing; a stale version refused.
        var back = await CX11a3OkAsync(CX11a3ResumeAsync(talia.Client, id, thisWeek.AddDays(21), version));
        CollectionAssert.AreEqual(new[] { thisWeek, thisWeek.AddDays(7), thisWeek.AddDays(14) }, back.PausedWeeks.ToArray());
        version = back.Follow!.Version;
        Assert.AreEqual(version, (await CX11a3OkAsync(CX11a3ResumeAsync(talia.Client, id, thisWeek.AddDays(21), follow.Version))).Follow!.Version);
        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11a3ResumeAsync(talia.Client, id, thisWeek.AddDays(14), follow.Version))).Code);

        // A first day moved later keeps an earlier pause.
        var later = await CX11a3OkAsync(CX11a3MoveStartAsync(talia.Client, id, today.AddDays(6), version));
        CollectionAssert.AreEqual(new[] { thisWeek, thisWeek.AddDays(7), thisWeek.AddDays(14) }, later.PausedWeeks.ToArray());
        version = later.Follow!.Version;

        // Tomorrow this week is over and stays as it was; next week, this one now, is taken back still.
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.AreEqual(
            ("starter_week_over", "That week is over, so it stays as it was."),
            await A7ConflictAsync(await CX11a3ResumeAsync(talia.Client, id, thisWeek, version)));
        var kept = await CX11a3OkAsync(CX11a3ResumeAsync(talia.Client, id, thisWeek.AddDays(7), version));
        CollectionAssert.AreEqual(new[] { thisWeek, thisWeek.AddDays(14) }, kept.PausedWeeks.ToArray());
        Assert.AreEqual((2L, 0L), await CX11a3DaysOfAsync(id));
    }

    // ---------- 4. moved sessions ----------

    [TestMethod]
    public async Task CX11a3ASessionMovesFromTodayToSixDaysOnOutOfPausedWeeksUntilItIsBegun()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3move");
        await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-move-talia@example.test", "Talia", "Wexford", address: "198.51.100.225");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var (a1, b1, a2, b2) = (sessions[0], sessions[1], sessions[2], sessions[3]);
        var id = follow.FollowId;

        // Day A, the session this week places (today, CX14a): today, then six days on, one row, the second move replacing
        // the first.
        var moved = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today, follow.Version));
        Assert.AreEqual((DateOnly?)today, moved.Sessions[0].MovedTo);
        var replaced = await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(6), moved.Follow!.Version));
        Assert.AreEqual(((DateOnly?)today.AddDays(6), 1L), (replaced.Sessions[0].MovedTo, (await CX11a3DaysOfAsync(id)).Moves));
        var version = replaced.Follow!.Version;

        // The same day again, whatever version comes: nothing written.
        Assert.AreEqual(version, (await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, a1, today.AddDays(6), follow.Version))).Follow!.Version);

        // Seven days on and yesterday: refused.
        foreach (var day in new[] { today.AddDays(7), today.AddDays(-1) })
        {
            Assert.AreEqual(
                StarterDaysRule.MoveWindowMessage(today),
                await CX11a3FieldAsync(CX11a3MoveAsync(talia.Client, id, a2, day, version), "movedTo"),
                $"{day}");
        }

        // Next week paused, Day A's move into it kept: a day in it refused (before CX14a's checks, which week 2 would fail).
        version = (await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, today.AddDays(1), version))).Follow!.Version;
        Assert.AreEqual("That week is paused.", await CX11a3FieldAsync(CX11a3MoveAsync(talia.Client, id, a2, today.AddDays(3), version), "movedTo"));

        // A stale version: refused.
        Assert.AreEqual(
            "concurrency_conflict",
            (await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, b2, today, follow.Version))).Code);

        // A session of another program, or of none: not found, to move or to put back.
        var plainDayA = (await CX11a2SessionsAsync(setup.Plain.Id))[0];
        foreach (var other in new[] { plainDayA, Guid.NewGuid() })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX11a3MoveAsync(talia.Client, id, other, today, version)).StatusCode);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CX11a3PutBackAsync(talia.Client, id, other, version)).StatusCode);
        }

        // A move and a pause refuse no start: Day A, moved into the paused week, starts today and is dated today. Begun,
        // its day stays, forward and back.
        var running = await CX11a2StartedAsync(talia.Client, a1);
        Assert.AreEqual((Guid?)id, running.Source!.FollowId);
        Assert.AreEqual(
            new HouseSessionWorkoutView(running.WorkoutExecutionId, WorkoutExecutionStatus.InProgress, today),
            (await CX11a3SessionAsync(talia.Client, a1)).Workout);
        var begun = ("starter_session_begun", "You've begun Day A of week 1, so its day stays.");
        Assert.AreEqual(begun, await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, a1, today, version)));
        Assert.AreEqual(begun, await A7ConflictAsync(await CX11a3PutBackAsync(talia.Client, id, a1, version)));

        // Discarded, it is put back on its own day; again, whatever version comes, nothing written.
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, running.WorkoutExecutionId, running.Version), HttpStatusCode.NoContent);
        var back = await CX11a3OkAsync(CX11a3PutBackAsync(talia.Client, id, a1, version));
        Assert.AreEqual(((DateOnly?)null, 0L), (back.Sessions[0].MovedTo, (await CX11a3DaysOfAsync(id)).Moves));
        Assert.AreEqual(back.Follow!.Version, (await CX11a3OkAsync(CX11a3PutBackAsync(talia.Client, id, a1, follow.Version))).Follow!.Version);

        // Done, a session never moved keeps its day too.
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, b1));
        Assert.AreEqual(
            ("starter_session_begun", "You've begun Day B of week 1, so its day stays."),
            await A7ConflictAsync(await CX11a3MoveAsync(talia.Client, id, b1, today, back.Follow.Version)));
        Assert.AreEqual((1L, 0L), await CX11a3DaysOfAsync(id));
    }

    // ---------- 5. the same change twice at once ----------

    [TestMethod]
    public async Task CX11a3TheSamePauseOrMoveSentTwiceAtOnceLeavesOneRowAndBothAnswer()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3race");
        await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        // The week after next: a paused week places nothing (CX14a), so this week's Day A stays this week's to move.
        var weekAfterNext = today.AddDays(8);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-race-talia@example.test", "Talia", "Wexford", address: "198.51.100.226");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        // Day A: the session this week places (today, CX14a), so CX14a's checks let both through.
        var a1 = (await CX11a2SessionsAsync(setup.Starter.Id))[0];

        // Both pass every check and meet at the follow's version: one writes, the other reads what stands.
        async Task<StarterView[]> TwiceAtOnceAsync(HttpMethod method, string url, object body)
        {
            await RefreshCsrfAsync(talia.Client);
            RequiredInsertBarrier.Arm("training.\"StarterFollows\"", 2, "UPDATE training.\"StarterFollows\"");
            HttpResponseMessage[] answers;
            try
            {
                answers = await Task.WhenAll(
                    CX11a3SendAsync(talia.Client, method, url, body, withToken: false),
                    CX11a3SendAsync(talia.Client, method, url, body, withToken: false));
                Assert.AreEqual(2, RequiredInsertBarrier.Arrived, "The two never raced.");
            }
            finally
            {
                RequiredInsertBarrier.Disarm();
            }

            return [await CX11aStarterOkAsync(answers[0]), await CX11aStarterOkAsync(answers[1])];
        }

        var pauses = await TwiceAtOnceAsync(HttpMethod.Put, CX11a3PauseUrl(follow.FollowId, weekAfterNext), new { version = follow.Version });
        foreach (var answer in pauses)
        {
            CollectionAssert.AreEqual(new[] { weekAfterNext }, answer.PausedWeeks.ToArray());
        }

        var version = (await CX11a3ReadAsync(talia.Client)).Follow!.Version;
        var moves = await TwiceAtOnceAsync(
            HttpMethod.Put,
            CX11a3MoveUrl(follow.FollowId, a1),
            new { movedTo = N9c3ADay(today.AddDays(1)), version });
        Assert.IsTrue(moves.All(answer => answer.Sessions[0].MovedTo == today.AddDays(1)));
        Assert.AreEqual((1L, 1L), await CX11a3DaysOfAsync(follow.FollowId));
    }

    // ---------- 6. an ended follow ----------

    [TestMethod]
    public async Task CX11a3AnEndedFollowKeepsItsDaysAsTheyWere()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3ended");
        var thisWeek = await CX11a3WeekEndsTodayAsync(setup.House.TenantId, today);
        using var talia = await N9a1TraineeAsync(setup.House.TenantId, "cx11a3-ended-talia@example.test", "Talia", "Wexford", address: "198.51.100.227");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        var id = follow.FollowId;
        var nextWeek = today.AddDays(1);
        var version = (await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, nextWeek, follow.Version))).Follow!.Version;
        version = (await CX11a3OkAsync(CX11a3MoveAsync(talia.Client, id, sessions[0], today, version))).Follow!.Version;
        Assert.IsNull((await CX11aStoppedAsync(talia.Client, id, version)).Follow);

        // Every change, one that would write nothing included, answers that its days stay.
        var ended = ("starter_ended", $"You stopped {CX11a2Starter}, so its days stay as they were.");
        foreach (var (what, sending) in new (string, Func<Task<HttpResponseMessage>>)[]
        {
            ("its first day", () => CX11a3MoveStartAsync(talia.Client, id, today.AddDays(1), version)),
            ("its first day as it was", () => CX11a3MoveStartAsync(talia.Client, id, today, version)),
            ("another week", () => CX11a3PauseAsync(talia.Client, id, thisWeek, version)),
            ("the week paused already", () => CX11a3PauseAsync(talia.Client, id, nextWeek, version)),
            ("the week taken back", () => CX11a3ResumeAsync(talia.Client, id, nextWeek, version)),
            ("another move", () => CX11a3MoveAsync(talia.Client, id, sessions[2], today, version)),
            ("the move as it is", () => CX11a3MoveAsync(talia.Client, id, sessions[0], today, version)),
            ("the move put back", () => CX11a3PutBackAsync(talia.Client, id, sessions[0], version)),
        })
        {
            Assert.AreEqual(ended, await A7ConflictAsync(await sending()), what);
        }

        Assert.AreEqual((1L, 1L), await CX11a3DaysOfAsync(id));
        Assert.AreEqual(today, (await CX11aEndOfAsync(id)).StartsOn);
    }

    // ---------- 7. a session before it starts ----------

    [TestMethod]
    public async Task CX11a3ASessionReadsBeforeItStartsWithItsGuideAndTheRefusalAStartWouldAnswer()
    {
        var today = N9b1FStartAtMidday();
        var yesterday = today.AddDays(-1);
        N9b1FSetHouseDay(yesterday);
        using var setup = await CX11a2HouseAsync("a3session");
        var house = setup.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a3-session-talia@example.test", "Talia", "Wexford", address: "198.51.100.228");
        var starter = await CX11a2SessionsAsync(setup.Starter.Id);
        var plain = await CX11a2SessionsAsync(setup.Plain.Id);
        const string instructions = "Use controlled technique.";

        // Yesterday she tried the other program's Day A: 5 × 60 kg on the squat's first set.
        var tried = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, plain[0]));
        N9b1FSetHouseDay(today);

        // Unfollowed, the starter's Day A reads whole and is refused until followed, before her own workout running.
        var own = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        var dayA = await CX11a3SessionAsync(talia.Client, starter[0]);
        Assert.AreEqual(
            (true, (CoachWorkoutKind?)CoachWorkoutKind.Starter, (Guid?)starter[0], (Guid?)setup.StarterListing.ListingId, CX11a2Starter,
                (int?)1, "Day A", "Go steady."),
            (dayA.IsAllowed, dayA.Kind, dayA.SessionId, dayA.ListingId, dayA.ProgramName, dayA.WeekNumber, dayA.Name, dayA.Note));
        Assert.AreEqual(
            ("SessionGuide", (int?)1, (HouseSessionWorkoutView?)null, false, false, "starter_not_followed"),
            (dayA.GuideRule, dayA.GuideVersion, dayA.Workout, dayA.Tried, dayA.CanStart, dayA.Refusal));
        CollectionAssert.AreEqual(
            new[] { (house.SquatId, N9c3ASquat, true, 0, instructions), (house.RowId, N9c3ARow, true, 0, instructions) },
            dayA.Exercises.Select(item => (item.ExerciseId, item.Name, item.InUse, item.MediaAssetIds.Count, item.Instructions!)).ToArray());
        var squat = dayA.Exercises[0];
        Assert.AreEqual(
            ((DateOnly?)yesterday, (decimal?)60m, (int?)5),
            (squat.PreviousPerformance?.Date, squat.PreviousPerformance?.BestLoad, squat.PreviousPerformance?.Repetitions));
        Assert.IsNull(dayA.Exercises[1].PreviousPerformance);
        Assert.AreEqual(
            ("Keep your chest up.", 2, 1, (int?)5, (int?)5, (int?)120, (decimal?)60m),
            (squat.Guide.Note, squat.Guide.WorkingSetCount, squat.Guide.WarmUpSetCount, squat.Guide.RepetitionsLow,
                squat.Guide.RepetitionsHigh, squat.Guide.RestSeconds, squat.Guide.Weight));
        var weekTwo = await CX11a3SessionAsync(talia.Client, starter[3]);
        Assert.AreEqual(((int?)2, "Day B", "starter_not_followed"), (weekTwo.WeekNumber, weekTwo.Name, weekTwo.Refusal));

        // A try: Day A of a program not marked Start here, tried yesterday, says so before the workout running.
        var trial = await CX11a3SessionAsync(talia.Client, plain[0]);
        Assert.AreEqual(
            ((CoachWorkoutKind?)CoachWorkoutKind.Try, (Guid?)setup.PlainListing.ListingId, CX11a2Plain,
                new HouseSessionWorkoutView(tried.Id, WorkoutExecutionStatus.Completed, yesterday), true, false, "try_day_used"),
            (trial.Kind, trial.ListingId, trial.ProgramName, trial.Workout, trial.Tried, trial.CanStart, trial.Refusal));

        // Its other sessions, week 2 included, and a session of no program: not found.
        foreach (var (what, sessionId) in new[] { ("Day B of week 1", plain[1]), ("Day A of week 2", plain[2]), ("no session", Guid.NewGuid()) })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await talia.Client.GetAsync(CX11a3SessionUrl(sessionId))).StatusCode, what);
        }

        // Her workout put aside and the starter followed: Day A may start.
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, own.WorkoutExecutionId, own.Version), HttpStatusCode.NoContent);
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var open = await CX11a3SessionAsync(talia.Client, starter[0]);
        Assert.AreEqual(((HouseSessionWorkoutView?)null, false, true, (string?)null), (open.Workout, open.Tried, open.CanStart, open.Refusal));

        // Done today: done for this follow, with its workout; last time stays yesterday's until tomorrow.
        var done = await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, starter[0]));
        var doneRead = await CX11a3SessionAsync(talia.Client, starter[0]);
        Assert.AreEqual(
            (new HouseSessionWorkoutView(done.Id, WorkoutExecutionStatus.Completed, today), false, "starter_session_done"),
            (doneRead.Workout, doneRead.CanStart, doneRead.Refusal));
        Assert.AreEqual((DateOnly?)yesterday, (await CX11a3SessionAsync(talia.Client, starter[2])).Exercises[0].PreviousPerformance?.Date);

        // A workout of her own running: the session done says so first, another that one is running.
        var running = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        Assert.AreEqual(
            ("starter_session_done", "own_workout_in_progress"),
            ((await CX11a3SessionAsync(talia.Client, starter[0])).Refusal, (await CX11a3SessionAsync(talia.Client, starter[1])).Refusal));
        await AssertStatusAsync(await T9aDiscardAsync(talia.Client, running.WorkoutExecutionId, running.Version), HttpStatusCode.NoContent);

        // The library's name now; out of the library a move reads as out, with no words; with every exercise of the house
        // out, an empty library says so.
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "Name" = 'CX11a3 Front Squat' WHERE "Id" = @id""", ("id", house.SquatId));
        var inUse = await CX11a2DIdsAsync(
            """SELECT "Id" FROM exercise_library."Exercises" WHERE "TenantId" = @id AND NOT "IsArchived" """,
            house.TenantId);
        CollectionAssert.IsSubsetOf(new[] { house.SquatId, house.RowId }, inUse);
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = true WHERE "Id" = ANY(@ids)""", ("ids", inUse));
        var empty = await CX11a3SessionAsync(talia.Client, starter[2]);
        CollectionAssert.AreEqual(
            new[] { ("CX11a3 Front Squat", false, (string?)null), (N9c3ARow, false, (string?)null) },
            empty.Exercises.Select(item => (item.Name, item.InUse, item.Instructions)).ToArray());
        Assert.AreEqual("exercise_library_empty", empty.Refusal);

        // With a plank in use, the day's ten answer before a session with nothing in use: today she started three.
        await CreateExerciseAsync(house.Owner, "CX11a3 Plank", [], []);
        for (var started = 3; started < OwnWorkoutRule.MaximumStartedPerDay; started++)
        {
            var next = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
            await AssertStatusAsync(await T9aDiscardAsync(talia.Client, next.WorkoutExecutionId, next.Version), HttpStatusCode.NoContent);
        }

        Assert.AreEqual("own_workout_daily_limit", (await CX11a3SessionAsync(talia.Client, starter[1])).Refusal);

        // Tomorrow Day B, its one move out of the library, has nothing to start; all back in, last time is today's.
        N9b1FSetHouseDay(today.AddDays(1));
        Assert.AreEqual("house_session_empty", (await CX11a3SessionAsync(talia.Client, starter[1])).Refusal);
        await Phase6ExecuteAsync("""UPDATE exercise_library."Exercises" SET "IsArchived" = false WHERE "Id" = ANY(@ids)""", ("ids", inUse));
        var tomorrow = await CX11a3SessionAsync(talia.Client, starter[2]);
        Assert.AreEqual(
            ((DateOnly?)today, true, (string?)null),
            (tomorrow.Exercises[0].PreviousPerformance?.Date, tomorrow.CanStart, tomorrow.Refusal));

        // The try removed: no workout read, still tried.
        await AssertStatusAsync(await T9bRemoveAsync(talia.Client, tried.Id, tried.Version), HttpStatusCode.NoContent);
        var removed = await CX11a3SessionAsync(talia.Client, plain[0]);
        Assert.AreEqual(((HouseSessionWorkoutView?)null, true, "try_day_used"), (removed.Workout, removed.Tried, removed.Refusal));

        // Reading writes nothing.
        var rows = await CX11a3RowsOfAsync(talia.ProfileId);
        foreach (var sessionId in starter.Append(plain[0]))
        {
            await CX11a3SessionAsync(talia.Client, sessionId);
        }

        Assert.AreEqual(rows, await CX11a3RowsOfAsync(talia.ProfileId));
        Assert.AreEqual(follow.Version, (await CX11a3ReadAsync(talia.Client)).Follow!.Version);

        // Training closed: the reason and no session.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        var closed = await CX11a3SessionAsync(talia.Client, starter[0]);
        Assert.AreEqual(
            (false, "RelationshipBlocked", (CoachWorkoutKind?)null, (Guid?)null, (string?)null, 0, (HouseSessionWorkoutView?)null, false,
                (string?)null),
            (closed.IsAllowed, closed.AccessReason, closed.Kind, closed.SessionId, closed.Name, closed.Exercises.Count, closed.Workout,
                closed.CanStart, closed.Refusal));
    }

    // ---------- 8. the house's own trainee alone ----------

    [TestMethod]
    public async Task CX11a3OnlyTheHousesOwnTraineeReachesTheStartersDaysAndItsSessions()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("a3who");
        var house = setup.House;
        var thisWeek = await CX11a3WeekEndsTodayAsync(house.TenantId, today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx11a3-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.229");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx11a3-who-jad@example.test", "Jad", "Saliba", address: "198.51.100.230");
        var follow = await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx11a3-who-rita@example.test", true);
        await CreateFreeTrainingEnrollmentAsync(house.Owner, ritaId, N9a1HouseToday());
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx11a3-who-zeina@example.test", "Zeina Aoun", "CX11a3 Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx11a3-who-karim@example.test", true);
        var id = follow.FollowId;

        // The two reads first, then the five writes.
        (string Route, Func<HttpClient, bool, Task<HttpResponseMessage>> Send)[] routes =
        [
            ("the read", (caller, _) => caller.GetAsync(CX11aFollowUrl)),
            ("the session read", (caller, _) => caller.GetAsync(CX11a3SessionUrl(sessions[0]))),
            ("the start day", (caller, token) => CX11a3MoveStartAsync(caller, id, today.AddDays(1), follow.Version, token)),
            ("a pause", (caller, token) => CX11a3PauseAsync(caller, id, thisWeek, follow.Version, token)),
            ("a pause taken back", (caller, token) => CX11a3ResumeAsync(caller, id, thisWeek, follow.Version, token)),
            ("a move", (caller, token) => CX11a3MoveAsync(caller, id, sessions[1], today, follow.Version, token)),
            ("a move put back", (caller, token) => CX11a3PutBackAsync(caller, id, sessions[1], follow.Version, token)),
        ];

        async Task AssertEveryAsync(HttpClient caller, HttpStatusCode status, string who, int skip = 0)
        {
            foreach (var (route, send) in routes.Skip(skip))
            {
                Assert.AreEqual(status, (await send(caller, true)).StatusCode, $"{who}: {route}");
            }
        }

        // A client the house invited, Training open to her, and a coach's client in their own space: as if nothing were there.
        await AssertEveryAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertEveryAsync(karim, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff, and someone signed out.
        await AssertEveryAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertEveryAsync(house.House.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await AssertEveryAsync(stranger, HttpStatusCode.Unauthorized, "signed out");

        // The trainee naming the coach's space, and the coach's client naming the house: refused where they are nobody.
        SetTenant(talia.Client, outside);
        await AssertEveryAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertEveryAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Another trainee of the house: her follow is not found.
        await AssertEveryAsync(jad.Client, HttpStatusCode.NotFound, "another trainee", skip: 2);

        // Without the antiforgery token, each write is refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        foreach (var (route, send) in routes.Skip(2))
        {
            Assert.AreEqual(
                "antiforgery_token_invalid",
                (await A10AnswerAsync(await send(talia.Client, false), HttpStatusCode.BadRequest)).Code,
                route);
        }

        // Blocked: Training is closed, the reads say why.
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "block");
        await AssertEveryAsync(talia.Client, HttpStatusCode.Forbidden, "blocked", skip: 2);
        Assert.AreEqual(
            (false, false),
            ((await CX11a3ReadAsync(talia.Client)).IsAllowed, (await CX11a3SessionAsync(talia.Client, sessions[0])).IsAllowed));
        await N9c1RelationshipAsync(house.Owner, talia.ProfileId, "unblock");

        // Nothing was written; then hers stands.
        Assert.AreEqual((0L, 0L), await CX11a3DaysOfAsync(id));
        Assert.AreEqual(today, (await CX11aEndOfAsync(id)).StartsOn);
        Assert.AreEqual(follow.Version, (await CX11a3ReadAsync(talia.Client)).Follow!.Version);
        CollectionAssert.AreEqual(
            new[] { thisWeek },
            (await CX11a3OkAsync(CX11a3PauseAsync(talia.Client, id, thisWeek, follow.Version))).PausedWeeks.ToArray());
    }

    // ---------- helpers ----------

    /// <summary>
    /// Makes the house's week start tomorrow, so today is its last day: this week began six days ago, and the next starts
    /// tomorrow. Returns this week's first day.
    /// </summary>
    private async Task<DateOnly> CX11a3WeekEndsTodayAsync(Guid tenantId, DateOnly today)
    {
        await Phase6ExecuteAsync(
            """UPDATE tenancy."Tenants" SET "WeekStartsOn" = @day WHERE "Id" = @id""",
            ("day", today.AddDays(1).DayOfWeek.ToString()),
            ("id", tenantId));
        return today.AddDays(-6);
    }

    private static string CX11a3StartsOnUrl(Guid followId) => $"{CX11aFollowUrl}/{followId}/starts-on";

    private static string CX11a3PauseUrl(Guid followId, DateOnly weekOf) => $"{CX11aFollowUrl}/{followId}/pauses/{N9c3ADay(weekOf)}";

    private static string CX11a3MoveUrl(Guid followId, Guid sessionId) => $"{CX11aFollowUrl}/{followId}/moves/{sessionId}";

    private static string CX11a3SessionUrl(Guid sessionId) => $"/api/training/me/house-sessions/{sessionId}";

    /// <summary>A write with a JSON body, its antiforgery token fetched first unless <paramref name="withToken"/> is false.</summary>
    private static async Task<HttpResponseMessage> CX11a3SendAsync(
        HttpClient caller,
        HttpMethod method,
        string url,
        object body,
        bool withToken = true)
    {
        if (withToken)
        {
            await RefreshCsrfAsync(caller);
        }

        using var request = new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) };
        return await caller.SendAsync(request);
    }

    private static Task<HttpResponseMessage> CX11a3MoveStartAsync(
        HttpClient caller, Guid followId, DateOnly startsOn, uint version, bool withToken = true) =>
        CX11a3SendAsync(caller, HttpMethod.Put, CX11a3StartsOnUrl(followId), new { startsOn = N9c3ADay(startsOn), version }, withToken);

    private static Task<HttpResponseMessage> CX11a3PauseAsync(
        HttpClient caller, Guid followId, DateOnly weekOf, uint version, bool withToken = true) =>
        CX11a3SendAsync(caller, HttpMethod.Put, CX11a3PauseUrl(followId, weekOf), new { version }, withToken);

    private static Task<HttpResponseMessage> CX11a3ResumeAsync(
        HttpClient caller, Guid followId, DateOnly weekOf, uint version, bool withToken = true) =>
        CX11a3SendAsync(caller, HttpMethod.Delete, CX11a3PauseUrl(followId, weekOf), new { version }, withToken);

    private static Task<HttpResponseMessage> CX11a3MoveAsync(
        HttpClient caller, Guid followId, Guid sessionId, DateOnly movedTo, uint version, bool withToken = true) =>
        CX11a3SendAsync(caller, HttpMethod.Put, CX11a3MoveUrl(followId, sessionId), new { movedTo = N9c3ADay(movedTo), version }, withToken);

    private static Task<HttpResponseMessage> CX11a3PutBackAsync(
        HttpClient caller, Guid followId, Guid sessionId, uint version, bool withToken = true) =>
        CX11a3SendAsync(caller, HttpMethod.Delete, CX11a3MoveUrl(followId, sessionId), new { version }, withToken);

    private static async Task<StarterView> CX11a3OkAsync(Task<HttpResponseMessage> sending) =>
        await CX11aStarterOkAsync(await sending);

    private static async Task<string> CX11a3FieldAsync(Task<HttpResponseMessage> sending, string field) =>
        await A7FieldErrorAsync(await sending, field);

    private static Task<StarterView> CX11a3ReadAsync(HttpClient trainee) => ReadSliceAsync<StarterView>(trainee, CX11aFollowUrl);

    private static Task<HouseSessionView> CX11a3SessionAsync(HttpClient trainee, Guid sessionId) =>
        ReadSliceAsync<HouseSessionView>(trainee, CX11a3SessionUrl(sessionId));

    /// <summary>A follow's paused weeks and moved sessions, as the tables hold them.</summary>
    private async Task<(long Pauses, long Moves)> CX11a3DaysOfAsync(Guid followId) =>
        (await N9c3ACountAsync("""SELECT count(*) FROM training."StarterFollowPauses" WHERE "StarterFollowId" = @id""", followId),
            await N9c3ACountAsync("""SELECT count(*) FROM training."StarterFollowMoves" WHERE "StarterFollowId" = @id""", followId));

    /// <summary>A trainee's workouts, follows, paused weeks and moved sessions, as the tables hold them.</summary>
    private async Task<(long Workouts, long Follows, long Pauses, long Moves)> CX11a3RowsOfAsync(Guid clientProfileId) =>
        (await N9c3ACountAsync("""SELECT count(*) FROM training."WorkoutExecutions" WHERE "ClientProfileId" = @id""", clientProfileId),
            await N9c3ACountAsync("""SELECT count(*) FROM training."StarterFollows" WHERE "ClientProfileId" = @id""", clientProfileId),
            await N9c3ACountAsync(
                """
                SELECT count(*) FROM training."StarterFollowPauses" pause
                JOIN training."StarterFollows" follow ON follow."Id" = pause."StarterFollowId"
                WHERE follow."ClientProfileId" = @id
                """,
                clientProfileId),
            await N9c3ACountAsync(
                """
                SELECT count(*) FROM training."StarterFollowMoves" move
                JOIN training."StarterFollows" follow ON follow."Id" = move."StarterFollowId"
                WHERE follow."ClientProfileId" = @id
                """,
                clientProfileId));
}
