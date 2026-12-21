using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Notifications;

/// <summary>
/// The logical notification: one durable statement that somebody should be told one thing, and when.
/// </summary>
/// <remarks>
/// The row is not evidence that anything was delivered, and since Phase 6B-3A it no longer carries a
/// dispatch lifecycle either. What one channel has managed to do belongs to that channel's own
/// <see cref="NotificationChannelDelivery"/>, because an intent cannot truthfully be both "the in-app
/// row was written" and "the email is waiting to retry", and a single mutable status forced exactly
/// that lie as soon as a second channel existed.
/// <para>
/// Five facts are now kept apart. This row is the scheduled logical notification; a channel delivery
/// is one channel's own lifecycle; a <see cref="NotificationDeliveryAttempt"/> is one try within it;
/// <see cref="Notification"/> is what a person was actually told; and <c>ReadAtUtc</c> is that
/// person's own act. No code writes any one of them from another.
/// </para>
/// <para>
/// Everything here is written once. The single exception is <see cref="Status"/>, which records
/// whether the business later withdrew the intent — a fact about the notification itself rather than
/// about any channel, and the reason a still-pending payment reminder disappears when the payment
/// arrives.
/// </para>
/// </remarks>
public sealed class NotificationOutboxItem : TenantEntity
{
    private NotificationOutboxItem()
    {
    }

    private NotificationOutboxItem(
        Guid tenantId,
        Guid recipientUserId,
        Guid aggregateId,
        CommercialNotificationKind kind,
        NotificationPurpose purpose,
        string deduplicationKey,
        string payloadJson,
        DateTimeOffset scheduledAtUtc,
        string tenantTimeZoneId)
        : base(tenantId)
    {
        if (recipientUserId == Guid.Empty || aggregateId == Guid.Empty || !Enum.IsDefined(kind))
        {
            throw new ArgumentException("Recipient, aggregate, and notification kind are required.");
        }

        if (!Enum.IsDefined(purpose))
        {
            throw new ArgumentException("A notification purpose is required.", nameof(purpose));
        }

        RecipientUserId = recipientUserId;
        AggregateId = aggregateId;
        Kind = kind;
        Purpose = purpose;
        DeduplicationKey = Normalize(deduplicationKey, 200, nameof(deduplicationKey));
        PayloadJson = Normalize(payloadJson, 4_000, nameof(payloadJson));
        ScheduledAtUtc = scheduledAtUtc;
        TenantTimeZoneId = Normalize(tenantTimeZoneId, 100, nameof(tenantTimeZoneId));
        Status = NotificationIntentStatus.Scheduled;
    }

    public Guid RecipientUserId { get; private set; }

    public Guid AggregateId { get; private set; }

    public CommercialNotificationKind Kind { get; private set; }

    /// <summary>
    /// Service/transactional or marketing, decided from the kind rather than inferred from wording.
    /// Snapshotted here as well as on each delivery so the classification a notification was created
    /// under stays legible even if the catalog is later extended.
    /// </summary>
    public NotificationPurpose Purpose { get; private set; }

    public string DeduplicationKey { get; private set; } = string.Empty;

    public string PayloadJson { get; private set; } = string.Empty;

    /// <summary>When the business event said this notification became due. Never rewritten.</summary>
    public DateTimeOffset ScheduledAtUtc { get; private set; }

    /// <summary>
    /// The workspace time zone that was used to calculate <see cref="ScheduledAtUtc"/>. Scheduling
    /// provenance only: a delayed item re-reads the workspace's current time zone when it decides what
    /// today means, and quiet hours are evaluated in the current zone too, because the workspace may
    /// have moved since.
    /// </summary>
    public string TenantTimeZoneId { get; private set; } = string.Empty;

    /// <summary>
    /// Whether the business still wants this said at all. Not a delivery status: a scheduled intent
    /// whose in-app row was written and whose email is still retrying is <c>Scheduled</c> throughout,
    /// because the two channels answer for themselves.
    /// </summary>
    public NotificationIntentStatus Status { get; private set; }

    public DateTimeOffset? CancelledAtUtc { get; private set; }

    public bool IsCancelled => Status == NotificationIntentStatus.Cancelled;

    public static NotificationOutboxItem Schedule(
        Guid tenantId,
        Guid recipientUserId,
        Guid aggregateId,
        CommercialNotificationKind kind,
        string deduplicationKey,
        string payloadJson,
        DateTimeOffset scheduledAtUtc,
        string tenantTimeZoneId) =>
        new(
            tenantId,
            recipientUserId,
            aggregateId,
            kind,
            NotificationPurposeCatalog.For(kind),
            deduplicationKey,
            payloadJson,
            scheduledAtUtc,
            tenantTimeZoneId);

    /// <summary>
    /// The business withdrew the intent, from the request that changed the underlying state.
    /// </summary>
    /// <remarks>
    /// Idempotent, and one way. Cancelling the intent does not itself stop a channel: the caller
    /// suppresses each still-pending delivery, and a delivery a worker currently holds is deliberately
    /// left alone rather than pulled out from under it. That worker re-establishes eligibility before
    /// it materializes anything, finds the reason gone, and closes its own claimed row honestly.
    /// </remarks>
    public void Cancel(DateTimeOffset now)
    {
        if (Status == NotificationIntentStatus.Cancelled)
        {
            return;
        }

        Status = NotificationIntentStatus.Cancelled;
        CancelledAtUtc = now;
    }

    private static string Normalize(string value, int maxLength, string parameterName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        var normalized = value.Trim();
        return normalized.Length <= maxLength
            ? normalized
            : throw new ArgumentException($"The value cannot exceed {maxLength} characters.", parameterName);
    }
}

public enum CommercialNotificationKind
{
    PaymentRequired = 1,
    EnrollmentActivated = 2,
    EnrollmentEndingSoon = 3,
    EnrollmentExpired = 4,
    EnrollmentRenewed = 5,

    // The workspace kinds below are not commercial; the enum's name predates them (ADR 0027). All are
    // in-app only. The first two carry a WorkspaceNotificationPayload and CoachResigned a
    // CoachNotificationPayload, rather than an enrollment.

    /// <summary>
    /// To a client: their coach resigned or was removed, and they wait for a new one (CLI-014); CoachAssigned tells
    /// them when they have one.
    /// </summary>
    CoachDeparted = 6,

    /// <summary>
    /// To the owner and the client's coach: a client left the workspace. The title names the client,
    /// read when it is delivered (audit COACH-12), since a coach cannot open Former clients.
    /// </summary>
    ClientLeft = 7,

    /// <summary>To the owner: a coach resigned, and their clients wait for a coach (CLI-014).</summary>
    CoachResigned = 8,

    /// <summary>
    /// To a client's coach: the client asked to renew a plan that has run out (ADR 0029). In-app only,
    /// and its title names the client, resolved when it is delivered.
    /// </summary>
    RenewalRequested = 9,

    // The training kinds (ADR 0036, R5.1c) carry a TrainingNotificationPayload. All are in-app only.

    /// <summary>To a client: their coach set up a new program for them.</summary>
    ProgramAssigned = 10,

    /// <summary>To a client: weeks of their program they could not see before are open to them now.</summary>
    WeeksShared = 11,

    /// <summary>To a client: their coach changed weeks they could already see. The title names the weeks.</summary>
    WeeksChanged = 12,

    /// <summary>
    /// To a client: their coach left a note on one of their workouts. The title names the workout, read
    /// when it is delivered (audit UIQ-21); never the note's text.
    /// </summary>
    CoachWorkoutNote = 13,

    /// <summary>
    /// To a client's coach: the client left a note on a workout. The title names the client and the
    /// workout, read when it is delivered, as for a renewal request; never the note's text.
    /// </summary>
    ClientWorkoutNote = 14,

    // The house's money kinds (SUB-020) are workspace kinds: in-app only, to the house's Owner and the trainee's
    // coach, with a WorkspaceNotificationPayload. They are the only staff notices a self-directed trainee raises.

    /// <summary>
    /// To the house's Owner and the trainee's coach: a trainee asked for one of the house's paid plans. The title
    /// names the trainee, read when it is delivered; never the plan, its price or the trainee's Whish details.
    /// </summary>
    HousePlanAsked = 15,

    /// <summary>
    /// To the house's Owner and the trainee's coach: a trainee said they sent an ask's money by Whish. The title
    /// names the trainee, read when it is delivered; never the Whish name or number.
    /// </summary>
    HousePlanMoneySent = 16,

    /// <summary>
    /// To a client: the owner gave them a coach, another one or one at all after a wait, the owner themselves
    /// included (C8, CLI-014; notes plan N9d1b). A workspace kind: in-app only, with a WorkspaceNotificationPayload,
    /// its aggregate the coach history entry of the change. Names nobody; a self-directed trainee is told
    /// <see cref="TraineeStaffChanged"/> instead.
    /// </summary>
    CoachAssigned = 17,

    /// <summary>
    /// To a self-directed trainee of the house (CLI-026): the owner gave their record to another member of the house's
    /// team, who may now read their training and progress (C8: every change is told; notes plan N9d1b). They train as
    /// their own coach, so CoachAssigned's words would not be true for them. In-app only, like CoachAssigned.
    /// </summary>
    TraineeStaffChanged = 18,

    // The house's plan kinds (SUB-020, trainee plan CX02a): to a self-directed trainee of the house, in TB Gym's words,
    // service notices like the plan kinds above (NOT-010), so they follow the trainee's own email switch (NOT-009). None
    // names a tier, a price or a day (NOT-006).

    /// <summary>
    /// To a self-directed trainee: the house's staff booked a plan from their ask and recorded its payment. Carries the
    /// enrollment's payload, its aggregate the plan; dropped once the plan is cancelled.
    /// </summary>
    HousePlanBooked = 19,

    /// <summary>
    /// To a self-directed trainee: the house's staff closed their ask for a plan. Carries a
    /// <see cref="HousePlanAskNotificationPayload"/>, its aggregate the ask; goes only while the ask stays closed. Never
    /// the closing's reason, which the trainee reads on Membership.
    /// </summary>
    HousePlanAskClosed = 20,

    /// <summary>
    /// To a self-directed trainee: the house's staff cancelled their plan (never a session pack, SES-009, and never when
    /// the relationship ends). Carries the enrollment's payload; goes only while the plan stays cancelled.
    /// </summary>
    HousePlanCancelled = 21,

    /// <summary>
    /// Free time a coach gave after a plan (SUB-023, ADR 0051): told once, in-app, when it is given, while it is still
    /// to come or runs. Carries the enrollment's payload; its ending notices are the plan kinds, in free time's words.
    /// </summary>
    FreeTimeGiven = 22,
}

/// <summary>
/// Whether the business still wants a scheduled notification said.
/// </summary>
/// <remarks>
/// Two states, because there are only two things this row can say. Everything the old Phase 6B-1
/// lifecycle expressed — processing, dispatched, dead-lettered, and dispatcher suppression — was
/// per-channel state wearing the intent's clothes, and moved to <see cref="NotificationChannelDelivery"/>
/// in Phase 6B-3A. The forward migration preserves every one of those legacy facts on the in-app
/// delivery it creates.
/// </remarks>
public enum NotificationIntentStatus
{
    Scheduled = 1,
    Cancelled = 2,
}
