using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A trainee's weekly calendar file (NOT-037, the trainee fix plan's CX29a): Clients' <see cref="TrainingCalendarFile"/>
/// 1.0 over the weekdays the profile keeps (CLI-032), the time the address carries (the lead's call L408) and the house's
/// zone and today (<see cref="WorkspaceCalendarReader"/>). The same trainee as the answers' routes reaches it: a current
/// trainee of the house whom Max does not coach; anyone else reads 404. No feature check, since the file is the trainee's
/// own days, not coaching content. It writes nothing, keeps nothing and logs nothing.
/// </summary>
internal sealed class TrainingCalendarService(
    GymDbContext dbContext,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext,
    HouseTierReader houseTiers)
    : ITrainingCalendarService
{
    public async Task<TrainingCalendarResult> GetOwnAsync(string? at, CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return new TrainingCalendarResult(TrainingCalendarStatus.NotFound);
        }

        // A self-directed profile exists only in the house (a trigger), so a coach's client, a client the house invited
        // and a released trainee with no current profile read nothing further.
        var profile = await dbContext.ClientProfiles.AsNoTracking()
            .CurrentFor(userId)
            .Select(item => new { item.Id, item.IsSelfDirected, item.TrainingDays })
            .SingleOrDefaultAsync(cancellationToken);
        if (profile is not { IsSelfDirected: true })
        {
            return new TrainingCalendarResult(TrainingCalendarStatus.NotFound);
        }

        var (tier, _) = await houseTiers.TraineeTierTodayAsync(profile.Id, isSelfDirected: true, cancellationToken);
        if (HouseTierRule.CoachesTheTrainee(tier))
        {
            return new TrainingCalendarResult(TrainingCalendarStatus.NotFound);
        }

        if (!TrainingCalendarFile.TryReadTime(at, out var time))
        {
            return new TrainingCalendarResult(TrainingCalendarStatus.InvalidTime);
        }

        var days = TraineeAnswersRule.FromBits(profile.TrainingDays);
        if (days.Count == 0)
        {
            return new TrainingCalendarResult(TrainingCalendarStatus.DaysNeeded);
        }

        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
        return new TrainingCalendarResult(
            TrainingCalendarStatus.Success,
            TrainingCalendarFile.Write(new TrainingCalendarInput(
                days,
                time,
                TrainingCalendarFile.FirstDay(days, calendar.Today),
                calendar.TimeZoneId,
                profile.Id,
                clock.UtcNow)));
    }
}
