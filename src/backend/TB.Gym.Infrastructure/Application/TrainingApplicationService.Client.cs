using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed partial class TrainingApplicationService
{
    /// <summary>How many exercises the records lists name: the twelve whose newest standing record is newest.</summary>
    private const int PersonalRecordExercises = 12;

    public async Task<ClientPersonalRecordsResult> GetMyPersonalRecordsAsync(
        bool all,
        CancellationToken cancellationToken)
    {
        var client = await FindSelfClientAsync(cancellationToken);
        if (client is null)
        {
            return new ClientPersonalRecordsResult(false, FeatureAccessReason.MembershipInactive.ToString(), [], false);
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        return await ReadPersonalRecordsAsync(client.Id, access, new RecordReader(client, access), all, cancellationToken);
    }

    public async Task<ClientPersonalRecordsResult?> GetClientPersonalRecordsAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken) =>
        await dbContext.ClientProfiles.AsNoTracking().AnyAsync(item => item.Id == clientProfileId, cancellationToken)
            // Staff always read a PR's estimate (D6).
            ? await ReadPersonalRecordsAsync(
                clientProfileId,
                (await GetCoachTrainingReadAsync(clientProfileId, cancellationToken)).Access,
                clientReader: null,
                all: false,
                cancellationToken)
            : null;

    /// <summary>
    /// The client's standing records (TRN-019, `StrengthRecords` v2) while their plan includes training: for each
    /// exercise and unit the PR and, when it is another set, the heaviest weight, or with no weight the most reps, each
    /// dated by the day its workout was done (`WorkoutDay` v1, T8); the twelve exercises with the newest, newest first,
    /// and how many it leaves out (CX37a), or every one when the person asks for them all (<paramref name="all"/>).
    /// The client and their coach read the same list by the same rule, so a record on one screen is on the other; a PR's
    /// estimate reaches the client only when they may see it (<paramref name="clientReader"/>; null for staff). Both are
    /// told when every set behind the list is one workout's, its starting line (CX42a), asked only of a list with an item.
    /// </summary>
    private async Task<ClientPersonalRecordsResult> ReadPersonalRecordsAsync(
        Guid clientProfileId,
        FeatureAccessDecision access,
        RecordReader? clientReader,
        bool all,
        CancellationToken cancellationToken)
    {
        if (!access.IsAllowed)
        {
            return new ClientPersonalRecordsResult(false, access.Reason.ToString(), [], false);
        }

        var standing = await WorkoutRecordsReader.ReadStandingAsync(dbContext, clientProfileId, cancellationToken);
        var newestFirst = standing
            .GroupBy(item => item.Line.ExerciseId)
            .Select(group => new { ExerciseId = group.Key, Newest = group.Max(item => item.On) })
            .OrderByDescending(item => item.Newest).ThenBy(item => item.ExerciseId)
            .ToArray();
        var place = newestFirst
            .Take(all ? newestFirst.Length : PersonalRecordExercises)
            .Select((item, index) => (item.ExerciseId, Index: index))
            .ToDictionary(item => item.ExerciseId, item => item.Index);
        var shown = RecordsInListOrder(standing.Where(item => place.ContainsKey(item.Line.ExerciseId)), place);
        var items = await RecordViewsAsync(clientProfileId, shown, clientReader, cancellationToken);
        var startingLineOnly = items.Count > 0 &&
                               await WorkoutRecordsReader.OneWorkoutBehindAsync(dbContext, clientProfileId, cancellationToken);
        return new ClientPersonalRecordsResult(
            true, access.Reason.ToString(), items, startingLineOnly, newestFirst.Length - place.Count);
    }

    /// <summary>
    /// Standing records in the records list's order (TRN-019): by the exercise's place, then each unit with no weight
    /// last, then by kind, so a lift's page lists them as Progress does (STR-028).
    /// </summary>
    private static StandingRecord[] RecordsInListOrder(
        IEnumerable<StandingRecord> standing,
        Dictionary<Guid, int> place) =>
        standing
            .OrderBy(item => place[item.Line.ExerciseId])
            .ThenBy(item => item.Line.Unit is null).ThenBy(item => item.Line.Unit).ThenBy(item => item.Kind)
            .ToArray();

    /// <summary>
    /// Records as the records lists send them: each named by the library or as the client's own exercise, removed ones
    /// too (LIB-008), the records being the client's, so their own exercises are named for them and for TB Gym's coach
    /// alike (D6). A PR's estimate reaches a client only when they may see it, asked once and only of records holding
    /// one; staff (no reader) always read it.
    /// </summary>
    private async Task<IReadOnlyList<ClientPersonalRecordView>> RecordViewsAsync(
        Guid clientProfileId,
        StandingRecord[] records,
        RecordReader? clientReader,
        CancellationToken cancellationToken)
    {
        if (records.Length == 0)
        {
            return [];
        }

        var exerciseIds = records.Select(item => item.Line.ExerciseId).Distinct().ToArray();
        var names = await HousePool.LibraryAndOwnOf(dbContext, clientProfileId)
            .Where(item => exerciseIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var shows = clientReader is null || records.All(item => item.Strength is null) ||
                    await ShowsRecordEstimateAsync(clientReader, cancellationToken);
        return records
            .Select(item => RecordView(item, names.GetValueOrDefault(item.Line.ExerciseId, "Exercise"), shows))
            .ToArray();
    }

    /// <summary>One standing record as the records lists and a lift's history send it, with its PR's estimate or not.</summary>
    private static ClientPersonalRecordView RecordView(StandingRecord item, string exerciseName, bool showEstimate) =>
        new(
            item.Line.ExerciseId, exerciseName,
            item.Kind, item.On, item.Repetitions, item.Load, item.Line.Unit,
            showEstimate ? item.Strength : null,
            StrengthRecords.Key, StrengthRecords.Version);

    /// <summary>The signed-in client a read or a write answers, with their Training access: whom a PR's estimate may reach.</summary>
    private sealed record RecordReader(ClientProfile Client, FeatureAccessDecision Access);

    /// <summary>
    /// Whether the signed-in client reads a PR's estimate (`SetStrength` v1, TRN-019): a coach's client always, and a
    /// trainee of the house unless held to Free (PRG-015, TRN-036), where nothing is worked out (N9). Staff reads never
    /// ask: they always carry it. Asked only when a read holds an estimate, so a coach's client costs no query.
    /// </summary>
    private async Task<bool> ShowsRecordEstimateAsync(RecordReader reader, CancellationToken cancellationToken) =>
        !reader.Client.IsSelfDirected ||
        !await houseTiers.HeldToFreeAsync(
            reader.Client.Id, (await CalendarAsync(cancellationToken)).Today, [reader.Access], cancellationToken);

    private static bool HasEstimate(IEnumerable<WorkoutPersonalRecordView> records) =>
        records.Any(item => item.EstimatedMax is not null);

    private static WorkoutPersonalRecordView[] WithoutEstimate(IEnumerable<WorkoutPersonalRecordView> records) =>
        records.Select(item => item with { EstimatedMax = null }).ToArray();

    /// <summary>A workout's records as the signed-in client may read them.</summary>
    private async Task<IReadOnlyList<WorkoutPersonalRecordView>> ShownToAsync(
        IReadOnlyList<WorkoutPersonalRecordView> records,
        RecordReader reader,
        CancellationToken cancellationToken) =>
        HasEstimate(records) && !await ShowsRecordEstimateAsync(reader, cancellationToken)
            ? WithoutEstimate(records)
            : records;

    public async Task<ClientTrainingWeekView> GetMyWeekAsync(CancellationToken cancellationToken)
    {
        var today = await GetTenantTodayAsync(cancellationToken);
        var weekStartsOn = await dbContext.Tenants.AsNoTracking()
            .Where(item => item.Id == tenantContext.TenantId)
            .Select(item => item.WeekStartsOn)
            .SingleAsync(cancellationToken);
        var start = today.AddDays(-((7 + (int)today.DayOfWeek - (int)weekStartsOn) % 7));
        var end = start.AddDays(7);
        var client = await FindSelfClientAsync(cancellationToken);
        var access = client is null ? null : await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (client is null || access is not { IsAllowed: true })
        {
            return new(false, (access?.Reason ?? FeatureAccessReason.MembershipInactive).ToString(),
                today, start, []);
        }

        var visible = await WeekProgramSessionsAsync(client.Id, access, today, start, cancellationToken);
        // Every workout the client finished this week, on the day it was done (`WorkoutDay` v1, T8): workouts of their
        // own (TRN-033) and a program's alike. A session keeps its planned day in Scheduled and Completed.
        var done = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == client.Id &&
                           item.Status == WorkoutExecutionStatus.Completed &&
                           item.StartedOn >= start &&
                           item.StartedOn < end)
            .Select(item => new { item.StartedOn, Own = item.TrainingSessionId == null })
            .ToListAsync(cancellationToken);
        var days = Enumerable.Range(0, 7).Select(offset =>
        {
            var date = start.AddDays(offset);
            var sessions = visible.Where(row => row.ScheduledDate == date).ToArray();
            return new ClientTrainingWeekDayView(date, sessions.Length,
                sessions.Count(row => row.DoneOn is not null),
                done.Count(item => item.Own && item.StartedOn == date),
                done.Count(item => item.StartedOn == date));
        }).ToArray();
        // A trainee of the house: how the week stands against their own target, for the bar (CX14a); no query otherwise.
        var standing = await TraineeTodayAsync(client, cancellationToken) is { } trainee
            ? await StandingAsync(client, access, today, start, trainee, [.. done.Select(item => item.StartedOn)], visible, cancellationToken)
            : null;
        return new(true, access.Reason.ToString(), today, start, days, standing);
    }

    public async Task<ClientTrainingDayResult> GetTodayAsync(CancellationToken cancellationToken)
    {
        var client = await FindSelfClientAsync(cancellationToken);
        var today = await GetTenantTodayAsync(cancellationToken);
        if (client is null)
        {
            return new ClientTrainingDayResult(false, FeatureAccessReason.MembershipInactive.ToString(), today, []);
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return new ClientTrainingDayResult(false, access.Reason.ToString(), today, []);
        }

        // Carry on (TRN-033): the client's unfinished workout of their own, beside the day's sessions.
        var ownWorkout = await ReadUnfinishedOwnWorkoutAsync(client.Id, cancellationToken);
        // A trainee of the house: TB Gym's starter on its follower's day and the week the plate reads (CX14a); null, with
        // no query, for a coach's client.
        var trainee = await TraineeTodayAsync(client, cancellationToken);
        var starter = trainee?.Starter is { } followed
            ? await StarterDayViewAsync(followed, client.Id, today, cancellationToken)
            : null;
        var houseWeek = trainee is null ? null : await DayWeekAsync(client, access, today, trainee, cancellationToken);
        var schedule = await (
            from session in dbContext.TrainingSessions.AsNoTracking()
            join week in dbContext.MesocycleWeeks.AsNoTracking()
                on new { session.TenantId, Id = session.MesocycleWeekId }
                equals new { week.TenantId, week.Id }
            join mesocycle in dbContext.TrainingMesocycles.AsNoTracking()
                on new { week.TenantId, Id = week.MesocycleId }
                equals new { mesocycle.TenantId, mesocycle.Id }
            where mesocycle.ClientProfileId == client.Id &&
                  mesocycle.Status != MesocycleStatus.Cancelled &&
                  mesocycle.StartDate <= today &&
                  mesocycle.EndDateExclusive > today &&
                  week.IsPublished &&
                  session.ScheduledDate == today &&
                  // A session finished before its day was done that day, and is not listed again on its own (T8).
                  !dbContext.WorkoutExecutions.Any(execution =>
                      execution.TrainingSessionId == session.Id &&
                      execution.Status == WorkoutExecutionStatus.Completed &&
                      execution.StartedOn < today)
            orderby session.Position
            select new TodayScheduleRow(mesocycle.Id, session.Id, mesocycle.AskSetEffort))
            .ToListAsync(cancellationToken);
        if (client.IsSelfDirected)
        {
            // A session of this week a self-directed trainee started before its day (TRN-020) is on today's list while
            // its workout is open, and once finished on the day it was done (`WorkoutDay` v1): Carry on finds it (TRN-034).
            var early = await (
                from execution in dbContext.WorkoutExecutions.AsNoTracking()
                join session in dbContext.TrainingSessions.AsNoTracking()
                    on new { execution.TenantId, Id = execution.TrainingSessionId }
                    equals new { session.TenantId, Id = (Guid?)session.Id }
                join week in dbContext.MesocycleWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.MesocycleWeekId }
                    equals new { week.TenantId, week.Id }
                join mesocycle in dbContext.TrainingMesocycles.AsNoTracking()
                    on new { week.TenantId, Id = week.MesocycleId }
                    equals new { mesocycle.TenantId, mesocycle.Id }
                where execution.ClientProfileId == client.Id &&
                      mesocycle.Status != MesocycleStatus.Cancelled &&
                      session.ScheduledDate > today &&
                      (execution.Status == WorkoutExecutionStatus.InProgress || execution.StartedOn == today)
                orderby session.ScheduledDate, session.Position
                select new TodayScheduleRow(mesocycle.Id, session.Id, mesocycle.AskSetEffort))
                .ToListAsync(cancellationToken);
            schedule.AddRange(early);
        }

        // A house program whose own plan no longer grants is not on today's list (TRN-034).
        var closedPrograms = await HouseProgramsClosedAsync(
            schedule.Select(item => item.MesocycleId).ToArray(), cancellationToken);
        schedule = schedule.Where(item => !closedPrograms.Contains(item.MesocycleId)).ToList();
        if (schedule.Count == 0)
        {
            return new ClientTrainingDayResult(true, access.Reason.ToString(), today, [], ownWorkout, starter, houseWeek);
        }

        var sessionIds = schedule.Select(item => item.SessionId).ToArray();
        var startedSessionIds = sessionIds.Select(item => (Guid?)item).ToArray();
        var sessions = await dbContext.TrainingSessions.AsNoTracking()
            .Where(item => sessionIds.Contains(item.Id))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.Alternatives)
            .Include(item => item.Exercises).ThenInclude(item => item.Media)
            .AsSplitQuery()
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        var scheduled = schedule
            .Where(item => sessions.ContainsKey(item.SessionId))
            .Select(item => new ScheduledSession(item.MesocycleId, sessions[item.SessionId], item.AskSetEffort))
            .ToArray();
        var executions = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => startedSessionIds.Contains(item.TrainingSessionId))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.ApprovedAlternatives)
            .Include(item => item.Exercises).ThenInclude(item => item.Media)
            .AsSplitQuery()
            .ToDictionaryAsync(item => item.TrainingSessionId!.Value, cancellationToken);
        var notes = await ReadNewestNotesAsync(executions.Values.Select(item => item.Id).ToArray(), cancellationToken);

        var exerciseIds = scheduled.SelectMany(item => item.Session.Exercises)
            .SelectMany(item => item.Alternatives.Select(alternative => alternative.ExerciseId).Append(item.ExerciseId))
            .Concat(executions.Values.SelectMany(item => item.Exercises).SelectMany(item =>
                item.ApprovedAlternatives.Select(alternative => alternative.ExerciseId)
                    .Append(item.ActualExerciseId)
                    .Append(item.PrescribedExerciseId)))
            .Distinct()
            .ToArray();
        var exerciseNames = await dbContext.Exercises.AsNoTracking()
            .Where(item => exerciseIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        // Last time comes before the workout's own day (TRN-029, T8): today for a session not started, the day it was
        // started for a workout started on an earlier day (a self-directed trainee's early start), as its other reads say.
        var previousByDay = new Dictionary<DateOnly, IReadOnlyDictionary<Guid, PreviousExercisePerformanceView>>();
        foreach (var cutoff in executions.Values.Select(item => item.StartedOn).Append(today).Distinct())
        {
            previousByDay[cutoff] = await LoadPreviousPerformancesAsync(client.Id, cutoff, exerciseIds, cancellationToken);
        }

        // Why a lift's weight is what the coach applied (N6c, STR-020): a query only when a set carries one.
        var weightNotes = await ReadWeightNotesAsync(
            scheduled.SelectMany(item => executions.TryGetValue(item.Session.Id, out var started)
                ? WeightNoteCandidates(started)
                : WeightNoteCandidates(item.Session)).ToArray(),
            cancellationToken);
        // How to do each lift shown, from its program's copy (TRN-012, T7): one query for the day.
        var instructions = await ReadProgramInstructionsAsync(
            scheduled.SelectMany(item => executions.TryGetValue(item.Session.Id, out var started)
                ? InstructionLifts(started)
                : InstructionLifts(item.MesocycleId, item.Session)).Distinct().ToArray(),
            cancellationToken);
        // The share of the max behind a set (STR-024, CX20a6): a query only in the house, when a set shown is a share.
        var maxShares = await ReadMaxSharesAsync(
            [.. scheduled.SelectMany(item => executions.TryGetValue(item.Session.Id, out var started)
                ? MaxShareCandidates(started)
                : MaxShareCandidates(item.Session))],
            cancellationToken);

        var workouts = scheduled.Select(item =>
        {
            executions.TryGetValue(item.Session.Id, out var execution);
            return execution is null
                ? ToClientWorkout(
                    item.MesocycleId, item.Session, exerciseNames, previousByDay[today], weightNotes, instructions, maxShares,
                    item.AskSetEffort)
                : ToClientWorkout(
                    execution,
                    notes.Where(note => note.WorkoutExecutionId == execution.Id).ToArray(),
                    exerciseNames,
                    previousByDay[execution.StartedOn],
                    weightNotes,
                    instructions,
                    maxShares,
                    item.AskSetEffort);
        }).ToArray();
        return new ClientTrainingDayResult(true, access.Reason.ToString(), today, workouts, ownWorkout, starter, houseWeek);
    }

    public async Task<TrainingCommandResult> StartWorkoutAsync(
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var client = await FindSelfClientAsync(cancellationToken);
        if (client is null)
        {
            return NotFound();
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        var mesocycle = await LoadMesocycleBySessionAsync(sessionId, cancellationToken);
        if (mesocycle is null || mesocycle.ClientProfileId != client.Id)
        {
            return access.IsAllowed ? NotFound() : new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        var week = mesocycle.Weeks.Single(item => item.Sessions.Any(session => session.Id == sessionId));
        var session = week.Sessions.Single(item => item.Id == sessionId);
        var today = await GetTenantTodayAsync(cancellationToken);
        var availability = TrainingCalendarPolicy.GetWeekAvailability(
            mesocycle.StartDate,
            week.WeekNumber,
            mesocycle.TimeZoneId,
            clock.UtcNow,
            await RevealCountsAsync(mesocycle, cancellationToken),
            week.IsPublished);
        var status = mesocycle.GetEffectiveStatus(clock.UtcNow);

        // A program shown early reads before its plan begins, and its sessions wait for their day (TRN-020).
        var readEarly = status == MesocycleStatus.Planned && availability.IsVisible;
        if (!access.IsAllowed && !readEarly)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        if (status != MesocycleStatus.Active && !readEarly)
        {
            return Conflict("mesocycle_not_active", "Only an active mesocycle can start a workout.");
        }

        // Visibility first, so a week the client cannot see says nothing about its sessions' days.
        if (!availability.IsVisible)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        // A self-directed trainee may start any session of the program's current week before its day (TRN-020, TRN-034).
        if (session.ScheduledDate > today &&
            !(client.IsSelfDirected && HouseProgramRules.InCurrentWeek(mesocycle.StartDate, session.ScheduledDate, today)))
        {
            return Conflict("session_not_due", "This session is not due yet. It opens on its day.");
        }

        // In the house, Free opens Training beside every plan: a program opens only while its own plan grants (TRN-034).
        if (access.IsAllowed && await HouseProgramPlanClosedAsync(mesocycle.EnrollmentId, cancellationToken))
        {
            return ProgramPlanClosed();
        }

        var existing = await dbContext.WorkoutExecutions.AsNoTracking().SingleOrDefaultAsync(
            item => item.TrainingSessionId == sessionId,
            cancellationToken);
        if (existing is not null)
        {
            return SuccessWorkout(existing);
        }

        // A missed session is done late only while its program runs (TRN-020 v2): after the last day
        // the coach closes the program, and what was not done stays missed (TRN-013).
        if (mesocycle.HasEnded(clock.UtcNow))
        {
            return Conflict("program_ended", "This program has ended, so its sessions can no longer be started.");
        }

        try
        {
            var execution = WorkoutExecution.Start(
                tenantContext.TenantId,
                client.Id,
                mesocycle,
                session,
                clock.UtcNow);
            mesocycle.MarkSessionStarted(session.Id);
            dbContext.WorkoutExecutions.Add(execution);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessWorkout(execution);
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_start_conflict", exception.PersonMessage());
        }
        catch (DbUpdateException)
        {
            var concurrent = await dbContext.WorkoutExecutions.AsNoTracking().SingleOrDefaultAsync(
                item => item.TrainingSessionId == sessionId,
                cancellationToken);
            return concurrent is null
                ? Conflict("workout_start_conflict", "The workout could not be started.")
                : SuccessWorkout(concurrent);
        }
    }

    public async Task<TrainingCommandResult> RecordSetActualAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        RecordSetActualRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        // A keyed write is answered once and replayed after (TRN-058); with no key, as it always was.
        if (request.IdempotencyKey is { } idempotencyKey)
        {
            return await RecordSetActualKeyedAsync(
                workoutExecutionId, setPerformanceId, request, idempotencyKey, cancellationToken);
        }

        var execution = await LoadExecutionAsync(workoutExecutionId, tracking: true, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        var (refusal, reader) = await ClientExecutionCheckAsync(execution, finishing: false, cancellationToken);
        return refusal ?? await SaveSetActualAsync(
            execution, reader!, setPerformanceId, request, alongside: null, cancellationToken);
    }

    /// <summary>
    /// Writes a set's values against the version sent and answers the set as saved with its record. <paramref name="alongside"/>
    /// adds what is saved in the same change, a spent key (TRN-058), once the set took the values.
    /// </summary>
    private async Task<TrainingCommandResult> SaveSetActualAsync(
        WorkoutExecution execution,
        RecordReader reader,
        Guid setPerformanceId,
        RecordSetActualRequest request,
        Action? alongside,
        CancellationToken cancellationToken)
    {
        try
        {
            var canonicalRpe = CanonicalRpe(request.Rpe, request.Rir);
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            execution.RecordSetActual(
                setPerformanceId,
                request.Repetitions,
                request.Load,
                request.LoadUnit,
                canonicalRpe,
                request.IsCompleted,
                request.ClientNote,
                request.DurationSeconds);
            alongside?.Invoke();
            await dbContext.SaveChangesAsync(cancellationToken);
            var saved = execution.Exercises.SelectMany(item => item.Sets)
                .Single(item => item.Id == setPerformanceId);
            var record = await SavedSetRecordAsync(execution, saved, cancellationToken);
            return SuccessSet(execution, saved, record,
                record?.Strength is not null && await ShowsRecordEstimateAsync(reader, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("set", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (Exception exception) when (IsWorkoutGuardRefusal(exception))
        {
            // The workout was finished or discarded by another request between the read and this write.
            return ConcurrencyConflict();
        }
    }

    public async Task<TrainingCommandResult> SubstituteExerciseAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        SubstituteExerciseRequest request,
        CancellationToken cancellationToken)
    {
        var execution = await LoadExecutionAsync(workoutExecutionId, tracking: true, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        if (await ClientExecutionRefusalAsync(execution, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        var exerciseName = await dbContext.Exercises.AsNoTracking()
            .Where(item => item.Id == request.ExerciseId)
            .Select(item => item.Name)
            .SingleOrDefaultAsync(cancellationToken);
        if (exerciseName is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            execution.SelectActuallyPerformedExercise(
                exercisePerformanceId,
                request.ExerciseId,
                exerciseName);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessWorkout(execution);
        }
        catch (WorkoutExerciseSwapLockedException exception)
        {
            return Conflict(WorkoutExerciseSwapLockedException.Code, exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("substitution_not_allowed", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (Exception exception) when (IsWorkoutGuardRefusal(exception))
        {
            // The workout was finished by another request between the read and this write.
            return ConcurrencyConflict();
        }
    }

    public async Task<TrainingCommandResult> CompleteWorkoutAsync(
        Guid workoutExecutionId,
        CompleteWorkoutRequest request,
        CancellationToken cancellationToken)
    {
        var execution = await LoadExecutionAsync(workoutExecutionId, tracking: true, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        // A workout already started may be finished with what was logged, even once its program's plan has stopped
        // granting (TRN-034, TRN-040): that is what lets the program close and free its days.
        var (refusal, reader) = await ClientExecutionCheckAsync(execution, finishing: true, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        // A workout of one's own finishes alone (TRN-033): no program or session marks it done.
        if (execution.TrainingSessionId is not { } sessionId)
        {
            return await CompleteOwnWorkoutAsync(execution, request.Version, request.Name, reader!, cancellationToken);
        }

        // A program's workout keeps its session's name (TRN-036).
        if (!string.IsNullOrWhiteSpace(request.Name))
        {
            return Conflict(OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnNameMessage);
        }

        var mesocycle = await LoadMesocycleBySessionAsync(sessionId, cancellationToken);
        if (mesocycle is null)
        {
            return Conflict("workout_state_conflict", "The workout session is unavailable.");
        }

        // E2 (trainee plan CX20a2): under a cancelled plan the last finish leaves a block the trainee started open, so it
        // holds no days and the next Start closes it.
        var leaveProgramOpen = await FinishLeavesProgramOpenAsync(reader!.Client, mesocycle, sessionId, cancellationToken);
        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            execution.Complete(clock.UtcNow);
            var mesocycleCompleted = mesocycle.MarkSessionCompleted(
                sessionId,
                clock.UtcNow,
                completeWhenAllDone: !leaveProgramOpen);
            if (mesocycleCompleted)
            {
                dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
                    tenantContext.TenantId,
                    mesocycle.Id,
                    MesocycleLifecycleEventType.Completed,
                    MesocycleStatus.Active,
                    MesocycleStatus.Completed,
                    "All programmed sessions were completed.",
                    clock.UtcNow));
            }
            await dbContext.SaveChangesAsync(cancellationToken);
            // What comes next is the finish's alone, for a trainee of the house (CX14a); the past workout's read shares
            // the summary without it.
            var summary = await WithWhatComesNextAsync(
                await BuildFinishSummaryAsync(execution, reader!, cancellationToken),
                execution,
                reader!,
                cancellationToken,
                mesocycleCompleted ? mesocycle : null);
            if (mesocycleCompleted)
            {
                summary = summary with
                {
                    FinishedProgram = await SummarizeProgramAsync(
                        new FinishedProgramRow(mesocycle.Id, mesocycle.ClientProfileId, mesocycle.Name,
                            mesocycle.StartDate, mesocycle.EndDateExclusive),
                        cancellationToken),
                };
            }

            return SuccessWorkout(execution, summary);
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<TrainingCommandResult> AddWorkoutNoteAsync(
        Guid workoutExecutionId,
        AddWorkoutNoteRequest request,
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return NotFound();
        }

        var execution = await LoadExecutionAsync(workoutExecutionId, tracking: false, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        var role = await dbContext.TenantMemberships.AsNoTracking()
            .Where(item =>
                item.TenantId == tenantContext.TenantId &&
                item.UserId == userId &&
                item.Status == MembershipStatus.Active)
            .Select(item => (TenantRole?)item.Role)
            .SingleOrDefaultAsync(cancellationToken);
        // A workout is the private side (C8): staff write on it only as the client's own coach, the Owner included.
        if (role is TenantRole.Owner or TenantRole.Coach &&
            await coachClientScope.ExcludesFromCoachingAsync(execution.ClientProfileId, cancellationToken))
        {
            return NotFound();
        }

        // Before anything about the workout's client is read, so another client's workout says nothing.
        if (role == TenantRole.Client &&
            await ClientExecutionRefusalAsync(execution, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        await coachClientScope.EnsureNotReleasedAsync(execution.ClientProfileId, cancellationToken);
        var authorRole = role switch
        {
            TenantRole.Owner or TenantRole.Coach => WorkoutNoteAuthorRole.Coach,
            TenantRole.Client => WorkoutNoteAuthorRole.Client,
            _ => (WorkoutNoteAuthorRole?)null,
        };
        if (authorRole is null)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        // A workout of one's own is the client's own record (TRN-033): the house's staff never write in it.
        if (authorRole == WorkoutNoteAuthorRole.Coach && execution.IsOwn)
        {
            return Conflict("own_workout_staff_note", "Only the client writes notes on a workout of their own.");
        }

        // Staff write on the workout only while they may read it (audit BEA-8): the same shared access
        // decision as the coach's workout page, so a paused or blocked client's workout takes no note.
        if (authorRole == WorkoutNoteAuthorRole.Coach &&
            !(await GetCoachTrainingAccessAsync(execution.ClientProfileId, cancellationToken)).IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        if (request.ExercisePerformanceId is { } performanceId &&
            execution.Exercises.All(item => item.Id != performanceId))
        {
            return Invalid("exercisePerformanceId", "The exercise does not belong to this workout.");
        }

        var tenantId = tenantContext.TenantId;
        var noteRole = authorRole.Value;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                // Each side's notes are counted under the workout's row lock, so two notes at once never pass the cap
                // together (TRN-009, T8). The lock moves no version: an open player saves on as before. Under it the
                // workout is read again, so a discard that won the lock first leaves no note behind it (ADR 0042).
                var removed = await dbContext.Database.SqlQuery<bool>(
                    $"""SELECT "RemovedAtUtc" IS NOT NULL AS "Value" FROM training."WorkoutExecutions" WHERE "TenantId" = {tenantId} AND "Id" = {execution.Id} FOR UPDATE /* workout-note */""")
                    .ToListAsync(cancellationToken);
                if (removed is not [false])
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return NotFound();
                }

                var written = await dbContext.WorkoutNotes.CountAsync(
                    item => item.WorkoutExecutionId == execution.Id && item.AuthorRole == noteRole,
                    cancellationToken);
                if (written >= WorkoutNote.MaximumPerAuthorRole)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return Conflict(
                        WorkoutNote.LimitCode,
                        noteRole == WorkoutNoteAuthorRole.Client
                            ? $"You've added {WorkoutNote.MaximumPerAuthorRole} notes to this workout, the most it holds."
                            : $"Coaches have added {WorkoutNote.MaximumPerAuthorRole} notes to this workout, the most it holds.");
                }

                var note = WorkoutNote.Create(
                    tenantId,
                    execution.Id,
                    request.ExercisePerformanceId,
                    userId,
                    noteRole,
                    request.Text);
                dbContext.WorkoutNotes.Add(note);
                await QueueWorkoutNoteNoticeAsync(execution, note, cancellationToken);
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return SuccessWorkout(execution);
            });
        }
        catch (ArgumentException exception)
        {
            return Invalid("note", exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (
            request.ExercisePerformanceId is not null && IsForeignKeyViolation(exception))
        {
            // The exercise left a workout of one's own between the read and this write (TRN-033).
            return Invalid("exercisePerformanceId", "The exercise does not belong to this workout.");
        }
    }

    /// <summary>
    /// Tells the other side of a workout about a note on it, in-app (ADR 0036): a coach's note goes to
    /// the client, a client's note to the coach who has the client. Never the note's text.
    /// </summary>
    private async Task QueueWorkoutNoteNoticeAsync(
        WorkoutExecution execution,
        WorkoutNote note,
        CancellationToken cancellationToken)
    {
        // A workout of one's own names no program or session for a notice to open (TRN-033), and only its client
        // writes in it: a note there tells nobody.
        if (execution.MesocycleId is not { } mesocycleId || execution.TrainingSessionId is not { } sessionId)
        {
            return;
        }

        var client = await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.Id == execution.ClientProfileId)
            .Select(item => new { item.UserId, item.AssignedCoachUserId, item.IsSelfDirected })
            .SingleOrDefaultAsync(cancellationToken);
        var fromCoach = note.AuthorRole == WorkoutNoteAuthorRole.Coach;
        if (client is null || (fromCoach ? client.UserId : client.AssignedCoachUserId) is not { } recipient ||
            recipient == note.AuthorUserId)
        {
            return;
        }

        // A self-directed trainee's note is their own record (CLI-026): nobody coaches them, so it reaches no
        // staff inbox, unless Max coaches them today (notes plan N9c5), when it reaches their coach as a coach's
        // client's does. Only a self-directed profile pays for that read. A note the house's staff write still reaches
        // the trainee, from TB Gym when nobody coaches them (NOT-006), from their coach on Max.
        var uncoached = await houseTiers.UncoachedTraineeAsync(
            execution.ClientProfileId, client.IsSelfDirected, cancellationToken);
        if (!fromCoach && uncoached)
        {
            return;
        }

        TrainingNotices.WorkoutNote(
            dbContext,
            tenantContext.TenantId,
            await WorkspaceRelationshipNotices.TenantTimeZoneAsync(dbContext, tenantContext.TenantId, cancellationToken),
            recipient,
            fromCoach,
            execution.ClientProfileId,
            mesocycleId,
            sessionId,
            execution.Id,
            note.Id,
            uncoached,
            clock.UtcNow);
    }

    public async Task<ExerciseHistoryPage?> GetExerciseHistoryAsync(
        Guid clientProfileId,
        Guid exerciseId,
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        if (!await dbContext.ClientProfiles.AsNoTracking()
                .AnyAsync(item => item.Id == clientProfileId, cancellationToken))
        {
            return null;
        }

        // The coach's reading (STR-016): a set under the lift prescribed or the one done, estimated by the RTS chart or
        // Epley. The trainee's own read counts it under the lift done alone (STR-028).
        var (total, rows) = await ReadExerciseSetsAsync(
            clientProfileId, exerciseId, underLiftDoneOnly: false, skip, take, cancellationToken);
        var epley = new EpleyOneRepMaxEstimator();
        var items = rows.Select(item =>
        {
            var (estimate, method) = EstimateLoggedMax(item.Set, epley);
            return HistoryItem(item, estimate, method);
        }).ToArray();
        return new ExerciseHistoryPage(total, skip, take, items);
    }

    /// <summary>
    /// One lift's sets of a client's finished workouts, as both lift histories list them: completed, holding reps, a
    /// weight or a time (a discarded or removed workout is never finished), under the lift prescribed or the one done,
    /// or, for <paramref name="underLiftDoneOnly"/>, under the lift done alone as records count it; how many, then a page
    /// newest first by the day each workout was done (`WorkoutDay` v1, T8), the latest started first on one day.
    /// </summary>
    private async Task<(int Total, List<ExerciseSetRow> Rows)> ReadExerciseSetsAsync(
        Guid clientProfileId,
        Guid exerciseId,
        bool underLiftDoneOnly,
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        var query =
            from set in dbContext.WorkoutSetPerformances.AsNoTracking()
            join performance in dbContext.WorkoutExercisePerformances.AsNoTracking()
                on new { set.TenantId, Id = set.WorkoutExercisePerformanceId }
                equals new { performance.TenantId, performance.Id }
            join execution in dbContext.WorkoutExecutions.AsNoTracking()
                on new { performance.TenantId, Id = performance.WorkoutExecutionId }
                equals new { execution.TenantId, execution.Id }
            where execution.ClientProfileId == clientProfileId &&
                  execution.Status == WorkoutExecutionStatus.Completed &&
                  set.IsCompleted &&
                  (set.ActualLoad != null || set.ActualRepetitions != null || set.ActualDurationSeconds != null)
            select new ExerciseSetRow { Execution = execution, Performance = performance, Set = set };
        query = underLiftDoneOnly
            ? query.Where(item => item.Performance.ActualExerciseId == exerciseId)
            : query.Where(item =>
                item.Performance.PrescribedExerciseId == exerciseId || item.Performance.ActualExerciseId == exerciseId);
        var total = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderByDescending(item => item.Execution.StartedOn)
            .ThenByDescending(item => item.Execution.StartedAtUtc)
            .ThenByDescending(item => item.Execution.Id)
            .ThenBy(item => item.Performance.Position)
            .ThenBy(item => item.Set.Position)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);
        return (total, rows);
    }

    /// <summary>A listed set with its estimate and the formula behind it, as both lift histories send one.</summary>
    private static ExerciseHistoryItem HistoryItem(ExerciseSetRow item, decimal? estimate, string? method) =>
        new(
            item.Execution.Id,
            item.Execution.StartedOn,
            item.Performance.PrescribedExerciseId,
            item.Performance.ActualExerciseId,
            item.Performance.WasSubstituted,
            item.Set.ActualRepetitions,
            item.Set.ActualLoad,
            item.Set.ActualLoadUnit,
            item.Set.ActualRpe,
            item.Set.ActualRpe is null ? null : TrainingExertion.RirFromRpe(item.Set.ActualRpe.Value),
            estimate,
            method,
            item.Set.ActualLoad is not null && item.Set.ActualRepetitions is not null
                ? item.Set.ActualLoad * item.Set.ActualRepetitions
                : null,
            item.Set.ClientNote,
            // A hold's or cardio's time, which has no estimate and no volume (TRN-055, STR-016): it holds no reps.
            item.Set.ActualDurationSeconds,
            item.Performance.LoggedAs);

    /// <summary>One set of a lift history with its exercise in the workout and the workout.</summary>
    private sealed class ExerciseSetRow
    {
        public required WorkoutExecution Execution { get; init; }

        public required WorkoutExercisePerformance Performance { get; init; }

        public required WorkoutSetPerformance Set { get; init; }
    }

    /// <summary>
    /// The max one logged set implies, and the formula that read it (TRAIN-4): a set with an RPE the RTS chart
    /// covers is read on the chart, as STR-011 works a max out from week 1's weight; any other set of 1 to 12 reps
    /// with a weight by Epley. A set that neither covers has no estimate.
    /// </summary>
    private static (decimal? Value, string? Method) EstimateLoggedMax(
        WorkoutSetPerformance set,
        EpleyOneRepMaxEstimator epley)
    {
        if (set.ActualLoad is not ({ } load and > 0m and <= 2_000m) || set.ActualLoadUnit is not { } unit ||
            set.ActualRepetitions is not ({ } repetitions and >= 1 and <= 12))
        {
            return (null, null);
        }

        if (set.ActualRpe is { } rpe &&
            RpeChartMaxEstimator.TryEstimate(load, repetitions, rpe, ToStrengthUnit(unit)) is { } chart)
        {
            return (chart.Value, chart.StrategyKey);
        }

        return (epley.Estimate(load, repetitions), EpleyOneRepMaxEstimator.Key);
    }

    private async Task<ClientProfile?> FindSelfClientAsync(CancellationToken cancellationToken) =>
        currentUser.UserId is not { } userId
            ? null
            : await dbContext.ClientProfiles.CurrentFor(userId).SingleOrDefaultAsync(cancellationToken);

    private Task<FeatureAccessDecision> GetTrainingAccessAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken) =>
        featureAccessService.EvaluateAsync(
            tenantContext.TenantId,
            clientProfileId,
            CoachingFeature.Training,
            cancellationToken);

    /// <summary>
    /// Today's training access as a coach's reads of the client see it (TRN-023): open as well before
    /// a booked plan begins, keeping the plan's own reason so the page can say when it starts.
    /// </summary>
    private async Task<FeatureAccessDecision> GetCoachTrainingAccessAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var access = await GetTrainingAccessAsync(clientProfileId, cancellationToken);
        return !access.IsAllowed &&
               CoachTrainingReadPolicy.Opens(access, await GetTenantTodayAsync(cancellationToken))
            ? access with { IsAllowed = true }
            : access;
    }

    /// <summary>
    /// The same access for the staff's reads alone, which also open a former client's record to its keeper, read-only
    /// (TRN-023, the review fix plan's F10): an ended profile answers <c>MembershipInactive</c>, kept as the reason, and
    /// <c>Kept</c> says so, since a former client has no coming session for a read to say where a lift stands. A write
    /// never asks this; it is refused 409 <c>client_released</c> first.
    /// </summary>
    private async Task<(FeatureAccessDecision Access, bool Kept)> GetCoachTrainingReadAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var access = await GetCoachTrainingAccessAsync(clientProfileId, cancellationToken);
        return !access.IsAllowed && await coachClientScope.KeepsFormerRecordAsync(clientProfileId, cancellationToken)
            ? (access with { IsAllowed = true }, true)
            : (access, false);
    }

    /// <summary>
    /// Why the signed-in client may not use this workout, or null when they may. Another client's
    /// workout answers as a missing one (audit SEC-7, ADR 0026); their own is refused only while their
    /// training is closed.
    /// </summary>
    private Task<TrainingCommandResult?> ClientExecutionRefusalAsync(
        WorkoutExecution execution,
        CancellationToken cancellationToken) =>
        ClientExecutionRefusalAsync(execution, finishing: false, cancellationToken);

    private async Task<TrainingCommandResult?> ClientExecutionRefusalAsync(
        WorkoutExecution execution,
        bool finishing,
        CancellationToken cancellationToken) =>
        (await ClientExecutionCheckAsync(execution, finishing, cancellationToken)).Refusal;

    /// <summary>
    /// The same check, keeping the client and the access it read when it lets the write through, so a write that answers
    /// with records knows whom they reach (TRN-019) without reading either again.
    /// </summary>
    private async Task<(TrainingCommandResult? Refusal, RecordReader? Reader)> ClientExecutionCheckAsync(
        WorkoutExecution execution,
        bool finishing,
        CancellationToken cancellationToken)
    {
        var client = await FindSelfClientAsync(cancellationToken);
        if (client is null || client.Id != execution.ClientProfileId)
        {
            return (NotFound(), null);
        }

        // A workout the client took out of their record is gone from every read, so every write answers as for a
        // missing one (ADR 0042).
        if (execution.IsRemoved)
        {
            return (NotFound(), null);
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return (new TrainingCommandResult(TrainingCommandStatus.Forbidden), null);
        }

        // A program's workout in the house stays shut once the program's own plan stops granting (TRN-034).
        if (!finishing && execution.MesocycleId is { } mesocycleId &&
            await dbContext.TrainingMesocycles.AsNoTracking()
                .Where(item => item.Id == mesocycleId)
                .Select(item => (Guid?)item.EnrollmentId)
                .SingleOrDefaultAsync(cancellationToken) is { } enrollmentId &&
            await HouseProgramPlanClosedAsync(enrollmentId, cancellationToken))
        {
            return (ProgramPlanClosed(), null);
        }

        return (null, new RecordReader(client, access));
    }

    private async Task<TrainingMesocycle?> LoadMesocycleBySessionAsync(
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var mesocycleId = await (
            from session in dbContext.TrainingSessions.AsNoTracking()
            join week in dbContext.MesocycleWeeks.AsNoTracking()
                on new { session.TenantId, Id = session.MesocycleWeekId }
                equals new { week.TenantId, week.Id }
            where session.Id == sessionId
            select (Guid?)week.MesocycleId)
            .SingleOrDefaultAsync(cancellationToken);
        return mesocycleId is null
            ? null
            : await LoadMesocycleAsync(mesocycleId.Value, tracking: true, cancellationToken);
    }

    /// <summary>
    /// The newest notes of each workout, in one query, oldest first (TRN-009, trainee fix plan T8): a client's read
    /// carries at most <see cref="WorkoutNote.NewestRead"/> a workout, however many an older workout holds.
    /// </summary>
    private async Task<IReadOnlyList<WorkoutNote>> ReadNewestNotesAsync(
        Guid[] workoutExecutionIds,
        CancellationToken cancellationToken)
    {
        if (workoutExecutionIds.Length == 0)
        {
            return [];
        }

        var pages = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(execution => workoutExecutionIds.Contains(execution.Id))
            .Select(execution => dbContext.WorkoutNotes
                .Where(note => note.WorkoutExecutionId == execution.Id)
                .OrderByDescending(note => note.CreatedAtUtc)
                .ThenByDescending(note => note.Id)
                .Take(WorkoutNote.NewestRead)
                .ToList())
            .ToListAsync(cancellationToken);
        return [.. pages.SelectMany(page => page).OrderBy(note => note.CreatedAtUtc).ThenBy(note => note.Id)];
    }

    private async Task<WorkoutExecution?> LoadExecutionAsync(
        Guid id,
        bool tracking,
        CancellationToken cancellationToken)
    {
        var query = dbContext.WorkoutExecutions
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.ApprovedAlternatives)
            .Include(item => item.Exercises).ThenInclude(item => item.Media)
            .AsSplitQuery();
        return tracking
            ? await query.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            : await query.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
    }

    /// <summary>
    /// Last time (TRN-029, trainee fix plan T8) of lifts logged in reps and a weight, as every program's exercise and a
    /// coach's workout's are (TRN-055): <see cref="LoadPreviousPerformancesByWayAsync"/> read for that way alone.
    /// </summary>
    private async Task<IReadOnlyDictionary<Guid, PreviousExercisePerformanceView>> LoadPreviousPerformancesAsync(
        Guid clientProfileId,
        DateOnly beforeDay,
        IReadOnlyList<Guid> exerciseIds,
        CancellationToken cancellationToken) =>
        (await LoadPreviousPerformancesByWayAsync(
            clientProfileId,
            beforeDay,
            exerciseIds,
            SetLogging.Reps,
            cancellationToken))
        .ToDictionary(item => item.Key.ExerciseId, item => item.Value);

    /// <summary>
    /// Last time (TRN-029, trainee fix plan T8; by way since CX36a2, the lead's call L362): for each lift and way it was
    /// logged in, the latest day before <paramref name="beforeDay"/> that holds a logged set of it logged that way, a set
    /// ticked with reps, a weight or a time (reps alone count), each workout on the day it was done (`WorkoutDay` v1), so
    /// a lift skipped or ticked empty in its latest workout does not hide the one before, and a plank logged in reps never
    /// stands as a held plank's last time. On one day the workout started last wins. Its best set is the longest on a hold
    /// or cardio, else the heaviest loaded one, else the one with the most reps. <paramref name="onlyWay"/> reads one way.
    /// </summary>
    private async Task<IReadOnlyDictionary<(Guid ExerciseId, SetLogging Way), PreviousExercisePerformanceView>>
        LoadPreviousPerformancesByWayAsync(
            Guid clientProfileId,
            DateOnly beforeDay,
            IReadOnlyList<Guid> exerciseIds,
            SetLogging? onlyWay,
            CancellationToken cancellationToken)
    {
        var candidates =
            from performance in dbContext.WorkoutExercisePerformances.AsNoTracking()
            join execution in dbContext.WorkoutExecutions.AsNoTracking()
                on new { performance.TenantId, Id = performance.WorkoutExecutionId }
                equals new { execution.TenantId, execution.Id }
            where execution.ClientProfileId == clientProfileId &&
                  execution.Status == WorkoutExecutionStatus.Completed &&
                  execution.StartedOn < beforeDay &&
                  exerciseIds.Contains(performance.ActualExerciseId) &&
                  performance.Sets.Any(set =>
                      set.IsCompleted &&
                      (set.ActualLoad != null || set.ActualRepetitions != null || set.ActualDurationSeconds != null))
            select new { Performance = performance, Execution = execution };
        if (onlyWay is { } way)
        {
            candidates = candidates.Where(item => item.Performance.LoggedAs == way);
        }

        var latestDays =
            from item in candidates
            group item by new { item.Performance.ActualExerciseId, item.Performance.LoggedAs }
            into grouped
            select new
            {
                ExerciseId = grouped.Key.ActualExerciseId,
                Way = grouped.Key.LoggedAs,
                Day = grouped.Max(item => item.Execution.StartedOn),
            };
        var rows = await (
            from item in candidates
            join latest in latestDays
                on new
                {
                    ExerciseId = item.Performance.ActualExerciseId,
                    Way = item.Performance.LoggedAs,
                    Day = item.Execution.StartedOn,
                }
                equals new { latest.ExerciseId, latest.Way, latest.Day }
            // The longest time first (only a hold or cardio holds one), then a loaded set, then the heaviest, then the
            // most reps: PostgreSQL sorts a null first when descending.
            let best = item.Performance.Sets
                .Where(set =>
                    set.IsCompleted &&
                    (set.ActualLoad != null || set.ActualRepetitions != null || set.ActualDurationSeconds != null))
                .OrderByDescending(set => set.ActualDurationSeconds ?? -1)
                .ThenByDescending(set => set.ActualLoad != null)
                .ThenByDescending(set => set.ActualLoad ?? 0m)
                .ThenByDescending(set => set.ActualRepetitions ?? -1)
                .ThenBy(set => set.Position)
                .FirstOrDefault()
            where best != null
            orderby item.Execution.StartedAtUtc descending, item.Execution.Id descending, item.Performance.Position
            select new
            {
                item.Performance.ActualExerciseId,
                item.Performance.LoggedAs,
                item.Execution.StartedOn,
                best!.ActualLoad,
                best.ActualLoadUnit,
                best.ActualRepetitions,
                best.ActualRpe,
                best.ActualDurationSeconds,
                Sets = item.Performance.Sets
                    .Where(set => set.IsCompleted)
                    .OrderBy(set => set.Position)
                    .Select(set => new PreviousSetPerformanceView(
                        set.Position, set.ActualRepetitions, set.ActualLoad,
                        set.ActualLoadUnit, set.ActualRpe, set.ActualDurationSeconds))
                    .ToArray(),
            })
            .ToListAsync(cancellationToken);
        return rows.GroupBy(item => (item.ActualExerciseId, item.LoggedAs))
            .ToDictionary(
                group => group.Key,
                group =>
                {
                    var item = group.First();
                    return new PreviousExercisePerformanceView(
                        item.StartedOn,
                        item.ActualLoad,
                        // A unit names a load: a set of reps alone brings none (TRN-016).
                        item.ActualLoad is null ? null : item.ActualLoadUnit,
                        item.ActualRepetitions,
                        item.ActualRpe,
                        item.Sets,
                        item.ActualDurationSeconds);
                });
    }

    /// <summary>
    /// A workout's sets, volume, records and the lines it started against what finished before it began (TRN-019), as
    /// the finish screen and the past workout's page show them to the signed-in client.
    /// </summary>
    private async Task<WorkoutFinishSummaryView> BuildFinishSummaryAsync(
        WorkoutExecution execution,
        RecordReader reader,
        CancellationToken cancellationToken)
    {
        var marks = await WorkoutRecordsReader.ReadMarksAsync(dbContext, execution, cancellationToken);
        var summary = SummarizeWorkout(execution, marks.Records);
        return new WorkoutFinishSummaryView(
            WorkoutDurationSeconds(execution), summary.CompletedSetCount, summary.TotalSetCount,
            summary.Volume, await ShownToAsync(summary.PersonalRecords, reader, cancellationToken),
            ToStartingLineViews(execution, marks.StartingLines));
    }

    /// <summary>The lines a workout started, each named as its records name the exercise: by its strongest set's row.</summary>
    private static WorkoutStartingLineView[] ToStartingLineViews(
        WorkoutExecution execution,
        IReadOnlyList<StartingLine> lines)
    {
        if (lines.Count == 0)
        {
            return [];
        }

        var names = execution.Exercises
            .SelectMany(exercise => exercise.Sets.Select(set => (set.Id, exercise.ActualExerciseName)))
            .ToDictionary(item => item.Id, item => item.ActualExerciseName);
        return lines.Select(line => new WorkoutStartingLineView(
                line.Line.ExerciseId,
                names[line.StrongestSetId],
                line.Line.Unit,
                line.SetCount,
                line.Repetitions,
                line.Load))
            .ToArray();
    }

    /// <summary>
    /// The record a saved set set, or null: the finish summary's answer for that one set (TRN-019). The workout's sets
    /// of the lift actually done are read in its order, whichever of its exercises they sit under, against the grouped
    /// bests of the workouts finished before it began. A set the rule does not count asks the database nothing.
    /// </summary>
    private async Task<SetRecord?> SavedSetRecordAsync(
        WorkoutExecution execution,
        WorkoutSetPerformance saved,
        CancellationToken cancellationToken)
    {
        var exercise = execution.Exercises.Single(item => item.Sets.Any(set => set.Id == saved.Id));
        var performed = new PerformedSet(saved.Id, exercise.ActualExerciseId, saved.ActualRepetitions, saved.ActualLoad,
            saved.ActualLoadUnit, saved.IsCompleted);
        if (StrengthRecords.LineOf(performed) is null)
        {
            return null;
        }

        var records = await WorkoutRecordsReader.ReadAsync(
            dbContext, execution, exercise.ActualExerciseId, cancellationToken);
        return records.SingleOrDefault(item => item.SetId == saved.Id);
    }

    private static ClientWorkoutView ToClientWorkout(
        Guid mesocycleId,
        TrainingSession session,
        IReadOnlyDictionary<Guid, string> names,
        IReadOnlyDictionary<Guid, PreviousExercisePerformanceView> previous,
        IReadOnlyDictionary<Guid, ClientWeightNoteView> weightNotes,
        IReadOnlyDictionary<(Guid MesocycleId, Guid ExerciseId), string> instructions,
        IReadOnlyDictionary<Guid, SetMaxShare> maxShares,
        bool askSetEffort) =>
        new(
            session.Id,
            mesocycleId,
            null,
            session.Name,
            session.CoachNotes,
            null,
            session.Exercises.OrderBy(item => item.Position).Select(exercise => new ClientExerciseView(
                exercise.Id,
                null,
                exercise.ExerciseId,
                exercise.ExerciseNameSnapshot,
                exercise.ExerciseId,
                exercise.ExerciseNameSnapshot,
                false,
                exercise.ModificationPolicy,
                exercise.Alternatives.Select(item => new ExerciseAlternativeOptionView(
                    item.ExerciseId,
                    names.GetValueOrDefault(item.ExerciseId, "Unavailable exercise"))).ToArray(),
                exercise.CoachNotes,
                exercise.Media.OrderBy(item => item.DisplayOrder).Select(item => item.MediaAssetId).ToArray(),
                previous.GetValueOrDefault(exercise.ExerciseId),
                exercise.Sets.OrderBy(item => item.Position)
                    .Select(set => ToClientSet(set, MaxShareOf(mesocycleId, set, maxShares))).ToArray(),
                weightNotes.GetValueOrDefault(exercise.Id),
                instructions.GetValueOrDefault((mesocycleId, exercise.ExerciseId)))).ToArray(),
            [],
            null,
            AskSetEffort: askSetEffort);

    /// <summary>
    /// A program's workout as the client reads it; a workout of one's own is an <c>OwnWorkoutView</c>. Whether its program
    /// asks how hard each set felt is read from the program now (TRN-023, review plan F7), so a change shows at once.
    /// </summary>
    private static ClientWorkoutView ToClientWorkout(
        WorkoutExecution execution,
        IReadOnlyList<WorkoutNote> notes,
        IReadOnlyDictionary<Guid, string> names,
        IReadOnlyDictionary<Guid, PreviousExercisePerformanceView> previous,
        IReadOnlyDictionary<Guid, ClientWeightNoteView> weightNotes,
        IReadOnlyDictionary<(Guid MesocycleId, Guid ExerciseId), string> instructions,
        IReadOnlyDictionary<Guid, SetMaxShare> maxShares,
        bool askSetEffort) =>
        new(
            execution.TrainingSessionId ?? throw new InvalidOperationException("A workout of one's own has no session."),
            execution.MesocycleId ?? throw new InvalidOperationException("A workout of one's own has no program."),
            execution.Id,
            execution.SessionNameSnapshot,
            execution.SessionCoachNotesSnapshot,
            execution.Status,
            execution.Exercises.OrderBy(item => item.Position).Select(exercise => new ClientExerciseView(
                exercise.ExercisePrescriptionId ?? Guid.Empty,
                exercise.Id,
                exercise.PrescribedExerciseId,
                exercise.PrescribedExerciseName,
                exercise.ActualExerciseId,
                exercise.ActualExerciseName,
                exercise.WasSubstituted,
                exercise.ModificationPolicySnapshot,
                exercise.ApprovedAlternatives.Select(item => new ExerciseAlternativeOptionView(
                    item.ExerciseId,
                    names.GetValueOrDefault(item.ExerciseId, "Unavailable exercise"))).ToArray(),
                exercise.CoachNotesSnapshot,
                exercise.Media.OrderBy(item => item.DisplayOrder).Select(item => item.MediaAssetId).ToArray(),
                previous.GetValueOrDefault(exercise.ActualExerciseId),
                exercise.Sets.OrderBy(item => item.Position)
                    .Select(set => ToClientSet(set, MaxShareOf(execution, exercise, set, maxShares))).ToArray(),
                exercise.WasSubstituted || exercise.ExercisePrescriptionId is not { } prescriptionId
                    ? null
                    : weightNotes.GetValueOrDefault(prescriptionId),
                execution.MesocycleId is { } programId
                    ? instructions.GetValueOrDefault((programId, exercise.ActualExerciseId))
                    : null,
                exercise.LoggedAs)).ToArray(),
            notes.Select(ToView).ToArray(),
            execution.Version,
            execution.StartedAtUtc,
            FinishedDurationSeconds(execution),
            askSetEffort);

    private static ClientSetView ToClientSet(SetPrescription set, ClientSetMaxShareView? maxShare) =>
        new(
            set.Id,
            null,
            set.Position,
            set.SetType,
            set.RepetitionsMinimum,
            set.RepetitionsMaximum,
            set.PrescribedLoad ?? set.DirectLoad,
            set.LoadUnit,
            set.LoadStrategy,
            set.LoadStep,
            set.TargetRpe,
            set.TargetRpe is null ? null : TrainingExertion.RirFromRpe(set.TargetRpe.Value),
            set.RestSeconds,
            set.Tempo,
            set.CoachNotes,
            null,
            null,
            null,
            null,
            null,
            false,
            null,
            maxShare);

    private static ClientSetView ToClientSet(WorkoutSetPerformance set, ClientSetMaxShareView? maxShare) =>
        new(
            set.SetPrescriptionId ?? Guid.Empty,
            set.Id,
            set.Position,
            set.SetTypeSnapshot,
            set.PrescribedRepetitionsMinimum,
            set.PrescribedRepetitionsMaximum,
            set.PrescribedLoad,
            set.PrescribedLoadUnit,
            set.LoadStrategySnapshot,
            set.PrescribedLoadStep,
            set.PrescribedTargetRpe,
            set.PrescribedTargetRpe is null ? null : TrainingExertion.RirFromRpe(set.PrescribedTargetRpe.Value),
            set.PrescribedRestSeconds,
            set.PrescribedTempo,
            set.CoachNotesSnapshot,
            set.ActualRepetitions,
            set.ActualLoad,
            set.ActualLoadUnit,
            set.ActualRpe,
            set.ActualRpe is null ? null : TrainingExertion.RirFromRpe(set.ActualRpe.Value),
            set.IsCompleted,
            set.ClientNote,
            maxShare,
            set.ActualDurationSeconds);

    private static WorkoutNoteView ToView(WorkoutNote note) =>
        new(
            note.Id,
            note.WorkoutExercisePerformanceId,
            note.AuthorUserId,
            note.AuthorRole,
            note.Text,
            note.CreatedAtUtc);

    private static decimal? CanonicalRpe(decimal? rpe, decimal? rir)
    {
        if (rpe is not null && rir is not null)
        {
            throw new ArgumentException("Record RPE or RIR, not both.");
        }

        return rpe is { } direct
            ? TrainingExertion.ValidateRpe(direct)
            : rir is { } reserve ? TrainingExertion.RpeFromRir(reserve) : null;
    }

    private static TrainingCommandResult SuccessWorkout(
        WorkoutExecution execution,
        WorkoutFinishSummaryView? summary = null) =>
        new(
            TrainingCommandStatus.Success,
            WorkoutExecution: new WorkoutExecutionView(
                execution.Id,
                execution.Status,
                execution.StartedAtUtc,
                execution.CompletedAtUtc,
                execution.Version,
                summary));

    private static TrainingCommandResult SuccessSet(
        WorkoutExecution execution,
        WorkoutSetPerformance set,
        SetRecord? record,
        bool showEstimate) =>
        new(
            TrainingCommandStatus.Success,
            SetSave: new WorkoutSetSaveView(
                execution.Id,
                execution.Version,
                set.Id,
                set.ActualRepetitions,
                set.ActualLoad,
                set.ActualLoadUnit,
                set.ActualRpe,
                set.ActualRpe is null ? null : TrainingExertion.RirFromRpe(set.ActualRpe.Value),
                set.IsCompleted,
                set.ClientNote,
                record is not null,
                StrengthRecords.Key,
                StrengthRecords.Version,
                record?.Kind,
                showEstimate ? record?.Strength : null,
                set.ActualDurationSeconds));

    /// <summary>A session on today's list, and whether its program asks how hard each set felt (TRN-023, review plan F7).</summary>
    private sealed record TodayScheduleRow(Guid MesocycleId, Guid SessionId, bool AskSetEffort);


    private sealed record ScheduledSession(Guid MesocycleId, TrainingSession Session, bool AskSetEffort);
}
