namespace TB.Gym.Modules.Messaging;

/// <summary>What a message can answer (MSG-024). A check-in only, for now.</summary>
public enum MessageReplyKind
{
    CheckIn = 1,
}

/// <summary>
/// What a message answers, as the message keeps it: the kind, the thing's id and the day it is known by (a
/// check-in's due day). It is copied onto the message when it is sent, so showing it never reads another module.
/// </summary>
public sealed record MessageReplyTo(MessageReplyKind Kind, Guid Id, DateOnly Date);

/// <summary>
/// What a sender says a new message answers. Only the coach in the conversation may send one, and the server
/// checks it through <see cref="IMessageReplyTargets"/> before anything is written (MSG-024).
/// </summary>
public sealed record MessageReplyToRequest(MessageReplyKind Kind, Guid Id);

/// <summary>
/// The narrow port Messaging asks before a message may name what it answers. Infrastructure implements it over
/// the check-ins and the coach scope, so Messaging still references the shared kernel alone.
/// </summary>
public interface IMessageReplyTargets
{
    /// <summary>
    /// The check-in's due day when it is this client's in the current workspace and
    /// <paramref name="coachUserId"/> coaches the client; otherwise null, whatever the reason.
    /// </summary>
    Task<DateOnly?> CheckInDueDateAsync(
        Guid clientProfileId,
        Guid coachUserId,
        Guid checkInAssignmentId,
        CancellationToken cancellationToken);
}
