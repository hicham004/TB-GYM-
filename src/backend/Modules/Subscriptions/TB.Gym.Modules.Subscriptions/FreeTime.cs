namespace TB.Gym.Modules.Subscriptions;

/// <summary>
/// Free time after a coaching plan (SUB-023, ADR 0051; the review fix plan's F11, decision C of 2026-12-20): a free plan
/// the app makes in one step, from the day after the plan's last day, opening what the plan opens. Nothing is charged,
/// credited or refunded, and the plan it follows does not change.
/// </summary>
public static class FreeTimeRule
{
    /// <summary>The name of the option a free time is made on, which the enrollment keeps as sold.</summary>
    public const string Label = "Free time";

    public const int MaxDays = 28;

    public const int MaxWeeks = 4;

    public const string LengthMessage = "Choose 1 to 28 days, or 1 to 4 weeks.";

    /// <summary>What is wrong with a length, or null for 1 to 28 days or 1 to 4 weeks.</summary>
    public static string? LengthProblem(int count, OfferDurationUnit unit) =>
        unit switch
        {
            OfferDurationUnit.Day when count is >= 1 and <= MaxDays => null,
            OfferDurationUnit.Week when count is >= 1 and <= MaxWeeks => null,
            _ => LengthMessage,
        };

    /// <summary>The day after the plan's last day, or the workspace's today when that day has passed.</summary>
    public static DateOnly StartDate(ClientEnrollment follows, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(follows);
        return follows.EndDateExclusive > today ? follows.EndDateExclusive : today;
    }

    /// <summary>
    /// Why this plan may not take free time, or null: only a coaching plan, never one of the house's, paid in full or
    /// free, and running or ended. Whether a later plan is booked is the caller's read.
    /// </summary>
    public static FreeTimeRefusal? Refusal(ClientEnrollment plan, DateOnly today, bool inTheHouse)
    {
        ArgumentNullException.ThrowIfNull(plan);
        if (plan.IsSessionPack)
        {
            return new(FreeTimeCodes.NotACoachingPlan, "Free time follows a coaching plan, never a session pack.");
        }

        if (inTheHouse || plan.HouseTier is not null)
        {
            return new(FreeTimeCodes.HousePlan, "Free time isn't given on TB Gym's own plans.");
        }

        if (plan.Status == EnrollmentStatus.Cancelled)
        {
            return new(FreeTimeCodes.PlanCancelled, "This plan was cancelled. Free time follows a plan that is running or has ended.");
        }

        // Activated means paid in full, or free from the start (SUB-008); a plan that ended unpaid never was.
        if (plan.ActivatedAtUtc is null)
        {
            return new(FreeTimeCodes.PlanUnpaid, "This plan is waiting for payment. Free time follows a plan paid in full or free.");
        }

        return plan.GetEffectiveStatus(today, relationshipBlocked: false) switch
        {
            EffectiveEnrollmentStatus.Paused =>
                new(FreeTimeCodes.PlanPaused, "This plan is paused. Resume it before giving free time."),
            EffectiveEnrollmentStatus.Upcoming =>
                new(FreeTimeCodes.PlanNotStarted, "This plan hasn't started yet. Free time follows a plan that is running or has ended."),
            EffectiveEnrollmentStatus.Active or EffectiveEnrollmentStatus.Expired => null,
            _ => new(FreeTimeCodes.PlanUnpaid, "This plan is waiting for payment. Free time follows a plan paid in full or free."),
        };
    }

    /// <summary>
    /// The coaching plan at the head of a free time's chain, which a renewal goes by (SUB-014): the plan itself when it
    /// is no free time. <paramref name="follows"/> holds, for the client's enrollments, the one each follows.
    /// </summary>
    public static Guid PlanOf(Guid enrollmentId, IReadOnlyDictionary<Guid, Guid?> follows)
    {
        ArgumentNullException.ThrowIfNull(follows);
        var current = enrollmentId;
        var seen = new HashSet<Guid>();
        while (follows.TryGetValue(current, out var previous) && previous is { } earlier && seen.Add(current))
        {
            current = earlier;
        }

        return current;
    }
}

/// <summary>Why a plan may not take free time: a stable code and the sentence the screens show.</summary>
public sealed record FreeTimeRefusal(string Code, string Message);

public static class FreeTimeCodes
{
    public const string NotACoachingPlan = "free_time_not_a_coaching_plan";

    public const string HousePlan = "free_time_house_plan";

    public const string PlanCancelled = "free_time_plan_cancelled";

    public const string PlanUnpaid = "free_time_plan_unpaid";

    public const string PlanPaused = "free_time_plan_paused";

    public const string PlanNotStarted = "free_time_plan_not_started";

    public const string LaterPlan = "free_time_later_plan";
}

/// <param name="DurationCount">1 to 28 days, or 1 to 4 weeks.</param>
/// <param name="Version">The version of the plan it follows, as the screen read it.</param>
/// <param name="IdempotencyKey">Bound to the plan and the length (SUB-011).</param>
public sealed record GiveFreeTimeRequest(
    int DurationCount,
    OfferDurationUnit DurationUnit,
    uint Version,
    Guid IdempotencyKey);

/// <summary>What the staff read of a free time (SUB-023), on its enrollment.</summary>
/// <param name="FollowsEnrollmentId">The plan it follows: the paid plan, or free time before it.</param>
/// <param name="PlanEnrollmentId">The coaching plan at the head of that chain, which a renewal goes by (SUB-014).</param>
/// <param name="PlanOfferId">That plan's price option: Renew uses it while it is on sale, else the option that replaced it.</param>
/// <param name="GivenByUserId">The member of staff who gave it.</param>
/// <param name="GivenByName">Their name now; null when they have none.</param>
public sealed record FreeTimeView(
    Guid FollowsEnrollmentId,
    Guid PlanEnrollmentId,
    Guid PlanOfferId,
    Guid GivenByUserId,
    string? GivenByName);
