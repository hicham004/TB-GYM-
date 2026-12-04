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
    internal async Task<IReadOnlyList<StarterMatchCandidate>> StarterMatchCandidatesAsync(CancellationToken cancellationToken)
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
                return new StarterMatchCandidate(
                    listing.Id,
                    version.NameSnapshot,
                    listing.Level,
                    listing.Place,
                    StartsHereNow(listing, version),
                    listing.ShelfOrder,
                    WeekOneDays(version),
                    listing.RunPosition);
            })
            .ToArray();
    }

    /// <summary>A program's days a week: the distinct days its first week's sessions fall on.</summary>
    private static int WeekOneDays(ProgramTemplateVersion version) =>
        version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault() is { } first
            ? first.Sessions.Select(session => session.DayOffset).Distinct().Count()
            : 0;
}
