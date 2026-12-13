using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Media;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's exercise pool as its read (LIB-006) and a workout of one's own (TRN-033) both see it: the request's
/// workspace while it is the house and active, its exercises in use, and their demos that open now, which are the ones
/// the media grant opens to a client of the house (MED-017).
/// </summary>
internal static class HousePool
{
    public static Task<bool> IsOpenHereAsync(
        GymDbContext dbContext,
        Guid tenantId,
        CancellationToken cancellationToken) =>
        dbContext.Tenants.AsNoTracking()
            .AnyAsync(tenant => tenant.Id == tenantId && tenant.IsHouse && tenant.IsActive, cancellationToken);

    /// <summary>
    /// The house's exercises in use (LIB-004); the tenant filter keeps them the house's, and the library-only filter
    /// keeps every trainee's exercises of their own out (LIB-008).
    /// </summary>
    public static IQueryable<Exercise> InUse(GymDbContext dbContext) =>
        dbContext.Exercises.AsNoTracking().Where(item => !item.IsArchived);

    /// <summary>
    /// The library's exercises and this client's own (LIB-008), kept and removed, for the client's own paths alone: the
    /// library-only filter is switched off for their rows and nobody else's, and the tenant filter stays on.
    /// </summary>
    public static IQueryable<Exercise> LibraryAndOwnOf(GymDbContext dbContext, Guid clientProfileId) =>
        dbContext.Exercises.AsNoTracking()
            .IgnoreQueryFilters([GymDbContext.LibraryOnlyFilter])
            .Where(item => item.OwnerClientProfileId == null || item.OwnerClientProfileId == clientProfileId);

    /// <summary>
    /// What a workout of one's own and a routine may take now (TRN-033, TRN-036): the library's exercises in use, and
    /// the client's own still kept while the house keeps them on (LIB-008).
    /// </summary>
    public static async Task<IQueryable<Exercise>> PickableForAsync(
        GymDbContext dbContext,
        Guid tenantId,
        Guid clientProfileId,
        CancellationToken cancellationToken) =>
        await OwnExercisesPerTraineeAsync(dbContext, tenantId, cancellationToken) is null
            ? InUse(dbContext)
            : LibraryAndOwnOf(dbContext, clientProfileId).Where(item => !item.IsArchived);

    /// <summary>
    /// The key of a trainee's lock on their exercises of their own (LIB-008), taken in a transaction as
    /// <c>/* own-exercises */</c>: whole by an add, which counts them, and by a removal, which asks whether a workout names
    /// one; shared by adding one of them to a workout, so a removal sees every workout that names it.
    /// </summary>
    public static long OwnExerciseLockKey(Guid tenantId, Guid clientProfileId) =>
        BitConverter.ToInt64(tenantId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(tenantId.ToByteArray(), 8)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 0)
        ^ BitConverter.ToInt64(clientProfileId.ToByteArray(), 8)
        ^ OwnExerciseLockNamespace;

    private const long OwnExerciseLockNamespace = 0x4f3e_a1c7;

    /// <summary>
    /// How many exercises of their own a trainee of this house keeps (LIB-008), or null while the house's setting is
    /// empty and they are switched off.
    /// </summary>
    public static async Task<int?> OwnExercisesPerTraineeAsync(
        GymDbContext dbContext,
        Guid tenantId,
        CancellationToken cancellationToken) =>
        (await HouseReader.SettingsAsync(dbContext, tenantId, cancellationToken)).OwnExercisesPerTrainee is { } limit &&
        limit > 0
            ? limit
            : null;

    /// <summary>
    /// The demos of those of these exercises in use that open now (ready, an exercise's media), each exercise's in the
    /// house's order. An archived exercise has none, as the grant opens none of its.
    /// </summary>
    public static async Task<ILookup<Guid, PoolDemo>> DemosAsync(
        GymDbContext dbContext,
        IReadOnlyCollection<Guid> exerciseIds,
        CancellationToken cancellationToken) =>
        (await (
                from link in dbContext.ExerciseMediaLinks.AsNoTracking()
                join exercise in InUse(dbContext)
                    on new { link.TenantId, Id = link.ExerciseId }
                    equals new { exercise.TenantId, exercise.Id }
                join asset in dbContext.MediaAssets.AsNoTracking()
                    on new { link.TenantId, Id = link.MediaAssetId }
                    equals new { asset.TenantId, asset.Id }
                where exerciseIds.Contains(link.ExerciseId) &&
                      asset.Status == MediaAssetStatus.Ready &&
                      asset.Purpose == MediaPurpose.ExerciseMedia
                select new PoolDemo(link.ExerciseId, link.MediaAssetId, link.DisplayOrder, asset.Source, asset.Kind))
            .ToListAsync(cancellationToken))
        .OrderBy(item => item.DisplayOrder)
        .ThenBy(item => item.MediaAssetId)
        .ToLookup(item => item.ExerciseId);

    /// <summary>
    /// The equipment of these exercises as the library reads now, kept or archived, this client's own among them (always
    /// Other, LIB-008): what a workout of one's own reads to say whether Plates belongs on a set and whether a weight is
    /// added to the body's (TRN-055, the coachless review's L29). The tenant filter keeps them the house's.
    /// </summary>
    public static async Task<Dictionary<Guid, ExerciseEquipment>> EquipmentAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        IReadOnlyCollection<Guid> exerciseIds,
        CancellationToken cancellationToken) =>
        exerciseIds.Count == 0
            ? new Dictionary<Guid, ExerciseEquipment>()
            : await LibraryAndOwnOf(dbContext, clientProfileId)
                .Where(item => exerciseIds.Contains(item.Id))
                .Select(item => new { item.Id, item.Equipment })
                .ToDictionaryAsync(item => item.Id, item => item.Equipment, cancellationToken);

    /// <summary>Plates belong on its sets of reps (TRN-055): a barbell, a specialty bar, or anything else (Other).</summary>
    public static bool TakesPlates(ExerciseEquipment equipment) =>
        equipment is ExerciseEquipment.Barbell or ExerciseEquipment.SpecialtyBar or ExerciseEquipment.Other;

    /// <summary>A weight on it is added to the body's (TRN-055): its equipment is the body, or none.</summary>
    public static bool IsBodyweight(ExerciseEquipment equipment) =>
        equipment is ExerciseEquipment.Bodyweight or ExerciseEquipment.None;

    /// <summary>
    /// How to do those of these exercises in use that have words, as the library reads now (TRN-012, the trainee fix
    /// plan's T7); an archived exercise has none, as its demos close.
    /// </summary>
    public static async Task<Dictionary<Guid, string>> InstructionsAsync(
        GymDbContext dbContext,
        IReadOnlyCollection<Guid> exerciseIds,
        CancellationToken cancellationToken) =>
        (await InUse(dbContext)
            .Where(item => exerciseIds.Contains(item.Id) && item.Instructions != null)
            .Select(item => new { item.Id, item.Instructions })
            .ToListAsync(cancellationToken))
        .ToDictionary(item => item.Id, item => item.Instructions!);
}

internal sealed record PoolDemo(Guid ExerciseId, Guid MediaAssetId, int DisplayOrder, MediaSource Source, MediaKind Kind);
