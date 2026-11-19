using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>The client's Training page (R2.5b): one program with its weeks, and finished workouts.</summary>
internal sealed partial class TrainingApplicationService
{
    private const int HistoryPageSize = 10;

    public async Task<ClientTrainingProgramView> GetMyProgramAsync(CancellationToken cancellationToken)
    {
        var today = await GetTenantTodayAsync(cancellationToken);
        var client = await FindSelfClientAsync(cancellationToken);
        if (client is null)
        {
            return new(false, FeatureAccessReason.MembershipInactive.ToString(), today,
                null, null, ClientSessionStatePolicy.Key, ClientSessionStatePolicy.Version, null);
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);

        // The same open blocks as Today's coverage: primary blocks cannot overlap (TRN-011), so the
        // first few by start answer both "covering today" and "next".
        var blocks = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == client.Id && item.EndDateExclusive > today &&
                item.Status != MesocycleStatus.Cancelled && item.Status != MesocycleStatus.Completed)
            .OrderBy(item => item.StartDate).ThenBy(item => item.Id)
            .Take(8)
            .Select(item => new ProgramBlockRow(item.Id, item.Name, item.Kind, item.StartDate,
                item.EndDateExclusive, item.TimeZoneId, item.RevealAllWeeks))
            .ToListAsync(cancellationToken);
        var shownEarly = await ProgramsShownEarlyAsync(client.Id, access, today,
            blocks.Select(item => (item.Id, item.RevealAllWeeks, item.StartDate, item.EndDateExclusive)),
            cancellationToken);
        var open = blocks.Select(item => item with
        {
            RevealAllWeeks = RevealCounts(item.Id, item.RevealAllWeeks, item.StartDate, today, shownEarly),
        }).ToArray();
        var early = open.Where(item => shownEarly.Contains(item.Id)).ToArray();
        var current = open.Where(item => item.StartDate <= today)
            .OrderBy(item => item.Kind == MesocycleKind.Primary ? 0 : 1)
            .FirstOrDefault();
        var next = open.FirstOrDefault(item => item.StartDate > today);

        // With training closed today only a program shown early is read (TRN-023).
        var described = !access.IsAllowed
            ? early.FirstOrDefault()
            : current ?? next ?? await FinishedProgramsShownTo(client.Id, today)
                .OrderByDescending(item => item.StartDate).ThenByDescending(item => item.Id)
                .Select(item => new ProgramBlockRow(item.Id, item.Name, item.Kind, item.StartDate,
                    item.EndDateExclusive, item.TimeZoneId, item.RevealAllWeeks))
                .FirstOrDefaultAsync(cancellationToken);
        var program = described is null
            ? null
            : await ReadProgramAsync(described, described == current ? ClientProgramPhase.Current
                : described.StartDate > today ? ClientProgramPhase.Upcoming : ClientProgramPhase.Finished,
                today,
                // A self-directed trainee starts a session of the current week before its day (TRN-020, TRN-034),
                // while the program's own plan grants.
                client.IsSelfDirected && described == current &&
                    !(await HouseProgramsClosedAsync([described.Id], cancellationToken)).Contains(described.Id),
                cancellationToken);
        var nextShown = early.FirstOrDefault(item => item != described);
        return new(access.IsAllowed, access.Reason.ToString(), today, program,
            access.IsAllowed ? next?.StartDate : described?.StartDate,
            ClientSessionStatePolicy.Key, ClientSessionStatePolicy.Version,
            nextShown is null
                ? null
                : await ReadProgramAsync(nextShown, ClientProgramPhase.Upcoming, today, false, cancellationToken));
    }

    /// <summary>
    /// Which of these programs the client reads before their first day (TRN-023): those still to begin
    /// that the coach shows now and a paid plan covers. Asks about nothing else, so a client with no
    /// such program costs no read.
    /// </summary>
    private async Task<IReadOnlySet<Guid>> ProgramsShownEarlyAsync(
        Guid clientProfileId,
        FeatureAccessDecision access,
        DateOnly today,
        IEnumerable<(Guid Id, bool RevealAllWeeks, DateOnly StartDate, DateOnly EndDateExclusive)> blocks,
        CancellationToken cancellationToken)
    {
        var shown = new HashSet<Guid>();
        foreach (var block in blocks.Where(item => item.RevealAllWeeks && item.StartDate > today).Distinct())
        {
            var onFirstDay = await featureAccessService.EvaluateOnDayAsync(
                tenantContext.TenantId,
                clientProfileId,
                CoachingFeature.Training,
                block.StartDate,
                cancellationToken);
            if (ProgramShownEarlyPolicy.Opens(access, today, onFirstDay, block.EndDateExclusive))
            {
                shown.Add(block.Id);
            }
        }

        return shown;
    }

    /// <summary>
    /// Whether the coach's Now counts today: always once a program has begun, and before that only while
    /// it is shown early, so a plan waiting for payment shows nothing (TRN-006, TRN-023).
    /// </summary>
    private static bool RevealCounts(
        Guid blockId,
        bool revealAllWeeks,
        DateOnly startDate,
        DateOnly today,
        IReadOnlySet<Guid> shownEarly) =>
        revealAllWeeks && (startDate <= today || shownEarly.Contains(blockId));

    /// <summary><see cref="RevealCounts"/> for the one program a command or a coach's page holds.</summary>
    private async Task<bool> RevealCountsAsync(TrainingMesocycle mesocycle, CancellationToken cancellationToken)
    {
        if (!mesocycle.RevealAllWeeks)
        {
            return false;
        }

        var today = await GetTenantTodayAsync(cancellationToken);
        if (mesocycle.StartDate <= today)
        {
            return true;
        }

        if (mesocycle.Status is MesocycleStatus.Cancelled or MesocycleStatus.Completed)
        {
            return false;
        }

        var shownEarly = await ProgramsShownEarlyAsync(
            mesocycle.ClientProfileId,
            await GetTrainingAccessAsync(mesocycle.ClientProfileId, cancellationToken),
            today,
            [(mesocycle.Id, mesocycle.RevealAllWeeks, mesocycle.StartDate, mesocycle.EndDateExclusive)],
            cancellationToken);
        return shownEarly.Contains(mesocycle.Id);
    }

    /// <summary>
    /// How many blocks a coach's timeline reads at once, newest first. Earlier ones are kept; a client
    /// who has had more than this many has history beyond the screen.
    /// </summary>
    private const int CoachProgramBlockLimit = 24;

    /// <summary>
    /// The coach's counterpart of the client's program read (R3.4a, TRN-022): the same session states,
    /// for every block, and every week including those the coach has not shared. Like every coach read
    /// of a client's training it follows the plan (TRN-023): open before a booked plan begins, while a
    /// lapsed, paused or blocked client answers with the reason and no blocks.
    /// </summary>
    public async Task<CoachClientProgramView?> GetClientProgramAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        if (!await dbContext.ClientProfiles.AsNoTracking()
                .AnyAsync(item => item.Id == clientProfileId, cancellationToken))
        {
            return null;
        }

        var today = await GetTenantTodayAsync(cancellationToken);
        var access = await GetCoachTrainingAccessAsync(clientProfileId, cancellationToken);
        if (!access.IsAllowed)
        {
            return new(false, access.Reason.ToString(), today, [],
                ClientSessionStatePolicy.Key, ClientSessionStatePolicy.Version, null);
        }

        var blocks = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId)
            .OrderByDescending(item => item.StartDate).ThenByDescending(item => item.Id)
            .Take(CoachProgramBlockLimit)
            .ToListAsync(cancellationToken);
        var shownEarly = await ProgramsShownEarlyAsync(clientProfileId, access, today,
            blocks.Where(item => item.Status is not (MesocycleStatus.Cancelled or MesocycleStatus.Completed))
                .Select(item => (item.Id, item.RevealAllWeeks, item.StartDate, item.EndDateExclusive)),
            cancellationToken);
        var blockIds = blocks.Select(item => item.Id).ToArray();
        var weeks = await dbContext.MesocycleWeeks.AsNoTracking()
            .Where(item => blockIds.Contains(item.MesocycleId))
            .OrderBy(item => item.WeekNumber)
            .Select(item => new { item.Id, item.MesocycleId, item.WeekNumber, item.Label, item.StartsOn, item.IsPublished })
            .ToListAsync(cancellationToken);
        var weekIds = weeks.Select(item => item.Id).ToArray();
        var sessions = await dbContext.TrainingSessions.AsNoTracking()
            .Where(item => weekIds.Contains(item.MesocycleWeekId))
            .OrderBy(item => item.ScheduledDate).ThenBy(item => item.Position).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id,
                item.MesocycleWeekId,
                item.Name,
                item.ScheduledDate,
                ExerciseCount = item.Exercises.Count(),
                SetCount = item.Exercises.SelectMany(exercise => exercise.Sets).Count(),
            })
            .ToListAsync(cancellationToken);
        var sessionIds = sessions.Select(item => (Guid?)item.Id).ToArray();
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => sessionIds.Contains(item.TrainingSessionId))
            .Select(item => new { TrainingSessionId = item.TrainingSessionId!.Value, item.Id, item.Status, item.StartedOn })
            .ToDictionaryAsync(item => item.TrainingSessionId, cancellationToken);
        // Each block's history in one read, so a cancel reason is seen again on the Training tab (LOST-6).
        var lifecycle = (await dbContext.MesocycleLifecycleEvents.AsNoTracking()
                .Where(item => blockIds.Contains(item.MesocycleId))
                .OrderBy(item => item.OccurredAtUtc).ThenBy(item => item.Id)
                .Select(item => new
                {
                    item.MesocycleId,
                    View = new MesocycleLifecycleEventView(
                        item.Id,
                        item.EventType,
                        item.FromStatus,
                        item.ToStatus,
                        item.Reason,
                        item.OccurredAtUtc,
                        item.CreatedByUserId),
                })
                .ToListAsync(cancellationToken))
            .ToLookup(item => item.MesocycleId, item => item.View);
        var weeksByBlock = weeks.ToLookup(item => item.MesocycleId);
        var sessionsByWeek = sessions.ToLookup(item => item.MesocycleWeekId);

        var views = blocks.Select(block =>
        {
            var status = block.GetEffectiveStatus(clock.UtcNow);
            var weekViews = weeksByBlock[block.Id].Select(week =>
            {
                var availability = TrainingCalendarPolicy.GetWeekAvailability(block.StartDate, week.WeekNumber,
                    block.TimeZoneId, clock.UtcNow,
                    RevealCounts(block.Id, block.RevealAllWeeks, block.StartDate, today, shownEarly), week.IsPublished);
                var sessionViews = sessionsByWeek[week.Id].Select(session =>
                {
                    workouts.TryGetValue(session.Id, out var workout);
                    // The day its workout was done, as the workout keeps it (`WorkoutDay` v1, T8).
                    DateOnly? startedOn = workout?.StartedOn;
                    return new CoachProgramSessionView(
                        session.Id,
                        session.Name,
                        session.ScheduledDate,
                        ClientSessionStatePolicy.EvaluateForCoach(session.ScheduledDate, today, workout?.Status,
                            week.IsPublished, status == MesocycleStatus.Cancelled),
                        workout?.Id,
                        session.ExerciseCount,
                        session.SetCount,
                        startedOn,
                        ClientSessionStatePolicy.IsLate(session.ScheduledDate, startedOn));
                }).ToArray();
                return new CoachProgramWeekView(week.Id, week.WeekNumber, week.Label, week.StartsOn,
                    week.IsPublished, availability.IsVisible, availability.UnlockDate, sessionViews);
            }).ToArray();
            var all = weekViews.SelectMany(week => week.Sessions).ToArray();
            return new CoachProgramBlockView(
                block.Id,
                block.EnrollmentId,
                block.Name,
                block.StartDate,
                block.EndDateExclusive,
                status,
                block.RevealAllWeeks,
                block.Version,
                weekViews.Length,
                // Running now: an active block past its last day, never closed because a session was
                // missed, has no current week.
                status == MesocycleStatus.Active && today < block.EndDateExclusive
                    ? Math.Clamp((today.DayNumber - block.StartDate.DayNumber) / 7 + 1, 1, Math.Max(1, weekViews.Length))
                    : null,
                all.Length,
                all.Count(item => item.State == ClientSessionState.Completed),
                all.Count(item => item.State == ClientSessionState.Missed),
                weekViews,
                lifecycle[block.Id].ToArray(),
                shownEarly.Contains(block.Id));
        }).ToArray();
        return new(true, access.Reason.ToString(), today, views,
            ClientSessionStatePolicy.Key, ClientSessionStatePolicy.Version,
            await ReadFinishedProgramsVisibilityAsync(clientProfileId, cancellationToken),
            await ReadLiftStandingsAsync(clientProfileId, cancellationToken));
    }

    public async Task<ClientWorkoutHistoryPage> GetMyWorkoutHistoryAsync(
        int skip,
        CancellationToken cancellationToken)
    {
        var client = await FindSelfClientAsync(cancellationToken);
        var access = client is null ? null : await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (client is null || access is not { IsAllowed: true })
        {
            return new(false, (access?.Reason ?? FeatureAccessReason.MembershipInactive).ToString(), [],
                null, WorkoutPersonalRecordRule.Key, WorkoutPersonalRecordRule.Version);
        }

        // Finished workouts are the client's own immutable facts (TRN-012, TRN-015), so later
        // publishing changes do not hide them; the personal-records read counts them the same way.
        // A workout of one's own (TRN-033) has no program, so the program is joined when there is one.
        var page = await (
            from execution in dbContext.WorkoutExecutions.AsNoTracking()
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { execution.TenantId, Id = execution.MesocycleId }
                equals new { block.TenantId, Id = (Guid?)block.Id } into blocks
            from block in blocks.DefaultIfEmpty()
            where execution.ClientProfileId == client.Id && execution.Status == WorkoutExecutionStatus.Completed
            // By the day each was done (`WorkoutDay` v1, T8), so the days read newest first down the page.
            orderby execution.StartedOn descending, execution.CompletedAtUtc descending, execution.Id descending
            select new { execution.Id, ProgramName = block == null ? null : block.Name })
            .Skip(skip).Take(HistoryPageSize + 1).ToListAsync(cancellationToken);
        var shown = page.Take(HistoryPageSize).ToArray();
        var ids = shown.Select(item => item.Id).ToArray();
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => ids.Contains(item.Id))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        var notes = (await ReadNewestNotesAsync(ids, cancellationToken)).ToLookup(item => item.WorkoutExecutionId);
        var earlier = workouts.Count == 0
            ? []
            : await LoadEarlierSetsAsync(
                client.Id,
                workouts.Values.SelectMany(item => item.Exercises).Select(item => item.ActualExerciseId)
                    .Distinct().ToArray(),
                workouts.Values.Max(item => item.StartedAtUtc),
                cancellationToken);
        var items = shown.Select(row =>
        {
            var workout = workouts[row.Id];
            var summary = SummarizeWorkout(workout, earlier.Where(set =>
                set.WorkoutId != workout.Id && set.CompletedAtUtc <= workout.StartedAtUtc));
            return new ClientWorkoutHistoryItemView(
                workout.Id,
                // A workout of one's own reads under its own name, its routine's or the one given at its finish (TRN-036).
                workout.DisplayName,
                row.ProgramName ?? string.Empty,
                workout.ScheduledDateSnapshot,
                workout.StartedOn,
                workout.CompletedAtUtc!.Value,
                WorkoutDurationSeconds(workout),
                summary.CompletedSetCount,
                summary.TotalSetCount,
                summary.Volume,
                summary.PersonalRecords,
                notes[workout.Id].Select(ToView).ToArray(),
                workout.IsOwn);
        }).ToArray();
        return new(true, access.Reason.ToString(), items,
            page.Count > HistoryPageSize ? skip + HistoryPageSize : null,
            WorkoutPersonalRecordRule.Key, WorkoutPersonalRecordRule.Version);
    }

    private async Task<ClientProgramView> ReadProgramAsync(
        ProgramBlockRow block,
        ClientProgramPhase phase,
        DateOnly today,
        bool startsEarly,
        CancellationToken cancellationToken)
    {
        var weeks = await dbContext.MesocycleWeeks.AsNoTracking()
            .Where(item => item.MesocycleId == block.Id)
            .OrderBy(item => item.WeekNumber)
            .Select(item => new { item.Id, item.WeekNumber, item.StartsOn, item.IsPublished })
            .ToListAsync(cancellationToken);
        var visibleWeekIds = weeks
            .Where(item => TrainingCalendarPolicy.GetWeekAvailability(block.StartDate, item.WeekNumber,
                block.TimeZoneId, clock.UtcNow, block.RevealAllWeeks, item.IsPublished).IsVisible)
            .Select(item => item.Id)
            .ToHashSet();

        // A hidden week sends no session content at all (TRN-006): only visible weeks are queried.
        var visibleIds = visibleWeekIds.ToArray();
        var sessions = await dbContext.TrainingSessions.AsNoTracking()
            .Where(item => visibleIds.Contains(item.MesocycleWeekId))
            .OrderBy(item => item.ScheduledDate).ThenBy(item => item.Position).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id,
                item.MesocycleWeekId,
                item.Name,
                item.ScheduledDate,
                ExerciseCount = item.Exercises.Count(),
                SetCount = item.Exercises.SelectMany(exercise => exercise.Sets).Count(),
            })
            .ToListAsync(cancellationToken);
        var sessionIds = sessions.Select(item => (Guid?)item.Id).ToArray();
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => sessionIds.Contains(item.TrainingSessionId))
            .Select(item => new { TrainingSessionId = item.TrainingSessionId!.Value, item.Id, item.Status, item.StartedOn })
            .ToDictionaryAsync(item => item.TrainingSessionId, cancellationToken);
        var views = sessions.Select(item =>
        {
            workouts.TryGetValue(item.Id, out var workout);
            // The day its workout was done, as the workout keeps it (`WorkoutDay` v1, T8).
            DateOnly? startedOn = workout?.StartedOn;
            return (item.MesocycleWeekId, View: new ClientProgramSessionView(
                item.Id,
                item.Name,
                item.ScheduledDate,
                ClientSessionStatePolicy.Evaluate(item.ScheduledDate, today, workout?.Status),
                workout?.Id,
                item.ExerciseCount,
                item.SetCount,
                startedOn,
                ClientSessionStatePolicy.IsLate(item.ScheduledDate, startedOn),
                startsEarly && workout is null && item.ScheduledDate > today &&
                    HouseProgramRules.InCurrentWeek(block.StartDate, item.ScheduledDate, today)));
        }).ToArray();

        var weekCount = weeks.Count;
        int? currentWeek = phase == ClientProgramPhase.Current
            ? Math.Clamp((today.DayNumber - block.StartDate.DayNumber) / 7 + 1, 1, Math.Max(1, weekCount))
            : null;
        return new ClientProgramView(
            block.Id,
            block.Name,
            block.StartDate,
            block.EndDateExclusive,
            phase,
            weekCount,
            currentWeek,
            views.Length,
            views.Count(item => item.View.State == ClientSessionState.Completed),
            views.Count(item => item.View.State == ClientSessionState.Missed),
            weeks.Select(week => new ClientProgramWeekView(
                week.WeekNumber,
                week.StartsOn,
                visibleWeekIds.Contains(week.Id),
                week.IsPublished,
                views.Where(item => item.MesocycleWeekId == week.Id).Select(item => item.View).ToArray()))
            .ToArray());
    }

    /// <summary>
    /// The completed sets of this client's workouts that finished by <paramref name="completedBy"/>,
    /// for the given exercises: what the record rule compares a workout against (TRN-019).
    /// </summary>
    private async Task<IReadOnlyList<EarlierSetRow>> LoadEarlierSetsAsync(
        Guid clientProfileId,
        Guid[] exerciseIds,
        DateTimeOffset completedBy,
        CancellationToken cancellationToken) =>
        await (
            from set in dbContext.WorkoutSetPerformances.AsNoTracking()
            join exercise in dbContext.WorkoutExercisePerformances.AsNoTracking()
                on new { set.TenantId, Id = set.WorkoutExercisePerformanceId }
                equals new { exercise.TenantId, exercise.Id }
            join workout in dbContext.WorkoutExecutions.AsNoTracking()
                on new { exercise.TenantId, Id = exercise.WorkoutExecutionId }
                equals new { workout.TenantId, workout.Id }
            where workout.ClientProfileId == clientProfileId &&
                  workout.Status == WorkoutExecutionStatus.Completed &&
                  workout.CompletedAtUtc <= completedBy &&
                  exerciseIds.Contains(exercise.ActualExerciseId) &&
                  set.IsCompleted && set.ActualRepetitions != null &&
                  set.ActualLoad != null && set.ActualLoadUnit != null
            select new EarlierSetRow(
                workout.Id,
                workout.CompletedAtUtc!.Value,
                new PerformedSet(set.Id, exercise.ActualExerciseId, set.ActualRepetitions,
                    set.ActualLoad, set.ActualLoadUnit, true)))
            .ToListAsync(cancellationToken);

    /// <summary>Sets, volume and records of one workout; the finish summary and history share it.</summary>
    private static WorkoutSummary SummarizeWorkout(WorkoutExecution workout, IEnumerable<EarlierSetRow> earlier)
    {
        var ordered = workout.Exercises.OrderBy(item => item.Position)
            .SelectMany(exercise => exercise.Sets.OrderBy(item => item.Position)
                .Select(set => (exercise, set)))
            .ToArray();
        var completed = ordered.Where(item => item.set.IsCompleted).ToArray();
        var recordIds = WorkoutPersonalRecordRule.RecordSetIds(
            WorkoutPersonalRecordRule.CompletedSetsInOrder(workout),
            earlier.Select(item => item.Set)).ToHashSet();
        var records = completed.Where(item => recordIds.Contains(item.set.Id))
            .Select(item => new WorkoutPersonalRecordView(
                item.set.Id, item.exercise.ActualExerciseName, item.set.ActualRepetitions!.Value,
                item.set.ActualLoad!.Value, item.set.ActualLoadUnit!.Value,
                WorkoutPersonalRecordRule.Key, WorkoutPersonalRecordRule.Version))
            .ToArray();
        var volume = completed
            .Where(item => item.set.ActualLoad is not null && item.set.ActualRepetitions is not null &&
                           item.set.ActualLoadUnit is not null)
            .GroupBy(item => item.set.ActualLoadUnit!.Value)
            .Select(group => new WorkoutVolumeView(group.Key,
                group.Sum(item => item.set.ActualLoad!.Value * item.set.ActualRepetitions!.Value)))
            .ToArray();
        return new WorkoutSummary(completed.Length, ordered.Length, volume, records);
    }

    private int WorkoutDurationSeconds(WorkoutExecution workout) =>
        WholeSecondsBetween(workout.StartedAtUtc, workout.CompletedAtUtc ?? clock.UtcNow);

    /// <summary>A finished workout's duration as its finish summary gives it; null while it runs.</summary>
    private static int? FinishedDurationSeconds(WorkoutExecution workout) =>
        workout.CompletedAtUtc is { } completed ? WholeSecondsBetween(workout.StartedAtUtc, completed) : null;

    private static int WholeSecondsBetween(DateTimeOffset start, DateTimeOffset end) =>
        (int)Math.Max(0, Math.Floor((end - start).TotalSeconds));

    private sealed record ProgramBlockRow(
        Guid Id,
        string Name,
        MesocycleKind Kind,
        DateOnly StartDate,
        DateOnly EndDateExclusive,
        string TimeZoneId,
        bool RevealAllWeeks);

    private sealed record EarlierSetRow(Guid WorkoutId, DateTimeOffset CompletedAtUtc, PerformedSet Set);

    private sealed record WorkoutSummary(
        int CompletedSetCount,
        int TotalSetCount,
        IReadOnlyList<WorkoutVolumeView> Volume,
        IReadOnlyList<WorkoutPersonalRecordView> PersonalRecords);
}
