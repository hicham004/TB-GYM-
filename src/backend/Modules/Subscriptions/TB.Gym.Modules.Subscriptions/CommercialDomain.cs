using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Subscriptions;

public sealed class CoachingProduct : TenantEntity
{
    private CoachingProduct()
    {
    }

    private CoachingProduct(Guid tenantId, string name, string? description, ProductKind kind, HouseTier? houseTier)
        : base(tenantId)
    {
        if (!Enum.IsDefined(kind))
        {
            throw new ArgumentOutOfRangeException(nameof(kind));
        }

        if (houseTier is { } tier && (!Enum.IsDefined(tier) || kind != ProductKind.CoachingPlan))
        {
            throw new ArgumentException("Only a coaching plan carries a tier.", nameof(houseTier));
        }

        Name = CommercialText.Required(name, 160, nameof(name));
        Description = CommercialText.Optional(description, 2_000, nameof(description));
        Kind = kind;
        HouseTier = houseTier;
        IsActive = true;
    }

    public string Name { get; private set; } = string.Empty;

    public string? Description { get; private set; }

    /// <summary>A coaching plan, or a session pack whose options count sessions (SES-001). It never changes.</summary>
    public ProductKind Kind { get; private set; }

    public bool IsActive { get; private set; }

    /// <summary>
    /// The house's tier this plan sells (SUB-019): Free, made by the server with the house; Pro+ or Max, named by the
    /// house's staff when they make the plan. Null on every other plan: a trigger refuses a tier on a plan made
    /// outside the house. It never changes; a space that stops being the house keeps its plans' tiers, inert there,
    /// and its Free goes off sale.
    /// </summary>
    public HouseTier? HouseTier { get; private set; }

    /// <summary>The house's Free plan, which the server starts, renews and keeps (SUB-019).</summary>
    public bool IsHouseFree => HouseTier == Subscriptions.HouseTier.Free;

    /// <param name="houseTier">Pro+ or Max for a plan of the house; Free is made only by <see cref="CreateHouseFree"/>.</param>
    public static CoachingProduct Create(
        Guid tenantId,
        string name,
        string? description,
        ProductKind kind = ProductKind.CoachingPlan,
        HouseTier? houseTier = null) =>
        houseTier == Subscriptions.HouseTier.Free
            ? throw new HouseFreePlanException()
            : new(tenantId, name, description, kind, houseTier);

    /// <summary>The house's Free plan, made with the house when it has none (SUB-019).</summary>
    public static CoachingProduct CreateHouseFree(Guid tenantId) =>
        new(tenantId, HouseFreePlanRule.Name, null, ProductKind.CoachingPlan, Subscriptions.HouseTier.Free);

    /// <summary>
    /// Takes the house's Free plan off sale or puts it back (SUB-019): `house clear` takes it off with the mark, so an
    /// ordinary space sells no plan of the house's and its name is free again, and `house set` puts it back. Nobody
    /// else does.
    /// </summary>
    public void SetHouseFreeOnSale(bool onSale)
    {
        if (!IsHouseFree)
        {
            throw new InvalidOperationException("Only the house's Free plan is put on and off sale by the server.");
        }

        IsActive = onSale;
    }

    public void Update(string name, string? description, bool isActive)
    {
        if (IsHouseFree)
        {
            throw new HouseFreePlanException();
        }

        Name = CommercialText.Required(name, 160, nameof(name));
        Description = CommercialText.Optional(description, 2_000, nameof(description));
        IsActive = isActive;
    }

    /// <summary>
    /// Whether saving this plan as <paramref name="name"/> and <paramref name="isActive"/> puts a name on sale
    /// it did not have (BILL-7): a new plan, a renamed one, or one sold again. Saving a plan unchanged never
    /// does, so two plans that already share a name keep it until one is renamed.
    /// </summary>
    public bool ClaimsName(string? name, bool isActive) =>
        isActive && (!IsActive || !string.Equals(Name, name?.Trim(), StringComparison.Ordinal));

    /// <summary>
    /// BILL-7: no two plans for sale in a workspace share a name, compared without case. A new, renamed or
    /// restored plan that would is refused; the database trigger <c>TR_CoachingProducts_ActiveName</c>
    /// holds the same rule against a race.
    /// </summary>
    public static void EnsureNameFree(Guid productId, string? name, IEnumerable<CoachingProduct> activeProducts)
    {
        var wanted = name?.Trim() ?? string.Empty;
        if (wanted.Length > 0 && activeProducts.Any(product =>
                product.Id != productId && product.IsActive && SameName(product.Name, wanted)))
        {
            throw new ProductNameTakenException(wanted);
        }
    }

    /// <summary>Names compared as PostgreSQL's <c>lower()</c> does in the trigger.</summary>
    public static bool SameName(string first, string second) =>
        string.Equals(first.Trim().ToLowerInvariant(), second.Trim().ToLowerInvariant(), StringComparison.Ordinal);
}

public sealed class ProductNameTakenException(string name)
    : InvalidOperationException($"You already sell a plan called \"{name}\". Choose another name, or rename that plan first.")
{
    public string Name { get; } = name;
}

public sealed class ProductOffer : TenantEntity
{
    private readonly List<OfferEntitlement> entitlements = [];

    private ProductOffer()
    {
    }

    private ProductOffer(
        Guid tenantId,
        Guid productId,
        string label,
        int durationCount,
        OfferDurationUnit durationUnit,
        decimal amount,
        string currencyCode,
        IEnumerable<OfferFeatureDefinition> features,
        int? sessionCount)
        : base(tenantId)
    {
        if (productId == Guid.Empty)
        {
            throw new ArgumentException("A product id is required.", nameof(productId));
        }

        if (durationCount is < 1 or > 3_650)
        {
            throw new ArgumentOutOfRangeException(
                nameof(durationCount),
                "Offer duration must be between 1 and 3,650 units.");
        }

        if (!Enum.IsDefined(durationUnit))
        {
            throw new ArgumentOutOfRangeException(nameof(durationUnit));
        }

        var normalizedFeatures = features
            .DistinctBy(item => item.Feature)
            .OrderBy(item => item.Feature)
            .ToArray();
        if (normalizedFeatures.Length == 0 || normalizedFeatures.Any(item => !Enum.IsDefined(item.Feature)))
        {
            throw new ArgumentException("At least one valid coaching feature is required.", nameof(features));
        }

        SessionPackRules.EnsureOffer(sessionCount, normalizedFeatures);

        ProductId = productId;
        Label = CommercialText.Required(label, 120, nameof(label));
        BillingModel = OfferBillingModel.FixedDuration;
        DurationCount = durationCount;
        DurationUnit = durationUnit;
        PriceAmount = MoneyRules.NormalizeAmount(amount, allowZero: true);
        PriceCurrency = MoneyRules.NormalizeCurrency(currencyCode);
        SessionCount = sessionCount;
        IsActive = true;

        foreach (var feature in normalizedFeatures)
        {
            entitlements.Add(OfferEntitlement.Create(
                tenantId,
                Id,
                feature.Feature,
                feature.AllowsConcurrentCoverage));
        }
    }

    public Guid ProductId { get; private set; }

    public string Label { get; private set; } = string.Empty;

    public OfferBillingModel BillingModel { get; private set; }

    public int DurationCount { get; private set; }

    public OfferDurationUnit DurationUnit { get; private set; }

    public decimal PriceAmount { get; private set; }

    public string PriceCurrency { get; private set; } = string.Empty;

    /// <summary>The sessions a pack's option sells, 1 to 100 (SES-001); null on a coaching plan's option.</summary>
    public int? SessionCount { get; private set; }

    public bool IsActive { get; private set; }

    /// <summary>
    /// An option the app made for one free time (SUB-023, ADR 0051): retired from the start and never put on sale, so
    /// Plans you sell never lists it and ADR 0034's slot is untouched. It never changes.
    /// </summary>
    public bool IsFreeTime { get; private set; }

    public IReadOnlyCollection<OfferEntitlement> Entitlements => entitlements;

    /// <summary>
    /// The option one free time is made on (SUB-023): its length at no price in the plan's currency, with the features
    /// of the plan it follows and their coverage as that plan has them.
    /// </summary>
    public static ProductOffer CreateFreeTime(
        Guid tenantId,
        Guid productId,
        int durationCount,
        OfferDurationUnit durationUnit,
        string currencyCode,
        IEnumerable<OfferFeatureDefinition> features)
    {
        if (FreeTimeRule.LengthProblem(durationCount, durationUnit) is { } problem)
        {
            throw new ArgumentOutOfRangeException(nameof(durationCount), problem);
        }

        var offer = new ProductOffer(
            tenantId,
            productId,
            FreeTimeRule.Label,
            durationCount,
            durationUnit,
            0m,
            currencyCode,
            features,
            sessionCount: null);
        offer.IsActive = false;
        offer.IsFreeTime = true;
        return offer;
    }

    public static ProductOffer CreateFixedDuration(
        Guid tenantId,
        Guid productId,
        string label,
        int durationCount,
        OfferDurationUnit durationUnit,
        decimal amount,
        string currencyCode,
        IEnumerable<OfferFeatureDefinition> features,
        int? sessionCount = null) =>
        new(
            tenantId,
            productId,
            label,
            durationCount,
            durationUnit,
            amount,
            currencyCode,
            features,
            sessionCount);

    /// <summary>
    /// Free's one option (SUB-019): a year of days at no price in the house's currency, covering Training beside any
    /// other plan, so the GiST exclusion never weighs it and still keeps two paid plans apart.
    /// </summary>
    public static ProductOffer CreateHouseFree(Guid tenantId, Guid productId, string currencyCode) =>
        new(
            tenantId,
            productId,
            HouseFreePlanRule.Name,
            HouseFreePlanRule.LengthInDays,
            OfferDurationUnit.Day,
            0m,
            currencyCode,
            HouseFreePlanRule.Features,
            sessionCount: null);

    public SubscriptionPeriod GetPeriod(DateOnly startDate)
    {
        var days = DurationUnit switch
        {
            OfferDurationUnit.Day => DurationCount,
            OfferDurationUnit.Week => checked(DurationCount * 7),
            _ => throw new InvalidOperationException("The offer duration unit is not supported."),
        };

        return new SubscriptionPeriod(startDate, startDate.AddDays(days));
    }

    public void EnsureActiveSlotAvailable(IEnumerable<ProductOffer> offers)
    {
        if (offers.Any(offer =>
                offer.Id != Id && offer.IsActive &&
                offer.TenantId == TenantId && offer.ProductId == ProductId &&
                offer.DurationCount == DurationCount && offer.DurationUnit == DurationUnit &&
                offer.PriceCurrency == PriceCurrency && offer.SessionCount == SessionCount))
        {
            throw new ActiveOfferSlotConflictException();
        }
    }

    public void SetAvailability(bool isActive, IEnumerable<ProductOffer> offers)
    {
        if (isActive && IsFreeTime)
        {
            throw new InvalidOperationException("Free time is never for sale.");
        }

        if (isActive)
        {
            EnsureActiveSlotAvailable(offers);
        }

        IsActive = isActive;
    }

    public ProductOffer CreatePriceReplacement(decimal amount)
    {
        if (!IsActive)
        {
            throw new InvalidOperationException("Only an active price option can have its price changed.");
        }

        var price = MoneyRules.NormalizeAmount(amount, allowZero: true);
        if (price == PriceAmount)
        {
            throw new ArgumentException("Choose a different price for this option.", nameof(amount));
        }

        return CreateFixedDuration(
            TenantId, ProductId, Label, DurationCount, DurationUnit, price, PriceCurrency,
            entitlements.Select(item => new OfferFeatureDefinition(item.Feature, item.AllowsConcurrentCoverage)),
            SessionCount);
    }
}

public sealed class ActiveOfferSlotConflictException : InvalidOperationException
{
    public ActiveOfferSlotConflictException()
        : base("This product already has an active price option for that duration and currency. Change its price, or use a separate product for another price.")
    {
    }
}

public sealed class OfferEntitlement : TenantEntity
{
    private OfferEntitlement()
    {
    }

    private OfferEntitlement(
        Guid tenantId,
        Guid offerId,
        CoachingFeature feature,
        bool allowsConcurrentCoverage)
        : base(tenantId)
    {
        OfferId = offerId;
        Feature = feature;
        AllowsConcurrentCoverage = allowsConcurrentCoverage;
    }

    public Guid OfferId { get; private set; }

    public CoachingFeature Feature { get; private set; }

    public bool AllowsConcurrentCoverage { get; private set; }

    internal static OfferEntitlement Create(
        Guid tenantId,
        Guid offerId,
        CoachingFeature feature,
        bool allowsConcurrentCoverage) =>
        new(tenantId, offerId, feature, allowsConcurrentCoverage);
}

public sealed class ClientEnrollment : TenantEntity
{
    private readonly List<EnrollmentEntitlement> entitlements = [];

    private ClientEnrollment()
    {
    }

    private ClientEnrollment(
        Guid tenantId,
        Guid clientProfileId,
        CoachingProduct product,
        ProductOffer offer,
        SubscriptionPeriod period,
        Guid commandId,
        Guid? renewedFromEnrollmentId,
        DateTimeOffset now)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || commandId == Guid.Empty)
        {
            throw new ArgumentException("Client and command ids are required.");
        }

        if (product.TenantId != tenantId || offer.TenantId != tenantId || offer.ProductId != product.Id)
        {
            throw new InvalidOperationException("Product and offer must belong to the enrollment workspace.");
        }

        ClientProfileId = clientProfileId;
        ProductId = product.Id;
        OfferId = offer.Id;
        ProductNameSnapshot = product.Name;
        OfferLabelSnapshot = offer.Label;
        PriceAmount = offer.PriceAmount;
        PriceCurrency = offer.PriceCurrency;
        SessionCountSnapshot = offer.SessionCount;
        HouseTier = product.HouseTier;
        StartDate = period.Start;
        EndDateExclusive = period.EndExclusive;
        Status = PriceAmount == 0m ? EnrollmentStatus.Active : EnrollmentStatus.PendingPayment;
        ActivatedAtUtc = PriceAmount == 0m ? now : null;
        AssignmentCommandId = commandId;
        RenewedFromEnrollmentId = renewedFromEnrollmentId;

        foreach (var entitlement in offer.Entitlements)
        {
            entitlements.Add(EnrollmentEntitlement.Create(
                tenantId,
                Id,
                clientProfileId,
                period,
                entitlement.Feature,
                !entitlement.AllowsConcurrentCoverage));
        }
    }

    public Guid ClientProfileId { get; private set; }

    public Guid ProductId { get; private set; }

    public Guid OfferId { get; private set; }

    public string ProductNameSnapshot { get; private set; } = string.Empty;

    public string OfferLabelSnapshot { get; private set; } = string.Empty;

    public decimal PriceAmount { get; private set; }

    public string PriceCurrency { get; private set; } = string.Empty;

    /// <summary>The sessions this pack was sold with (SES-002); null on a coaching plan.</summary>
    public int? SessionCountSnapshot { get; private set; }

    /// <summary>The house's tier its plan sells, copied when it was booked (SUB-019); null outside the house.</summary>
    public HouseTier? HouseTier { get; private set; }

    /// <summary>A row of the house's Free plan, which only the server writes (SUB-019).</summary>
    public bool IsHouseFree => HouseTier == Subscriptions.HouseTier.Free;

    public DateOnly StartDate { get; private set; }

    public DateOnly EndDateExclusive { get; private set; }

    public EnrollmentStatus Status { get; private set; }

    public DateTimeOffset? ActivatedAtUtc { get; private set; }

    public DateTimeOffset? PausedAtUtc { get; private set; }

    public DateTimeOffset? CancelledAtUtc { get; private set; }

    public DateTimeOffset? ExpiredAtUtc { get; private set; }

    public string? StatusReason { get; private set; }

    public Guid AssignmentCommandId { get; private set; }

    public Guid? RenewedFromEnrollmentId { get; private set; }

    /// <summary>
    /// The plan this free time follows, the paid plan or free time before it (SUB-023, ADR 0051); null on every other
    /// row. Set once with <see cref="FreeTimeGivenByUserId"/>.
    /// </summary>
    public Guid? FreeTimeFollowsEnrollmentId { get; private set; }

    /// <summary>The member of staff who gave this free time; null on every other row.</summary>
    public Guid? FreeTimeGivenByUserId { get; private set; }

    /// <summary>A free time the app made after a coaching plan (SUB-023).</summary>
    public bool IsFreeTime => FreeTimeFollowsEnrollmentId is not null;

    public IReadOnlyCollection<EnrollmentEntitlement> Entitlements => entitlements;

    public SubscriptionPeriod Period => new(StartDate, EndDateExclusive);

    public bool IsSessionPack => SessionCountSnapshot is not null;

    public static ClientEnrollment Assign(
        Guid tenantId,
        Guid clientProfileId,
        CoachingProduct product,
        ProductOffer offer,
        DateOnly startDate,
        Guid commandId,
        DateTimeOffset now,
        Guid? renewedFromEnrollmentId = null) =>
        new(
            tenantId,
            clientProfileId,
            product,
            offer,
            offer.GetPeriod(startDate),
            commandId,
            renewedFromEnrollmentId,
            now);

    /// <summary>
    /// Free time after <paramref name="follows"/> (SUB-023): a free plan under the same plan, on the option made for it,
    /// active from the moment it is given, from <paramref name="startDate"/> for the option's length. The caller has
    /// checked the plan may take it (<see cref="FreeTimeRule"/>).
    /// </summary>
    public static ClientEnrollment GiveFreeTime(
        ClientEnrollment follows,
        CoachingProduct product,
        ProductOffer offer,
        DateOnly startDate,
        Guid commandId,
        Guid givenByUserId,
        DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(follows);
        ArgumentNullException.ThrowIfNull(offer);
        if (!offer.IsFreeTime || offer.ProductId != follows.ProductId || givenByUserId == Guid.Empty)
        {
            throw new InvalidOperationException("Free time is made on its own option, under the plan it follows, by someone.");
        }

        var enrollment = new ClientEnrollment(
            follows.TenantId,
            follows.ClientProfileId,
            product,
            offer,
            offer.GetPeriod(startDate),
            commandId,
            renewedFromEnrollmentId: null,
            now)
        {
            FreeTimeFollowsEnrollmentId = follows.Id,
            FreeTimeGivenByUserId = givenByUserId,
        };
        return enrollment;
    }

    public void Activate(DateTimeOffset now)
    {
        EnsureStatus(EnrollmentStatus.PendingPayment, "Only a pending enrollment can be activated.");
        Status = EnrollmentStatus.Active;
        ActivatedAtUtc = now;
        StatusReason = null;
    }

    public void Pause(DateTimeOffset now, string reason)
    {
        EnsureNotHouseFree();
        EnsureStatus(EnrollmentStatus.Active, "Only an active enrollment can be paused.");
        Status = EnrollmentStatus.Paused;
        PausedAtUtc = now;
        StatusReason = CommercialText.Required(reason, 500, nameof(reason));
    }

    public void Resume(DateTimeOffset now)
    {
        EnsureNotHouseFree();
        EnsureStatus(EnrollmentStatus.Paused, "Only a paused enrollment can be resumed.");
        Status = EnrollmentStatus.Active;
        ActivatedAtUtc ??= now;
        PausedAtUtc = null;
        StatusReason = null;
    }

    /// <param name="relationshipEnded">
    /// The client left or was released (ADR 0027): everything that made them a current client ends, Free too. Nothing
    /// else ends Free (SUB-019).
    /// </param>
    public void Cancel(DateTimeOffset now, string reason, bool relationshipEnded = false)
    {
        if (!relationshipEnded)
        {
            EnsureNotHouseFree();
        }

        if (Status is EnrollmentStatus.Cancelled or EnrollmentStatus.Expired)
        {
            throw new InvalidOperationException("A cancelled or expired enrollment cannot be cancelled again.");
        }

        Status = EnrollmentStatus.Cancelled;
        CancelledAtUtc = now;
        StatusReason = CommercialText.Required(reason, 500, nameof(reason));
        foreach (var entitlement in entitlements)
        {
            entitlement.ReleaseOverlapLock();
        }
    }

    public void Expire(DateOnly tenantToday, DateTimeOffset now)
    {
        if (tenantToday < EndDateExclusive)
        {
            throw new InvalidOperationException("An enrollment cannot expire before its end date.");
        }

        if (Status == EnrollmentStatus.Cancelled)
        {
            throw new InvalidOperationException("A cancelled enrollment cannot transition to expired.");
        }

        Status = EnrollmentStatus.Expired;
        ExpiredAtUtc = now;
        StatusReason = null;
    }

    /// <summary>The workspace day the plan was cancelled (COACH-20); null unless it was.</summary>
    public DateOnly? CancelledOn(TimeZoneInfo workspaceZone) =>
        Status == EnrollmentStatus.Cancelled && CancelledAtUtc is { } cancelledAtUtc
            ? PaymentDay.Of(cancelledAtUtc, workspaceZone)
            : null;

    public EffectiveEnrollmentStatus GetEffectiveStatus(DateOnly tenantToday, bool relationshipBlocked)
    {
        if (relationshipBlocked)
        {
            return EffectiveEnrollmentStatus.Blocked;
        }

        if (Status == EnrollmentStatus.Cancelled)
        {
            return EffectiveEnrollmentStatus.Cancelled;
        }

        if (Status == EnrollmentStatus.Expired || tenantToday >= EndDateExclusive)
        {
            return EffectiveEnrollmentStatus.Expired;
        }

        if (Status == EnrollmentStatus.PendingPayment)
        {
            return EffectiveEnrollmentStatus.PendingPayment;
        }

        if (Status == EnrollmentStatus.Paused)
        {
            return EffectiveEnrollmentStatus.Paused;
        }

        return tenantToday < StartDate
            ? EffectiveEnrollmentStatus.Upcoming
            : EffectiveEnrollmentStatus.Active;
    }

    /// <summary>Free never pauses or ends by hand (SUB-019): a relationship block is how the house stops someone.</summary>
    private void EnsureNotHouseFree()
    {
        if (IsHouseFree)
        {
            throw new HouseFreePlanException();
        }
    }

    private void EnsureStatus(EnrollmentStatus expected, string message)
    {
        if (Status != expected)
        {
            throw new InvalidOperationException(message);
        }
    }
}

public sealed class EnrollmentEntitlement : TenantEntity
{
    private EnrollmentEntitlement()
    {
    }

    private EnrollmentEntitlement(
        Guid tenantId,
        Guid enrollmentId,
        Guid clientProfileId,
        SubscriptionPeriod period,
        CoachingFeature feature,
        bool blocksOverlap)
        : base(tenantId)
    {
        EnrollmentId = enrollmentId;
        ClientProfileId = clientProfileId;
        StartDate = period.Start;
        EndDateExclusive = period.EndExclusive;
        Feature = feature;
        BlocksOverlap = blocksOverlap;
    }

    public Guid EnrollmentId { get; private set; }

    public Guid ClientProfileId { get; private set; }

    public DateOnly StartDate { get; private set; }

    public DateOnly EndDateExclusive { get; private set; }

    public CoachingFeature Feature { get; private set; }

    public bool BlocksOverlap { get; private set; }

    internal static EnrollmentEntitlement Create(
        Guid tenantId,
        Guid enrollmentId,
        Guid clientProfileId,
        SubscriptionPeriod period,
        CoachingFeature feature,
        bool blocksOverlap) =>
        new(tenantId, enrollmentId, clientProfileId, period, feature, blocksOverlap);

    /// <summary>
    /// The one change a coverage row ever takes (SEC-5): cancelling its plan frees its dates for another plan.
    /// The <c>TR_EnrollmentEntitlements_Protect</c> trigger refuses every other update and any delete.
    /// </summary>
    internal void ReleaseOverlapLock() => BlocksOverlap = false;
}

public sealed class PaymentRecord : TenantEntity
{
    private PaymentRecord()
    {
    }

    private PaymentRecord(
        Guid tenantId,
        Guid enrollmentId,
        decimal amount,
        string currencyCode,
        DateTimeOffset receivedAtUtc,
        ManualPaymentMethod method,
        string? reference,
        string? note,
        Guid recordedByUserId,
        Guid idempotencyKey,
        DateTimeOffset now)
        : base(tenantId)
    {
        if (enrollmentId == Guid.Empty || recordedByUserId == Guid.Empty || idempotencyKey == Guid.Empty)
        {
            throw new ArgumentException("Enrollment, actor, and idempotency ids are required.");
        }

        if (!Enum.IsDefined(method))
        {
            throw new ArgumentOutOfRangeException(nameof(method));
        }

        if (receivedAtUtc > now.AddMinutes(5))
        {
            throw new ArgumentOutOfRangeException(
                nameof(receivedAtUtc),
                "A payment cannot be recorded in the future.");
        }

        EnrollmentId = enrollmentId;
        Amount = MoneyRules.NormalizeAmount(amount, allowZero: false);
        CurrencyCode = MoneyRules.NormalizeCurrency(currencyCode);
        ReceivedAtUtc = receivedAtUtc;
        Method = method;
        Reference = CommercialText.Optional(reference, 200, nameof(reference));
        Note = CommercialText.Optional(note, 2_000, nameof(note));
        RecordedByUserId = recordedByUserId;
        IdempotencyKey = idempotencyKey;
        Operation = PaymentOperation.Receipt;
        Source = PaymentSource.Manual;
    }

    public Guid EnrollmentId { get; private set; }

    public decimal Amount { get; private set; }

    public string CurrencyCode { get; private set; } = string.Empty;

    public DateTimeOffset ReceivedAtUtc { get; private set; }

    public ManualPaymentMethod Method { get; private set; }

    public string? Reference { get; private set; }

    public string? Note { get; private set; }

    public Guid RecordedByUserId { get; private set; }

    public Guid IdempotencyKey { get; private set; }

    public PaymentOperation Operation { get; private set; }

    public PaymentSource Source { get; private set; }

    public static PaymentRecord RecordManualReceipt(
        Guid tenantId,
        Guid enrollmentId,
        decimal amount,
        string currencyCode,
        DateTimeOffset receivedAtUtc,
        ManualPaymentMethod method,
        string? reference,
        string? note,
        Guid recordedByUserId,
        Guid idempotencyKey,
        DateTimeOffset now) =>
        new(
            tenantId,
            enrollmentId,
            amount,
            currencyCode,
            receivedAtUtc,
            method,
            reference,
            note,
            recordedByUserId,
            idempotencyKey,
            now);
}

/// <summary>
/// WEA-6: a receipt is entered as the workspace day the money arrived, and the server stamps its instant: now
/// when that day is today, otherwise midday of it in the workspace's time zone. The day is read back in the same
/// zone, so the coach, the owner and the server name one day whatever their own clocks say.
/// </summary>
public static class PaymentDay
{
    public const string FutureMessage = "A payment can't be received in the future.";

    public const string MissingMessage = "Choose the day it was received.";

    public static DateOnly Of(DateTimeOffset instant, TimeZoneInfo workspaceZone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, workspaceZone).DateTime);

    /// <summary>The instant to record for money received on <paramref name="receivedOn"/>; null when that day is still to come.</summary>
    public static DateTimeOffset? ReceivedAtUtc(DateOnly receivedOn, TimeZoneInfo workspaceZone, DateTimeOffset now)
    {
        var today = Of(now, workspaceZone);
        if (receivedOn > today)
        {
            return null;
        }

        if (receivedOn == today)
        {
            return now.ToUniversalTime();
        }

        var midday = DateTime.SpecifyKind(receivedOn.ToDateTime(new TimeOnly(12, 0)), DateTimeKind.Unspecified);
        return new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(midday, workspaceZone), TimeSpan.Zero);
    }
}

public sealed record OfferFeatureDefinition(
    CoachingFeature Feature,
    bool AllowsConcurrentCoverage = false);

public enum ProductKind
{
    CoachingPlan = 1,
    SessionPack = 2,
}

public enum OfferBillingModel
{
    FixedDuration = 1,
    Recurring = 2,
}

public enum OfferDurationUnit
{
    Day = 1,
    Week = 2,
}

public enum EnrollmentStatus
{
    PendingPayment = 1,
    Active = 2,
    Paused = 3,
    Cancelled = 4,
    Expired = 5,
}

public enum EffectiveEnrollmentStatus
{
    PendingPayment = 1,
    Upcoming = 2,
    Active = 3,
    Paused = 4,
    Expired = 5,
    Cancelled = 6,
    Blocked = 7,
}

public enum ManualPaymentMethod
{
    Cash = 1,
    BankTransfer = 2,
    Card = 3,
    MobileWallet = 4,
    Other = 5,
}

public enum PaymentOperation
{
    Receipt = 1,
    Refund = 2,
    Reversal = 3,
}

public enum PaymentSource
{
    Manual = 1,
    Provider = 2,
}

public static class MoneyRules
{
    public const string TwoDecimalsMessage = "Use at most two decimals.";

    public const string RangeMessage = "The money amount is outside the supported range.";

    /// <summary>
    /// What is wrong with a price or a receipt, or null when it is a valid amount (BILL-1). Money is kept to the
    /// cent: an amount with a smaller part is refused, never rounded, so the ledger holds only what was typed.
    /// </summary>
    public static string? AmountProblem(decimal amount, bool allowZero)
    {
        if (decimal.Round(amount, 2) != amount)
        {
            return TwoDecimalsMessage;
        }

        return amount < 0m || (!allowZero && amount == 0m) || amount > 999_999_999.99m ? RangeMessage : null;
    }

    public static decimal NormalizeAmount(decimal amount, bool allowZero) =>
        AmountProblem(amount, allowZero) is { } problem
            ? throw new ArgumentOutOfRangeException(nameof(amount), problem)
            : decimal.Round(amount, 2);

    public static string NormalizeCurrency(string currencyCode)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(currencyCode);
        var normalized = currencyCode.Trim().ToUpperInvariant();
        if (normalized.Length != 3 || normalized.Any(character => character is < 'A' or > 'Z'))
        {
            throw new ArgumentException("Currency must be a three-letter ISO code.", nameof(currencyCode));
        }

        return normalized;
    }
}

internal static class CommercialText
{
    public static string Required(string value, int maxLength, string parameterName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        var normalized = value.Trim();
        return normalized.Length <= maxLength
            ? normalized
            : throw new ArgumentException($"The value cannot exceed {maxLength} characters.", parameterName);
    }

    public static string? Optional(string? value, int maxLength, string parameterName)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return Required(value, maxLength, parameterName);
    }
}
