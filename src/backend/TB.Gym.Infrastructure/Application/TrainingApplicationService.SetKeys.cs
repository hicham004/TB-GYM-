using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The set routes under a key (TRN-058, ADR 0050, the trainee fix plan's CX34a): a set's write in every coaching space,
/// and Add set and Remove set of a workout of one's own. A phone with no signal sends the same command again under its
/// key, on whatever version it last read; the first answer TB Gym gives is the command's, and each resend is answered as
/// the workout reads now. A command with no key never comes here and is served as before.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    private const string SetKeyReusedMessage = "This idempotency key was already used for another set.";

    private async Task<TrainingCommandResult> RecordSetActualKeyedAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        RecordSetActualRequest request,
        Guid idempotencyKey,
        CancellationToken cancellationToken)
    {
        if (idempotencyKey == Guid.Empty)
        {
            return EmptySetKey();
        }

        if (await SetKeyWorkoutClientAsync(workoutExecutionId, cancellationToken) is not { } clientProfileId)
        {
            return NotFound();
        }

        var fingerprint = WorkoutSetCommandRule.RecordFingerprint(
            tenantContext.TenantId, clientProfileId, workoutExecutionId, setPerformanceId, request);
        return await KeyedSetCommandAsync(
            workoutExecutionId,
            idempotencyKey,
            fingerprint,
            async token =>
            {
                var execution = await LoadExecutionAsync(workoutExecutionId, tracking: true, token);
                if (execution is null)
                {
                    return NotFound();
                }

                var (refusal, reader) = await ClientExecutionCheckAsync(execution, finishing: false, token);
                return refusal ?? await SaveSetActualAsync(
                    execution,
                    reader!,
                    setPerformanceId,
                    request,
                    () => dbContext.WorkoutSetCommands.Add(SpentSetKey(
                        idempotencyKey, WorkoutSetCommandKind.Record, clientProfileId, workoutExecutionId, setPerformanceId, fingerprint)),
                    token);
            },
            (spent, token) => ReplaySetWriteAsync(workoutExecutionId, spent.SetPerformanceId, token),
            cancellationToken);
    }

    private async Task<TrainingCommandResult> AddOwnWorkoutSetKeyedAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        uint version,
        Guid idempotencyKey,
        CancellationToken cancellationToken)
    {
        if (idempotencyKey == Guid.Empty)
        {
            return EmptySetKey();
        }

        if (await SetKeyWorkoutClientAsync(workoutExecutionId, cancellationToken) is not { } clientProfileId)
        {
            return NotFound();
        }

        var fingerprint = WorkoutSetCommandRule.SetFingerprint(
            WorkoutSetCommandKind.AddSet, tenantContext.TenantId, clientProfileId, workoutExecutionId, exercisePerformanceId);
        return await KeyedSetCommandAsync(
            workoutExecutionId,
            idempotencyKey,
            fingerprint,
            async token =>
            {
                var execution = await LoadOwnExecutionAsync(workoutExecutionId, token);
                if (execution is null)
                {
                    return NotFound();
                }

                return await OwnWorkoutRefusalAsync(execution, token) ?? await AddOwnSetAsync(
                    execution,
                    exercisePerformanceId,
                    version,
                    added => dbContext.WorkoutSetCommands.Add(SpentSetKey(
                        idempotencyKey, WorkoutSetCommandKind.AddSet, clientProfileId, workoutExecutionId, added, fingerprint)),
                    token);
            },
            (spent, token) => ReplayOwnSetChangeAsync(workoutExecutionId, spent.SetPerformanceId, token),
            cancellationToken);
    }

    private async Task<TrainingCommandResult> RemoveOwnWorkoutSetKeyedAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        uint version,
        Guid idempotencyKey,
        CancellationToken cancellationToken)
    {
        if (idempotencyKey == Guid.Empty)
        {
            return EmptySetKey();
        }

        if (await SetKeyWorkoutClientAsync(workoutExecutionId, cancellationToken) is not { } clientProfileId)
        {
            return NotFound();
        }

        var fingerprint = WorkoutSetCommandRule.SetFingerprint(
            WorkoutSetCommandKind.RemoveSet, tenantContext.TenantId, clientProfileId, workoutExecutionId, setPerformanceId);
        return await KeyedSetCommandAsync(
            workoutExecutionId,
            idempotencyKey,
            fingerprint,
            async token =>
            {
                var execution = await LoadOwnExecutionAsync(workoutExecutionId, token);
                if (execution is null)
                {
                    return NotFound();
                }

                return await OwnWorkoutRefusalAsync(execution, token) ?? await RemoveOwnSetAsync(
                    execution,
                    setPerformanceId,
                    version,
                    () => dbContext.WorkoutSetCommands.Add(SpentSetKey(
                        idempotencyKey, WorkoutSetCommandKind.RemoveSet, clientProfileId, workoutExecutionId, setPerformanceId, fingerprint)),
                    token);
            },
            (_, token) => ReplayOwnSetChangeAsync(workoutExecutionId, addedSetPerformanceId: null, token),
            cancellationToken);
    }

    /// <summary>
    /// Runs one keyed command in one transaction: a row lock on the workout (which moves no version), then the key read
    /// under it. A key spent on the same command is answered by <paramref name="replay"/> before any other check, since the
    /// write it repeats is done (the lead's call L388); a key spent on another is refused with nothing of it shown; a key
    /// not spent runs <paramref name="write"/>, which adds the key beside its change, and commits only its success, so a
    /// refusal keeps nothing and the same key is judged afresh when it comes again.
    /// </summary>
    private async Task<TrainingCommandResult> KeyedSetCommandAsync(
        Guid workoutExecutionId,
        Guid idempotencyKey,
        string fingerprint,
        Func<CancellationToken, Task<TrainingCommandResult>> write,
        Func<SpentSetCommand, CancellationToken, Task<TrainingCommandResult>> replay,
        CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        try
        {
            return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                dbContext.ChangeTracker.Clear();
                await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
                await dbContext.Database.ExecuteSqlAsync(
                    $"""
                    SELECT 1 FROM training."WorkoutExecutions"
                    WHERE "TenantId" = {tenantId} AND "Id" = {workoutExecutionId}
                    FOR UPDATE /* workout-set-key */
                    """,
                    cancellationToken);
                if (await SpentSetCommandAsync(idempotencyKey, cancellationToken) is { } spent)
                {
                    var answer = spent.Fingerprint == fingerprint
                        ? await replay(spent, cancellationToken)
                        : SetKeyReused();
                    await transaction.RollbackAsync(cancellationToken);
                    return answer;
                }

                var result = await write(cancellationToken);
                if (result.Status == TrainingCommandStatus.Success)
                {
                    await transaction.CommitAsync(cancellationToken);
                }
                else
                {
                    await transaction.RollbackAsync(cancellationToken);
                }

                return result;
            });
        }
        catch (DbUpdateException exception) when (IsSetKeyViolation(exception))
        {
            // The same key spent on another workout first, which this workout's row lock does not hold back.
            dbContext.ChangeTracker.Clear();
            return await SpentSetCommandAsync(idempotencyKey, cancellationToken) is { } spent && spent.Fingerprint == fingerprint
                ? await replay(spent, cancellationToken)
                : SetKeyReused();
        }
        finally
        {
            dbContext.ChangeTracker.Clear();
        }
    }

    /// <summary>
    /// The workout's 404s as every set route answers them, before anything is locked: missing, taken out of the record
    /// (removed or discarded), or not the signed-in client's. Its client when none applies.
    /// </summary>
    private async Task<Guid?> SetKeyWorkoutClientAsync(Guid workoutExecutionId, CancellationToken cancellationToken)
    {
        var workout = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.Id == workoutExecutionId)
            .Select(item => new { item.ClientProfileId, item.RemovedAtUtc })
            .SingleOrDefaultAsync(cancellationToken);
        if (workout is null || workout.RemovedAtUtc is not null)
        {
            return null;
        }

        var client = await FindSelfClientAsync(cancellationToken);
        return client is not null && client.Id == workout.ClientProfileId ? client.Id : null;
    }

    /// <summary>
    /// A set's write answered again (the lead's call L387): the set as it stands, the workout's version now and its record
    /// as a fresh answer reads it, the estimate only where D10 lets it show and only while Training is open. A set taken
    /// out since answers as a changed workout, so the phone reads it again.
    /// </summary>
    private async Task<TrainingCommandResult> ReplaySetWriteAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        CancellationToken cancellationToken)
    {
        var execution = await LoadExecutionAsync(workoutExecutionId, tracking: false, cancellationToken);
        if (execution is null || execution.IsRemoved || await FindSelfClientAsync(cancellationToken) is not { } client)
        {
            return NotFound();
        }

        var saved = execution.Exercises.SelectMany(item => item.Sets).SingleOrDefault(item => item.Id == setPerformanceId);
        if (saved is null)
        {
            return ConcurrencyConflict();
        }

        // While Training is closed a blocked trainee is on no tier, so no estimate is shown then rather than Free's leaking (D10).
        var record = await SavedSetRecordAsync(execution, saved, cancellationToken);
        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        return SuccessSet(execution, saved, record,
            access.IsAllowed && record?.Strength is not null &&
            await ShowsRecordEstimateAsync(new RecordReader(client, access), cancellationToken));
    }

    /// <summary>
    /// Add set or Remove set answered again: the workout as it reads now, an add's answer naming the set that command made,
    /// even once it was removed since.
    /// </summary>
    private async Task<TrainingCommandResult> ReplayOwnSetChangeAsync(
        Guid workoutExecutionId,
        Guid? addedSetPerformanceId,
        CancellationToken cancellationToken)
    {
        var execution = await LoadOwnExecutionAsync(workoutExecutionId, cancellationToken);
        return execution is null || execution.IsRemoved
            ? NotFound()
            : SuccessOwn((await ReadOwnWorkoutAsync(execution, cancellationToken)) with
            {
                AddedSetPerformanceId = addedSetPerformanceId,
            });
    }

    private async Task<SpentSetCommand?> SpentSetCommandAsync(Guid idempotencyKey, CancellationToken cancellationToken) =>
        await dbContext.WorkoutSetCommands.AsNoTracking()
            .Where(item => item.IdempotencyKey == idempotencyKey)
            .Select(item => new SpentSetCommand(item.Fingerprint, item.SetPerformanceId))
            .SingleOrDefaultAsync(cancellationToken);

    private WorkoutSetCommand SpentSetKey(
        Guid idempotencyKey,
        WorkoutSetCommandKind kind,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid setPerformanceId,
        string fingerprint) =>
        WorkoutSetCommand.Record(
            tenantContext.TenantId, idempotencyKey, kind, clientProfileId, workoutExecutionId, setPerformanceId, fingerprint, clock.UtcNow);

    private static bool IsSetKeyViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneWorkoutSetCommandPerKey,
        };

    private static TrainingCommandResult EmptySetKey() =>
        Invalid("idempotencyKey", "A non-empty idempotency key is required.");

    private static TrainingCommandResult SetKeyReused() => Conflict("idempotency_conflict", SetKeyReusedMessage);

    /// <param name="Fingerprint">The normalized command the key was spent on.</param>
    /// <param name="SetPerformanceId">The set it wrote, added or removed.</param>
    private sealed record SpentSetCommand(string Fingerprint, Guid SetPerformanceId);
}
