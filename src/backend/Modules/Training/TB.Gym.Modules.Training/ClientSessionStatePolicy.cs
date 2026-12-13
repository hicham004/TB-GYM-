namespace TB.Gym.Modules.Training;

/// <summary>Where a client stands with one programmed session, as their Training page shows it.</summary>
public enum ClientSessionState
{
    Completed = 1,
    InProgress = 2,
    Missed = 3,
    Today = 4,
    Upcoming = 5,
}

/// <summary>
/// Session state v2 (TRN-020): the workout decides first, so a completed or started session keeps
/// that state on any day. Only a session never started is judged by its date against the
/// workspace's today: before it is missed, on it is today, after it is still to come. Since v2 (audit
/// A9, CLIENT-12) a client may start a missed session while its program runs ("Do it now"): it is then
/// in progress and completed like any other, never missed, and done late when its workout was started
/// on a workspace day after the session's own.
/// </summary>
public static class ClientSessionStatePolicy
{
    public const string Key = "WorkoutThenScheduledDate";
    public const int Version = 2;

    public static ClientSessionState Evaluate(
        DateOnly scheduledDate,
        DateOnly today,
        WorkoutExecutionStatus? workout) =>
        workout switch
        {
            WorkoutExecutionStatus.Completed => ClientSessionState.Completed,
            WorkoutExecutionStatus.InProgress => ClientSessionState.InProgress,
            _ when scheduledDate < today => ClientSessionState.Missed,
            _ when scheduledDate == today => ClientSessionState.Today,
            _ => ClientSessionState.Upcoming,
        };

    /// <summary>
    /// The state a coach's timeline shows (R3.4a, TRN-022): the client's own state wherever the client
    /// could train the session. One never started in a week the coach has not shared, or closed to the
    /// client (a cancelled block, or since CX47a a plan-closed block's session from today on, TRN-053),
    /// has none, because the client could not train it: it is neither missed nor still to come. A
    /// workout always decides first, as for the client.
    /// </summary>
    /// <param name="closed">The client cannot train it: its block is cancelled, or its plan closed it.</param>
    public static ClientSessionState? EvaluateForCoach(
        DateOnly scheduledDate,
        DateOnly today,
        WorkoutExecutionStatus? workout,
        bool weekIsShared,
        bool closed) =>
        workout is null && (!weekIsShared || closed)
            ? null
            : Evaluate(scheduledDate, today, workout);

    /// <summary>The day a workout was started, in the program's own (snapshotted) time zone (`WorkoutDay` v1).</summary>
    public static DateOnly StartedOn(DateTimeOffset startedAtUtc, string timeZoneId) =>
        WorkoutDayRule.Of(startedAtUtc, timeZoneId);

    /// <summary>
    /// Done late (v2): the session's workout was started on a day after the session's own. A workout
    /// started on its day and finished after midnight is not late.
    /// </summary>
    public static bool IsLate(DateOnly scheduledDate, DateOnly? startedOn) =>
        startedOn is { } started && started > scheduledDate;
}
