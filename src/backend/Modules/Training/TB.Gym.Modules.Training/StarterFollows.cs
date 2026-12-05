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

    /// <summary>
    /// The first day moved to <paramref name="startsOn"/>, from <paramref name="today"/> to six days on, as at the follow
    /// (CX11a3); false when it is that day already, and nothing changes. Only before a session is begun, which the service
    /// asks, since the workouts are not the follow's.
    /// </summary>
    public bool MoveStart(DateOnly startsOn, DateOnly today)
    {
        EnsureLive();
        if (startsOn == StartsOn)
        {
            return false;
        }

        if (!StarterFollowRule.InWindow(startsOn, today))
        {
            throw new ArgumentOutOfRangeException(nameof(startsOn), startsOn, StarterFollowRule.DayRefusal(today));
        }

        StartsOn = startsOn;
        MutationSequence = checked(MutationSequence + 1);
        return true;
    }

    /// <summary>
    /// A week paused or taken back, or a session moved or put back (CX11a3): kept in their own rows, so the follow's version
    /// moves with each and a stale one is refused.
    /// </summary>
    public void RecordDayChange()
    {
        EnsureLive();
        MutationSequence = checked(MutationSequence + 1);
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

    private void EnsureLive()
    {
        if (!IsLive)
        {
            throw new InvalidOperationException("An ended follow of the starter keeps its days as they were.");
        }
    }
}

/// <summary>
/// A house week the trainee paused in their follow of the starter (CX11a3, the coachless plan's default 10): its first day
/// alone, by the house's <c>WeekStartsOn</c>, with no reason, note or free text. One a week a follow; taken back while the
/// week is not over; kept with the follow once it ends, and then frozen (a trigger).
/// </summary>
public sealed class StarterFollowPause : TenantEntity
{
    private StarterFollowPause()
    {
    }

    private StarterFollowPause(Guid tenantId, Guid starterFollowId, DateOnly weekOf)
        : base(tenantId)
    {
        if (starterFollowId == Guid.Empty)
        {
            throw new ArgumentException("A paused week names its follow.", nameof(starterFollowId));
        }

        StarterFollowId = starterFollowId;
        WeekOf = weekOf;
    }

    public Guid StarterFollowId { get; private set; }

    /// <summary>The house week's first day.</summary>
    public DateOnly WeekOf { get; private set; }

    /// <summary>
    /// The house week that starts on <paramref name="weekOf"/> paused in <paramref name="follow"/>, which
    /// <see cref="StarterDaysRule.PauseRefusal"/> must let through.
    /// </summary>
    public static StarterFollowPause Pause(
        StarterFollow follow,
        DateOnly weekOf,
        DateOnly today,
        DayOfWeek weekStartsOn)
    {
        ArgumentNullException.ThrowIfNull(follow);
        if (StarterDaysRule.PauseRefusal(weekOf, follow.StartsOn, today, weekStartsOn) is { } refusal)
        {
            throw new ArgumentOutOfRangeException(nameof(weekOf), weekOf, refusal);
        }

        var pause = new StarterFollowPause(follow.TenantId, follow.Id, weekOf);
        follow.RecordDayChange();
        return pause;
    }
}

/// <summary>
/// A session of the follow's version the trainee moved to another house day (CX11a3, the coachless plan's default 10): the
/// day alone, with no reason. One a session a follow, a second replacing the first; never a workout's day, since a coach's
/// workout is dated the day it is done (TRN-035). Kept with the follow once it ends, and then frozen (a trigger).
/// </summary>
public sealed class StarterFollowMove : TenantEntity
{
    private StarterFollowMove()
    {
    }

    private StarterFollowMove(Guid tenantId, Guid starterFollowId, Guid templateSessionId, DateOnly movedTo)
        : base(tenantId)
    {
        if (starterFollowId == Guid.Empty || templateSessionId == Guid.Empty)
        {
            throw new ArgumentException("A moved day names its follow and the program's session.");
        }

        StarterFollowId = starterFollowId;
        TemplateSessionId = templateSessionId;
        MovedTo = movedTo;
    }

    public Guid StarterFollowId { get; private set; }

    /// <summary>The program's session, of the follow's version.</summary>
    public Guid TemplateSessionId { get; private set; }

    /// <summary>The house day it is moved to.</summary>
    public DateOnly MovedTo { get; private set; }

    /// <summary>
    /// The session moved to <paramref name="movedTo"/> in <paramref name="follow"/>, from <paramref name="today"/> to six
    /// days on.
    /// </summary>
    public static StarterFollowMove Move(StarterFollow follow, Guid templateSessionId, DateOnly movedTo, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(follow);
        EnsureInWindow(movedTo, today);
        // Built before the follow records it, so a refused move leaves the follow's version as it was.
        var move = new StarterFollowMove(follow.TenantId, follow.Id, templateSessionId, movedTo);
        follow.RecordDayChange();
        return move;
    }

    /// <summary>A second move of the session, which replaces the first; false when it is that day already.</summary>
    public bool MoveTo(StarterFollow follow, DateOnly movedTo, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(follow);
        if (follow.Id != StarterFollowId)
        {
            throw new ArgumentException("A moved day stays with its follow.", nameof(follow));
        }

        if (movedTo == MovedTo)
        {
            return false;
        }

        EnsureInWindow(movedTo, today);
        follow.RecordDayChange();
        MovedTo = movedTo;
        return true;
    }

    private static void EnsureInWindow(DateOnly movedTo, DateOnly today)
    {
        if (!StarterDaysRule.MoveInWindow(movedTo, today))
        {
            throw new ArgumentOutOfRangeException(nameof(movedTo), movedTo, StarterDaysRule.MoveWindowMessage(today));
        }
    }
}

/// <summary>
/// The rules and words of a follow's days (TRN-038, the trainee fix plan's CX11a3; the coachless plan's default 10): its
/// first day, a paused house week and a moved session, kept as dates alone. The house's week is the one Today's week strip
/// draws, from its <c>WeekStartsOn</c>. What a pause or a move shows and counts is <see cref="StarterWeek"/> 2.0's (CX14a),
/// which also checks that a moved session is this week's and that its new day holds no other.
/// </summary>
public static class StarterDaysRule
{
    /// <summary>How many weeks after this one may be paused: this week and the next three.</summary>
    public const int WeeksAheadToPause = 3;

    /// <summary>How many days after the house's today a session may be moved to: today and the six days after it.</summary>
    public const int MaximumMoveDaysAhead = 6;

    public const string BegunCode = "starter_begun";

    public const string WeekOverCode = "starter_week_over";

    public const string WeekOverMessage = "That week is over, so it stays as it was.";

    public const string SessionBegunCode = "starter_session_begun";

    public const string EndedCode = "starter_ended";

    public const string PauseWindowMessage = "Pause this week or one of the next three.";

    public const string PausedWeekMessage = "That week is paused.";

    /// <summary>CX14a: another session stands on the day a move names (<see cref="StarterWeek.MoveRefusal"/>).</summary>
    public const string MoveDayCode = "starter_move_day";

    public const string MoveDayMessage = "Pick a day in the next six days with no other session.";

    /// <summary>CX14a: the session a move names is neither placed nor still here this week.</summary>
    public const string NotThisWeekCode = "starter_session_not_this_week";

    public const string NotThisWeekMessage = "Only this week's sessions can be moved.";

    /// <summary>The first day of the house week that holds <paramref name="day"/>.</summary>
    public static DateOnly WeekOf(DateOnly day, DayOfWeek weekStartsOn) =>
        day.AddDays(-((7 + (int)day.DayOfWeek - (int)weekStartsOn) % 7));

    /// <summary>
    /// Why the house week named by <paramref name="weekOf"/> may not be paused in a follow starting on
    /// <paramref name="startsOn"/>, or null when it may: it is named by its first day, and it is this week or one of the
    /// next three, never before the week holding the first day.
    /// </summary>
    public static string? PauseRefusal(DateOnly weekOf, DateOnly startsOn, DateOnly today, DayOfWeek weekStartsOn)
    {
        if (weekOf.DayOfWeek != weekStartsOn)
        {
            return NotAWeekStartMessage(weekStartsOn);
        }

        var thisWeek = WeekOf(today, weekStartsOn);
        return weekOf < thisWeek ||
               weekOf > thisWeek.AddDays(7 * WeeksAheadToPause) ||
               weekOf < WeekOf(startsOn, weekStartsOn)
            ? PauseWindowMessage
            : null;
    }

    /// <summary>Whether the house week that starts on <paramref name="weekOf"/> is over on <paramref name="today"/>.</summary>
    public static bool WeekIsOver(DateOnly weekOf, DateOnly today) => today >= weekOf.AddDays(7);

    /// <summary>Whether <paramref name="movedTo"/> falls from <paramref name="today"/> to six days on.</summary>
    public static bool MoveInWindow(DateOnly movedTo, DateOnly today) =>
        movedTo >= today && movedTo <= today.AddDays(MaximumMoveDaysAhead);

    public static string NotAWeekStartMessage(DayOfWeek weekStartsOn) =>
        $"Name the week by its first day, a {weekStartsOn}.";

    public static string MoveWindowMessage(DateOnly today) =>
        $"Move it to a day from today to {HouseProgramRules.Day(today.AddDays(MaximumMoveDaysAhead))}.";

    public static string BegunMessage(string programName) => $"You've begun {programName}, so its first day stays.";

    /// <param name="session">The session as refusals name it (<see cref="CoachWorkoutRule.SessionLabel"/>).</param>
    public static string SessionBegunMessage(string session) => $"You've begun {session}, so its day stays.";

    public static string EndedMessage(string programName) =>
        $"You stopped {programName}, so its days stay as they were.";
}

/// <summary>Where a session of a follow of the starter stands (CX11a3), as Training reads a session (TRN-020).</summary>
public enum StarterSessionState
{
    NotStarted = 1,

    /// <summary>A workout of this follow started from it runs.</summary>
    InProgress = 2,

    /// <summary>A workout of this follow started from it is finished; one discarded or removed counts nothing.</summary>
    Done = 3,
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
