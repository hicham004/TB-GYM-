using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The starter's read and its days (TRN-038, the trainee fix plan's CX11a3; the coachless plan's default 10): a current
/// self-directed trainee of the house reads their follow of TB Gym's starter with what became of each session, moves its
/// first day before a session is begun, pauses a house week, moves a session to another day, and reads a session of TB
/// Gym's program before it starts. The days are kept as dates alone, with no reason; what they show and count is CX14a's.
/// A pause or a move refuses no start and never changes a workout's day (TRN-035). Coaches' spaces never reach any of it:
/// every route answers 404 outside the house, and a trigger keeps the rows there.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the read of the trainee's live follow and its program's name.</summary>
    internal const string StarterFollowTag = "starter-follow";

    /// <summary>The tag of the read of the followed version's sessions with the exercises a start would take.</summary>
    internal const string StarterSessionsTag = "starter-sessions";

    /// <summary>The tag of the read of the follow's workouts that run or are finished.</summary>
    internal const string StarterWorkoutsTag = "starter-workouts";

    /// <summary>The tag of the read of the follow's paused weeks.</summary>
    internal const string StarterPausesTag = "starter-pauses";

    /// <summary>The tag of the read of the follow's moved days.</summary>
    internal const string StarterMovesTag = "starter-moves";

    public async Task<StarterView?> GetMyStarterAsync(CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        return trainee is null
            ? null
            : await StarterReadAsync(trainee.Value.Client.Id, trainee.Value.Today, cancellationToken);
    }

    public async Task<TrainingCommandResult> MoveStarterStartAsync(
        Guid followId,
        MoveStarterStartRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (target, refusal) = await StarterDayTargetAsync(followId, cancellationToken);
        if (target is null)
        {
            return refusal!;
        }

        var follow = target.Follow;
        Task<bool> StartsThenAsync() => dbContext.StarterFollows.AsNoTracking()
            .AnyAsync(item => item.Id == follow.Id && item.StartsOn == request.StartsOn, cancellationToken);
        if (request.StartsOn == follow.StartsOn)
        {
            return await StarterAnswerAsync(target, cancellationToken);
        }

        if (!StarterFollowRule.InWindow(request.StartsOn, target.Today))
        {
            return Invalid("startsOn", StarterFollowRule.DayRefusal(target.Today));
        }

        if (await dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
                item => item.StarterFollowId == follow.Id &&
                        (item.Status == WorkoutExecutionStatus.InProgress ||
                         item.Status == WorkoutExecutionStatus.Completed),
                cancellationToken))
        {
            return Conflict(
                StarterDaysRule.BegunCode,
                StarterDaysRule.BegunMessage(await FollowedProgramNameAsync(follow, cancellationToken)));
        }

        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        follow.MoveStart(request.StartsOn, target.Today);
        return await SaveStarterDaysAsync(target, StartsThenAsync, cancellationToken);
    }

    public async Task<TrainingCommandResult> PauseStarterWeekAsync(
        Guid followId,
        DateOnly weekOf,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (target, refusal) = await StarterDayTargetAsync(followId, cancellationToken);
        if (target is null)
        {
            return refusal!;
        }

        var follow = target.Follow;
        Task<bool> PausedAsync() => dbContext.StarterFollowPauses.AsNoTracking()
            .AnyAsync(item => item.StarterFollowId == follow.Id && item.WeekOf == weekOf, cancellationToken);
        if (await PausedAsync())
        {
            return await StarterAnswerAsync(target, cancellationToken);
        }

        var weekStartsOn = (await CalendarAsync(cancellationToken)).WeekStartsOn;
        if (StarterDaysRule.PauseRefusal(weekOf, follow.StartsOn, target.Today, weekStartsOn) is { } words)
        {
            return Invalid("weekOf", words);
        }

        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        dbContext.StarterFollowPauses.Add(StarterFollowPause.Pause(follow, weekOf, target.Today, weekStartsOn));
        return await SaveStarterDaysAsync(target, PausedAsync, cancellationToken);
    }

    public async Task<TrainingCommandResult> ResumeStarterWeekAsync(
        Guid followId,
        DateOnly weekOf,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (target, refusal) = await StarterDayTargetAsync(followId, cancellationToken);
        if (target is null)
        {
            return refusal!;
        }

        var follow = target.Follow;
        var pause = await dbContext.StarterFollowPauses
            .SingleOrDefaultAsync(item => item.StarterFollowId == follow.Id && item.WeekOf == weekOf, cancellationToken);
        if (pause is null)
        {
            return await StarterAnswerAsync(target, cancellationToken);
        }

        if (StarterDaysRule.WeekIsOver(weekOf, target.Today))
        {
            return Conflict(StarterDaysRule.WeekOverCode, StarterDaysRule.WeekOverMessage);
        }

        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        follow.RecordDayChange();
        dbContext.StarterFollowPauses.Remove(pause);
        return await SaveStarterDaysAsync(
            target,
            async () => !await dbContext.StarterFollowPauses.AsNoTracking()
                .AnyAsync(item => item.StarterFollowId == follow.Id && item.WeekOf == weekOf, cancellationToken),
            cancellationToken);
    }

    public async Task<TrainingCommandResult> MoveStarterSessionAsync(
        Guid followId,
        Guid sessionId,
        MoveStarterSessionRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (target, refusal) = await StarterDayTargetAsync(followId, cancellationToken);
        if (target is null)
        {
            return refusal!;
        }

        var follow = target.Follow;
        var session = await FollowedSessionAsync(follow, sessionId, cancellationToken);
        if (session is null)
        {
            return NotFound();
        }

        var move = await dbContext.StarterFollowMoves
            .SingleOrDefaultAsync(
                item => item.StarterFollowId == follow.Id && item.TemplateSessionId == sessionId,
                cancellationToken);
        Task<bool> MovedThereAsync() => dbContext.StarterFollowMoves.AsNoTracking().AnyAsync(
            item => item.StarterFollowId == follow.Id &&
                    item.TemplateSessionId == sessionId &&
                    item.MovedTo == request.MovedTo,
            cancellationToken);
        if (move?.MovedTo == request.MovedTo)
        {
            return await StarterAnswerAsync(target, cancellationToken);
        }

        if (await StarterSessionBegunAsync(follow.Id, sessionId, cancellationToken))
        {
            return await StarterSessionBegunConflictAsync(follow, session, cancellationToken);
        }

        if (!StarterDaysRule.MoveInWindow(request.MovedTo, target.Today))
        {
            return Invalid("movedTo", StarterDaysRule.MoveWindowMessage(target.Today));
        }

        var weekStartsOn = (await CalendarAsync(cancellationToken)).WeekStartsOn;
        var weekOf = StarterDaysRule.WeekOf(request.MovedTo, weekStartsOn);
        if (await dbContext.StarterFollowPauses.AsNoTracking()
                .AnyAsync(item => item.StarterFollowId == follow.Id && item.WeekOf == weekOf, cancellationToken))
        {
            return Invalid("movedTo", StarterDaysRule.PausedWeekMessage);
        }

        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        if (await StarterMoveDayRefusalAsync(target, sessionId, request.MovedTo, weekStartsOn, cancellationToken) is { } dayRefusal)
        {
            return dayRefusal;
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        if (move is null)
        {
            dbContext.StarterFollowMoves.Add(StarterFollowMove.Move(follow, sessionId, request.MovedTo, target.Today));
        }
        else
        {
            move.MoveTo(follow, request.MovedTo, target.Today);
        }

        return await SaveStarterDaysAsync(target, MovedThereAsync, cancellationToken);
    }

    public async Task<TrainingCommandResult> PutBackStarterSessionAsync(
        Guid followId,
        Guid sessionId,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (target, refusal) = await StarterDayTargetAsync(followId, cancellationToken);
        if (target is null)
        {
            return refusal!;
        }

        var follow = target.Follow;
        var session = await FollowedSessionAsync(follow, sessionId, cancellationToken);
        if (session is null)
        {
            return NotFound();
        }

        var move = await dbContext.StarterFollowMoves
            .SingleOrDefaultAsync(
                item => item.StarterFollowId == follow.Id && item.TemplateSessionId == sessionId,
                cancellationToken);
        if (move is null)
        {
            return await StarterAnswerAsync(target, cancellationToken);
        }

        // Once begun, a session's day stays, back as well as forward (section 3, CX11a3).
        if (await StarterSessionBegunAsync(follow.Id, sessionId, cancellationToken))
        {
            return await StarterSessionBegunConflictAsync(follow, session, cancellationToken);
        }

        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        follow.RecordDayChange();
        dbContext.StarterFollowMoves.Remove(move);
        return await SaveStarterDaysAsync(
            target,
            async () => !await dbContext.StarterFollowMoves.AsNoTracking().AnyAsync(
                item => item.StarterFollowId == follow.Id && item.TemplateSessionId == sessionId,
                cancellationToken),
            cancellationToken);
    }

    public async Task<HouseSessionView?> GetMyHouseSessionAsync(Guid sessionId, CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return null;
        }

        var (client, today) = trainee.Value;
        var found = await LookUpHouseSessionAsync(client.Id, sessionId, cancellationToken);
        if (found is null)
        {
            return null;
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return new HouseSessionView(
                false, access.Reason.ToString(), null, null, null, null, null, null, null, null, null, [], null, false, false, null);
        }

        var row = found.Row;
        var exercises = await dbContext.ProgramTemplateExercises.AsNoTracking()
            .Include(item => item.Sets)
            .Where(item => item.TemplateSessionId == sessionId)
            .OrderBy(item => item.Position)
            .ThenBy(item => item.Id)
            .ToListAsync(cancellationToken);
        var moves = await HouseSessionMovesAsync(client.Id, today, exercises, cancellationToken);
        HouseSessionExerciseView[] views = [.. exercises.Select(moves)];

        // This follow's workout of the session, or the try's of the program, while it is in the record.
        var held = found.Follow is { } follow
            ? dbContext.WorkoutExecutions.AsNoTracking()
                .Where(item => item.StarterFollowId == follow.Id && item.SourceTemplateSessionId == sessionId)
            : found.Kind == CoachWorkoutKind.Try
                ? TryWorkouts(client.Id, row.TemplateId)
                : null;
        var workout = held is null ? null : await HeldWorkoutAsync(held, cancellationToken);
        var tried = found.Kind == CoachWorkoutKind.Try && await TriedAsync(client.Id, row.TemplateId, cancellationToken);

        // The code a start would answer now, in the start's order (CX11a2), so the page can say why before a tap.
        var refusal = !found.IsFollowed ? CoachWorkoutRule.NotFollowedCode
            : found.Follow is not null && workout?.Status == WorkoutExecutionStatus.Completed ? CoachWorkoutRule.SessionDoneCode
            : tried ? CoachWorkoutRule.TryUsedCode
            : null;
        refusal ??= (await OwnStartCheckAsync(client.Id, cancellationToken)).Refusal?.Code;
        refusal ??= views.Any(item => item.InUse) ? null : CoachWorkoutRule.EmptyCode;
        return new HouseSessionView(
            true,
            access.Reason.ToString(),
            found.Kind,
            row.Id,
            found.ListingId,
            row.ProgramName,
            row.WeekNumber,
            row.Name,
            row.Note,
            SessionGuide.Key,
            SessionGuide.Version,
            views,
            workout,
            tried,
            refusal is null,
            refusal);
    }

    /// <summary>
    /// How a house session's moves read before a start (TRN-038, CX11a3), the one helper the page before a session and a
    /// program's page (TRN-043, CX20a5) both call, so a move reads the same on both: the library's name now and whether
    /// it is in use (LIB-004), its demos that open now (MED-017), how to do it (TRN-012), last time before the house's
    /// today (TRN-029) and its guide (<see cref="SessionGuide"/>). Set-based: one query each for names, demos, words and
    /// last time, however many moves and sessions are asked; a move the library no longer holds in use reads its
    /// program's name, with no demo and no words.
    /// </summary>
    private async Task<Func<ProgramTemplateExercise, HouseSessionExerciseView>> HouseSessionMovesAsync(
        Guid clientProfileId,
        DateOnly today,
        IReadOnlyCollection<ProgramTemplateExercise> exercises,
        CancellationToken cancellationToken)
    {
        var ids = exercises.Select(item => item.ExerciseId).Distinct().ToArray();
        // The library's name now and whether it is in use (LIB-004); demos, words and last time as a workout of one's own
        // reads them (MED-017, TRN-012, TRN-029), last time before the house's today.
        var library = ids.Length == 0
            ? new Dictionary<Guid, (string Name, bool InUse)>()
            : (await dbContext.Exercises.AsNoTracking()
                    .Where(item => ids.Contains(item.Id))
                    .Select(item => new { item.Id, item.Name, item.IsArchived })
                    .TagWith(HouseSessionMovesTag)
                    .ToListAsync(cancellationToken))
                .ToDictionary(item => item.Id, item => (item.Name, InUse: !item.IsArchived));
        var demos = ids.Length == 0
            ? Array.Empty<PoolDemo>().ToLookup(item => item.ExerciseId)
            : await HousePool.DemosAsync(dbContext, ids, cancellationToken);
        var instructions = ids.Length == 0
            ? new Dictionary<Guid, string>()
            : await HousePool.InstructionsAsync(dbContext, ids, cancellationToken);
        var previous = ids.Length == 0
            ? new Dictionary<Guid, PreviousExercisePerformanceView>()
            : await LoadPreviousPerformancesAsync(clientProfileId, today, ids, cancellationToken);
        return exercise =>
        {
            var known = library.TryGetValue(exercise.ExerciseId, out var entry);
            return new HouseSessionExerciseView(
                exercise.ExerciseId,
                known ? entry.Name : exercise.ExerciseNameSnapshot,
                known && entry.InUse,
                [.. demos[exercise.ExerciseId].Select(demo => demo.MediaAssetId)],
                instructions.GetValueOrDefault(exercise.ExerciseId),
                previous.GetValueOrDefault(exercise.ExerciseId),
                SessionGuide.Of(exercise));
        };
    }

    /// <summary>The tag of the read of a house session's moves in the library (<see cref="HouseSessionMovesAsync"/>).</summary>
    internal const string HouseSessionMovesTag = "House sessions: the moves' names in the library";

    /// <summary>
    /// The trainee's tries of a program, whatever became of each (the coachless plan's R15): the rows
    /// <see cref="TriedAsync"/> counts, by the program and not its version, on the trainee's current profile alone.
    /// </summary>
    private IQueryable<WorkoutExecution> TryWorkouts(Guid clientProfileId, Guid templateId) =>
        dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.SourceTemplateId == templateId &&
                           item.SourceTemplateSessionId != null &&
                           item.StarterFollowId == null);

    /// <summary>
    /// Of these workouts, the newest that runs or is finished, as the page before a session and a program's page send it
    /// (CX11a3, CX20a5); null while none is in the record (one discarded or removed counts nothing here).
    /// </summary>
    private static Task<HouseSessionWorkoutView?> HeldWorkoutAsync(
        IQueryable<WorkoutExecution> held,
        CancellationToken cancellationToken) =>
        held
            .Where(item => item.Status == WorkoutExecutionStatus.InProgress ||
                           item.Status == WorkoutExecutionStatus.Completed)
            .OrderByDescending(item => item.StartedAtUtc)
            .Select(item => new HouseSessionWorkoutView(item.Id, item.Status, item.StartedOn))
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>
    /// The starter's read (CX11a3): with Training closed the reason alone; else the live follow and, set-based, its version's
    /// sessions with the exercises a start would take, its workouts, its paused weeks and its moved days, one tagged query
    /// each however many sessions are done.
    /// </summary>
    private async Task<StarterView> StarterReadAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var access = await GetTrainingAccessAsync(clientProfileId, cancellationToken);
        var reason = access.Reason.ToString();
        if (!access.IsAllowed)
        {
            return new StarterView(false, reason, today, null, [], null, 0, 0, false, null, []);
        }

        var live = await (
                from follow in dbContext.StarterFollows.AsNoTracking()
                join version in dbContext.ProgramTemplateVersions.AsNoTracking()
                    on new { follow.TenantId, Id = follow.TemplateVersionId } equals new { version.TenantId, version.Id }
                where follow.ClientProfileId == clientProfileId && follow.EndedAtUtc == null
                select new { Follow = follow, version.NameSnapshot })
            .TagWith(StarterFollowTag)
            .SingleOrDefaultAsync(cancellationToken);
        if (live is null)
        {
            return new StarterView(true, reason, today, null, [], null, 0, 0, false, null, []);
        }

        var (sessions, workouts, pausedWeeks, moves) = await StarterFactsAsync(live.Follow, cancellationToken);

        // One running or finished workout a session of a follow at most (UX_WorkoutExecutions_StarterSessionOnce).
        var bySession = workouts
            .GroupBy(item => item.SessionId)
            .ToDictionary(
                group => group.Key,
                group => group.OrderByDescending(item => item.Status == WorkoutExecutionStatus.Completed).First());
        StarterSessionView[] views =
        [
            .. sessions.Select(session =>
            {
                var workout = bySession.GetValueOrDefault(session.Id);
                var state = workout is null ? StarterSessionState.NotStarted
                    : workout.Status == WorkoutExecutionStatus.Completed ? StarterSessionState.Done
                    : StarterSessionState.InProgress;
                return new StarterSessionView(
                    session.Id,
                    session.WeekNumber,
                    session.Position,
                    session.Name,
                    session.DayOffset,
                    session.ExerciseCount,
                    state,
                    workout?.Id,
                    state == StarterSessionState.Done ? workout!.StartedOn : null,
                    moves.TryGetValue(session.Id, out var movedTo) ? movedTo : null);
            }),
        ];
        var done = views.Where(item => item.State == StarterSessionState.Done).ToArray();
        var finished = views.Length > 0 && done.Length == views.Length;
        return new StarterView(
            true,
            reason,
            today,
            FollowView(live.Follow, live.NameSnapshot),
            views,
            views.FirstOrDefault(item => item.State != StarterSessionState.Done)?.SessionId,
            done.Length,
            views.Length,
            finished,
            finished ? done.Max(item => item.DoneOn) : null,
            pausedWeeks);
    }

    /// <summary>
    /// What became of a follow, set-based, one tagged query each however many sessions are done: its version's sessions
    /// with the moves a start would take (by week, then place in the week), its workouts that run or are finished, its
    /// paused weeks (earliest first) and its moved days. The starter's read, the day read and the move's checks share it.
    /// </summary>
    private async Task<StarterFacts> StarterFactsAsync(StarterFollow follow, CancellationToken cancellationToken)
    {
        var followId = follow.Id;
        var versionId = follow.TemplateVersionId;
        var pool = HousePool.InUse(dbContext);
        var sessions = await (
                from session in dbContext.ProgramTemplateSessions.AsNoTracking()
                join week in dbContext.ProgramTemplateWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
                where week.TemplateVersionId == versionId
                orderby week.WeekNumber, session.Position
                select new StarterSessionFact(
                    session.Id,
                    week.WeekNumber,
                    session.Position,
                    session.Name,
                    session.DayOffset,
                    // The moves a start would take now: those in use in the house's library (LIB-004).
                    dbContext.ProgramTemplateExercises.Count(exercise =>
                        exercise.TemplateSessionId == session.Id && pool.Any(item => item.Id == exercise.ExerciseId))))
            .TagWith(StarterSessionsTag)
            .ToListAsync(cancellationToken);
        // A workout of this follow decides a session, as on Training (TRN-020): one discarded or removed counts nothing.
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.StarterFollowId == followId &&
                           item.SourceTemplateSessionId != null &&
                           (item.Status == WorkoutExecutionStatus.InProgress ||
                            item.Status == WorkoutExecutionStatus.Completed))
            .Select(item => new StarterWorkoutFact(item.Id, item.SourceTemplateSessionId!.Value, item.Status, item.StartedOn))
            .TagWith(StarterWorkoutsTag)
            .ToListAsync(cancellationToken);
        var pausedWeeks = await dbContext.StarterFollowPauses.AsNoTracking()
            .Where(item => item.StarterFollowId == followId)
            .OrderBy(item => item.WeekOf)
            .Select(item => item.WeekOf)
            .TagWith(StarterPausesTag)
            .ToListAsync(cancellationToken);
        var moves = await dbContext.StarterFollowMoves.AsNoTracking()
            .Where(item => item.StarterFollowId == followId)
            .Select(item => new { item.TemplateSessionId, item.MovedTo })
            .TagWith(StarterMovesTag)
            .ToDictionaryAsync(item => item.TemplateSessionId, item => item.MovedTo, cancellationToken);
        return new StarterFacts(sessions, workouts, pausedWeeks, moves);
    }

    /// <summary>
    /// `StarterWeek` 2.0's input (TRN-039) from a follow's facts, the house's day and week start and the trainee's chosen
    /// weekdays (Clients' answers, as plain values): a coach's workout finished counts as its session done on the day it
    /// was done (TRN-035).
    /// </summary>
    private static StarterWeekInput StarterWeekInputOf(
        StarterFollow follow,
        StarterFacts facts,
        DateOnly today,
        DayOfWeek weekStartsOn,
        IReadOnlyCollection<DayOfWeek> chosenDays) =>
        new(
            today,
            weekStartsOn,
            follow.StartsOn,
            chosenDays,
            [.. facts.Sessions.Select(session => new StarterWeekSession(session.Id, session.WeekNumber, session.DayOffset))],
            [
                .. facts.Workouts
                    .Where(workout => workout.Status == WorkoutExecutionStatus.Completed)
                    .Select(workout => new StarterWeekFinish(workout.SessionId, workout.StartedOn)),
            ],
            facts.PausedWeeks,
            facts.Moves);

    /// <summary>
    /// CX14a's two checks on a move that would change something (L84), after CX11a3's own refusals: the session is placed
    /// or still here this week (409 <c>starter_session_not_this_week</c>), and no other session stands on the new day, this
    /// week or the next (409 <c>starter_move_day</c>). Null lets the move through.
    /// </summary>
    private async Task<TrainingCommandResult?> StarterMoveDayRefusalAsync(
        StarterDayTarget target,
        Guid sessionId,
        DateOnly movedTo,
        DayOfWeek weekStartsOn,
        CancellationToken cancellationToken)
    {
        var facts = await StarterFactsAsync(target.Follow, cancellationToken);
        var input = StarterWeekInputOf(target.Follow, facts, target.Today, weekStartsOn, target.ChosenDays);
        return StarterWeek.MoveRefusal(input, sessionId, movedTo) switch
        {
            StarterMoveRefusal.NotThisWeek => Conflict(StarterDaysRule.NotThisWeekCode, StarterDaysRule.NotThisWeekMessage),
            StarterMoveRefusal.DayTaken => Conflict(StarterDaysRule.MoveDayCode, StarterDaysRule.MoveDayMessage),
            _ => null,
        };
    }

    /// <summary>
    /// The follow a change of its days names, in the order every such route answers: 404 for anyone but the house's own
    /// self-directed trainee and for another person's follow; 403 with Training closed; a released trainee refused; 409
    /// <c>starter_ended</c> for a follow that ended. The follow comes back tracked.
    /// </summary>
    private async Task<(StarterDayTarget? Target, TrainingCommandResult? Refusal)> StarterDayTargetAsync(
        Guid followId,
        CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return (null, NotFound());
        }

        var (client, today) = trainee.Value;
        var follow = await dbContext.StarterFollows
            .SingleOrDefaultAsync(item => item.Id == followId && item.ClientProfileId == client.Id, cancellationToken);
        if (follow is null)
        {
            return (null, NotFound());
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return (null, new TrainingCommandResult(TrainingCommandStatus.Forbidden));
        }

        await coachClientScope.EnsureNotReleasedAsync(client.Id, cancellationToken);
        return follow.IsLive
            ? (new StarterDayTarget(follow, client.Id, today, TraineeAnswersRule.FromBits(client.TrainingDays)), null)
            : (null, await StarterEndedConflictAsync(follow, cancellationToken));
    }

    /// <summary>
    /// Saves a change of the follow's days, the follow's version moving with it. On a race (a stale version, the same
    /// change sent twice at once, the follow stopped meanwhile) it reads again: what was asked standing answers 200, as a
    /// change that writes nothing does; an ended follow answers <c>starter_ended</c>; anything else
    /// <c>concurrency_conflict</c>.
    /// </summary>
    private async Task<TrainingCommandResult> SaveStarterDaysAsync(
        StarterDayTarget target,
        Func<Task<bool>> standsNow,
        CancellationToken cancellationToken)
    {
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception is DbUpdateConcurrencyException ||
                                                  IsUniqueViolation(exception) ||
                                                  exception.InnerException is PostgresException
                                                  {
                                                      ConstraintName: DatabaseConstraintNames.StarterFollowDayGuard,
                                                  })
        {
            dbContext.ChangeTracker.Clear();
            if (await standsNow())
            {
                return await StarterAnswerAsync(target, cancellationToken);
            }

            var now = await dbContext.StarterFollows.AsNoTracking()
                .SingleAsync(item => item.Id == target.Follow.Id, cancellationToken);
            return now.IsLive ? ConcurrencyConflict() : await StarterEndedConflictAsync(now, cancellationToken);
        }

        return await StarterAnswerAsync(target, cancellationToken);
    }

    private async Task<TrainingCommandResult> StarterAnswerAsync(
        StarterDayTarget target,
        CancellationToken cancellationToken) =>
        FollowedNow(await StarterReadAsync(target.ClientId, target.Today, cancellationToken));

    private async Task<TrainingCommandResult> StarterEndedConflictAsync(
        StarterFollow follow,
        CancellationToken cancellationToken) =>
        Conflict(
            StarterDaysRule.EndedCode,
            StarterDaysRule.EndedMessage(await FollowedProgramNameAsync(follow, cancellationToken)));

    /// <summary>A session of the follow's version, by its name and week; null for any other session.</summary>
    private Task<StarterSessionRow?> FollowedSessionAsync(
        StarterFollow follow,
        Guid sessionId,
        CancellationToken cancellationToken) =>
        (from session in dbContext.ProgramTemplateSessions.AsNoTracking()
         join week in dbContext.ProgramTemplateWeeks.AsNoTracking()
             on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
         where session.Id == sessionId && week.TemplateVersionId == follow.TemplateVersionId
         select new StarterSessionRow(session.Id, session.Name, week.WeekNumber))
        .SingleOrDefaultAsync(cancellationToken);

    /// <summary>Whether a workout of the follow started from the session runs or is finished.</summary>
    private Task<bool> StarterSessionBegunAsync(Guid followId, Guid sessionId, CancellationToken cancellationToken) =>
        dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
            item => item.StarterFollowId == followId &&
                    item.SourceTemplateSessionId == sessionId &&
                    (item.Status == WorkoutExecutionStatus.InProgress ||
                     item.Status == WorkoutExecutionStatus.Completed),
            cancellationToken);

    /// <summary>409 <c>starter_session_begun</c>, naming the session as the start's refusals do (its week past one).</summary>
    private async Task<TrainingCommandResult> StarterSessionBegunConflictAsync(
        StarterFollow follow,
        StarterSessionRow session,
        CancellationToken cancellationToken)
    {
        var severalWeeks = await dbContext.ProgramTemplateWeeks.AsNoTracking()
            .CountAsync(item => item.TemplateVersionId == follow.TemplateVersionId, cancellationToken) > 1;
        return Conflict(
            StarterDaysRule.SessionBegunCode,
            StarterDaysRule.SessionBegunMessage(
                CoachWorkoutRule.SessionLabel(session.Name, session.WeekNumber, severalWeeks)));
    }

    /// <param name="Follow">The live follow, tracked.</param>
    /// <param name="Today">The house's day.</param>
    /// <param name="ChosenDays">The trainee's chosen weekdays (their answers, CLI-032), which CX14a's move checks place by.</param>
    private sealed record StarterDayTarget(
        StarterFollow Follow,
        Guid ClientId,
        DateOnly Today,
        IReadOnlyList<DayOfWeek> ChosenDays);

    private sealed record StarterFacts(
        IReadOnlyList<StarterSessionFact> Sessions,
        IReadOnlyList<StarterWorkoutFact> Workouts,
        IReadOnlyList<DateOnly> PausedWeeks,
        IReadOnlyDictionary<Guid, DateOnly> Moves);

    /// <param name="ExerciseCount">The moves a start would take now: those in use in the house's library (LIB-004).</param>
    private sealed record StarterSessionFact(Guid Id, int WeekNumber, int Position, string Name, int DayOffset, int ExerciseCount);

    private sealed record StarterWorkoutFact(Guid Id, Guid SessionId, WorkoutExecutionStatus Status, DateOnly StartedOn);
}
