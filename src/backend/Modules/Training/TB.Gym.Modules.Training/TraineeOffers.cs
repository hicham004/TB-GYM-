using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>The three offers TB Gym makes from a trainee's log (TRN-047, the trainee fix plan's CX21a). Stored by name.</summary>
public enum TraineeOfferKind
{
    /// <summary>Pro is on and no program holds days: choose one. Its subject is the Pro plan (the enrollment).</summary>
    ProOn = 1,

    /// <summary>The starter's last week, or the starter finished: the program after it. Its subject is that listing.</summary>
    AfterStarter = 2,

    /// <summary>A lift has stopped moving (<see cref="LiftStall"/>): a program can help. Its subject is the exercise.</summary>
    Stall = 3,
}

/// <summary>Where a trainee stands for the offers: on Free, on Pro, or neither (Max, blocked, or on no tier).</summary>
public enum TraineeOfferStanding
{
    None = 0,
    Free = 1,
    Pro = 2,
}

/// <summary>Where the trainee's followed starter stands on the house's day, for the offer after it (the lead's call L253).</summary>
public enum TraineeStarterStanding
{
    /// <summary>No live follow, or one whose version holds no session.</summary>
    None = 0,

    /// <summary>A live follow not finished and not yet in its last week with a session done.</summary>
    Following = 1,

    /// <summary>A live follow not finished whose program week is its last, with at least one session done.</summary>
    LastWeek = 2,

    /// <summary>Every session done, the last one on the house's day.</summary>
    FinishedToday = 3,

    /// <summary>Every session done, the last one on an earlier day; the follow still stands.</summary>
    Finished = 4,
}

/// <summary>An answer kept, as the rule reads it: its kind, its subject and the house's day it was given.</summary>
public sealed record TraineeOfferAnswerFact(TraineeOfferKind Kind, Guid SubjectId, DateOnly AnsweredOn);

/// <summary>What <see cref="TraineeOfferRule.Next"/> reads, as plain values.</summary>
/// <param name="Today">The house's day.</param>
/// <param name="ProPlanId">The trainee's Pro plan that grants Training today; null with none.</param>
/// <param name="ProgramHoldsDays">A program holds days (TRN-011, TRN-013): running, to come, or finished keeping its days.</param>
/// <param name="ListingAfterStarter">The program after the starter (<see cref="HouseProgramRules.AfterStarter"/>); null with none.</param>
/// <param name="ShelfHoldsProgram">The shelf holds a program that does not start here.</param>
public sealed record TraineeOfferFacts(
    DateOnly Today,
    TraineeOfferStanding Standing,
    Guid? ProPlanId,
    bool ProgramHoldsDays,
    TraineeStarterStanding Starter,
    Guid? ListingAfterStarter,
    bool ShelfHoldsProgram,
    IReadOnlyCollection<TraineeOfferAnswerFact> Answers);

/// <summary>
/// The offer that stands: its kind and its subject. A <see cref="TraineeOfferKind.Stall"/> has no subject yet: the stall
/// is to be read (<see cref="LiftStall"/>), and offers nothing when it finds none.
/// </summary>
public sealed record TraineeOfferNext(TraineeOfferKind Kind, Guid? SubjectId);

/// <summary>
/// `TraineeOffers` 1.0 (TRN-047, the trainee fix plan's CX21a, the lead's calls L252 to L255): which one offer, at most,
/// TB Gym makes from a trainee's log, in this order. On Pro: Pro is on while no program holds days and no answer names
/// that plan, and nothing else. On Free: nothing for <see cref="QuietDays"/> house days after an answer to the starter's
/// offer or a stall, nor on the day the starter was finished; else the program after the starter while the starter is in
/// its last week or finished and no answer names that program; else nothing while a followed starter is unfinished; else,
/// while the shelf holds a program that does not start here, a stall is to be read. Neither standing (Max, a blocked
/// trainee, no tier) is offered anything. An offer is a card on Today, never a notice or an email.
/// </summary>
public static class TraineeOfferRule
{
    public const string Key = "TraineeOffers";

    public const string Version = "1.0";

    /// <summary>
    /// After "Not interested" to the starter's offer or to a stall, how many house days (the answer's and the 27 after it)
    /// neither of those two is offered, whatever the lift (the lead's call L255).
    /// </summary>
    public const int QuietDays = 28;

    public static TraineeOfferNext? Next(TraineeOfferFacts facts)
    {
        ArgumentNullException.ThrowIfNull(facts);
        var answers = facts.Answers;
        switch (facts.Standing)
        {
            case TraineeOfferStanding.Pro:
                return facts.ProPlanId is { } plan && !facts.ProgramHoldsDays && !Answered(answers, TraineeOfferKind.ProOn, plan)
                    ? new TraineeOfferNext(TraineeOfferKind.ProOn, plan)
                    : null;
            case TraineeOfferStanding.Free:
                if (IsQuiet(answers, facts.Today) || facts.Starter == TraineeStarterStanding.FinishedToday)
                {
                    return null;
                }

                if ((facts.Starter is TraineeStarterStanding.LastWeek or TraineeStarterStanding.Finished) &&
                    facts.ListingAfterStarter is { } listing &&
                    !Answered(answers, TraineeOfferKind.AfterStarter, listing))
                {
                    return new TraineeOfferNext(TraineeOfferKind.AfterStarter, listing);
                }

                if (facts.Starter is TraineeStarterStanding.Following or TraineeStarterStanding.LastWeek)
                {
                    return null;
                }

                return facts.ShelfHoldsProgram ? new TraineeOfferNext(TraineeOfferKind.Stall, null) : null;
            default:
                return null;
        }
    }

    /// <summary>
    /// Whether Free's two offers keep away on <paramref name="today"/>: an answer to the starter's offer or to a stall is
    /// younger than <see cref="QuietDays"/> house days. A read needs nothing more on Free then.
    /// </summary>
    public static bool IsQuiet(IEnumerable<TraineeOfferAnswerFact> answers, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(answers);
        return answers.Any(answer =>
            (answer.Kind is TraineeOfferKind.AfterStarter or TraineeOfferKind.Stall) &&
            today.DayNumber - answer.AnsweredOn.DayNumber < QuietDays);
    }

    /// <summary>
    /// Whether <see cref="Next"/> on Free can use the shelf with the starter standing so: not while a starter is followed
    /// and short of its last week, nor on the day it was finished, when nothing on Free is offered.
    /// </summary>
    public static bool ReadsShelf(TraineeStarterStanding starter) =>
        starter is not (TraineeStarterStanding.Following or TraineeStarterStanding.FinishedToday);

    /// <summary>
    /// The followed starter's standing on <paramref name="today"/> from `StarterWeek` 2.0's reading (null with no live
    /// follow, or one whose version holds no session).
    /// </summary>
    public static TraineeStarterStanding StarterStanding(StarterWeekReading? reading, DateOnly today)
    {
        if (reading is null || reading.SessionCount == 0)
        {
            return TraineeStarterStanding.None;
        }

        if (reading.Finished)
        {
            return reading.FinishedOn == today ? TraineeStarterStanding.FinishedToday : TraineeStarterStanding.Finished;
        }

        return reading.ProgramWeek == reading.WeekCount && reading.DoneCount >= 1
            ? TraineeStarterStanding.LastWeek
            : TraineeStarterStanding.Following;
    }

    /// <summary>The kind a route names, one of the three names read ignoring case; null for anything else, a number too.</summary>
    public static TraineeOfferKind? KindOf(string? name) =>
        Enum.GetValues<TraineeOfferKind>()
            .Cast<TraineeOfferKind?>()
            .FirstOrDefault(kind => string.Equals(kind.ToString(), name?.Trim(), StringComparison.OrdinalIgnoreCase));

    private static bool Answered(IEnumerable<TraineeOfferAnswerFact> answers, TraineeOfferKind kind, Guid subjectId) =>
        answers.Any(answer => answer.Kind == kind && answer.SubjectId == subjectId);
}

/// <summary>
/// "Not interested" (TRN-049, the trainee fix plan's CX21a, the lead's calls L255 and L256): a trainee's answer to one of
/// TB Gym's offers, kept as a kind, a subject and the house's day, nothing else: no words, no reason, no amount.
/// Append-only and the house's alone (triggers); the same answer on the same day is one row (a unique index).
/// </summary>
public sealed class TraineeOfferAnswer : TenantEntity
{
    private TraineeOfferAnswer()
    {
    }

    private TraineeOfferAnswer(
        Guid tenantId,
        Guid clientProfileId,
        TraineeOfferKind kind,
        Guid subjectId,
        DateOnly answeredOn)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || subjectId == Guid.Empty)
        {
            throw new ArgumentException("An answer names its trainee and what it answers.");
        }

        if (!Enum.IsDefined(kind))
        {
            throw new ArgumentOutOfRangeException(nameof(kind), kind, "An answer is to one of TB Gym's three offers.");
        }

        ClientProfileId = clientProfileId;
        Kind = kind;
        SubjectId = subjectId;
        AnsweredOn = answeredOn;
    }

    public Guid ClientProfileId { get; private set; }

    public TraineeOfferKind Kind { get; private set; }

    /// <summary>The Pro plan's enrollment, the program's listing, or the exercise: a plain id.</summary>
    public Guid SubjectId { get; private set; }

    /// <summary>The house's day it was given.</summary>
    public DateOnly AnsweredOn { get; private set; }

    public static TraineeOfferAnswer Record(
        Guid tenantId,
        Guid clientProfileId,
        TraineeOfferKind kind,
        Guid subjectId,
        DateOnly answeredOn) =>
        new(tenantId, clientProfileId, kind, subjectId, answeredOn);
}
