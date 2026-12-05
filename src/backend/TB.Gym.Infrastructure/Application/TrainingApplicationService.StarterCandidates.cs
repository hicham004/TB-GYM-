using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The programs <see cref="StarterMatch"/> weighs (TRN-037, the trainee fix plan's CX19a item 5), for the first run's
/// service (CLI-032, CX13a): read through Training's own listing read, so Clients never reaches a Training table.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    internal const string StarterCandidatesTag = "First run: the offered programs StarterMatch weighs";

    /// <summary>
    /// Every offered program trainees can see (its template not archived, a version published) that has both a level and
    /// a place and is not a run's later block, each with its level, place, whether it starts here as the trainee's shelf
    /// sends it, its order, its name as its latest version has it, its listing id and its days a week (week 1's distinct
    /// day offsets). The workspace in scope's alone; nothing outside the house is ever offered.
    /// </summary>
    internal async Task<IReadOnlyList<StarterMatchCandidate>> StarterMatchCandidatesAsync(CancellationToken cancellationToken) =>
        [.. (await FirstRunProgramsAsync(cancellationToken)).Select(program => program.Candidate)];

    /// <summary>
    /// The same programs for the first run (CLI-032, CX13a): each as StarterMatch weighs it, with its latest published
    /// version, whether that version works a weight out from a max, and week 1's sessions in order (by place) with their
    /// day offsets, which StarterWeek places (TRN-039).
    /// </summary>
    internal async Task<IReadOnlyList<FirstRunProgram>> FirstRunProgramsAsync(CancellationToken cancellationToken)
    {
        var listings = await dbContext.HouseProgramListings.AsNoTracking()
            .TagWith(StarterCandidatesTag)
            .Where(item =>
                item.IsOffered &&
                item.Level != null &&
                item.Place != null &&
                (item.RunPosition == null || item.RunPosition <= 1))
            .ToListAsync(cancellationToken);
        if (listings.Count == 0)
        {
            return [];
        }

        var templateIds = listings.Select(item => item.TemplateId).Distinct().ToArray();
        var archived = await dbContext.ProgramTemplates.AsNoTracking()
            .Where(item => templateIds.Contains(item.Id) && item.IsArchived)
            .Select(item => item.Id)
            .ToListAsync(cancellationToken);
        var versions = await LatestPublishedVersionsAsync(templateIds.Except(archived).ToArray(), cancellationToken);
        return listings
            .Where(item => versions.ContainsKey(item.TemplateId))
            .Select(listing =>
            {
                var version = versions[listing.TemplateId];
                var weekOne = version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault() is { } first
                    ? first.Sessions
                        .OrderBy(session => session.Position)
                        .ThenBy(session => session.Id)
                        .Select(session => new FirstRunWeekSession(session.Id, session.Name, session.DayOffset))
                        .ToArray()
                    : [];
                return new FirstRunProgram(
                    new StarterMatchCandidate(
                        listing.Id,
                        version.NameSnapshot,
                        listing.Level,
                        listing.Place,
                        StartsHereNow(listing, version),
                        listing.ShelfOrder,
                        WeekOneDays(version),
                        listing.RunPosition),
                    version.Id,
                    LiftsNeedingMax(version).Any(),
                    weekOne);
            })
            .ToArray();
    }

    /// <summary>
    /// CX11a1's follow of the starter, for the first run's end (CLI-032): the same checks and write, under the trainee's
    /// row lock and in the transaction the caller holds, so the answers, the end and the follow are kept together or not
    /// at all. The refusal in CX11a1's words, or null once the follow stands.
    /// </summary>
    internal async Task<TrainingCommandResult?> FollowStarterUnderCallersLockAsync(
        FollowStarterRequest request,
        CancellationToken cancellationToken) =>
        (await FollowUnderLockAsync(request, cancellationToken)).Refusal;

    /// <summary>A program's days a week: the distinct days its first week's sessions fall on.</summary>
    private static int WeekOneDays(ProgramTemplateVersion version) =>
        version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault() is { } first
            ? first.Sessions.Select(session => session.DayOffset).Distinct().Count()
            : 0;
}

/// <summary>
/// An offered program as the first run reads it (CLI-032): StarterMatch's candidate, its latest published version, whether
/// that version reads maxes, and week 1's sessions in order.
/// </summary>
internal sealed record FirstRunProgram(
    StarterMatchCandidate Candidate,
    Guid TemplateVersionId,
    bool ReadsMaxes,
    IReadOnlyList<FirstRunWeekSession> WeekOne);

/// <summary>A session of week 1: its id in the program, its name and its day in the program's week.</summary>
internal sealed record FirstRunWeekSession(Guid SessionId, string Name, int DayOffset);
