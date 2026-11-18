using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A confirmation link sent again (T1a, CLI-025): asked for on its own, by password recovery for an account still
/// waiting for its confirmation, or by the house's sign-up form (T2a) or the coaches' registration form (T2c) sent again
/// for one. The coaches' and the trainees' accounts are treated alike. Either form naming a confirmed account sends its
/// owner a notice of its own kind instead, under a limit of its own.
/// </summary>
/// <remarks>
/// Every call does the same work whoever it names, as public recovery does (NOT-029): one count of the named
/// account's confirmation requests of the last day, keyed on an id that may be empty, and one request through the
/// scheduler, which itself probes and inserts once. Only that request differs, by naming the account or not, and it
/// is invisible from outside. A link asked for again also restarts a house sign-up's keeping: the sweep counts its
/// days from the newest confirmation request (CLI-025), so nothing else is written here.
/// <para>
/// The count and the request are one transaction under an advisory lock of the account's, so requests sent at the
/// same moment cannot all pass the limit. Every call takes exactly one such lock: one of its own, uncontended, when
/// nobody was named, so an unknown address waits on nobody and costs what a known one does.
/// </para>
/// </remarks>
internal sealed class ConfirmationLinkService(
    GymDbContext dbContext,
    IAccountActionMailScheduler scheduler,
    IClock clock)
    : IConfirmationLinkRequests
{
    /// <summary>Confirmation links an account may be sent in a day, the registration's own included.</summary>
    internal const int LinksPerDay = 5;

    /// <summary>The least time between two confirmation links to one account.</summary>
    internal static readonly TimeSpan LinkSpacing = TimeSpan.FromMinutes(2);

    /// <summary>
    /// Notices of one kind that somebody tried to sign up or register with a confirmed account's email, a day at most
    /// (T2a, T2c): their words never change, and a form must not become a way to fill somebody's inbox.
    /// </summary>
    internal const int SignUpAttemptNoticesPerDay = 1;

    public Task<AccountActionMailEnqueueResult> ResendAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        LinkAgainAsync(account, AccountActionMailSources.ConfirmationResend, cancellationToken);

    public Task<AccountActionMailEnqueueResult> SignUpAgainAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        LinkAgainAsync(account, AccountActionMailSources.TraineeSignUpAgain, cancellationToken);

    public Task<AccountActionMailEnqueueResult> SignUpAttemptedAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        AttemptNoticeAsync(
            account,
            AccountActionKind.SignUpAttempted,
            AccountActionMailSources.TraineeSignUpExistingAccount,
            cancellationToken);

    public Task<AccountActionMailEnqueueResult> RegistrationAgainAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        LinkAgainAsync(account, AccountActionMailSources.CoachRegistrationAgain, cancellationToken);

    public Task<AccountActionMailEnqueueResult> RegistrationAttemptedAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        AttemptNoticeAsync(
            account,
            AccountActionKind.RegistrationAttempted,
            AccountActionMailSources.CoachRegistrationExistingAccount,
            cancellationToken);

    /// <summary>
    /// A form named a confirmed account (T2a, T2c): a notice of the given kind to its owner, one of that kind a day at
    /// most. The count runs for every address, so the notice costs the same whatever the form named.
    /// </summary>
    private Task<AccountActionMailEnqueueResult> AttemptNoticeAsync(
        ApplicationUser? account,
        AccountActionKind kind,
        string source,
        CancellationToken cancellationToken) =>
        UnderTheAccountsLockAsync(account, async () =>
        {
            var recent = await RecentAsync(account, kind, cancellationToken);
            var mayBeSent = account is { EmailConfirmed: true, IsPlatformBlocked: false } &&
                            !AccountActionMailService.IsEmptiedAddress(account.Email) &&
                            recent.Count < SignUpAttemptNoticesPerDay;
            return await scheduler.RequestAsync(
                new AccountActionMailCommand(mayBeSent ? account!.Id : null, kind, source),
                cancellationToken);
        }, cancellationToken);

    private Task<AccountActionMailEnqueueResult> LinkAgainAsync(
        ApplicationUser? account,
        string source,
        CancellationToken cancellationToken) =>
        UnderTheAccountsLockAsync(account, async () =>
        {
            var mayBeSent = await MayBeSentLinkAsync(account, cancellationToken);
            return await scheduler.RequestAsync(
                new AccountActionMailCommand(
                    mayBeSent ? account!.Id : null,
                    AccountActionKind.ConfirmEmail,
                    source),
                cancellationToken);
        }, cancellationToken);

    public Task<AccountActionMailEnqueueResult> RecoverAsync(
        ApplicationUser? account,
        CancellationToken cancellationToken) =>
        UnderTheAccountsLockAsync(account, async () =>
        {
            // The count runs for every address, so recovery costs the same whatever it finds.
            var mayBeSent = await MayBeSentLinkAsync(account, cancellationToken);
            if (account is { EmailConfirmed: false })
            {
                // A reset would be refused for an address nobody proved; the link that proves it is what helps.
                return await scheduler.RequestAsync(
                    new AccountActionMailCommand(
                        mayBeSent ? account.Id : null,
                        AccountActionKind.ConfirmEmail,
                        AccountActionMailSources.PasswordRecoveryConfirmation),
                    cancellationToken);
            }

            var mayReset = account is { EmailConfirmed: true, IsPlatformBlocked: false };
            return await scheduler.RequestAsync(
                new AccountActionMailCommand(
                    mayReset ? account!.Id : null,
                    AccountActionKind.ResetPassword,
                    AccountActionMailSources.PublicPasswordRecovery),
                cancellationToken);
        }, cancellationToken);

    /// <summary>
    /// Runs the count and the request in one transaction holding the named account's advisory lock, or a lock of the
    /// call's own when nobody was named. The scheduler writes through the same unit of work, so its insert commits
    /// with the lock's release, and the next request for that account counts it.
    /// </summary>
    private Task<AccountActionMailEnqueueResult> UnderTheAccountsLockAsync(
        ApplicationUser? account,
        Func<Task<AccountActionMailEnqueueResult>> work,
        CancellationToken cancellationToken)
    {
        var key = string.Concat("confirmation-link:", (account?.Id ?? Guid.NewGuid()).ToString("N"));
        return dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            await dbContext.Database.ExecuteSqlAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0)) /* confirmation-link */",
                cancellationToken);
            var result = await work();
            await transaction.CommitAsync(cancellationToken);
            return result;
        });
    }

    /// <summary>
    /// Whether the account may be sent a confirmation link now: it exists, is still unconfirmed, is not blocked, is
    /// not an account the sweep or a closure emptied, and is under its limit (one every two minutes, five a day).
    /// </summary>
    private async Task<bool> MayBeSentLinkAsync(ApplicationUser? account, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var recent = await RecentAsync(account, AccountActionKind.ConfirmEmail, cancellationToken);
        return account is { EmailConfirmed: false, IsPlatformBlocked: false } &&
               !AccountActionMailService.IsEmptiedAddress(account.Email) &&
               recent.Count < LinksPerDay &&
               (recent.Count == 0 || recent[0] <= now - LinkSpacing);
    }

    /// <summary>
    /// The moments of the account's requests of one kind in the last day, newest first, at most a day's worth of
    /// links. Deliberately unconditional, and keyed on an id that may be empty, as the scheduler's own probe is.
    /// </summary>
    private async Task<List<DateTimeOffset>> RecentAsync(
        ApplicationUser? account,
        AccountActionKind kind,
        CancellationToken cancellationToken)
    {
        var since = clock.UtcNow.AddDays(-1);
        var subjectId = account?.Id ?? Guid.Empty;
        return await dbContext.AccountActionMailRequests
            .AsNoTracking()
            .Where(request =>
                request.SubjectUserId == subjectId &&
                request.ActionKind == kind &&
                request.RequestedAtUtc > since)
            .OrderByDescending(request => request.RequestedAtUtc)
            .Select(request => request.RequestedAtUtc)
            .Take(LinksPerDay)
            .ToListAsync(cancellationToken);
    }
}
