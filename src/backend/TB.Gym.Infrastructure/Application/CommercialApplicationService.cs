using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed partial class CommercialApplicationService(
    GymDbContext dbContext,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext,
    ICoachingFeatureAccessService featureAccessService,
    IOptions<NotificationEmailOptions> notificationEmailOptions,
    CoachClientScope coachClientScope,
    IClientRenewalService clientRenewal,
    HouseTierReader houseTiers)
    : ICommercialApplicationService
{
    private static readonly JsonSerializerOptions PayloadJsonOptions = new(JsonSerializerDefaults.Web);

    private readonly NotificationEmailOptions notificationEmail = notificationEmailOptions.Value;

    public async Task<ProductCatalog> ListProductsAsync(CancellationToken cancellationToken)
    {
        var currency = await dbContext.Tenants
            .Where(tenant => tenant.Id == tenantContext.TenantId)
            .Select(tenant => tenant.DefaultCurrencyCode)
            .SingleAsync(cancellationToken);
        return new ProductCatalog(currency, await LoadProductsAsync(cancellationToken));
    }

    public async Task<CommercialCommandResult> CreateProductAsync(
        CreateCoachingProductRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            ArgumentNullException.ThrowIfNull(request.InitialOffer);
            if (MoneyRules.AmountProblem(request.InitialOffer.PriceAmount, allowZero: true) is { } priceProblem)
            {
                return Invalid("priceAmount", priceProblem);
            }

            if (request.HouseTier is { } tier && await HouseTierProblemAsync(tier, cancellationToken) is { } tierProblem)
            {
                return Invalid("houseTier", tierProblem);
            }

            var currency = await ResolveCurrencyAsync(request.InitialOffer.PriceCurrency, cancellationToken);
            var product = CoachingProduct.Create(
                tenantContext.TenantId,
                request.Name,
                request.Description,
                request.Kind,
                request.HouseTier);
            CoachingProduct.EnsureNameFree(product.Id, product.Name, await ActiveProductsAsync(cancellationToken));
            var offer = CreateOffer(product, request.InitialOffer, currency);
            dbContext.CoachingProducts.Add(product);
            dbContext.ProductOffers.Add(offer);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new CommercialCommandResult(
                CommercialCommandStatus.Success,
                Product: await LoadProductAsync(product.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("product", exception.PersonMessage());
        }
        catch (ProductNameTakenException exception)
        {
            return Conflict(ProductNameTakenCode, exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (IsProductNameViolation(exception))
        {
            return Conflict(ProductNameTakenCode, new ProductNameTakenException(request.Name.Trim()).Message);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("product_conflict", "A product with conflicting data already exists.");
        }
    }

    public async Task<CommercialCommandResult> UpdateProductAsync(
        Guid productId,
        UpdateCoachingProductRequest request,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.CoachingProducts.SingleOrDefaultAsync(
            item => item.Id == productId,
            cancellationToken);
        if (product is null)
        {
            return NotFound();
        }

        if (product.IsHouseFree)
        {
            return HouseFreePlanConflict();
        }

        try
        {
            dbContext.Entry(product).Property(item => item.Version).OriginalValue = request.Version;
            if (product.ClaimsName(request.Name, request.IsActive))
            {
                CoachingProduct.EnsureNameFree(product.Id, request.Name, await ActiveProductsAsync(cancellationToken));
            }

            product.Update(request.Name, request.Description, request.IsActive);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new CommercialCommandResult(
                CommercialCommandStatus.Success,
                Product: await LoadProductAsync(product.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("product", exception.PersonMessage());
        }
        catch (ProductNameTakenException exception)
        {
            return Conflict(ProductNameTakenCode, exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("concurrency_conflict", "The product was changed by another request.");
        }
        catch (DbUpdateException exception) when (IsProductNameViolation(exception))
        {
            return Conflict(ProductNameTakenCode, new ProductNameTakenException(request.Name.Trim()).Message);
        }
    }

    /// <summary>The plans for sale in the workspace, read for the name rule (BILL-7).</summary>
    private Task<List<CoachingProduct>> ActiveProductsAsync(CancellationToken cancellationToken) =>
        dbContext.CoachingProducts.AsNoTracking().Where(item => item.IsActive).ToListAsync(cancellationToken);

    /// <summary>
    /// Why a plan the staff make may not carry <paramref name="tier"/> (SUB-019), or null when it may: Pro+ and Max,
    /// in the house alone. Free is made with the house, by the server.
    /// </summary>
    private async Task<string?> HouseTierProblemAsync(HouseTier tier, CancellationToken cancellationToken)
    {
        if (tier is not (HouseTier.ProPlus or HouseTier.Max))
        {
            return "Choose Pro+ or Max. Free is TB Gym's own plan, made with its coaching space.";
        }

        return await dbContext.Tenants.AsNoTracking()
            .AnyAsync(tenant => tenant.Id == tenantContext.TenantId && tenant.IsHouse, cancellationToken)
            ? null
            : "Only TB Gym's own coaching space sells plans with a tier.";
    }

    /// <summary>Whether a plan is the house's Free, which only the server writes (SUB-019).</summary>
    private Task<bool> IsHouseFreeProductAsync(Guid productId, CancellationToken cancellationToken) =>
        dbContext.CoachingProducts.AsNoTracking()
            .AnyAsync(item => item.Id == productId && item.HouseTier == HouseTier.Free, cancellationToken);

    private static CommercialCommandResult HouseFreePlanConflict() =>
        Conflict(HouseFreePlanException.Code, new HouseFreePlanException().Message);

    private const string ProductNameTakenCode = "product_name_taken";

    private static bool IsProductNameViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneActiveProductPerName,
        };

    public async Task<CommercialCommandResult> AddOfferAsync(
        Guid productId,
        CreateProductOfferRequest request,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.CoachingProducts.SingleOrDefaultAsync(
            item => item.Id == productId,
            cancellationToken);
        if (product is null)
        {
            return NotFound();
        }

        if (product.IsHouseFree)
        {
            return HouseFreePlanConflict();
        }

        if (MoneyRules.AmountProblem(request.PriceAmount, allowZero: true) is { } priceProblem)
        {
            return Invalid("priceAmount", priceProblem);
        }

        try
        {
            var currency = await ResolveCurrencyAsync(request.PriceCurrency, cancellationToken);
            var offer = CreateOffer(product, request, currency);
            offer.EnsureActiveSlotAvailable(await ActiveOffersAsync(product.Id, cancellationToken));
            dbContext.ProductOffers.Add(offer);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new CommercialCommandResult(
                CommercialCommandStatus.Success,
                Product: await LoadProductAsync(product.Id, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("offer", exception.PersonMessage());
        }
        catch (ActiveOfferSlotConflictException)
        {
            return ActiveOfferConflict();
        }
        catch (DbUpdateException exception) when (IsActiveOfferSlotViolation(exception))
        {
            return ActiveOfferConflict();
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("offer_conflict", "The offer conflicts with an existing offer.");
        }
    }

    public async Task<CommercialCommandResult> SetOfferAvailabilityAsync(
        Guid offerId,
        SetOfferAvailabilityRequest request,
        CancellationToken cancellationToken)
    {
        var offer = await dbContext.ProductOffers.SingleOrDefaultAsync(
            item => item.Id == offerId,
            cancellationToken);
        if (offer is null)
        {
            return NotFound();
        }

        if (await IsHouseFreeProductAsync(offer.ProductId, cancellationToken))
        {
            return HouseFreePlanConflict();
        }

        try
        {
            dbContext.Entry(offer).Property(item => item.Version).OriginalValue = request.Version;
            offer.SetAvailability(
                request.IsActive,
                request.IsActive ? await ActiveOffersAsync(offer.ProductId, cancellationToken) : []);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new CommercialCommandResult(
                CommercialCommandStatus.Success,
                Product: await LoadProductAsync(offer.ProductId, cancellationToken));
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("concurrency_conflict", "The offer was changed by another request.");
        }
        catch (ActiveOfferSlotConflictException)
        {
            return ActiveOfferConflict();
        }
        catch (DbUpdateException exception) when (IsActiveOfferSlotViolation(exception))
        {
            return ActiveOfferConflict();
        }
    }

    public async Task<CommercialCommandResult> ChangeOfferPriceAsync(
        Guid offerId,
        ChangeProductOfferPriceRequest request,
        CancellationToken cancellationToken)
    {
        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "A non-empty idempotency key is required.");
        }

        if (MoneyRules.AmountProblem(request.PriceAmount, allowZero: true) is { } priceProblem)
        {
            return Invalid("priceAmount", priceProblem);
        }

        var price = MoneyRules.NormalizeAmount(request.PriceAmount, allowZero: true);
        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                // A price change and a restore serialize on the source's version. Re-read the
                // command after the lock so an identical simultaneous retry returns its winner.
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM subscriptions.\"ProductOffers\" WHERE \"TenantId\" = {tenantContext.TenantId} AND \"Id\" = {offerId} FOR UPDATE",
                    cancellationToken);
                var prior = await dbContext.OfferPriceChanges.AsNoTracking()
                    .SingleOrDefaultAsync(item => item.IdempotencyKey == request.IdempotencyKey, cancellationToken);
                if (prior is not null)
                {
                    return await PriceChangeReplayAsync(prior, offerId, price, request.Version, cancellationToken);
                }

                var source = await dbContext.ProductOffers.Include(item => item.Entitlements)
                    .SingleOrDefaultAsync(item => item.Id == offerId, cancellationToken);
                if (source is null)
                {
                    return NotFound();
                }

                if (await IsHouseFreeProductAsync(source.ProductId, cancellationToken))
                {
                    return HouseFreePlanConflict();
                }

                if (source.Version != request.Version)
                {
                    return Conflict("concurrency_conflict", "This price option changed since you opened it. Reload the product and try again.");
                }

                var replacement = source.CreatePriceReplacement(price);
                replacement.EnsureActiveSlotAvailable(
                    (await ActiveOffersAsync(source.ProductId, cancellationToken)).Where(item => item.Id != source.Id));
                source.SetAvailability(false, []);
                // Release the unique slot before inserting its replacement, inside one transaction.
                await dbContext.SaveChangesAsync(cancellationToken);
                dbContext.ProductOffers.Add(replacement);
                dbContext.OfferPriceChanges.Add(OfferPriceChange.Record(
                    source, replacement, request.Version, request.IdempotencyKey));
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return new CommercialCommandResult(
                    CommercialCommandStatus.Success,
                    Product: await LoadProductAsync(source.ProductId, cancellationToken));
            }
            catch (ArgumentException exception)
            {
                return Invalid("priceAmount", exception.PersonMessage());
            }
            catch (ActiveOfferSlotConflictException)
            {
                return ActiveOfferConflict();
            }
            catch (InvalidOperationException exception)
            {
                return Invalid("offer", exception.PersonMessage());
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("concurrency_conflict", "This price option changed since you opened it. Reload the product and try again.");
            }
            catch (DbUpdateException exception) when (IsUniqueViolation(exception))
            {
                await transaction.RollbackAsync(cancellationToken);
                await transaction.DisposeAsync();
                dbContext.ChangeTracker.Clear();
                var prior = await dbContext.OfferPriceChanges.AsNoTracking()
                    .SingleOrDefaultAsync(item => item.IdempotencyKey == request.IdempotencyKey, cancellationToken);
                if (prior is not null)
                {
                    return await PriceChangeReplayAsync(prior, offerId, price, request.Version, cancellationToken);
                }

                return IsActiveOfferSlotViolation(exception)
                    ? ActiveOfferConflict()
                    : Conflict("offer_conflict", "The price change conflicts with an earlier request. Reload the product and try again.");
            }
        });
    }

    private async Task<CommercialCommandResult> PriceChangeReplayAsync(
        OfferPriceChange prior, Guid sourceOfferId, decimal price, uint version, CancellationToken cancellationToken)
    {
        if (!prior.Matches(sourceOfferId, price, version))
        {
            return Conflict("idempotency_key_reused", "This price-change key was already used for another request.");
        }

        var productId = await dbContext.ProductOffers.AsNoTracking()
            .Where(item => item.Id == prior.ReplacementOfferId)
            .Select(item => item.ProductId).SingleAsync(cancellationToken);
        return new CommercialCommandResult(
            CommercialCommandStatus.Success, Product: await LoadProductAsync(productId, cancellationToken));
    }

    private Task<List<ProductOffer>> ActiveOffersAsync(Guid productId, CancellationToken cancellationToken) =>
        dbContext.ProductOffers.AsNoTracking()
            .Where(item => item.ProductId == productId && item.IsActive)
            .ToListAsync(cancellationToken);

    private static CommercialCommandResult ActiveOfferConflict() =>
        Conflict("active_offer_slot_conflict", new ActiveOfferSlotConflictException().Message);

    private static bool IsActiveOfferSlotViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: DatabaseConstraintNames.OneActiveOfferPerDurationAndCurrency,
        };

    public async Task<ClientCommercialOverview?> GetClientOverviewAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var exists = await dbContext.ClientProfiles.AnyAsync(
            item => item.Id == clientProfileId,
            cancellationToken);
        return exists
            ? await BuildOverviewAsync(clientProfileId, cancellationToken)
            : null;
    }

    public Task<CommercialCommandResult> AssignAsync(
        Guid clientProfileId,
        AssignProductRequest request,
        CancellationToken cancellationToken) =>
        AssignCoreAsync(
            clientProfileId,
            request.OfferId,
            request.StartDate,
            request.IdempotencyKey,
            renewedFromEnrollmentId: null,
            cancellationToken);

    public async Task<CommercialCommandResult> RecordManualPaymentAsync(
        Guid enrollmentId,
        RecordManualPaymentRequest request,
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } actorId ||
            await IsOutsideCoachScopeAsync(enrollmentId, cancellationToken))
        {
            return NotFound();
        }

        if (MoneyRules.AmountProblem(request.Amount, allowZero: false) is { } amountProblem)
        {
            return Invalid("amount", amountProblem);
        }

        // A body without the day binds to 0001-01-01; an older screen that still sends an instant lands here.
        if (request.ReceivedOn == default)
        {
            return Invalid("receivedOn", PaymentDay.MissingMessage);
        }

        var (zone, _) = await GetWorkspaceDayAsync(cancellationToken);
        if (PaymentDay.ReceivedAtUtc(request.ReceivedOn, zone, clock.UtcNow) is not { } receivedAtUtc)
        {
            return Invalid("receivedOn", PaymentDay.FutureMessage);
        }

        var priorPayment = await dbContext.PaymentRecords
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.IdempotencyKey == request.IdempotencyKey, cancellationToken);
        if (priorPayment is not null)
        {
            return PaymentMatchesRequest(priorPayment, enrollmentId, request, zone)
                ? await EnrollmentSuccessAsync(enrollmentId, cancellationToken)
                : Conflict("idempotency_key_reused", "The payment idempotency key was already used for another operation.");
        }

        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                await dbContext.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM subscriptions.\"ClientEnrollments\" WHERE \"TenantId\" = {tenantContext.TenantId} AND \"Id\" = {enrollmentId} FOR UPDATE",
                    cancellationToken);

                var racedPayment = await dbContext.PaymentRecords
                    .AsNoTracking()
                    .SingleOrDefaultAsync(
                        item => item.IdempotencyKey == request.IdempotencyKey,
                        cancellationToken);
                if (racedPayment is not null)
                {
                    return PaymentMatchesRequest(racedPayment, enrollmentId, request, zone)
                        ? await EnrollmentSuccessAsync(enrollmentId, cancellationToken)
                        : Conflict(
                            "idempotency_key_reused",
                            "The payment idempotency key was already used for another operation.");
                }

                var enrollment = await dbContext.ClientEnrollments
                    .Include(item => item.Entitlements)
                    .SingleOrDefaultAsync(item => item.Id == enrollmentId, cancellationToken);
                if (enrollment is null)
                {
                    return NotFound();
                }

                if (enrollment.IsHouseFree)
                {
                    return HouseFreePlanConflict();
                }

                var refusal = await ApplyReceiptAsync(
                    enrollment,
                    new ReceiptEntry(
                        request.Amount,
                        request.CurrencyCode,
                        receivedAtUtc,
                        request.Method,
                        request.Reference,
                        request.Note,
                        request.IdempotencyKey),
                    actorId,
                    cancellationToken);
                if (refusal is not null)
                {
                    return refusal;
                }

                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return await EnrollmentSuccessAsync(enrollment.Id, cancellationToken);
            }
            catch (ArgumentException exception)
            {
                return Invalid("payment", exception.PersonMessage());
            }
            catch (InvalidOperationException exception)
            {
                return Invalid("enrollment", exception.PersonMessage());
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("concurrency_conflict", "The enrollment changed while payment was being recorded.");
            }
            catch (DbUpdateException exception) when (IsUniqueViolation(exception))
            {
                return Conflict("payment_conflict", "The payment was already recorded or conflicted with another request.");
            }
        });
    }

    /// <summary>
    /// A receipt on a plan already locked by the caller, inside the caller's transaction. The exact price opens the
    /// plan (SUB-008), and a pack's sessions with it (SES-003). Null when it was taken, else the refusal.
    /// </summary>
    private async Task<CommercialCommandResult?> ApplyReceiptAsync(
        ClientEnrollment enrollment,
        ReceiptEntry receipt,
        Guid actorId,
        CancellationToken cancellationToken)
    {
        var tenantToday = await GetTenantTodayAsync(cancellationToken);
        if (tenantToday >= enrollment.EndDateExclusive)
        {
            return Invalid("enrollment", "An expired enrollment cannot receive a payment.");
        }

        if (enrollment.Status != EnrollmentStatus.PendingPayment)
        {
            return Invalid("enrollment", "Only a pending-payment enrollment can receive a manual payment.");
        }

        var currency = MoneyRules.NormalizeCurrency(receipt.CurrencyCode);
        if (!string.Equals(currency, enrollment.PriceCurrency, StringComparison.Ordinal))
        {
            return Invalid(
                "currencyCode",
                "Phase 2 payments must use the enrollment price currency; cross-currency settlement requires an explicit FX record.");
        }

        var amount = MoneyRules.NormalizeAmount(receipt.Amount, allowZero: false);
        var paidAmount = await PaidAmountAsync(enrollment.Id, cancellationToken);
        var balance = enrollment.PriceAmount - paidAmount;
        if (amount > balance)
        {
            return Invalid("amount", "The payment cannot exceed the outstanding enrollment balance.");
        }

        var payment = PaymentRecord.RecordManualReceipt(
            enrollment.TenantId,
            enrollment.Id,
            amount,
            currency,
            receipt.ReceivedAtUtc,
            receipt.Method,
            receipt.Reference,
            receipt.Note,
            actorId,
            receipt.IdempotencyKey,
            clock.UtcNow);
        dbContext.PaymentRecords.Add(payment);

        if (paidAmount + amount == enrollment.PriceAmount)
        {
            enrollment.Activate(clock.UtcNow);
            IssueSessions(enrollment, tenantToday);
            await CancelScheduledNotificationsAsync(
                enrollment.Id,
                CommercialNotificationKind.PaymentRequired,
                cancellationToken);

            var context = await GetNotificationContextAsync(enrollment.ClientProfileId, cancellationToken);
            ScheduleImmediate(
                enrollment,
                context,
                CommercialNotificationKind.EnrollmentActivated,
                "activated");
        }

        return null;
    }

    private async Task<decimal> PaidAmountAsync(Guid enrollmentId, CancellationToken cancellationToken) =>
        await dbContext.PaymentRecords
            .Where(item =>
                item.EnrollmentId == enrollmentId &&
                item.Operation == PaymentOperation.Receipt)
            .SumAsync(item => (decimal?)item.Amount, cancellationToken) ?? 0m;

    public async Task<CommercialCommandResult> RenewAsync(
        Guid enrollmentId,
        RenewEnrollmentRequest request,
        CancellationToken cancellationToken)
    {
        var source = await dbContext.ClientEnrollments
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == enrollmentId, cancellationToken);
        if (source is null || await coachClientScope.ExcludesFromManagingAsync(source.ClientProfileId, cancellationToken))
        {
            return NotFound();
        }

        await coachClientScope.EnsureNotReleasedAsync(source.ClientProfileId, cancellationToken);
        if (source.IsHouseFree)
        {
            return HouseFreePlanConflict();
        }

        var offerProductId = await dbContext.ProductOffers
            .Where(item => item.Id == request.OfferId)
            .Select(item => (Guid?)item.ProductId)
            .SingleOrDefaultAsync(cancellationToken);
        if (offerProductId is null)
        {
            return NotFound();
        }

        if (offerProductId != source.ProductId)
        {
            return Invalid("offerId", "A renewal offer must belong to the original coaching product.");
        }

        return await AssignCoreAsync(
            source.ClientProfileId,
            request.OfferId,
            request.StartDate,
            request.IdempotencyKey,
            source.Id,
            cancellationToken);
    }

    public Task<CommercialCommandResult> PauseAsync(
        Guid enrollmentId,
        ChangeEnrollmentStatusRequest request,
        CancellationToken cancellationToken) =>
        ChangeStatusAsync(
            enrollmentId,
            request.Version,
            enrollment => enrollment.Pause(clock.UtcNow, request.Reason),
            cancelNotifications: false,
            cancellationToken);

    public Task<CommercialCommandResult> ResumeAsync(
        Guid enrollmentId,
        ResumeEnrollmentRequest request,
        CancellationToken cancellationToken) =>
        ChangeStatusAsync(
            enrollmentId,
            request.Version,
            enrollment => enrollment.Resume(clock.UtcNow),
            cancelNotifications: false,
            cancellationToken);

    public Task<CommercialCommandResult> CancelAsync(
        Guid enrollmentId,
        ChangeEnrollmentStatusRequest request,
        CancellationToken cancellationToken) =>
        ChangeStatusAsync(
            enrollmentId,
            request.Version,
            enrollment => enrollment.Cancel(clock.UtcNow, request.Reason),
            cancelNotifications: true,
            cancellationToken);

    public async Task<IReadOnlyList<FeatureAccessDecision>?> GetSelfAccessAsync(
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return null;
        }

        var clientId = await dbContext.ClientProfiles
            .CurrentFor(userId)
            .Select(item => (Guid?)item.Id)
            .SingleOrDefaultAsync(cancellationToken);
        return clientId is null
            ? null
            : await featureAccessService.EvaluateAllAsync(
                tenantContext.TenantId,
                clientId.Value,
                cancellationToken);
    }

    /// <summary>
    /// The client's own plans (SUB-017). A returning client reads their new profile's alone: the plans of the
    /// profile before it stay with it (ADR 0027).
    /// </summary>
    public async Task<OwnPlansView?> GetOwnPlansAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return null;
        }

        var client = await dbContext.ClientProfiles
            .AsNoTracking()
            .CurrentFor(userId)
            .Select(item => new { item.Id, item.IsCoachBlocked, item.AssignedCoachUserId })
            .SingleOrDefaultAsync(cancellationToken);
        if (client is null)
        {
            return null;
        }

        var enrollments = await dbContext.ClientEnrollments
            .AsNoTracking()
            .Include(item => item.Entitlements)
            .Where(item => item.ClientProfileId == client.Id)
            .ToListAsync(cancellationToken);
        var (zone, today) = await GetWorkspaceDayAsync(cancellationToken);
        var renewal = await clientRenewal.GetOwnStatusAsync(cancellationToken);
        // The house's Free never ends, so it stands apart and never reads as a plan with a last day (SUB-019).
        var free = enrollments.Where(item => item.IsHouseFree).ToArray();
        var shown = OwnPlans.Shown([.. enrollments.Where(item => !item.IsHouseFree)], today, zone, renewal?.PlanId);
        var packs = await LoadSessionPacksAsync(shown, today, zone, cancellationToken);
        var coachName = packs.Count == 0
            ? null
            : await dbContext.Users
                .AsNoTracking()
                .Where(user => user.Id == client.AssignedCoachUserId)
                .Select(user => user.DisplayName)
                .SingleOrDefaultAsync(cancellationToken);
        var productIds = shown.Select(item => item.ProductId).ToArray();
        var descriptions = await dbContext.CoachingProducts
            .AsNoTracking()
            .Where(item => productIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Description, cancellationToken);
        return new OwnPlansView(
            today,
            shown
                .Select(plan => new OwnPlanView(
                    plan.Id,
                    plan.ProductNameSnapshot,
                    plan.OfferLabelSnapshot,
                    descriptions.GetValueOrDefault(plan.ProductId),
                    plan.StartDate,
                    plan.EndDateExclusive.AddDays(-1),
                    plan.CancelledOn(zone),
                    OwnPlans.StatusOf(plan, today, client.IsCoachBlocked),
                    plan.Entitlements.Select(item => item.Feature).Order().ToArray(),
                    packs.TryGetValue(plan.Id, out var pack) ? OwnPlans.SessionsOf(pack) : null))
                .ToArray(),
            string.IsNullOrWhiteSpace(coachName) ? null : coachName,
            renewal,
            await houseTiers.TierAsync(client.Id, cancellationToken),
            OwnPlans.FreeOf(free, today, client.IsCoachBlocked));
    }

    private async Task<CommercialCommandResult> AssignCoreAsync(
        Guid clientProfileId,
        Guid offerId,
        DateOnly startDate,
        Guid idempotencyKey,
        Guid? renewedFromEnrollmentId,
        CancellationToken cancellationToken)
    {
        if (idempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "An idempotency key is required.");
        }

        var existing = await dbContext.ClientEnrollments
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.AssignmentCommandId == idempotencyKey, cancellationToken);
        if (existing is not null)
        {
            return AssignmentMatchesRequest(
                existing,
                clientProfileId,
                offerId,
                startDate,
                renewedFromEnrollmentId)
                ? await EnrollmentSuccessAsync(existing.Id, cancellationToken)
                : Conflict("idempotency_key_reused", "The assignment idempotency key was already used for another operation.");
        }

        var client = await dbContext.ClientProfiles
            .SingleOrDefaultAsync(item => item.Id == clientProfileId, cancellationToken);
        if (client?.UserId is not { })
        {
            return NotFound();
        }

        var offer = await dbContext.ProductOffers
            .Include(item => item.Entitlements)
            .SingleOrDefaultAsync(item => item.Id == offerId, cancellationToken);
        if (offer is null)
        {
            return NotFound();
        }

        var product = await dbContext.CoachingProducts.SingleOrDefaultAsync(
            item => item.Id == offer.ProductId,
            cancellationToken);
        if (product is null)
        {
            return NotFound();
        }

        // Free starts and renews by itself (SUB-019): nobody books it by hand, nor renews a row of it.
        if (product.IsHouseFree)
        {
            return HouseFreePlanConflict();
        }

        // Max is booked from the trainee's ask alone, where its places are counted under the house's lock (SUB-021).
        if (product.HouseTier == HouseTier.Max)
        {
            return Conflict(HousePlanAskCodes.MaxByAsk, MaxPlanRule.ByAskRefusal);
        }

        if (!product.IsActive || !offer.IsActive)
        {
            return Invalid("offerId", "Only an active product and offer can be assigned.");
        }

        try
        {
            var enrollment = ClientEnrollment.Assign(
                tenantContext.TenantId,
                clientProfileId,
                product,
                offer,
                startDate,
                idempotencyKey,
                clock.UtcNow,
                renewedFromEnrollmentId);
            var tenantToday = await GetTenantTodayAsync(cancellationToken);
            if (enrollment.EndDateExclusive <= tenantToday)
            {
                return Invalid("startDate", "The assigned service period must end after today in the workspace time zone.");
            }

            var blockingFeatures = offer.Entitlements
                .Where(item => !item.AllowsConcurrentCoverage)
                .Select(item => item.Feature)
                .ToArray();
            var overlap = await EnrollmentOverlapConflictAsync(
                clientProfileId, blockingFeatures, startDate, enrollment.EndDateExclusive, cancellationToken);
            if (overlap is not null)
            {
                return overlap;
            }

            dbContext.ClientEnrollments.Add(enrollment);
            if (enrollment.Status == EnrollmentStatus.Active)
            {
                IssueSessions(enrollment, tenantToday);
            }

            var notificationContext = await GetNotificationContextAsync(clientProfileId, cancellationToken);
            // A trainee whom nobody coaches waits for TB Gym, not a coach, to have the payment (CLI-026, NOT-006); read
            // only for a plan that waits for one, since a session pack keeps its own words (SES-009).
            var paymentToTrainee = enrollment.Status == EnrollmentStatus.PendingPayment &&
                enrollment.SessionCountSnapshot is null &&
                await houseTiers.UncoachedTraineeAsync(clientProfileId, client.IsSelfDirected, cancellationToken);
            ScheduleEnrollmentNotifications(enrollment, notificationContext, paymentToTrainee);
            if (renewedFromEnrollmentId is not null)
            {
                ScheduleImmediate(
                    enrollment,
                    notificationContext,
                    CommercialNotificationKind.EnrollmentRenewed,
                    "renewed");
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return await EnrollmentSuccessAsync(enrollment.Id, cancellationToken);
        }
        catch (ArgumentException exception)
        {
            return Invalid("assignment", exception.PersonMessage());
        }
        catch (OverflowException)
        {
            return Invalid("startDate", "The offer duration produces an unsupported date range.");
        }
        catch (DbUpdateException exception) when (
            IsExclusionViolation(exception) || IsUniqueViolation(exception))
        {
            dbContext.ChangeTracker.Clear();
            var racedEnrollment = await dbContext.ClientEnrollments
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    item => item.AssignmentCommandId == idempotencyKey,
                    cancellationToken);
            if (racedEnrollment is not null)
            {
                return AssignmentMatchesRequest(
                    racedEnrollment,
                    clientProfileId,
                    offerId,
                    startDate,
                    renewedFromEnrollmentId)
                    ? await EnrollmentSuccessAsync(racedEnrollment.Id, cancellationToken)
                    : Conflict(
                        "idempotency_key_reused",
                        "The assignment idempotency key was already used for another operation.");
            }

            if (IsExclusionViolation(exception))
            {
                var overlap = await EnrollmentOverlapConflictAsync(
                    clientProfileId,
                    offer.Entitlements.Where(item => !item.AllowsConcurrentCoverage).Select(item => item.Feature).ToArray(),
                    startDate, offer.GetPeriod(startDate).EndExclusive, cancellationToken);
                return overlap ?? Conflict("entitlement_overlap", "Another plan already covers some of these dates. Reload the client to check its dates.");
            }

            return Conflict("assignment_conflict", "The assignment was already created or conflicts with another request.");
        }
    }

    private async Task<CommercialCommandResult?> EnrollmentOverlapConflictAsync(
        Guid clientProfileId, CoachingFeature[] features, DateOnly start, DateOnly endExclusive,
        CancellationToken cancellationToken)
    {
        if (features.Length == 0)
        {
            return null;
        }

        var overlap = await (
            from entitlement in dbContext.EnrollmentEntitlements.AsNoTracking()
            join enrollment in dbContext.ClientEnrollments.AsNoTracking() on entitlement.EnrollmentId equals enrollment.Id
            where entitlement.ClientProfileId == clientProfileId && entitlement.BlocksOverlap &&
                  features.Contains(entitlement.Feature) && entitlement.StartDate < endExclusive && start < entitlement.EndDateExclusive
            orderby enrollment.StartDate, enrollment.Id
            select new { enrollment.ProductNameSnapshot, enrollment.StartDate, enrollment.EndDateExclusive })
            .FirstOrDefaultAsync(cancellationToken);
        if (overlap is null)
        {
            return null;
        }

        var name = await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.Id == clientProfileId).Select(item => item.FirstName).SingleAsync(cancellationToken);
        return Conflict("entitlement_overlap",
            $"{name} already has {overlap.ProductNameSnapshot} from {CoachDate(overlap.StartDate)} to {CoachDate(overlap.EndDateExclusive.AddDays(-1))}. Start on {CoachDate(overlap.EndDateExclusive)} or later, or cancel that plan first.");
    }

    private static string CoachDate(DateOnly date) =>
        date.ToString("ddd d MMM yyyy", System.Globalization.CultureInfo.InvariantCulture);

    private async Task<CommercialCommandResult> ChangeStatusAsync(
        Guid enrollmentId,
        uint version,
        Action<ClientEnrollment> transition,
        bool cancelNotifications,
        CancellationToken cancellationToken)
    {
        var enrollment = await dbContext.ClientEnrollments
            .Include(item => item.Entitlements)
            .SingleOrDefaultAsync(item => item.Id == enrollmentId, cancellationToken);
        if (enrollment is null || await coachClientScope.ExcludesFromManagingAsync(enrollment.ClientProfileId, cancellationToken))
        {
            return NotFound();
        }

        await coachClientScope.EnsureNotReleasedAsync(enrollment.ClientProfileId, cancellationToken);
        if (enrollment.IsHouseFree)
        {
            return HouseFreePlanConflict();
        }

        try
        {
            if (await GetTenantTodayAsync(cancellationToken) >= enrollment.EndDateExclusive)
            {
                return Invalid("enrollment", "An expired enrollment cannot change to the requested status.");
            }

            dbContext.Entry(enrollment).Property(item => item.Version).OriginalValue = version;
            transition(enrollment);
            if (cancelNotifications)
            {
                await CancelScheduledNotificationsAsync(enrollment.Id, kind: null, cancellationToken);
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return await EnrollmentSuccessAsync(enrollment.Id, cancellationToken);
        }
        catch (ArgumentException exception)
        {
            return Invalid("reason", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("status", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("concurrency_conflict", "The enrollment was changed by another request.");
        }
    }

    private ProductOffer CreateOffer(
        CoachingProduct product,
        CreateProductOfferRequest request,
        string currency)
    {
        ArgumentNullException.ThrowIfNull(request.Features);
        if (request.Features.Count != request.Features.Select(item => item.Feature).Distinct().Count())
        {
            throw new ArgumentException("Each coaching feature may appear only once.", nameof(request));
        }

        // Max is TB Gym coaching the trainee: every option covers the four things a coach's client gets (notes plan N9c5).
        if (product.HouseTier == HouseTier.Max &&
            !MaxPlanRule.CoversItsFour(request.Features.Select(item => item.Feature)))
        {
            throw new ArgumentException(MaxPlanRule.FeaturesRefusal, nameof(request));
        }

        var isPack = product.Kind == ProductKind.SessionPack;
        if (isPack != request.SessionCount is not null)
        {
            throw new ArgumentException(
                isPack ? "Say how many sessions this price sells." : "Only a session pack counts sessions.",
                nameof(request));
        }

        var features = request.Features.Select(item =>
            new OfferFeatureDefinition(item.Feature, item.AllowsConcurrentCoverage));
        return ProductOffer.CreateFixedDuration(
            tenantContext.TenantId,
            product.Id,
            request.Label,
            request.DurationCount,
            request.DurationUnit,
            request.PriceAmount,
            currency,
            isPack ? SessionPackRules.PackFeatures(features) : features,
            request.SessionCount);
    }

    private async Task<string> ResolveCurrencyAsync(
        string? requestedCurrency,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(requestedCurrency))
        {
            return MoneyRules.NormalizeCurrency(requestedCurrency);
        }

        return await dbContext.Tenants
            .Where(tenant => tenant.Id == tenantContext.TenantId)
            .Select(tenant => tenant.DefaultCurrencyCode)
            .SingleAsync(cancellationToken);
    }

    private async Task<IReadOnlyList<CoachingProductView>> LoadProductsAsync(
        CancellationToken cancellationToken)
    {
        var products = await dbContext.CoachingProducts
            .AsNoTracking()
            .OrderByDescending(item => item.IsActive)
            .ThenBy(item => item.Name)
            .ToListAsync(cancellationToken);
        var offers = await dbContext.ProductOffers
            .AsNoTracking()
            .Include(item => item.Entitlements)
            .OrderByDescending(item => item.CreatedAtUtc)
            .ToListAsync(cancellationToken);
        var clients = await LoadPlanClientsAsync(null, cancellationToken);
        var replacements = await LoadReplacementsAsync(null, cancellationToken);

        return products
            .Select(product => ToProductView(
                product,
                offers.Where(offer => offer.ProductId == product.Id).ToArray(),
                clients,
                replacements))
            .ToArray();
    }

    /// <summary>Which option each Change price put in another's place (ADR 0034), the newest first.</summary>
    private async Task<IReadOnlyList<OfferReplacement>> LoadReplacementsAsync(
        Guid? productId,
        CancellationToken cancellationToken)
    {
        var changes = dbContext.OfferPriceChanges.AsNoTracking();
        if (productId is { } id)
        {
            changes = changes.Where(change => dbContext.ProductOffers.Any(offer =>
                offer.Id == change.SourceOfferId && offer.ProductId == id));
        }

        return await changes
            .OrderByDescending(change => change.CreatedAtUtc)
            .Select(change => new OfferReplacement(change.SourceOfferId, change.ReplacementOfferId))
            .ToListAsync(cancellationToken);
    }

    /// <summary>
    /// An option and every option it replaced through Change price, however many times the price changed
    /// (COACH-2). A replacement is always a new option, so the links never loop; the set guards anyway.
    /// </summary>
    private static HashSet<Guid> Lineage(Guid offerId, IReadOnlyList<OfferReplacement> replacements)
    {
        var lineage = new HashSet<Guid> { offerId };
        var pending = new Stack<Guid>([offerId]);
        while (pending.TryPop(out var current))
        {
            foreach (var change in replacements.Where(item => item.ReplacementOfferId == current))
            {
                if (lineage.Add(change.SourceOfferId))
                {
                    pending.Push(change.SourceOfferId);
                }
            }
        }

        return lineage;
    }

    private sealed record OfferReplacement(Guid SourceOfferId, Guid ReplacementOfferId);

    /// <summary>
    /// SUB-015: the caller's clients (ADR 0026; never a former client) with an enrollment that is neither
    /// cancelled nor expired and has not ended by the workspace's today, on each price option.
    /// </summary>
    private async Task<IReadOnlyList<PlanClient>> LoadPlanClientsAsync(
        Guid? productId,
        CancellationToken cancellationToken)
    {
        var today = (await WorkspaceCalendarReader.ReadAsync(
            dbContext,
            clock,
            tenantContext.TenantId,
            cancellationToken)).Today;
        var enrollments = dbContext.ClientEnrollments.AsNoTracking().Where(item =>
            item.Status != EnrollmentStatus.Cancelled &&
            item.Status != EnrollmentStatus.Expired &&
            item.EndDateExclusive > today);
        if (productId is { } id)
        {
            enrollments = enrollments.Where(item => item.ProductId == id);
        }

        var clients = dbContext.ClientProfiles.AsNoTracking().Where(client => client.ReleasedAtUtc == null);
        if (await coachClientScope.RestrictedCoachUserIdAsync(cancellationToken) is { } coachUserId)
        {
            clients = clients.Where(client => client.AssignedCoachUserId == coachUserId);
        }

        var rows = await enrollments
            .Join(
                clients,
                enrollment => new { enrollment.TenantId, Id = enrollment.ClientProfileId },
                client => new { client.TenantId, client.Id },
                (enrollment, client) => new
                {
                    enrollment.ProductId,
                    enrollment.OfferId,
                    ClientProfileId = client.Id,
                    Starts = enrollment.StartDate > today,
                })
            .Distinct()
            .ToListAsync(cancellationToken);
        return rows.Select(row => new PlanClient(row.ProductId, row.OfferId, row.ClientProfileId, row.Starts)).ToArray();
    }

    /// <summary>A client counts once: on the plan now if any of their enrollments runs today, else starting.</summary>
    private static PlanClientCount CountClients(IEnumerable<PlanClient> clients)
    {
        var now = clients.Where(item => !item.Starts).Select(item => item.ClientProfileId).ToHashSet();
        var starting = clients
            .Where(item => item.Starts && !now.Contains(item.ClientProfileId))
            .Select(item => item.ClientProfileId)
            .Distinct()
            .Count();
        return new PlanClientCount(now.Count, starting);
    }

    private sealed record PlanClient(Guid ProductId, Guid OfferId, Guid ClientProfileId, bool Starts);

    private async Task<CoachingProductView> LoadProductAsync(
        Guid productId,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.CoachingProducts
            .AsNoTracking()
            .SingleAsync(item => item.Id == productId, cancellationToken);
        var offers = await dbContext.ProductOffers
            .AsNoTracking()
            .Include(item => item.Entitlements)
            .Where(item => item.ProductId == productId)
            .OrderByDescending(item => item.CreatedAtUtc)
            .ToListAsync(cancellationToken);
        return ToProductView(
            product,
            offers,
            await LoadPlanClientsAsync(productId, cancellationToken),
            await LoadReplacementsAsync(productId, cancellationToken));
    }

    private static CoachingProductView ToProductView(
        CoachingProduct product,
        IReadOnlyList<ProductOffer> offers,
        IReadOnlyList<PlanClient> clients,
        IReadOnlyList<OfferReplacement> replacements) =>
        new(
            product.Id,
            product.Name,
            product.Description,
            product.IsActive,
            offers.Select(offer => new ProductOfferView(
                offer.Id,
                offer.Label,
                offer.BillingModel,
                offer.DurationCount,
                offer.DurationUnit,
                offer.PriceAmount,
                offer.PriceCurrency,
                offer.IsActive,
                offer.Entitlements
                    .OrderBy(item => item.Feature)
                    .Select(item => new OfferFeatureView(item.Feature, item.AllowsConcurrentCoverage))
                    .ToArray(),
                offer.CreatedAtUtc,
                offer.Version,
                CountOfferClients(offer, clients, replacements),
                replacements.FirstOrDefault(item => item.SourceOfferId == offer.Id)?.ReplacementOfferId,
                offer.SessionCount)).ToArray(),
            product.Version,
            CountClients(clients.Where(item => item.ProductId == product.Id)),
            product.Kind,
            product.HouseTier);

    /// <summary>
    /// SUB-015 per option. An option on sale counts the clients of the options it replaced too, who stay on
    /// their old price (ADR 0034), so a new price never reads "No clients yet" over the plan's clients (COACH-2).
    /// </summary>
    private static PlanClientCount CountOfferClients(
        ProductOffer offer,
        IReadOnlyList<PlanClient> clients,
        IReadOnlyList<OfferReplacement> replacements)
    {
        if (!offer.IsActive)
        {
            return CountClients(clients.Where(item => item.OfferId == offer.Id));
        }

        var lineage = Lineage(offer.Id, replacements);
        return CountClients(clients.Where(item => lineage.Contains(item.OfferId)));
    }

    private async Task<ClientCommercialOverview> BuildOverviewAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var client = await dbContext.ClientProfiles
            .AsNoTracking()
            .Where(item => item.Id == clientProfileId)
            .Select(item => new { item.IsCoachBlocked })
            .SingleAsync(cancellationToken);
        var access = await featureAccessService.EvaluateAllAsync(
            tenantContext.TenantId,
            clientProfileId,
            cancellationToken);
        var enrollments = await dbContext.ClientEnrollments
            .AsNoTracking()
            .Include(item => item.Entitlements)
            .Where(item => item.ClientProfileId == clientProfileId)
            .OrderByDescending(item => item.StartDate)
            .ThenByDescending(item => item.CreatedAtUtc)
            .ToListAsync(cancellationToken);
        var enrollmentIds = enrollments.Select(item => item.Id).ToArray();
        var payments = await dbContext.PaymentRecords
            .AsNoTracking()
            .Where(item => enrollmentIds.Contains(item.EnrollmentId))
            .OrderByDescending(item => item.ReceivedAtUtc)
            .ToListAsync(cancellationToken);
        var (zone, tenantToday) = await GetWorkspaceDayAsync(cancellationToken);
        var packs = await LoadSessionPacksAsync(enrollments, tenantToday, zone, cancellationToken);

        return new ClientCommercialOverview(
            clientProfileId,
            client.IsCoachBlocked,
            access,
            enrollments
                .Select(enrollment => ToEnrollmentView(
                    enrollment,
                    payments.Where(payment => payment.EnrollmentId == enrollment.Id).ToArray(),
                    tenantToday,
                    zone,
                    client.IsCoachBlocked,
                    packs.GetValueOrDefault(enrollment.Id)))
                .ToArray());
    }

    private async Task<CommercialCommandResult> EnrollmentSuccessAsync(
        Guid enrollmentId,
        CancellationToken cancellationToken)
    {
        var enrollment = await dbContext.ClientEnrollments
            .AsNoTracking()
            .Include(item => item.Entitlements)
            .SingleAsync(item => item.Id == enrollmentId, cancellationToken);
        var payments = await dbContext.PaymentRecords
            .AsNoTracking()
            .Where(item => item.EnrollmentId == enrollmentId)
            .OrderByDescending(item => item.ReceivedAtUtc)
            .ToListAsync(cancellationToken);
        var blocked = await dbContext.ClientProfiles
            .Where(item => item.Id == enrollment.ClientProfileId)
            .Select(item => item.IsCoachBlocked)
            .SingleAsync(cancellationToken);
        var (zone, tenantToday) = await GetWorkspaceDayAsync(cancellationToken);
        var packs = await LoadSessionPacksAsync([enrollment], tenantToday, zone, cancellationToken);
        return new CommercialCommandResult(
            CommercialCommandStatus.Success,
            Enrollment: ToEnrollmentView(enrollment, payments, tenantToday, zone, blocked, packs.GetValueOrDefault(enrollment.Id)));
    }

    private static ClientEnrollmentView ToEnrollmentView(
        ClientEnrollment enrollment,
        IReadOnlyList<PaymentRecord> payments,
        DateOnly tenantToday,
        TimeZoneInfo zone,
        bool relationshipBlocked,
        SessionPackView? sessions)
    {
        var paidAmount = payments
            .Where(item => item.Operation == PaymentOperation.Receipt)
            .Sum(item => item.Amount);
        return new ClientEnrollmentView(
            enrollment.Id,
            enrollment.ProductId,
            enrollment.OfferId,
            enrollment.RenewedFromEnrollmentId,
            enrollment.ProductNameSnapshot,
            enrollment.OfferLabelSnapshot,
            enrollment.PriceAmount,
            enrollment.PriceCurrency,
            paidAmount,
            decimal.Max(0m, enrollment.PriceAmount - paidAmount),
            enrollment.StartDate,
            enrollment.EndDateExclusive,
            enrollment.EndDateExclusive.AddDays(-1),
            enrollment.Status,
            enrollment.GetEffectiveStatus(tenantToday, relationshipBlocked),
            enrollment.StatusReason,
            enrollment.CancelledOn(zone),
            enrollment.Entitlements.Select(item => item.Feature).Order().ToArray(),
            payments.Select(item => new PaymentRecordView(
                item.Id,
                item.Amount,
                item.CurrencyCode,
                item.ReceivedAtUtc,
                PaymentDay.Of(item.ReceivedAtUtc, zone),
                item.Method,
                item.Reference,
                item.Note,
                item.RecordedByUserId,
                item.Operation,
                item.Source,
                item.CreatedAtUtc)).ToArray(),
            enrollment.CreatedAtUtc,
            enrollment.Version,
            sessions,
            enrollment.HouseTier);
    }

    private async Task<DateOnly> GetTenantTodayAsync(CancellationToken cancellationToken) =>
        (await GetWorkspaceDayAsync(cancellationToken)).Today;

    /// <summary>The workspace's time zone and its today (SYS-008), never the server's clock.</summary>
    private async Task<(TimeZoneInfo Zone, DateOnly Today)> GetWorkspaceDayAsync(CancellationToken cancellationToken)
    {
        var timeZoneId = await dbContext.Tenants
            .Where(tenant => tenant.Id == tenantContext.TenantId)
            .Select(tenant => tenant.TimeZoneId)
            .SingleAsync(cancellationToken);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        return (zone, WorkspaceDay(clock.UtcNow, zone));
    }

    private static DateOnly WorkspaceDay(DateTimeOffset instant, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);

    private async Task<NotificationContext> GetNotificationContextAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var userId = await dbContext.ClientProfiles
            .Where(item => item.Id == clientProfileId)
            .Select(item => item.UserId)
            .SingleAsync(cancellationToken)
            ?? throw new InvalidOperationException("The client profile is not linked to an account.");
        var timeZoneId = await dbContext.Tenants
            .Where(item => item.Id == tenantContext.TenantId)
            .Select(item => item.TimeZoneId)
            .SingleAsync(cancellationToken);

        // The recipient's own current preference, read once inside the scheduling transaction. Channel
        // selection is a decision made when the notification is created and snapshotted on the rows it
        // creates, so opting in later cannot resurrect notifications that were never selected for
        // email — and opting out later is still honoured, by the dispatcher's recheck rather than here.
        var preference = await dbContext.NotificationChannelPreferences
            .AsNoTracking()
            .Where(item => item.UserId == userId)
            .Select(item => new { item.EmailServiceEnabled, item.EmailMarketingEnabled })
            .SingleOrDefaultAsync(cancellationToken);
        return new NotificationContext(
            userId,
            timeZoneId,
            new NotificationChannelPlanInputs(
                preference?.EmailServiceEnabled ?? false,
                preference?.EmailMarketingEnabled ?? false,
                notificationEmail.IsAvailable));
    }

    private void ScheduleEnrollmentNotifications(
        ClientEnrollment enrollment,
        NotificationContext context,
        bool paymentToTrainee)
    {
        if (enrollment.Status == EnrollmentStatus.PendingPayment)
        {
            Schedule(
                enrollment,
                context,
                CommercialNotificationKind.PaymentRequired,
                "payment-required",
                clock.UtcNow,
                paymentToTrainee);
        }
        else
        {
            ScheduleImmediate(
                enrollment,
                context,
                CommercialNotificationKind.EnrollmentActivated,
                "activated");
        }

        // Three days before the end, and never before the plan's first day: a plan of one or two days,
        // which the sheets sell since audit A16b, is not told it ends soon before it begins.
        var endingDay = RenewalEligibility.EndingSoonDay(enrollment.EndDateExclusive);
        var endingAtUtc = ToUtc(endingDay, new TimeOnly(9, 0), context.TimeZoneId);
        if (endingDay >= enrollment.StartDate && endingAtUtc > clock.UtcNow)
        {
            Schedule(
                enrollment,
                context,
                CommercialNotificationKind.EnrollmentEndingSoon,
                "ending-soon",
                endingAtUtc);
        }

        var expiredAtUtc = ToUtc(enrollment.EndDateExclusive, new TimeOnly(9, 0), context.TimeZoneId);
        Schedule(
            enrollment,
            context,
            CommercialNotificationKind.EnrollmentExpired,
            "expired",
            expiredAtUtc);
    }

    private void ScheduleImmediate(
        ClientEnrollment enrollment,
        NotificationContext context,
        CommercialNotificationKind kind,
        string eventKey) =>
        Schedule(enrollment, context, kind, eventKey, clock.UtcNow);

    private Task CancelScheduledNotificationsAsync(
        Guid enrollmentId,
        CommercialNotificationKind? kind,
        CancellationToken cancellationToken) =>
        CancelScheduledNotificationsAsync(dbContext, enrollmentId, kind, clock.UtcNow, cancellationToken);

    /// <summary>
    /// The business withdrew one or more scheduled notifications for an enrollment.
    /// </summary>
    /// <remarks>
    /// The intent is marked cancelled, and every still-pending channel delivery is suppressed with a
    /// stable code. A delivery a worker currently holds is deliberately left alone rather than pulled
    /// out from under it: the dispatcher re-establishes eligibility before it materializes anything,
    /// sees the cancelled intent, and closes its own claimed row honestly with the attempt it already
    /// started. Terminal deliveries — an inbox row already written — are historical facts and are
    /// never rewritten. Shared with client release, which closes enrollments the same way.
    /// </remarks>
    internal static async Task CancelScheduledNotificationsAsync(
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

        // An active claim is still outstanding work. Marking the intent cancelled lets that claimant's
        // mandatory final recheck see the withdrawal; only intents whose channels are already entirely
        // terminal remain historical scheduled facts.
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

    private void Schedule(
        ClientEnrollment enrollment,
        NotificationContext context,
        CommercialNotificationKind kind,
        string eventKey,
        DateTimeOffset scheduledAtUtc,
        bool toTrainee = false)
    {
        // Identifiers and a schema version, and nothing else. Every fact the dispatcher needs is
        // re-read from the authoritative rows when the item comes due, because a payload written days
        // earlier describes a world that may have moved; and no token, address, name, amount or
        // health-adjacent value belongs in a durable, replayable, operator-visible queue row. The one
        // flag says the notice goes to a trainee whom nobody coaches, who hears it in TB Gym's words.
        var payload = JsonSerializer.Serialize(
            new CommercialNotificationPayload(enrollment.Id, enrollment.ClientProfileId, TraineeWording: toTrainee),
            PayloadJsonOptions);
        var item = NotificationOutboxItem.Schedule(
            enrollment.TenantId,
            context.RecipientUserId,
            enrollment.Id,
            kind,
            $"enrollment:{enrollment.Id:N}:{eventKey}:v1",
            payload,
            scheduledAtUtc,
            context.TimeZoneId);
        dbContext.NotificationOutboxItems.Add(item);

        // The channels are selected here and written in this same transaction, so a notification never
        // exists without the deliveries that answer for it. Each row snapshots why it was created,
        // which is what lets historical behaviour be explained later without re-reading a preference
        // that has since changed.
        foreach (var selection in NotificationChannelPlanner.Plan(item.Purpose, context.ChannelPlan))
        {
            dbContext.NotificationChannelDeliveries.Add(NotificationChannelDelivery.Select(
                enrollment.TenantId,
                item.Id,
                selection.Channel,
                selection.Purpose,
                selection.Reason,
                NotificationChannelPlanner.PolicyVersion,
                scheduledAtUtc));
        }
    }

    private static DateTimeOffset ToUtc(DateOnly date, TimeOnly time, string timeZoneId)
    {
        var local = DateTime.SpecifyKind(date.ToDateTime(time), DateTimeKind.Unspecified);
        var utc = TimeZoneInfo.ConvertTimeToUtc(local, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        return new DateTimeOffset(utc, TimeSpan.Zero);
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    private static bool IsExclusionViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation };

    private static bool AssignmentMatchesRequest(
        ClientEnrollment enrollment,
        Guid clientProfileId,
        Guid offerId,
        DateOnly startDate,
        Guid? renewedFromEnrollmentId) =>
        enrollment.ClientProfileId == clientProfileId &&
        enrollment.OfferId == offerId &&
        enrollment.StartDate == startDate &&
        enrollment.RenewedFromEnrollmentId == renewedFromEnrollmentId;

    /// <summary>
    /// The key is bound to the payment as entered (SUB-011). The day is compared, not the instant, because the
    /// server stamps the instant itself (WEA-6): a retry of a payment received today is the same payment.
    /// </summary>
    private static bool PaymentMatchesRequest(
        PaymentRecord payment,
        Guid enrollmentId,
        RecordManualPaymentRequest request,
        TimeZoneInfo zone)
    {
        try
        {
            return payment.EnrollmentId == enrollmentId &&
                payment.Amount == MoneyRules.NormalizeAmount(request.Amount, allowZero: false) &&
                payment.CurrencyCode == MoneyRules.NormalizeCurrency(request.CurrencyCode) &&
                PaymentDay.Of(payment.ReceivedAtUtc, zone) == request.ReceivedOn &&
                payment.Method == request.Method &&
                payment.Reference == NormalizeOptional(request.Reference) &&
                payment.Note == NormalizeOptional(request.Note);
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static CommercialCommandResult Invalid(string field, string message) =>
        new(
            CommercialCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });

    /// <summary>
    /// An enrollment of another coach's client, which a Coach reaches only as a missing one. An
    /// unknown enrollment is left to the command's own not-found answer. A released client's
    /// enrollment is refused outright, because recording a payment is a write (ADR 0027).
    /// </summary>
    private async Task<bool> IsOutsideCoachScopeAsync(Guid enrollmentId, CancellationToken cancellationToken)
    {
        var clientProfileId = await dbContext.ClientEnrollments
            .AsNoTracking()
            .Where(item => item.Id == enrollmentId)
            .Select(item => (Guid?)item.ClientProfileId)
            .SingleOrDefaultAsync(cancellationToken);
        if (clientProfileId is not { } id)
        {
            return false;
        }

        if (await coachClientScope.ExcludesFromManagingAsync(id, cancellationToken))
        {
            return true;
        }

        await coachClientScope.EnsureNotReleasedAsync(id, cancellationToken);
        return false;
    }

    private static CommercialCommandResult NotFound() =>
        new(CommercialCommandStatus.NotFound);

    private static CommercialCommandResult Conflict(string code, string message) =>
        new(CommercialCommandStatus.Conflict, Code: code, Message: message);

    private sealed record NotificationContext(
        Guid RecipientUserId,
        string TimeZoneId,
        NotificationChannelPlanInputs ChannelPlan);
}
