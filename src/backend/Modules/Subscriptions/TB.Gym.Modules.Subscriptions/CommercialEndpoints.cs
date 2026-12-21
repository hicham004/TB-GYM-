using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Subscriptions;

public static class CommercialEndpoints
{
    public static IEndpointRouteBuilder MapSubscriptionsModule(this IEndpointRouteBuilder endpoints)
    {
        var coachGroup = endpoints
            .MapGroup("/api/commercial")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithMetadata(ClientSide.Business)
            .WithTags(SubscriptionsModule.Name);

        coachGroup.MapGet("/products", async (
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.ListProductsAsync(cancellationToken)))
            .WithName("ListCoachingProducts")
            .Produces<ProductCatalog>();

        coachGroup.MapPost("/products", async (
            CreateCoachingProductRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateProductAsync(request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("CreateCoachingProduct")
        .Produces<CoachingProductView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPut("/products/{productId:guid}", async (
            Guid productId,
            UpdateCoachingProductRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.UpdateProductAsync(productId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("UpdateCoachingProduct")
        .Produces<CoachingProductView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/products/{productId:guid}/offers", async (
            Guid productId,
            CreateProductOfferRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddOfferAsync(productId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("AddProductOffer")
        .Produces<CoachingProductView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPut("/offers/{offerId:guid}/availability", async (
            Guid offerId,
            SetOfferAvailabilityRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SetOfferAvailabilityAsync(offerId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("SetProductOfferAvailability")
        .Produces<CoachingProductView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/offers/{offerId:guid}/price-changes", async (
            Guid offerId,
            ChangeProductOfferPriceRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ChangeOfferPriceAsync(offerId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("ChangeProductOfferPrice")
        .Produces<CoachingProductView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coachGroup.MapGet("/clients/{clientProfileId:guid}", async (
            Guid clientProfileId,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var overview = await service.GetClientOverviewAsync(clientProfileId, cancellationToken);
            return overview is null ? Results.NotFound() : Results.Ok(overview);
        })
        .WithName("GetClientCommercialOverview")
        .Produces<ClientCommercialOverview>()
        .Produces(StatusCodes.Status404NotFound);

        coachGroup.MapPost("/clients/{clientProfileId:guid}/enrollments", async (
            Guid clientProfileId,
            AssignProductRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AssignAsync(clientProfileId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("AssignProductToClient")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // The route names the client, so the tenant handler checks a coach's client and a released one (ADR 0026, 0027).
        coachGroup.MapPost("/clients/{clientProfileId:guid}/sessions", async (
            Guid clientProfileId,
            RecordSessionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordSessionAsync(clientProfileId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RecordClientSession")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coachGroup.MapPost("/clients/{clientProfileId:guid}/sessions/{entryId:guid}/void", async (
            Guid clientProfileId,
            Guid entryId,
            VoidSessionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.VoidSessionAsync(clientProfileId, entryId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("VoidClientSession")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/payments", async (
            Guid enrollmentId,
            RecordManualPaymentRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordManualPaymentAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RecordManualPayment")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/renew", async (
            Guid enrollmentId,
            RenewEnrollmentRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RenewAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RenewClientEnrollment")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/pause", async (
            Guid enrollmentId,
            ChangeEnrollmentStatusRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PauseAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("PauseClientEnrollment")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/resume", async (
            Guid enrollmentId,
            ResumeEnrollmentRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ResumeAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("ResumeClientEnrollment")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/cancel", async (
            Guid enrollmentId,
            ChangeEnrollmentStatusRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CancelAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("CancelClientEnrollment")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // Free time after a coaching plan (SUB-023, ADR 0051). The route names the plan, so the service asks
        // CoachClientScope for a Coach's own client and refuses a released one (ADR 0026, 0027).
        coachGroup.MapPost("/enrollments/{enrollmentId:guid}/free-time", async (
            Guid enrollmentId,
            GiveFreeTimeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.GiveFreeTimeAsync(enrollmentId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("GiveClientFreeTime")
        .Produces<ClientEnrollmentView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        endpoints.MapGet("/api/client-access/me", async (
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var decisions = await service.GetSelfAccessAsync(cancellationToken);
            return decisions is null ? Results.NotFound() : Results.Ok(decisions);
        })
        .RequireAuthorization(AuthorizationPolicies.TenantClient)
        .WithName("GetOwnCoachingFeatureAccess")
        .WithTags(SubscriptionsModule.Name)
        .Produces<FeatureAccessDecision[]>()
        .Produces(StatusCodes.Status404NotFound);

        // The client's own page on their plan (SUB-017).
        endpoints.MapGet("/api/client-plan/me", async (
            ICommercialApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var plans = await service.GetOwnPlansAsync(cancellationToken);
            return plans is null ? Results.NotFound() : Results.Ok(plans);
        })
        .RequireAuthorization(AuthorizationPolicies.TenantClient)
        .WithName("GetOwnPlans")
        .WithTags(SubscriptionsModule.Name)
        .Produces<OwnPlansView>()
        .Produces(StatusCodes.Status404NotFound);

        // A client asks their coach to renew a plan that has run out (ADR 0029).
        var renewal = endpoints
            .MapGroup("/api/client-renewal/me")
            .RequireAuthorization(AuthorizationPolicies.TenantClient)
            .WithTags(SubscriptionsModule.Name);

        renewal.MapGet("", async (
            IClientRenewalService service,
            CancellationToken cancellationToken) =>
        {
            var status = await service.GetOwnStatusAsync(cancellationToken);
            return status is null ? Results.NotFound() : Results.Ok(status);
        })
        .WithName("GetOwnRenewalStatus")
        .Produces<RenewalStatusView>()
        .Produces(StatusCodes.Status404NotFound);

        renewal.MapPost("/requests", async (
            HttpContext context,
            IAntiforgery antiforgery,
            IClientRenewalService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.RequestAsync(cancellationToken);
            return result.Status switch
            {
                RenewalRequestStatus.Created => Results.Created("/api/client-renewal/me", result.View),
                RenewalRequestStatus.AlreadyRequested => Results.Ok(result.View),
                RenewalRequestStatus.PlanNotEnded => Results.Conflict(new
                {
                    code = "plan_not_ended",
                    message = "A renewal can be asked for only from three days before the whole plan ends.",
                }),
                _ => Results.NotFound(),
            };
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RequestOwnRenewal")
        .Produces<RenewalStatusView>(StatusCodes.Status201Created)
        .Produces<RenewalStatusView>()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        // The house's asks for a paid plan, its own way to a plan with Free underneath (SUB-020).
        endpoints.MapHousePlanAsks();

        return endpoints;
    }

    private static IResult ToResult(CommercialCommandResult result) =>
        result.Status switch
        {
            CommercialCommandStatus.Success => Results.Ok(
                (object?)result.Product ?? (object?)result.Enrollment ?? result.Overview),
            CommercialCommandStatus.NotFound => Results.NotFound(),
            CommercialCommandStatus.Invalid => Results.ValidationProblem(
                result.Errors ?? new Dictionary<string, string[]>()),
            _ => Results.Conflict(new
            {
                code = result.Code ?? "commercial_conflict",
                message = result.Message ?? "The commercial record changed or conflicts with existing coverage.",
            }),
        };
}
