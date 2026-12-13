using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Exercises of one's own (LIB-008, the trainee fix plan's T11a, decision D4), composed here as the library's table, the
/// house's mark and setting, the caller's own profile and the access port meet nowhere else. Its caller is a current
/// client of the house while Training is open to them; the house's setting <c>OwnExercisesPerTrainee</c> switches them
/// on and caps how many are kept, the same on every plan.
/// </summary>
/// <remarks>
/// Each read and write reaches the caller's own rows alone: the library-only filter is switched off for them, the
/// tenant filter stays on, and the owner is the profile <c>CurrentFor</c> finds, never one a request names. A removed
/// exercise that a workout or a routine names is archived, so history keeps it; one nothing names is deleted.
/// </remarks>
internal sealed class OwnExerciseService(
    GymDbContext dbContext,
    ITenantContext tenantContext,
    ICurrentUser currentUser,
    ICoachingFeatureAccessService featureAccess)
    : IOwnExerciseService
{
    public async Task<OwnExerciseResult> ListAsync(CancellationToken cancellationToken)
    {
        var trainee = await TraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var exercises = await ExerciseLibraryApplicationService.InNameOrder(
                Own(trainee.ClientId).AsNoTracking().Where(item => !item.IsArchived))
            .ToListAsync(cancellationToken);
        var logged = await LoggedAsync(trainee.ClientId, [.. exercises.Select(item => item.Id)], cancellationToken);
        return new OwnExerciseResult(
            OwnExerciseStatus.Success,
            List: new OwnExercisesView(
                [.. exercises.Select(item => View(item, logged.Contains(item.Id)))],
                trainee.Limit,
                exercises.Count,
                exercises.Count < trainee.Limit));
    }

    public async Task<OwnExerciseResult> AddAsync(AddOwnExerciseRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await TraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        string name;
        ExerciseClassification type;
        try
        {
            name = OwnExerciseRule.Name(request.Name);
        }
        catch (ArgumentException exception)
        {
            return Invalid("name", exception.PersonMessage());
        }

        try
        {
            type = OwnExerciseRule.Type(request.Type);
        }
        catch (ArgumentException exception)
        {
            return Invalid("type", exception.PersonMessage());
        }

        // None reads reps and a weight (TRN-054).
        var logging = ExerciseLogging.Reps;
        if (request.Logging is not null)
        {
            try
            {
                logging = ExerciseLoggingRule.Logging(request.Logging);
            }
            catch (ArgumentException exception)
            {
                return Invalid(ExerciseLoggingRule.Field, exception.PersonMessage());
            }
        }

        var tenantId = tenantContext.TenantId;
        var clientId = trainee.ClientId;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                // One add at a time per trainee, so two adds at once cannot both slip under the cap. A removed one
                // no longer counts (the lead's call L11).
                await dbContext.Database.ExecuteSqlAsync(
                    $"SELECT pg_advisory_xact_lock({HousePool.OwnExerciseLockKey(tenantId, clientId)}) /* own-exercises */",
                    cancellationToken);
                if (await Own(clientId).CountAsync(item => !item.IsArchived, cancellationToken) >= trainee.Limit)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return Conflict(OwnExerciseRule.LimitCode, OwnExerciseRule.LimitRefusal(trainee.Limit));
                }

                var exercise = Exercise.CreateOwn(tenantId, clientId, name, type, logging);
                dbContext.Exercises.Add(exercise);
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return Success(View(exercise, isLogged: false));
            });
        }
        catch (DbUpdateException exception) when (IsNameTaken(exception))
        {
            return Conflict(OwnExerciseRule.NameTakenCode, OwnExerciseRule.NameTakenMessage);
        }
    }

    public async Task<OwnExerciseResult> ChangeAsync(
        Guid exerciseId,
        ChangeOwnExerciseRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await TraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        string name;
        try
        {
            name = OwnExerciseRule.Name(request.Name);
        }
        catch (ArgumentException exception)
        {
            return Invalid("name", exception.PersonMessage());
        }

        ExerciseClassification? type = null;
        if (request.Type is not null)
        {
            try
            {
                type = OwnExerciseRule.Type(request.Type);
            }
            catch (ArgumentException exception)
            {
                return Invalid("type", exception.PersonMessage());
            }
        }

        ExerciseLogging? logging = null;
        if (request.Logging is not null)
        {
            try
            {
                logging = ExerciseLoggingRule.Logging(request.Logging);
            }
            catch (ArgumentException exception)
            {
                return Invalid(ExerciseLoggingRule.Field, exception.PersonMessage());
            }
        }

        var exercise = await Own(trainee.ClientId).SingleOrDefaultAsync(
            item => item.Id == exerciseId && !item.IsArchived,
            cancellationToken);
        if (exercise is null)
        {
            return NotFound();
        }

        var isLogged = (await LoggedAsync(trainee.ClientId, [exercise.Id], cancellationToken)).Count > 0;
        var wantedType = type ?? exercise.Classification;
        var wantedLogging = logging ?? exercise.Logging;
        // The type labels every set logged on it, so it stays once one is (LIB-008). A set logged between this read and
        // the save would change only that label, never a figure: no figure reads the type.
        if (wantedType != exercise.Classification && isLogged)
        {
            return Conflict(OwnExerciseRule.TypeLockedCode, OwnExerciseRule.TypeLockedMessage);
        }

        // The way of logging locks with the type, asked by the same read (the lead's call L353). A set logged between
        // this read and the save keeps its own way: a workout keeps the way its exercise was added with (TRN-054).
        if (wantedLogging != exercise.Logging && isLogged)
        {
            return Conflict(OwnExerciseRule.LoggingLockedCode, OwnExerciseRule.LoggingLockedMessage);
        }

        // What already stands writes nothing, whatever version comes.
        if (!exercise.ChangeOwn(name, wantedType, wantedLogging))
        {
            return Success(View(exercise, isLogged));
        }

        dbContext.Entry(exercise).Property(item => item.Version).OriginalValue = request.Version;
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsNameTaken(exception))
        {
            return Conflict(OwnExerciseRule.NameTakenCode, OwnExerciseRule.NameTakenMessage);
        }

        return Success(View(exercise, isLogged));
    }

    public async Task<OwnExerciseResult> RemoveAsync(
        Guid exerciseId,
        RemoveOwnExerciseRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await TraineeAsync(cancellationToken);
        if (trainee.Refusal is { } refusal)
        {
            return refusal;
        }

        var tenantId = tenantContext.TenantId;
        var clientId = trainee.ClientId;
        return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            // The trainee's lock, whole: adding one of their own exercises to a workout holds it shared, so the
            // question below sees every workout that names this one, and an add after the delete finds nothing.
            await dbContext.Database.ExecuteSqlAsync(
                $"SELECT pg_advisory_xact_lock({HousePool.OwnExerciseLockKey(tenantId, clientId)}) /* own-exercises */",
                cancellationToken);
            var exercise = await Own(clientId).SingleOrDefaultAsync(
                item => item.Id == exerciseId && !item.IsArchived,
                cancellationToken);
            if (exercise is null)
            {
                return NotFound();
            }

            // Named by a workout, logged or not, or by a routine: archived, so the workout keeps what it names and
            // history its name; it leaves the list, the count and the picker (L11). Nothing names it: deleted.
            var isNamed = await IsNamedAsync(exercise.Id, cancellationToken);
            dbContext.Entry(exercise).Property(item => item.Version).OriginalValue = request.Version;
            if (isNamed)
            {
                exercise.Archive();
            }
            else
            {
                dbContext.Exercises.Remove(exercise);
            }

            try
            {
                await dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                return ConcurrencyConflict();
            }

            await transaction.CommitAsync(cancellationToken);
            return new OwnExerciseResult(OwnExerciseStatus.Removed);
        });
    }

    /// <summary>
    /// The caller as a trainee of the house: missing when the workspace is not the house, they are no current client of
    /// it, or the house keeps exercises of one's own off; forbidden while Training is closed to them.
    /// </summary>
    private async Task<(OwnExerciseResult? Refusal, Guid ClientId, int Limit)> TraineeAsync(
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId || !tenantContext.HasTenant)
        {
            return (NotFound(), Guid.Empty, 0);
        }

        var tenantId = tenantContext.TenantId;
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantId, cancellationToken))
        {
            return (NotFound(), Guid.Empty, 0);
        }

        var clientId = await dbContext.ClientProfiles.AsNoTracking()
            .CurrentFor(userId)
            .Select(profile => (Guid?)profile.Id)
            .SingleOrDefaultAsync(cancellationToken);
        if (clientId is null ||
            await HousePool.OwnExercisesPerTraineeAsync(dbContext, tenantId, cancellationToken) is not { } limit)
        {
            return (NotFound(), Guid.Empty, 0);
        }

        var access = await featureAccess.EvaluateAsync(tenantId, clientId.Value, CoachingFeature.Training, cancellationToken);
        return access.IsAllowed
            ? (null, clientId.Value, limit)
            : (new OwnExerciseResult(OwnExerciseStatus.Forbidden), Guid.Empty, 0);
    }

    /// <summary>The caller's own rows, kept and removed, tracked; nobody else's.</summary>
    private IQueryable<Exercise> Own(Guid clientProfileId) =>
        dbContext.Exercises
            .IgnoreQueryFilters([GymDbContext.LibraryOnlyFilter])
            .Where(item => item.OwnerClientProfileId == clientProfileId);

    /// <summary>Which of these exercises carry a set the client logged, in any workout of theirs.</summary>
    private async Task<HashSet<Guid>> LoggedAsync(
        Guid clientProfileId,
        Guid[] exerciseIds,
        CancellationToken cancellationToken)
    {
        if (exerciseIds.Length == 0)
        {
            return [];
        }

        var logged = await (
                from set in dbContext.WorkoutSetPerformances.AsNoTracking()
                join performance in dbContext.WorkoutExercisePerformances.AsNoTracking()
                    on new { set.TenantId, Id = set.WorkoutExercisePerformanceId }
                    equals new { performance.TenantId, performance.Id }
                join workout in dbContext.WorkoutExecutions.AsNoTracking()
                    on new { performance.TenantId, Id = performance.WorkoutExecutionId }
                    equals new { workout.TenantId, workout.Id }
                where exerciseIds.Contains(performance.ActualExerciseId) &&
                      workout.ClientProfileId == clientProfileId &&
                      set.IsCompleted
                select performance.ActualExerciseId)
            .Distinct()
            .ToListAsync(cancellationToken);
        return [.. logged];
    }

    /// <summary>Whether a workout, whatever its state, or a routine names the exercise.</summary>
    private async Task<bool> IsNamedAsync(Guid exerciseId, CancellationToken cancellationToken) =>
        await dbContext.WorkoutExercisePerformances.AsNoTracking().AnyAsync(
            item => item.ActualExerciseId == exerciseId || item.PrescribedExerciseId == exerciseId,
            cancellationToken) ||
        await dbContext.WorkoutRoutineExercises.AsNoTracking().AnyAsync(
            item => item.ExerciseId == exerciseId,
            cancellationToken);

    private static OwnExerciseView View(Exercise exercise, bool isLogged) =>
        new(exercise.Id, exercise.Name, exercise.Classification, exercise.Version, isLogged, exercise.Logging);

    private static bool IsNameTaken(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneOwnExerciseNamePerClient,
        };

    private static OwnExerciseResult Success(OwnExerciseView view) =>
        new(OwnExerciseStatus.Success, Exercise: view);

    private static OwnExerciseResult Invalid(string field, string message) =>
        new(OwnExerciseStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static OwnExerciseResult NotFound() => new(OwnExerciseStatus.NotFound);

    private static OwnExerciseResult Conflict(string code, string message) =>
        new(OwnExerciseStatus.Conflict, Code: code, Message: message);

    private static OwnExerciseResult ConcurrencyConflict() =>
        Conflict("concurrency_conflict", "The exercise was changed by another request.");
}
