using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed partial class TrainingApplicationService
{
    private const int UnfinishedPageSize = 5;
    private const int WorkoutNotesPageSize = 50;
    private const int UpcomingLookAheadDays = 90;

    public async Task<ClientTrainingUpcomingView> GetUpcomingAsync(
        int skip,
        CancellationToken cancellationToken)
    {
        var calendar = await CalendarAsync(cancellationToken);
        var timeZoneId = calendar.TimeZoneId;
        var today = calendar.Today;
        var through = today.AddDays(UpcomingLookAheadDays);
        var client = await FindSelfClientAsync(cancellationToken);
        var access = client is null ? null : await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (client is null || access is not { IsAllowed: true })
        {
            return new(false, (access?.Reason ?? FeatureAccessReason.MembershipInactive).ToString(),
                today, timeZoneId, false, false, through, null, [], null, null);
        }

        // A house program whose own plan no longer grants is neither had nor coming (TRN-034).
        var openPrograms = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == client.Id && item.EndDateExclusive > today &&
                item.Status != MesocycleStatus.Cancelled && item.Status != MesocycleStatus.Completed)
            .Select(item => item.Id)
            .Take(8)
            .ToArrayAsync(cancellationToken);
        var closedPrograms = await HouseProgramsClosedAsync(openPrograms, cancellationToken);
        var hasProgram = openPrograms.Any(id => !closedPrograms.Contains(id));
        var coverage = hasProgram
            ? await GetTodayCoverageAsync(client.Id, today, cancellationToken)
            : new TodayTrainingCoverageView(null, null);

        // Primary blocks cannot overlap; each has at most 52 weeks. Across a 90-day window
        // even boundary-spanning blocks fit under 128 week rows. Only metadata is read here.
        var weeks = await (
            from week in dbContext.MesocycleWeeks.AsNoTracking()
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { week.TenantId, Id = week.MesocycleId } equals new { block.TenantId, block.Id }
            where block.ClientProfileId == client.Id && block.EndDateExclusive > today &&
                block.StartDate <= through && block.Status != MesocycleStatus.Cancelled &&
                block.Status != MesocycleStatus.Completed && week.IsPublished
            orderby block.StartDate, week.WeekNumber
            select new { week.Id, BlockId = block.Id, block.StartDate, block.EndDateExclusive, week.WeekNumber,
                block.TimeZoneId, block.RevealAllWeeks })
            .Take(128).ToListAsync(cancellationToken);
        // A house program whose own plan no longer grants has nothing coming (TRN-034).
        var closedBlocks = await HouseProgramsClosedAsync(
            weeks.Select(item => item.BlockId).Distinct().ToArray(), cancellationToken);
        weeks = weeks.Where(item => !closedBlocks.Contains(item.BlockId)).ToList();
        var shownEarly = await ProgramsShownEarlyAsync(client.Id, access, today,
            weeks.Select(item => (item.BlockId, item.RevealAllWeeks, item.StartDate, item.EndDateExclusive)),
            cancellationToken);
        var visibleWeekIds = weeks.Where(item => TrainingCalendarPolicy.GetWeekAvailability(
                item.StartDate, item.WeekNumber, item.TimeZoneId, clock.UtcNow,
                RevealCounts(item.BlockId, item.RevealAllWeeks, item.StartDate, today, shownEarly), true).IsVisible)
            .Select(item => item.Id).ToArray();
        var hasVisibleSessions = await dbContext.TrainingSessions.AsNoTracking()
            .AnyAsync(item => visibleWeekIds.Contains(item.MesocycleWeekId), cancellationToken);
        // What comes next is a session not started yet: one done early, or open, is not next again (TRN-020, T8).
        var next = await dbContext.TrainingSessions.AsNoTracking()
            .Where(item => visibleWeekIds.Contains(item.MesocycleWeekId) && !item.HasStarted &&
                item.ScheduledDate > today && item.ScheduledDate <= through)
            .OrderBy(item => item.ScheduledDate).ThenBy(item => item.Position).ThenBy(item => item.Id)
            .Select(item => new UpcomingTrainingSessionView(item.Id, item.ScheduledDate, item.Name, null))
            .FirstOrDefaultAsync(cancellationToken);
        // A trainee of the house: the starter's next when the starter is the day's, and a program's session still here
        // (CX14a); nothing more is asked for anyone else.
        var (traineeNext, stillHere) = await TraineeUpcomingAsync(
            client, calendar, coverage.ActiveBlock is not null, hasProgram, visibleWeekIds, next, cancellationToken);
        next = traineeNext;

        // Page metadata before loading any exercise trees. Hidden rows never contribute content;
        // the cursor advances over them so they cannot prevent a later visible workout being read.
        var candidates = await (
            from execution in dbContext.WorkoutExecutions.AsNoTracking()
            join session in dbContext.TrainingSessions.AsNoTracking()
                on new { execution.TenantId, Id = execution.TrainingSessionId } equals new { session.TenantId, Id = (Guid?)session.Id }
            join week in dbContext.MesocycleWeeks.AsNoTracking()
                on new { session.TenantId, Id = session.MesocycleWeekId } equals new { week.TenantId, week.Id }
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { week.TenantId, Id = week.MesocycleId } equals new { block.TenantId, block.Id }
            where execution.ClientProfileId == client.Id && execution.Status == WorkoutExecutionStatus.InProgress &&
                execution.ScheduledDateSnapshot < today && block.Status != MesocycleStatus.Cancelled &&
                block.Status != MesocycleStatus.Completed && week.IsPublished
            orderby execution.ScheduledDateSnapshot, execution.Id
            select new { execution.Id, BlockId = block.Id, block.StartDate, week.WeekNumber, block.TimeZoneId, block.RevealAllWeeks })
            .Skip(skip).Take(UnfinishedPageSize + 1).ToListAsync(cancellationToken);
        var closedUnfinished = await HouseProgramsClosedAsync(
            candidates.Take(UnfinishedPageSize).Select(item => item.BlockId).Distinct().ToArray(), cancellationToken);
        var visibleIds = candidates.Take(UnfinishedPageSize).Where(candidate => !closedUnfinished.Contains(candidate.BlockId) &&
            TrainingCalendarPolicy.GetWeekAvailability(candidate.StartDate, candidate.WeekNumber,
                candidate.TimeZoneId, clock.UtcNow, candidate.RevealAllWeeks, true).IsVisible)
            .Select(item => item.Id).ToArray();
        // TRN-040 (trainee plan CX20a2): in the house, a program's workout left open when that program's own plan stopped
        // granting comes first on the first page, finish-only, whatever its day. The list above drops a closed block's
        // workouts, so none is listed twice, and its cursor counts it alone.
        var finishOnly = skip == 0 && calendar.IsHouse
            ? await FinishOnlyWorkoutsAsync(client.Id, today, cancellationToken)
            : [];
        var programNames = finishOnly.ToDictionary(item => item.Id, item => item.ProgramName);
        var unfinished = (await ReadWorkoutDetailsAsync(
                [.. finishOnly.Select(item => item.Id), .. visibleIds.Where(id => !programNames.ContainsKey(id))],
                0,
                cancellationToken,
                clientRead: true))
            .Select(item => item.Workout.WorkoutExecutionId is { } id && programNames.TryGetValue(id, out var programName)
                ? item with { FinishOnly = true, ProgramName = programName }
                : item)
            .ToArray();
        return new(true, access.Reason.ToString(), today, timeZoneId, hasProgram, hasVisibleSessions, through,
            next, unfinished, candidates.Count > UnfinishedPageSize ? skip + UnfinishedPageSize : null, coverage, stillHere);
    }

    /// <summary>The tag of Upcoming's one read of a program's workouts left open when its plan stopped (TRN-040).</summary>
    internal const string FinishOnlyTag = "Upcoming: a program's workouts left open when its plan stopped";

    /// <summary>
    /// The client's program workouts in progress whose program has begun and whose own plan does not grant Training
    /// today, oldest first (the day planned, then the id), five at most, each with its program's name: one query, the plan
    /// checked in it as <see cref="HouseProgramsClosedAsync"/> checks it. Asked in the house alone.
    /// </summary>
    private async Task<IReadOnlyList<(Guid Id, string ProgramName)>> FinishOnlyWorkoutsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var granting = HouseProgramPlans.Granting(dbContext, today);
        var rows = await (
                from execution in dbContext.WorkoutExecutions.AsNoTracking()
                join block in dbContext.TrainingMesocycles.AsNoTracking()
                    on new { execution.TenantId, Id = execution.MesocycleId } equals new { block.TenantId, Id = (Guid?)block.Id }
                where execution.ClientProfileId == clientProfileId &&
                      execution.Status == WorkoutExecutionStatus.InProgress &&
                      execution.TrainingSessionId != null && execution.RemovedAtUtc == null &&
                      block.StartDate <= today &&
                      !granting.Any(plan => plan.Id == block.EnrollmentId)
                orderby execution.ScheduledDateSnapshot, execution.Id
                select new { execution.Id, block.Name })
            .Take(UnfinishedPageSize)
            .TagWith(FinishOnlyTag)
            .ToListAsync(cancellationToken);
        return [.. rows.Select(row => (row.Id, row.Name))];
    }

    private async Task<TodayTrainingCoverageView> GetTodayCoverageAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        // Ordered by start, a block covering today precedes every later one, and primary blocks
        // cannot overlap, so the first few open blocks answer both "active" and "next".
        var blocks = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.EndDateExclusive > today &&
                item.Status != MesocycleStatus.Cancelled && item.Status != MesocycleStatus.Completed)
            .OrderBy(item => item.StartDate).ThenBy(item => item.Id)
            .Take(8)
            .Select(item => new { item.Id, item.Name, item.Kind, item.Status, item.StartDate, item.EndDateExclusive })
            .ToListAsync(cancellationToken);
        var closed = await HouseProgramsClosedAsync(blocks.Select(item => item.Id).ToArray(), cancellationToken);
        blocks = blocks.Where(item => !closed.Contains(item.Id)).ToList();
        var coveringIds = blocks.Where(item => item.StartDate <= today).Select(item => item.Id).ToArray();
        var publishedWeeks = await dbContext.MesocycleWeeks.AsNoTracking()
            .Where(item => coveringIds.Contains(item.MesocycleId) && item.IsPublished)
            .Select(item => new { item.MesocycleId, item.WeekNumber })
            .ToListAsync(cancellationToken);
        return TodayCoveragePolicy.Evaluate(
            blocks.Select(item => new TodayCoverageBlock(
                item.Id,
                item.Name,
                item.Kind,
                item.Status,
                item.StartDate,
                item.EndDateExclusive,
                publishedWeeks.Where(week => week.MesocycleId == item.Id).Select(week => week.WeekNumber).ToArray())),
            today);
    }

    public async Task<CoachWorkoutDetailResult?> GetCoachWorkoutAsync(
        Guid clientProfileId,
        Guid workoutExecutionId,
        int notesSkip,
        CancellationToken cancellationToken)
    {
        // A program's workout alone: a workout of one's own (TRN-033) is the client's record, read on their own reads.
        if (!await dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(item =>
            item.Id == workoutExecutionId && item.ClientProfileId == clientProfileId && item.TrainingSessionId != null,
            cancellationToken))
        {
            return null;
        }
        var (access, kept) = await GetCoachTrainingReadAsync(clientProfileId, cancellationToken);
        if (!access.IsAllowed)
        {
            return new(false, access.Reason.ToString(), null, null);
        }
        // Coaches can inspect their own unpublished programming. Client calendar visibility
        // applies to the client projection; it does not conceal coaching history from its coach.
        var detail = (await ReadWorkoutDetailsAsync([workoutExecutionId], notesSkip, cancellationToken)).SingleOrDefault();
        // Where each lift done here as written stands for its coming session (STR-019), on this coach-only result:
        // the workout itself is the client's own view, which their reads share.
        var done = detail?.Workout.Exercises
            .Where(item => item.ActualExerciseId == item.PrescribedExerciseId)
            .Select(item => item.ActualExerciseId).ToHashSet() ?? [];
        var standings = kept || done.Count == 0
            ? []
            : (await ReadLiftStandingsAsync(clientProfileId, cancellationToken))
                .Where(item => done.Contains(item.ExerciseId)).ToArray();
        return new(true, access.Reason.ToString(), detail,
            detail is { HasMoreNotes: true } ? notesSkip + WorkoutNotesPageSize : null, standings);
    }

    private async Task<IReadOnlyList<DatedWorkoutView>> ReadWorkoutDetailsAsync(
        Guid[] workoutExecutionIds,
        int notesSkip,
        CancellationToken cancellationToken,
        bool clientRead = false)
    {
        // The coach's page of a workout takes its notes in pages of 50, newest first; a client's read takes the newest
        // 60, oldest first, as their other reads show them (TRN-009, T8).
        var notesPageSize = clientRead ? WorkoutNote.NewestRead : WorkoutNotesPageSize;
        if (workoutExecutionIds.Length == 0)
        {
            return [];
        }
        // Five roots at most; domain bounds each at 40 exercises and 20 sets per exercise.
        // Batch the graphs and names instead of reloading them once for every workout.
        var executions = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => workoutExecutionIds.Contains(item.Id))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.ApprovedAlternatives)
            .Include(item => item.Exercises).ThenInclude(item => item.Media)
            .AsSplitQuery().ToDictionaryAsync(item => item.Id, cancellationToken);
        // Only a program's workouts reach here, each in its program's calendar, and with whether its program asks how hard
        // each set felt (TRN-023, review plan F7).
        var blockIds = executions.Values.Where(item => item.MesocycleId is not null)
            .Select(item => item.MesocycleId!.Value).Distinct().ToArray();
        var blocks = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => blockIds.Contains(item.Id))
            .Select(item => new { item.Id, item.TimeZoneId, item.AskSetEffort })
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        var exerciseIds = executions.Values.SelectMany(item => item.Exercises).SelectMany(item => item.ApprovedAlternatives
            .Select(alternative => alternative.ExerciseId).Append(item.ActualExerciseId)).Distinct().ToArray();
        var names = await dbContext.Exercises.AsNoTracking().Where(item => exerciseIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        // A running workout's applied weights say why (N6c, STR-020), in one query for every workout, or none.
        var weightNotes = await ReadWeightNotesAsync(
            executions.Values.SelectMany(execution => WeightNoteCandidates(execution)).ToArray(), cancellationToken);
        // How to do each lift done, from its program's copy (TRN-012, T7), in one query for every workout.
        var instructions = await ReadProgramInstructionsAsync(
            executions.Values.SelectMany(InstructionLifts).Distinct().ToArray(), cancellationToken);
        // The share of the max behind a set (STR-024, CX20a6), in one query for every workout: the client's own reads
        // alone, in the house alone, never the coach's workout read that shares this loader.
        var maxShares = clientRead
            ? await ReadMaxSharesAsync(
                [.. executions.Values.SelectMany(execution => MaxShareCandidates(execution))], cancellationToken)
            : NoMaxShares;
        var details = new List<DatedWorkoutView>();
        foreach (var id in workoutExecutionIds)
        {
            if (!executions.TryGetValue(id, out var execution) || execution.MesocycleId is not { } blockId) continue;
            // Independent bounded note pages and a historical cutoff specific to each workout.
            var notes = await dbContext.WorkoutNotes.AsNoTracking()
                .Where(item => item.WorkoutExecutionId == id)
                .OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id)
                .Skip(notesSkip).Take(notesPageSize + 1).ToListAsync(cancellationToken);
            // Last time before the day the workout was done (`WorkoutDay` v1, T8); the row keeps its session's day.
            var previous = await LoadPreviousPerformancesAsync(
                execution.ClientProfileId, execution.StartedOn, exerciseIds, cancellationToken);
            var page = notes.Take(notesPageSize).ToArray();
            if (clientRead)
            {
                Array.Reverse(page);
            }

            details.Add(new(execution.ScheduledDateSnapshot, blocks[blockId].TimeZoneId,
                ToClientWorkout(execution, page, names, previous, weightNotes, instructions, maxShares,
                    blocks[blockId].AskSetEffort),
                notes.Count > notesPageSize));
        }
        return details;
    }
}
