using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// `StrengthRecords` v2 read from the database (TRN-019, ADR 0043), the one place the set save, the finish summary,
/// history, the share facts, Coach Today and the records lists ask. Earlier bests are grouped by the database: each
/// client's heaviest load at each lift, unit and rep count (a set with no weight one row for each rep count, which the
/// rule folds into the most reps) among the workouts finished before the earliest workout asked about began, and the
/// same, workout by workout, for those finished since,
/// up to the latest start asked about. So each workout is compared with exactly the workouts finished before it began,
/// itself left out, and the rows read grow with the workouts asked about, never with a client's history (E28, BEB-2).
/// The lines a workout started (no earlier best) come from the same reads.
/// </summary>
internal static class WorkoutRecordsReader
{
    /// <summary>Names the two grouped reads in the SQL they send, for logs and for the tests that count their rows.</summary>
    internal const string EarlierBestTag = "Workout records: each client's bests before the workouts asked about";

    internal const string RecentSetsTag = "Workout records: the bests of each workout finished while those began";

    internal const string StandingTag = "Workout records: a client's standing records";

    internal const string StartingLineTag = "Workout records: whether a client's counted sets are one workout's";

    internal const string BestsTag = "Workout records: a client's best weighted sets of some lifts";

    /// <summary>The tag of a run's grouped counted sets, workout by workout (`ProgramProgress` v1, CX22a).</summary>
    internal const string ProgressTag = "program-progress";

    /// <summary>The tag of each lift's place and name in a run's workouts (CX22a).</summary>
    internal const string ProgressNamesTag = "program-progress-names";

    /// <summary>
    /// A run's rows for `ProgramProgress` v1 (TRN-050), and each lift's name in each of its workouts, as the workout holds it
    /// (<c>ActualExerciseName</c> of the lift's first exercise there).
    /// </summary>
    internal sealed record ProgressRead(
        IReadOnlyList<ProgramProgressRow> Rows,
        IReadOnlyDictionary<(Guid WorkoutId, Guid ExerciseId), string> Names)
    {
        internal static readonly ProgressRead None = new([], new Dictionary<(Guid, Guid), string>());
    }

    /// <summary>
    /// One lift's best weighted set (TRN-036, TRN-019): the strongest by `SetStrength` 1, the heavier on a tie, in the unit
    /// of its most recently finished counted set.
    /// </summary>
    internal sealed record LiftBest(Guid ExerciseId, int Repetitions, decimal Load, TrainingLoadUnit Unit);

    /// <summary>A workout to read the records of: its client, when it began, and its completed sets in the rule's order.</summary>
    internal sealed record RecordWorkout(
        Guid Id,
        Guid ClientProfileId,
        DateTimeOffset StartedAtUtc,
        IReadOnlyList<PerformedSet> SetsInOrder);

    /// <summary>What one workout's sets set: its records, and the lines it started, where nothing is a record.</summary>
    internal sealed record WorkoutMarks(IReadOnlyList<SetRecord> Records, IReadOnlyList<StartingLine> StartingLines)
    {
        internal static readonly WorkoutMarks None = new([], []);
    }

    /// <summary>The records each workout set, by workout id (an empty list for one that set none).</summary>
    internal static async Task<IReadOnlyDictionary<Guid, IReadOnlyList<SetRecord>>> ReadAsync(
        GymDbContext dbContext,
        IReadOnlyList<RecordWorkout> workouts,
        CancellationToken cancellationToken) =>
        (await ReadMarksAsync(dbContext, workouts, cancellationToken))
        .ToDictionary(item => item.Key, item => item.Value.Records);

    /// <summary>
    /// The records each workout set and the lines it started, by workout id, from the same grouped reads: a line
    /// started is one with no earlier best, so it needs no query of its own. History reads a page this way (CX42a).
    /// </summary>
    internal static async Task<IReadOnlyDictionary<Guid, WorkoutMarks>> ReadMarksAsync(
        GymDbContext dbContext,
        IReadOnlyList<RecordWorkout> workouts,
        CancellationToken cancellationToken)
    {
        var answer = workouts.ToDictionary(item => item.Id, _ => WorkoutMarks.None);
        var exerciseIds = workouts.SelectMany(item => item.SetsInOrder)
            .Where(item => StrengthRecords.LineOf(item) is not null)
            .Select(item => item.ExerciseId).Distinct().ToArray();
        if (exerciseIds.Length == 0)
        {
            return answer;
        }

        var workoutIds = workouts.Select(item => item.Id).ToArray();
        var clientIds = workouts.Select(item => item.ClientProfileId).Distinct().ToArray();
        var earliestStart = workouts.Min(item => item.StartedAtUtc);
        var latestStart = workouts.Max(item => item.StartedAtUtc);
        var counted = CountedSets(dbContext)
            .Where(item => clientIds.Contains(item.ClientProfileId) && exerciseIds.Contains(item.ExerciseId));

        // One workout (a set save, a finish, a client's last workout) is compared with what finished by the time it began
        // in one grouped read. Several read the history before the earliest of them grouped, and the workouts finished
        // from then to the latest start workout by workout. The workouts asked about are left out by id and read with
        // the ones since, so the comparison stays exact even if a clock stepped back and stamped one as finished before
        // it began.
        var single = workouts.Count == 1;
        var cut = single
            ? counted.Where(item => item.CompletedAtUtc <= earliestStart)
            : counted.Where(item => item.CompletedAtUtc < earliestStart);
        var before = await cut
            .Where(item => !workoutIds.Contains(item.WorkoutId))
            .GroupBy(item => new { item.ClientProfileId, item.ExerciseId, item.Weighted, item.Unit, item.Repetitions })
            .Select(best => new GroupedRow(
                Guid.Empty,
                best.Key.ClientProfileId,
                default,
                best.Key.ExerciseId,
                best.Key.Weighted,
                best.Key.Unit,
                best.Key.Repetitions,
                best.Max(item => item.Load)))
            .TagWith(EarlierBestTag)
            .ToListAsync(cancellationToken);
        List<GroupedRow> since = single
            ? []
            : await counted
                .Where(item => (item.CompletedAtUtc >= earliestStart && item.CompletedAtUtc <= latestStart) ||
                               workoutIds.Contains(item.WorkoutId))
                .GroupBy(item => new
                {
                    item.WorkoutId, item.ClientProfileId, item.CompletedAtUtc, item.ExerciseId, item.Weighted, item.Unit,
                    item.Repetitions,
                })
                .Select(best => new GroupedRow(
                    best.Key.WorkoutId,
                    best.Key.ClientProfileId,
                    best.Key.CompletedAtUtc,
                    best.Key.ExerciseId,
                    best.Key.Weighted,
                    best.Key.Unit,
                    best.Key.Repetitions,
                    best.Max(item => item.Load)))
                .TagWith(RecentSetsTag)
                .ToListAsync(cancellationToken);

        var beforeByClient = before.ToLookup(item => item.ClientProfileId);
        foreach (var workout in workouts)
        {
            var bests = new Dictionary<RecordLine, RecordBest>();
            foreach (var row in beforeByClient[workout.ClientProfileId]
                         .Concat(since.Where(item => item.ClientProfileId == workout.ClientProfileId &&
                                                     item.WorkoutId != workout.Id &&
                                                     item.CompletedAtUtc <= workout.StartedAtUtc)))
            {
                StrengthRecords.Fold(bests, row.Row);
            }

            answer[workout.Id] = new WorkoutMarks(
                StrengthRecords.Of(workout.SetsInOrder, bests),
                StrengthRecords.StartingLines(workout.SetsInOrder, bests));
        }

        return answer;
    }

    /// <summary>The records of one workout: the set save and the finish summary ask the same question.</summary>
    internal static async Task<IReadOnlyList<SetRecord>> ReadAsync(
        GymDbContext dbContext,
        WorkoutExecution workout,
        Guid? onlyExerciseId,
        CancellationToken cancellationToken)
    {
        var sets = StrengthRecords.CompletedSetsInOrder(workout)
            .Where(item => onlyExerciseId is null || item.ExerciseId == onlyExerciseId)
            .ToArray();
        var records = await ReadAsync(
            dbContext,
            [new RecordWorkout(workout.Id, workout.ClientProfileId, workout.StartedAtUtc, sets)],
            cancellationToken);
        return records[workout.Id];
    }

    /// <summary>
    /// A whole workout's records and the lines it started, as its finish summary and its past page give them: one
    /// grouped read of the earlier bests, the same as <see cref="ReadAsync(GymDbContext, WorkoutExecution, Guid?, CancellationToken)"/>.
    /// </summary>
    internal static async Task<WorkoutMarks> ReadMarksAsync(
        GymDbContext dbContext,
        WorkoutExecution workout,
        CancellationToken cancellationToken)
    {
        var marks = await ReadMarksAsync(
            dbContext,
            [new RecordWorkout(workout.Id, workout.ClientProfileId, workout.StartedAtUtc,
                StrengthRecords.CompletedSetsInOrder(workout))],
            cancellationToken);
        return marks[workout.Id];
    }

    /// <summary>
    /// One client's standing records (TRN-019): for each lift in each unit the strongest set and, when it is above the
    /// PR's load, the heaviest weight; with no weight the most reps; each with the day its workout was first done.
    /// </summary>
    internal static Task<IReadOnlyList<StandingRecord>> ReadStandingAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        CancellationToken cancellationToken) =>
        ReadStandingAsync(dbContext, clientProfileId, exerciseId: null, cancellationToken);

    /// <summary>The same, kept by the database to one lift when <paramref name="exerciseId"/> is given (a lift's history, STR-028).</summary>
    internal static async Task<IReadOnlyList<StandingRecord>> ReadStandingAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        Guid? exerciseId,
        CancellationToken cancellationToken)
    {
        var counted = CountedSets(dbContext).Where(item => item.ClientProfileId == clientProfileId);
        if (exerciseId is { } onlyExerciseId)
        {
            counted = counted.Where(item => item.ExerciseId == onlyExerciseId);
        }
        var weighted = counted.Where(item => item.Weighted)
            .Select(item => new
            {
                item.ExerciseId,
                Unit = item.Unit!.Value,
                item.Repetitions,
                Load = item.Load!.Value,
                item.StartedOn,
            });
        var heaviest = weighted
            .GroupBy(item => new { item.ExerciseId, item.Unit, item.Repetitions })
            .Select(best => new { best.Key.ExerciseId, best.Key.Unit, best.Key.Repetitions, Load = best.Max(item => item.Load) });
        var weightedRows = await (
                from item in weighted
                join best in heaviest
                    on new { item.ExerciseId, item.Unit, item.Repetitions, item.Load }
                    equals new { best.ExerciseId, best.Unit, best.Repetitions, best.Load }
                group item by new { item.ExerciseId, item.Unit, item.Repetitions, item.Load } into reached
                select new
                {
                    reached.Key.ExerciseId,
                    reached.Key.Unit,
                    reached.Key.Repetitions,
                    reached.Key.Load,
                    FirstOn = reached.Min(item => item.StartedOn),
                })
            .TagWith(StandingTag)
            .ToListAsync(cancellationToken);
        var bodyweight = counted.Where(item => !item.Weighted)
            .Select(item => new { item.ExerciseId, item.Repetitions, item.StartedOn });
        var most = bodyweight
            .GroupBy(item => item.ExerciseId)
            .Select(best => new { ExerciseId = best.Key, Repetitions = best.Max(item => item.Repetitions) });
        var bodyweightRows = await (
                from item in bodyweight
                join best in most
                    on new { item.ExerciseId, item.Repetitions } equals new { best.ExerciseId, best.Repetitions }
                group item by new { item.ExerciseId, item.Repetitions } into reached
                select new
                {
                    reached.Key.ExerciseId,
                    reached.Key.Repetitions,
                    FirstOn = reached.Min(item => item.StartedOn),
                })
            .TagWith(StandingTag)
            .ToListAsync(cancellationToken);
        return StrengthRecords.Standing(
            weightedRows.Select(item => new DatedRecordRow(
                    new RecordRow(new RecordLine(item.ExerciseId, item.Unit), item.Repetitions, item.Load),
                    item.FirstOn))
                .Concat(bodyweightRows.Select(item => new DatedRecordRow(
                    new RecordRow(new RecordLine(item.ExerciseId, null), item.Repetitions, null), item.FirstOn))));
    }

    /// <summary>
    /// Whether every set the rule counts for this client belongs to one workout (CX42a, TRN-019): true after the first
    /// workout holding a counted set, false with none and from the second. So the records list can say its records are
    /// that workout's starting line. One command, reading two distinct workouts at most.
    /// </summary>
    internal static async Task<bool> OneWorkoutBehindAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        CancellationToken cancellationToken) =>
        await CountedSets(dbContext)
            .Where(item => item.ClientProfileId == clientProfileId)
            .Select(item => item.WorkoutId)
            .Distinct()
            .Take(2)
            .TagWith(StartingLineTag)
            .CountAsync(cancellationToken) == 1;

    /// <summary>
    /// The best weighted set of each of these lifts this client has lifted (a routine's best, the trainee fix plan's CX21a,
    /// the lead's call L260): over the sets the rule counts, one grouped, tagged command whatever the number of lifts, none
    /// for no lift. Each lift is read in the unit of its most recently finished counted set, and its strongest set there by
    /// `SetStrength` 1, the heavier on a tie. A lift never lifted with a weight is absent.
    /// </summary>
    internal static async Task<IReadOnlyDictionary<Guid, LiftBest>> ReadBestsAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        IReadOnlyCollection<Guid> exerciseIds,
        CancellationToken cancellationToken)
    {
        if (exerciseIds.Count == 0)
        {
            return new Dictionary<Guid, LiftBest>();
        }

        var ids = exerciseIds.Distinct().ToArray();
        var rows = await CountedSets(dbContext)
            .Where(item => item.ClientProfileId == clientProfileId && item.Weighted && ids.Contains(item.ExerciseId))
            .GroupBy(item => new { item.ExerciseId, item.Unit, item.Repetitions })
            .Select(best => new
            {
                best.Key.ExerciseId,
                best.Key.Unit,
                best.Key.Repetitions,
                Load = best.Max(item => item.Load),
                LastAtUtc = best.Max(item => item.CompletedAtUtc),
            })
            .TagWith(BestsTag)
            .ToListAsync(cancellationToken);
        var bests = new Dictionary<Guid, LiftBest>();
        foreach (var lift in rows.GroupBy(item => item.ExerciseId))
        {
            // The unit lifted most recently; kilograms first should both stand in one workout.
            var unit = lift.GroupBy(item => item.Unit!.Value)
                .OrderByDescending(group => group.Max(item => item.LastAtUtc))
                .ThenBy(group => group.Key)
                .First();
            var strongest = unit
                .Select(item => (item.Repetitions, Load: item.Load!.Value, Strength: SetStrength.Of(item.Load!.Value, item.Repetitions)))
                .OrderByDescending(item => item.Strength)
                .ThenByDescending(item => item.Load)
                .First();
            bests[lift.Key] = new LiftBest(lift.Key, strongest.Repetitions, strongest.Load, unit.Key);
        }

        return bests;
    }

    /// <summary>
    /// The rows `ProgramProgress` v1 reads for one run (TRN-050, the trainee fix plan's CX22a): over the sets the rule counts in
    /// <paramref name="workoutIds"/> (a program block's or a follow's finished workouts), each workout's heaviest load at each
    /// lift, unit and rep count (a set with no weight one row for each rep count) with the day the workout was done and its
    /// finish, in one grouped command; and each of those lifts' places and names in those workouts in one more. Two commands
    /// whatever the run's length, none for no workout; a set corrected or a workout removed since is read as it stands now.
    /// </summary>
    internal static async Task<ProgressRead> ReadProgressAsync(
        GymDbContext dbContext,
        IReadOnlyCollection<Guid> workoutIds,
        CancellationToken cancellationToken)
    {
        if (workoutIds.Count == 0)
        {
            return ProgressRead.None;
        }

        var ids = workoutIds.Distinct().ToArray();
        var grouped = await CountedSets(dbContext)
            .Where(item => ids.Contains(item.WorkoutId))
            .GroupBy(item => new
            {
                item.WorkoutId, item.StartedOn, item.CompletedAtUtc, item.ExerciseId, item.Weighted, item.Unit, item.Repetitions,
            })
            .Select(best => new
            {
                best.Key.WorkoutId,
                best.Key.StartedOn,
                best.Key.CompletedAtUtc,
                best.Key.ExerciseId,
                best.Key.Weighted,
                best.Key.Unit,
                best.Key.Repetitions,
                Load = best.Max(item => item.Load),
            })
            .TagWith(ProgressTag)
            .ToListAsync(cancellationToken);
        var exerciseIds = grouped.Select(item => item.ExerciseId).Distinct().ToArray();
        var exercises = await dbContext.WorkoutExercisePerformances.AsNoTracking()
            .Where(item => ids.Contains(item.WorkoutExecutionId) && exerciseIds.Contains(item.ActualExerciseId))
            .Select(item => new { item.WorkoutExecutionId, item.ActualExerciseId, item.Position, item.Id, item.ActualExerciseName })
            .TagWith(ProgressNamesTag)
            .ToListAsync(cancellationToken);
        var firstPlaces = exercises
            .GroupBy(item => (item.WorkoutExecutionId, item.ActualExerciseId))
            .ToDictionary(
                group => group.Key,
                group => group.OrderBy(item => item.Position).ThenBy(item => item.Id).First());
        var rows = grouped
            .Select(item => new ProgramProgressRow(
                item.WorkoutId,
                item.StartedOn,
                item.CompletedAtUtc,
                firstPlaces.TryGetValue((item.WorkoutId, item.ExerciseId), out var place) ? place.Position : int.MaxValue,
                item.Weighted
                    ? new RecordRow(new RecordLine(item.ExerciseId, item.Unit!.Value), item.Repetitions, item.Load!.Value)
                    : new RecordRow(new RecordLine(item.ExerciseId, null), item.Repetitions, null)))
            .ToArray();
        return new ProgressRead(
            rows,
            firstPlaces.ToDictionary(item => (item.Key.WorkoutExecutionId, item.Key.ActualExerciseId), item => item.Value.ActualExerciseName));
    }

    /// <summary>A grouped read's row: the heaviest load at one rep count of one lift, in one workout or over many.</summary>
    private sealed record GroupedRow(
        Guid WorkoutId,
        Guid ClientProfileId,
        DateTimeOffset CompletedAtUtc,
        Guid ExerciseId,
        bool Weighted,
        TrainingLoadUnit? Unit,
        int Repetitions,
        decimal? Load)
    {
        /// <summary>The rule's row: a set with no weight is kept apart, whatever unit it stored.</summary>
        public RecordRow Row => Weighted
            ? new RecordRow(new RecordLine(ExerciseId, Unit!.Value), Repetitions, Load!.Value)
            : new RecordRow(new RecordLine(ExerciseId, null), Repetitions, null);
    }

    /// <summary>
    /// The sets the rule counts (<see cref="StrengthRecords.LineOf"/>): completed, of at least one rep, in a finished
    /// workout (a discarded or removed one is not), weighted with a load above zero, else with no weight. A set of reps
    /// alone may still carry a unit (TRN-016), so a row with no weight keeps whatever it stored and the rule ignores it.
    /// </summary>
    private static IQueryable<CountedSet> CountedSets(GymDbContext dbContext) =>
        from set in dbContext.WorkoutSetPerformances.AsNoTracking()
        join exercise in dbContext.WorkoutExercisePerformances.AsNoTracking()
            on new { set.TenantId, Id = set.WorkoutExercisePerformanceId }
            equals new { exercise.TenantId, exercise.Id }
        join workout in dbContext.WorkoutExecutions.AsNoTracking()
            on new { exercise.TenantId, Id = exercise.WorkoutExecutionId }
            equals new { workout.TenantId, workout.Id }
        where workout.Status == WorkoutExecutionStatus.Completed && workout.CompletedAtUtc != null &&
              set.IsCompleted && set.ActualRepetitions > 0 &&
              (set.ActualLoad == null || set.ActualLoad == 0 || set.ActualLoadUnit != null)
        select new CountedSet
        {
            WorkoutId = workout.Id,
            ClientProfileId = workout.ClientProfileId,
            CompletedAtUtc = workout.CompletedAtUtc!.Value,
            StartedOn = workout.StartedOn,
            ExerciseId = exercise.ActualExerciseId,
            Weighted = set.ActualLoad > 0,
            Unit = set.ActualLoadUnit,
            Repetitions = set.ActualRepetitions!.Value,
            Load = set.ActualLoad,
        };

    private sealed class CountedSet
    {
        public Guid WorkoutId { get; init; }

        public Guid ClientProfileId { get; init; }

        public DateTimeOffset CompletedAtUtc { get; init; }

        public DateOnly StartedOn { get; init; }

        public Guid ExerciseId { get; init; }

        public bool Weighted { get; init; }

        public TrainingLoadUnit? Unit { get; init; }

        public int Repetitions { get; init; }

        public decimal? Load { get; init; }
    }
}
