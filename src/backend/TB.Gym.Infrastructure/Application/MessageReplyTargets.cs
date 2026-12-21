using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Messaging;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Messaging's port onto the check-ins (MSG-024): whether a reply may name a check-in, and the due day the message
/// keeps. A check-in's answers are the client's private side, so only the client's own coach may name one (ADR 0026,
/// C8); the tenant query filter keeps another workspace's check-in out.
/// </summary>
internal sealed class MessageReplyTargets(GymDbContext dbContext, CoachClientScope coachClientScope)
    : IMessageReplyTargets
{
    public async Task<DateOnly?> CheckInDueDateAsync(
        Guid clientProfileId,
        Guid coachUserId,
        Guid checkInAssignmentId,
        CancellationToken cancellationToken)
    {
        if (!await coachClientScope.MayCoachAsync(coachUserId, clientProfileId, cancellationToken))
        {
            return null;
        }

        return await dbContext.CheckInAssignments
            .AsNoTracking()
            .Where(assignment =>
                assignment.Id == checkInAssignmentId &&
                assignment.ClientProfileId == clientProfileId)
            .Select(assignment => (DateOnly?)assignment.DueDate)
            .SingleOrDefaultAsync(cancellationToken);
    }
}
