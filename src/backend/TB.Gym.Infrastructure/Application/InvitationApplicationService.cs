using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Invitation commands, with the token lifecycle moved onto ADR 0021's tokenless materialization.
/// </summary>
/// <remarks>
/// Nothing here mints a token any more. Creating an invitation and resending one both write a durable
/// <see cref="InvitationActionMailRequest"/> naming a logical-send generation, and the dispatcher mints,
/// records and mails against it later. That is what lets a transport retry be safe: the retry re-enters
/// the same request and the same generation, so a link already in somebody's mailbox keeps working,
/// while a deliberate resend creates a new request at a new generation and kills the old links on
/// purpose.
/// <para>
/// Acceptance therefore looks a token up in the append-only issue record rather than on the invitation,
/// and accepts any unexpired, unrevoked, unredeemed hash of the invitation's <i>current</i> generation.
/// </para>
/// </remarks>
internal sealed class InvitationApplicationService(
    GymDbContext dbContext,
    UserManager<ApplicationUser> userManager,
    SignInManager<ApplicationUser> signInManager,
    IInvitationActionMailDispatchService actionMail,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext,
    IMutableTenantContext mutableTenantContext,
    CoachClientScope coachClientScope,
    LegalAcceptanceGate legal)
    : IInvitationApplicationService
{
    private static readonly TimeSpan InvitationLifetime = TimeSpan.FromDays(7);

    /// <summary>The unit separator that delimits fields inside a payload fingerprint.</summary>
    private const char FieldSeparator = '\u001F';

    public async Task<IReadOnlyList<InvitationSummary>> ListAsync(
        InvitationKind kind,
        CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var invitations = await (await ScopedAsync(kind, cancellationToken))
            .OrderByDescending(invitation => invitation.CreatedAtUtc)
            .ToListAsync(cancellationToken);

        if (invitations.Aggregate(false, (changed, invitation) => invitation.MarkExpired(now) || changed))
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }

        var capturedLinks = await CapturedLinksAsync(invitations, cancellationToken);
        return invitations
            .Select(invitation => ToSummary(invitation, capturedLinks.GetValueOrDefault(invitation.Id)))
            .ToArray();
    }

    public async Task<InvitationCommandResult> CreateAsync(
        CreateClientInvitationRequest request,
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        var tenant = await dbContext.Tenants.SingleOrDefaultAsync(
            item => item.Id == tenantContext.TenantId && item.IsActive,
            cancellationToken);
        if (tenant is null)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        var now = clock.UtcNow;
        var tenantToday = GetTenantDate(now, tenant.TimeZoneId);
        if (request.BirthDate is { } birthDate &&
            (birthDate.AddYears(18) > tenantToday || birthDate < tenantToday.AddYears(-120)))
        {
            return Invalid(
                "birthDate",
                "Client birth date must represent an adult between 18 and 120 years old.");
        }

        // A phone typed on Invite a client holds 7 to 15 digits (CLI-006, CX45b1), refused before anything is stored
        // or mailed. An invitation made before the rule keeps its phone, and so does the profile its acceptance makes.
        if (!string.IsNullOrWhiteSpace(request.PhoneNumber) && !PhoneNumberRule.Accepts(request.PhoneNumber.Trim()))
        {
            return Invalid("phoneNumber", PhoneNumberRule.RefusedWords);
        }

        if (currentUser.UserId is not { } inviterUserId)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        ClientInvitation invitation;
        try
        {
            // The client will be assigned to whoever invited them, the owner included.
            invitation = ClientInvitation.Create(
                tenant.Id,
                request.Email,
                request.FirstName,
                request.LastName,
                request.PhoneNumber,
                request.BirthDate,
                now.Add(InvitationLifetime),
                now,
                inviterUserId);
        }
        catch (ArgumentException exception)
        {
            return Invalid("invitation", exception.PersonMessage());
        }

        var idempotencyKey = request.IdempotencyKey ?? Guid.CreateVersion7();
        var fingerprint = Fingerprint(
            "create",
            tenant.Id.ToString(),
            inviterUserId.ToString(),
            invitation.NormalizedEmail,
            invitation.FirstName,
            invitation.LastName,
            invitation.PhoneNumber ?? string.Empty,
            invitation.BirthDate?.ToString("O", CultureInfo.InvariantCulture) ?? string.Empty);
        return await CreateCoreAsync(tenant, invitation, idempotencyKey, fingerprint, cancellationToken);
    }

    public async Task<InvitationCommandResult> CreateCoachAsync(
        CreateCoachInvitationRequest request,
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        var tenant = await dbContext.Tenants.SingleOrDefaultAsync(
            item => item.Id == tenantContext.TenantId && item.IsActive,
            cancellationToken);
        if (tenant is null)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        var now = clock.UtcNow;
        ClientInvitation invitation;
        try
        {
            invitation = ClientInvitation.CreateForCoach(
                tenant.Id,
                request.Email,
                request.FirstName,
                request.LastName,
                now.Add(InvitationLifetime),
                now);
        }
        catch (ArgumentException exception)
        {
            return Invalid("invitation", exception.PersonMessage());
        }

        var idempotencyKey = request.IdempotencyKey ?? Guid.CreateVersion7();
        var fingerprint = Fingerprint(
            "create-coach",
            tenant.Id.ToString(),
            invitation.NormalizedEmail,
            invitation.FirstName,
            invitation.LastName);
        return await CreateCoreAsync(tenant, invitation, idempotencyKey, fingerprint, cancellationToken);
    }

    private async Task<InvitationCommandResult> CreateCoreAsync(
        Tenant tenant,
        ClientInvitation invitation,
        Guid idempotencyKey,
        string fingerprint,
        CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        if (await ReplayAsync(idempotencyKey, fingerprint, cancellationToken) is { } replayed)
        {
            return replayed;
        }

        if (await ExistingPersonRefusalAsync(tenant, invitation, cancellationToken) is { } taken)
        {
            return taken;
        }

        var pending = await dbContext.ClientInvitations.SingleOrDefaultAsync(
            item => item.NormalizedEmail == invitation.NormalizedEmail && item.Status == InvitationStatus.Pending,
            cancellationToken);
        if (pending is not null)
        {
            if (!pending.MarkExpired(now))
            {
                return await PendingRefusalAsync(tenant, pending, invitation.Kind, cancellationToken);
            }

            await RevokeOutstandingTokensAsync(
                pending.Id,
                InvitationActionMailCodes.TokenInvitationRevoked,
                now,
                cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
        }

        // The invitation and its first action-mail request commit together. An invitation nobody was
        // ever asked to mail is a row that looks fine and never reaches anybody.
        dbContext.ClientInvitations.Add(invitation);
        dbContext.InvitationActionMailRequests.Add(InvitationActionMailRequest.For(
            tenant.Id,
            invitation.Id,
            invitation.LogicalSendGeneration,
            idempotencyKey,
            fingerprint,
            InvitationActionMailSources.Creation,
            currentUser.UserId,
            now));

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // A second invitation to the same email committed first: say what it is now.
            dbContext.ChangeTracker.Clear();
            return await ReplayAsync(idempotencyKey, fingerprint, cancellationToken)
                ?? await ExistingPersonRefusalAsync(tenant, invitation, cancellationToken)
                ?? await WaitingInvitationRefusalAsync(tenant, invitation, cancellationToken)
                ?? ChangedMeanwhile();
        }

        return new InvitationCommandResult(
            InvitationCommandStatus.Success,
            ToSummary(invitation, await MaterializeInlineAsync(tenant.Id, invitation.Id, cancellationToken)));
    }

    /// <summary>
    /// Why this email cannot be invited because of who it already is here, in words for the person
    /// inviting (audit COACH-8), or null when it can.
    /// </summary>
    /// <remarks>
    /// A person already in this workspace in any role cannot be invited into it again. The exceptions
    /// are a removed coach, whom a coach invitation brings back, and a former client, whom a client
    /// invitation brings back as a new relationship (ADR 0027); a former client's old profile is ended
    /// and never counts as a current one. The owner sees every client and the whole team (CLI-013), so
    /// they are told who it is and why. A coach is told about their own clients only (ADR 0026): for
    /// anybody else the answer is one sentence that says the email is taken, never by whom or as what.
    /// </remarks>
    private async Task<InvitationCommandResult?> ExistingPersonRefusalAsync(
        Tenant tenant,
        ClientInvitation invitation,
        CancellationToken cancellationToken)
    {
        var restrictedCoach = await coachClientScope.RestrictedCoachUserIdAsync(cancellationToken);
        var client = await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.NormalizedEmail == invitation.NormalizedEmail && item.ReleasedAtUtc == null)
            .Select(item => new { item.FirstName, item.LastName, item.AssignedCoachUserId })
            .FirstOrDefaultAsync(cancellationToken);
        if (client is not null)
        {
            if (restrictedCoach is { } coachUserId && client.AssignedCoachUserId != coachUserId)
            {
                return EmailInUse(tenant);
            }

            var name = $"{client.FirstName} {client.LastName}".Trim();
            return InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyClient,
                invitation.Kind == InvitationKind.Coach ? $"{name} is a client here, so they can't join the team."
                : restrictedCoach is null ? $"{name} is already a client here."
                : $"{name} is already your client.");
        }

        var user = await userManager.FindByEmailAsync(invitation.Email);
        if (user is null)
        {
            return null;
        }

        var membership = await dbContext.TenantMemberships.AsNoTracking()
            .Where(item => item.TenantId == tenant.Id && item.UserId == user.Id)
            .Select(item => new { item.Role, item.Status })
            .FirstOrDefaultAsync(cancellationToken);
        if (membership is null ||
            (membership.Status == MembershipStatus.Removed &&
             ((invitation.Kind == InvitationKind.Coach && membership.Role == TenantRole.Coach) ||
              (invitation.Kind == InvitationKind.Client && membership.Role == TenantRole.Client))))
        {
            return null;
        }

        if (restrictedCoach is not null)
        {
            return EmailInUse(tenant);
        }

        var who = string.IsNullOrWhiteSpace(user.DisplayName) ? "This person" : user.DisplayName.Trim();
        return (membership.Role, membership.Status, invitation.Kind) switch
        {
            (TenantRole.Client, MembershipStatus.Removed, _) => InvitationCommandResult.Conflict(
                InvitationConflictCodes.FormerClient,
                "This email belongs to a former client. A former client can be invited back as a client, never as a coach."),
            (TenantRole.Client, _, InvitationKind.Coach) => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyClient,
                $"{who} is a client here, so they can't join the team."),
            (TenantRole.Client, _, _) => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyClient,
                $"{who} is already a client here."),
            (_, MembershipStatus.Removed, _) => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyTeam,
                $"{who} used to coach on your team, so they can't be invited as a client."),
            (_, _, InvitationKind.Coach) => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyTeam,
                $"{who} is already on your team."),
            _ => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyTeam,
                $"{who} is on your team, so they can't also be a client here."),
        };
    }

    /// <summary>
    /// An invitation to this email is still waiting. The owner is told where to find it; a coach only
    /// when it is their own, and otherwise gets the same answer as for an email taken by somebody else.
    /// </summary>
    private async Task<InvitationCommandResult> PendingRefusalAsync(
        Tenant tenant,
        ClientInvitation pending,
        InvitationKind kind,
        CancellationToken cancellationToken)
    {
        if (await coachClientScope.RestrictedCoachUserIdAsync(cancellationToken) is { } coachUserId)
        {
            return pending.Kind == InvitationKind.Client && pending.AssignedCoachUserId == coachUserId
                ? InvitationCommandResult.Conflict(
                    InvitationConflictCodes.Pending,
                    "You already invited this email, and that invitation is still waiting. Send it again from Invitations instead.")
                : EmailInUse(tenant);
        }

        return InvitationCommandResult.Conflict(
            InvitationConflictCodes.Pending,
            (pending.Kind, kind) switch
            {
                (InvitationKind.Coach, InvitationKind.Coach) =>
                    "An invitation to this email is still waiting. Send it again from Team instead.",
                (InvitationKind.Coach, _) =>
                    "This email has an invitation waiting to join the team. Cancel it on Team first.",
                (_, InvitationKind.Coach) =>
                    "This email has an invitation waiting to join as a client. Cancel it on Invitations first.",
                _ => "An invitation to this email is still waiting. Send it again from Invitations instead.",
            });
    }

    /// <summary>The waiting invitation another request just created for this email, if one did.</summary>
    private async Task<InvitationCommandResult?> WaitingInvitationRefusalAsync(
        Tenant tenant,
        ClientInvitation invitation,
        CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var waiting = await dbContext.ClientInvitations.AsNoTracking().FirstOrDefaultAsync(
            item => item.NormalizedEmail == invitation.NormalizedEmail &&
                    item.Status == InvitationStatus.Pending &&
                    item.ExpiresAtUtc > now,
            cancellationToken);
        return waiting is null ? null : await PendingRefusalAsync(tenant, waiting, invitation.Kind, cancellationToken);
    }

    private static InvitationCommandResult EmailInUse(Tenant tenant) =>
        InvitationCommandResult.Conflict(
            InvitationConflictCodes.EmailInUse,
            $"This email already belongs to someone in {tenant.Name}, so it can't be invited. Ask the owner about it.");

    private static InvitationCommandResult ChangedMeanwhile() =>
        InvitationCommandResult.Conflict(
            InvitationConflictCodes.Changed,
            "Someone changed this invitation after you opened it. The list now shows it as it is.");

    /// <summary>Why an invitation that is no longer waiting cannot be sent again or cancelled.</summary>
    private static InvitationCommandResult Closed(ClientInvitation invitation, bool resending) =>
        invitation.Status switch
        {
            InvitationStatus.Accepted => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyAccepted,
                resending
                    ? "This invitation was already accepted, so there is nothing to send again."
                    : "This invitation was already accepted, so it can't be cancelled."),
            InvitationStatus.Revoked => InvitationCommandResult.Conflict(
                InvitationConflictCodes.AlreadyCancelled,
                "This invitation was cancelled. Invite them again instead."),
            _ => InvitationCommandResult.Conflict(
                InvitationConflictCodes.Expired,
                resending
                    ? "This invitation has expired, so it can't be sent again. Invite them again instead."
                    : "This invitation has already expired."),
        };

    public async Task<InvitationCommandResult> ResendAsync(
        InvitationKind kind,
        Guid invitationId,
        ResendClientInvitationRequest request,
        CancellationToken cancellationToken)
    {
        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "An idempotency key is required.");
        }

        var invitation = await (await ScopedAsync(kind, cancellationToken)).SingleOrDefaultAsync(
            item => item.Id == invitationId,
            cancellationToken);
        if (invitation is null)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        // Idempotency is checked before concurrency, deliberately. A retry of the same command with the
        // same key describes work that has already happened, and answering it with a version conflict
        // would make the caller believe somebody else changed the invitation.
        var fingerprint = Fingerprint(
            "resend",
            invitation.TenantId.ToString(),
            invitationId.ToString(),
            request.Version.ToString(CultureInfo.InvariantCulture));
        if (await ReplayAsync(request.IdempotencyKey, fingerprint, cancellationToken) is { } replayed)
        {
            return replayed;
        }

        if (invitation.Version != request.Version)
        {
            return ChangedMeanwhile();
        }

        var now = clock.UtcNow;
        if (invitation.MarkExpired(now))
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            return Closed(invitation, resending: true);
        }

        int generation;
        try
        {
            generation = invitation.BeginNewLogicalSend(now.Add(InvitationLifetime), now);
        }
        catch (InvalidOperationException)
        {
            return Closed(invitation, resending: true);
        }

        // A deliberate resend is decisive: every link of every earlier generation stops working now,
        // which is what the person pressing it asked for. A transport retry never reaches this code.
        await RevokeOutstandingTokensAsync(
            invitation.Id,
            InvitationActionMailCodes.TokenSupersededByResend,
            now,
            cancellationToken);

        dbContext.InvitationActionMailRequests.Add(InvitationActionMailRequest.For(
            invitation.TenantId,
            invitation.Id,
            generation,
            request.IdempotencyKey,
            fingerprint,
            InvitationActionMailSources.DeliberateResend,
            currentUser.UserId,
            now));

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // Both failure shapes are handled identically, deliberately. A losing racer can be
            // rejected either by the unique idempotency key or by the invitation's own row version,
            // and which one fires depends on the order of statements inside a single transaction —
            // which is not something a caller should be able to observe. So both ask the same
            // question: is this key already spent on this exact payload? If it is, the command has
            // already happened and its result is the answer; if it is not, this is a real conflict.
            //
            // DbUpdateConcurrencyException derives from DbUpdateException, so one catch covers both.
            dbContext.ChangeTracker.Clear();
            return await ReplayAsync(request.IdempotencyKey, fingerprint, cancellationToken)
                ?? ChangedMeanwhile();
        }

        return new InvitationCommandResult(
            InvitationCommandStatus.Success,
            ToSummary(
                invitation,
                await MaterializeInlineAsync(invitation.TenantId, invitation.Id, cancellationToken)));
    }

    public async Task<InvitationCommandResult> RevokeAsync(
        InvitationKind kind,
        Guid invitationId,
        RevokeClientInvitationRequest request,
        CancellationToken cancellationToken)
    {
        var invitation = await (await ScopedAsync(kind, cancellationToken)).SingleOrDefaultAsync(
            item => item.Id == invitationId,
            cancellationToken);
        if (invitation is null)
        {
            return new InvitationCommandResult(InvitationCommandStatus.NotFound);
        }

        if (invitation.Version != request.Version)
        {
            return ChangedMeanwhile();
        }

        try
        {
            var now = clock.UtcNow;
            invitation.Revoke(now);
            await RevokeOutstandingTokensAsync(
                invitation.Id,
                InvitationActionMailCodes.TokenInvitationRevoked,
                now,
                cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new InvitationCommandResult(InvitationCommandStatus.Success, ToSummary(invitation));
        }
        catch (InvalidOperationException)
        {
            return Closed(invitation, resending: false);
        }
        catch (DbUpdateConcurrencyException)
        {
            dbContext.ChangeTracker.Clear();
            return ChangedMeanwhile();
        }
    }

    public async Task<PublicInvitationDetails?> GetPublicAsync(
        string token,
        CancellationToken cancellationToken)
    {
        var resolved = await ResolveTokenAsync(token, cancellationToken);
        if (resolved is null)
        {
            return null;
        }

        var (issue, invitation) = resolved.Value;
        mutableTenantContext.SetTenant(invitation.TenantId);
        var now = clock.UtcNow;

        // A token from a superseded generation is not a link to look at; it is a link somebody
        // deliberately killed. It answers exactly like an unknown token, because telling the holder
        // that the invitation exists but their link was replaced discloses the workspace to whoever is
        // holding an old mail.
        if (issue.LogicalSendGeneration != invitation.LogicalSendGeneration)
        {
            return null;
        }

        if (invitation.Status == InvitationStatus.Accepted)
        {
            // Several transport attempts can mint distinct valid tokens for one generation. Only the
            // exact token that won acceptance may reveal the terminal invitation; every losing token
            // is spent and answers like an unknown credential.
            if (issue.RedeemedAtUtc is null || issue.RedeemedByUserId != invitation.AcceptedByUserId)
            {
                return null;
            }
        }
        else if (issue.RevokedAtUtc is not null || issue.RedeemedAtUtc is not null)
        {
            return null;
        }

        if (invitation.MarkExpired(now))
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }

        var tenant = await dbContext.Tenants
            .AsNoTracking()
            .SingleAsync(item => item.Id == invitation.TenantId, cancellationToken);
        var existingUser = await userManager.FindByEmailAsync(invitation.Email);
        return new PublicInvitationDetails(
            tenant.Name,
            invitation.Email,
            invitation.FirstName,
            invitation.LastName,
            invitation.Status,
            invitation.ExpiresAtUtc,
            existingUser is { EmailConfirmed: true } && currentUser.UserId != existingUser.Id,
            // An unconfirmed account is never the caller's: it cannot sign in (T2c, E18).
            existingUser is { EmailConfirmed: false },
            tenant.TimeZoneId,
            invitation.Kind);
    }

    public async Task<InvitationAcceptanceResult> AcceptAsync(
        AcceptClientInvitationRequest request,
        CancellationToken cancellationToken)
    {
        var tokenHash = TryHashToken(request.Token);
        if (tokenHash is null)
        {
            return new InvitationAcceptanceResult(InvitationAcceptanceStatus.InvalidOrExpired);
        }

        try
        {
            var outcome = await AcceptCoreAsync(tokenHash, request, cancellationToken);
            if (outcome.UserToSignIn is not null)
            {
                await signInManager.SignInAsync(outcome.UserToSignIn, isPersistent: false);
                return outcome.Result with { SignedIn = true };
            }

            return outcome.Result;
        }
        catch (DbUpdateConcurrencyException)
        {
            dbContext.ChangeTracker.Clear();
            return await ResolveAcceptedAsync(tokenHash, cancellationToken)
                ?? new InvitationAcceptanceResult(InvitationAcceptanceStatus.Conflict);
        }
        catch (DbUpdateException)
        {
            dbContext.ChangeTracker.Clear();
            return await ResolveAcceptedAsync(tokenHash, cancellationToken)
                ?? new InvitationAcceptanceResult(InvitationAcceptanceStatus.Conflict);
        }
    }

    private async Task<AcceptanceOutcome> AcceptCoreAsync(
        string tokenHash,
        AcceptClientInvitationRequest request,
        CancellationToken cancellationToken)
    {
        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            var issue = await dbContext.InvitationTokenIssues
                .IgnoreQueryFilters()
                .SingleOrDefaultAsync(item => item.TokenHash == tokenHash, cancellationToken);
            if (issue is null)
            {
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.InvalidOrExpired);
            }

            mutableTenantContext.SetTenant(issue.TenantId);
            var invitation = await dbContext.ClientInvitations
                .IgnoreQueryFilters()
                .SingleOrDefaultAsync(
                    item => item.Id == issue.InvitationId && item.TenantId == issue.TenantId,
                    cancellationToken);
            if (invitation is null)
            {
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.InvalidOrExpired);
            }

            // Lock the coach this client would join before deciding anything. A removal of that coach
            // already in flight commits first, and the reload then sees the invitation waiting for a
            // coach instead of failing on the invitation row it changed; a later removal waits for us.
            if (invitation.Kind == InvitationKind.Client && invitation.AssignedCoachUserId is { } invitedFor)
            {
                await CoachTeam.LockActiveStaffAsync(dbContext, invitation.TenantId, invitedFor, cancellationToken);
                await dbContext.Entry(invitation).ReloadAsync(cancellationToken);
            }

            var now = clock.UtcNow;
            // A cancelled invitation's link answers like an unknown one (audit SEC-12), as reading it does:
            // telling them apart told whoever held an old mail that the invitation had existed.
            if (invitation.Status == InvitationStatus.Revoked)
            {
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.InvalidOrExpired);
            }

            if (invitation.Status == InvitationStatus.Accepted)
            {
                var accepted = await ResolveAcceptedAsync(tokenHash, cancellationToken);
                return new AcceptanceOutcome(
                    accepted ?? new InvitationAcceptanceResult(InvitationAcceptanceStatus.Conflict),
                    null);
            }

            if (invitation.MarkExpired(now) || invitation.Status == InvitationStatus.Expired)
            {
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.InvalidOrExpired);
            }

            // Any unexpired, unrevoked, unredeemed hash of the *current* generation is accepted, which
            // is what makes a transport retry harmless: two hashes may exist for one generation and
            // either link works. A hash of an earlier generation does not, because a person
            // deliberately replaced it.
            if (!issue.IsRedeemable(invitation.LogicalSendGeneration, now))
            {
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.InvalidOrExpired);
            }

            var existingAccount = await userManager.FindByEmailAsync(invitation.Email);
            ApplicationUser user;
            var createdUser = false;
            // The legal documents in force for this person, recorded with the membership they join with
            // (CLI-010, audit INV-3): the platform's they have not accepted yet and this workspace's.
            var audience = invitation.Kind == InvitationKind.Coach ? LegalAudience.Coach : LegalAudience.Client;
            IReadOnlyList<CurrentLegalDocument>? acceptances;
            if (currentUser.UserId is { } currentUserId)
            {
                user = await userManager.FindByIdAsync(currentUserId.ToString())
                    ?? throw new InvalidOperationException("The authenticated user no longer exists.");
                if (!string.Equals(user.NormalizedEmail, invitation.NormalizedEmail, StringComparison.Ordinal))
                {
                    return AcceptanceOutcome.From(InvitationAcceptanceStatus.WrongSignedInAccount);
                }

                acceptances = await legal.CheckAsync(
                    audience,
                    user.Id,
                    invitation.TenantId,
                    request.LegalDocumentIds,
                    cancellationToken);
                if (acceptances is null)
                {
                    return AcceptanceOutcome.From(InvitationAcceptanceStatus.LegalAcceptanceRequired);
                }
            }
            else if (existingAccount is not null)
            {
                // An account still unconfirmed cannot sign in, and a stranger may have made it by typing this email
                // on a form (E18): its owner confirms it first with its own link, which also chooses its password.
                return AcceptanceOutcome.From(existingAccount.EmailConfirmed
                    ? InvitationAcceptanceStatus.ExistingAccountSignInRequired
                    : InvitationAcceptanceStatus.ExistingAccountConfirmationRequired);
            }
            else
            {
                if (string.IsNullOrWhiteSpace(request.Password))
                {
                    return new AcceptanceOutcome(
                        new InvitationAcceptanceResult(
                            InvitationAcceptanceStatus.Invalid,
                            Errors: new Dictionary<string, string[]>
                            {
                                ["password"] = ["A password is required for a new account."],
                            }),
                        null);
                }

                // Asked before the account exists, so a refusal leaves nothing behind.
                acceptances = await legal.CheckAsync(
                    audience,
                    existingUserId: null,
                    invitation.TenantId,
                    request.LegalDocumentIds,
                    cancellationToken);
                if (acceptances is null)
                {
                    return AcceptanceOutcome.From(InvitationAcceptanceStatus.LegalAcceptanceRequired);
                }

                var tenant = await dbContext.Tenants.AsNoTracking().SingleAsync(
                    item => item.Id == invitation.TenantId,
                    cancellationToken);
                user = new ApplicationUser
                {
                    Id = Guid.CreateVersion7(),
                    UserName = invitation.Email,
                    Email = invitation.Email,
                    EmailConfirmed = true,
                    DisplayName = string.IsNullOrWhiteSpace(request.DisplayName)
                        ? $"{invitation.FirstName} {invitation.LastName}"
                        : request.DisplayName.Trim(),
                    PreferredCulture = tenant.DefaultCulture,
                    CreatedAtUtc = now,
                    UpdatedAtUtc = now,
                };
                var identityResult = await userManager.CreateAsync(user, request.Password);
                if (!identityResult.Succeeded)
                {
                    // A second acceptance of the same link can create this account between the
                    // existence check above and this insert. The loser of that race answers exactly
                    // like the caller who found the account already there, for two reasons: the race
                    // did not make the request malformed, so a validation problem misdescribes what
                    // happened; and Identity's own text names the address as already taken, which on
                    // a public anonymous endpoint is an account-existence disclosure this flow
                    // otherwise never makes.
                    if (identityResult.Errors.Any(error =>
                            error.Code is nameof(IdentityErrorDescriber.DuplicateUserName)
                                or nameof(IdentityErrorDescriber.DuplicateEmail)))
                    {
                        // A registration form may have made it too, still unconfirmed (T2c).
                        var raced = await userManager.FindByEmailAsync(invitation.Email);
                        return AcceptanceOutcome.From(raced is { EmailConfirmed: false }
                            ? InvitationAcceptanceStatus.ExistingAccountConfirmationRequired
                            : InvitationAcceptanceStatus.ExistingAccountSignInRequired);
                    }

                    // Everything else is a password the caller can correct.
                    return new AcceptanceOutcome(
                        new InvitationAcceptanceResult(
                            InvitationAcceptanceStatus.Invalid,
                            Errors: new Dictionary<string, string[]>
                            {
                                ["identity"] = identityResult.Errors.Select(error => error.Description).ToArray(),
                            }),
                        null);
                }

                createdUser = true;
            }

            var existingMembership = await dbContext.TenantMemberships.SingleOrDefaultAsync(
                membership => membership.TenantId == invitation.TenantId && membership.UserId == user.Id,
                cancellationToken);
            // Only a current profile blocks: a former client's ended one stays as it is (ADR 0027).
            var existingProfile = await dbContext.ClientProfiles.AnyAsync(
                profile => profile.ReleasedAtUtc == null &&
                    (profile.UserId == user.Id || profile.NormalizedEmail == invitation.NormalizedEmail),
                cancellationToken);
            var rejoiningCoach = invitation.Kind == InvitationKind.Coach &&
                existingMembership is { Role: TenantRole.Coach, Status: MembershipStatus.Removed };
            var rejoiningClient = invitation.Kind == InvitationKind.Client &&
                existingMembership is { Role: TenantRole.Client, Status: MembershipStatus.Removed };
            if (existingProfile || (existingMembership is not null && !rejoiningCoach && !rejoiningClient))
            {
                return AcceptanceOutcome.From(InvitationAcceptanceStatus.Conflict);
            }

            Guid? clientProfileId = null;
            if (invitation.Kind == InvitationKind.Coach)
            {
                if (rejoiningCoach)
                {
                    existingMembership!.RejoinAsCoach();
                }
                else
                {
                    dbContext.TenantMemberships.Add(
                        TenantMembership.Create(invitation.TenantId, user.Id, TenantRole.Coach));
                }
            }
            else
            {
                // The coach who sent the invitation, or nobody when that coach has since left: the client lands
                // waiting for a coach (CLI-012), and the owner gives them one.
                var coachUserId = await CoachTeam.ResolveStartingCoachAsync(
                    dbContext,
                    invitation.TenantId,
                    invitation.AssignedCoachUserId,
                    cancellationToken);
                var profile = ClientProfile.CreateForAcceptedInvitation(
                    invitation.TenantId,
                    user.Id,
                    coachUserId,
                    invitation.FirstName,
                    invitation.LastName,
                    invitation.Email,
                    invitation.PhoneNumber,
                    invitation.BirthDate);
                // A former client reuses their one membership row; the relationship itself is the new
                // profile, and the old one is left exactly as it was.
                if (rejoiningClient)
                {
                    existingMembership!.RejoinAsClient();
                }
                else
                {
                    dbContext.TenantMemberships.Add(
                        TenantMembership.Create(invitation.TenantId, user.Id, TenantRole.Client));
                }

                dbContext.ClientProfiles.Add(profile);
                dbContext.ClientCoachAssignments.Add(ClientCoachAssignment.ForInvitation(
                    invitation.TenantId,
                    profile.Id,
                    coachUserId,
                    now));
                dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                    invitation.TenantId,
                    profile.Id,
                    ClientChangeSource.InvitationAcceptance,
                    [nameof(ClientProfile.UserId), nameof(ClientProfile.Email)]));
                clientProfileId = profile.Id;
            }

            legal.Record(acceptances, user.Id, invitation.TenantId, now);

            // Single-use, and concurrency-safe through two independent guards: the invitation row's
            // own optimistic concurrency refuses a second Pending -> Accepted transition, and the
            // redeemed token's write-once trigger refuses a second redemption of the same hash.
            issue.Redeem(user.Id, now);
            invitation.MarkAccepted(user.Id, now);

            // Every *other* outstanding token for this invitation is spent by the acceptance. The one
            // just redeemed is excluded explicitly rather than relying on the query to notice: the
            // redemption is not committed yet, so the database still reads it as unredeemed, and only
            // EF's identity resolution would return the instance that knows otherwise. Depending on
            // that would be depending on a detail of how the query happens to be written.
            await RevokeOutstandingTokensAsync(
                invitation.Id,
                InvitationActionMailCodes.TokenInvitationAccepted,
                now,
                cancellationToken,
                exceptIssueId: issue.Id);
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new AcceptanceOutcome(
                new InvitationAcceptanceResult(
                    InvitationAcceptanceStatus.Accepted,
                    invitation.TenantId,
                    clientProfileId,
                    SignedIn: currentUser.UserId == user.Id,
                    Kind: invitation.Kind),
                createdUser ? user : null);
        });
    }

    /// <summary>
    /// The invitations one route may see: only its own kind, and for a Coach only the client
    /// invitations that will land with them. Anything else answers like a missing row.
    /// </summary>
    private async Task<IQueryable<ClientInvitation>> ScopedAsync(
        InvitationKind kind,
        CancellationToken cancellationToken)
    {
        var query = dbContext.ClientInvitations.Where(invitation => invitation.Kind == kind);
        return await coachClientScope.RestrictedCoachUserIdAsync(cancellationToken) is { } coachUserId
            ? query.Where(invitation => invitation.AssignedCoachUserId == coachUserId)
            : query;
    }

    /// <summary>
    /// Kills every outstanding token of one invitation.
    /// </summary>
    /// <remarks>
    /// Called by a deliberate resend, a revocation and a successful acceptance — three things a person
    /// did — and never by the dispatcher. Already revoked and already redeemed rows are left exactly as
    /// they are: revocation is write-once, and rewriting a redemption would erase that a link was used.
    /// </remarks>
    private async Task RevokeOutstandingTokensAsync(
        Guid invitationId,
        string reasonCode,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        Guid? exceptIssueId = null)
    {
        var outstanding = await dbContext.InvitationTokenIssues
            .Where(issue =>
                issue.InvitationId == invitationId &&
                issue.Id != exceptIssueId &&
                issue.RevokedAtUtc == null &&
                issue.RedeemedAtUtc == null)
            .ToListAsync(cancellationToken);
        foreach (var issue in outstanding)
        {
            issue.Revoke(now, reasonCode);
        }
    }

    /// <summary>
    /// Materializes this workspace's newest request for one invitation inline, and returns the captured
    /// link.
    /// </summary>
    /// <remarks>
    /// Development and test only, and refused in Production by startup validation. It runs the same
    /// claim, recheck, mint, commit-the-hash, render and transport sequence a Worker sweep runs; what it
    /// avoids is a development environment where nothing appears to happen until a second process is
    /// started.
    /// </remarks>
    private async Task<string?> MaterializeInlineAsync(
        Guid tenantId,
        Guid invitationId,
        CancellationToken cancellationToken)
    {
        if (actionMail is not InvitationActionMailService concrete || !concrete.InlineDispatchAvailable)
        {
            return null;
        }

        var requestId = await dbContext.InvitationActionMailRequests
            .AsNoTracking()
            .Where(item => item.InvitationId == invitationId)
            .OrderByDescending(item => item.LogicalSendGeneration)
            .Select(item => (Guid?)item.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (requestId is not { } id)
        {
            return null;
        }

        await concrete.DispatchRequestAsync(tenantId, id, cancellationToken);
        return concrete.CapturedActionUrl(id);
    }

    /// <summary>
    /// The captured link for each listed invitation that still has a usable one.
    /// </summary>
    /// <remarks>
    /// Development and test only, behind exactly the gate <see cref="MaterializeInlineAsync"/> uses:
    /// the capture adapter, which startup validation refuses in Production. It exists because a
    /// deployment with no email provider has the captured link as its <i>only</i> route to an
    /// invitation, and returning it once in the create response meant that reloading the page lost it
    /// permanently — leaving a coach to revoke and re-invite to get another one.
    /// <para>
    /// Only a pending invitation's current generation is offered. A link from a superseded, revoked,
    /// accepted or expired generation does not work, and showing one is worse than showing none.
    /// </para>
    /// </remarks>
    private async Task<Dictionary<Guid, string>> CapturedLinksAsync(
        IReadOnlyCollection<ClientInvitation> invitations,
        CancellationToken cancellationToken)
    {
        if (actionMail is not InvitationActionMailService concrete || !concrete.InlineDispatchAvailable)
        {
            return [];
        }

        var currentGenerations = invitations
            .Where(invitation => invitation.Status == InvitationStatus.Pending)
            .ToDictionary(invitation => invitation.Id, invitation => invitation.LogicalSendGeneration);
        if (currentGenerations.Count == 0)
        {
            return [];
        }

        var invitationIds = currentGenerations.Keys.ToList();
        var requests = await dbContext.InvitationActionMailRequests
            .AsNoTracking()
            .Where(item => invitationIds.Contains(item.InvitationId))
            .Select(item => new { item.Id, item.InvitationId, item.LogicalSendGeneration })
            .ToListAsync(cancellationToken);

        var links = new Dictionary<Guid, string>();
        foreach (var request in requests)
        {
            if (currentGenerations.TryGetValue(request.InvitationId, out var generation) &&
                request.LogicalSendGeneration == generation &&
                concrete.CapturedActionUrl(request.Id) is { } actionUrl)
            {
                links[request.InvitationId] = actionUrl;
            }
        }

        return links;
    }

    /// <summary>
    /// Replays a spent idempotency key, or reports that the same key was used for a different payload.
    /// </summary>
    private async Task<InvitationCommandResult?> ReplayAsync(
        Guid idempotencyKey,
        string payloadFingerprint,
        CancellationToken cancellationToken)
    {
        var spent = await dbContext.InvitationActionMailRequests
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.IdempotencyKey == idempotencyKey, cancellationToken);
        if (spent is null)
        {
            return null;
        }

        if (!string.Equals(spent.PayloadFingerprint, payloadFingerprint, StringComparison.Ordinal))
        {
            return InvitationCommandResult.Conflict(
                InvitationConflictCodes.IdempotencyKeyReused,
                "This invitation request's key was already used for a different request.");
        }

        var invitation = await dbContext.ClientInvitations
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == spent.InvitationId, cancellationToken);
        return invitation is null
            ? ChangedMeanwhile()
            : new InvitationCommandResult(InvitationCommandStatus.Success, ToSummary(invitation));
    }

    private async Task<(InvitationTokenIssue Issue, ClientInvitation Invitation)?> ResolveTokenAsync(
        string token,
        CancellationToken cancellationToken)
    {
        var tokenHash = TryHashToken(token);
        if (tokenHash is null)
        {
            return null;
        }

        var issue = await dbContext.InvitationTokenIssues
            .IgnoreQueryFilters()
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.TokenHash == tokenHash, cancellationToken);
        if (issue is null)
        {
            return null;
        }

        mutableTenantContext.SetTenant(issue.TenantId);
        var invitation = await dbContext.ClientInvitations
            .IgnoreQueryFilters()
            .SingleOrDefaultAsync(
                item => item.Id == issue.InvitationId && item.TenantId == issue.TenantId,
                cancellationToken);
        return invitation is null ? null : (issue, invitation);
    }

    private async Task<InvitationAcceptanceResult?> ResolveAcceptedAsync(
        string tokenHash,
        CancellationToken cancellationToken)
    {
        var accepted = await dbContext.InvitationTokenIssues
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(issue => issue.TokenHash == tokenHash)
            .Join(
                dbContext.ClientInvitations.IgnoreQueryFilters().AsNoTracking(),
                issue => new { issue.TenantId, InvitationId = issue.InvitationId },
                invitation => new { invitation.TenantId, InvitationId = invitation.Id },
                (issue, invitation) => new
                {
                    invitation.TenantId,
                    invitation.Kind,
                    invitation.Status,
                    invitation.AcceptedByUserId,
                    issue.RedeemedAtUtc,
                    issue.RedeemedByUserId,
                })
            .SingleOrDefaultAsync(cancellationToken);
        if (accepted is null ||
            accepted.Status != InvitationStatus.Accepted ||
            accepted.AcceptedByUserId is not { } acceptedByUserId ||
            accepted.RedeemedAtUtc is null ||
            accepted.RedeemedByUserId != acceptedByUserId)
        {
            return null;
        }

        mutableTenantContext.SetTenant(accepted.TenantId);
        if (accepted.Kind == InvitationKind.Coach)
        {
            // A coach invitation created a membership and no client profile.
            return new InvitationAcceptanceResult(
                InvitationAcceptanceStatus.Accepted,
                accepted.TenantId,
                SignedIn: currentUser.UserId == acceptedByUserId,
                Kind: InvitationKind.Coach);
        }

        // The newest profile is the one this acceptance created: a former client invited back also
        // has their old, ended one here (ADR 0027).
        var profileId = await dbContext.ClientProfiles
            .AsNoTracking()
            .Where(profile => profile.UserId == acceptedByUserId)
            .OrderByDescending(profile => profile.CreatedAtUtc)
            .Select(profile => (Guid?)profile.Id)
            .FirstOrDefaultAsync(cancellationToken);
        return profileId is null
            ? null
            : new InvitationAcceptanceResult(
                InvitationAcceptanceStatus.Accepted,
                accepted.TenantId,
                profileId,
                SignedIn: currentUser.UserId == acceptedByUserId);
    }

    private static InvitationCommandResult Invalid(string field, string message) =>
        new(
            InvitationCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static InvitationSummary ToSummary(
        ClientInvitation invitation,
        string? developmentActionUrl = null) =>
        new(
            invitation.Id,
            invitation.Email,
            invitation.FirstName,
            invitation.LastName,
            invitation.Status,
            invitation.ExpiresAtUtc,
            invitation.SendCount,
            invitation.LogicalSendGeneration,
            invitation.CreatedAtUtc,
            invitation.Version,
            developmentActionUrl,
            invitation.Kind);

    private static DateOnly GetTenantDate(DateTimeOffset now, string timeZoneId) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId)).DateTime);

    /// <summary>
    /// The normalized command payload one idempotency key was spent on.
    /// </summary>
    /// <remarks>
    /// Fields are joined with a unit separator rather than a printable delimiter, so no combination of
    /// values can produce the same fingerprint as a different combination by moving a delimiter across
    /// a field boundary.
    /// </remarks>
    private static string Fingerprint(params string[] parts) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join(FieldSeparator, parts))));

    private static string? TryHashToken(string token) =>
        string.IsNullOrWhiteSpace(token) || token.Length > 512
            ? null
            : InvitationActionMailService.HashToken(token);

    private sealed record AcceptanceOutcome(
        InvitationAcceptanceResult Result,
        ApplicationUser? UserToSignIn)
    {
        public static AcceptanceOutcome From(InvitationAcceptanceStatus status) =>
            new(new InvitationAcceptanceResult(status), null);
    }
}
