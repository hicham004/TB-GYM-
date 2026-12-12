using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A program's end (TRN-050, the trainee fix plan's CX22a; the coachless plan's 3.5 "After", its 3.4 "Sixth session" and
/// R14): a program block's or a follow of the starter's first numbers against its last (`ProgramProgress` v1, over the marks
/// <see cref="WorkoutRecordsReader"/> reads), its counts and days, and what comes next from the shelf. Two reads for the
/// house's self-directed trainee whom nobody coaches (the lead's call L283), and the finish that ends one carries the same
/// facts. Nothing here writes; running a program again stays the ordinary Start or follow (TRN-051, the lead's call L278),
/// and the shelf's <c>lastRun</c> says what the last run used.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the read of a run's finished workouts: their days and finishes.</summary>
    internal const string ProgramEndWorkoutsTag = "program-end-workouts";

    /// <summary>The tag of the read of the caller's starts of the entries an end points to.</summary>
    internal const string ProgramEndStartsTag = "program-end-starts";

    /// <summary>The tag of the shelf's read of the caller's runs that reached their end (TRN-051).</summary>
    internal const string ShelfLastRunsTag = "House programs: the caller's runs that reached their end";

    /// <summary>The tag of the shelf's read of those runs' maxes.</summary>
    internal const string ShelfLastRunMaxesTag = "House programs: the maxes of the caller's last runs";

    public async Task<ProgramEndResult?> GetMyProgramEndAsync(Guid programId, CancellationToken cancellationToken)
    {
        var reader = await ProgramEndReaderAsync(cancellationToken);
        if (reader is not { } here)
        {
            return null;
        }

        if (!here.Access.IsAllowed)
        {
            return new ProgramEndResult(false, here.Access.Reason.ToString(), null);
        }

        // TRN-030's finished program, not kept back (TRN-031): running, to begin, cancelled and stopped ones answer 404.
        var program = await FinishedProgramsShownTo(here.ClientProfileId, here.Today)
            .Where(item => item.Id == programId)
            .Select(item => new { item.Id, item.Name })
            .SingleOrDefaultAsync(cancellationToken);
        return program is null
            ? null
            : new ProgramEndResult(
                true,
                here.Access.Reason.ToString(),
                await ProgramEndOfAsync(program.Id, program.Name, here.ClientProfileId, here.Today, cancellationToken));
    }

    public async Task<ProgramEndResult?> GetMyStarterEndAsync(Guid followId, CancellationToken cancellationToken)
    {
        var reader = await ProgramEndReaderAsync(cancellationToken);
        if (reader is not { } here)
        {
            return null;
        }

        if (!here.Access.IsAllowed)
        {
            return new ProgramEndResult(false, here.Access.Reason.ToString(), null);
        }

        var follow = await dbContext.StarterFollows.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == followId && item.ClientProfileId == here.ClientProfileId, cancellationToken);
        var end = follow is null ? null : await StarterEndOfAsync(follow, here.ClientProfileId, here.Today, cancellationToken);
        return end is null ? null : new ProgramEndResult(true, here.Access.Reason.ToString(), end);
    }

    /// <summary>
    /// Who may read an end (the lead's call L283): the house's current self-directed trainee whom Max does not coach today,
    /// with their Training access and the house's day; null (404) for anyone else, a trainee Max coaches included.
    /// </summary>
    private async Task<(Guid ClientProfileId, DateOnly Today, FeatureAccessDecision Access)?> ProgramEndReaderAsync(
        CancellationToken cancellationToken)
    {
        if (await HouseTraineeHereAsync(cancellationToken) is not { } trainee ||
            !await houseTiers.UncoachedTraineeAsync(trainee.Client.Id, isSelfDirected: true, cancellationToken))
        {
            return null;
        }

        return (trainee.Client.Id, trainee.Today, await GetTrainingAccessAsync(trainee.Client.Id, cancellationToken));
    }

    /// <summary>
    /// A program block's end: its weeks, its sessions and those completed, its finished workouts' days and lines, the entry it
    /// came from to run again and its run's next block. A program with no start row (one the staff gave) points to nothing.
    /// </summary>
    private async Task<ProgramEndView> ProgramEndOfAsync(
        Guid programId,
        string name,
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var weekCount = await dbContext.MesocycleWeeks.AsNoTracking()
            .CountAsync(item => item.MesocycleId == programId, cancellationToken);
        var sessions = await (
                from session in dbContext.TrainingSessions.AsNoTracking()
                join week in dbContext.MesocycleWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.MesocycleWeekId } equals new { week.TenantId, week.Id }
                where week.MesocycleId == programId
                select session.IsCompleted)
            .ToListAsync(cancellationToken);
        var workouts = await RunWorkoutsAsync(
            dbContext.WorkoutExecutions.AsNoTracking().Where(item => item.MesocycleId == programId),
            cancellationToken);
        var start = await dbContext.HouseProgramStarts.AsNoTracking()
            .Where(item => item.MesocycleId == programId)
            .Select(item => new { item.ListingId, item.RunKey, item.RunPosition })
            .SingleOrDefaultAsync(cancellationToken);
        ProgramEndLinkView? again = null;
        ProgramEndLinkView? next = null;
        if (start is not null)
        {
            var (shown, versions) = await ShownListingsAsync(null, cancellationToken);
            var entry = shown.FirstOrDefault(item => item.Id == start.ListingId);
            var after = start is { RunKey: { } runKey, RunPosition: { } position }
                ? shown.FirstOrDefault(item => item.RunKey == runKey && item.RunPosition == position + 1)
                : null;
            Guid[] asked = [.. new[] { entry?.Id, after?.Id }.OfType<Guid>()];
            if (asked.Length > 0)
            {
                var starts = await (
                        from row in dbContext.HouseProgramStarts.AsNoTracking()
                        join block in dbContext.TrainingMesocycles.AsNoTracking()
                            on new { row.TenantId, Id = row.MesocycleId } equals new { block.TenantId, block.Id }
                        where row.ClientProfileId == clientProfileId && asked.Contains(row.ListingId)
                        select new { row.ListingId, block.Status, block.EndDateExclusive })
                    .TagWith(ProgramEndStartsTag)
                    .ToListAsync(cancellationToken);
                // Again: while a program of theirs from that entry runs or is yet to begin, there is nothing to run again.
                if (entry is not null && !starts.Any(item => item.ListingId == entry.Id &&
                        item.Status != MesocycleStatus.Cancelled && item.Status != MesocycleStatus.Completed &&
                        item.EndDateExclusive > today))
                {
                    again = new ProgramEndLinkView(entry.Id, versions[entry.TemplateId].NameSnapshot);
                }

                // Next: once they hold a start of the next block that is not cancelled, it is no longer what comes next.
                if (after is not null &&
                    !starts.Any(item => item.ListingId == after.Id && item.Status != MesocycleStatus.Cancelled))
                {
                    next = new ProgramEndLinkView(after.Id, versions[after.TemplateId].NameSnapshot);
                }
            }
        }

        return await EndViewAsync(
            ProgramEndKind.Program,
            programId,
            name,
            today,
            weekCount,
            sessions.Count,
            sessions.Count(item => item),
            workouts,
            again,
            next,
            cancellationToken);
    }

    /// <summary>
    /// A follow's end once every session of its version holds a finished workout of it (the coachless plan's R14: its count
    /// of sessions, never a date); null while one is not done. Again is the starter while it is still Start here and no live
    /// follow of it runs; next is the program after it, as CX21a's offer and Today name it (<see cref="HouseProgramRules.AfterStarter"/>).
    /// </summary>
    private async Task<ProgramEndView?> StarterEndOfAsync(
        StarterFollow follow,
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var (sessions, done) = await StarterSessionsAsync(follow, cancellationToken);
        if (sessions.Count == 0 || !sessions.All(item => done.Contains(item.Id)))
        {
            return null;
        }

        var name = await FollowedProgramNameAsync(follow, cancellationToken);
        var weekCount = await dbContext.ProgramTemplateWeeks.AsNoTracking()
            .CountAsync(item => item.TemplateVersionId == follow.TemplateVersionId, cancellationToken);
        var workouts = await RunWorkoutsAsync(
            dbContext.WorkoutExecutions.AsNoTracking()
                .Where(item => item.StarterFollowId == follow.Id && item.SourceTemplateSessionId != null),
            cancellationToken);
        var (shown, versions) = await ShownListingsAsync(null, cancellationToken);
        var entry = shown.FirstOrDefault(item => item.Id == follow.ListingId);
        ProgramEndLinkView? again = null;
        if (entry is not null && StartsHereNow(entry, versions[entry.TemplateId]))
        {
            // A live follow of the same starter with a session not done runs it already.
            var running = await dbContext.StarterFollows.AsNoTracking()
                .Where(item => item.ClientProfileId == clientProfileId && item.EndedAtUtc == null &&
                               item.ListingId == entry.Id && item.Id != follow.Id)
                .SingleOrDefaultAsync(cancellationToken);
            if (running is null || await EveryStarterSessionDoneAsync(running, cancellationToken))
            {
                again = new ProgramEndLinkView(entry.Id, versions[entry.TemplateId].NameSnapshot);
            }
        }

        var place = await dbContext.HouseProgramListings.AsNoTracking()
            .Where(item => item.Id == follow.ListingId)
            .Select(item => item.Place)
            .SingleOrDefaultAsync(cancellationToken);
        var after = HouseProgramRules.AfterStarter(AfterStarterShelf(shown, versions), place);
        var next = after is null
            ? null
            : new ProgramEndLinkView(after.ListingId, versions[shown.Single(item => item.Id == after.ListingId).TemplateId].NameSnapshot);
        return await EndViewAsync(
            ProgramEndKind.Starter,
            follow.Id,
            name,
            today,
            weekCount,
            sessions.Count,
            sessions.Count(item => done.Contains(item.Id)),
            workouts,
            again,
            next,
            cancellationToken);
    }

    /// <summary>
    /// The shelf in its one order as the program after the starter reads it (TRN-034, CX21a): a listing marked Start here
    /// whose newer version needs a max is out of the starter's slot, yet Start refuses it by its mark, so it is never named.
    /// </summary>
    private static HouseProgramShelfEntry[] AfterStarterShelf(
        HouseProgramListing[] shown,
        Dictionary<Guid, ProgramTemplateVersion> versions)
    {
        var marked = shown.Where(item => item.StartsHere).Select(item => item.Id).ToHashSet();
        return
        [
            .. HouseProgramRules.OrderShelf(shown.Select(item => ShelfEntry(item, versions[item.TemplateId], null)))
                .Select(entry => marked.Contains(entry.ListingId) ? entry with { StartsHere = true } : entry),
        ];
    }

    /// <summary>A run's finished workouts in the order they were done: the day, then the finish, then the id.</summary>
    private static async Task<RunWorkout[]> RunWorkoutsAsync(
        IQueryable<WorkoutExecution> run,
        CancellationToken cancellationToken) =>
        [
            .. (await run
                    .Where(item => item.Status == WorkoutExecutionStatus.Completed && item.CompletedAtUtc != null)
                    .Select(item => new RunWorkout(item.Id, item.StartedOn, item.CompletedAtUtc!.Value))
                    .TagWith(ProgramEndWorkoutsTag)
                    .ToListAsync(cancellationToken))
                .OrderBy(item => item.On).ThenBy(item => item.CompletedAtUtc).ThenBy(item => item.Id),
        ];

    /// <summary>The end's facts from its counts, its run's workouts and its links: the lines read by `ProgramProgress` v1.</summary>
    private async Task<ProgramEndView> EndViewAsync(
        ProgramEndKind kind,
        Guid id,
        string name,
        DateOnly today,
        int weekCount,
        int sessionCount,
        int doneCount,
        RunWorkout[] workouts,
        ProgramEndLinkView? again,
        ProgramEndLinkView? next,
        CancellationToken cancellationToken)
    {
        DateOnly? first = workouts.Length == 0 ? null : workouts[0].On;
        DateOnly? last = workouts.Length == 0 ? null : workouts[^1].On;
        int? weeksTaken = null;
        if (first is { } from && last is { } to)
        {
            // The lead's call L282: house weeks, from the week holding the first to the week holding the last, both counted.
            var weekStartsOn = (await CalendarAsync(cancellationToken)).WeekStartsOn;
            weeksTaken = (StarterDaysRule.WeekOf(to, weekStartsOn).DayNumber -
                          StarterDaysRule.WeekOf(from, weekStartsOn).DayNumber) / 7 + 1;
        }

        IReadOnlyList<ProgramProgressLineView> lines = [];
        if (workouts.Length > 0)
        {
            var read = await WorkoutRecordsReader.ReadProgressAsync(
                dbContext, [.. workouts.Select(item => item.Id)], cancellationToken);
            lines =
            [
                .. ProgramProgress.Read(read.Rows, workouts[^1].Id).Select(line => new ProgramProgressLineView(
                    line.Line.ExerciseId,
                    read.Names.GetValueOrDefault((line.Last.WorkoutId, line.Line.ExerciseId), string.Empty),
                    line.Line.Unit,
                    MarkView(line.First),
                    MarkView(line.Last),
                    // The lead's call L279: the best only when it stands above both, so a lighter last week reads as planned.
                    line.BestStandsApart ? MarkView(line.Best) : null,
                    line.Stronger,
                    line.Headline)),
            ];
        }

        return new ProgramEndView(
            kind,
            id,
            name,
            today,
            weekCount,
            sessionCount,
            doneCount,
            first,
            last,
            weeksTaken,
            lines,
            again,
            next,
            ProgramProgress.Key,
            ProgramProgress.Version);
    }

    private static ProgramProgressMarkView MarkView(ProgramProgressMark mark) => new(mark.On, mark.Repetitions, mark.Load);

    /// <summary>
    /// The caller's newest run of each entry that reached its end (TRN-051, the lead's call L280), with the maxes it used:
    /// a start whose program is finished in TRN-030's sense and holds a finished workout. A stopped or cancelled start, and
    /// one nothing was done in, is no run. Two tagged queries for the shelf or a program's page, whatever the entries.
    /// </summary>
    private async Task<IReadOnlyDictionary<Guid, ShelfLastRun>> ShelfLastRunsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var runs = await (
                from start in dbContext.HouseProgramStarts.AsNoTracking()
                join block in dbContext.TrainingMesocycles.AsNoTracking().Where(FinishedBy(today))
                    on new { start.TenantId, Id = start.MesocycleId } equals new { block.TenantId, block.Id }
                where start.ClientProfileId == clientProfileId
                let lastWorkoutOn = dbContext.WorkoutExecutions
                    .Where(item => item.MesocycleId == block.Id && item.Status == WorkoutExecutionStatus.Completed)
                    .Max(item => (DateOnly?)item.StartedOn)
                where lastWorkoutOn != null
                select new
                {
                    start.ListingId,
                    ProgramId = block.Id,
                    block.StartDate,
                    block.CreatedAtUtc,
                    LastWorkoutOn = lastWorkoutOn!.Value,
                })
            .TagWith(ShelfLastRunsTag)
            .ToListAsync(cancellationToken);
        if (runs.Count == 0)
        {
            return new Dictionary<Guid, ShelfLastRun>();
        }

        var newest = runs
            .GroupBy(item => item.ListingId)
            .Select(group => group
                .OrderByDescending(item => item.StartDate)
                .ThenByDescending(item => item.CreatedAtUtc)
                .ThenByDescending(item => item.ProgramId)
                .First())
            .ToArray();
        var programIds = newest.Select(item => item.ProgramId).ToArray();
        var snapshots = await dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
            .Where(item => programIds.Contains(item.MesocycleId))
            .TagWith(ShelfLastRunMaxesTag)
            .ToListAsync(cancellationToken);
        var maxes = snapshots
            .GroupBy(item => item.MesocycleId)
            .ToDictionary(group => group.Key, group => CurrentWorkingMaxes(group.ToArray()));
        return newest.ToDictionary(
            item => item.ListingId,
            item => new ShelfLastRun(
                new HouseProgramLastRunView(item.ProgramId, item.StartDate, item.LastWorkoutOn),
                maxes.GetValueOrDefault(item.ProgramId) ?? []));
    }

    /// <summary>A run's finished workout: the house day it was done (TRN-035) and when it was finished.</summary>
    private sealed record RunWorkout(Guid Id, DateOnly On, DateTimeOffset CompletedAtUtc);

    /// <summary>An entry's last run as the shelf's builder reads it, with each lift's working max in use at its end.</summary>
    private sealed record ShelfLastRun(
        HouseProgramLastRunView Run,
        IReadOnlyDictionary<Guid, MesocycleWorkingMaxSnapshot> Maxes)
    {
        /// <summary>The max the run used for the lift, in <paramref name="unit"/>; null for a lift it did not read or in another unit.</summary>
        public decimal? ValueFor(Guid exerciseId, TrainingLoadUnit unit) =>
            Maxes.TryGetValue(exerciseId, out var max) && max.Unit == ToStrengthUnit(unit) ? max.Value : null;
    }
}
