using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Media;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's exercise pool (LIB-006, notes plan N9b1), composed here as the library, the house's mark, the
/// caller's own profile and the access port meet nowhere else. Its reader is any current client of the house: Free
/// runs under every tier the house sells, so the pool is theirs whatever they are on, while Training is open to them.
/// </summary>
/// <remarks>
/// Only the request's own workspace counts: a person who is a client of the house and of a coach reads nothing of the
/// pool under the coach's header, and the coach's workspace has no pool. The library's exercises in use alone, never a
/// trainee's own (LIB-008), searched in plain words (LIB-010: never the staff's tags, which a trainee does not read);
/// every demo the read names is one that opens now (ready, an exercise's media), in the house's order. Nothing here
/// writes.
/// </remarks>
internal sealed class ExercisePoolService(
    GymDbContext dbContext,
    ITenantContext tenantContext,
    ICurrentUser currentUser,
    ICoachingFeatureAccessService featureAccess)
    : IExercisePoolService
{
    /// <summary>The search's count, one statement whatever the words (LIB-010; ARCHITECTURE's tagged commands).</summary>
    internal const string CountTag = "exercise-pool-count";

    /// <summary>The search's page with its muscles, one statement whatever the words.</summary>
    internal const string PageTag = "exercise-pool-page";

    public async Task<ExercisePoolPage?> SearchAsync(
        ExercisePoolSearchRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var access = await TrainingAccessAsync(cancellationToken);
        if (access is null)
        {
            return null;
        }

        if (!access.IsAllowed)
        {
            return new ExercisePoolPage(false, access.Reason.ToString(), 0, []);
        }

        var query = PlainWordsMatch(
            ExerciseLibraryApplicationService.Search(
                InUse(),
                text: null,
                request.Equipment,
                request.MovementPatterns,
                request.Classification,
                request.TypeName,
                request.Muscle,
                tag: null),
            request.Query);
        if (request.Part is { } part && PlainSearchWords.Parts.TryGetValue(part, out var partMuscles))
        {
            MuscleGroup[] inPart = [.. partMuscles];
            query = query.Where(item =>
                item.Muscles.Any(link => link.Role == MuscleRole.Primary && inPart.Contains(link.Muscle)));
        }

        var total = await query.TagWith(CountTag).CountAsync(cancellationToken);
        // One statement for the page and its muscles: a single query joins them, where a split one sends two.
        var items = await ExerciseLibraryApplicationService.InNameOrder(query)
            .Skip(Math.Max(request.Skip, 0))
            .Take(Math.Clamp(request.Take, 1, 100))
            .TagWith(PageTag)
            .AsSingleQuery()
            .ToListAsync(cancellationToken);
        return new ExercisePoolPage(true, access.Reason.ToString(), total, await ToViewsAsync(items, cancellationToken));
    }

    /// <summary>
    /// LIB-010's match, every word with AND as LIB-003's: each word left once the fillers are dropped, up to eight, is
    /// found inside the exercise's name or an other name (folded, <see cref="Exercise.SearchNames"/>, wildcards taken
    /// literally), or, for a body word, in its main muscle (the lead's call L333), or, for a kind word, in its kind. The
    /// words never add a statement: each is a condition of the one count and the one page.
    /// </summary>
    private static IQueryable<Exercise> PlainWordsMatch(IQueryable<Exercise> query, string? text)
    {
        foreach (var term in PlainSearchWords.Terms(text))
        {
            // The word as typed and, for an Arabic word the "ال" rule tries without it, the word without it; the same
            // pattern twice for any other word.
            var typed = LikePattern.Containing(term.Forms[0]);
            var bare = LikePattern.Containing(term.Forms[^1]);
            MuscleGroup[] mainMuscles = [.. term.MainMuscles];
            ExerciseClassification[] kinds = [.. term.Kinds];
            query = query.Where(item =>
                EF.Functions.ILike(item.SearchNames, typed, LikePattern.EscapeCharacter) ||
                EF.Functions.ILike(item.SearchNames, bare, LikePattern.EscapeCharacter) ||
                kinds.Contains(item.Classification) ||
                item.Muscles.Any(link => link.Role == MuscleRole.Primary && mainMuscles.Contains(link.Muscle)));
        }

        return query;
    }

    public async Task<ExercisePoolExerciseResult?> GetAsync(Guid exerciseId, CancellationToken cancellationToken)
    {
        var access = await TrainingAccessAsync(cancellationToken);
        if (access is null)
        {
            return null;
        }

        if (!access.IsAllowed)
        {
            return new ExercisePoolExerciseResult(false, access.Reason.ToString(), null);
        }

        var exercise = await InUse().AsSplitQuery().SingleOrDefaultAsync(item => item.Id == exerciseId, cancellationToken);
        return exercise is null
            ? null
            : new ExercisePoolExerciseResult(true, access.Reason.ToString(), (await ToViewsAsync([exercise], cancellationToken))[0]);
    }

    /// <summary>The house's exercises in use (LIB-004), with their muscles; the tenant filter keeps them the house's.</summary>
    private IQueryable<Exercise> InUse() => HousePool.InUse(dbContext).Include(item => item.Muscles);

    /// <summary>
    /// The caller's Training decision in the house (SUB-009), or null when the workspace in scope is not the house or
    /// the caller is no current client of it (ADR 0027's <c>CurrentFor</c>).
    /// </summary>
    private async Task<FeatureAccessDecision?> TrainingAccessAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId || !tenantContext.HasTenant)
        {
            return null;
        }

        var tenantId = tenantContext.TenantId;
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantId, cancellationToken))
        {
            return null;
        }

        var clientId = await dbContext.ClientProfiles.AsNoTracking()
            .CurrentFor(userId)
            .Select(profile => (Guid?)profile.Id)
            .SingleOrDefaultAsync(cancellationToken);
        return clientId is null
            ? null
            : await featureAccess.EvaluateAsync(tenantId, clientId.Value, CoachingFeature.Training, cancellationToken);
    }

    private async Task<IReadOnlyList<PoolExerciseView>> ToViewsAsync(
        IReadOnlyList<Exercise> exercises,
        CancellationToken cancellationToken)
    {
        var demos = await HousePool.DemosAsync(
            dbContext,
            exercises.Select(item => item.Id).ToArray(),
            cancellationToken);
        return
        [
            .. exercises.Select(item => new PoolExerciseView(
                item.Id,
                item.Name,
                [.. item.OtherNames],
                item.Classification,
                item.TypeName,
                item.Equipment,
                item.MovementPattern,
                [.. item.Muscles
                    .OrderBy(link => link.Role)
                    .ThenBy(link => link.Muscle)
                    .Select(link => new ExerciseMuscleView(link.Muscle, link.Role))],
                item.Instructions,
                [.. demos[item.Id].Select(demo => new PoolDemoView(demo.MediaAssetId, KindOf(demo.Source, demo.Kind)))],
                item.Logging)),
        ];
    }

    private static PoolDemoKind KindOf(MediaSource source, MediaKind kind) =>
        source == MediaSource.ExternalEmbed
            ? PoolDemoKind.VideoLink
            : kind == MediaKind.Image
                ? PoolDemoKind.Picture
                : PoolDemoKind.Video;
}
