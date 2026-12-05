using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The starter on its follower's day (TRN-039, `StarterWeek` 2.0, the trainee fix plan's CX14a; the coachless review's
/// L35): composed here from Training's follow (CX11a3's facts), Clients' chosen weekdays and the listing's minutes, so the
/// modules still reference only the SharedKernel. Only a current self-directed trainee of the house who follows the
/// starter, whom no program block covers today (L85), reads it; a coach's client asks the database nothing more. Nothing
/// here logs.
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
    /// The followed starter on <paramref name="today"/>, or null: for anyone but the house's own self-directed trainee
    /// (no query for a coach's client), with no live follow, while a program block covers today and its plan still
    /// grants, and from the day after the last session was finished.
    /// </summary>
    private async Task<ClientStarterDayView?> ReadStarterDayAsync(
        ClientProfile client,
        DateOnly today,
        CancellationToken cancellationToken)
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

        var live = await (
                from follow in dbContext.StarterFollows.AsNoTracking()
                join version in dbContext.ProgramTemplateVersions.AsNoTracking()
                    on new { follow.TenantId, Id = follow.TemplateVersionId } equals new { version.TenantId, version.Id }
                join listing in dbContext.HouseProgramListings.AsNoTracking()
                    on new { follow.TenantId, Id = follow.ListingId } equals new { listing.TenantId, listing.Id } into listings
                from listing in listings.DefaultIfEmpty()
                where follow.ClientProfileId == client.Id && follow.EndedAtUtc == null
                select new { Follow = follow, version.NameSnapshot, Minutes = listing == null ? null : listing.MinutesPerSession })
            .TagWith(StarterDayFollowTag)
            .SingleOrDefaultAsync(cancellationToken);
        if (live is null || await ProgramCoversTodayAsync(client.Id, today, cancellationToken))
        {
            return null;
        }

        var facts = await StarterFactsAsync(live.Follow, cancellationToken);
        if (facts.Sessions.Count == 0)
        {
            return null;
        }

        var reading = StarterWeek.Read(StarterWeekInputOf(
            live.Follow,
            facts,
            today,
            calendar.WeekStartsOn,
            TraineeAnswersRule.FromBits(client.TrainingDays)));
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
                await StarterDueExercisesAsync(client.Id, dueDay.SessionId, today, cancellationToken),
                reading.MoveTo);
        }

        return new ClientStarterDayView(
            live.NameSnapshot,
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
    /// Whether a program block of the trainee covers today, neither completed nor cancelled (as Today's coverage reads a
    /// block), whose plan still grants it (a house program shut by its plan has nothing to do, TRN-034): a running program
    /// comes first (L85).
    /// </summary>
    private async Task<bool> ProgramCoversTodayAsync(Guid clientProfileId, DateOnly today, CancellationToken cancellationToken)
    {
        var covering = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.Status != MesocycleStatus.Completed &&
                           item.Status != MesocycleStatus.Cancelled &&
                           item.StartDate <= today &&
                           item.EndDateExclusive > today)
            .Select(item => item.Id)
            .TagWith(StarterDayProgramTag)
            .ToArrayAsync(cancellationToken);
        if (covering.Length == 0)
        {
            return false;
        }

        var closed = await HouseProgramsClosedAsync(covering, cancellationToken);
        return covering.Any(id => !closed.Contains(id));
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
