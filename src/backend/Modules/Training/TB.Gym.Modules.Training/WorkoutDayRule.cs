namespace TB.Gym.Modules.Training;

/// <summary>
/// The day a workout was done (`WorkoutDay` v1, trainee fix plan T8, TRN-035): the calendar day of the instant it was
/// started, in the program's snapshotted time zone, or the house's for a workout of one's own. A workout started before
/// midnight and finished after it stays on the day it started. It is stored at the start as
/// <see cref="WorkoutExecution.StartedOn"/> and never changes; history, records, the coach's exercise history and last
/// time read it, while the week, Progress and the coach's adherence keep a session on its planned day.
/// </summary>
public static class WorkoutDayRule
{
    public const string Key = "WorkoutDay";
    public const int Version = 1;

    public static DateOnly Of(DateTimeOffset startedAtUtc, string timeZoneId) =>
        DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTime(startedAtUtc, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId)).DateTime);
}
