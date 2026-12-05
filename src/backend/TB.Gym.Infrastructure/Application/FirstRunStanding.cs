using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Where a self-directed trainee stands for the first run (CLI-032, the trainee fix plan's CX13a), from the house's own
/// rows: whether the house offers a start-here program as the trainee's shelf sends it, whether a program block of theirs
/// runs or is to come, the starter they follow now and whether it is unfinished, and whether they finished a workout.
/// </summary>
internal sealed record FirstRunStanding(
    bool StarterOffered,
    bool BlockRunsOrComes,
    Guid? FollowId,
    Guid? FollowListingId,
    string? FollowName,
    bool UnfinishedFollow,
    bool FinishedWorkout)
{
    /// <summary>
    /// A run of the questions may follow a starter: one is offered, and no block or unfinished starter holds the trainee.
    /// </summary>
    public bool Open => StarterOffered && !BlockRunsOrComes && !UnfinishedFollow;

    /// <summary>The first run is due, as far as these rows say: open, and no workout finished.</summary>
    public bool Due => Open && !FinishedWorkout;
}

internal static class FirstRunStandingReader
{
    /// <summary>The tag of the one query, which the self profile's test counts.</summary>
    internal const string Tag = "First run: the starter offered, blocks, the starter followed and finished workouts";

    /// <summary>
    /// One tagged query in the workspace in scope (the house). A start-here program is offered as the shelf sends it:
    /// offered and marked, its program not archived, and its latest published version working no weight out from a max
    /// (TRN-037). A block runs or is to come while it is neither cancelled nor completed and ends after
    /// <paramref name="today"/>. A follow is unfinished while a session of its version has no finished workout of this
    /// follow (TRN-038), or its version has none. A workout counts once finished; one removed does not.
    /// </summary>
    public static async Task<FirstRunStanding> ReadAsync(
        GymDbContext dbContext,
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var live = dbContext.StarterFollows.AsNoTracking()
            .Where(follow => follow.ClientProfileId == clientProfileId && follow.EndedAtUtc == null);
        var weeks = dbContext.ProgramTemplateWeeks.AsNoTracking();
        var sessions = dbContext.ProgramTemplateSessions.AsNoTracking();
        var exercises = dbContext.ProgramTemplateExercises.AsNoTracking();
        var sets = dbContext.ProgramTemplateSets.AsNoTracking();
        var workouts = dbContext.WorkoutExecutions.AsNoTracking();
        var versions = dbContext.ProgramTemplateVersions.AsNoTracking();
        var row = await dbContext.ClientProfiles.AsNoTracking()
            .Where(profile => profile.Id == clientProfileId)
            .Select(profile => new
            {
                StarterOffered = dbContext.HouseProgramListings.Any(listing =>
                    listing.IsOffered &&
                    listing.StartsHere &&
                    dbContext.ProgramTemplates.Any(template => template.Id == listing.TemplateId && !template.IsArchived) &&
                    versions
                        .Where(version => version.TemplateId == listing.TemplateId && version.IsPublished)
                        .OrderByDescending(version => version.VersionNumber)
                        .Take(1)
                        .Any(version => !weeks.Any(week =>
                            week.TemplateVersionId == version.Id &&
                            sessions.Any(session =>
                                session.TemplateWeekId == week.Id &&
                                exercises.Any(exercise =>
                                    exercise.TemplateSessionId == session.Id &&
                                    sets.Any(set =>
                                        set.TemplateExerciseId == exercise.Id &&
                                        (set.LoadStrategy == TrainingLoadStrategy.PercentageWorkingMax ||
                                         set.LoadStrategy == TrainingLoadStrategy.RpeBasedEpley ||
                                         set.LoadStrategy == TrainingLoadStrategy.RpeChart))))))),
                BlockRunsOrComes = dbContext.TrainingMesocycles.Any(block =>
                    block.ClientProfileId == profile.Id &&
                    block.EndDateExclusive > today &&
                    block.Status != MesocycleStatus.Cancelled &&
                    block.Status != MesocycleStatus.Completed),
                FollowId = live.Select(follow => (Guid?)follow.Id).FirstOrDefault(),
                FollowListingId = live.Select(follow => (Guid?)follow.ListingId).FirstOrDefault(),
                FollowName = live
                    .Select(follow => versions
                        .Where(version => version.Id == follow.TemplateVersionId)
                        .Select(version => version.NameSnapshot)
                        .FirstOrDefault())
                    .FirstOrDefault(),
                UnfinishedFollow = live.Any(follow =>
                    !weeks.Any(week =>
                        week.TemplateVersionId == follow.TemplateVersionId &&
                        sessions.Any(session => session.TemplateWeekId == week.Id)) ||
                    weeks.Any(week =>
                        week.TemplateVersionId == follow.TemplateVersionId &&
                        sessions.Any(session =>
                            session.TemplateWeekId == week.Id &&
                            !workouts.Any(workout =>
                                workout.StarterFollowId == follow.Id &&
                                workout.SourceTemplateSessionId == session.Id &&
                                workout.Status == WorkoutExecutionStatus.Completed)))),
                FinishedWorkout = workouts.Any(workout =>
                    workout.ClientProfileId == profile.Id && workout.Status == WorkoutExecutionStatus.Completed),
            })
            .TagWith(Tag)
            .SingleAsync(cancellationToken);
        return new FirstRunStanding(
            row.StarterOffered,
            row.BlockRunsOrComes,
            row.FollowId,
            row.FollowListingId,
            row.FollowName,
            row.UnfinishedFollow,
            row.FinishedWorkout);
    }
}
