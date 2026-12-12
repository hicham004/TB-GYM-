using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A program's page (TRN-043, the trainee fix plan's CX20a5; the coachless plan's 3.5 and brief 5.8): one read by listing
/// for a current self-directed trainee of the house, holding the shelf's own item for that program and nothing that can
/// differ from it, week 1 in full with each move as the page before a session reads it, one true word on the later weeks
/// (<see cref="HouseProgramLaterWeeks"/> 1.0) and Day A's try. Nothing is written. Coaches' spaces never reach it: outside
/// the house it answers 404, as the shelf does.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of a program's page's read of its listing.</summary>
    internal const string HouseProgramPageTag = "House programs: a program's page, its listing";

    /// <summary>The tag of a program's page's read of the caller's try of Day A.</summary>
    internal const string HouseProgramTryTag = "House programs: a program's page, the try of Day A";

    public async Task<HouseProgramPageView?> GetMyHouseProgramAsync(Guid listingId, CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return null;
        }

        // The lead's call L173: a listing the shelf leaves out (withdrawn, its program archived or never published, of
        // another space or of nothing) answers 404, whoever ran it before.
        var (shown, versions) = await ShownListingsAsync(listingId, cancellationToken);
        if (shown.Length == 0)
        {
            return null;
        }

        var (client, today) = trainee.Value;
        var listing = shown[0];
        var version = versions[listing.TemplateId];
        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            // The lead's call L170: the reason alone, as the page before a session says it.
            return new HouseProgramPageView(
                false, access.Reason.ToString(), null, null, null, null, null, null, null, [], null, null, null, null);
        }

        // The shelf's own facts, read by the shelf's own code for this one program (TRN-034).
        var pass = await HouseProgramPlans.GrantingPassAsync(dbContext, client.Id, today, cancellationToken);
        var facts = await TraineeFactsAsync(client.Id, today, LiftsNeedingMax(version).ToArray(), cancellationToken);
        var kinds = await EquipmentKindsAsync([version], cancellationToken);
        var shortest = await HouseProgramPlans.ShortestOnSaleAsync(dbContext, cancellationToken);
        var weekStartsOn = (await CalendarAsync(cancellationToken)).WeekStartsOn;
        var lastRuns = await ShelfLastRunsAsync(client.Id, today, cancellationToken);
        var program = ShelfItem(
            listing,
            version,
            new ShelfFacts(true, pass, facts, kinds, shortest, today, OwnDaysOf(client), weekStartsOn, lastRuns));
        var standing = await ShelfStandingAsync(pass, facts, today, cancellationToken);

        // Week 1 of the version on offer now, by place, every move as the page before a session reads it, set-based.
        var weekOne = WeekOneSessions(version);
        var moves = await HouseSessionMovesAsync(
            client.Id,
            today,
            [.. weekOne.SelectMany(session => session.Exercises)],
            cancellationToken);

        // A start-here program is followed and never tried (TRN-038), by the stored mark as the try's path reads it.
        var tryDay = listing.StartsHere ? null : await TryDayAsync(client.Id, listing.TemplateId, weekOne, cancellationToken);
        return new HouseProgramPageView(
            true,
            access.Reason.ToString(),
            today,
            weekStartsOn,
            standing.Pass,
            standing.Running,
            standing.Finished,
            shortest?.OfferId,
            program,
            [
                .. weekOne.Select(session => new HouseProgramPageSessionView(
                    session.Id,
                    session.Name,
                    session.CoachNotes,
                    session.DayOffset,
                    [.. session.Exercises.OrderBy(item => item.Position).ThenBy(item => item.Id).Select(moves)])),
            ],
            HouseProgramLaterWeeks.Of(version),
            SessionGuide.Key,
            SessionGuide.Version,
            tryDay);
    }

    /// <summary>Week 1's sessions by place, as the sample week reads them (none for a week with no session).</summary>
    private static ProgramTemplateSession[] WeekOneSessions(ProgramTemplateVersion version) =>
        version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault() is { } first
            ? [.. first.Sessions.OrderBy(session => session.Position).ThenBy(session => session.Id)]
            : [];

    /// <summary>
    /// Day A and the caller's try of it (the lead's call L172): week 1's first session, the one a try starts from; the
    /// house day the earliest try of this program was started, whatever became of it, from the rows the try's once-check
    /// counts (by the program, not its version, on the current profile, L54); and the try's workout while it runs or is
    /// finished, by the page before a session's own helper. Two tagged queries; none for a week 1 with no session.
    /// </summary>
    private async Task<HouseProgramTryView?> TryDayAsync(
        Guid clientProfileId,
        Guid templateId,
        ProgramTemplateSession[] weekOne,
        CancellationToken cancellationToken)
    {
        if (weekOne.Length == 0)
        {
            return null;
        }

        var dayA = weekOne[0];
        var tries = TryWorkouts(clientProfileId, templateId).TagWith(HouseProgramTryTag);
        var triedOn = await tries
            .OrderBy(item => item.StartedAtUtc)
            .ThenBy(item => item.Id)
            .Select(item => (DateOnly?)item.StartedOn)
            .FirstOrDefaultAsync(cancellationToken);
        return new HouseProgramTryView(dayA.Id, dayA.Name, triedOn, await HeldWorkoutAsync(tries, cancellationToken));
    }
}
