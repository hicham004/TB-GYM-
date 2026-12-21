using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Who a plan notice goes to: the client's linked account, the workspace's time zone, and that account's own email
/// switch, read once inside the transaction that queues the notice (NOT-009).
/// </summary>
internal sealed record PlanNoticeRecipient(Guid UserId, string TimeZoneId, NotificationChannelPlanInputs Channels);

/// <summary>
/// Which plan notices a client hears in TB Gym's words rather than a coach's (NOT-006, trainee plans T3 and CX02a),
/// decided when a notice is queued and kept on its payload. A plan waiting for payment and a plan started are said that
/// way to a trainee whom nobody coaches (CLI-026: self-directed and not on Max today); a plan ending soon, ended or
/// renewed to every self-directed trainee, Max included, whose page is Membership and who never asks to renew the coach's
/// way (SUB-014). A coach's client, the default, hears the coach's words.
/// </summary>
internal readonly record struct PlanVoice(bool SelfDirected, bool NobodyCoaches)
{
    public bool InTbGymWords(CommercialNotificationKind kind) => kind switch
    {
        CommercialNotificationKind.PaymentRequired or CommercialNotificationKind.EnrollmentActivated => NobodyCoaches,
        CommercialNotificationKind.EnrollmentEndingSoon or
            CommercialNotificationKind.EnrollmentExpired or
            CommercialNotificationKind.EnrollmentRenewed => SelfDirected,
        _ => false,
    };
}

/// <summary>
/// The notices about a client's plan (SUB-012, SUB-020, NOT-006, NOT-009), queued in the caller's transaction so a
/// notice never exists without the change it tells of, and withdrawn the same way. Shared by the staff's commercial
/// routes, the house's bookings and closings of an ask (trainee plan CX02a), and release.
/// </summary>
internal sealed class PlanNotices(GymDbContext dbContext, IClock clock, IOptions<NotificationEmailOptions> emailOptions)
{
    private static readonly JsonSerializerOptions PayloadJsonOptions = new(JsonSerializerDefaults.Web);

    /// <summary>The plan notices' hour, on the workspace's own clock (SUB-012).</summary>
    private static readonly TimeOnly NoticeTime = new(9, 0);

    /// <summary>
    /// The recipient of a client's plan notices, in the workspace in scope. Throws for a record linked to no account,
    /// which no plan route reaches.
    /// </summary>
    public async Task<PlanNoticeRecipient> RecipientAsync(
        Guid clientProfileId,
        Guid tenantId,
        CancellationToken cancellationToken)
    {
        var userId = await dbContext.ClientProfiles
            .Where(item => item.Id == clientProfileId)
            .Select(item => item.UserId)
            .SingleAsync(cancellationToken)
            ?? throw new InvalidOperationException("The client profile is not linked to an account.");
        var timeZoneId = await dbContext.Tenants
            .Where(item => item.Id == tenantId)
            .Select(item => item.TimeZoneId)
            .SingleAsync(cancellationToken);
        return await RecipientAsync(userId, timeZoneId, cancellationToken);
    }

    /// <summary>The recipient when the caller already holds the account and the workspace's time zone.</summary>
    public async Task<PlanNoticeRecipient> RecipientAsync(
        Guid userId,
        string timeZoneId,
        CancellationToken cancellationToken)
    {
        // The recipient's own current preference, read once inside the scheduling transaction. Channel selection is a
        // decision made when the notification is created and snapshotted on the rows it creates, so opting in later
        // cannot resurrect notifications that were never selected for email, and opting out later is still honoured, by
        // the dispatcher's recheck rather than here.
        var preference = await dbContext.NotificationChannelPreferences
            .AsNoTracking()
            .Where(item => item.UserId == userId)
            .Select(item => new { item.EmailServiceEnabled, item.EmailMarketingEnabled })
            .SingleOrDefaultAsync(cancellationToken);
        return new PlanNoticeRecipient(
            userId,
            timeZoneId,
            new NotificationChannelPlanInputs(
                preference?.EmailServiceEnabled ?? false,
                preference?.EmailMarketingEnabled ?? false,
                emailOptions.Value.IsAvailable));
    }

    /// <summary>One plan notice about an enrollment, under the enrollment's own key for that event.</summary>
    public void Schedule(
        ClientEnrollment enrollment,
        PlanNoticeRecipient recipient,
        CommercialNotificationKind kind,
        string eventKey,
        DateTimeOffset scheduledAtUtc,
        PlanVoice voice = default) =>
        Add(
            enrollment.TenantId,
            recipient,
            enrollment.Id,
            kind,
            $"enrollment:{enrollment.Id:N}:{eventKey}:v1",
            EnrollmentPayload(enrollment, kind, voice),
            scheduledAtUtc);

    /// <summary>
    /// A plan's two ending notices (SUB-012): three days before its exclusive end, never before its first day and only
    /// while still ahead, then on its exclusive end, each at 09:00 on the workspace's clock.
    /// </summary>
    public void ScheduleEnding(ClientEnrollment enrollment, PlanNoticeRecipient recipient, PlanVoice voice)
    {
        // Never before the plan's first day: a plan of one or two days, which the sheets sell since audit A16b, is not
        // told it ends soon before it begins.
        var endingDay = RenewalEligibility.EndingSoonDay(enrollment.EndDateExclusive);
        var endingAtUtc = ToUtc(endingDay, recipient.TimeZoneId);
        if (endingDay >= enrollment.StartDate && endingAtUtc > clock.UtcNow)
        {
            Schedule(enrollment, recipient, CommercialNotificationKind.EnrollmentEndingSoon, "ending-soon", endingAtUtc, voice);
        }

        Schedule(
            enrollment,
            recipient,
            CommercialNotificationKind.EnrollmentExpired,
            "expired",
            ToUtc(enrollment.EndDateExclusive, recipient.TimeZoneId),
            voice);
    }

    /// <summary>
    /// A plan the house's staff booked from a trainee's ask (SUB-020): told now, then its two ending notices in TB Gym's
    /// words. No "Your plan has started": the booked notice says it.
    /// </summary>
    public void ScheduleBooked(ClientEnrollment enrollment, PlanNoticeRecipient recipient)
    {
        Add(
            enrollment.TenantId,
            recipient,
            enrollment.Id,
            CommercialNotificationKind.HousePlanBooked,
            $"house-plan-booked:{enrollment.Id:N}:v1",
            EnrollmentPayload(enrollment, CommercialNotificationKind.HousePlanBooked, default),
            clock.UtcNow);
        ScheduleEnding(enrollment, recipient, new PlanVoice(SelfDirected: true, NobodyCoaches: false));
    }

    /// <summary>
    /// Free time a coach gave after a plan (SUB-023, ADR 0051): told now, in-app alone, then its two ending notices as
    /// for any plan, which the dispatcher says in free time's words. The caller withdraws the followed plan's own.
    /// </summary>
    public void ScheduleFreeTime(ClientEnrollment freeTime, PlanNoticeRecipient recipient)
    {
        ArgumentNullException.ThrowIfNull(recipient);
        var inAppAlone = recipient with { Channels = recipient.Channels with { EmailChannelAvailable = false } };
        Schedule(freeTime, inAppAlone, CommercialNotificationKind.FreeTimeGiven, "free-time-given", clock.UtcNow);
        ScheduleEnding(freeTime, recipient, default);
    }

    /// <summary>A trainee's ask the house's staff closed (SUB-020): told now, about the ask and nothing of its reason.</summary>
    public void ScheduleAskClosed(HousePlanAsk ask, PlanNoticeRecipient recipient)
    {
        ArgumentNullException.ThrowIfNull(ask);
        Add(
            ask.TenantId,
            recipient,
            ask.Id,
            CommercialNotificationKind.HousePlanAskClosed,
            $"house-plan-ask-closed:{ask.Id:N}:v1",
            JsonSerializer.Serialize(new HousePlanAskNotificationPayload(ask.ClientProfileId, ask.Id), PayloadJsonOptions),
            clock.UtcNow);
    }

    /// <summary>
    /// A self-directed trainee's plan the staff cancelled (SUB-020): told now. The caller queues it after the plan's
    /// other notices are withdrawn, so the withdrawal never reaches it, and never when the relationship ends.
    /// </summary>
    public void ScheduleCancelled(ClientEnrollment enrollment, PlanNoticeRecipient recipient) =>
        Schedule(enrollment, recipient, CommercialNotificationKind.HousePlanCancelled, "cancelled", clock.UtcNow);

    /// <summary>
    /// The business withdrew one or more scheduled notifications for an enrollment.
    /// </summary>
    /// <remarks>
    /// The intent is marked cancelled, and every still-pending channel delivery is suppressed with a stable code. A
    /// delivery a worker currently holds is deliberately left alone rather than pulled out from under it: the dispatcher
    /// re-establishes eligibility before it materializes anything, sees the cancelled intent, and closes its own claimed
    /// row honestly with the attempt it already started. Terminal deliveries, an inbox row already written, are
    /// historical facts and are never rewritten. Shared by the staff's routes and client release, which closes
    /// enrollments the same way. It reads the database, so a notice added in the same unit of work is never withdrawn.
    /// </remarks>
    public static async Task CancelScheduledAsync(
        GymDbContext dbContext,
        Guid enrollmentId,
        CommercialNotificationKind? kind,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var intents = await dbContext.NotificationOutboxItems
            .Where(item =>
                item.AggregateId == enrollmentId &&
                item.Status == NotificationIntentStatus.Scheduled &&
                (kind == null || item.Kind == kind))
            .ToListAsync(cancellationToken);
        if (intents.Count == 0)
        {
            return;
        }

        var intentIds = intents.Select(item => item.Id).ToList();
        var nonTerminalDeliveries = await dbContext.NotificationChannelDeliveries
            .Where(delivery =>
                intentIds.Contains(delivery.OutboxItemId) &&
                (delivery.Status == NotificationDeliveryStatus.Pending ||
                 delivery.Status == NotificationDeliveryStatus.Processing))
            .ToListAsync(cancellationToken);

        // An active claim is still outstanding work. Marking the intent cancelled lets that claimant's mandatory final
        // recheck see the withdrawal; only intents whose channels are already entirely terminal remain historical
        // scheduled facts.
        var withOutstandingWork = nonTerminalDeliveries.Select(delivery => delivery.OutboxItemId).ToHashSet();
        foreach (var intent in intents.Where(item => withOutstandingWork.Contains(item.Id)))
        {
            intent.Cancel(now);
        }

        foreach (var delivery in nonTerminalDeliveries)
        {
            delivery.CancelIfPending(now);
        }
    }

    /// <summary>
    /// The enrollment's payload: identifiers and a schema version, and nothing else. Every fact the dispatcher needs is
    /// re-read from the authoritative rows when the item comes due, because a payload written days earlier describes a
    /// world that may have moved; and no token, address, name, amount or health-adjacent value belongs in a durable,
    /// replayable, operator-visible queue row. The one flag says the notice is said in TB Gym's words, never a session
    /// pack's (SES-009), which keeps its own.
    /// </summary>
    private static string EnrollmentPayload(ClientEnrollment enrollment, CommercialNotificationKind kind, PlanVoice voice) =>
        JsonSerializer.Serialize(
            new CommercialNotificationPayload(
                enrollment.Id,
                enrollment.ClientProfileId,
                TraineeWording: !enrollment.IsSessionPack && voice.InTbGymWords(kind)),
            PayloadJsonOptions);

    private void Add(
        Guid tenantId,
        PlanNoticeRecipient recipient,
        Guid aggregateId,
        CommercialNotificationKind kind,
        string deduplicationKey,
        string payloadJson,
        DateTimeOffset scheduledAtUtc)
    {
        var item = NotificationOutboxItem.Schedule(
            tenantId,
            recipient.UserId,
            aggregateId,
            kind,
            deduplicationKey,
            payloadJson,
            scheduledAtUtc,
            recipient.TimeZoneId);
        dbContext.NotificationOutboxItems.Add(item);

        // The channels are selected here and written in this same transaction, so a notification never exists without
        // the deliveries that answer for it. Each row snapshots why it was created, which is what lets historical
        // behaviour be explained later without re-reading a preference that has since changed.
        foreach (var selection in NotificationChannelPlanner.Plan(item.Purpose, recipient.Channels))
        {
            dbContext.NotificationChannelDeliveries.Add(NotificationChannelDelivery.Select(
                tenantId,
                item.Id,
                selection.Channel,
                selection.Purpose,
                selection.Reason,
                NotificationChannelPlanner.PolicyVersion,
                scheduledAtUtc));
        }
    }

    private static DateTimeOffset ToUtc(DateOnly date, string timeZoneId)
    {
        var local = DateTime.SpecifyKind(date.ToDateTime(NoticeTime), DateTimeKind.Unspecified);
        var utc = TimeZoneInfo.ConvertTimeToUtc(local, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        return new DateTimeOffset(utc, TimeSpan.Zero);
    }
}
