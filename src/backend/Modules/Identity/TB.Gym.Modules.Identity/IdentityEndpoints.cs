using System.Globalization;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Identity;

public static class IdentityEndpoints
{
    public static IEndpointRouteBuilder MapIdentityModule(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/auth").WithTags(IdentityModule.Name);

        group.MapGet("/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            var tokens = antiforgery.GetAndStoreTokens(context);
            var requestToken = tokens.RequestToken ?? string.Empty;
            context.Response.Cookies.Append(
                "XSRF-TOKEN",
                requestToken,
                new CookieOptions
                {
                    HttpOnly = false,
                    IsEssential = true,
                    Path = "/",
                    SameSite = SameSiteMode.Lax,
                    Secure = context.Request.IsHttps,
                });
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(new CsrfResponse(requestToken));
        })
        .AllowAnonymous()
        .WithName("GetCsrfToken")
        .Produces<CsrfResponse>();

        group.MapPost("/login", LoginAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("Login")
            .Produces<CurrentUserResponse>()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status429TooManyRequests);
        group.MapPost("/logout", LogoutAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.RoutineWrite)
            .WithName("Logout")
            .Produces(StatusCodes.Status204NoContent);
        // The session check: open to anyone, because "nobody is signed in" is an answer (AUTH-12).
        group.MapGet("/me", MeAsync)
            .AllowAnonymous()
            .WithName("GetCurrentUser")
            .WithDescription("The signed-in account, or JSON null when nobody is signed in in this browser.")
            .Produces<CurrentUserResponse>();
        group.MapPut("/me/theme", UpdateThemeModeAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.RoutineWrite)
            .WithName("UpdateOwnThemeMode")
            .Produces<CurrentUserResponse>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized);
        group.MapPut("/me/weight-unit", UpdateWeightUnitAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.RoutineWrite)
            .WithName("UpdateOwnWeightUnit")
            .Produces<CurrentUserResponse>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized);
        group.MapPut("/me/weight-line", UpdateWeightLineAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.RoutineWrite)
            .WithName("UpdateOwnWeightLine")
            .Produces<CurrentUserResponse>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized);
        // Reads a link without spending it, so the page knows whether to ask for a password and which documents.
        group.MapPost("/confirm-email/check", CheckConfirmationLinkAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("CheckConfirmationLink")
            .Produces<ConfirmEmailCheckResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest);
        group.MapPost("/confirm-email", ConfirmEmailAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("ConfirmEmail")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status400BadRequest);
        group.MapPost("/forgot-password", ForgotPasswordAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("ForgotPassword")
            .Produces<EmailActionResponse>(StatusCodes.Status202Accepted);
        // One policy per route, and this one is tighter than PublicAuthentication's: ten an hour by source address.
        group.MapPost("/confirmation-link", RequestConfirmationLinkAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.ConfirmationLink)
            .WithName("RequestConfirmationLink")
            .Produces<EmailActionResponse>(StatusCodes.Status202Accepted);
        // Reads a reset link without spending it (CX08a), so the page says a spent link before a password is typed.
        group.MapPost("/reset-password/check", CheckResetLinkAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("CheckResetLink")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status400BadRequest);
        group.MapPost("/reset-password", ResetPasswordAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.PublicAuthentication)
            .WithName("ResetPassword")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesValidationProblem();
        group.MapPost("/change-password", ChangePasswordAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
            .WithName("ChangePassword")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status429TooManyRequests);
        group.MapPost("/sessions/revoke-all", RevokeAllSessionsAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.SensitiveWrite)
            .WithName("RevokeAllSessions")
            .Produces(StatusCodes.Status204NoContent);

        return endpoints;
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager)
    {
        await antiforgery.ValidateRequestAsync(context);

        if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrEmpty(request.Password))
        {
            return AuthenticationFailed();
        }

        var email = request.Email.Trim().ToLowerInvariant();
        var user = await userManager.FindByEmailAsync(email);
        if (user is null || user.IsPlatformBlocked)
        {
            return AuthenticationFailed();
        }

        if (!user.EmailConfirmed)
        {
            return await UnconfirmedSignInAsync(user, request.Password, context, userManager);
        }

        var result = await signInManager.PasswordSignInAsync(
            user,
            request.Password,
            request.RememberMe,
            lockoutOnFailure: true);

        if (result.IsLockedOut)
        {
            return AccountLocked(context, await userManager.GetLockoutEndDateAsync(user));
        }

        if (!result.Succeeded)
        {
            return AuthenticationFailed();
        }

        return Results.Ok(await ToResponseAsync(user, userManager));
    }

    /// <summary>
    /// An account still waiting for its email to be confirmed says so only to someone who knows its
    /// password (audit BEB-4, SEC-9). Identity refuses such an account before it reads the password, which
    /// told anybody who typed the email that an account was waiting there. Its wrong passwords count
    /// towards the lock as a confirmed account's do, so the lock tells nothing apart either.
    /// </summary>
    private static async Task<IResult> UnconfirmedSignInAsync(
        ApplicationUser user,
        string password,
        HttpContext context,
        UserManager<ApplicationUser> userManager)
    {
        var attempt = await PasswordAttempts.CheckAsync(userManager, user, password);
        return attempt.Outcome switch
        {
            PasswordAttemptOutcome.Locked => AccountLocked(context, attempt.LockedUntil),
            PasswordAttemptOutcome.Wrong => AuthenticationFailed(),
            _ => Results.Json(
                new { code = "email_not_confirmed", message = "Confirm your email before signing in." },
                statusCode: StatusCodes.Status403Forbidden),
        };
    }

    private static async Task<IResult> LogoutAsync(
        HttpContext context,
        IAntiforgery antiforgery,
        SignInManager<ApplicationUser> signInManager)
    {
        await antiforgery.ValidateRequestAsync(context);
        await signInManager.SignOutAsync();
        return Results.NoContent();
    }

    /// <summary>
    /// Who is signed in in this browser: the account, or JSON null for nobody (audit AUTH-12). A visitor's
    /// first page asks this, and a 401 there was a console error on every signed-out page although nothing
    /// had failed. A session that ended, or an account the platform blocked, reads as nobody too; every
    /// other route still answers 401 for them.
    /// </summary>
    private static async Task<IResult> MeAsync(
        ClaimsPrincipal principal,
        UserManager<ApplicationUser> userManager)
    {
        var user = await userManager.GetUserAsync(principal);
        return user is null || user.IsPlatformBlocked
            ? Results.Text("null", "application/json", Encoding.UTF8)
            : Results.Ok(await ToResponseAsync(user, userManager));
    }

    private static async Task<IResult> UpdateThemeModeAsync(
        ThemeModeRequest request,
        ClaimsPrincipal principal,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager)
    {
        await antiforgery.ValidateRequestAsync(context);
        if (request.Mode is not ("light" or "dark" or "system"))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["mode"] = ["Choose light, dark, or system."],
            });
        }

        var user = await userManager.GetUserAsync(principal);
        if (user is null || user.IsPlatformBlocked) return Results.Unauthorized();
        user.PreferredThemeMode = request.Mode;
        var result = await userManager.UpdateAsync(user);
        return result.Succeeded
            ? Results.Ok(await ToResponseAsync(user, userManager))
            : IdentityValidationProblem(result);
    }

    /// <summary>
    /// The person's own starting unit for weigh-ins, progress charts and (T4) the workout player once chosen. It
    /// changes no stored value: kilograms stay canonical and every observation keeps the unit it was entered in
    /// (SYS-007). The first choice is stamped and the stamp never moves; saying Kilogram is a choice too.
    /// </summary>
    private static async Task<IResult> UpdateWeightUnitAsync(
        WeightUnitRequest request,
        ClaimsPrincipal principal,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        IClock clock)
    {
        await antiforgery.ValidateRequestAsync(context);
        if (request.Unit is not ("Kilogram" or "Pound"))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["unit"] = ["Choose kilograms or pounds."],
            });
        }

        var user = await userManager.GetUserAsync(principal);
        if (user is null || user.IsPlatformBlocked) return Results.Unauthorized();
        user.PreferredWeightUnit = request.Unit;
        user.WeightUnitChosenAtUtc ??= clock.UtcNow;
        var result = await userManager.UpdateAsync(user);
        return result.Succeeded
            ? Results.Ok(await ToResponseAsync(user, userManager))
            : IdentityValidationProblem(result);
    }

    /// <summary>
    /// "Hide my weight line" (PRG-016, CX42a): the account's, like the theme, so it holds on every phone and after a
    /// sign-out. It changes no weigh-in and refuses nothing; only the person's own Progress in TB Gym's space reads it.
    /// </summary>
    private static async Task<IResult> UpdateWeightLineAsync(
        WeightLineRequest request,
        ClaimsPrincipal principal,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager)
    {
        await antiforgery.ValidateRequestAsync(context);
        if (request.Hidden is not { } hidden)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["hidden"] = ["Say whether to hide your weight line."],
            });
        }

        var user = await userManager.GetUserAsync(principal);
        if (user is null || user.IsPlatformBlocked) return Results.Unauthorized();
        user.HidesWeightLine = hidden;
        var result = await userManager.UpdateAsync(user);
        return result.Succeeded
            ? Results.Ok(await ToResponseAsync(user, userManager))
            : IdentityValidationProblem(result);
    }

    /// <summary>
    /// What confirming a link will ask (T2a, T2c): a password, for every account still unconfirmed (a trainee's sign-up
    /// or a coach's registration), and the documents in force for the person; and whether it completes a sign-up into
    /// the house, where the page offers to stay signed in (CX08a). Judged on the link alone, as confirming is, and
    /// nothing is spent.
    /// </summary>
    private static async Task<IResult> CheckConfirmationLinkAsync(
        ConfirmEmailCheckRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        IEmailConfirmationService confirmation,
        CancellationToken cancellationToken)
    {
        await antiforgery.ValidateRequestAsync(context);
        var token = DecodeToken(request.Code);
        var check = token is null ? null : await confirmation.CheckAsync(request.UserId, token, cancellationToken);
        return check is null
            ? InvalidConfirmationLink()
            : Results.Ok(new ConfirmEmailCheckResponse(check.PasswordNeeded, check.Documents, check.Email, check.TraineeSignUp));
    }

    private static async Task<IResult> ConfirmEmailAsync(
        ConfirmEmailRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        IEmailConfirmationService confirmation,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        CancellationToken cancellationToken)
    {
        await antiforgery.ValidateRequestAsync(context);
        var token = DecodeToken(request.Code);
        if (token is null)
        {
            return InvalidConfirmationLink();
        }

        // The link is judged first, so nothing else answered (a password asked for, a document) tells a caller
        // without the real link anything about the account (audit SEC-9). An unknown account answers like a wrong
        // code. Every unconfirmed account chooses its password here (T2a, T2c), which changes its security stamp, so
        // that link, and every older one, is spent. What a confirmation completes besides the account, a sign-up into
        // the house (CLI-024) or the documents of a coach's registration (CLI-010), is done with it or not at all.
        var result = await confirmation.ConfirmAsync(
            new EmailConfirmationCommand(request.UserId, token, request.Password, request.LegalDocumentIds),
            cancellationToken);
        switch (result.Status)
        {
            case EmailConfirmationStatus.InvalidLink:
                return InvalidConfirmationLink();
            case EmailConfirmationStatus.PasswordRequired:
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["password"] = ["Choose a password to finish."],
                });
            case EmailConfirmationStatus.PasswordRefused:
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["password"] = [.. result.PasswordErrors ?? []],
                });
            case EmailConfirmationStatus.LegalAcceptanceRequired:
                return Results.Json(
                    new
                    {
                        code = "legal_acceptance_required",
                        message = "Read and accept the documents shown before you continue. They may have changed since the page opened.",
                    },
                    statusCode: StatusCodes.Status400BadRequest);
        }

        // The person who proved the mailbox and chose the password is signed in (L26), as an invitation's
        // acceptance does; a blocked account is confirmed and nothing more. For 30 days when they kept the box on
        // the page ticked (CX08a, Q8), as sign-in's "Keep me signed in": OnSigningIn dates a persistent ticket.
        if (result.PasswordChosen &&
            await userManager.FindByIdAsync(request.UserId.ToString()) is { IsPlatformBlocked: false } user)
        {
            await signInManager.SignInAsync(user, isPersistent: request.KeepSignedIn);
        }

        return Results.NoContent();
    }

    /// <summary>
    /// Public password recovery, with the same observable behaviour for every address.
    /// </summary>
    /// <remarks>
    /// Both branches do the same bounded work and produce the same answer. An eligible account and an
    /// address nobody has registered each cost one index probe and one durable insert, and both return
    /// the same 202 with the same body; the unresolved request carries no address and nothing an
    /// address could be recovered from, and terminates safely at materialization.
    /// <para>
    /// Nothing is minted here any more, which is the other half of it. The previous implementation
    /// generated a reset token synchronously for a known address and did nothing at all for an unknown
    /// one, so the two differed by a key-derivation — a difference a patient caller can measure. Now
    /// the token is minted by the dispatcher, later, out of band.
    /// </para>
    /// <para>
    /// The development action URL is deliberately never populated for this endpoint, in any
    /// environment. A response that carried a link for a known address and none for an unknown one
    /// would be the enumeration oracle everything above removes, and a property that only holds in
    /// Production is a property nobody tests.
    /// </para>
    /// </remarks>
    private static async Task<IResult> ForgotPasswordAsync(
        ForgotPasswordRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        IConfirmationLinkRequests links,
        CancellationToken cancellationToken)
    {
        await antiforgery.ValidateRequestAsync(context);
        var email = string.IsNullOrWhiteSpace(request.Email)
            ? null
            : request.Email.Trim().ToLowerInvariant();
        var user = email is null ? null : await userManager.FindByEmailAsync(email);

        // Reset instructions for a confirmed account; for one still waiting for its confirmation, the link that
        // confirms it, under that link's own limit (T1a). The same work and the same answer either way.
        var dispatch = await links.RecoverAsync(user, cancellationToken);

        // Whether email is off is a fact about the deployment, the same for every address, so saying
        // it tells a caller nothing about the account they asked for.
        return Results.Accepted(value: new EmailActionResponse(
            dispatch.EmailAvailable
                ? "If the account is eligible, password reset instructions have been queued."
                : "Email is off on this server, so no reset instructions can be sent.",
            null,
            dispatch.EmailAvailable));
    }

    /// <summary>
    /// A confirmation link asked for again (T1a): by the address typed, or by the account id an expired link
    /// carried. The same answer and the same work whoever is named, as password recovery: one lookup, one count and
    /// one durable request, which names the account only when it is still unconfirmed, not blocked and under its own
    /// limit. Never a development link, in any environment.
    /// </summary>
    private static async Task<IResult> RequestConfirmationLinkAsync(
        ConfirmationLinkRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        IConfirmationLinkRequests links,
        CancellationToken cancellationToken)
    {
        await antiforgery.ValidateRequestAsync(context);
        var email = string.IsNullOrWhiteSpace(request.Email)
            ? null
            : request.Email.Trim().ToLowerInvariant();
        // One lookup whoever asks; an empty id finds nobody, as an unknown address does.
        var user = email is not null
            ? await userManager.FindByEmailAsync(email)
            : await userManager.FindByIdAsync((request.UserId ?? Guid.Empty).ToString());
        var dispatch = await links.ResendAsync(user, cancellationToken);

        return Results.Accepted(value: new EmailActionResponse(
            dispatch.EmailAvailable
                ? ConfirmationLinkQueued
                : "Email is off on this server, so no confirmation link can be sent.",
            null,
            dispatch.EmailAvailable));
    }

    /// <summary>
    /// Whether a reset link would reset its account's password now (CX08a), asked as the reset page opens. It verifies
    /// the code as the reset does and writes nothing, so no stamp moves and the link still works. A spent or expired
    /// link, a made-up code, an unknown account id and an empty one answer alike, with the reset's own sentence.
    /// </summary>
    private static async Task<IResult> CheckResetLinkAsync(
        ResetPasswordCheckRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager)
    {
        await antiforgery.ValidateRequestAsync(context);
        var user = request.UserId == Guid.Empty
            ? null
            : await userManager.FindByIdAsync(request.UserId.ToString());
        var token = DecodeToken(request.Code);
        var resets = user is not null && token is not null && await userManager.VerifyUserTokenAsync(
            user,
            userManager.Options.Tokens.PasswordResetTokenProvider,
            UserManager<ApplicationUser>.ResetPasswordTokenPurpose,
            token);
        return resets ? Results.NoContent() : InvalidResetLink();
    }

    private static async Task<IResult> ResetPasswordAsync(
        ResetPasswordRequest request,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        IAccountActionMailScheduler mail)
    {
        await antiforgery.ValidateRequestAsync(context);
        // Asked of every request alike, before the account is looked up, so it says nothing about one.
        if (string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = ["Enter a new password."],
            });
        }

        var user = request.UserId == Guid.Empty
            ? null
            : await userManager.FindByIdAsync(request.UserId.ToString());
        var token = DecodeToken(request.Code);
        if (user is null || token is null)
        {
            return InvalidResetLink();
        }

        var hadPassword = await userManager.HasPasswordAsync(user);
        var result = await userManager.ResetPasswordAsync(user, token, request.NewPassword);
        if (result.Succeeded)
        {
            await userManager.UpdateSecurityStampAsync(user);
            // The account is told (T2a2, L27), unless this gave it its first password.
            if (hadPassword)
            {
                await PasswordChangedAsync(mail, user.Id, AccountActionMailSources.PasswordReset, requestedBy: null);
            }

            return Results.NoContent();
        }

        // A spent or replaced link is the link's fault, not the password's: Identity's "Invalid token."
        // read as if the new password were wrong (audit AUTH-6).
        return result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.InvalidToken))
            ? InvalidResetLink()
            : IdentityValidationProblem(result);
    }

    private static async Task<IResult> ChangePasswordAsync(
        ChangePasswordRequest request,
        ClaimsPrincipal principal,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        IAccountActionMailScheduler mail)
    {
        await antiforgery.ValidateRequestAsync(context);
        if (string.IsNullOrEmpty(request.CurrentPassword) || string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["password"] = ["Current and new passwords are required."],
            });
        }

        var user = await userManager.GetUserAsync(principal);
        if (user is null)
        {
            return Results.Unauthorized();
        }

        // The current password counts as sign-in counts it (T2a2, E19): a locked account is refused whatever is typed,
        // and the fifth wrong one locks it. The request's own manager and account, so the change below sees each count.
        var attempt = await PasswordAttempts.CheckAsync(userManager, user, request.CurrentPassword);
        switch (attempt.Outcome)
        {
            case PasswordAttemptOutcome.Locked:
                return AccountLocked(context, attempt.LockedUntil);
            case PasswordAttemptOutcome.Wrong:
                return IdentityValidationProblem(IdentityResult.Failed(userManager.ErrorDescriber.PasswordMismatch()));
        }

        var result = await userManager.ChangePasswordAsync(
            user,
            request.CurrentPassword,
            request.NewPassword);
        if (!result.Succeeded)
        {
            return IdentityValidationProblem(result);
        }

        await signInManager.RefreshSignInAsync(user);
        // The account is told (T2a2, L27): a change made in a session somebody else holds reaches the mailbox's owner.
        await PasswordChangedAsync(mail, user.Id, AccountActionMailSources.PasswordChange, requestedBy: user.Id);
        return Results.NoContent();
    }

    /// <summary>
    /// Queues the notice that a password changed (T2a2): one a change, with no token, linking to password recovery. It
    /// is queued once the password is saved, never inline, and the dispatcher sends it only to a confirmed address the
    /// account still holds (ADR 0021).
    /// </summary>
    private static Task<AccountActionMailEnqueueResult> PasswordChangedAsync(
        IAccountActionMailScheduler mail,
        Guid userId,
        string source,
        Guid? requestedBy) =>
        mail.RequestAsync(
            new AccountActionMailCommand(userId, AccountActionKind.PasswordChanged, source, requestedBy),
            CancellationToken.None);

    private static async Task<IResult> RevokeAllSessionsAsync(
        ClaimsPrincipal principal,
        HttpContext context,
        IAntiforgery antiforgery,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager)
    {
        await antiforgery.ValidateRequestAsync(context);
        var user = await userManager.GetUserAsync(principal);
        if (user is null)
        {
            return Results.Unauthorized();
        }

        var result = await userManager.UpdateSecurityStampAsync(user);
        if (!result.Succeeded)
        {
            return IdentityValidationProblem(result);
        }

        await signInManager.SignOutAsync();
        return Results.NoContent();
    }

    private static async Task<CurrentUserResponse> ToResponseAsync(
        ApplicationUser user,
        UserManager<ApplicationUser> userManager)
    {
        var roles = await userManager.GetRolesAsync(user);
        return new CurrentUserResponse(
            user.Id,
            user.Email ?? string.Empty,
            user.DisplayName,
            user.PreferredCulture,
            user.EmailConfirmed,
            roles.ToArray(),
            user.PreferredThemeMode,
            user.PreferredWeightUnit,
            user.WeightUnitChosenAtUtc is not null,
            user.HidesWeightLine);
    }

    private static IResult AuthenticationFailed() =>
        Results.Json(
            new { code = "invalid_credentials", message = "Email or password is incorrect." },
            statusCode: StatusCodes.Status401Unauthorized);

    /// <summary>
    /// A locked account says so, whichever password was typed (audit AUTH-2), with the time left in
    /// Retry-After. Answered as wrong credentials, a person who knew their password reset it and was
    /// still refused until the lock ran out. Identity stamps the lock's end from the system clock, so
    /// the time left is counted on that clock too. Closing the account and changing the password answer it too (T2a2).
    /// </summary>
    internal static IResult AccountLocked(HttpContext context, DateTimeOffset? lockoutEnd)
    {
        var seconds = lockoutEnd is { } end
            ? Math.Max(1, (int)Math.Ceiling((end - DateTimeOffset.UtcNow).TotalSeconds))
            : 60;
        var minutes = (int)Math.Ceiling(seconds / 60d);
        context.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
        return Results.Json(
            new
            {
                code = "account_locked",
                message = minutes == 1
                    ? "This account is locked after too many wrong passwords. Try again in a minute."
                    : $"This account is locked after too many wrong passwords. Try again in {minutes} minutes.",
            },
            statusCode: StatusCodes.Status429TooManyRequests);
    }

    private const string InvalidLinkCode = "invalid_or_expired_token";

    /// <summary>The one answer to a confirmation link asked for again, whoever was named (T1a).</summary>
    internal const string ConfirmationLinkQueued =
        "If that account is still waiting to be confirmed, a new link is on its way. It works for one day.";

    private static IResult InvalidConfirmationLink() =>
        Results.Json(
            new { code = InvalidLinkCode, message = "This confirmation link has expired or was already used." },
            statusCode: StatusCodes.Status400BadRequest);

    private static IResult InvalidResetLink() =>
        Results.Json(
            new { code = InvalidLinkCode, message = "This reset link has expired or was already used. Ask for a new one." },
            statusCode: StatusCodes.Status400BadRequest);

    private static IResult IdentityValidationProblem(IdentityResult result) =>
        Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["identity"] = result.Errors.Select(error => error.Description).ToArray(),
        });

    private static string? DecodeToken(string? encodedToken)
    {
        if (string.IsNullOrWhiteSpace(encodedToken))
        {
            return null;
        }

        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(encodedToken));
        }
        catch (FormatException)
        {
            return null;
        }
    }
}

public sealed record LoginRequest(string Email, string Password, bool RememberMe = false);

public sealed record CsrfResponse(string Token);

/// <param name="Password">
/// The password chosen with the link: required for an account with none, and for one still unconfirmed whose sign-up
/// into the house waits (T2a); ignored for any other.
/// </param>
/// <param name="LegalDocumentIds">The documents in force the person ticked on the confirmation page (CLI-010).</param>
/// <param name="KeepSignedIn">
/// The person's own choice on the page (CX08a, Q8): a confirmation that chooses a password signs in for 30 days when
/// true, else for the browser session. It changes nothing for a confirmation that signs nobody in.
/// </param>
public sealed record ConfirmEmailRequest(
    Guid UserId,
    string Code,
    string? Password = null,
    IReadOnlyList<Guid>? LegalDocumentIds = null,
    bool KeepSignedIn = false);

public sealed record ConfirmEmailCheckRequest(Guid UserId, string Code);

/// <param name="PasswordNeeded">Whether confirming this link asks for a password, chosen on the page.</param>
/// <param name="Documents">The documents in force the person accepts by confirming; empty when none.</param>
/// <param name="Email">
/// The account's address, for a link that checks out alone (CX07b): the page names it and a password manager saves it
/// with the new password. A wrong, spent or unknown link answers 400 and names nobody.
/// </param>
/// <param name="TraineeSignUp">
/// True when confirming the link completes a sign-up into the house (CX08a): the page offers "Keep me signed in on this
/// phone" then alone. False for a coach's registration and any other link.
/// </param>
public sealed record ConfirmEmailCheckResponse(
    bool PasswordNeeded,
    IReadOnlyList<LegalDocumentToAccept> Documents,
    string Email,
    bool TraineeSignUp);

public sealed record ForgotPasswordRequest(string Email);

/// <summary>A confirmation link asked for again: by the address, or by the account id an expired link carried.</summary>
public sealed record ConfirmationLinkRequest(string? Email, Guid? UserId);

public sealed record ResetPasswordRequest(Guid UserId, string Code, string NewPassword);

/// <summary>A reset link read without being spent (CX08a): the account id and the code it carries.</summary>
public sealed record ResetPasswordCheckRequest(Guid UserId, string Code);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record ThemeModeRequest(string Mode);

public sealed record WeightUnitRequest(string Unit);

/// <param name="Hidden">True to hide the weight line on one's own Progress, false to show it; required.</param>
public sealed record WeightLineRequest(bool? Hidden);

/// <param name="EmailAvailable">False when this deployment sends no email at all (audit LOST-1).</param>
public sealed record EmailActionResponse(string Message, string? DevelopmentActionUrl, bool EmailAvailable);

/// <param name="WeightUnitChosen">
/// True once the person chose <paramref name="PreferredWeightUnit"/> (T4): the workout player starts on it then, and
/// asks while it is false (TRN-016).
/// </param>
/// <param name="HidesWeightLine">
/// The person's wish to hide their weight line on their own Progress in TB Gym's own space (PRG-016, CX42a).
/// </param>
public sealed record CurrentUserResponse(
    Guid Id,
    string Email,
    string DisplayName,
    string PreferredCulture,
    bool EmailConfirmed,
    IReadOnlyList<string> Roles,
    string PreferredThemeMode,
    string PreferredWeightUnit,
    bool WeightUnitChosen,
    bool HidesWeightLine);
