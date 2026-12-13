using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>A trainee of TB Gym's own lift over time (STR-028, the trainee fix plan's CX37a).</summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>
    /// The signed-in trainee's sets of one lift, newest first, with the lift's standing records (STR-028): the coach's lift
    /// history turned to the caller, in TB Gym's own space alone (the lead's call L376), for the library's exercises, in use
    /// or archived, and the caller's own, removed ones too. A set counts under the lift done, as records count it (L374),
    /// and a weighted set of reps carries `SetStrength` v1 as its estimate (L375), sent only to a reader D10 lets see it,
    /// asked once and only when something holds one. It writes nothing.
    /// </summary>
    public async Task<MyExerciseHistoryResult?> GetMyExerciseHistoryAsync(
        Guid exerciseId,
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeAsync(cancellationToken);
        if (trainee is null)
        {
            return null;
        }

        var (client, access) = trainee.Value;

        // The current record's own exercises alone (`CurrentFor`): an ended record's are another profile's, so a trainee
        // who came back finds them missing, as another trainee's are; another space's never pass the tenant filter.
        var exercise = await HousePool.LibraryAndOwnOf(dbContext, client.Id)
            .Where(item => item.Id == exerciseId)
            .Select(item => new { item.Name, IsOwn = item.OwnerClientProfileId != null })
            .SingleOrDefaultAsync(cancellationToken);
        if (exercise is null)
        {
            return null;
        }

        if (!access.IsAllowed)
        {
            return new MyExerciseHistoryResult(
                false, access.Reason.ToString(), exerciseId, exercise.Name, exercise.IsOwn, [],
                new ExerciseHistoryPage(0, skip, take, []));
        }

        var (total, rows) = await ReadExerciseSetsAsync(
            client.Id, exerciseId, underLiftDoneOnly: true, skip, take, cancellationToken);
        var estimates = rows.Select(item => LiftHistoryStrength(item.Set)).ToArray();
        // The lift's standing records, kept to it by the database and built as the records list builds its items, so the
        // page and Progress say the same.
        var standing = RecordsInListOrder(
            await WorkoutRecordsReader.ReadStandingAsync(dbContext, client.Id, exerciseId, cancellationToken),
            new Dictionary<Guid, int> { [exerciseId] = 0 });
        var shows = (estimates.All(item => item is null) && standing.All(item => item.Strength is null)) ||
                    await ShowsRecordEstimateAsync(new RecordReader(client, access), cancellationToken);
        var items = rows
            .Select((item, index) => estimates[index] is { } estimate && shows
                ? HistoryItem(item, estimate, SetStrength.Key)
                : HistoryItem(item, null, null))
            .ToArray();
        var records = standing.Select(item => RecordView(item, exercise.Name, shows)).ToArray();
        return new MyExerciseHistoryResult(
            true, access.Reason.ToString(), exerciseId, exercise.Name, exercise.IsOwn, records,
            new ExerciseHistoryPage(total, skip, take, items));
    }

    /// <summary>
    /// A listed set's `SetStrength` v1 (L375): a set of at least one rep with a weight, reps above 30 counted as 30, as its
    /// PR would be; none for a set with no weight or a timed one, which holds no reps.
    /// </summary>
    private static decimal? LiftHistoryStrength(WorkoutSetPerformance set) =>
        set is { ActualDurationSeconds: null, ActualLoad: > 0m, ActualLoadUnit: not null, ActualRepetitions: >= 1 }
            ? SetStrength.Of(set.ActualLoad.Value, set.ActualRepetitions.Value)
            : null;
}
