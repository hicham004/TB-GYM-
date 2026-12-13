using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A workout of one's own (TRN-033, notes plan N9b2): a current client of the house, while Training is open to them,
/// starts a workout with no program behind it, adds exercises in use in the house's pool, adds sets, logs them through
/// the set route a program's workout uses, and finishes it through the finish route. It is the client's own record:
/// every write is theirs, asks Training again, and stops once it is finished.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    public async Task<TrainingCommandResult> StartOwnWorkoutAsync(
        StartOwnWorkoutRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await HouseTraineeAsync(cancellationToken);
        if (trainee is null)
        {
            return NotFound();
        }

        var (client, access) = trainee.Value;
        if (!access.IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        // From a session of TB Gym's program, a coach's workout (TRN-038, CX11a2): one source at a time.
        if (request.FromHouseSessionId is { } fromHouseSessionId)
        {
            return request.FromWorkoutId is not null || request.FromRoutineId is not null
                ? Invalid(CoachWorkoutRule.SourceField, CoachWorkoutRule.OneSourceMessage)
                : await StartFromHouseSessionAsync(client, fromHouseSessionId, cancellationToken);
        }

        // From one of the client's routines (TRN-036): not found while the house keeps routines switched off, or for a
        // routine that is not theirs; then refused, counted and started as any start is.
        WorkoutRoutine? routine = null;
        if (request.FromRoutineId is { } fromRoutineId)
        {
            if (request.FromWorkoutId is not null)
            {
                return Invalid("fromRoutineId", "Start from a workout or from a routine, not both.");
            }

            if (await RoutinesOnFreeAsync(cancellationToken) is null)
            {
                return NotFound();
            }

            routine = await dbContext.WorkoutRoutines.AsNoTracking()
                .Include(item => item.Exercises)
                .SingleOrDefaultAsync(
                    item => item.Id == fromRoutineId && item.ClientProfileId == client.Id,
                    cancellationToken);
            if (routine is null)
            {
                return NotFound();
            }
        }

        var (refusal, now, houseZone) = await OwnStartCheckAsync(client.Id, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        var execution = WorkoutExecution.StartOwn(
            tenantContext.TenantId,
            client.Id,
            houseZone,
            now,
            routine?.Name,
            routine?.Id);
        if (routine is not null)
        {
            // The routine's exercises still in the library or kept as the client's own, in their order, each with its
            // sets, empty (LIB-004, LIB-008), logged as the library logs them now (TRN-055).
            foreach (var (step, name, loggedAs) in await StillInPoolAsync(
                         [.. routine.Exercises
                             .OrderBy(item => item.Position)
                             .Select(item => new WorkoutRoutineStep(item.ExerciseId, item.SetCount))],
                         client.Id,
                         cancellationToken))
            {
                execution.AddOwnExercise(step.ExerciseId, name, step.Sets, loggedAs);
            }

            if (execution.Exercises.Count == 0)
            {
                return Conflict(WorkoutRoutineRule.EmptyCode, WorkoutRoutineRule.NothingToStartMessage);
            }
        }
        else if (request.FromWorkoutId is { } fromWorkoutId)
        {
            var source = await dbContext.WorkoutExecutions.AsNoTracking()
                .Include(item => item.Exercises).ThenInclude(item => item.Sets)
                .AsSplitQuery()
                .SingleOrDefaultAsync(
                    item => item.Id == fromWorkoutId &&
                            item.ClientProfileId == client.Id &&
                            item.Status == WorkoutExecutionStatus.Completed,
                    cancellationToken);
            if (source is null)
            {
                return NotFound();
            }

            // A workout finished with nothing in it (TRN-033 allows that) has nothing to start from.
            if (source.Exercises.Count == 0)
            {
                return Conflict("own_workout_nothing_to_copy", "That workout has no exercises to start from.");
            }

            // The lifts done there, as the pool or the client's own list names them now and logged as it logs them now
            // (TRN-055), so a plank logged in reps before CX36a2 starts again in seconds; one that left either stays out
            // (LIB-004, LIB-008).
            foreach (var (step, name, loggedAs) in await StillInPoolAsync(StepsOf(source), client.Id, cancellationToken))
            {
                execution.AddOwnExercise(step.ExerciseId, name, step.Sets, loggedAs);
            }

            if (execution.Exercises.Count == 0)
            {
                return Conflict(
                    "own_workout_nothing_to_copy",
                    "None of that workout's exercises is in the exercise pool now.");
            }
        }

        dbContext.WorkoutExecutions.Add(execution);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Another start won the one unfinished workout of one's own (UX_WorkoutExecutions_OneOwnInProgress).
            return OwnWorkoutInProgress();
        }

        return SuccessOwn(await ReadOwnWorkoutAsync(execution, cancellationToken));
    }

    public async Task<TrainingCommandResult> AddOwnWorkoutExerciseAsync(
        Guid workoutExecutionId,
        AddOwnWorkoutExerciseRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        if (await OwnWorkoutRefusalAsync(execution, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        var tenantId = tenantContext.TenantId;
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantId, cancellationToken))
        {
            return NotFound();
        }

        // An exercise of the house's pool in use, with the way it is logged now, read with its name (TRN-055, L357).
        var inPool = await HousePool.InUse(dbContext)
            .Where(item => item.Id == request.ExerciseId)
            .Select(item => new { item.Name, item.Logging })
            .SingleOrDefaultAsync(cancellationToken);
        if (inPool is not null)
        {
            return await ChangeOwnWorkoutAsync(
                execution,
                request.Version,
                () => TrackOwnAsAdded(execution.AddOwnExercise(
                    request.ExerciseId,
                    inPool.Name,
                    loggedAs: ToSetLogging(inPool.Logging))),
                cancellationToken);
        }

        // Else one of the client's own still kept while the house keeps them on (LIB-008); another trainee's answers as
        // missing, as any exercise outside these does. It is read and added under the trainee's lock held shared, so a
        // removal of it waits and then sees this workout name it (and archives it), or goes first and this finds none.
        var clientId = execution.ClientProfileId;
        if (await HousePool.OwnExercisesPerTraineeAsync(dbContext, tenantId, cancellationToken) is null)
        {
            return NotFound();
        }

        return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            await dbContext.Database.ExecuteSqlAsync(
                $"SELECT pg_advisory_xact_lock_shared({HousePool.OwnExerciseLockKey(tenantId, clientId)}) /* own-exercises */",
                cancellationToken);
            // Its way is read with its name under the same lock, so a change of way (CX36a1) waits or comes first.
            var own = await HousePool.LibraryAndOwnOf(dbContext, clientId)
                .Where(item => item.Id == request.ExerciseId && item.OwnerClientProfileId == clientId && !item.IsArchived)
                .Select(item => new { item.Name, item.Logging })
                .SingleOrDefaultAsync(cancellationToken);
            var current = own is null ? null : await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
            if (current is null)
            {
                return NotFound();
            }

            var result = await ChangeOwnWorkoutAsync(
                current,
                request.Version,
                () => TrackOwnAsAdded(current.AddOwnExercise(
                    request.ExerciseId,
                    own!.Name,
                    loggedAs: ToSetLogging(own.Logging))),
                cancellationToken);
            if (result.Status == TrainingCommandStatus.Success)
            {
                await transaction.CommitAsync(cancellationToken);
            }

            return result;
        });
    }

    public async Task<TrainingCommandResult> RemoveOwnWorkoutExerciseAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        if (await OwnWorkoutRefusalAsync(execution, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        if (execution.Exercises.All(item => item.Id != exercisePerformanceId))
        {
            return NotFound();
        }

        // A note is append-only and holds its exercise (TRN-009), so an exercise with one stays.
        if (await dbContext.WorkoutNotes.AsNoTracking().AnyAsync(
                item => item.WorkoutExercisePerformanceId == exercisePerformanceId,
                cancellationToken))
        {
            return Conflict("own_exercise_has_note", "This exercise has a note, so it stays in this workout.");
        }

        return await ChangeOwnWorkoutAsync(
            execution,
            request.Version,
            () => dbContext.Remove(execution.RemoveOwnExercise(exercisePerformanceId)),
            cancellationToken);
    }

    public async Task<TrainingCommandResult> AddOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        OwnWorkoutSetRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.IdempotencyKey is { } idempotencyKey)
        {
            return await AddOwnWorkoutSetKeyedAsync(
                workoutExecutionId, exercisePerformanceId, request.Version, idempotencyKey, cancellationToken);
        }

        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        return await OwnWorkoutRefusalAsync(execution, cancellationToken)
            ?? await AddOwnSetAsync(execution, exercisePerformanceId, request.Version, alongside: null, cancellationToken);
    }

    public async Task<TrainingCommandResult> RemoveOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        OwnWorkoutSetRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.IdempotencyKey is { } idempotencyKey)
        {
            return await RemoveOwnWorkoutSetKeyedAsync(
                workoutExecutionId, setPerformanceId, request.Version, idempotencyKey, cancellationToken);
        }

        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        return await OwnWorkoutRefusalAsync(execution, cancellationToken)
            ?? await RemoveOwnSetAsync(execution, setPerformanceId, request.Version, alongside: null, cancellationToken);
    }

    /// <summary>
    /// Adds an empty set and answers the workout naming it (TRN-033, the lead's call L390). <paramref name="alongside"/>
    /// adds what is saved in the same change, a spent key naming the new set (TRN-058).
    /// </summary>
    private async Task<TrainingCommandResult> AddOwnSetAsync(
        WorkoutExecution execution,
        Guid exercisePerformanceId,
        uint version,
        Action<Guid>? alongside,
        CancellationToken cancellationToken)
    {
        Guid? added = null;
        var result = await ChangeOwnWorkoutAsync(
            execution,
            version,
            () =>
            {
                var set = execution.AddOwnSet(exercisePerformanceId);
                TrackOwnAsAdded(set);
                added = set.Id;
                alongside?.Invoke(set.Id);
            },
            cancellationToken);
        return result.OwnWorkout is { } view ? SuccessOwn(view with { AddedSetPerformanceId = added }) : result;
    }

    private Task<TrainingCommandResult> RemoveOwnSetAsync(
        WorkoutExecution execution,
        Guid setPerformanceId,
        uint version,
        Action? alongside,
        CancellationToken cancellationToken) =>
        ChangeOwnWorkoutAsync(
            execution,
            version,
            () =>
            {
                dbContext.Remove(execution.RemoveOwnSet(setPerformanceId));
                alongside?.Invoke();
            },
            cancellationToken);

    /// <summary>
    /// A start's own checks (TRN-033), in their order: one unfinished at a time, a library holding an exercise in use, and
    /// ten a house day. With none refusing, the instant the workout starts at and the house's zone, read once.
    /// </summary>
    private async Task<(TrainingCommandResult? Refusal, DateTimeOffset Now, string HouseZone)> OwnStartCheckAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        if (await dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
                item => item.ClientProfileId == clientProfileId &&
                        item.TrainingSessionId == null &&
                        item.Status == WorkoutExecutionStatus.InProgress,
                cancellationToken))
        {
            return (OwnWorkoutInProgress(), default, string.Empty);
        }

        // With no exercise in use there is nothing to log (T4): refused before anything is stored, so the day's count
        // stays as it was. The request's workspace is the house here, so the tenant filter reads the house's library.
        if (!await HousePool.InUse(dbContext).AnyAsync(cancellationToken))
        {
            return (
                Conflict(
                    "exercise_library_empty",
                    "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back soon."),
                default,
                string.Empty);
        }

        // Ten a house day at most (OwnWorkoutRule): with one unfinished at a time, the count cannot be raced past. The
        // day is the one the workout starts on, worked out from the one instant it is stamped with (`WorkoutDay` v1, T8).
        var now = clock.UtcNow;
        var houseZone = (await CalendarAsync(cancellationToken)).TimeZoneId;
        var today = WorkoutDayRule.Of(now, houseZone);
        if (await dbContext.WorkoutExecutions.AsNoTracking().CountAsync(
                item => item.ClientProfileId == clientProfileId &&
                        item.TrainingSessionId == null &&
                        item.StartedOn == today,
                cancellationToken) >= OwnWorkoutRule.MaximumStartedPerDay)
        {
            return (
                Conflict(
                    "own_workout_daily_limit",
                    $"You have started {OwnWorkoutRule.MaximumStartedPerDay} workouts today, the most one day holds. Start the next one tomorrow."),
                default,
                string.Empty);
        }

        return (null, now, houseZone);
    }

    /// <summary>
    /// The client's unfinished workout of their own, whichever day it was started (TRN-033), for Today's "Carry on";
    /// one query when there is none.
    /// </summary>
    private async Task<OwnWorkoutView?> ReadUnfinishedOwnWorkoutAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var id = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.TrainingSessionId == null &&
                           item.Status == WorkoutExecutionStatus.InProgress)
            .Select(item => (Guid?)item.Id)
            .SingleOrDefaultAsync(cancellationToken);
        if (id is null)
        {
            return null;
        }

        var execution = await dbContext.WorkoutExecutions.AsNoTracking()
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .SingleOrDefaultAsync(item => item.Id == id.Value, cancellationToken);
        return execution is null ? null : await ReadOwnWorkoutAsync(execution, cancellationToken);
    }

    /// <summary>
    /// The signed-in client of the house and their Training decision, or null when the workspace in scope is not the
    /// house, or not active, or the caller is no current client of it: the pool's own reader (N9b1, LIB-006).
    /// </summary>
    private async Task<(ClientProfile Client, FeatureAccessDecision Access)?> HouseTraineeAsync(
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant ||
            !await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return null;
        }

        var client = await FindSelfClientAsync(cancellationToken);
        return client is null ? null : (client, await GetTrainingAccessAsync(client.Id, cancellationToken));
    }

    /// <summary>
    /// Why the signed-in client may not change this workout as one of their own: another client's answers as a missing
    /// one and their own is refused while Training is closed (as every workout write is), then a program's workout, then
    /// a finished one.
    /// </summary>
    private async Task<TrainingCommandResult?> OwnWorkoutRefusalAsync(
        WorkoutExecution execution,
        CancellationToken cancellationToken)
    {
        if (await ClientExecutionRefusalAsync(execution, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        if (!execution.IsOwn)
        {
            return Conflict(OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnMessage);
        }

        // A discarded one has already answered as missing, so only a finished one is left to refuse here.
        return execution.Status == WorkoutExecutionStatus.InProgress
            ? null
            : Conflict("workout_immutable", "Completed workout history is immutable.");
    }

    /// <summary>
    /// Discards the client's unfinished workout of their own (TRN-008, ADR 0042, decision D5): it leaves their record and
    /// frees the next start, and its rows stay with who discarded it and when. Asked again once done, it answers as done,
    /// whatever version comes with it.
    /// </summary>
    public async Task<TrainingCommandResult> DiscardOwnWorkoutAsync(
        Guid workoutExecutionId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (currentUser.UserId is not { } userId)
        {
            return NotFound();
        }

        var execution = await dbContext.WorkoutExecutions
            .SingleOrDefaultAsync(item => item.Id == workoutExecutionId, cancellationToken);
        var client = execution is null ? null : await FindSelfClientAsync(cancellationToken);
        if (execution is null || client is null || client.Id != execution.ClientProfileId)
        {
            return NotFound();
        }

        // Asked again it answers as done; a removed one (T9b) is out of the record and answers as missing.
        if (execution.IsRemoved)
        {
            return execution.Status == WorkoutExecutionStatus.Discarded
                ? new TrainingCommandResult(TrainingCommandStatus.Success)
                : NotFound();
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        if (!execution.IsOwn)
        {
            return Conflict(OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnDiscardMessage);
        }

        if (execution.Status != WorkoutExecutionStatus.InProgress)
        {
            return Conflict("workout_immutable", "Completed workout history is immutable.");
        }

        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            execution.Discard(userId, clock.UtcNow);
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is DbUpdateConcurrencyException || IsWorkoutGuardRefusal(exception))
        {
            // Two discards at once both answer as done; a change or a finish that came first is a stale version.
            return await DiscardedMeanwhileAsync(workoutExecutionId, cancellationToken)
                ? new TrainingCommandResult(TrainingCommandStatus.Success)
                : ConcurrencyConflict();
        }

        return new TrainingCommandResult(TrainingCommandStatus.Success);
    }

    private Task<bool> DiscardedMeanwhileAsync(Guid workoutExecutionId, CancellationToken cancellationToken) =>
        HasStatusAsync(workoutExecutionId, WorkoutExecutionStatus.Discarded, cancellationToken);

    private async Task<bool> HasStatusAsync(
        Guid workoutExecutionId,
        WorkoutExecutionStatus status,
        CancellationToken cancellationToken) =>
        await dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
            item => item.Id == workoutExecutionId && item.Status == status,
            cancellationToken);

    /// <summary>
    /// Removes the client's finished workout of their own (TRN-008, ADR 0042, decision D5; the trainee fix plan's T9b):
    /// it leaves their record, history, records and last time, and its rows stay with who removed it and when. Asked
    /// again once done, it answers as done, whatever version comes with it. A program's workout is never removed.
    /// </summary>
    public async Task<TrainingCommandResult> RemoveOwnWorkoutAsync(
        Guid workoutExecutionId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (currentUser.UserId is not { } userId)
        {
            return NotFound();
        }

        var execution = await dbContext.WorkoutExecutions
            .SingleOrDefaultAsync(item => item.Id == workoutExecutionId, cancellationToken);
        var client = execution is null ? null : await FindSelfClientAsync(cancellationToken);
        if (execution is null || client is null || client.Id != execution.ClientProfileId)
        {
            return NotFound();
        }

        // Asked again it answers as done; a discarded one is out of the record and answers as missing.
        if (execution.IsRemoved)
        {
            return execution.Status == WorkoutExecutionStatus.Voided
                ? new TrainingCommandResult(TrainingCommandStatus.Success)
                : NotFound();
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        // A former client's record is read-only (ADR 0027).
        await coachClientScope.EnsureNotReleasedAsync(execution.ClientProfileId, cancellationToken);
        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            execution.Remove(userId, clock.UtcNow);
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (OwnWorkoutConflictException exception)
        {
            // A program's workout, or one of one's own still running.
            return Conflict(exception.Code, exception.PersonMessage());
        }
        catch (Exception exception) when (exception is DbUpdateConcurrencyException || IsWorkoutGuardRefusal(exception))
        {
            // Two removes at once both answer as done; a correction that came first is a stale version.
            return await HasStatusAsync(workoutExecutionId, WorkoutExecutionStatus.Voided, cancellationToken)
                ? new TrainingCommandResult(TrainingCommandStatus.Success)
                : ConcurrencyConflict();
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }

        return new TrainingCommandResult(TrainingCommandStatus.Success);
    }

    /// <summary>
    /// Corrects a logged set of the client's finished workout of their own (TRN-008, ADR 0042, decision D5; T9b): its
    /// reps, weight with its unit, effort and time (CX36a2) are replaced by its exercise's way, within a logged set's
    /// limits, and the set's trigger keeps the old ones in <c>training."WorkoutSetCorrections"</c>. Records and last time follow at once, since they are worked
    /// out on read. Numbers that already stand write nothing and answer as done. Answers the workout's page read again.
    /// </summary>
    public async Task<TrainingCommandResult> CorrectOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        CorrectWorkoutSetRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        if (execution is null)
        {
            return NotFound();
        }

        // Another person's or a removed workout answers as missing, closed Training 403. A house program's closed plan
        // is not asked here: a program's workout is refused below whatever its plan.
        if (await ClientExecutionRefusalAsync(execution, finishing: true, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        await coachClientScope.EnsureNotReleasedAsync(execution.ClientProfileId, cancellationToken);
        if (!execution.Exercises.SelectMany(item => item.Sets).Any(item => item.Id == setPerformanceId))
        {
            return NotFound();
        }

        try
        {
            var canonicalRpe = CanonicalRpe(request.Rpe, request.Rir);
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = request.Version;
            if (execution.CorrectSet(
                    setPerformanceId,
                    request.Repetitions,
                    request.Load,
                    request.LoadUnit,
                    canonicalRpe,
                    request.DurationSeconds))
            {
                await dbContext.SaveChangesAsync(cancellationToken);
            }
        }
        catch (OwnWorkoutConflictException exception)
        {
            // A program's workout, one of one's own still running, or a set never logged.
            return Conflict(exception.Code, exception.PersonMessage());
        }
        catch (ArgumentException exception)
        {
            // Nothing typed, or the set's limits, as the set route answers them.
            return Invalid("set", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (Exception exception) when (IsWorkoutGuardRefusal(exception))
        {
            // Removed between the read and the write.
            return ConcurrencyConflict();
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }

        dbContext.ChangeTracker.Clear();
        return await GetMyWorkoutAsync(workoutExecutionId, 0, cancellationToken) is { } page
            ? new TrainingCommandResult(TrainingCommandStatus.Success, WorkoutDetail: page)
            : NotFound();
    }

    private async Task<TrainingCommandResult> ChangeOwnWorkoutAsync(
        WorkoutExecution execution,
        uint version,
        Action change,
        CancellationToken cancellationToken)
    {
        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = version;
            change();
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (OwnWorkoutConflictException exception)
        {
            return Conflict(exception.Code, exception.PersonMessage());
        }
        catch (ArgumentException)
        {
            // The exercise or set named is not this workout's.
            return NotFound();
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception) && !IsSetKeyViolation(exception))
        {
            // Another change took the same place in the workout first. A key spent meanwhile is its caller's to read (TRN-058).
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsForeignKeyViolation(exception))
        {
            // A note written on the exercise meanwhile holds it (TRN-009), or the exercise a set was added to left first.
            return exception.InnerException is PostgresException { TableName: "WorkoutNotes" }
                ? Conflict("own_exercise_has_note", "This exercise has a note, so it stays in this workout.")
                : ConcurrencyConflict();
        }
        catch (Exception exception) when (IsWorkoutGuardRefusal(exception))
        {
            // The workout was finished by another request between the read and this write.
            return ConcurrencyConflict();
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }

        return SuccessOwn(await ReadOwnWorkoutAsync(execution, cancellationToken));
    }

    private async Task<TrainingCommandResult> CompleteOwnWorkoutAsync(
        WorkoutExecution execution,
        uint version,
        string? name,
        RecordReader reader,
        CancellationToken cancellationToken)
    {
        try
        {
            dbContext.Entry(execution).Property(item => item.Version).OriginalValue = version;
            // A name given here is written by the change that finishes it (TRN-036); nothing typed keeps its name.
            execution.Complete(clock.UtcNow, name);
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (ArgumentException exception)
        {
            return Invalid("name", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (Exception exception) when (IsWorkoutGuardRefusal(exception))
        {
            return ConcurrencyConflict();
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("workout_immutable", exception.PersonMessage());
        }

        // Its records count as a program's workout's do (TRN-019), so the finish summary is the share card's source too.
        return SuccessWorkout(
            execution,
            await WithWhatComesNextAsync(
                await BuildFinishSummaryAsync(execution, reader, cancellationToken), execution, reader, cancellationToken));
    }

    private async Task<WorkoutExecution?> LoadOwnExecutionAsync(Guid id, CancellationToken cancellationToken) =>
        await dbContext.WorkoutExecutions
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);

    private async Task<OwnWorkoutView> ReadOwnWorkoutAsync(
        WorkoutExecution execution,
        CancellationToken cancellationToken) =>
        (await ReadOwnWorkoutAsync(execution, notesSkip: 0, cancellationToken)).View;

    /// <summary>
    /// A workout of one's own with a page of its notes: the newest <see cref="WorkoutNote.NewestRead"/> after the
    /// <paramref name="notesSkip"/> newest, shown oldest first, and whether older ones are left (TRN-009).
    /// </summary>
    private async Task<(OwnWorkoutView View, bool HasMoreNotes)> ReadOwnWorkoutAsync(
        WorkoutExecution execution,
        int notesSkip,
        CancellationToken cancellationToken)
    {
        var exerciseIds = execution.Exercises.Select(item => item.ActualExerciseId).Distinct().ToArray();
        var demos = exerciseIds.Length == 0
            ? Array.Empty<PoolDemo>().ToLookup(item => item.ExerciseId)
            : await HousePool.DemosAsync(dbContext, exerciseIds, cancellationToken);
        // How to do each exercise, read from the pool as it is now, as its demos are (MED-017, TRN-012, T7).
        var instructions = exerciseIds.Length == 0
            ? new Dictionary<Guid, string>()
            : await HousePool.InstructionsAsync(dbContext, exerciseIds, cancellationToken);
        // Its equipment as the library reads now, for Plates and added weight (TRN-055, L29).
        var equipment = await HousePool.EquipmentAsync(dbContext, execution.ClientProfileId, exerciseIds, cancellationToken);
        // Last time by the lift and its way (TRN-029, TRN-055, L362).
        var previous = exerciseIds.Length == 0
            ? new Dictionary<(Guid, SetLogging), PreviousExercisePerformanceView>()
            : await LoadPreviousPerformancesByWayAsync(
                execution.ClientProfileId,
                execution.StartedOn,
                exerciseIds,
                null,
                cancellationToken);
        // The newest notes only, shown oldest first (TRN-009, T8); one more is read to tell whether older ones are left.
        var newest = await dbContext.WorkoutNotes.AsNoTracking()
            .Where(item => item.WorkoutExecutionId == execution.Id)
            .OrderByDescending(item => item.CreatedAtUtc)
            .ThenByDescending(item => item.Id)
            .Skip(notesSkip)
            .Take(WorkoutNote.NewestRead + 1)
            .ToListAsync(cancellationToken);
        var notes = newest.Take(WorkoutNote.NewestRead).Reverse().ToList();
        // A finished workout's sets corrected since (ADR 0042, T9b), so its page can say which.
        var corrected = execution.Status == WorkoutExecutionStatus.Completed
            ? (await dbContext.WorkoutSetCorrections.AsNoTracking()
                .Where(item => item.WorkoutExecutionId == execution.Id)
                .Select(item => item.WorkoutSetPerformanceId)
                .Distinct()
                .ToListAsync(cancellationToken)).ToHashSet()
            : [];
        // A coach's workout reads its session's guide live from the immutable version (TRN-038); any other, nothing more.
        var (source, guides) = execution.IsCoachWorkout
            ? await ReadCoachWorkoutGuideAsync(execution, cancellationToken)
            : (null, new Dictionary<Guid, SessionGuideExerciseView>());
        return (new OwnWorkoutView(
            execution.Id,
            execution.DisplayName,
            execution.StartedOn,
            execution.Status,
            execution.StartedAtUtc,
            execution.CompletedAtUtc,
            execution.Version,
            [
                .. execution.Exercises
                    .OrderBy(item => item.Position)
                    .ThenBy(item => item.Id)
                    .Select(exercise => new OwnWorkoutExerciseView(
                        exercise.Id,
                        exercise.ActualExerciseId,
                        exercise.ActualExerciseName,
                        exercise.Position,
                        [.. demos[exercise.ActualExerciseId].Select(demo => demo.MediaAssetId)],
                        previous.GetValueOrDefault((exercise.ActualExerciseId, exercise.LoggedAs)),
                        [
                            .. exercise.Sets.OrderBy(set => set.Position).Select(set => new OwnWorkoutSetView(
                                set.Id,
                                set.Position,
                                set.ActualRepetitions,
                                set.ActualLoad,
                                set.ActualLoadUnit,
                                set.ActualRpe,
                                set.ActualRpe is null ? null : TrainingExertion.RirFromRpe(set.ActualRpe.Value),
                                set.IsCompleted,
                                set.ClientNote,
                                corrected.Contains(set.Id),
                                set.ActualDurationSeconds)),
                        ],
                        instructions.GetValueOrDefault(exercise.ActualExerciseId),
                        exercise.SourceTemplateExerciseId is { } from ? guides.GetValueOrDefault(from) : null,
                        exercise.LoggedAs,
                        exercise.LoggedAs == SetLogging.Reps &&
                        equipment.TryGetValue(exercise.ActualExerciseId, out var plated) &&
                        HousePool.TakesPlates(plated),
                        equipment.TryGetValue(exercise.ActualExerciseId, out var body) && HousePool.IsBodyweight(body))),
            ],
            [.. notes.Select(ToView)],
            execution.SourceRoutineId,
            source), newest.Count > WorkoutNote.NewestRead);
    }

    private void TrackOwnAsAdded(WorkoutExercisePerformance exercise)
    {
        dbContext.Entry(exercise).State = EntityState.Added;
        foreach (var set in exercise.Sets)
        {
            dbContext.Entry(set).State = EntityState.Added;
        }
    }

    private void TrackOwnAsAdded(WorkoutSetPerformance set) => dbContext.Entry(set).State = EntityState.Added;

    /// <summary>
    /// A workout trigger's refusal (SQLSTATE 55000), which the context's retrying strategy runs again before it gives
    /// up: here only when another request finished the workout between the read and the write.
    /// </summary>
    private static bool IsWorkoutGuardRefusal(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
        {
            if (current is PostgresException { SqlState: PostgresErrorCodes.ObjectNotInPrerequisiteState })
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// A foreign key refused the write: 23503 for a row naming one that is gone, 23001 for deleting a row an
    /// <c>ON DELETE RESTRICT</c> key still names (a note holding its exercise).
    /// </summary>
    private static bool IsForeignKeyViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.ForeignKeyViolation or PostgresErrorCodes.RestrictViolation,
        };

    private static TrainingCommandResult OwnWorkoutInProgress() =>
        Conflict(
            "own_workout_in_progress",
            "You have a workout you have not finished. Carry on with it, or finish it first.");

    private static TrainingCommandResult SuccessOwn(OwnWorkoutView view) =>
        new(TrainingCommandStatus.Success, OwnWorkout: view);
}
