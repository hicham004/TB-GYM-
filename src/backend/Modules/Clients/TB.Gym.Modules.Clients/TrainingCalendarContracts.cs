namespace TB.Gym.Modules.Clients;

/// <summary>
/// A trainee's weekly calendar file (NOT-037, the trainee fix plan's CX29a): made from the weekdays their profile keeps
/// and the time the address carries, in the house's zone. Only a current trainee of the house whom Max does not coach
/// reaches it, as the answers' routes; it writes nothing and keeps nothing. Infrastructure composes it with the house's
/// calendar and tier reads, so the Clients module references the SharedKernel alone.
/// </summary>
public interface ITrainingCalendarService
{
    /// <summary>
    /// The file for <paramref name="at"/>, the time picked as <c>HH:mm</c>. Refused, in this order: not found for anyone
    /// but a current trainee of the house whom Max does not coach; invalid on a time missing or not <c>HH:mm</c>; days
    /// needed while the profile keeps no weekday.
    /// </summary>
    Task<TrainingCalendarResult> GetOwnAsync(string? at, CancellationToken cancellationToken);
}

public enum TrainingCalendarStatus
{
    Success = 1,
    NotFound = 2,
    InvalidTime = 3,
    DaysNeeded = 4,
}

/// <summary>A calendar file's answer: the file's text on success, else why it was refused.</summary>
public sealed record TrainingCalendarResult(TrainingCalendarStatus Status, string? File = null);
