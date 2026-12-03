using System.Text.Json.Serialization;

namespace TB.Gym.Modules.Notifications;

/// <summary>
/// The versioned shape of a commercial outbox payload.
/// </summary>
/// <remarks>
/// The payload holds identifiers only. It is never rendered, never returned by an API, and never
/// logged: every fact a notification needs is re-read from the authoritative rows at dispatch time,
/// because a payload written days earlier is a snapshot of a world that may have moved. It also
/// never carries a token. Account confirmation, password reset and invitation delivery stay on their
/// own paths precisely so a single-use credential is not parked in a durable, replayable,
/// operator-visible queue row.
/// <para>
/// <see cref="SchemaVersion"/> is 1. A payload written before this field existed has no version at
/// all and is read as 1; any other value is a permanent dead letter, because a build that cannot
/// read a payload will not learn to by waiting.
/// </para>
/// <para>
/// <see cref="TraineeWording"/> records, when the notice was queued, that it is said in TB Gym's words (NOT-006). Who
/// hears which notice that way is decided per kind when it is queued: a plan waiting for payment and a plan started, to
/// a trainee whom nobody coaches (CLI-026); a plan ending soon, ended or renewed, to every self-directed trainee, Max
/// included, whose page is Membership and who never asks to renew the coach's way (SUB-014); never a session pack
/// (SES-009). It is written only when true, so every other payload keeps its shape, and a payload without it, including
/// any queued before it existed, is read as false: the schema version stays 1.
/// </para>
/// </remarks>
public sealed record CommercialNotificationPayload(
    Guid EnrollmentId,
    Guid ClientProfileId,
    int SchemaVersion = CommercialNotificationPayload.CurrentSchemaVersion,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool TraineeWording = false)
{
    public const int CurrentSchemaVersion = 1;
}

/// <summary>
/// The versioned payload of a workspace-relationship notification (ADR 0027): the client it is about,
/// and nothing else. Every fact is re-read at dispatch, like the commercial payload.
/// </summary>
/// <remarks>
/// <see cref="AskId"/> names the house's ask a staff money notice is about (SUB-020, trainee plan CX02a's E9), so the
/// notice is dropped once that ask is booked or closed. It is written only when set, so every other payload keeps its
/// shape, and one queued before it existed carries none and goes out as it always did: the schema version stays 1.
/// </remarks>
public sealed record WorkspaceNotificationPayload(
    Guid ClientProfileId,
    int SchemaVersion = WorkspaceNotificationPayload.CurrentSchemaVersion,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Guid? AskId = null)
{
    public const int CurrentSchemaVersion = 1;
}

/// <summary>
/// The versioned payload of a notice about one of the house's asks for a plan (SUB-020, trainee plan CX02a): the
/// trainee's record and the ask, nothing else; never the plan, a price, a Whish detail or the closing's reason. The
/// outbox aggregate is the ask. Every fact is re-read at dispatch, like the commercial payload.
/// </summary>
public sealed record HousePlanAskNotificationPayload(
    Guid ClientProfileId,
    Guid AskId,
    int SchemaVersion = HousePlanAskNotificationPayload.CurrentSchemaVersion)
{
    public const int CurrentSchemaVersion = 1;
}

/// <summary>
/// The versioned payload of a notification about a coach rather than a client: which coach, and
/// nothing else. The outbox aggregate is their membership row.
/// </summary>
public sealed record CoachNotificationPayload(
    Guid CoachUserId,
    int SchemaVersion = CoachNotificationPayload.CurrentSchemaVersion)
{
    public const int CurrentSchemaVersion = 1;
}

/// <summary>
/// The versioned payload of a training notice (ADR 0036): the client, their program, the weeks the
/// notice names, and for a note the session and workout it is on. Identifiers and week numbers only;
/// never a note's text, a weight or a date. The outbox aggregate is the program, or the workout for a
/// note. <see cref="TraineeWording"/> is the commercial payload's: the notice goes to a trainee whom nobody coaches,
/// written only when true and read as false when absent.
/// </summary>
public sealed record TrainingNotificationPayload(
    Guid ClientProfileId,
    Guid MesocycleId,
    IReadOnlyList<int> Weeks,
    Guid? SessionId = null,
    Guid? WorkoutExecutionId = null,
    int SchemaVersion = TrainingNotificationPayload.CurrentSchemaVersion,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool TraineeWording = false)
{
    public const int CurrentSchemaVersion = 1;
}

/// <summary>The signed-in recipient view of one of their own notifications.</summary>
/// <remarks>
/// The last four are link targets, not authorizations: the page each one opens still decides what its
/// reader may see. <see cref="ClientProfileId"/> is set for a notice about one client that staff act
/// on from that client's page (a renewal request, ADR 0029, or a client's workout note).
/// <see cref="SessionId"/> and <see cref="WorkoutExecutionId"/> name the workout a note is on, and
/// <see cref="WeekNumber"/> the first week a week notice names (R5.1c).
/// </remarks>
public sealed record NotificationView(
    Guid Id,
    CommercialNotificationKind Kind,
    string Title,
    string Body,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? ReadAtUtc,
    bool IsRead,
    uint Version,
    Guid? ClientProfileId = null,
    Guid? SessionId = null,
    Guid? WorkoutExecutionId = null,
    int? WeekNumber = null,
    Guid? MesocycleId = null);

/// <summary>What "Mark all as read" did: how many it marked, and the unread count left (0 unless one arrived meanwhile).</summary>
public sealed record NotificationReadAllResult(int Marked, long Unread);

/// <summary>One newest-first page of the caller's own inbox.</summary>
public sealed record NotificationPage(long Total, long UnreadTotal, IReadOnlyList<NotificationView> Items, bool HasMore = false);

public sealed record NotificationUnreadCount(long Unread);

/// <summary>
/// What an owner may see about a dead-lettered channel delivery.
/// </summary>
/// <remarks>
/// Deliberately almost nothing: an identifier to quote to support, the kind, which channel it was,
/// when it was due, how many attempts it took, when it was given up on, and a stable code. No
/// recipient, no address, no name, no rendered wording, no payload, no exception. A workspace owner is
/// not automatically entitled to read a member's notifications, and an operational view is the wrong
/// place to change that.
/// <para>
/// It is per channel because dead-lettering now is: an intent whose in-app row was written and whose
/// email exhausted its retries has exactly one thing to show an operator, and reporting it against the
/// intent would either hide the failure or misrepresent the success.
/// </para>
/// </remarks>
public sealed record NotificationDeadLetterView(
    Guid OutboxItemId,
    Guid ChannelDeliveryId,
    NotificationChannel Channel,
    CommercialNotificationKind Kind,
    DateTimeOffset ScheduledAtUtc,
    int AttemptCount,
    DateTimeOffset? DeadLetteredAtUtc,
    string? FailureCode);

public sealed record NotificationDeadLetterPage(long Total, IReadOnlyList<NotificationDeadLetterView> Items);

public enum NotificationCommandStatus
{
    Success = 1,
    NotFound = 2,
    Invalid = 3,
}

public sealed record NotificationCommandResult(
    NotificationCommandStatus Status,
    NotificationView? Notification = null,
    string? Field = null,
    string? Message = null)
{
    public static NotificationCommandResult Success(NotificationView notification) =>
        new(NotificationCommandStatus.Success, notification);

    public static NotificationCommandResult NotFound() => new(NotificationCommandStatus.NotFound);

    public static NotificationCommandResult Invalid(string field, string message) =>
        new(NotificationCommandStatus.Invalid, Field: field, Message: message);
}

/// <summary>
/// The caller's own inbox, plus the owner-only operational read. Every method is scoped to the
/// active workspace and, for the inbox, to the signed-in recipient.
/// </summary>
public interface INotificationApplicationService
{
    /// <summary>A newest-first page of the caller's own inbox; <paramref name="unreadOnly"/> leaves out what was read.</summary>
    Task<NotificationPage> ListOwnAsync(int skip, int take, bool unreadOnly, CancellationToken cancellationToken, Guid? beforeId = null);

    Task<NotificationUnreadCount> CountOwnUnreadAsync(CancellationToken cancellationToken);

    Task<NotificationCommandResult> MarkOwnReadAsync(Guid notificationId, CancellationToken cancellationToken);

    /// <summary>Marks every unread notification of the caller's read, in this workspace only. Idempotent.</summary>
    Task<NotificationReadAllResult> MarkAllOwnReadAsync(CancellationToken cancellationToken);

    Task<NotificationDeadLetterPage> ListDeadLettersAsync(int skip, int take, CancellationToken cancellationToken);
}

/// <summary>
/// The signed-in member's own notification settings in the active workspace.
/// </summary>
/// <remarks>
/// <paramref name="InAppEnabled"/> is always true and is present so the screen can state the rule
/// rather than imply it: in-app notifications are passive persisted state, every supported type keeps
/// them, and this slice deliberately offers no way to switch them off.
/// <para>
/// Local times are rendered as <c>HH:mm</c> and are meaningless without
/// <paramref name="TenantTimeZoneId"/>, which is the workspace's configured IANA zone and the frame
/// every quiet-hours decision is made in — never the browser's.
/// </para>
/// <para>
/// <paramref name="EmailSuppressed"/> is the one piece of state on this screen that is not the
/// member's own decision. A mailbox that produced a verified permanent bounce or a spam complaint
/// stops receiving email, and without saying so the screen would show a switch that is on beside a
/// channel that is silently doing nothing — which is worse than showing nothing at all. It is
/// deliberately a statement and not a control: there is no way to clear it here, because a button
/// that resumes mail to an address that complained is a decision about somebody else's mailbox and
/// needs its own design. It is computed at read time from the member's current address, so
/// correcting a mistyped one clears it by itself.
/// </para>
/// </remarks>
public sealed record NotificationPreferenceView(
    bool InAppEnabled,
    bool EmailServiceEnabled,
    bool EmailMarketingEnabled,
    bool EmailChannelAvailable,
    bool EmailSuppressed,
    NotificationEmailSuppressionReason? EmailSuppressionReason,
    bool QuietHoursEnabled,
    string? QuietHoursStartLocal,
    string? QuietHoursEndLocal,
    string TenantTimeZoneId,
    int PolicyVersion,
    uint Version);

/// <summary>
/// A member changing their own settings.
/// </summary>
/// <remarks>
/// There is no subject in the body. The API derives it from the authentication cookie, so there is no
/// shape in which one member asks to change another's — a coach or an owner cannot opt somebody into
/// email, silently or otherwise.
/// <para>
/// Marketing is absent too: nothing produces marketing notifications in this phase, so there is
/// nothing to consent to and no route that records consent for it.
/// </para>
/// </remarks>
public sealed record UpdateNotificationPreferenceRequest(
    bool EmailServiceEnabled,
    bool QuietHoursEnabled,
    string? QuietHoursStartLocal,
    string? QuietHoursEndLocal,
    Guid IdempotencyKey,
    uint Version);

public enum NotificationPreferenceCommandStatus
{
    Success = 1,
    Invalid = 2,
    Conflict = 3,
    NotFound = 4,
}

public sealed record NotificationPreferenceCommandResult(
    NotificationPreferenceCommandStatus Status,
    NotificationPreferenceView? Preference = null,
    string? Field = null,
    string? Message = null)
{
    public static NotificationPreferenceCommandResult Success(NotificationPreferenceView preference) =>
        new(NotificationPreferenceCommandStatus.Success, preference);

    public static NotificationPreferenceCommandResult Invalid(string field, string message) =>
        new(NotificationPreferenceCommandStatus.Invalid, Field: field, Message: message);

    public static NotificationPreferenceCommandResult Conflict(string field, string message) =>
        new(NotificationPreferenceCommandStatus.Conflict, Field: field, Message: message);

    public static NotificationPreferenceCommandResult NotFound() =>
        new(NotificationPreferenceCommandStatus.NotFound);
}

/// <summary>
/// The caller's own notification settings. Every method is scoped to the active workspace and to the
/// signed-in member; there is no method that takes a subject.
/// </summary>
public interface INotificationPreferenceService
{
    Task<NotificationPreferenceView?> GetOwnAsync(CancellationToken cancellationToken);

    Task<NotificationPreferenceCommandResult> UpdateOwnAsync(
        UpdateNotificationPreferenceRequest request,
        CancellationToken cancellationToken);
}

/// <summary>Paging bounds shared by the endpoints and the application service.</summary>
public static class NotificationPaging
{
    public const int DefaultPageSize = 25;

    public const int MaximumPageSize = 100;

    public static int NormalizeTake(int? take) =>
        take is null or <= 0 ? DefaultPageSize : Math.Min(take.Value, MaximumPageSize);

    public static int NormalizeSkip(int? skip) => skip is null or < 0 ? 0 : skip.Value;
}

/// <summary>
/// The outbox dispatch sweep. Implemented in Infrastructure and driven by the Worker process.
/// </summary>
public interface INotificationDispatchService
{
    Task<NotificationDispatchOutcome> DispatchDueAsync(CancellationToken cancellationToken);
}

/// <summary>
/// What one sweep did, counted per channel delivery rather than per intent.
/// </summary>
/// <remarks>
/// Counts only: nothing here identifies a recipient or carries content. <c>Materialized</c> is named
/// for what actually happened — an inbox row was written, or a message was materialized and taken by
/// the configured transport — because a sweep cannot establish that a provider accepted anything, that
/// a mail server took it, or that a person read it. <c>Deferred</c> counts quiet-hours postponements,
/// which are not failures and consume no attempt.
/// </remarks>
public sealed record NotificationDispatchOutcome(
    int Claimed,
    int Materialized,
    int Suppressed,
    int Retried,
    int DeadLettered,
    int Reclaimed,
    int Deferred)
{
    public static NotificationDispatchOutcome Empty { get; } = new(0, 0, 0, 0, 0, 0, 0);

    public NotificationDispatchOutcome Add(NotificationDispatchOutcome other) => new(
        Claimed + other.Claimed,
        Materialized + other.Materialized,
        Suppressed + other.Suppressed,
        Retried + other.Retried,
        DeadLettered + other.DeadLettered,
        Reclaimed + other.Reclaimed,
        Deferred + other.Deferred);

    public int Total => Claimed + Suppressed + Reclaimed + Deferred;
}
