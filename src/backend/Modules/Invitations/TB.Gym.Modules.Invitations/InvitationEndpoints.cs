using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.RateLimiting;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Invitations;

public static class InvitationEndpoints
{
    public static IEndpointRouteBuilder MapInvitationsModule(this IEndpointRouteBuilder endpoints)
    {
        var coachGroup = endpoints
            .MapGroup("/api/invitations")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithTags(InvitationsModule.Name);

        coachGroup.MapGet("/", async (
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.ListAsync(InvitationKind.Client, cancellationToken)))
            .WithName("ListClientInvitations")
            .Produces<InvitationSummary[]>();

        coachGroup.MapPost("/", async (
            CreateClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(await service.CreateAsync(request, cancellationToken), created: true);
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("CreateClientInvitation")
        .Produces<InvitationSummary>(StatusCodes.Status201Created)
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A deliberate resend takes a body, unlike the Phase 1 endpoint it replaces, and both fields
        // are required for a reason this phase created. The idempotency key makes two concurrent
        // presses converge on one new logical-send generation; the version makes a press issued against
        // a stale view conflict instead of revoking a link the presser did not know existed.
        coachGroup.MapPost("/{invitationId:guid}/resend", async (
            Guid invitationId,
            ResendClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(await service.ResendAsync(
                InvitationKind.Client,
                invitationId,
                request,
                cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("ResendClientInvitation")
        .Produces<InvitationSummary>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coachGroup.MapPost("/{invitationId:guid}/revoke", async (
            Guid invitationId,
            RevokeClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(await service.RevokeAsync(
                InvitationKind.Client,
                invitationId,
                request,
                cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RevokeClientInvitation")
        .Produces<InvitationSummary>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // Coach invitations: the same aggregate, token lifecycle and mail pipeline, owner-only.
        var teamGroup = endpoints
            .MapGroup("/api/team/invitations")
            .RequireAuthorization(AuthorizationPolicies.TenantOwner)
            .WithTags(InvitationsModule.Name);

        teamGroup.MapGet("/", async (
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.ListAsync(InvitationKind.Coach, cancellationToken)))
            .WithName("ListCoachInvitations")
            .Produces<InvitationSummary[]>();

        teamGroup.MapPost("/", async (
            CreateCoachInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(
                await service.CreateCoachAsync(request, cancellationToken),
                created: true);
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("CreateCoachInvitation")
        .Produces<InvitationSummary>(StatusCodes.Status201Created)
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        teamGroup.MapPost("/{invitationId:guid}/resend", async (
            Guid invitationId,
            ResendClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(
                await service.ResendAsync(InvitationKind.Coach, invitationId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("ResendCoachInvitation")
        .Produces<InvitationSummary>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        teamGroup.MapPost("/{invitationId:guid}/revoke", async (
            Guid invitationId,
            RevokeClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToCommandResult(
                await service.RevokeAsync(InvitationKind.Coach, invitationId, request, cancellationToken));
        })
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
        .WithName("RevokeCoachInvitation")
        .Produces<InvitationSummary>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        endpoints.MapGet("/api/invitations/public/{token}", async (
            string token,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var invitation = await service.GetPublicAsync(token, cancellationToken);
            return invitation is null ? Results.NotFound() : Results.Ok(invitation);
        })
        .AllowAnonymous()
        .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
        .WithName("GetPublicClientInvitation")
        .WithTags(InvitationsModule.Name)
        .Produces<PublicInvitationDetails>()
        .Produces(StatusCodes.Status404NotFound);

        endpoints.MapPost("/api/invitations/accept", async (
            AcceptClientInvitationRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IInvitationApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.AcceptAsync(request, cancellationToken);
            return result.Status switch
            {
                InvitationAcceptanceStatus.Accepted => Results.Ok(
                    new InvitationAcceptanceResponse(
                        result.TenantId!.Value,
                        result.ClientProfileId,
                        result.SignedIn,
                        result.Kind)),
                InvitationAcceptanceStatus.ExistingAccountSignInRequired => Results.Conflict(new
                {
                    code = "existing_account_sign_in_required",
                    message = "Sign in with the invited email before accepting this invitation.",
                }),
                InvitationAcceptanceStatus.ExistingAccountConfirmationRequired => Results.Conflict(new
                {
                    code = "existing_account_confirmation_required",
                    message = "This email has an account that isn't confirmed yet. Open the link we emailed to confirm it, then open this invitation again.",
                }),
                InvitationAcceptanceStatus.WrongSignedInAccount => Results.Json(
                    new
                    {
                        code = "wrong_signed_in_account",
                        message = "This invitation belongs to a different account.",
                    },
                    statusCode: StatusCodes.Status403Forbidden),
                InvitationAcceptanceStatus.InvalidOrExpired => Results.Json(
                    new { code = "invitation_invalid_or_expired", message = "This invitation is invalid or expired." },
                    statusCode: StatusCodes.Status410Gone),
                InvitationAcceptanceStatus.Invalid => Results.ValidationProblem(
                    result.Errors ?? new Dictionary<string, string[]>()),
                // The Identity module's code (CLI-010, audit INV-3): the page reads the documents again.
                InvitationAcceptanceStatus.LegalAcceptanceRequired => Results.Conflict(new
                {
                    code = "legal_acceptance_required",
                    message = "Read and accept the documents shown before you continue. They may have changed since the page opened.",
                }),
                _ => Results.Conflict(new
                {
                    code = "invitation_conflict",
                    message = "The invitation could not be accepted because related data changed.",
                }),
            };
        })
        .AllowAnonymous()
        .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
        .WithName("AcceptClientInvitation")
        .WithTags(InvitationsModule.Name)
        .Produces<InvitationAcceptanceResponse>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .ProducesProblem(StatusCodes.Status410Gone);

        return endpoints;
    }

    private static IResult ToCommandResult(
        InvitationCommandResult result,
        bool created = false) =>
        result.Status switch
        {
            InvitationCommandStatus.Success when created => Results.Created(
                $"/api/invitations/{result.Invitation?.Id}",
                result.Invitation),
            InvitationCommandStatus.Success => Results.Ok(result.Invitation),
            InvitationCommandStatus.NotFound => Results.NotFound(),
            InvitationCommandStatus.Invalid => Results.ValidationProblem(
                result.Errors ?? new Dictionary<string, string[]>()),
            // Each conflict names its own reason (audit COACH-8); one sentence used to answer them all.
            _ => Results.Conflict(new
            {
                code = result.ConflictCode ?? InvitationConflictCodes.Changed,
                message = result.ConflictMessage
                    ?? "Something changed at the same moment, so the invitation was not changed. Try again.",
            }),
        };
}
