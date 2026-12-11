using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The share of the max behind a set (STR-024, trainee plan CX20a6): the client's own reads (Today, Upcoming's workouts
/// left open and a workout's page) say what share of which max a set's weight was worked out from, for a block the trainee
/// started from the house's shelf alone (the lead's call L178). One tagged query, asked only in the house and only when a
/// set shown is a share of a max, so a coaching space and a day with none pay nothing.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the client reads' one query for the share of the max behind their sets (STR-024).</summary>
    internal const string ClientSetMaxShareTag = "Client reads: the share of the max behind a set";

    private static readonly IReadOnlyDictionary<Guid, SetMaxShare> NoMaxShares = new Dictionary<Guid, SetMaxShare>();

    /// <summary>
    /// Each named set prescription that is a share of a max, not set by hand, in a block a trainee started from the shelf
    /// (a <c>HouseProgramStart</c> row), with its share, its weight and unit as stored and its max's snapshot. Nothing is
    /// asked with no set named or outside the house.
    /// </summary>
    private async Task<IReadOnlyDictionary<Guid, SetMaxShare>> ReadMaxSharesAsync(
        IReadOnlyCollection<Guid> setPrescriptionIds,
        CancellationToken cancellationToken)
    {
        if (setPrescriptionIds.Count == 0 || !(await CalendarAsync(cancellationToken)).IsHouse)
        {
            return NoMaxShares;
        }

        var ids = setPrescriptionIds.Distinct().ToArray();
        var rows = await (
                from set in dbContext.SetPrescriptions.AsNoTracking()
                join snapshot in dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
                    on new { set.TenantId, Id = set.WorkingMaxSnapshotId }
                    equals new { snapshot.TenantId, Id = (Guid?)snapshot.Id }
                where ids.Contains(set.Id) &&
                      set.LoadStrategy == TrainingLoadStrategy.PercentageWorkingMax &&
                      !set.IsManualLoadOverride &&
                      set.PercentageWorkingMax != null &&
                      dbContext.HouseProgramStarts.Any(start => start.MesocycleId == snapshot.MesocycleId)
                select new
                {
                    set.Id,
                    snapshot.MesocycleId,
                    Percent = set.PercentageWorkingMax!.Value,
                    Load = set.PrescribedLoad ?? set.DirectLoad,
                    set.LoadUnit,
                    snapshot.Value,
                    snapshot.Unit,
                })
            .TagWith(ClientSetMaxShareTag)
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(
            row => row.Id,
            row => new SetMaxShare(row.MesocycleId, row.Percent, row.Load, row.LoadUnit, row.Value, ToTrainingUnit(row.Unit)));
    }

    /// <summary>The sets of a session not started that may carry a share: a share of a max, its weight not set by hand.</summary>
    private static IEnumerable<Guid> MaxShareCandidates(TrainingSession session) =>
        session.Exercises
            .SelectMany(exercise => exercise.Sets)
            .Where(set => set.LoadStrategy == TrainingLoadStrategy.PercentageWorkingMax &&
                          !set.IsManualLoadOverride &&
                          set.WorkingMaxSnapshotId is not null)
            .Select(set => set.Id);

    /// <summary>
    /// The sets of a started workout that may carry a share: a share of a max when it started, on a lift done as written (a
    /// swapped lift's sets are another exercise's, for which the max was never meant).
    /// </summary>
    private static IEnumerable<Guid> MaxShareCandidates(WorkoutExecution execution) =>
        execution.Exercises
            .Where(exercise => !exercise.WasSubstituted)
            .SelectMany(exercise => exercise.Sets)
            .Where(set => set.SetPrescriptionId is not null &&
                          set.LoadStrategySnapshot == TrainingLoadStrategy.PercentageWorkingMax)
            .Select(set => set.SetPrescriptionId!.Value);

    /// <summary>The share a session's set reads, or null (STR-024).</summary>
    private static ClientSetMaxShareView? MaxShareOf(
        Guid mesocycleId,
        SetPrescription set,
        IReadOnlyDictionary<Guid, SetMaxShare> shares) =>
        shares.TryGetValue(set.Id, out var share)
            ? share.Of(mesocycleId, set.PrescribedLoad ?? set.DirectLoad, set.LoadUnit)
            : null;

    /// <summary>The share a started workout's set reads, or null: never on a swapped lift (STR-024).</summary>
    private static ClientSetMaxShareView? MaxShareOf(
        WorkoutExecution execution,
        WorkoutExercisePerformance exercise,
        WorkoutSetPerformance set,
        IReadOnlyDictionary<Guid, SetMaxShare> shares) =>
        !exercise.WasSubstituted &&
        execution.MesocycleId is { } mesocycleId &&
        set.SetPrescriptionId is { } prescriptionId &&
        set.LoadStrategySnapshot == TrainingLoadStrategy.PercentageWorkingMax &&
        shares.TryGetValue(prescriptionId, out var share)
            ? share.Of(mesocycleId, set.PrescribedLoad, set.PrescribedLoadUnit)
            : null;

    /// <summary>A set prescription's share of its block's max as stored, and that max (STR-024).</summary>
    private sealed record SetMaxShare(
        Guid MesocycleId,
        decimal Percent,
        decimal? Load,
        TrainingLoadUnit? Unit,
        decimal Max,
        TrainingLoadUnit MaxUnit)
    {
        /// <summary>
        /// The share a set of <paramref name="mesocycleId"/> showing <paramref name="load"/> reads: only while that weight
        /// and unit are still the prescription's, and only in the max's own unit (kg and lb are never converted).
        /// </summary>
        public ClientSetMaxShareView? Of(Guid mesocycleId, decimal? load, TrainingLoadUnit? unit) =>
            mesocycleId == MesocycleId &&
            load is { } shown && shown == Load &&
            unit is { } shownUnit && shownUnit == Unit && shownUnit == MaxUnit
                ? new ClientSetMaxShareView(Percent, Max, shownUnit)
                : null;
    }
}
