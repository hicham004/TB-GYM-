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

    /// <summary>
    /// The first run's read (CLI-032, CX13a item 4): whether it is due or may run again, the starter followed, whether
    /// the place is asked, the house's today and week, the day a starter followed now would start on, the free starter at
    /// the place kept, StarterMatch's pick for each answer and the answers kept. Null for anyone but a current trainee of
    /// the house whom Max does not coach.
    /// </summary>
    Task<FirstRunView?> GetFirstRunAsync(CancellationToken cancellationToken);

    /// <summary>
    /// The reveal's read (CX13a item 5), which writes nothing: StarterMatch's pick for whole answers with its fits, the free
    /// starter beside a pick that needs Pro, and the week placed by StarterWeek from the start day.
    /// </summary>
    Task<FirstRunCommandResult> PreviewAsync(FirstRunPreviewRequest request, CancellationToken cancellationToken);

    /// <summary>
    /// Ending a run of the questions (CX13a item 7), in one transaction under the profile's row lock: the key read first,
    /// then the version, the answers, and with a starter its follow on the start day; the first run's end set once.
    /// It answers the person's own profile.
    /// </summary>
    Task<FirstRunCommandResult> EndAsync(EndFirstRunRequest request, CancellationToken cancellationToken);
}

/// <summary>
/// The answers of a run of the questions (CLI-032): whole, as the first run asks them. How long they have trained, where
/// (only while the place is asked or once kept), the weekdays they chose (two or more) and what they train for.
/// </summary>
public sealed record FirstRunAnswers(
    TraineeExperience? Experience,
    TraineePlace? Place,
    IReadOnlyList<DayOfWeek>? Days,
    TraineeGoal? Goal);

/// <summary>
/// The reveal's read (CLI-032): whole answers, and optionally the program whose week to place (StarterMatch's pick by
/// default, or the free starter beside a pick that needs Pro) and the start day asked (today alone, or the day offered).
/// Sent in a body, so the answers stay out of addresses and access logs.
/// </summary>
public sealed record FirstRunPreviewRequest(
    TraineeExperience? Experience,
    TraineePlace? Place,
    IReadOnlyList<DayOfWeek>? Days,
    TraineeGoal? Goal,
    Guid? ListingId = null,
    DateOnly? StartsOn = null);

/// <summary>
/// The end of a run of the questions (CLI-032) under the profile's <paramref name="Version"/> and an
/// <paramref name="IdempotencyKey"/> bound to the payload: with the answers and a starter (followed on
/// <paramref name="StartsOn"/>, the day offered when none is sent), with the answers alone, or with neither.
/// </summary>
public sealed record EndFirstRunRequest(
    FirstRunAnswers? Answers,
    Guid? StarterListingId,
    DateOnly? StartsOn,
    uint Version,
    Guid IdempotencyKey);

/// <summary>
/// One offered program as the first run names it: its listing and name, whether it is a free starter (it starts here),
/// whether its weights are worked out from best lifts (it reads maxes) and its sessions a week (week 1's).
/// </summary>
public sealed record FirstRunProgramView(
    Guid ListingId,
    string Name,
    bool StartsHere,
    bool ReadsMaxes,
    int SessionsAWeek);

/// <summary>
/// StarterMatch's pick for one experience and, while the place is asked, one place (<paramref name="Place"/> null when
/// it is not); the free starter at that place stands in where the rule picks nothing.
/// </summary>
public sealed record FirstRunMatchView(
    TraineeExperience Experience,
    TraineePlace? Place,
    FirstRunProgramView? Program);

/// <summary>The starter the trainee follows now: the follow, its listing and the program's name.</summary>
public sealed record FirstRunFollowingView(Guid FollowId, Guid ListingId, string Name);

/// <summary>
/// The first run as its screens read it (CLI-032, CX13a item 4). <paramref name="Rule"/> and
/// <paramref name="RuleVersion"/> are StarterMatch's; <paramref name="Version"/> is the profile's, which an end sends.
/// </summary>
/// <param name="Due">Whether the first run is due: a trainee on a tier, whose first run has not ended, while a start-here
/// program is offered, with no program block running or to come, no unfinished starter followed and no finished
/// workout.</param>
/// <param name="MayRun">As due, but the first run may have ended and workouts may be finished.</param>
/// <param name="AskPlace">Whether the place is asked: a start-here program at home is offered.</param>
/// <param name="WeekStartsOn">The first day of the house's week.</param>
/// <param name="StartsOn">The day a starter followed now would start on, from the days kept; null with none kept.</param>
/// <param name="FreeStarter">The free starter at the place kept, a gym's with none kept; null with none offered.</param>
public sealed record FirstRunView(
    bool Due,
    bool MayRun,
    bool Ended,
    FirstRunFollowingView? Following,
    bool AskPlace,
    DateOnly Today,
    DayOfWeek WeekStartsOn,
    DateOnly? StartsOn,
    FirstRunProgramView? FreeStarter,
    IReadOnlyList<FirstRunMatchView> Matches,
    string Rule,
    string RuleVersion,
    uint Version,
    TraineeAnswersView Answers);

/// <summary>Whether the program picked is at the person's level, or the level below for want of one (StarterMatch's).</summary>
public enum FirstRunLevelFit
{
    Matched = 1,
    Below = 2,
}

/// <summary>Whether the program picked is at the person's place, at the other for want of one, or no place was given.</summary>
public enum FirstRunPlaceFit
{
    Matched = 1,
    NotOffered = 2,
    NotAsked = 3,
}

/// <summary>The person's days a week against the picked program's.</summary>
public enum FirstRunDaysFit
{
    Fewer = 1,
    Same = 2,
    More = 3,
    NotGiven = 4,
}

/// <summary>
/// The reveal (CLI-032, CX13a item 5): StarterMatch's pick with its fits, the free starter beside a pick that needs Pro
/// (null otherwise), the rule and its version, and the week of the pick or of the listing asked; null fields where no
/// program is offered.
/// </summary>
public sealed record FirstRunPreviewView(
    FirstRunProgramView? Pick,
    FirstRunLevelFit? LevelFit,
    FirstRunPlaceFit? PlaceFit,
    FirstRunDaysFit? DaysFit,
    FirstRunProgramView? FreeStarter,
    string Rule,
    string RuleVersion,
    FirstRunWeekView? Week);

/// <summary>
/// A program's first week placed by StarterWeek (TRN-039) from <paramref name="StartsOn"/>: whether "Start today instead"
/// applies (the day offered is not today) and week 1's sessions in order.
/// </summary>
public sealed record FirstRunWeekView(
    Guid ListingId,
    DateOnly StartsOn,
    bool StartTodayApplies,
    IReadOnlyList<FirstRunSessionView> Sessions,
    string Placing,
    string PlacingVersion);

/// <summary>A session of week 1: its letter (A, B…), its id in the program, its name and the house day it lands on.</summary>
public sealed record FirstRunSessionView(string Letter, Guid SessionId, string Name, DateOnly Date);

public enum FirstRunCommandStatus
{
    Success = 1,
    NotFound = 2,
    Forbidden = 3,
    Invalid = 4,
    Conflict = 5,
}

/// <summary>A first-run route's answer: the self profile or the reveal, or a refusal with its field or its code.</summary>
public sealed record FirstRunCommandResult(
    FirstRunCommandStatus Status,
    ClientSelfProfile? SelfProfile = null,
    FirstRunPreviewView? Preview = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? Code = null,
    string? Message = null);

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
