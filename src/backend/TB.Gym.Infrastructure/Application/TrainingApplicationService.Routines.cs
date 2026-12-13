using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Routines (TRN-036, the trainee fix plan's T10a, decision D9): a current client of the house saves a finished workout
/// of their own to start again, renames it, gives it another workout's exercises, deletes it, and starts a workout from
/// it. The house's setting <c>RoutinesOnFree</c> switches them on and caps them on Free; under a paid plan the ceiling
/// is 50. Only saving a new one is measured against it (the lead's call L10).
/// </summary>
internal sealed partial class TrainingApplicationService
{
    private const long RoutineLockNamespace = 0x7d2a_f3c2;

    public async Task<TrainingCommandResult> GetMyRoutinesAsync(CancellationToken cancellationToken)
    {
        var trainee = await RoutineTraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var client = trainee.Client!;
        var routines = await dbContext.WorkoutRoutines.AsNoTracking()
            .Include(item => item.Exercises)
            .Where(item => item.ClientProfileId == client.Id)
            .OrderBy(item => item.CreatedAtUtc)
            .ThenBy(item => item.Id)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        var (limit, isFreeLimit) = await RoutineLimitAsync(client.Id, trainee.RoutinesOnFree, cancellationToken);
        return new TrainingCommandResult(
            TrainingCommandStatus.Success,
            Routines: new WorkoutRoutinesView(
                await ReadRoutinesAsync(client.Id, routines, cancellationToken),
                limit,
                isFreeLimit,
                routines.Count < limit,
                WorkoutRoutineRule.MaximumPerTrainee));
    }

    public async Task<TrainingCommandResult> SaveMyRoutineAsync(
        SaveWorkoutRoutineRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await RoutineTraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var client = trainee.Client!;
        string name;
        try
        {
            name = WorkoutRoutineRule.Name(request.Name);
        }
        catch (ArgumentException exception)
        {
            return Invalid("name", exception.PersonMessage());
        }

        if (request.FromWorkoutId is not { } fromWorkoutId)
        {
            return Invalid("fromWorkoutId", "Choose the finished workout to save as a routine.");
        }

        var steps = await RoutineStepsFromWorkoutAsync(client.Id, fromWorkoutId, cancellationToken);
        if (steps.Refusal is { } stepsRefusal)
        {
            return stepsRefusal;
        }

        var (limit, isFreeLimit) = await RoutineLimitAsync(client.Id, trainee.RoutinesOnFree, cancellationToken);
        var tenantId = tenantContext.TenantId;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                // One save at a time per trainee, so two saves at once cannot both slip under the limit.
                await dbContext.Database.ExecuteSqlAsync(
                    $"SELECT pg_advisory_xact_lock({RoutineLockKey(tenantId, client.Id)}) /* workout-routines */",
                    cancellationToken);
                var kept = await dbContext.WorkoutRoutines.CountAsync(
                    item => item.ClientProfileId == client.Id,
                    cancellationToken);
                if (kept >= limit)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return Conflict(WorkoutRoutineRule.LimitCode, WorkoutRoutineRule.LimitRefusal(limit, isFreeLimit));
                }

                var routine = WorkoutRoutine.Save(tenantId, client.Id, name, steps.Steps);
                dbContext.WorkoutRoutines.Add(routine);
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return SuccessRoutine((await ReadRoutinesAsync(client.Id, [routine], cancellationToken))[0]);
            });
        }
        catch (DbUpdateException exception) when (IsOneRoutineNamePerClientViolation(exception))
        {
            return RoutineNameTaken();
        }
    }

    public async Task<TrainingCommandResult> ChangeMyRoutineAsync(
        Guid routineId,
        ChangeWorkoutRoutineRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await RoutineTraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var client = trainee.Client!;
        if (request.Name is null && request.FromWorkoutId is null)
        {
            return Invalid("name", "Send a new name, or the workout to take the routine's exercises from.");
        }

        string? name = null;
        if (request.Name is not null)
        {
            try
            {
                name = WorkoutRoutineRule.Name(request.Name);
            }
            catch (ArgumentException exception)
            {
                return Invalid("name", exception.PersonMessage());
            }
        }

        var routine = await dbContext.WorkoutRoutines
            .Include(item => item.Exercises)
            .SingleOrDefaultAsync(item => item.Id == routineId && item.ClientProfileId == client.Id, cancellationToken);
        if (routine is null)
        {
            return NotFound();
        }

        IReadOnlyList<WorkoutRoutineStep>? steps = null;
        if (request.FromWorkoutId is { } fromWorkoutId)
        {
            var read = await RoutineStepsFromWorkoutAsync(client.Id, fromWorkoutId, cancellationToken);
            if (read.Refusal is { } stepsRefusal)
            {
                return stepsRefusal;
            }

            steps = read.Steps;
        }

        var renamed = name is not null && routine.Rename(name);
        var replaced = false;
        if (steps is not null)
        {
            var (changed, added, removed) = routine.Replace(steps);
            replaced = changed;
            foreach (var exercise in added)
            {
                dbContext.Entry(exercise).State = EntityState.Added;
            }

            dbContext.WorkoutRoutineExercises.RemoveRange(removed);
        }

        // What already stands writes nothing, whatever version comes, so a repeated request answers as the first did.
        if (renamed || replaced)
        {
            dbContext.Entry(routine).Property(item => item.Version).OriginalValue = request.Version;
            try
            {
                await dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                return ConcurrencyConflict();
            }
            catch (DbUpdateException exception) when (IsOneRoutineNamePerClientViolation(exception))
            {
                return RoutineNameTaken();
            }
        }

        return SuccessRoutine((await ReadRoutinesAsync(client.Id, [routine], cancellationToken))[0]);
    }

    public async Task<TrainingCommandResult> RemoveMyRoutineAsync(
        Guid routineId,
        RemoveWorkoutRoutineRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await RoutineTraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var client = trainee.Client!;
        var routine = await dbContext.WorkoutRoutines
            .SingleOrDefaultAsync(item => item.Id == routineId && item.ClientProfileId == client.Id, cancellationToken);
        if (routine is null)
        {
            return NotFound();
        }

        // A template, not something done: it goes outright, its exercises with it (the database's cascade), and the
        // workouts started from it keep their name and rows.
        dbContext.Entry(routine).Property(item => item.Version).OriginalValue = request.Version;
        dbContext.WorkoutRoutines.Remove(routine);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }

        return new TrainingCommandResult(TrainingCommandStatus.Success);
    }

    /// <summary>
    /// The signed-in client of the house and the house's number for Free, or why a routine route answers otherwise:
    /// not found outside the house, for no current client and while the setting is empty (routines switched off), and
    /// forbidden while Training is closed to them.
    /// </summary>
    private async Task<(TrainingCommandResult? Refusal, ClientProfile? Client, int RoutinesOnFree)> RoutineTraineeAsync(
        CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeAsync(cancellationToken);
        if (trainee is null)
        {
            return (NotFound(), null, 0);
        }

        if (await RoutinesOnFreeAsync(cancellationToken) is not { } routinesOnFree)
        {
            return (NotFound(), null, 0);
        }

        var (client, access) = trainee.Value;
        return access.IsAllowed
            ? (null, client, routinesOnFree)
            : (new TrainingCommandResult(TrainingCommandStatus.Forbidden), null, 0);
    }

    /// <summary>The house's number of routines on Free; null while it is empty, which keeps routines switched off.</summary>
    private async Task<int?> RoutinesOnFreeAsync(CancellationToken cancellationToken)
    {
        var routinesOnFree =
            (await HouseReader.SettingsAsync(dbContext, tenantContext.TenantId, cancellationToken)).RoutinesOnFree;
        return routinesOnFree is > 0 ? routinesOnFree : null;
    }

    /// <summary>
    /// The most routines the client may keep now, and whether it is Free's: Free's number while they are held to Free
    /// (on Free, and no paid plan of the house covers today), else the paid ceiling.
    /// </summary>
    private async Task<(int Limit, bool IsFreeLimit)> RoutineLimitAsync(
        Guid clientProfileId,
        int routinesOnFree,
        CancellationToken cancellationToken)
    {
        var calendar = await CalendarAsync(cancellationToken);
        var onFree = await houseTiers.HeldToFreeAsync(clientProfileId, calendar.Today, decisions: null, cancellationToken);
        return (WorkoutRoutineRule.Ceiling(routinesOnFree, onFree)!.Value, onFree);
    }

    /// <summary>
    /// What a routine takes from a finished workout of the client's own: its exercises still in use in the library, in
    /// their order, each with the sets done there (at least one), at most a workout's 40. Not found for another
    /// person's, a discarded or removed one; refused for a program's, a running one, or one with nothing to keep.
    /// </summary>
    private async Task<(TrainingCommandResult? Refusal, IReadOnlyList<WorkoutRoutineStep> Steps)> RoutineStepsFromWorkoutAsync(
        Guid clientProfileId,
        Guid workoutId,
        CancellationToken cancellationToken)
    {
        var source = await dbContext.WorkoutExecutions.AsNoTracking()
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .SingleOrDefaultAsync(
                item => item.Id == workoutId &&
                        item.ClientProfileId == clientProfileId &&
                        item.RemovedAtUtc == null,
                cancellationToken);
        if (source is null)
        {
            return (NotFound(), []);
        }

        if (!source.IsOwn)
        {
            return (Conflict(OwnWorkoutConflictException.NotOwnCode, WorkoutRoutineRule.NotOwnMessage), []);
        }

        if (source.Status != WorkoutExecutionStatus.Completed)
        {
            return (Conflict(OwnWorkoutConflictException.NotFinishedCode, WorkoutRoutineRule.NotFinishedMessage), []);
        }

        var kept = await StillInPoolAsync(StepsOf(source), clientProfileId, cancellationToken);
        return kept.Count == 0
            ? (Conflict(WorkoutRoutineRule.EmptyCode, WorkoutRoutineRule.NothingToSaveMessage), [])
            : (null, [.. kept.Select(item => item.Step)]);
    }

    /// <summary>The exercises of a workout as a routine's steps: in their order, each with the sets done there, at least one.</summary>
    private static IReadOnlyList<WorkoutRoutineStep> StepsOf(WorkoutExecution source) =>
    [
        .. source.Exercises
            .OrderBy(item => item.Position)
            .ThenBy(item => item.Id)
            .Select(item => new WorkoutRoutineStep(
                item.ActualExerciseId,
                OwnWorkoutRule.SetsCarriedOver(item.Sets.Count(set => set.IsCompleted)))),
    ];

    /// <summary>
    /// Those of <paramref name="steps"/> still in use in the house's pool (LIB-004), or kept as the client's own while the
    /// house keeps them on (LIB-008), in their order, with the name each has now and the way it is logged now (TRN-055),
    /// at most a workout's 40.
    /// </summary>
    private async Task<IReadOnlyList<(WorkoutRoutineStep Step, string Name, SetLogging LoggedAs)>> StillInPoolAsync(
        IReadOnlyList<WorkoutRoutineStep> steps,
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        if (steps.Count == 0)
        {
            return [];
        }

        var ids = steps.Select(item => item.ExerciseId).Distinct().ToArray();
        var inPool = await (await HousePool.PickableForAsync(
                dbContext,
                tenantContext.TenantId,
                clientProfileId,
                cancellationToken))
            .Where(item => ids.Contains(item.Id))
            .Select(item => new { item.Id, item.Name, item.Logging })
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        return
        [
            .. steps
                .Where(item => inPool.ContainsKey(item.ExerciseId))
                .Take(OwnWorkoutRule.MaximumExercises)
                .Select(item => (item, inPool[item.ExerciseId].Name, ToSetLogging(inPool[item.ExerciseId].Logging))),
        ];
    }

    /// <summary>
    /// Routines as the trainee reads them: each exercise under the library's name now, or its own name for one of the
    /// client's own (LIB-008), whether a start would take it, and the house's day a workout was last started from each
    /// (one discarded or removed left out, ADR 0042). Since the trainee fix plan's CX21a (the lead's call L260) each carries
    /// its best: the strongest weighted set of its first exercise in use that the trainee lifted with a weight, from one
    /// grouped, tagged read for every routine read.
    /// </summary>
    private async Task<IReadOnlyList<WorkoutRoutineView>> ReadRoutinesAsync(
        Guid clientProfileId,
        List<WorkoutRoutine> routines,
        CancellationToken cancellationToken)
    {
        if (routines.Count == 0)
        {
            return [];
        }

        var exerciseIds = routines.SelectMany(item => item.Exercises).Select(item => item.ExerciseId).Distinct().ToArray();
        var exercises = await HousePool.LibraryAndOwnOf(dbContext, clientProfileId)
            .Where(item => exerciseIds.Contains(item.Id))
            .Select(item => new { item.Id, item.Name, item.IsArchived, IsOwn = item.OwnerClientProfileId != null })
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        // One of the client's own is in use while it is kept and the house keeps them on, as a start would take it.
        var ownOn = exercises.Values.Any(item => item.IsOwn) &&
                    await HousePool.OwnExercisesPerTraineeAsync(dbContext, tenantContext.TenantId, cancellationToken)
                        is not null;
        var routineIds = routines.Select(item => (Guid?)item.Id).ToArray();
        var lastStarted = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.SourceRoutineId != null &&
                           routineIds.Contains(item.SourceRoutineId) &&
                           item.RemovedAtUtc == null)
            .GroupBy(item => item.SourceRoutineId!.Value)
            .Select(group => new { RoutineId = group.Key, Day = group.Max(item => item.StartedOn) })
            .ToDictionaryAsync(item => item.RoutineId, item => item.Day, cancellationToken);
        bool InUse(Guid exerciseId) =>
            exercises.GetValueOrDefault(exerciseId) is { IsArchived: false } exercise && (!exercise.IsOwn || ownOn);
        var bests = await WorkoutRecordsReader.ReadBestsAsync(
            dbContext,
            clientProfileId,
            exercises.Keys.Where(InUse).ToArray(),
            cancellationToken);
        WorkoutRoutineBestView? BestOf(WorkoutRoutine routine) =>
            routine.Exercises.OrderBy(item => item.Position)
                .Where(item => InUse(item.ExerciseId) && bests.ContainsKey(item.ExerciseId))
                .Select(item => bests[item.ExerciseId])
                .Select(best => new WorkoutRoutineBestView(
                    best.ExerciseId,
                    exercises[best.ExerciseId].Name,
                    best.Repetitions,
                    best.Load,
                    best.Unit))
                .FirstOrDefault();
        return
        [
            .. routines.Select(routine => new WorkoutRoutineView(
                routine.Id,
                routine.Name,
                routine.Version,
                [
                    .. routine.Exercises.OrderBy(item => item.Position).Select(item =>
                    {
                        var exercise = exercises.GetValueOrDefault(item.ExerciseId);
                        return new WorkoutRoutineExerciseView(
                            item.ExerciseId,
                            exercise?.Name ?? string.Empty,
                            item.Position,
                            item.SetCount,
                            InUse(item.ExerciseId));
                    }),
                ],
                lastStarted.TryGetValue(routine.Id, out var day) ? day : null,
                BestOf(routine))),
        ];
    }

    private static bool IsOneRoutineNamePerClientViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneRoutineNamePerClient,
        };

    private static TrainingCommandResult RoutineNameTaken() =>
        Conflict(WorkoutRoutineRule.NameTakenCode, WorkoutRoutineRule.NameTakenMessage);

    private static TrainingCommandResult SuccessRoutine(WorkoutRoutineView view) =>
        new(TrainingCommandStatus.Success, Routine: view);

    private static long RoutineLockKey(Guid tenantId, Guid clientProfileId) =>
        BitConverter.ToInt64(tenantId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(tenantId.ToByteArray(), 8)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 8)
        ^ RoutineLockNamespace;
}
