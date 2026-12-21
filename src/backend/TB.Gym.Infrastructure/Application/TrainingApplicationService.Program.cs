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
        // In the house, the program covering today whose own plan does not grant (TRN-034), said as `planClosed` since
        // CX20a2 in place of the web's inference; never asked of another program, nor outside the house (no query there).
        var planClosed = described is not null && described == current &&
            (await HouseProgramsClosedAsync([described.Id], cancellationToken)).Contains(described.Id);
        var program = described is null
            ? null
            : await ReadProgramAsync(described, described == current ? ClientProgramPhase.Current
                : described.StartDate > today ? ClientProgramPhase.Upcoming : ClientProgramPhase.Finished,
                today,
                // A self-directed trainee starts a session of the current week before its day (TRN-020, TRN-034),
                // while the program's own plan grants.
                client.IsSelfDirected && described == current && !planClosed,
                cancellationToken) with { PlanClosed = planClosed };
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
    /// lapsed, paused or blocked client answers with the reason and no blocks. In the house alone each
    /// block also says the day its trainee stopped it and whether its plan is closed (TRN-053).
    /// </summary>
    public async Task<CoachClientProgramView?> GetClientProgramAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        // The profile's account, so a stop is read only from the trainee's own (TRN-053, the lead's call L317).
        var profile = await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.Id == clientProfileId)
            .Select(item => new { item.UserId })
            .SingleOrDefaultAsync(cancellationToken);
        if (profile is null)
        {
            return null;
        }

        var today = await GetTenantTodayAsync(cancellationToken);
        var (access, kept) = await GetCoachTrainingReadAsync(clientProfileId, cancellationToken);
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
        var (stoppedOn, planClosed) = await HouseStaffFactsAsync(blocks, lifecycle, profile.UserId, cancellationToken);

        var views = blocks.Select(block =>
        {
            var status = block.GetEffectiveStatus(clock.UtcNow);
            var closedByPlan = status == MesocycleStatus.Active && planClosed.Contains(block.Id);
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
                        // Under a closed plan a session never started has no state from today on (L318).
                        ClientSessionStatePolicy.EvaluateForCoach(session.ScheduledDate, today, workout?.Status,
                            week.IsPublished,
                            status == MesocycleStatus.Cancelled || (closedByPlan && session.ScheduledDate >= today)),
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
                shownEarly.Contains(block.Id),
                stoppedOn.TryGetValue(block.Id, out var stopped) ? stopped : null,
                closedByPlan,
                block.AskSetEffort);
        }).ToArray();
        return new(true, access.Reason.ToString(), today, views,
            ClientSessionStatePolicy.Key, ClientSessionStatePolicy.Version,
            await ReadFinishedProgramsVisibilityAsync(clientProfileId, cancellationToken),
            kept ? [] : await ReadLiftStandingsAsync(clientProfileId, cancellationToken));
    }

    /// <summary>
    /// The staff's two facts on a trainee's blocks, in the house alone (TRN-053): the house day each was stopped by its
    /// trainee, from its first <c>Cancelled</c> event with Stop's reason written by the trainee's own account (TRN-041, the
    /// lead's call L317), so a staff cancel typed with the same words and a Start closing a stranded block are never read
    /// as one; and the running blocks whose plan no longer grants Training today (TRN-034, TRN-040). Read each time from
    /// what the read already holds and one question the house already asks; nothing outside the house, at no cost.
    /// </summary>
    private async Task<(IReadOnlyDictionary<Guid, DateOnly> StoppedOn, IReadOnlySet<Guid> PlanClosed)> HouseStaffFactsAsync(
        List<TrainingMesocycle> blocks,
        ILookup<Guid, MesocycleLifecycleEventView> lifecycle,
        Guid? traineeUserId,
        CancellationToken cancellationToken)
    {
        var calendar = await CalendarAsync(cancellationToken);
        if (!calendar.IsHouse || blocks.Count == 0)
        {
            return (new Dictionary<Guid, DateOnly>(), new HashSet<Guid>());
        }

        var stoppedOn = new Dictionary<Guid, DateOnly>();
        if (traineeUserId is { } userId)
        {
            foreach (var block in blocks)
            {
                if (lifecycle[block.Id].FirstOrDefault(item => item.EventType == MesocycleLifecycleEventType.Cancelled &&
                        item.Reason == TraineeStopReason && item.ActorUserId == userId) is { } stop)
                {
                    stoppedOn[block.Id] = await HouseDayAsync(stop.OccurredAtUtc, cancellationToken);
                }
            }
        }

        var running = blocks.Where(item => item.GetEffectiveStatus(clock.UtcNow) == MesocycleStatus.Active)
            .Select(item => item.Id)
            .ToArray();
        return (stoppedOn, await HouseProgramsClosedAsync(running, cancellationToken));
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
                null, StrengthRecords.Key, StrengthRecords.Version);
        }

        // Finished workouts are the client's own immutable facts (TRN-012, TRN-015), so later
        // publishing changes do not hide them; the personal-records read counts them the same way.
        // A workout of one's own (TRN-033) has no program, so the program is joined when there is one; a coach's workout
        // (TRN-038) names its session's program as that version names it, in the same query.
        var page = await (
            from execution in dbContext.WorkoutExecutions.AsNoTracking()
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { execution.TenantId, Id = execution.MesocycleId }
                equals new { block.TenantId, Id = (Guid?)block.Id } into blocks
            from block in blocks.DefaultIfEmpty()
            where execution.ClientProfileId == client.Id && execution.Status == WorkoutExecutionStatus.Completed
            // By the day each was done (`WorkoutDay` v1, T8), so the days read newest first down the page.
            orderby execution.StartedOn descending, execution.CompletedAtUtc descending, execution.Id descending
            select new
            {
                execution.Id,
                ProgramName = block != null
                    ? block.Name
                    : execution.SourceTemplateSessionId == null
                        ? null
                        : (from session in dbContext.ProgramTemplateSessions
                           join week in dbContext.ProgramTemplateWeeks
                               on new { session.TenantId, Id = session.TemplateWeekId } equals new { week.TenantId, week.Id }
                           join version in dbContext.ProgramTemplateVersions
                               on new { week.TenantId, Id = week.TemplateVersionId } equals new { version.TenantId, version.Id }
                           where session.TenantId == execution.TenantId && session.Id == execution.SourceTemplateSessionId
                           select version.NameSnapshot).FirstOrDefault(),
            })
            .Skip(skip).Take(HistoryPageSize + 1).ToListAsync(cancellationToken);
        var shown = page.Take(HistoryPageSize).ToArray();
        var ids = shown.Select(item => item.Id).ToArray();
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => ids.Contains(item.Id))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        var notes = (await ReadNewestNotesAsync(ids, cancellationToken)).ToLookup(item => item.WorkoutExecutionId);
        // Each workout's records against what finished before it began, from grouped bests (E28): the rows read grow
        // with the page, never with the client's history. The lines each started come from the same reads (CX42a).
        var marks = await WorkoutRecordsReader.ReadMarksAsync(dbContext, RecordWorkouts(workouts.Values), cancellationToken);
        var summaries = workouts.Values.ToDictionary(item => item.Id, item => SummarizeWorkout(item, marks[item.Id].Records));
        var reader = new RecordReader(client, access);
        var items = shown.Select(row =>
        {
            var workout = workouts[row.Id];
            var summary = summaries[workout.Id];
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
                ToStartingLineViews(workout, marks[workout.Id].StartingLines),
                workout.IsOwn);
        }).ToArray();
        // The page asks once whether its reader sees a PR's estimate, and only when it holds one.
        if (items.Any(item => HasEstimate(item.PersonalRecords)) && !await ShowsRecordEstimateAsync(reader, cancellationToken))
        {
            items = items.Select(item => item with { PersonalRecords = WithoutEstimate(item.PersonalRecords) }).ToArray();
        }

        return new(true, access.Reason.ToString(), items,
            page.Count > HistoryPageSize ? skip + HistoryPageSize : null,
            StrengthRecords.Key, StrengthRecords.Version);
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

    /// <summary>Workouts as the record reader takes them: each with its client, its start and its sets in the rule's order.</summary>
    private static WorkoutRecordsReader.RecordWorkout[] RecordWorkouts(IEnumerable<WorkoutExecution> workouts) =>
        workouts.Select(item => new WorkoutRecordsReader.RecordWorkout(
                item.Id, item.ClientProfileId, item.StartedAtUtc, StrengthRecords.CompletedSetsInOrder(item)))
            .ToArray();

    /// <summary>
    /// Sets, volume and records of one workout; the finish summary, the past workout's page and history share it. A PR
    /// carries its estimate here, and each client read takes it out when its reader may not see it.
    /// </summary>
    private static WorkoutSummary SummarizeWorkout(WorkoutExecution workout, IReadOnlyList<SetRecord> records)
    {
        var ordered = workout.Exercises.OrderBy(item => item.Position)
            .SelectMany(exercise => exercise.Sets.OrderBy(item => item.Position)
                .Select(set => (exercise, set)))
            .ToArray();
        var completed = ordered.Where(item => item.set.IsCompleted).ToArray();
        var bySet = records.ToDictionary(item => item.SetId);
        var views = completed.Where(item => bySet.ContainsKey(item.set.Id))
            .Select(item => ToRecordView(item.exercise, item.set, bySet[item.set.Id]))
            .ToArray();
        var volume = completed
            .Where(item => item.set.ActualLoad is not null && item.set.ActualRepetitions is not null &&
                           item.set.ActualLoadUnit is not null)
            .GroupBy(item => item.set.ActualLoadUnit!.Value)
            .Select(group => new WorkoutVolumeView(group.Key,
                group.Sum(item => item.set.ActualLoad!.Value * item.set.ActualRepetitions!.Value)))
            .ToArray();
        return new WorkoutSummary(completed.Length, ordered.Length, volume, views);
    }

    /// <summary>One record as a workout's summary names it: a set with no weight names no load and no unit.</summary>
    private static WorkoutPersonalRecordView ToRecordView(
        WorkoutExercisePerformance exercise,
        WorkoutSetPerformance set,
        SetRecord record)
    {
        var weighted = record.Kind != WorkoutRecordKind.MostReps;
        return new WorkoutPersonalRecordView(
            set.Id,
            exercise.ActualExerciseName,
            record.Kind,
            set.ActualRepetitions!.Value,
            weighted ? set.ActualLoad : null,
            weighted ? set.ActualLoadUnit : null,
            record.Strength,
            StrengthRecords.Key,
            StrengthRecords.Version);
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

    private sealed record WorkoutSummary(
        int CompletedSetCount,
        int TotalSetCount,
        IReadOnlyList<WorkoutVolumeView> Volume,
        IReadOnlyList<WorkoutPersonalRecordView> PersonalRecords);
}
