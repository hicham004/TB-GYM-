using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed class StrengthApplicationService(
    GymDbContext dbContext,
    ITenantContext tenantContext,
    IClock clock,
    ICurrentUser currentUser,
    ICoachingFeatureAccessService featureAccessService)
    : IStrengthApplicationService
{
    private const string ManualMethodVersion = "1.0";

    public async Task<StrengthCommandResult> RecordOwnAsync(
        RecordOwnMaxRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await OwnTraineeAsync(cancellationToken);
        var exerciseName = trainee is null ? null : await HouseLiftNameAsync(request.ExerciseId, cancellationToken);
        if (trainee is null || exerciseName is null)
        {
            return new StrengthCommandResult(StrengthCommandStatus.NotFound);
        }

        var clientId = trainee.Value.Client.Id;
        // The key is optional on this route through phase C (the lead's call L164); with one, a retry answers the first
        // record before the access checks, so a save that went through answers the same after the plan stops (STR-022).
        if (request.IdempotencyKey is { } key)
        {
            if (key == Guid.Empty)
            {
                return Invalid("idempotencyKey", OwnMaxKeyRequired);
            }

            var earlier = await KeyedMaxAsync(key, cancellationToken);
            if (earlier is not null)
            {
                return TypedAnswer(earlier, clientId, request, exerciseName);
            }
        }

        if (await OwnMaxRefusalAsync(trainee.Value, cancellationToken) is { } refusal)
        {
            return new StrengthCommandResult(refusal.Status, Code: refusal.Code, Message: refusal.Message);
        }

        var problems = TraineeMaxRule.Problems(request.Value, request.Unit);
        if (problems.Count > 0)
        {
            return new StrengthCommandResult(StrengthCommandStatus.Invalid, Errors: ErrorsOf(problems));
        }

        var record = TraineeMaxRule.Record(
            tenantContext.TenantId,
            clientId,
            request.ExerciseId,
            request.Value,
            request.Unit,
            trainee.Value.Today,
            request.IdempotencyKey);
        dbContext.StrengthMaxRecords.Add(record);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsKeyViolation(exception))
        {
            // Two saves at once under one key: the second meets the index, reads the first and answers as a retry.
            dbContext.ChangeTracker.Clear();
            var first = await KeyedMaxAsync(request.IdempotencyKey!.Value, cancellationToken);
            return first is null ? OwnMaxKeyConflict() : TypedAnswer(first, clientId, request, exerciseName);
        }

        return new StrengthCommandResult(StrengthCommandStatus.Success, ToView(record, exerciseName));
    }

    public async Task<MaxFromSetCommandResult> RecordOwnFromSetAsync(
        RecordOwnMaxFromSetRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await OwnTraineeAsync(cancellationToken);
        var exerciseName = trainee is null ? null : await HouseLiftNameAsync(request.ExerciseId, cancellationToken);
        if (trainee is null || exerciseName is null)
        {
            return new MaxFromSetCommandResult(StrengthCommandStatus.NotFound);
        }

        // The key is required on this route, which is new (L164); a retry is answered before the access checks.
        if (request.IdempotencyKey is not { } key || key == Guid.Empty)
        {
            return InvalidFromSet("idempotencyKey", OwnMaxKeyRequired);
        }

        var clientId = trainee.Value.Client.Id;
        var earlier = await KeyedMaxAsync(key, cancellationToken);
        if (earlier is not null)
        {
            return await SetAnswerAsync(earlier, clientId, request, exerciseName, cancellationToken);
        }

        if (await OwnMaxRefusalAsync(trainee.Value, cancellationToken) is { } refusal)
        {
            return new MaxFromSetCommandResult(refusal.Status, Code: refusal.Code, Message: refusal.Message);
        }

        var problems = TraineeMaxRule.SetProblems(request.Load, request.Repetitions, request.Unit);
        if (problems.Count > 0)
        {
            return new MaxFromSetCommandResult(StrengthCommandStatus.Invalid, Errors: ErrorsOf(problems));
        }

        // The coach's two factories, in one save: a training max never stands without the estimate it names (STR-017).
        var recorded = TraineeMaxRule.FromSet(
            tenantContext.TenantId,
            clientId,
            request.ExerciseId,
            request.Load,
            request.Repetitions,
            request.Unit,
            trainee.Value.Today,
            key);
        dbContext.StrengthMaxRecords.Add(recorded.Estimate);
        dbContext.StrengthMaxRecords.Add(recorded.TrainingMax);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsKeyViolation(exception))
        {
            dbContext.ChangeTracker.Clear();
            var first = await KeyedMaxAsync(key, cancellationToken);
            return first is null
                ? OwnSetKeyConflict()
                : await SetAnswerAsync(first, clientId, request, exerciseName, cancellationToken);
        }

        return new MaxFromSetCommandResult(
            StrengthCommandStatus.Success,
            new MaxFromSetView(ToView(recorded.Estimate, exerciseName), ToView(recorded.TrainingMax, exerciseName)));
    }

    public async Task<MaxPreviewCommandResult> PreviewOwnFromSetAsync(
        PreviewOwnMaxFromSetRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await OwnTraineeAsync(cancellationToken);
        if (trainee is null)
        {
            return new MaxPreviewCommandResult(StrengthCommandStatus.NotFound);
        }

        if (await OwnMaxRefusalAsync(trainee.Value, cancellationToken) is { } refusal)
        {
            return new MaxPreviewCommandResult(refusal.Status, Code: refusal.Code, Message: refusal.Message);
        }

        var problems = TraineeMaxRule.SetProblems(request.Load, request.Repetitions, request.Unit);
        return problems.Count > 0
            ? new MaxPreviewCommandResult(StrengthCommandStatus.Invalid, Errors: ErrorsOf(problems))
            : new MaxPreviewCommandResult(
                StrengthCommandStatus.Success,
                EstimateView(new EpleyOneRepMaxEstimator(), request.Load, request.Repetitions, request.Unit));
    }

    private const string OwnMaxKeyRequired = "A non-empty idempotency key is required.";

    /// <summary>
    /// The current self-directed trainee of the house and the house's today; null outside the house and for anyone
    /// else, whom a coach's maxes belong to (STR-021).
    /// </summary>
    private async Task<(ClientProfile Client, DateOnly Today)?> OwnTraineeAsync(CancellationToken cancellationToken)
    {
        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
        var client = !calendar.IsHouse || currentUser.UserId is not { } userId
            ? null
            : await dbContext.ClientProfiles.AsNoTracking().CurrentFor(userId).SingleOrDefaultAsync(cancellationToken);
        // The house's own trainee alone: a coach's client, or one the house invited, has a coach to record it (STR-021).
        return client is { IsSelfDirected: true } ? (client, calendar.Today) : null;
    }

    /// <summary>
    /// A lift of the house's library by id, its name; any lift, an archived one too, since a program on the list may
    /// still work its weights out from it. Null for a lift of no such id here.
    /// </summary>
    private Task<string?> HouseLiftNameAsync(Guid exerciseId, CancellationToken cancellationToken) =>
        dbContext.Exercises.AsNoTracking()
            .Where(item => item.Id == exerciseId)
            .Select(item => item.Name)
            .SingleOrDefaultAsync(cancellationToken);

    /// <summary>
    /// Why the trainee may not record a max now: Training closed (403), or no Pro plan granting today (409), since
    /// typing a max is for a program, which needs Pro (TRN-034); Free has no calculations (decision 26), and on Max the
    /// coach records the maxes. Null when they may.
    /// </summary>
    private async Task<(StrengthCommandStatus Status, string? Code, string? Message)?> OwnMaxRefusalAsync(
        (ClientProfile Client, DateOnly Today) trainee,
        CancellationToken cancellationToken)
    {
        var access = await featureAccessService.EvaluateAsync(
            tenantContext.TenantId, trainee.Client.Id, CoachingFeature.Training, cancellationToken);
        if (!access.IsAllowed)
        {
            return (StrengthCommandStatus.Forbidden, null, null);
        }

        return await HouseProgramPlans.GrantingPassAsync(dbContext, trainee.Client.Id, trainee.Today, cancellationToken) is null
            ? (StrengthCommandStatus.Conflict, "house_program_needs_pass",
                $"Typing your max is for a program, which needs {HouseTierNames.Pro}.")
            : null;
    }

    /// <summary>The max recorded under a key in this space (the query filter hides another space's), if any (STR-022).</summary>
    private Task<StrengthMaxRecord?> KeyedMaxAsync(Guid key, CancellationToken cancellationToken) =>
        dbContext.StrengthMaxRecords.AsNoTracking()
            .SingleOrDefaultAsync(item => item.IdempotencyKey == key, cancellationToken);

    /// <summary>A typed max sent again under a key: the first record when it is the same, else a conflict (L167).</summary>
    private static StrengthCommandResult TypedAnswer(
        StrengthMaxRecord earlier,
        Guid clientId,
        RecordOwnMaxRequest request,
        string exerciseName) =>
        TraineeMaxRule.IsTypedRetry(earlier, clientId, request.ExerciseId, request.Value, request.Unit)
            ? new StrengthCommandResult(StrengthCommandStatus.Success, ToView(earlier, exerciseName))
            : OwnMaxKeyConflict();

    /// <summary>A max from a set sent again under a key: both first records when it is the same set, else a conflict.</summary>
    private async Task<MaxFromSetCommandResult> SetAnswerAsync(
        StrengthMaxRecord earlier,
        Guid clientId,
        RecordOwnMaxFromSetRequest request,
        string exerciseName,
        CancellationToken cancellationToken)
    {
        if (!TraineeMaxRule.IsSetRetry(earlier, clientId, request.ExerciseId, request.Load, request.Repetitions, request.Unit))
        {
            return OwnSetKeyConflict();
        }

        var trainingMax = await dbContext.StrengthMaxRecords.AsNoTracking()
            .SingleOrDefaultAsync(item => item.SourceEstimateId == earlier.Id, cancellationToken);
        return trainingMax is null
            ? OwnSetKeyConflict()
            : new MaxFromSetCommandResult(
                StrengthCommandStatus.Success,
                new MaxFromSetView(ToView(earlier, exerciseName), ToView(trainingMax, exerciseName)));
    }

    private static StrengthCommandResult OwnMaxKeyConflict() =>
        new(StrengthCommandStatus.Conflict, Code: "idempotency_conflict", Message: OwnMaxKeyUsed);

    private static MaxFromSetCommandResult OwnSetKeyConflict() =>
        new(StrengthCommandStatus.Conflict, Code: "idempotency_conflict", Message: OwnMaxKeyUsed);

    private const string OwnMaxKeyUsed = "This idempotency key was already used for another max.";

    private static bool IsKeyViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneTraineeMaxPerKey,
        };

    private static Dictionary<string, string[]> ErrorsOf(IReadOnlyDictionary<string, string> problems) =>
        problems.ToDictionary(item => item.Key, item => new[] { item.Value }, StringComparer.Ordinal);

    private const string ProgramMaxMethodKey = "ProgramMax";

    public async Task<StrengthMaxPage?> ListAsync(
        Guid clientProfileId,
        Guid? exerciseId,
        bool includeProgramMaxes,
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        if (!await dbContext.ClientProfiles.AsNoTracking()
                .AnyAsync(item => item.Id == clientProfileId, cancellationToken))
        {
            return null;
        }

        var query = dbContext.StrengthMaxRecords.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId);
        if (exerciseId is { } id)
        {
            query = query.Where(item => item.ExerciseId == id);
        }

        var joined = query
            .Join(
                dbContext.Exercises.AsNoTracking(),
                record => new { record.TenantId, Id = record.ExerciseId },
                exercise => new { exercise.TenantId, exercise.Id },
                (record, exercise) => new { Record = record, exercise.Name });
        if (includeProgramMaxes)
        {
            // STR-015: one history per lift, each fact stored once. One client's recorded and program maxes
            // are few, so they are merged and paged here rather than copied into one table.
            var recorded = await joined.ToListAsync(cancellationToken);
            var merged = recorded
                .Select(item => ToView(item.Record, item.Name))
                .Concat(await ListProgramMaxesAsync(clientProfileId, exerciseId, cancellationToken))
                .OrderByDescending(item => item.EffectiveDate)
                .ThenByDescending(item => item.CreatedAtUtc)
                .ThenByDescending(item => item.Id)
                .ToArray();
            return new StrengthMaxPage(merged.Length, skip, take, merged.Skip(skip).Take(take).ToArray());
        }

        var total = await joined.CountAsync(cancellationToken);
        var rows = await joined
            .OrderByDescending(item => item.Record.EffectiveDate)
            .ThenByDescending(item => item.Record.CreatedAtUtc)
            .ThenByDescending(item => item.Record.Id)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return new StrengthMaxPage(
            total,
            skip,
            take,
            rows.Select(item => ToView(item.Record, item.Name)).ToArray());
    }

    public async Task<StrengthCommandResult> RecordAsync(
        Guid clientProfileId,
        RecordStrengthMaxRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            if (!await dbContext.ClientProfiles.AsNoTracking()
                    .AnyAsync(item => item.Id == clientProfileId, cancellationToken) ||
                !await dbContext.Exercises.AsNoTracking()
                    .AnyAsync(item => item.Id == request.ExerciseId && !item.IsArchived, cancellationToken))
            {
                return new StrengthCommandResult(StrengthCommandStatus.NotFound);
            }

            if (request.SourceWorkoutExecutionId is { } executionId &&
                !await dbContext.WorkoutExecutions.AsNoTracking().AnyAsync(
                    // A workout the client took out of their record (ADR 0042) is no source of a max.
                    item => item.Id == executionId && item.ClientProfileId == clientProfileId && item.RemovedAtUtc == null,
                    cancellationToken))
            {
                return Invalid("sourceWorkoutExecutionId", "The source workout does not belong to this client.");
            }

            var (methodKey, methodVersion) = ResolveMethod(request);
            var record = StrengthMaxRecord.Create(
                tenantContext.TenantId,
                clientProfileId,
                request.ExerciseId,
                request.Kind,
                request.Value,
                request.Unit,
                request.EffectiveDate,
                request.Source,
                methodKey,
                methodVersion,
                request.SourceWorkoutExecutionId,
                request.Note);
            dbContext.StrengthMaxRecords.Add(record);
            await dbContext.SaveChangesAsync(cancellationToken);

            var exerciseName = await dbContext.Exercises.AsNoTracking()
                .Where(item => item.Id == request.ExerciseId)
                .Select(item => item.Name)
                .SingleAsync(cancellationToken);
            return new StrengthCommandResult(StrengthCommandStatus.Success, ToView(record, exerciseName));
        }
        catch (ArgumentException exception)
        {
            return Invalid("max", exception.PersonMessage());
        }
    }

    public async Task<MaxFromSetCommandResult> RecordFromSetAsync(
        Guid clientProfileId,
        RecordMaxFromSetRequest request,
        CancellationToken cancellationToken)
    {
        if (!await dbContext.ClientProfiles.AsNoTracking()
                .AnyAsync(item => item.Id == clientProfileId, cancellationToken) ||
            !await dbContext.Exercises.AsNoTracking()
                .AnyAsync(item => item.Id == request.ExerciseId && !item.IsArchived, cancellationToken))
        {
            return new MaxFromSetCommandResult(StrengthCommandStatus.NotFound);
        }

        // The day they did the set, in the workspace's calendar (SYS-008): a set not done yet implies nothing.
        if (request.EffectiveDate > await GetTenantTodayAsync(cancellationToken))
        {
            return InvalidFromSet("effectiveDate", "A max from a set is for today or a day that has passed.");
        }

        if (!Enum.IsDefined(request.Unit))
        {
            return InvalidFromSet("unit", "Choose kilograms or pounds.");
        }

        StrengthMaxRecord estimate;
        try
        {
            estimate = StrengthMaxRecord.EstimateFromSet(
                tenantContext.TenantId,
                clientProfileId,
                request.ExerciseId,
                request.Load,
                request.Repetitions,
                request.Unit,
                request.EffectiveDate,
                request.Note);
        }
        catch (ArgumentException exception)
        {
            return InvalidFromSet(
                exception.ParamName switch
                {
                    "repetitions" or "load" or "note" => exception.ParamName,
                    _ => "max",
                },
                exception.PersonMessage());
        }

        // Both or neither: one save, so a training max never stands without the estimate it names.
        var trainingMax = request.AlsoSetTrainingMax ? StrengthMaxRecord.TrainingMaxFromEstimate(estimate) : null;
        dbContext.StrengthMaxRecords.Add(estimate);
        if (trainingMax is not null)
        {
            dbContext.StrengthMaxRecords.Add(trainingMax);
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        var exerciseName = await dbContext.Exercises.AsNoTracking()
            .Where(item => item.Id == request.ExerciseId)
            .Select(item => item.Name)
            .SingleAsync(cancellationToken);
        return new MaxFromSetCommandResult(
            StrengthCommandStatus.Success,
            new MaxFromSetView(
                ToView(estimate, exerciseName),
                trainingMax is null ? null : ToView(trainingMax, exerciseName)));
    }

    public OneRepMaxEstimateView Estimate(EstimateOneRepMaxRequest request)
    {
        // An empty body leaves the method out; it is refused like an unknown one (audit SEC-4).
        IOneRepMaxEstimator estimator = request.MethodKey?.Trim().ToUpperInvariant() switch
        {
            "EPLEY" => new EpleyOneRepMaxEstimator(),
            "BRZYCKI" => new BrzyckiOneRepMaxEstimator(),
            _ => throw new ArgumentException("Supported estimate methods are Epley and Brzycki.", nameof(request)),
        };

        return EstimateView(estimator, request.Load, request.Repetitions, request.Unit);
    }

    /// <summary>
    /// An estimate with its sentence and the training max at 90 % it would set, for the coach's calculator and the
    /// trainee's preview alike (STR-017, STR-023).
    /// </summary>
    private static OneRepMaxEstimateView EstimateView(
        IOneRepMaxEstimator estimator,
        decimal load,
        int repetitions,
        LoadUnit unit)
    {
        var estimate = estimator.Estimate(load, repetitions);
        return new OneRepMaxEstimateView(
            estimate,
            unit,
            estimator.MethodKey,
            estimator.Version,
            "Population-level estimate only; individual response varies and the value is not physiologically exact.",
            estimator.Explain(load, repetitions, unit),
            // What "Also set their training max at 90 %" would record, so the screen shows the server's number.
            estimate <= 2_000m
                ? new TrainingMaxShareView(
                    TrainingMaxShare.Apply(estimate),
                    TrainingMaxShare.Percent,
                    TrainingMaxShare.Key,
                    TrainingMaxShare.CurrentVersion,
                    TrainingMaxShare.Explain(estimate, unit))
                : null);
    }

    public RpeChartMaxEstimateView EstimateFromRpeChart(EstimateRpeChartMaxRequest request)
    {
        var estimate = RpeChartMaxEstimator.Estimate(request.Load, request.Repetitions, request.Rpe, request.Unit);
        return new RpeChartMaxEstimateView(
            estimate.Value,
            estimate.Unit,
            estimate.Percent,
            estimate.StrategyKey,
            estimate.Version,
            estimate.Explanation);
    }

    private static (string MethodKey, string Version) ResolveMethod(RecordStrengthMaxRequest request) =>
        request.Kind switch
        {
            StrengthMaxKind.TestedOneRepMax => ("TestedLift", ManualMethodVersion),
            StrengthMaxKind.CoachWorkingMax => ("CoachSelection", ManualMethodVersion),
            // An estimate is never typed: StrengthMaxRecord.Create refuses it in its own words (STR-001, STR-017).
            _ => (request.Kind.ToString(), ManualMethodVersion),
        };

    private static StrengthMaxView ToView(StrengthMaxRecord item, string exerciseName) =>
        new(
            item.Id,
            item.ClientProfileId,
            item.ExerciseId,
            exerciseName,
            item.Kind,
            item.Value,
            item.Unit,
            item.EffectiveDate,
            item.Source,
            item.MethodKey,
            item.MethodVersion,
            item.SourceWorkoutExecutionId,
            item.Note,
            item.CreatedAtUtc,
            Basis: item is { BasisLoad: { } load, BasisRepetitions: { } repetitions }
                ? new StrengthMaxSetView(load, repetitions)
                : null,
            FromEstimate: item is { SourceEstimateId: { } estimateId, EstimateValue: { } estimate, SharePercent: { } share }
                ? new StrengthMaxFromEstimateView(estimateId, estimate, share)
                : null);

    /// <summary>
    /// Every training max of the client's programs, each dated the day the coach set it in that program's
    /// time zone, as the program's own maxes read says (STR-011).
    /// </summary>
    private async Task<IEnumerable<StrengthMaxView>> ListProgramMaxesAsync(
        Guid clientProfileId,
        Guid? exerciseId,
        CancellationToken cancellationToken)
    {
        var query = dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId);
        if (exerciseId is { } id)
        {
            query = query.Where(item => item.ExerciseId == id);
        }

        var rows = await query
            .Join(
                dbContext.TrainingMesocycles.AsNoTracking(),
                max => new { max.TenantId, Id = max.MesocycleId },
                program => new { program.TenantId, program.Id },
                (max, program) => new { Max = max, ProgramName = program.Name, program.TimeZoneId })
            .Join(
                dbContext.Exercises.AsNoTracking(),
                row => new { row.Max.TenantId, Id = row.Max.ExerciseId },
                exercise => new { exercise.TenantId, exercise.Id },
                (row, exercise) => new { row.Max, row.ProgramName, row.TimeZoneId, ExerciseName = exercise.Name })
            .ToListAsync(cancellationToken);
        var timeZones = rows
            .Select(row => row.TimeZoneId)
            .Distinct()
            .ToDictionary(zone => zone, TimeZoneInfo.FindSystemTimeZoneById);
        return rows.Select(row => ToView(row.Max, row.ExerciseName, row.ProgramName, timeZones[row.TimeZoneId]));
    }

    private static StrengthMaxView ToView(
        MesocycleWorkingMaxSnapshot max,
        string exerciseName,
        string programName,
        TimeZoneInfo timeZone) =>
        new(
            max.Id,
            max.ClientProfileId,
            max.ExerciseId,
            exerciseName,
            StrengthMaxKind.CoachWorkingMax,
            max.Value,
            max.Unit,
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(max.CreatedAtUtc, timeZone).DateTime),
            max.Source switch
            {
                WorkingMaxSource.WeekOneWeight => StrengthMaxSource.Calculation,
                WorkingMaxSource.LoggedSet => StrengthMaxSource.WorkoutSet,
                _ => StrengthMaxSource.Manual,
            },
            max.EstimateMethodKey ?? ProgramMaxMethodKey,
            max.EstimateMethodVersion ?? ManualMethodVersion,
            null,
            max.Reason,
            max.CreatedAtUtc,
            new StrengthMaxProgramView(max.MesocycleId, programName, max.EffectiveFromWeek, max.Source));

    private static StrengthCommandResult Invalid(string field, string message) =>
        new(
            StrengthCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static MaxFromSetCommandResult InvalidFromSet(string field, string message) =>
        new(
            StrengthCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });

    /// <summary>The workspace's today (SYS-008), never the server's clock.</summary>
    private async Task<DateOnly> GetTenantTodayAsync(CancellationToken cancellationToken)
    {
        var timeZoneId = await dbContext.Tenants.AsNoTracking()
            .Where(tenant => tenant.Id == tenantContext.TenantId)
            .Select(tenant => tenant.TimeZoneId)
            .SingleAsync(cancellationToken);
        var localNow = TimeZoneInfo.ConvertTime(clock.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        return DateOnly.FromDateTime(localNow.DateTime);
    }
}
