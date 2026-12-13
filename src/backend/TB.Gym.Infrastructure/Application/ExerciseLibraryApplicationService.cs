using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Media;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed class ExerciseLibraryApplicationService(
    GymDbContext dbContext,
    ITenantContext tenantContext,
    ILogger<ExerciseLibraryApplicationService> logger)
    : IExerciseLibraryApplicationService
{
    private static readonly Action<ILogger, Guid, string, Exception?> LogExerciseConcurrencyConflict =
        LoggerMessage.Define<Guid, string>(
            LogLevel.Warning,
            new EventId(3101, "ExerciseConcurrencyConflict"),
            "Concurrency conflict updating exercise {ExerciseId}; conflicted entities: {EntityTypes}");

    public async Task<ExerciseSearchResult> SearchAsync(
        ExerciseSearchRequest request,
        CancellationToken cancellationToken)
    {
        var take = Math.Clamp(request.Take, 1, 100);
        var skip = Math.Max(request.Skip, 0);
        IQueryable<Exercise> library = dbContext.Exercises.AsNoTracking();
        if (request.Status != ExerciseListStatus.Both)
        {
            var archived = request.Status == ExerciseListStatus.Archived;
            library = library.Where(item => item.IsArchived == archived);
        }

        var query = library
            .Include(item => item.Muscles)
            .Include(item => item.Tags)
            .Include(item => item.Alternatives)
            .Include(item => item.Media)
            .AsQueryable();

        if (request.Ids is { Count: > 0 } ids)
        {
            query = query.Where(item => ids.Contains(item.Id));
        }

        query = Search(
            query,
            request.Query,
            request.Equipment,
            request.MovementPatterns,
            request.Classification,
            request.TypeName,
            request.Muscle,
            request.Tag);
        var total = await query.CountAsync(cancellationToken);
        var items = await InNameOrder(query)
            .Skip(skip)
            .Take(take)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        var patterns = request.IncludePatterns
            ? await library
                .GroupBy(item => item.MovementPattern)
                .Select(group => new ExercisePatternCount(group.Key, group.Count()))
                .ToListAsync(cancellationToken)
            : [];
        return new ExerciseSearchResult(
            total,
            await ToViewsAsync(items, cancellationToken),
            [.. patterns.OrderBy(item => item.Pattern)],
            request.IncludeFacets ? await FacetsAsync(library, cancellationToken) : null);
    }

    /// <summary>
    /// LIB-003's search over a coach's library: every word typed found in the name or a tag, in any order and any case, up
    /// to the first eight, then the filters. The house's pool (LIB-006) passes no words and matches its own in plain words
    /// (LIB-010, <c>ExercisePoolService</c>), since a trainee never reads the staff's tags.
    /// </summary>
    internal static IQueryable<Exercise> Search(
        IQueryable<Exercise> query,
        string? text,
        ExerciseEquipment? equipment,
        IReadOnlyList<MovementPattern>? movementPatterns,
        ExerciseClassification? classification,
        string? typeName,
        MuscleGroup? muscle,
        string? tag)
    {
        foreach (var pattern in LikePattern.EachWord(text))
        {
            query = query.Where(item =>
                EF.Functions.ILike(item.Name, pattern, LikePattern.EscapeCharacter) ||
                item.Tags.Any(link => EF.Functions.ILike(link.Value, pattern, LikePattern.EscapeCharacter)));
        }

        if (equipment is { } wantedEquipment)
        {
            query = query.Where(item => item.Equipment == wantedEquipment);
        }

        if (movementPatterns is { Count: > 0 } patterns)
        {
            query = query.Where(item => patterns.Contains(item.MovementPattern));
        }

        if (classification is { } wantedClassification)
        {
            query = query.Where(item => item.Classification == wantedClassification);
        }

        // Other's own name, in any case, as the Type filter lists it (critique B9).
        if (!string.IsNullOrWhiteSpace(typeName))
        {
            var escaped = LikePattern.Escape(typeName.Trim());
            query = query.Where(item =>
                item.Classification == ExerciseClassification.Other &&
                item.TypeName != null &&
                EF.Functions.ILike(item.TypeName, escaped, LikePattern.EscapeCharacter));
        }

        if (muscle is { } wantedMuscle)
        {
            query = query.Where(item => item.Muscles.Any(link => link.Muscle == wantedMuscle));
        }

        if (!string.IsNullOrWhiteSpace(tag))
        {
            var normalizedTag = tag.Trim().ToUpperInvariant();
            query = query.Where(item => item.Tags.Any(link => link.NormalizedValue == normalizedTag));
        }

        return query;
    }

    /// <summary>The library's natural order of name (LIB-003), ties by id so a page never repeats a row.</summary>
    internal static IOrderedQueryable<Exercise> InNameOrder(IQueryable<Exercise> query) =>
        query
            .OrderBy(item => EF.Functions.Collate(item.Name, NameOrder.Collation))
            .ThenBy(item => item.Id);

    /// <summary>
    /// The library page's filters (critique B9): how many exercises are in use and archived, and, among those in
    /// the status asked for, each tag with how many carry it and Other's own names. A tag or a name typed in two
    /// cases is one choice, spelled as most of its exercises spell it.
    /// </summary>
    private async Task<ExerciseLibraryFacets> FacetsAsync(
        IQueryable<Exercise> library,
        CancellationToken cancellationToken)
    {
        var counts = await dbContext.Exercises.AsNoTracking()
            .GroupBy(item => item.IsArchived)
            .Select(group => new { IsArchived = group.Key, Count = group.Count() })
            .ToListAsync(cancellationToken);
        var spellings = await library
            .SelectMany(item => item.Tags)
            .GroupBy(tag => new { tag.NormalizedValue, tag.Value })
            .Select(group => new { group.Key.NormalizedValue, group.Key.Value, Count = group.Count() })
            .ToListAsync(cancellationToken);
        var names = await library
            .Where(item => item.Classification == ExerciseClassification.Other && item.TypeName != null)
            .GroupBy(item => item.TypeName!)
            .Select(group => new { Name = group.Key, Count = group.Count() })
            .ToListAsync(cancellationToken);
        return new ExerciseLibraryFacets(
            counts.Where(item => !item.IsArchived).Sum(item => item.Count),
            counts.Where(item => item.IsArchived).Sum(item => item.Count),
            [.. spellings
                .GroupBy(item => item.NormalizedValue, StringComparer.Ordinal)
                .Select(group => new ExerciseTagCount(
                    group.OrderByDescending(item => item.Count).ThenBy(item => item.Value, StringComparer.Ordinal).First().Value,
                    group.Sum(item => item.Count)))
                .OrderBy(item => item.Tag, StringComparer.OrdinalIgnoreCase)
                .ThenBy(item => item.Tag, StringComparer.Ordinal)],
            [.. names
                .GroupBy(item => item.Name.ToUpperInvariant(), StringComparer.Ordinal)
                .Select(group => group.OrderByDescending(item => item.Count).ThenBy(item => item.Name, StringComparer.Ordinal).First().Name)
                .OrderBy(name => name, StringComparer.OrdinalIgnoreCase)
                .ThenBy(name => name, StringComparer.Ordinal)]);
    }

    public async Task<ExerciseView?> GetAsync(Guid exerciseId, CancellationToken cancellationToken)
    {
        var exercise = await LoadAsync(exerciseId, tracking: false, cancellationToken);
        return exercise is null ? null : (await ToViewsAsync([exercise], cancellationToken))[0];
    }

    public async Task<ExerciseCommandResult> CreateAsync(
        CreateExerciseRequest request,
        CancellationToken cancellationToken)
    {
        if (await LoggingRefusalAsync(request.Logging, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        try
        {
            await ValidateReferencesAsync(request.Alternatives, request.MediaAssetIds, cancellationToken);
            var exercise = Exercise.Create(tenantContext.TenantId, ToDefinition(request));
            dbContext.Exercises.Add(exercise);
            await dbContext.SaveChangesAsync(cancellationToken);
            return Success(await GetRequiredViewAsync(exercise.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("exercise", exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("exercise_name_conflict", "An exercise with this name already exists in the workspace.");
        }
    }

    public async Task<ExerciseCommandResult> UpdateAsync(
        Guid exerciseId,
        UpdateExerciseRequest request,
        CancellationToken cancellationToken)
    {
        var exercise = await LoadAsync(exerciseId, tracking: true, cancellationToken);
        if (exercise is null)
        {
            return NotFound();
        }

        if (await LoggingRefusalAsync(request.Logging, cancellationToken) is { } refusal)
        {
            return refusal;
        }

        try
        {
            await ValidateReferencesAsync(request.Alternatives, request.MediaAssetIds, cancellationToken);
            dbContext.Entry(exercise).Property(item => item.Version).OriginalValue = request.Version;
            var loaded = ChildrenOf(exercise).ToHashSet(ReferenceEqualityComparer.Instance);
            exercise.Update(ToDefinition(request));
            // A child the update adds carries a key the app made, so EF, meeting it through a tracked
            // collection, would take it for an existing row and UPDATE nothing: say it is new.
            foreach (var added in ChildrenOf(exercise).Where(child => !loaded.Contains(child)))
            {
                dbContext.Entry(added).State = EntityState.Added;
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return Success(await GetRequiredViewAsync(exercise.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("exercise", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("exercise", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException exception)
        {
            LogExerciseConcurrencyConflict(
                logger,
                exerciseId,
                string.Join(",", exception.Entries.Select(item => item.Metadata.ClrType.Name)),
                exception);
            return Conflict("concurrency_conflict", "The exercise was changed by another request.");
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("exercise_name_conflict", "An exercise with this name already exists in the workspace.");
        }
    }

    public async Task<ExerciseCommandResult> SetArchivedAsync(
        Guid exerciseId,
        SetExerciseArchivedRequest request,
        CancellationToken cancellationToken)
    {
        var exercise = await dbContext.Exercises.SingleOrDefaultAsync(
            item => item.Id == exerciseId,
            cancellationToken);
        if (exercise is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(exercise).Property(item => item.Version).OriginalValue = request.Version;
            if (request.IsArchived)
            {
                exercise.Archive();
            }
            else
            {
                exercise.Restore();
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return Success(await GetRequiredViewAsync(exercise.Id, cancellationToken));
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("concurrency_conflict", "The exercise was changed by another request.");
        }
    }

    /// <summary>
    /// Gives an exercise its other names (LIB-009) under its version, for the house library's loader alone (LIB-007): no
    /// route reaches it, and the coach's requests and views do not carry the names (the lead's call L338). It finds the
    /// exercise in the caller's workspace as <see cref="UpdateAsync"/> does, so a coach of another space finds none; the
    /// names the exercise has already write nothing.
    /// </summary>
    internal async Task<ExerciseCommandResult> SetOtherNamesAsync(
        Guid exerciseId,
        IReadOnlyList<string> names,
        uint version,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(names);
        var exercise = await LoadAsync(exerciseId, tracking: true, cancellationToken);
        if (exercise is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(exercise).Property(item => item.Version).OriginalValue = version;
            if (exercise.SetOtherNames(names))
            {
                await dbContext.SaveChangesAsync(cancellationToken);
            }

            return Success(await GetRequiredViewAsync(exercise.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("otherNames", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("exercise", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException exception)
        {
            LogExerciseConcurrencyConflict(
                logger,
                exerciseId,
                string.Join(",", exception.Entries.Select(item => item.Metadata.ClrType.Name)),
                exception);
            return Conflict("concurrency_conflict", "The exercise was changed by another request.");
        }
    }

    /// <summary>
    /// The refusal of a hold or cardio outside TB Gym's own library (TRN-054, the lead's calls L351 and L355): a coach's
    /// library keeps every exercise in reps, so seconds or minutes there answer 400 <c>logging</c> and save nothing. Reps,
    /// or none, is taken everywhere, so no coach's screen changes; only seconds or minutes cost the question.
    /// </summary>
    private async Task<ExerciseCommandResult?> LoggingRefusalAsync(
        ExerciseLogging? logging,
        CancellationToken cancellationToken)
    {
        if (logging is { } way && !Enum.IsDefined(way))
        {
            return Invalid(ExerciseLoggingRule.Field, ExerciseLoggingRule.Message);
        }

        return ExerciseLoggingRule.AnySpaceTakes(logging) ||
               await dbContext.Tenants.AsNoTracking()
                   .AnyAsync(tenant => tenant.Id == tenantContext.TenantId && tenant.IsHouse, cancellationToken)
            ? null
            : Invalid(ExerciseLoggingRule.Field, ExerciseLoggingRule.HouseOnlyMessage);
    }

    private static IEnumerable<object> ChildrenOf(Exercise exercise) =>
        exercise.Muscles.Cast<object>()
            .Concat(exercise.Tags)
            .Concat(exercise.Alternatives)
            .Concat(exercise.Media);

    private async Task<Exercise?> LoadAsync(
        Guid exerciseId,
        bool tracking,
        CancellationToken cancellationToken)
    {
        var query = dbContext.Exercises
            .Include(item => item.Muscles)
            .Include(item => item.Tags)
            .Include(item => item.Alternatives)
            .Include(item => item.Media)
            .AsSplitQuery();
        return tracking
            ? await query.SingleOrDefaultAsync(item => item.Id == exerciseId, cancellationToken)
            : await query.AsNoTracking().SingleOrDefaultAsync(item => item.Id == exerciseId, cancellationToken);
    }

    private async Task ValidateReferencesAsync(
        IReadOnlyList<ExerciseAlternativeRequest> alternatives,
        IReadOnlyList<Guid> mediaAssetIds,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(alternatives);
        ArgumentNullException.ThrowIfNull(mediaAssetIds);
        var alternativeIds = alternatives.Select(item => item.ExerciseId).Distinct().ToArray();
        if (alternativeIds.Length > 0 &&
            await dbContext.Exercises.CountAsync(
                item => alternativeIds.Contains(item.Id) && !item.IsArchived,
                cancellationToken) != alternativeIds.Length)
        {
            throw new ArgumentException("Every alternative must be an active exercise in this workspace.");
        }

        var mediaIds = mediaAssetIds.Distinct().ToArray();
        if (mediaIds.Length > 0 &&
            await dbContext.MediaAssets.CountAsync(
                item => mediaIds.Contains(item.Id) && item.Status == MediaAssetStatus.Ready &&
                        item.Purpose == MediaPurpose.ExerciseMedia,
                cancellationToken) != mediaIds.Length)
        {
            throw new ArgumentException("Every media item must be ready and owned by this workspace.");
        }
    }

    private static ExerciseDefinition ToDefinition(CreateExerciseRequest request) =>
        new(
            request.Name,
            request.Instructions,
            request.Equipment,
            request.MovementPattern,
            request.Classification,
            request.Muscles.Select(item => new ExerciseMuscleDefinition(item.Muscle, item.Role)).ToArray(),
            request.Tags,
            request.Alternatives.Select(item => new ExerciseAlternativeDefinition(item.ExerciseId, item.Note)).ToArray(),
            request.MediaAssetIds,
            request.TypeName,
            request.Logging);

    private static ExerciseDefinition ToDefinition(UpdateExerciseRequest request) =>
        new(
            request.Name,
            request.Instructions,
            request.Equipment,
            request.MovementPattern,
            request.Classification,
            request.Muscles.Select(item => new ExerciseMuscleDefinition(item.Muscle, item.Role)).ToArray(),
            request.Tags,
            request.Alternatives.Select(item => new ExerciseAlternativeDefinition(item.ExerciseId, item.Note)).ToArray(),
            request.MediaAssetIds,
            request.TypeName,
            request.Logging);

    private async Task<IReadOnlyList<ExerciseView>> ToViewsAsync(
        IReadOnlyList<Exercise> exercises,
        CancellationToken cancellationToken)
    {
        var alternativeIds = exercises.SelectMany(item => item.Alternatives)
            .Select(item => item.AlternativeExerciseId)
            .Distinct()
            .ToArray();
        var names = alternativeIds.Length == 0
            ? new Dictionary<Guid, (string Name, bool IsArchived)>()
            : await dbContext.Exercises.AsNoTracking()
                .Where(item => alternativeIds.Contains(item.Id))
                .ToDictionaryAsync(item => item.Id, item => (item.Name, item.IsArchived), cancellationToken);

        return exercises.Select(item => new ExerciseView(
            item.Id,
            item.Name,
            item.Instructions,
            item.Equipment,
            item.MovementPattern,
            item.Classification,
            item.IsArchived,
            item.Muscles.OrderBy(link => link.Role).ThenBy(link => link.Muscle)
                .Select(link => new ExerciseMuscleView(link.Muscle, link.Role)).ToArray(),
            item.Tags.OrderBy(link => link.Value).Select(link => link.Value).ToArray(),
            item.Alternatives.Select(link => names.TryGetValue(link.AlternativeExerciseId, out var alternative)
                ? new ExerciseAlternativeView(link.AlternativeExerciseId, alternative.Name, link.Note, alternative.IsArchived)
                : new ExerciseAlternativeView(link.AlternativeExerciseId, "Unavailable exercise", link.Note, true)).ToArray(),
            item.Media.OrderBy(link => link.DisplayOrder).Select(link => link.MediaAssetId).ToArray(),
            item.Version,
            item.TypeName,
            item.Logging)).ToArray();
    }

    private async Task<ExerciseView> GetRequiredViewAsync(Guid id, CancellationToken cancellationToken) =>
        await GetAsync(id, cancellationToken) ?? throw new InvalidOperationException("The exercise was not persisted.");

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    private static ExerciseCommandResult Success(ExerciseView view) =>
        new(ExerciseCommandStatus.Success, view);

    private static ExerciseCommandResult Invalid(string field, string message) =>
        new(ExerciseCommandStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static ExerciseCommandResult NotFound() => new(ExerciseCommandStatus.NotFound);

    private static ExerciseCommandResult Conflict(string code, string message) =>
        new(ExerciseCommandStatus.Conflict, Code: code, Message: message);
}
