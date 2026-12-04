using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>
/// That a self-directed trainee of the house follows TB Gym's starter (TRN-038, the trainee fix plan's CX11a1; D1 as
/// the coachless plan's default 2): an offered program the staff mark Start here, at the version it had when followed,
/// kept for good, as no template edit reaches an assigned program. A follow is no mesocycle and stands on no enrollment:
/// it holds no day a plan pays for and never blocks a program's Start. Its sessions run as coach's workouts (CX11a2).
/// One live follow a trainee (a partial unique index); a live one changes only its first day and its end, an ended one
/// nothing, and none is deleted (a trigger).
/// </summary>
public sealed class StarterFollow : TenantEntity
{
    private StarterFollow()
    {
    }

    private StarterFollow(
        Guid tenantId,
        Guid clientProfileId,
        Guid listingId,
        Guid templateId,
        Guid templateVersionId,
        DateOnly startsOn,
        Guid idempotencyKey)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || listingId == Guid.Empty || templateId == Guid.Empty ||
            templateVersionId == Guid.Empty)
        {
            throw new ArgumentException("A follow names its trainee, the starter's listing, its program and its version.");
        }

        if (idempotencyKey == Guid.Empty)
        {
            throw new ArgumentException("A follow needs a non-empty idempotency key.", nameof(idempotencyKey));
        }

        ClientProfileId = clientProfileId;
        ListingId = listingId;
        TemplateId = templateId;
        TemplateVersionId = templateVersionId;
        StartsOn = startsOn;
        IdempotencyKey = idempotencyKey;
    }

    public Guid ClientProfileId { get; private set; }

    public Guid ListingId { get; private set; }

    public Guid TemplateId { get; private set; }

    /// <summary>The latest published version when followed; a later version reaches only the next follow.</summary>
    public Guid TemplateVersionId { get; private set; }

    /// <summary>The house's day the trainee starts on, from today to six days on (<see cref="StarterFollowRule"/>).</summary>
    public DateOnly StartsOn { get; private set; }

    public DateTimeOffset? EndedAtUtc { get; private set; }

    public StarterFollowEndReason? EndReason { get; private set; }

    /// <summary>Bound to the trainee, the listing, the version and the day: a retry answers the first follow.</summary>
    public Guid IdempotencyKey { get; private set; }

    /// <summary>Moves with every change, so the follow's version moves with it.</summary>
    public int MutationSequence { get; private set; }

    public bool IsLive => EndedAtUtc is null;

    /// <summary>
    /// A follow of the starter from <paramref name="startsOn"/>, which must fall from <paramref name="today"/> (the
    /// house's day) to six days on.
    /// </summary>
    public static StarterFollow Follow(
        Guid tenantId,
        Guid clientProfileId,
        Guid listingId,
        Guid templateId,
        Guid templateVersionId,
        DateOnly startsOn,
        DateOnly today,
        Guid idempotencyKey)
    {
        if (!StarterFollowRule.InWindow(startsOn, today))
        {
            throw new ArgumentOutOfRangeException(nameof(startsOn), startsOn, StarterFollowRule.DayRefusal(today));
        }

        return new StarterFollow(
            tenantId,
            clientProfileId,
            listingId,
            templateId,
            templateVersionId,
            startsOn,
            idempotencyKey);
    }

    /// <summary>The trainee stops following; false when it had ended already, and nothing changes.</summary>
    public bool Stop(DateTimeOffset now) => End(now, StarterFollowEndReason.Stopped);

    /// <summary>A new follow of the starter ends this one, every session of it done (CX11a2); false when it had ended.</summary>
    public bool EndFollowedAgain(DateTimeOffset now) => End(now, StarterFollowEndReason.FollowedAgain);

    private bool End(DateTimeOffset now, StarterFollowEndReason reason)
    {
        if (!IsLive)
        {
            return false;
        }

        EndedAtUtc = now;
        EndReason = reason;
        MutationSequence = checked(MutationSequence + 1);
        return true;
    }
}

/// <summary>Why a follow of the starter ended. Stored by name.</summary>
public enum StarterFollowEndReason
{
    /// <summary>The trainee stopped it.</summary>
    Stopped = 1,

    /// <summary>A new follow of the starter took its place once every session was done (CX11a2).</summary>
    FollowedAgain = 2,
}

/// <summary>The rules and words of following TB Gym's starter (TRN-038).</summary>
public static class StarterFollowRule
{
    /// <summary>How many days after the house's today a follow may start: today and the six days after it.</summary>
    public const int MaximumDaysAhead = 6;

    /// <summary>Start's refusal of a program marked Start here: it is followed from its card, never started.</summary>
    public const string StarterCode = "house_program_starter";

    public const string StarterMessage = "TB Gym's starter is free: start it from its card, no plan needed.";

    public const string NotOfferedCode = "starter_not_offered";

    public const string NotOfferedMessage = "TB Gym's starter isn't offered now. Pick a program from the list.";

    public const string FollowedCode = "starter_followed";

    /// <summary>Whether <paramref name="startsOn"/> falls from <paramref name="today"/> to six days on.</summary>
    public static bool InWindow(DateOnly startsOn, DateOnly today) =>
        startsOn >= today && startsOn <= LastStartDay(today);

    /// <summary>The last day a follow may start on: six days after <paramref name="today"/>.</summary>
    public static DateOnly LastStartDay(DateOnly today) => today.AddDays(MaximumDaysAhead);

    public static string DayRefusal(DateOnly today) =>
        $"Pick a day from today to {HouseProgramRules.Day(LastStartDay(today))}.";

    public static string FollowedMessage(string programName) =>
        $"You've started {programName} already. Carry on with it, or stop it to start again from week 1.";
}
