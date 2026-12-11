using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The starter on its follower's day (TRN-039, `StarterWeek` 2.0, the trainee fix plan's CX14a; the coachless review's
/// L35): composed here from Training's follow (CX11a3's facts), Clients' chosen weekdays and the listing's minutes, so the
/// modules still reference only the SharedKernel. Only a current self-directed trainee of the house who follows the
/// starter, whom no program block covers today (L85), reads it; a coach's client asks the database nothing more. Nothing
/// here logs. CX14a2's week, upcoming and finish reads take the same trainee's day (<see cref="TraineeTodayAsync"/>).
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the day read's look-up of the live follow, its program's name and its listing's minutes.</summary>
    internal const string StarterDayFollowTag = "starter-day-follow";

    /// <summary>The tag of the day read's look-up of a program block covering today.</summary>
    internal const string StarterDayProgramTag = "starter-day-program";

    /// <summary>The tag of the day read's read of the due session's exercises with their sets.</summary>
    internal const string StarterDayExercisesTag = "starter-day-exercises";

    /// <summary>The tag of the day read's read of the library's names of the due session's exercises.</summary>
    internal const string StarterDayNamesTag = "starter-day-names";

    /// <summary>
    /// The house's own self-directed trainee's day, or null for anyone else (no query for a coach's client): their live
    /// follow of the starter, a program block covering today whose plan still grants (L85: it comes first), and, when no
    /// program covers today, the starter as `StarterWeek` 2.0 reads it. The day, week and finish reads share it.
    /// </summary>
    private async Task<TraineeToday?> TraineeTodayAsync(ClientProfile client, CancellationToken cancellationToken)
    {
        if (!client.IsSelfDirected)
        {
            return null;
        }

        var calendar = await CalendarAsync(cancellationToken);
        if (!calendar.IsHouse)
        {
            return null;
        }

        var live = await LiveStarterFollowAsync(client.Id, cancellationToken);
        var (program, finished) = await ProgramCoveringTodayAsync(client.Id, calendar.Today, cancellationToken);
        var starter = live is null || program is not null
            ? null
            : await StarterTodayAsync(live, client, calendar.Today, calendar.WeekStartsOn, cancellationToken);
        return new TraineeToday(program, starter, finished);
    }

    /// <summary>
    /// The trainee's live follow of the starter, its program's name and its listing's minutes and place (the offer after the
    /// starter reads the place, CX21a); null with none.
    /// </summary>
    private Task<LiveStarterFollow?> LiveStarterFollowAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        (from follow in dbContext.StarterFollows.AsNoTracking()
         join version in dbContext.ProgramTemplateVersions.AsNoTracking()
             on new { follow.TenantId, Id = follow.TemplateVersionId } equals new { version.TenantId, version.Id }
         join listing in dbContext.HouseProgramListings.AsNoTracking()
             on new { follow.TenantId, Id = follow.ListingId } equals new { listing.TenantId, listing.Id } into listings
         from listing in listings.DefaultIfEmpty()
         where follow.ClientProfileId == clientProfileId && follow.EndedAtUtc == null
         select new LiveStarterFollow(
             follow,
             version.NameSnapshot,
             listing == null ? null : listing.MinutesPerSession,
             listing == null ? null : listing.Place))
        .TagWith(StarterDayFollowTag)
        .SingleOrDefaultAsync(cancellationToken);

    /// <summary>The live follow on <paramref name="today"/> as `StarterWeek` 2.0 reads it; null when its version holds no session.</summary>
    private async Task<StarterToday?> StarterTodayAsync(
        LiveStarterFollow live,
        ClientProfile client,
        DateOnly today,
        DayOfWeek weekStartsOn,
        CancellationToken cancellationToken)
    {
        var facts = await StarterFactsAsync(live.Follow, cancellationToken);
        if (facts.Sessions.Count == 0)
        {
            return null;
        }

        var input = StarterWeekInputOf(live.Follow, facts, today, weekStartsOn, TraineeAnswersRule.FromBits(client.TrainingDays));
        return new StarterToday(live, facts, input, StarterWeek.Read(input));
    }

    /// <summary>
    /// The followed starter on <paramref name="today"/> as Today shows it, or null from the day after its last session was
    /// finished.
    /// </summary>
    private async Task<ClientStarterDayView?> StarterDayViewAsync(
        StarterToday starter,
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var (live, facts, _, reading) = starter;
        if (reading.Finished && reading.FinishedOn < today)
        {
            return null;
        }

        var sessions = facts.Sessions.ToDictionary(item => item.Id);
        ClientStarterSessionView? Session(StarterWeekDay? day) =>
            day is null
                ? null
                : new ClientStarterSessionView(
                    day.SessionId,
                    day.Letter,
                    sessions[day.SessionId].Name,
                    day.Week,
                    day.Day,
                    sessions[day.SessionId].ExerciseCount);

        ClientStarterDueView? due = null;
        if (reading.Due is { } dueDay)
        {
            var row = sessions[dueDay.SessionId];
            due = new ClientStarterDueView(
                dueDay.SessionId,
                dueDay.Letter,
                row.Name,
                dueDay.Week,
                dueDay.Day,
                row.ExerciseCount,
                dueDay.StillHere,
                await StarterDueExercisesAsync(clientProfileId, dueDay.SessionId, today, cancellationToken),
                reading.MoveTo);
        }

        return new ClientStarterDayView(
            live.Name,
            live.Follow.Id,
            live.Follow.Version,
            reading.WeekOf,
            StarterWeek.Key,
            StarterWeek.Version,
            reading.ProgramWeek ?? reading.WeekCount,
            reading.WeekCount,
            reading.WeekSessionCount,
            reading.WeekDoneCount,
            reading.DoneCount,
            reading.SessionCount,
            live.Follow.StartsOn,
            reading.Paused,
            reading.NewWeek,
            live.Minutes,
            due,
            Session(reading.DoneToday),
            reading.WeekDoneToday,
            Session(reading.Next),
            reading.FirstDoneOn,
            reading.Finished);
    }

    /// <summary>
    /// The program blocks of the trainee covering today whose plan still grants them (a house program shut by its plan has
    /// nothing to do, TRN-034), a primary one first: the running one, neither completed nor cancelled (as Today's coverage
    /// reads a block; it comes first, L85), and one completed before its last day (every session done), whose week the bar
    /// keeps.
    /// </summary>
    private async Task<(CoveringProgram? Running, CoveringProgram? Finished)> ProgramCoveringTodayAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var covering = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.Status != MesocycleStatus.Cancelled &&
                           item.StartDate <= today &&
                           item.EndDateExclusive > today)
            .OrderBy(item => item.Kind == MesocycleKind.Primary ? 0 : 1)
            .ThenBy(item => item.StartDate)
            .ThenBy(item => item.Id)
            .Select(item => new CoveringProgram(item.Id, item.Name, item.StartDate, item.EndDateExclusive,
                item.Status == MesocycleStatus.Completed))
            .TagWith(StarterDayProgramTag)
            .ToArrayAsync(cancellationToken);
        if (covering.Length == 0)
        {
            return (null, null);
        }

        var closed = await HouseProgramsClosedAsync([.. covering.Select(item => item.Id)], cancellationToken);
        CoveringProgram[] open = [.. covering.Where(item => !closed.Contains(item.Id))];
        return (open.FirstOrDefault(item => !item.Completed), open.FirstOrDefault(item => item.Completed));
    }

    /// <summary>
    /// The due session's moves a start would take (those in use in the house's library, LIB-004), in order, each with the
    /// library's name, its guide (`SessionGuide` v1) and its last time before today (TRN-029).
    /// </summary>
    private async Task<IReadOnlyList<ClientStarterExerciseView>> StarterDueExercisesAsync(
        Guid clientProfileId,
        Guid sessionId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var pool = HousePool.InUse(dbContext);
        var exercises = await dbContext.ProgramTemplateExercises.AsNoTracking()
            .Include(item => item.Sets)
            .Where(item => item.TemplateSessionId == sessionId && pool.Any(exercise => exercise.Id == item.ExerciseId))
            .OrderBy(item => item.Position)
            .ThenBy(item => item.Id)
            .TagWith(StarterDayExercisesTag)
            .ToListAsync(cancellationToken);
        if (exercises.Count == 0)
        {
            return [];
        }

        var ids = exercises.Select(item => item.ExerciseId).Distinct().ToArray();
        var names = await dbContext.Exercises.AsNoTracking()
            .Where(item => ids.Contains(item.Id))
            .Select(item => new { item.Id, item.Name })
            .TagWith(StarterDayNamesTag)
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var lastTimes = await LoadPreviousPerformancesAsync(clientProfileId, today, ids, cancellationToken);
        return
        [
            .. exercises.Select(exercise => new ClientStarterExerciseView(
                exercise.ExerciseId,
                names.GetValueOrDefault(exercise.ExerciseId, exercise.ExerciseNameSnapshot),
                SessionGuide.Of(exercise),
                lastTimes.GetValueOrDefault(exercise.ExerciseId))),
        ];
    }
}
