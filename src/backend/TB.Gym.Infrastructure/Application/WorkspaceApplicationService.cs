using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A coach's own registration and their workspace's settings.
/// </summary>
/// <remarks>
/// The coaches' registration (T2c, D19) goes through the trainees' door (T2a): nothing that lets a person in is set
/// before the mailbox is proven, and one answer whatever the address is. A new address gets an account with no
/// password, its coaching space and its Owner membership, and its confirmation link; the password and the documents
/// in force for an owner are chosen and accepted with that link (<see cref="EmailConfirmationService"/>). An address
/// still waiting for its confirmation gets its link again, under the link's limit, and nothing else is stored, so
/// the first form's space stays as it was (its name can be changed in Settings). A confirmed address gets nothing
/// stored, and its owner a notice, one a day at most.
/// </remarks>
internal sealed class WorkspaceApplicationService(
    GymDbContext dbContext,
    UserManager<ApplicationUser> userManager,
    IAccountActionMailScheduler accountActionMail,
    IConfirmationLinkRequests links,
    IClock clock,
    ITenantContext tenantContext)
    : IWorkspaceApplicationService
{
    public async Task<WorkspaceRegistrationResult> RegisterCoachAsync(
        RegisterCoachRequest request,
        CancellationToken cancellationToken)
    {
        var validationErrors = ValidateRegistration(request);
        if (validationErrors.Count > 0)
        {
            return new WorkspaceRegistrationResult(
                WorkspaceRegistrationStatus.Invalid,
                request.Email,
                Errors: validationErrors);
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        // The space's settings are judged before the address is looked up, so a refusal reads alike for every
        // address and tells nobody whether an email has an account.
        Tenant tenant;
        try
        {
            tenant = Tenant.Create(
                request.WorkspaceName,
                CreateSlug(request.WorkspaceName),
                request.TimeZoneId,
                request.DefaultCulture,
                request.DefaultCurrencyCode,
                request.WeekStartsOn);
        }
        catch (ArgumentException exception)
        {
            return InvalidRegistration(normalizedEmail, exception.PersonMessage());
        }

        var account = await userManager.FindByEmailAsync(normalizedEmail);
        // The new account's id is chosen once, outside the retries: an attempt whose commit landed but whose answer
        // was lost is recognised by the next one, which then still asks for the confirmation email.
        var newUserId = Guid.CreateVersion7();
        Registered outcome;
        try
        {
            outcome = await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(
                () => RegisterCoreAsync(request, normalizedEmail, account, tenant, newUserId, cancellationToken));
        }
        catch (DbUpdateException)
        {
            // Two forms for one new address met at a unique index: the loser stored nothing, and is answered as the
            // winner is, with an unresolved request in place of a mail.
            dbContext.ChangeTracker.Clear();
            outcome = new Registered(RegistrationMail.Nobody);
        }

        if (outcome.Errors is not null)
        {
            return new WorkspaceRegistrationResult(
                WorkspaceRegistrationStatus.Invalid,
                normalizedEmail,
                Errors: outcome.Errors);
        }

        // No token is minted here. Each branch records one durable request; the dispatcher mints the token, builds
        // the link from the configured origin and sends it. Outside Production the captured adapter materializes a
        // new account's first link inline, which is where the development confirmation link comes from: the caller
        // typed a new address, so handing them its link back discloses nothing they did not already know. The
        // account is stored by now, so a caller who went away does not stop its email from being asked for.
        var dispatch = outcome.Mail switch
        {
            RegistrationMail.NewAccount => await accountActionMail.RequestAsync(
                new AccountActionMailCommand(
                    newUserId,
                    AccountActionKind.ConfirmEmail,
                    AccountActionMailSources.CoachRegistration,
                    newUserId),
                CancellationToken.None),
            RegistrationMail.LinkAgain => await links.RegistrationAgainAsync(account, CancellationToken.None),
            RegistrationMail.Notice => await links.RegistrationAttemptedAsync(account, CancellationToken.None),
            _ => await links.RegistrationAgainAsync(null, CancellationToken.None),
        };

        return new WorkspaceRegistrationResult(
            WorkspaceRegistrationStatus.Accepted,
            normalizedEmail,
            outcome.Mail == RegistrationMail.NewAccount ? dispatch.DevelopmentActionUrl : null,
            EmailAvailable: dispatch.EmailAvailable);
    }

    private async Task<Registered> RegisterCoreAsync(
        RegisterCoachRequest request,
        string email,
        ApplicationUser? account,
        Tenant tenant,
        Guid newUserId,
        CancellationToken cancellationToken)
    {
        // A retry starts from what is stored.
        dbContext.ChangeTracker.Clear();
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        if (account is not null)
        {
            // Nothing is stored for an address that has an account: a confirmed one's owner signs in, and one still
            // waiting for its confirmation keeps what its first form stored. Either way the mailbox's owner is told.
            await transaction.CommitAsync(cancellationToken);
            return new Registered(account.EmailConfirmed ? RegistrationMail.Notice : RegistrationMail.LinkAgain);
        }

        if (await dbContext.Users.AsNoTracking().AnyAsync(user => user.Id == newUserId, cancellationToken))
        {
            // An earlier attempt of this same request was committed and only its answer was lost.
            return new Registered(RegistrationMail.NewAccount);
        }

        var now = clock.UtcNow;
        var user = new ApplicationUser
        {
            Id = newUserId,
            UserName = email,
            Email = email,
            EmailConfirmed = false,
            DisplayName = request.DisplayName.Trim(),
            PreferredCulture = tenant.DefaultCulture,
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        };

        // No password (T2c, L1): it is chosen with the link, once the mailbox is proven, with the documents.
        var stored = await userManager.CreateAsync(user);
        if (!stored.Succeeded)
        {
            // A second form with the same new address can create the account between the lookup and this insert;
            // the loser is answered as the winner is.
            return stored.Errors.Any(error =>
                error.Code is nameof(IdentityErrorDescriber.DuplicateUserName)
                    or nameof(IdentityErrorDescriber.DuplicateEmail))
                ? new Registered(RegistrationMail.Nobody)
                : new Registered(
                    RegistrationMail.Nobody,
                    new Dictionary<string, string[]>
                    {
                        ["identity"] = stored.Errors.Select(error => error.Description).ToArray(),
                    });
        }

        dbContext.Tenants.Add(tenant);
        dbContext.TenantMemberships.Add(TenantMembership.Create(tenant.Id, user.Id, TenantRole.Owner));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new Registered(RegistrationMail.NewAccount);
    }

    /// <summary>What a registration stored, and the one mail request that answers it.</summary>
    private sealed record Registered(RegistrationMail Mail, IReadOnlyDictionary<string, string[]>? Errors = null);

    private enum RegistrationMail
    {
        /// <summary>No account is named: an unresolved request, the same work as any other.</summary>
        Nobody,

        /// <summary>A new account and its space: its first confirmation link.</summary>
        NewAccount,

        /// <summary>An account still waiting for its confirmation: its link again, under the link's limit.</summary>
        LinkAgain,

        /// <summary>A confirmed account: a notice to its owner, under the notice's limit.</summary>
        Notice,
    }

    public async Task<WorkspaceDetails?> GetCurrentAsync(CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return null;
        }

        var tenant = await dbContext.Tenants
            .AsNoTracking()
            .SingleOrDefaultAsync(
                item => item.Id == tenantContext.TenantId && item.IsActive,
                cancellationToken);
        return tenant is null ? null : ToDetails(tenant);
    }

    public async Task<WorkspaceUpdateResult> UpdateCurrentAsync(
        UpdateWorkspaceRequest request,
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.NotFound);
        }

        var tenant = await dbContext.Tenants.SingleOrDefaultAsync(
            item => item.Id == tenantContext.TenantId && item.IsActive,
            cancellationToken);
        if (tenant is null)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.NotFound);
        }

        try
        {
            dbContext.Entry(tenant).Property(item => item.Version).OriginalValue = request.Version;
            tenant.UpdateSettings(
                request.Name,
                request.TimeZoneId,
                request.DefaultCulture,
                request.DefaultCurrencyCode,
                request.WeekStartsOn);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.Updated, ToDetails(tenant));
        }
        catch (ArgumentException exception)
        {
            return new WorkspaceUpdateResult(
                WorkspaceUpdateStatus.Invalid,
                Errors: new Dictionary<string, string[]> { ["workspace"] = [exception.PersonMessage()] });
        }
        catch (DbUpdateConcurrencyException)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.Conflict);
        }
    }

    public async Task<WorkspaceUpdateResult> UpdateBrandAsync(
        UpdateWorkspaceBrandRequest request,
        CancellationToken cancellationToken)
    {
        if (!tenantContext.HasTenant)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.NotFound);
        }

        var tenant = await dbContext.Tenants.SingleOrDefaultAsync(
            item => item.Id == tenantContext.TenantId && item.IsActive,
            cancellationToken);
        if (tenant is null)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.NotFound);
        }

        // A logo is a finished logo upload of this workspace (MED-013). Another workspace's asset is
        // already invisible here through the tenant filter, so it is refused like an unknown id.
        if (request.LogoAssetId is { } logoAssetId &&
            !await dbContext.MediaAssets.AsNoTracking().AnyAsync(
                item => item.Id == logoAssetId &&
                        item.Purpose == MediaPurpose.WorkspaceLogo &&
                        item.Status == MediaAssetStatus.Ready,
                cancellationToken))
        {
            return new WorkspaceUpdateResult(
                WorkspaceUpdateStatus.Invalid,
                Errors: new Dictionary<string, string[]>
                {
                    ["logoAssetId"] = ["The logo must be a finished logo upload of this coaching space."],
                });
        }

        try
        {
            dbContext.Entry(tenant).Property(item => item.Version).OriginalValue = request.Version;
            tenant.SetBrand(request.BrandColor, request.AccentColor, request.LogoAssetId);

            // Every other ready logo upload, the one replaced and any previewed but never saved, goes
            // on the shared deletion retention (MED-008), so old logos never pile up in the allowance.
            var others = await dbContext.MediaAssets
                .Where(item => item.Purpose == MediaPurpose.WorkspaceLogo &&
                               item.Status == MediaAssetStatus.Ready &&
                               item.Id != request.LogoAssetId)
                .ToListAsync(cancellationToken);
            foreach (var other in others)
            {
                other.MarkTombstoned(clock.UtcNow, MediaRetentionPolicy.DeleteRetention, isHistoricallyReferenced: false);
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.Updated, ToDetails(tenant));
        }
        catch (ArgumentException exception)
        {
            return new WorkspaceUpdateResult(
                WorkspaceUpdateStatus.Invalid,
                Errors: new Dictionary<string, string[]> { ["brand"] = [exception.PersonMessage()] });
        }
        catch (DbUpdateConcurrencyException)
        {
            return new WorkspaceUpdateResult(WorkspaceUpdateStatus.Conflict);
        }
    }

    private static Dictionary<string, string[]> ValidateRegistration(RegisterCoachRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.DisplayName) || request.DisplayName.Trim().Length > 200)
        {
            errors["displayName"] = ["Display name is required and cannot exceed 200 characters."];
        }

        var email = string.IsNullOrWhiteSpace(request.Email)
            ? string.Empty
            : request.Email.Trim().ToLowerInvariant();
        // The rule for a new account's address (CX07a, the owner's D19: the same as the trainees' form).
        if (!EmailAddressRule.Accepts(email))
        {
            errors["email"] = [EmailAddressRule.RefusedWords];
        }

        if (string.IsNullOrWhiteSpace(request.WorkspaceName) || request.WorkspaceName.Trim().Length > 200)
        {
            errors["workspaceName"] = ["Workspace name is required and cannot exceed 200 characters."];
        }

        return errors;
    }

    private static WorkspaceRegistrationResult InvalidRegistration(string email, string message) =>
        new(
            WorkspaceRegistrationStatus.Invalid,
            email,
            Errors: new Dictionary<string, string[]> { ["workspace"] = [message] });

    private static string CreateSlug(string workspaceName)
    {
        var decomposed = workspaceName.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        var previousHyphen = false;
        foreach (var character in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            if (character is >= 'a' and <= 'z' or >= '0' and <= '9')
            {
                builder.Append(character);
                previousHyphen = false;
            }
            else if (!previousHyphen && builder.Length > 0)
            {
                builder.Append('-');
                previousHyphen = true;
            }
        }

        var slugBase = builder.ToString().Trim('-');
        if (string.IsNullOrEmpty(slugBase))
        {
            slugBase = "workspace";
        }

        if (slugBase.Length > 80)
        {
            slugBase = slugBase[..80].TrimEnd('-');
        }

        var suffix = Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToLowerInvariant();
        return $"{slugBase}-{suffix}";
    }

    private WorkspaceDetails ToDetails(Tenant tenant) =>
        new(
            tenant.Id,
            tenant.Name,
            tenant.Slug,
            tenant.TimeZoneId,
            tenant.DefaultCulture,
            tenant.DefaultCurrencyCode,
            tenant.WeekStartsOn,
            // The workspace-local date, resolved from IClock through the workspace's own zone, so a
            // browser never has to work out what "today" means here.
            WorkspaceLocalDate(tenant),
            tenant.Version,
            tenant.BrandColor,
            tenant.AccentColor,
            tenant.LogoMediaAssetId);

    private DateOnly WorkspaceLocalDate(Tenant tenant) =>
        DateOnly.FromDateTime(
            TimeZoneInfo
                .ConvertTime(clock.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(tenant.TimeZoneId))
                .DateTime);
}
