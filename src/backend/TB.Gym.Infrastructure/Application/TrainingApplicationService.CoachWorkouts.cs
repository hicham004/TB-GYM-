using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Coach's workouts (TRN-038, the trainee fix plan's CX11a2; D1 as the coachless plan's default 2, with its R13 and R15):
/// a current self-directed trainee of the house starts a workout of their own from a session of TB Gym's program, named
/// after it, its moves those of the session still in the library, each with the session's sets, empty. The session is a
/// session of the trainee's live follow of the starter (any week, done once a follow), or a try: Day A of an offered
/// program not marked Start here, once a program whatever became of it. Its guide (<see cref="SessionGuide"/> v1) is read
/// live from the immutable version on every read, so nothing prescribed is stored. No notice is raised (NOT-035), and
/// coaches' spaces never reach it: outside the house the start answers 404, and a trigger keeps the rows there.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the read of a coach's workout's session, its week and its program's name.</summary>
    internal const string CoachWorkoutSourceTag = "coach-workout-source";

    /// <summary>The tag of the read of a coach's workout's session's exercises and sets, its guide.</summary>
    internal const string CoachWorkoutGuideTag = "coach-workout-guide";

    /// <summary>
    /// A start from a house session, after the start's 404 and 403: the session found as one of the two kinds or refused,
    /// then the kind's own refusal, then the start's own checks in their order, then the workout, with its last refusal
    /// when none of the session's moves is in the library now.
    /// </summary>
    private async Task<TrainingCommandResult> StartFromHouseSessionAsync(
        ClientProfile client,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        // A client the house invited, like anyone else who is no self-directed trainee, finds nothing here.
        if (!client.IsSelfDirected)
        {
            return NotFound();
        }

        var (found, refusal) = await FindHouseSessionAsync(client.Id, sessionId, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        var session = found!;
        if (session.Follow is { } follow)
        {
            if (await StarterSessionDoneAsync(follow.Id, sessionId, cancellationToken))
            {
                return await StarterSessionDoneConflictAsync(follow, sessionId, cancellationToken);
            }
        }
        else if (await TriedAsync(client.Id, session.Row.TemplateId, cancellationToken))
        {
            return TryUsedConflict(session.Row);
        }

        var (ownRefusal, now, houseZone) = await OwnStartCheckAsync(client.Id, cancellationToken);
        if (ownRefusal is not null)
        {
            return ownRefusal;
        }

        var template = await dbContext.ProgramTemplateSessions.AsNoTracking()
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .SingleAsync(item => item.Id == sessionId, cancellationToken);
        var exerciseIds = template.Exercises.Select(item => item.ExerciseId).Distinct().ToArray();
        // The session's moves still in use in the house's library, by the name each has there now (LIB-004).
        var inUse = await HousePool.InUse(dbContext)
            .Where(item => exerciseIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var execution = WorkoutExecution.StartFromHouseSession(
            tenantContext.TenantId,
            client.Id,
            houseZone,
            now,
            session.Row.TemplateId,
            template,
            session.Follow?.Id,
            inUse);
        if (execution.Exercises.Count == 0)
        {
            return Conflict(CoachWorkoutRule.EmptyCode, CoachWorkoutRule.EmptyMessage(session.Row.Name.Trim()));
        }

        dbContext.WorkoutExecutions.Add(execution);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Another start won first: answered by the index it hit.
            dbContext.ChangeTracker.Clear();
            return (exception.InnerException as PostgresException)?.ConstraintName switch
            {
                DatabaseConstraintNames.OneStarterSessionWorkout when session.Follow is { } held =>
                    await StarterSessionDoneConflictAsync(held, sessionId, cancellationToken),
                DatabaseConstraintNames.OneTryPerProgram => TryUsedConflict(session.Row),
                _ => OwnWorkoutInProgress(),
            };
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
                                                  {
                                                      ConstraintName: DatabaseConstraintNames.WorkoutHouseSourceGuard,
                                                  })
        {
            // The guard refused at the insert: the follow was stopped meanwhile, so its session is no longer theirs.
            dbContext.ChangeTracker.Clear();
            return session.Follow is not null
                ? Conflict(CoachWorkoutRule.NotFollowedCode, CoachWorkoutRule.NotFollowedMessage(session.Row.ProgramName))
                : NotFound();
        }

        return SuccessOwn(await ReadOwnWorkoutAsync(execution, cancellationToken));
    }

    /// <summary>
    /// The session as one of the two kinds, or the refusal: a session of the trainee's live follow's version, any week (a
    /// follow of a withdrawn starter included, as a started program keeps its own); else Day A of the latest published
    /// version of an offered program, not archived and not marked Start here (a try); else, a session of that latest
    /// version of an offered start-here program, 409 <c>starter_not_followed</c>; anything else 404.
    /// </summary>
    private async Task<(HouseSessionFound? Found, TrainingCommandResult? Refusal)> FindHouseSessionAsync(
        Guid clientProfileId,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var found = await LookUpHouseSessionAsync(clientProfileId, sessionId, cancellationToken);
        if (found is null)
        {
            return (null, NotFound());
        }

        // A start-here program is followed from its card, never tried; Start goes by the stored mark (CX11a1).
        return found.IsFollowed
            ? (found, null)
            : (null, Conflict(CoachWorkoutRule.NotFollowedCode, CoachWorkoutRule.NotFollowedMessage(found.Row.ProgramName)));
    }

    /// <summary>
    /// The session as one of the two kinds, as <see cref="FindHouseSessionAsync"/> finds it, or null for a session of
    /// neither (404). A session of the latest published version of an offered start-here program the trainee does not
    /// follow comes back too, as a starter's not followed, so the page before a session can read it (CX11a3); a start
    /// refuses it.
    /// </summary>
    private async Task<HouseSessionFound?> LookUpHouseSessionAsync(
        Guid clientProfileId,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var row = await (
                from session in dbContext.ProgramTemplateSessions.AsNoTracking()
                join week in dbContext.ProgramTemplateWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
                join version in dbContext.ProgramTemplateVersions.AsNoTracking()
                    on new { week.TenantId, Id = week.TemplateVersionId } equals new { version.TenantId, version.Id }
                where session.Id == sessionId && version.IsPublished
                select new HouseSessionRow(
                    session.Id,
                    session.Name,
                    session.Position,
                    week.Id,
                    week.WeekNumber,
                    version.Id,
                    version.TemplateId,
                    version.NameSnapshot,
                    session.CoachNotes))
            .SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var follow = await dbContext.StarterFollows.AsNoTracking()
            .SingleOrDefaultAsync(
                item => item.ClientProfileId == clientProfileId && item.EndedAtUtc == null,
                cancellationToken);
        if (follow is not null && follow.TemplateVersionId == row.VersionId)
        {
            return new HouseSessionFound(CoachWorkoutKind.Starter, row, follow, follow.ListingId);
        }

        var listing = await dbContext.HouseProgramListings.AsNoTracking()
            .SingleOrDefaultAsync(item => item.TemplateId == row.TemplateId && item.IsOffered, cancellationToken);
        var latest = listing is null ||
                     await dbContext.ProgramTemplates.AsNoTracking()
                         .AnyAsync(item => item.Id == row.TemplateId && item.IsArchived, cancellationToken)
            ? null
            : await dbContext.ProgramTemplateVersions.AsNoTracking()
                .Where(item => item.TemplateId == row.TemplateId && item.IsPublished)
                .OrderByDescending(item => item.VersionNumber)
                .Select(item => (Guid?)item.Id)
                .FirstOrDefaultAsync(cancellationToken);
        if (listing is null || latest != row.VersionId)
        {
            return null;
        }

        // A start-here program is followed from its card, never tried: any of its sessions, not followed.
        if (listing.StartsHere)
        {
            return new HouseSessionFound(CoachWorkoutKind.Starter, row, null, listing.Id, IsFollowed: false);
        }

        var firstOfWeekOne = row.WeekNumber == 1 &&
                             row.Position == await dbContext.ProgramTemplateSessions.AsNoTracking()
                                 .Where(item => item.TemplateWeekId == row.WeekId)
                                 .MinAsync(item => item.Position, cancellationToken);
        return firstOfWeekOne ? new HouseSessionFound(CoachWorkoutKind.Try, row, null, listing.Id) : null;
    }

    /// <summary>Whether the follow holds a finished workout of the session; one discarded or removed counts nothing.</summary>
    private Task<bool> StarterSessionDoneAsync(Guid followId, Guid sessionId, CancellationToken cancellationToken) =>
        dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
            item => item.StarterFollowId == followId &&
                    item.SourceTemplateSessionId == sessionId &&
                    item.Status == WorkoutExecutionStatus.Completed,
            cancellationToken);

    /// <summary>Whether the trainee holds a try of the program, whatever became of it (the coachless plan's R15).</summary>
    private Task<bool> TriedAsync(Guid clientProfileId, Guid templateId, CancellationToken cancellationToken) =>
        dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
            item => item.ClientProfileId == clientProfileId &&
                    item.SourceTemplateId == templateId &&
                    item.SourceTemplateSessionId != null &&
                    item.StarterFollowId == null,
            cancellationToken);

    /// <summary>
    /// 409 <c>starter_session_done</c>, naming the session and the next one not done (by week, then place in the week),
    /// or saying every session is done.
    /// </summary>
    private async Task<TrainingCommandResult> StarterSessionDoneConflictAsync(
        StarterFollow follow,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var (sessions, done) = await StarterSessionsAsync(follow, cancellationToken);
        var severalWeeks = sessions.Select(item => item.WeekNumber).Distinct().Count() > 1;
        var asked = sessions.Single(item => item.Id == sessionId);
        var next = sessions.FirstOrDefault(item => item.Id != sessionId && !done.Contains(item.Id));
        var program = await dbContext.ProgramTemplateVersions.AsNoTracking()
            .Where(item => item.Id == follow.TemplateVersionId)
            .Select(item => item.NameSnapshot)
            .SingleAsync(cancellationToken);
        return Conflict(
            CoachWorkoutRule.SessionDoneCode,
            CoachWorkoutRule.SessionDoneMessage(
                CoachWorkoutRule.SessionLabel(asked.Name, asked.WeekNumber, severalWeeks),
                next is null ? null : CoachWorkoutRule.SessionLabel(next.Name, next.WeekNumber, severalWeeks),
                program));
    }

    /// <summary>
    /// Whether every session of the follow's version is done in it (CX11a2's following again): each holds a finished
    /// workout of this follow.
    /// </summary>
    private async Task<bool> EveryStarterSessionDoneAsync(StarterFollow follow, CancellationToken cancellationToken)
    {
        var (sessions, done) = await StarterSessionsAsync(follow, cancellationToken);
        return sessions.All(item => done.Contains(item.Id));
    }

    /// <summary>The sessions of the follow's version in their order (week, then place), and those it holds finished.</summary>
    private async Task<(IReadOnlyList<StarterSessionRow> Sessions, IReadOnlySet<Guid> Done)> StarterSessionsAsync(
        StarterFollow follow,
        CancellationToken cancellationToken)
    {
        var sessions = await (
                from session in dbContext.ProgramTemplateSessions.AsNoTracking()
                join week in dbContext.ProgramTemplateWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
                where week.TemplateVersionId == follow.TemplateVersionId
                orderby week.WeekNumber, session.Position
                select new StarterSessionRow(session.Id, session.Name, week.WeekNumber))
            .ToListAsync(cancellationToken);
        var done = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.StarterFollowId == follow.Id && item.Status == WorkoutExecutionStatus.Completed)
            .Select(item => item.SourceTemplateSessionId!.Value)
            .Distinct()
            .ToListAsync(cancellationToken);
        return (sessions, done.ToHashSet());
    }

    /// <summary>409 <c>try_day_used</c>: the whole program comes with Pro, named from the server's one source.</summary>
    private static TrainingCommandResult TryUsedConflict(HouseSessionRow row) =>
        Conflict(
            CoachWorkoutRule.TryUsedCode,
            CoachWorkoutRule.TryUsedMessage(row.Name.Trim(), row.ProgramName, HouseTierNames.Pro));

    /// <summary>
    /// A coach's workout's source and its exercises' guides (<see cref="SessionGuide"/> v1), read live from the immutable
    /// version: two tagged queries, however many exercises it holds.
    /// </summary>
    private async Task<(CoachWorkoutSourceView? Source, Dictionary<Guid, SessionGuideExerciseView> Guides)> ReadCoachWorkoutGuideAsync(
        WorkoutExecution execution,
        CancellationToken cancellationToken)
    {
        var sessionId = execution.SourceTemplateSessionId!.Value;
        var head = await (
                from session in dbContext.ProgramTemplateSessions.AsNoTracking()
                join week in dbContext.ProgramTemplateWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
                join version in dbContext.ProgramTemplateVersions.AsNoTracking()
                    on new { week.TenantId, Id = week.TemplateVersionId } equals new { version.TenantId, version.Id }
                where session.Id == sessionId
                select new { session.Name, session.CoachNotes, week.WeekNumber, version.NameSnapshot })
            .TagWith(CoachWorkoutSourceTag)
            .SingleAsync(cancellationToken);
        var exercises = await dbContext.ProgramTemplateExercises.AsNoTracking()
            .Include(item => item.Sets)
            .Where(item => item.TemplateSessionId == sessionId)
            .TagWith(CoachWorkoutGuideTag)
            .ToListAsync(cancellationToken);
        return (
            new CoachWorkoutSourceView(
                execution.StarterFollowId is null ? CoachWorkoutKind.Try : CoachWorkoutKind.Starter,
                sessionId,
                head.Name,
                head.CoachNotes,
                head.NameSnapshot,
                head.WeekNumber,
                execution.StarterFollowId,
                SessionGuide.Key,
                SessionGuide.Version),
            exercises.ToDictionary(item => item.Id, SessionGuide.Of));
    }

    private sealed record HouseSessionRow(
        Guid Id,
        string Name,
        int Position,
        Guid WeekId,
        int WeekNumber,
        Guid VersionId,
        Guid TemplateId,
        string ProgramName,
        string? Note);

    /// <param name="ListingId">The follow's listing, or the offered program's.</param>
    /// <param name="IsFollowed">False for a session of an offered start-here program the trainee does not follow.</param>
    private sealed record HouseSessionFound(
        CoachWorkoutKind Kind,
        HouseSessionRow Row,
        StarterFollow? Follow,
        Guid ListingId,
        bool IsFollowed = true);

    private sealed record StarterSessionRow(Guid Id, string Name, int WeekNumber);
}
