namespace TB.Gym.Modules.Clients;

/// <summary>
/// A self-directed trainee's answers and their first run (CLI-032, the trainee fix plan's CX13a): the routes a current
/// trainee of the house whom Max does not coach reaches on their own profile, and nobody else (404). Infrastructure
/// composes it with Training's <c>StarterMatch</c>, so the Clients module references the SharedKernel alone.
/// </summary>
public interface IFirstRunService
{
    /// <summary>
    /// The answers as they now stand, under the profile's version (409 <c>concurrency_conflict</c> when stale): a kept
    /// answer is changed, never emptied, and a place is taken only while the first run asks it or once kept. It answers
    /// the person's own profile. It never touches a followed starter or a program.
    /// </summary>
    Task<ClientCommandResult> ChangeAnswersAsync(ChangeTraineeAnswersRequest request, CancellationToken cancellationToken);

    /// <summary>The first tap on "I want one", a program at home, kept once; a second changes nothing.</summary>
    Task<ClientCommandResult> AskForHomeProgramAsync(CancellationToken cancellationToken);
}

/// <summary>
/// A trainee's answers as they now stand (CLI-032), with the profile version the screen read. The days a week are one
/// answer sent one of three ways: <paramref name="Days"/>, <paramref name="DaysPerWeek"/> or
/// <paramref name="DaysPerWeekNotSure"/>; the two left out stay null.
/// </summary>
public sealed record ChangeTraineeAnswersRequest(
    TraineeExperience? Experience,
    TraineePlace? Place,
    IReadOnlyList<DayOfWeek>? Days,
    int? DaysPerWeek,
    bool? DaysPerWeekNotSure,
    TraineeGoal? Goal,
    uint Version)
{
    public TraineeAnswersInput ToInput() =>
        new(Experience, Place, Days, DaysPerWeek, DaysPerWeekNotSure, Goal);
}
