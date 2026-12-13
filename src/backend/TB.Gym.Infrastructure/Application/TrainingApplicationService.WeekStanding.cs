using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Today is the week, its second half (the trainee fix plan's CX14a, items 4 to 7; R11, PRG-009): the plate's facts on the
/// day read, Upcoming's starter next and still here, the week's standing for the bar, and what comes next at a finish.
/// Composed here from Training's programs, workouts and the starter's `StarterWeek` 2.0 reading, and Clients' days a week,
/// so the modules still reference only the SharedKernel. Every field is filled for a trainee of the house alone (Free, Pro
/// and Max) and is null for anyone else, whose reads ask the database nothing more. Nothing counts a miss; nothing here
/// logs.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the day read's grouped read of this house week's finished workouts by day.</summary>
    internal const string DayWeekFinishesTag = "day-week-finishes";

    /// <summary>The tag of the read of this house week's program sessions (the week read, and the day read's standing).</summary>
    internal const string WeekSessionsTag = "week-planned-sessions";

    /// <summary>The tag of the read of which of those sessions were finished, and on which day.</summary>
    internal const string WeekSessionsDoneTag = "week-finished-sessions";

    /// <summary>The tag of Upcoming's read of a program's session still here.</summary>
    internal const string UpcomingStillHereTag = "upcoming-still-here";

    /// <summary>The tag of the finish's read of the program's next session.</summary>
    internal const string FinishProgramNextTag = "finish-program-next";

    /// <summary>The tag of the finish's read of a coach's workout's own follow when it is not the live one.</summary>
    internal const string FinishFollowTag = "finish-follow";

    /// <summary>The tag of the finish's one look for another finished workout of the trainee's profile (CX29a).</summary>
    internal const string FinishFirstTag = "finish-first";

    /// <summary>
    /// The plate's facts (CX14a item 4): the workouts finished today and earlier this house week (`WorkoutDay` v1), in one
    /// grouped read, and the day the week's standing was reached.
    /// </summary>
    private async Task<ClientDayWeekView> DayWeekAsync(
        ClientProfile client,
        FeatureAccessDecision access,
        DateOnly today,
        TraineeToday trainee,
        CancellationToken cancellationToken)
    {
        var weekOf = StarterDaysRule.WeekOf(today, (await CalendarAsync(cancellationToken)).WeekStartsOn);
        var end = weekOf.AddDays(7);
        var byDay = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == client.Id &&
                           item.Status == WorkoutExecutionStatus.Completed &&
                           item.StartedOn >= weekOf &&
                           item.StartedOn < end)
            .GroupBy(item => item.StartedOn)
            .Select(group => new { Day = group.Key, Count = group.Count() })
            .TagWith(DayWeekFinishesTag)
            .ToDictionaryAsync(item => item.Day, item => item.Count, cancellationToken);
        var standing = await StandingAsync(client, access, today, weekOf, trainee, [.. byDay.Keys], null, cancellationToken);
        return new ClientDayWeekView(
            byDay.GetValueOrDefault(today),
            byDay.Any(item => item.Key < today && item.Value > 0),
            standing.DoneOn);
    }

    /// <summary>
    /// The week's standing (CX14a item 6): a program covering today first (L85), then the starter while this house week
    /// holds one of its program weeks, then a program done before its last day (its week stays done to that day), else
    /// the logger's days against their days a week (CLI-032).
    /// </summary>
    /// <param name="trainedDays">The days of this house week with a finished workout.</param>
    /// <param name="programSessions">This week's program sessions when the caller read them already; read here otherwise.</param>
    private async Task<ClientWeekStandingView> StandingAsync(
        ClientProfile client,
        FeatureAccessDecision access,
        DateOnly today,
        DateOnly weekOf,
        TraineeToday trainee,
        IReadOnlyCollection<DateOnly> trainedDays,
        IReadOnlyList<WeekProgramSession>? programSessions,
        CancellationToken cancellationToken)
    {
        // The starter is read only when no program runs today (L85).
        if (trainee.Starter is { Reading.ProgramWeek: not null } starter)
        {
            return WeekStanding.Starter(starter.Reading, starter.Live.Name);
        }

        if ((trainee.Program ?? trainee.FinishedProgram) is { } program)
        {
            var sessions = programSessions ?? await WeekProgramSessionsAsync(client.Id, access, today, weekOf, cancellationToken);
            // Weeks are seven days from the block's start (TRN-007), as Today's coverage counts them; the line names the
            // program week of today's or the next session (TRN-052), and each pair its place in its own program week.
            return WeekStanding.Program(
                program.Name,
                (today.DayNumber - program.StartDate.DayNumber) / 7 + 1,
                (program.EndDateExclusive.DayNumber - program.StartDate.DayNumber) / 7,
                today,
                weekOf,
                [
                    .. sessions.Select(item => new WeekStandingSession(
                        item.ScheduledDate, item.DoneOn, item.WeekNumber, item.Place, item.BlockId == program.Id)),
                ]);
        }

        return WeekStanding.Logger(client.DaysPerWeek, trainedDays);
    }

    /// <summary>
    /// This house week's program sessions the client can see, in order, each with the day its workout was done: the week
    /// read's own rows (a house program whose plan no longer grants has nothing to do, TRN-034; a week not shown yet is
    /// private), shared with the day read's standing. Each carries its block, its program week and its place among that
    /// week's sessions (TRN-052), counted in the same command from the week's unique positions, so a week with a session
    /// removed still reads A, B.
    /// </summary>
    private async Task<IReadOnlyList<WeekProgramSession>> WeekProgramSessionsAsync(
        Guid clientProfileId,
        FeatureAccessDecision access,
        DateOnly today,
        DateOnly weekOf,
        CancellationToken cancellationToken)
    {
        var end = weekOf.AddDays(7);
        var rows = await (
            from session in dbContext.TrainingSessions.AsNoTracking()
            join week in dbContext.MesocycleWeeks.AsNoTracking()
                on new { session.TenantId, Id = session.MesocycleWeekId }
                equals new { week.TenantId, week.Id }
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { week.TenantId, Id = week.MesocycleId }
                equals new { block.TenantId, block.Id }
            where block.ClientProfileId == clientProfileId && block.Status != MesocycleStatus.Cancelled &&
                  session.ScheduledDate >= weekOf && session.ScheduledDate < end && week.IsPublished
            orderby session.ScheduledDate, session.Position
            select new { session.Id, session.ScheduledDate, BlockId = block.Id, block.StartDate,
                block.EndDateExclusive, week.WeekNumber, block.TimeZoneId, block.RevealAllWeeks,
                Place = dbContext.TrainingSessions.Count(other =>
                    other.TenantId == session.TenantId && other.MesocycleWeekId == session.MesocycleWeekId &&
                    other.Position < session.Position) })
            .Take(50).TagWith(WeekSessionsTag).ToListAsync(cancellationToken);
        var closedBlocks = await HouseProgramsClosedAsync(rows.Select(row => row.BlockId).ToArray(), cancellationToken);
        rows = rows.Where(row => !closedBlocks.Contains(row.BlockId)).ToList();
        var shownEarly = await ProgramsShownEarlyAsync(clientProfileId, access, today,
            rows.Select(row => (row.BlockId, row.RevealAllWeeks, row.StartDate, row.EndDateExclusive)),
            cancellationToken);
        var visible = rows.Where(row => TrainingCalendarPolicy.GetWeekAvailability(
                row.StartDate, row.WeekNumber, row.TimeZoneId, clock.UtcNow,
                RevealCounts(row.BlockId, row.RevealAllWeeks, row.StartDate, today, shownEarly), true).IsVisible)
            .ToArray();
        var ids = visible.Select(row => (Guid?)row.Id).ToArray();
        var completed = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => ids.Contains(item.TrainingSessionId) &&
                           item.Status == WorkoutExecutionStatus.Completed)
            .Select(item => new { SessionId = item.TrainingSessionId!.Value, item.StartedOn })
            .TagWith(WeekSessionsDoneTag)
            .ToListAsync(cancellationToken);
        var doneOn = completed
            .GroupBy(item => item.SessionId)
            .ToDictionary(group => group.Key, group => group.Min(item => item.StartedOn));
        return
        [
            .. visible.Select(row => new WeekProgramSession(
                row.Id,
                row.ScheduledDate,
                doneOn.TryGetValue(row.Id, out var day) ? day : null,
                row.BlockId,
                row.WeekNumber,
                row.Place)),
        ];
    }

    /// <summary>
    /// Upcoming for a trainee of the house (CX14a item 5): the starter's next placed session when the starter is the day's
    /// (no program covers today, L85), else <paramref name="next"/>; and with a program, the earliest session of this house
    /// week planned before today, not started, that a late start would take (TRN-020 v2: its program running and shown,
    /// its plan still granting, TRN-034), from the visible weeks Upcoming read. A coach's client asks nothing more.
    /// </summary>
    private async Task<(UpcomingTrainingSessionView? Next, UpcomingTrainingSessionView? StillHere)> TraineeUpcomingAsync(
        ClientProfile client,
        WorkspaceCalendar calendar,
        bool programCoversToday,
        bool hasProgram,
        Guid[] visibleWeekIds,
        UpcomingTrainingSessionView? next,
        CancellationToken cancellationToken)
    {
        if (!client.IsSelfDirected || !calendar.IsHouse)
        {
            return (next, null);
        }

        var today = calendar.Today;
        if (!programCoversToday &&
            await LiveStarterFollowAsync(client.Id, cancellationToken) is { } live &&
            await StarterTodayAsync(live, client, today, calendar.WeekStartsOn, cancellationToken) is
                { Reading.Next: { } placed } starter)
        {
            next = new UpcomingTrainingSessionView(placed.SessionId, placed.Day, starter.Name(placed.SessionId), placed.Letter);
        }

        if (!hasProgram)
        {
            return (next, null);
        }

        var weekOf = StarterDaysRule.WeekOf(today, calendar.WeekStartsOn);
        var stillHere = await dbContext.TrainingSessions.AsNoTracking()
            .Where(item => visibleWeekIds.Contains(item.MesocycleWeekId) && !item.HasStarted &&
                           item.ScheduledDate >= weekOf && item.ScheduledDate < today)
            .OrderBy(item => item.ScheduledDate).ThenBy(item => item.Position).ThenBy(item => item.Id)
            .Select(item => new UpcomingTrainingSessionView(item.Id, item.ScheduledDate, item.Name, null))
            .TagWith(UpcomingStillHereTag)
            .FirstOrDefaultAsync(cancellationToken);
        return (next, stillHere);
    }

    /// <summary>
    /// What comes next at a trainee's finish (CX14a item 7), on a program's or one's own finish route: a coach's workout's
    /// starter letter, whether the session came back (done later than placed or planned, or carried from an earlier house
    /// week; never for a workout of one's own), and the next session by whose week it is (a program covering today first,
    /// then the starter; a logger none). Anyone else's finish, and the past workout's read, keep them null. Since CX22a
    /// (TRN-050) the finish that completes a program (<paramref name="completedProgram"/>), or a coach's workout of a live
    /// follow once every session of it is done, carries the end's facts for a trainee whom nobody coaches: asked only then.
    /// Since CX29a (NOT-038) it says whether this is the trainee's first finished workout, Max included: true when their
    /// current profile holds no other, this one set aside (the lead's call L412), so a finish read again answers the same.
    /// </summary>
    private async Task<WorkoutFinishSummaryView> WithWhatComesNextAsync(
        WorkoutFinishSummaryView summary,
        WorkoutExecution execution,
        RecordReader reader,
        CancellationToken cancellationToken,
        TrainingMesocycle? completedProgram = null)
    {
        var client = reader.Client;
        var trainee = await TraineeTodayAsync(client, cancellationToken);
        if (trainee is null)
        {
            return summary;
        }

        var calendar = await CalendarAsync(cancellationToken);
        var today = calendar.Today;
        string? letter = null;
        var cameBack = false;
        StarterFollow? endedFollow = null;
        if (execution.StarterFollowId is { } followId && execution.SourceTemplateSessionId is { } sessionId)
        {
            var (input, follow) = trainee.Starter is { } live && live.Live.Follow.Id == followId
                ? (live.Input, live.Live.Follow)
                : await FollowInputAsync(followId, client, today, calendar.WeekStartsOn, cancellationToken);
            // As things stood on the day it was done (`WorkoutDay` v1), this finish set aside.
            if (input is not null && StarterWeek.ReadFinish(input with { Today = execution.StartedOn }, sessionId) is { } finish)
            {
                (letter, cameBack) = (finish.Letter, finish.CameBack);
            }

            // CX22a (the coachless plan's R14): the starter ends by its count of sessions done, this one counted, read from
            // what the finish already read; a follow ended meanwhile ends nothing.
            if (input is not null && follow is { IsLive: true } &&
                input.Sessions.All(item => input.Finishes.Any(done => done.SessionId == item.Id)))
            {
                endedFollow = follow;
            }
        }
        else if (execution.TrainingSessionId is not null)
        {
            cameBack = execution.ScheduledDateSnapshot < execution.StartedOn;
        }

        var next = trainee switch
        {
            { Program: not null } => await ProgramNextAsync(client.Id, reader.Access, today, cancellationToken),
            { Starter: { } starter } => StarterNext(starter, today),
            _ => null,
        };
        ProgramEndView? end = null;
        if ((completedProgram is not null || endedFollow is not null) &&
            await houseTiers.UncoachedTraineeAsync(client.Id, isSelfDirected: true, cancellationToken))
        {
            end = completedProgram is not null
                ? await ProgramEndOfAsync(completedProgram.Id, completedProgram.Name, client.Id, today, cancellationToken)
                : await StarterEndOfAsync(endedFollow!, client.Id, today, cancellationToken);
        }

        // Every finished workout of the current profile counts, a program's, a coach's and one's own alike; one discarded
        // or removed is out of the record (ADR 0042) and does not.
        var executionId = execution.Id;
        var firstWorkout = !await dbContext.WorkoutExecutions.AsNoTracking()
            .TagWith(FinishFirstTag)
            .AnyAsync(
                item => item.ClientProfileId == client.Id && item.Id != executionId &&
                        item.Status == WorkoutExecutionStatus.Completed,
                cancellationToken);
        return summary with
        {
            StarterLetter = letter,
            Next = next,
            CameBack = cameBack,
            ProgramEnd = end,
            FirstWorkout = firstWorkout,
        };
    }

    /// <summary>The starter's session after a finish: today's if one is still to do today, else the first placed after today.</summary>
    private static WorkoutFinishNextView? StarterNext(StarterToday starter, DateOnly today)
    {
        var reading = starter.Reading;
        var day = reading.Due is { } due && due.Day == today ? due : reading.Next;
        return day is null ? null : new WorkoutFinishNextView(day.Day, starter.Name(day.SessionId), day.Letter);
    }

    /// <summary>
    /// A program's session after a finish: the first not started, from today on, in a week the client can see, of a
    /// program not closed by its plan (TRN-034), within Upcoming's look-ahead.
    /// </summary>
    private async Task<WorkoutFinishNextView?> ProgramNextAsync(
        Guid clientProfileId,
        FeatureAccessDecision access,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var through = today.AddDays(UpcomingLookAheadDays);
        var candidates = await (
            from session in dbContext.TrainingSessions.AsNoTracking()
            join week in dbContext.MesocycleWeeks.AsNoTracking()
                on new { session.TenantId, Id = session.MesocycleWeekId } equals new { week.TenantId, week.Id }
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { week.TenantId, Id = week.MesocycleId } equals new { block.TenantId, block.Id }
            where block.ClientProfileId == clientProfileId && block.EndDateExclusive > today &&
                  block.Status != MesocycleStatus.Cancelled && block.Status != MesocycleStatus.Completed &&
                  week.IsPublished && !session.HasStarted &&
                  session.ScheduledDate >= today && session.ScheduledDate <= through
            orderby session.ScheduledDate, session.Position, session.Id
            select new { session.ScheduledDate, session.Name, BlockId = block.Id, block.StartDate, block.EndDateExclusive,
                week.WeekNumber, block.TimeZoneId, block.RevealAllWeeks })
            .Take(16).TagWith(FinishProgramNextTag).ToListAsync(cancellationToken);
        if (candidates.Count == 0)
        {
            return null;
        }

        var closed = await HouseProgramsClosedAsync([.. candidates.Select(item => item.BlockId).Distinct()], cancellationToken);
        var shownEarly = await ProgramsShownEarlyAsync(clientProfileId, access, today,
            candidates.Select(item => (item.BlockId, item.RevealAllWeeks, item.StartDate, item.EndDateExclusive)),
            cancellationToken);
        var first = candidates.FirstOrDefault(item => !closed.Contains(item.BlockId) &&
            TrainingCalendarPolicy.GetWeekAvailability(item.StartDate, item.WeekNumber, item.TimeZoneId, clock.UtcNow,
                RevealCounts(item.BlockId, item.RevealAllWeeks, item.StartDate, today, shownEarly), true).IsVisible);
        return first is null ? null : new WorkoutFinishNextView(first.ScheduledDate, first.Name, null);
    }

    /// <summary>
    /// `StarterWeek`'s input for a follow of the client by its id (a coach's workout's follow, live or not), with the follow;
    /// both null with none, the input null when its version holds no session.
    /// </summary>
    private async Task<(StarterWeekInput? Input, StarterFollow? Follow)> FollowInputAsync(
        Guid followId,
        ClientProfile client,
        DateOnly today,
        DayOfWeek weekStartsOn,
        CancellationToken cancellationToken)
    {
        var follow = await dbContext.StarterFollows.AsNoTracking()
            .Where(item => item.Id == followId && item.ClientProfileId == client.Id)
            .TagWith(FinishFollowTag)
            .SingleOrDefaultAsync(cancellationToken);
        if (follow is null)
        {
            return (null, null);
        }

        var facts = await StarterFactsAsync(follow, cancellationToken);
        return facts.Sessions.Count == 0
            ? (null, follow)
            : (StarterWeekInputOf(follow, facts, today, weekStartsOn, TraineeAnswersRule.FromBits(client.TrainingDays)), follow);
    }

    /// <summary>The trainee's live follow of the starter, its program's name and its listing's minutes and place.</summary>
    private sealed record LiveStarterFollow(StarterFollow Follow, string Name, int? Minutes, HouseProgramPlace? Place);

    /// <summary>The live follow on the house's day, as `StarterWeek` 2.0 read it.</summary>
    private sealed record StarterToday(LiveStarterFollow Live, StarterFacts Facts, StarterWeekInput Input, StarterWeekReading Reading)
    {
        public string Name(Guid sessionId) => Facts.Sessions.First(item => item.Id == sessionId).Name;
    }

    /// <summary>A program block covering today whose plan still grants it; completed once every session is done.</summary>
    private sealed record CoveringProgram(Guid Id, string Name, DateOnly StartDate, DateOnly EndDateExclusive, bool Completed);

    /// <summary>
    /// A trainee of the house on the house's day: a program running today, else the starter as it stands; and a program
    /// covering today that was completed before its last day, for the bar alone.
    /// </summary>
    private sealed record TraineeToday(CoveringProgram? Program, StarterToday? Starter, CoveringProgram? FinishedProgram);

    /// <param name="DoneOn">The day its workout was done (`WorkoutDay` v1); null until finished.</param>
    /// <param name="BlockId">Its program block.</param>
    /// <param name="WeekNumber">Its program week.</param>
    /// <param name="Place">Its place among that week's sessions, from 0.</param>
    private sealed record WeekProgramSession(
        Guid Id,
        DateOnly ScheduledDate,
        DateOnly? DoneOn,
        Guid BlockId,
        int WeekNumber,
        int Place);
}
