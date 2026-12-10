using System.Net.Mail;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Website;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// What every part of the house's sign-up reads: which workspace is the house, its settings in force and the
/// places of a week already taken. The reads name the house's id themselves, because the public routes that call
/// them carry no workspace.
/// </summary>
internal static class HouseReader
{
    public static Task<Tenant?> FindAsync(GymDbContext dbContext, CancellationToken cancellationToken) =>
        dbContext.Tenants
            .AsNoTracking()
            .SingleOrDefaultAsync(tenant => tenant.IsHouse && tenant.IsActive, cancellationToken);

    /// <summary>The house's settings as they stand: the latest change of each (CLI-023).</summary>
    public static async Task<HouseSettings> SettingsAsync(
        GymDbContext dbContext,
        Guid houseId,
        CancellationToken cancellationToken)
    {
        var latest = await dbContext.HouseSettingChanges
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(change =>
                change.TenantId == houseId &&
                !dbContext.HouseSettingChanges.Any(later =>
                    later.TenantId == houseId &&
                    later.Setting == change.Setting &&
                    later.Sequence > change.Sequence))
            .Select(change => new { change.Setting, change.Value })
            .ToListAsync(cancellationToken);
        return HouseSettings.From(latest.Select(change => KeyValuePair.Create(change.Setting, change.Value)));
    }

    /// <summary>
    /// The house's exercises in use (LIB-004), read by the house's id because the routes that ask carry no workspace.
    /// Sign-up stays closed while there are none (CLI-024 v2, T4): a new trainee would have nothing to log. The
    /// library's alone: only the tenant filter is switched off, so a trainee's own exercises never count (LIB-008).
    /// </summary>
    public static Task<int> ExercisesInUseAsync(
        GymDbContext dbContext,
        Guid houseId,
        CancellationToken cancellationToken) =>
        dbContext.Exercises
            .IgnoreQueryFilters([GymDbContext.TenantFilter])
            .AsNoTracking()
            .CountAsync(
                exercise => exercise.TenantId == houseId && exercise.OwnerClientProfileId == null && !exercise.IsArchived,
                cancellationToken);

    /// <summary>Whether the house's sign-up takes people now: its settings filled and its library not empty (CLI-024).</summary>
    public static async Task<bool> IsOpenAsync(
        GymDbContext dbContext,
        Guid houseId,
        HouseSettings settings,
        CancellationToken cancellationToken) =>
        TraineeSignUpRule.IsOpenFor(
            settings,
            exercisesInUse: await ExercisesInUseAsync(dbContext, houseId, cancellationToken));

    /// <summary>
    /// The places of <c>[fromUtc, toUtc)</c> already taken: the sign-ups confirmed in it. A sign-up still waiting
    /// for its email holds none, so made-up addresses never fill a week (CLI-024).
    /// </summary>
    public static Task<int> ConfirmedBetweenAsync(
        GymDbContext dbContext,
        Guid houseId,
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        CancellationToken cancellationToken) =>
        dbContext.TraineeSignUps
            .IgnoreQueryFilters()
            .CountAsync(
                signUp =>
                    signUp.TenantId == houseId &&
                    signUp.ConfirmedAtUtc >= fromUtc &&
                    signUp.ConfirmedAtUtc < toUtc,
                cancellationToken);

    /// <summary>
    /// Whether another address of the same mailbox (<see cref="TraineeMailboxRule"/>) already took a place of the
    /// house's <paramref name="week"/> (T2a): one mailbox, one place a week. Read under the house's lock, from the
    /// week's places alone, so it compares at most a week's number of addresses; no key is stored.
    /// </summary>
    public static async Task<bool> MailboxHasPlaceAsync(
        GymDbContext dbContext,
        Guid houseId,
        TraineeSignUpWeek week,
        Guid userId,
        string? email,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(email))
        {
            return false;
        }

        var placed = await (
                from signUp in dbContext.TraineeSignUps.IgnoreQueryFilters().AsNoTracking()
                join user in dbContext.Users.AsNoTracking() on signUp.UserId equals user.Id
                where signUp.TenantId == houseId &&
                      signUp.ConfirmedAtUtc >= week.StartsAtUtc &&
                      signUp.ConfirmedAtUtc < week.EndsAtUtc &&
                      signUp.UserId != userId
                select user.Email)
            .ToListAsync(cancellationToken);
        var key = TraineeMailboxRule.KeyOf(email);
        return placed.Any(address =>
            address is not null &&
            string.Equals(TraineeMailboxRule.KeyOf(address), key, StringComparison.Ordinal));
    }

    /// <summary>
    /// The age a trainee's profile keeps to, for a workspace that is the house: the age in force, or while the admin
    /// has emptied that setting the last age it held (E22, T1a), so emptying it never lowers the bar to the
    /// platform's 18. Null anywhere else, and in a house that never had one, where the adults-only check stands alone.
    /// </summary>
    public static async Task<int?> MinimumSignUpAgeAsync(
        GymDbContext dbContext,
        Guid tenantId,
        CancellationToken cancellationToken)
    {
        var isHouse = await dbContext.Tenants
            .AsNoTracking()
            .AnyAsync(tenant => tenant.Id == tenantId && tenant.IsHouse, cancellationToken);
        if (!isHouse)
        {
            return null;
        }

        // The newest change that holds a value: the setting itself while it is filled, its last value once emptied.
        var lastInForce = await dbContext.HouseSettingChanges
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(change =>
                change.TenantId == tenantId &&
                change.Setting == HouseSetting.MinimumSignUpAge &&
                change.Value != null)
            .OrderByDescending(change => change.Sequence)
            .Select(change => change.Value)
            .FirstOrDefaultAsync(cancellationToken);
        return HouseSettingRule.Number(lastInForce);
    }

    /// <summary>
    /// The house's own media storage in bytes (MED-019), for a workspace that is the house today and has filled it;
    /// null anywhere else, a former house included, where the platform's allowance stands.
    /// </summary>
    public static async Task<long?> MediaStorageBytesAsync(
        GymDbContext dbContext,
        Guid tenantId,
        CancellationToken cancellationToken)
    {
        var isHouse = await dbContext.Tenants
            .AsNoTracking()
            .AnyAsync(tenant => tenant.Id == tenantId && tenant.IsHouse && tenant.IsActive, cancellationToken);
        return isHouse
            ? (await SettingsAsync(dbContext, tenantId, cancellationToken)).MediaStorageBytes
            : null;
    }
}

/// <summary>
/// Sign-up into the house with no invitation (CLI-024, ADR 0041), beside <see cref="WorkspaceApplicationService"/>'s
/// coach sign-up. It composes the Tenancy module's rule with Identity (the account, the legal gate, the confirmation
/// mail), Clients (the profile) and the Website's form stamp, as only Infrastructure may.
/// </summary>
/// <remarks>
/// A new account's sign-up stores the account, with no password, and one <see cref="TraineeSignUp"/> row, and
/// nothing else: the password and the legal acceptances are given with the confirmation link
/// (<see cref="EmailConfirmationService"/>, T2a), and the membership and the client profile are created then too
/// (<see cref="CompleteAsync"/>), which is also when a place of the week is taken. Until then the house's staff see
/// nobody, nothing can be attached to the person, a made-up address holds no place, a stranger who typed somebody
/// else's email holds no password, and a sign-up never confirmed is removed without touching one append-only
/// record. Someone signed out is answered alike whether the email is new, waits for its confirmation or has an
/// account already (T2a); someone already signed in has a confirmed account and joins at once.
/// <para>
/// Locks, always in this order: the account's own waiting sign-up row, then the house's advisory lock. A
/// confirmation, a signed-in join, the sweep and the Worker's admission all start with the row, so no two of them
/// can wait on each other (<see cref="HouseJoin"/>).
/// </para>
/// <para>
/// A log line names a reason code or an id, never a name, an email or a date of birth.
/// </para>
/// </remarks>
internal sealed class TraineeSignUpService(
    GymDbContext dbContext,
    UserManager<ApplicationUser> userManager,
    IAccountActionMailScheduler accountActionMail,
    IConfirmationLinkRequests links,
    IEmailDeliveryStatus delivery,
    LegalAcceptanceGate legal,
    TraineeSignUpStamps stamps,
    IClock clock,
    ICurrentUser currentUser,
    IMutableTenantContext tenantContext,
    HouseJoin houseJoin,
    IOptions<TraineeSignUpOptions> signUpOptions,
    ILogger<TraineeSignUpService> logger)
    : ITraineeSignUpService
{
    /// <summary>
    /// "TBHOUSE1": one place of the house's week given at a time, held from the week's count to the commit. Whoever
    /// makes the house's Free plan holds it too (<see cref="HouseFreePlan"/>).
    /// </summary>
    internal const long SignUpLockKey = 0x5442_484F_5553_4531L;

    private const string BirthDateMissing = "Enter your date of birth.";

    private const string FirstNameMissing = "First name is required and cannot exceed 100 characters.";

    private const string LastNameMissing = "Last name is required and cannot exceed 100 characters.";

    private const string BirthDateOutOfRange = "Check the year of your date of birth.";

    private static readonly Action<ILogger, Guid, Exception?> LogStored =
        LoggerMessage.Define<Guid>(
            LogLevel.Information,
            new EventId(6401, "TraineeSignUpStored"),
            "House sign-up {SignUpId} was stored.");

    private static readonly Action<ILogger, string, Exception?> LogRefused =
        LoggerMessage.Define<string>(
            LogLevel.Information,
            new EventId(6402, "TraineeSignUpRefused"),
            "A house sign-up was refused: {Reason}.");

    private static readonly Action<ILogger, string, Exception?> LogAnsweredAlike =
        LoggerMessage.Define<string>(
            LogLevel.Information,
            new EventId(6421, "TraineeSignUpAnsweredAlike"),
            "A house sign-up named an address that already has an account ({Reason}); it was answered as a new one.");

    public async Task<TraineeSignUpStatusView> GetStatusAsync(CancellationToken cancellationToken)
    {
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null)
        {
            return new TraineeSignUpStatusView(TraineeSignUpStatus.Closed);
        }

        var settings = await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken);
        var exercisesInUse = await HouseReader.ExercisesInUseAsync(dbContext, house.Id, cancellationToken);
        if (!TraineeSignUpRule.IsOpenFor(settings, exercisesInUse))
        {
            // Closed says nothing of the house to a stranger, and to the person signed in only their own waiting
            // sign-up, so the page can tell them it is kept (T1a).
            var waiting = await CallerSignUpAsync(house, cancellationToken);
            return waiting.Kind == TraineeCallerSignUp.Waiting
                ? new TraineeSignUpStatusView(
                    TraineeSignUpStatus.Closed,
                    CallerSignUp: TraineeCallerSignUp.Waiting,
                    WaitingUntil: waiting.WaitingUntil)
                : new TraineeSignUpStatusView(TraineeSignUpStatus.Closed);
        }

        var now = clock.UtcNow;
        var week = HouseJoin.WeekOf(house, now);
        var taken = await HouseReader.ConfirmedBetweenAsync(
            dbContext,
            house.Id,
            week.StartsAtUtc,
            week.EndsAtUtc,
            cancellationToken);
        var status = TraineeSignUpRule.Status(hasHouse: true, settings, exercisesInUse, signUpsThisWeek: taken);
        var caller = await CallerSignUpAsync(house, cancellationToken);
        // A waiting address of a mailbox that took this week's place (T2a) reads the week as full: its place comes with
        // the next week, so "a place is open" would only lead to a refusal.
        if (status == TraineeSignUpStatus.Open &&
            caller.Kind == TraineeCallerSignUp.Waiting &&
            await userManager.FindByIdAsync(currentUser.UserId!.Value.ToString()) is { } waitingAccount &&
            await HouseReader.MailboxHasPlaceAsync(
                dbContext,
                house.Id,
                week,
                waitingAccount.Id,
                waitingAccount.Email,
                cancellationToken))
        {
            status = TraineeSignUpStatus.Full;
        }

        return new TraineeSignUpStatusView(
            status,
            house.Name,
            house.TimeZoneId,
            settings.MinimumSignUpAge,
            status == TraineeSignUpStatus.Full ? week.EndsOnExclusive : null,
            status == TraineeSignUpStatus.Open ? stamps.Issue(now) : null,
            caller.Kind,
            caller.WaitingUntil,
            HouseCoachCard.From(settings),
            TraineeSignUpContactView.From(settings));
    }

    public async Task<TraineeRegistrationResult> RegisterAsync(
        RegisterTraineeRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var email = string.IsNullOrWhiteSpace(request.Email)
            ? string.Empty
            : request.Email.Trim().ToLowerInvariant();

        // The honeypot first, as Talk to us does (WEB-002): answered like a sign-up that worked, and its value
        // is neither stored nor logged.
        if (!string.IsNullOrWhiteSpace(request.Website))
        {
            LogRefused(logger, "honeypot", null);
            return new TraineeRegistrationResult(
                TraineeRegistrationStatus.Dropped,
                email,
                EmailAvailable: delivery.IsAvailable);
        }

        // Closed before anything else is weighed: while no workspace is the house, a setting that opens sign-up is
        // empty or the house's library holds no exercise in use, nobody is told to fix a field.
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null ||
            !await HouseReader.IsOpenAsync(
                dbContext,
                house.Id,
                await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken),
                cancellationToken))
        {
            return Refuse(TraineeRegistrationStatus.Closed, "closed", email);
        }

        var signedInUserId = currentUser.UserId;
        // Someone signed in whose own sign-up waits may send no name and no date: theirs is used (T1a), and the
        // request is weighed once it is found, under the locks.
        var errors = Validate(request, email, newAccount: signedInUserId is null);
        if (errors.Count > 0)
        {
            LogRefused(logger, "validation", null);
            return new TraineeRegistrationResult(TraineeRegistrationStatus.Invalid, email, Errors: errors);
        }

        var now = clock.UtcNow;
        switch (stamps.Check(request.FormStamp, now))
        {
            case ContactFormStampCheck.TooFast:
                return Refuse(TraineeRegistrationStatus.TooFast, "too-fast", email);
            case ContactFormStampCheck.Invalid:
                return Refuse(TraineeRegistrationStatus.StampInvalid, "stamp-invalid", email);
        }

        // The sign-up lands in the house, whatever the request carries: the route reads no workspace header,
        // and every tenant-owned row below is written inside the house's scope.
        tenantContext.SetTenant(house.Id);
        if (signedInUserId is null)
        {
            return await SignUpAsync(house.Id, request, email, now, cancellationToken);
        }

        Outcome outcome;
        try
        {
            outcome = await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(
                () => RegisterCoreAsync(house.Id, request, email, signedInUserId.Value, now, cancellationToken));
        }
        catch (DbUpdateException)
        {
            // Two requests for one account met at a unique index; the loser has stored nothing.
            dbContext.ChangeTracker.Clear();
            return Refuse(TraineeRegistrationStatus.Conflict, "conflict", email);
        }

        var result = outcome.Result;
        if (result.Status != TraineeRegistrationStatus.Joined)
        {
            LogRefused(logger, ReasonOf(result.Status), null);
            return result;
        }

        LogStored(logger, outcome.SignUpId, null);
        return result;
    }

    /// <summary>
    /// The form from someone signed out (T2a). Past the checks every form meets (closed, fields, stamp, age, full),
    /// one answer whatever the address is, and the same work: one lookup, one transaction, then one mail request.
    /// A new address gets an account with no password and a sign-up waiting for its link; an address still waiting
    /// for its confirmation gets the latest name and date of birth on its sign-up and its link again, under the
    /// link's limit; a confirmed address gets nothing stored, and its owner a notice, one a day at most.
    /// </summary>
    private async Task<TraineeRegistrationResult> SignUpAsync(
        Guid houseId,
        RegisterTraineeRequest request,
        string email,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var account = await userManager.FindByEmailAsync(email);
        // The new account's id is chosen once, outside the retries: an attempt whose commit landed but whose
        // answer was lost is recognised by the next one, which then still asks for the confirmation email.
        var newUserId = Guid.CreateVersion7();
        Anonymous outcome;
        try
        {
            outcome = await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(
                () => SignUpCoreAsync(houseId, request, email, account, newUserId, now, cancellationToken));
        }
        catch (DbUpdateException)
        {
            // Two forms for one new address met at a unique index: the loser stored nothing, and is answered as the
            // winner is, with an unresolved request in place of a mail.
            dbContext.ChangeTracker.Clear();
            outcome = new Anonymous(new TraineeRegistrationResult(TraineeRegistrationStatus.Created, email), Mail.Nobody);
        }

        var result = outcome.Result;
        if (result.Status != TraineeRegistrationStatus.Created)
        {
            LogRefused(logger, ReasonOf(result.Status), null);
            return result;
        }

        AccountActionMailEnqueueResult dispatch;
        switch (outcome.Mail)
        {
            case Mail.NewAccount:
                LogStored(logger, outcome.SignUpId, null);
                // As for a coach: a durable request for the confirmation email, materialized by the dispatcher.
                // Outside Production the captured adapter hands the link back to the caller who typed the new
                // address, and only for a new one. The account is stored by now, so a caller who went away does not
                // stop its email from being asked for.
                dispatch = await accountActionMail.RequestAsync(
                    new AccountActionMailCommand(
                        outcome.UserId,
                        AccountActionKind.ConfirmEmail,
                        AccountActionMailSources.TraineeSignUp,
                        outcome.UserId),
                    CancellationToken.None);
                break;
            case Mail.LinkAgain:
                LogAnsweredAlike(logger, "unconfirmed-account", null);
                dispatch = await links.SignUpAgainAsync(account, CancellationToken.None);
                break;
            case Mail.Notice:
                LogAnsweredAlike(logger, "confirmed-account", null);
                dispatch = await links.SignUpAttemptedAsync(account, CancellationToken.None);
                break;
            default:
                LogAnsweredAlike(logger, "account-race", null);
                dispatch = await links.SignUpAgainAsync(null, CancellationToken.None);
                break;
        }

        return result with
        {
            DevelopmentConfirmationUrl = outcome.Mail == Mail.NewAccount ? dispatch.DevelopmentActionUrl : null,
            EmailAvailable = dispatch.EmailAvailable,
        };
    }

    private async Task<Anonymous> SignUpCoreAsync(
        Guid houseId,
        RegisterTraineeRequest request,
        string email,
        ApplicationUser? account,
        Guid newUserId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // A retry starts from what is stored.
        dbContext.ChangeTracker.Clear();
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        if (account is null &&
            await dbContext.Users.AsNoTracking().AnyAsync(user => user.Id == newUserId, cancellationToken))
        {
            // An earlier attempt of this same request was committed and only its answer was lost.
            var storedSignUp = await dbContext.TraineeSignUps
                .AsNoTracking()
                .Where(signUp => signUp.UserId == newUserId)
                .Select(signUp => signUp.Id)
                .FirstOrDefaultAsync(cancellationToken);
            return new Anonymous(
                new TraineeRegistrationResult(TraineeRegistrationStatus.Created, email),
                Mail.NewAccount,
                newUserId,
                storedSignUp);
        }

        // An unconfirmed account's waiting sign-up first, then the house: the order a confirmation takes them in.
        if (account is { EmailConfirmed: false })
        {
            await LockPendingAsync(account.Id, cancellationToken);
        }

        // The week's count and the place it allows are read and written under one lock, so the last place of a
        // week is given once however many ask for it together.
        await LockHouseAsync(cancellationToken);

        // Read again under the lock: the mark and the settings are the admin's to change at any moment.
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null || house.Id != houseId)
        {
            return Anonymous.Of(TraineeRegistrationStatus.Closed, email);
        }

        var settings = await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken);
        if (!await HouseReader.IsOpenAsync(dbContext, house.Id, settings, cancellationToken))
        {
            return Anonymous.Of(TraineeRegistrationStatus.Closed, email);
        }

        // The age check, before anything is stored. Nothing of an under-age request is kept.
        var week = HouseJoin.WeekOf(house, now);
        var minimumAge = settings.MinimumSignUpAge!.Value;
        var birthDate = request.BirthDate!.Value;
        switch (TraineeSignUpRule.CheckBirthDate(birthDate, minimumAge, week.Today))
        {
            case TraineeBirthDateCheck.OutOfRange:
                return new Anonymous(new TraineeRegistrationResult(
                    TraineeRegistrationStatus.Invalid,
                    email,
                    Errors: new Dictionary<string, string[]> { ["birthDate"] = [BirthDateOutOfRange] }));
            case TraineeBirthDateCheck.TooYoung:
                return new Anonymous(new TraineeRegistrationResult(
                    TraineeRegistrationStatus.AgeNotMet,
                    email,
                    MinimumAge: minimumAge));
        }

        // A full week takes no new form, whoever the address is. A form sent while there was room may still find
        // the week full when its email is confirmed; the place is given then (CompleteAsync) or later (D13).
        if (await HouseReader.ConfirmedBetweenAsync(
                dbContext,
                house.Id,
                week.StartsAtUtc,
                week.EndsAtUtc,
                cancellationToken) >= settings.SignUpsPerWeek)
        {
            return new Anonymous(new TraineeRegistrationResult(
                TraineeRegistrationStatus.Full,
                email,
                OpensAgainOn: week.EndsOnExclusive));
        }

        var names = TraineeSignUpRule.NormalizeNames(request.FirstName, request.LastName);
        var created = new TraineeRegistrationResult(TraineeRegistrationStatus.Created, email);
        if (account is { EmailConfirmed: true })
        {
            // Sign-up asks nothing about other coaching spaces (decision 34): the owner of a confirmed address signs
            // in and joins from there. Nothing is stored; the notice tells them so.
            await transaction.CommitAsync(cancellationToken);
            return new Anonymous(created, Mail.Notice, account.Id);
        }

        if (account is not null)
        {
            // Still waiting for its confirmation: the mailbox's owner is the one who will open the link, so the
            // latest details are theirs to keep. Read under the row lock, since the link may have been opened since
            // the lookup. A sign-up whose email was proven, a coach's registration (which has no sign-up here) and a
            // blocked account take nothing new; each is answered alike and its link goes under the link's limit.
            var waiting = await dbContext.TraineeSignUps
                .IgnoreQueryFilters()
                .SingleOrDefaultAsync(
                    signUp => signUp.UserId == account.Id && signUp.ConfirmedAtUtc == null,
                    cancellationToken);
            if (waiting is { EmailConfirmedAtUtc: null } &&
                waiting.TenantId == house.Id &&
                !account.IsPlatformBlocked)
            {
                waiting.ReplaceDetails(names.FirstName, names.LastName, birthDate);
                await dbContext.SaveChangesAsync(cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
            return new Anonymous(created, Mail.LinkAgain, account.Id, waiting?.Id ?? Guid.Empty);
        }

        var user = new ApplicationUser
        {
            Id = newUserId,
            UserName = email,
            Email = email,
            EmailConfirmed = false,
            DisplayName = $"{names.FirstName} {names.LastName}",
            PreferredCulture = house.DefaultCulture,
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        };
        // No password (T2a, L1): it is chosen with the link, once the mailbox is proven.
        var stored = await userManager.CreateAsync(user);
        if (!stored.Succeeded)
        {
            // A second form with the same new address can create the account between the lookup and this insert;
            // the loser is answered as the winner is.
            return stored.Errors.Any(error =>
                error.Code is nameof(IdentityErrorDescriber.DuplicateUserName)
                    or nameof(IdentityErrorDescriber.DuplicateEmail))
                ? new Anonymous(created, Mail.Nobody)
                : new Anonymous(new TraineeRegistrationResult(
                    TraineeRegistrationStatus.Invalid,
                    email,
                    Errors: new Dictionary<string, string[]>
                    {
                        ["identity"] = stored.Errors.Select(error => error.Description).ToArray(),
                    }));
        }

        var signUp = TraineeSignUp.Request(house.Id, user.Id, names.FirstName, names.LastName, birthDate, now);
        dbContext.TraineeSignUps.Add(signUp);
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new Anonymous(created, Mail.NewAccount, user.Id, signUp.Id);
    }

    /// <summary>
    /// Takes the row lock a confirmation, a signed-in join and the sweep all take first, on the account's waiting
    /// sign-up when it has one, so they never deadlock and never both act. Runs inside the caller's transaction.
    /// </summary>
    public Task LockPendingAsync(Guid userId, CancellationToken cancellationToken) =>
        houseJoin.LockWaitingAsync(userId, cancellationToken);

    /// <summary>
    /// The email was confirmed: the account's waiting sign-up, when it has one, takes a place of the house's week
    /// and becomes a Client membership and a self-directed profile. Runs inside the confirmation's transaction,
    /// after <see cref="LockPendingAsync"/>, so the account is confirmed and joined together.
    /// </summary>
    /// <remarks>
    /// The place is given here, under the house's lock, and only while sign-up is open and the week has room. A
    /// confirmation into a week that has filled, or into a sign-up closed since, still confirms the email and
    /// leaves the sign-up waiting, marked with the moment (T1a): that is the person's turn in the line the Worker
    /// lets in as places open (D13), and where the days it is kept are counted from.
    /// </remarks>
    public async Task CompleteAsync(ApplicationUser user, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var signUp = await dbContext.TraineeSignUps
            .IgnoreQueryFilters()
            .SingleOrDefaultAsync(
                item => item.UserId == user.Id && item.ConfirmedAtUtc == null,
                cancellationToken);
        // An account the platform blocked joins nothing, as the signed-in form refuses it too; its sign-up waits
        // unmarked, and the Worker passes it over until it is swept.
        if (signUp is null || user.IsPlatformBlocked)
        {
            return;
        }

        tenantContext.SetTenant(signUp.TenantId);
        var now = clock.UtcNow;
        // The first tap of the link sets the moment; a later one keeps it.
        signUp.MarkEmailConfirmed(now);
        await LockHouseAsync(cancellationToken);
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null || house.Id != signUp.TenantId)
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            return;
        }

        // A waiting sign-up belongs to an account its own form made, with no place in the house. A membership of the
        // house now came another way (an invitation), so the sign-up is spent and removed, as the Worker's admission
        // removes one (T1a): whether the person is still here or has left, it never lets them in again.
        if (await dbContext.TenantMemberships.AnyAsync(
                membership => membership.TenantId == house.Id && membership.UserId == user.Id,
                cancellationToken))
        {
            dbContext.TraineeSignUps.Remove(signUp);
            await dbContext.SaveChangesAsync(cancellationToken);
            return;
        }

        var settings = await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken);
        var week = HouseJoin.WeekOf(house, now);
        if (!await HouseReader.IsOpenAsync(dbContext, house.Id, settings, cancellationToken) ||
            await HouseReader.ConfirmedBetweenAsync(
                dbContext,
                house.Id,
                week.StartsAtUtc,
                week.EndsAtUtc,
                cancellationToken) >= settings.SignUpsPerWeek)
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            return;
        }

        // One mailbox, one place a week (T2a): an address of a mailbox that took this week's place waits for the next.
        if (await HouseReader.MailboxHasPlaceAsync(dbContext, house.Id, week, user.Id, user.Email, cancellationToken))
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            return;
        }

        var (membership, standing) = await houseJoin.StandingAsync(house.Id, user, cancellationToken);
        if (standing != HouseStanding.MayJoin)
        {
            // A profile of the house reached the person another way since they signed up (an invitation not yet
            // accepted names their email): the sign-up waits, the Worker passes it over, and the sweep drops it in time.
            await dbContext.SaveChangesAsync(cancellationToken);
            return;
        }

        // Read before the place is given, which empties the row's typed details.
        var profile = await houseJoin.JoinAsync(
            house.Id,
            user,
            membership,
            signUp.FirstName!,
            signUp.LastName!,
            signUp.BirthDate!.Value,
            now,
            cancellationToken);
        signUp.Confirm(profile.Id, now);
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// The form from someone signed in: their account is confirmed, so they join at once, or, when their own sign-up
    /// waits for a place, finish it with what it holds (T1a).
    /// </summary>
    private async Task<Outcome> RegisterCoreAsync(
        Guid houseId,
        RegisterTraineeRequest request,
        string email,
        Guid signedInUserId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // A retry starts from what is stored.
        dbContext.ChangeTracker.Clear();
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);

        // The caller's own waiting sign-up first, then the house: the order a confirmation takes them in.
        await LockPendingAsync(signedInUserId, cancellationToken);

        // The week's count and the place it allows are read and written under one lock, so the last place of a
        // week is given once however many ask for it together.
        await LockHouseAsync(cancellationToken);

        // Read again under the lock: the mark and the settings are the admin's to change at any moment.
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null || house.Id != houseId)
        {
            return Outcome.Of(TraineeRegistrationStatus.Closed, email);
        }

        var settings = await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken);
        if (!await HouseReader.IsOpenAsync(dbContext, house.Id, settings, cancellationToken))
        {
            return Outcome.Of(TraineeRegistrationStatus.Closed, email);
        }

        // Someone signed in whose own sign-up waits finishes it with what it holds (T1a): a name or a date the
        // request leaves out is the waiting sign-up's, read under its lock, and the age is checked again below.
        var firstName = request.FirstName;
        var lastName = request.LastName;
        var typedBirthDate = request.BirthDate;
        if (string.IsNullOrWhiteSpace(firstName) || string.IsNullOrWhiteSpace(lastName) || typedBirthDate is null)
        {
            var waiting = await dbContext.TraineeSignUps
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(signUp =>
                    signUp.TenantId == house.Id &&
                    signUp.UserId == signedInUserId &&
                    signUp.ConfirmedAtUtc == null)
                .Select(signUp => new { signUp.FirstName, signUp.LastName, signUp.BirthDate })
                .SingleOrDefaultAsync(cancellationToken);
            if (waiting is not null)
            {
                firstName = string.IsNullOrWhiteSpace(firstName) ? waiting.FirstName : firstName;
                lastName = string.IsNullOrWhiteSpace(lastName) ? waiting.LastName : lastName;
                typedBirthDate ??= waiting.BirthDate;
            }

            var missing = MissingDetails(firstName, lastName, typedBirthDate);
            if (missing.Count > 0)
            {
                // Nothing waits because the place was already given (the Worker, a link tapped late, or a second
                // tap that lost the race): answered as a second join is, which the screen reads as done.
                if (waiting is null &&
                    await userManager.FindByIdAsync(signedInUserId.ToString()) is { } caller &&
                    (await houseJoin.StandingAsync(house.Id, caller, cancellationToken)).Standing ==
                        HouseStanding.AlreadyPart)
                {
                    return Outcome.Of(TraineeRegistrationStatus.AlreadyJoined, email);
                }

                return new Outcome(new TraineeRegistrationResult(TraineeRegistrationStatus.Invalid, email, Errors: missing));
            }
        }

        // The age check, before anything is stored. Nothing of an under-age request is kept.
        var week = HouseJoin.WeekOf(house, now);
        var minimumAge = settings.MinimumSignUpAge!.Value;
        var birthDate = typedBirthDate!.Value;
        switch (TraineeSignUpRule.CheckBirthDate(birthDate, minimumAge, week.Today))
        {
            case TraineeBirthDateCheck.OutOfRange:
                return new Outcome(new TraineeRegistrationResult(
                    TraineeRegistrationStatus.Invalid,
                    email,
                    Errors: new Dictionary<string, string[]> { ["birthDate"] = [BirthDateOutOfRange] }));
            case TraineeBirthDateCheck.TooYoung:
                return new Outcome(new TraineeRegistrationResult(
                    TraineeRegistrationStatus.AgeNotMet,
                    email,
                    MinimumAge: minimumAge));
        }

        var full = await HouseReader.ConfirmedBetweenAsync(
            dbContext,
            house.Id,
            week.StartsAtUtc,
            week.EndsAtUtc,
            cancellationToken) >= settings.SignUpsPerWeek;
        var names = TraineeSignUpRule.NormalizeNames(firstName, lastName);
        return await JoinSignedInAsync(
            house.Id,
            signedInUserId,
            request,
            email,
            names,
            birthDate,
            week,
            full,
            now,
            transaction,
            cancellationToken);
    }

    private async Task<Outcome> JoinSignedInAsync(
        Guid houseId,
        Guid userId,
        RegisterTraineeRequest request,
        string email,
        (string FirstName, string LastName) names,
        DateOnly birthDate,
        TraineeSignUpWeek week,
        bool full,
        DateTimeOffset now,
        Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction transaction,
        CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || user.IsPlatformBlocked || !user.EmailConfirmed)
        {
            return Outcome.Of(TraineeRegistrationStatus.Conflict, email);
        }

        if (!string.Equals(user.NormalizedEmail, userManager.NormalizeEmail(email), StringComparison.Ordinal))
        {
            return Outcome.Of(TraineeRegistrationStatus.WrongSignedInAccount, email);
        }

        var (membership, standing) = await houseJoin.StandingAsync(houseId, user, cancellationToken);
        switch (standing)
        {
            case HouseStanding.AlreadyPart:
                return Outcome.Of(TraineeRegistrationStatus.AlreadyJoined, email);
            case HouseStanding.FormerStaff:
                return Outcome.Of(TraineeRegistrationStatus.FormerStaff, email);
            case HouseStanding.EndedByTheHouse:
                return Outcome.Of(TraineeRegistrationStatus.EndedByTheHouse, email);
        }

        // One sign-up an account in a house week: someone who left cannot come and go, taking a place and
        // leaving an ended record each time.
        if (await dbContext.TraineeSignUps.AnyAsync(
                signUp =>
                    signUp.UserId == user.Id &&
                    signUp.ConfirmedAtUtc >= week.StartsAtUtc &&
                    signUp.ConfirmedAtUtc < week.EndsAtUtc,
                cancellationToken))
        {
            return new Outcome(new TraineeRegistrationResult(
                TraineeRegistrationStatus.AlreadySignedUpThisWeek,
                email,
                OpensAgainOn: week.EndsOnExclusive));
        }

        // One mailbox, one place a week (T2a): another address of theirs that took this week's place counts as theirs.
        if (await HouseReader.MailboxHasPlaceAsync(dbContext, houseId, week, user.Id, user.Email, cancellationToken))
        {
            return new Outcome(new TraineeRegistrationResult(
                TraineeRegistrationStatus.AlreadySignedUpThisWeek,
                email,
                OpensAgainOn: week.EndsOnExclusive));
        }

        if (full)
        {
            return new Outcome(new TraineeRegistrationResult(
                TraineeRegistrationStatus.Full,
                email,
                OpensAgainOn: week.EndsOnExclusive));
        }

        // Their platform acceptances count, as at an invitation; the house's own documents are theirs to tick.
        var acceptances = await legal.CheckAsync(
            LegalAudience.Trainee,
            user.Id,
            houseId,
            request.LegalDocumentIds,
            cancellationToken);
        if (acceptances is null)
        {
            return Outcome.Of(TraineeRegistrationStatus.LegalAcceptanceRequired, email);
        }

        var profile = await houseJoin.JoinAsync(
            houseId,
            user,
            membership,
            names.FirstName,
            names.LastName,
            birthDate,
            now,
            cancellationToken);
        // A sign-up of theirs that waited for a place, its email confirmed into a full week, is the one that
        // takes the place now; nobody has two.
        var signUp = await dbContext.TraineeSignUps.SingleOrDefaultAsync(
            item => item.UserId == user.Id && item.ConfirmedAtUtc == null,
            cancellationToken);
        if (signUp is not null)
        {
            signUp.Confirm(profile.Id, now);
        }
        else
        {
            signUp = TraineeSignUp.Joined(houseId, user.Id, profile.Id, now);
            dbContext.TraineeSignUps.Add(signUp);
        }

        legal.Record(acceptances, user.Id, houseId, now);
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new Outcome(
            new TraineeRegistrationResult(TraineeRegistrationStatus.Joined, email),
            user.Id,
            signUp.Id);
    }

    /// <summary>
    /// What the signed-in caller's own sign-up comes to, for the page that would otherwise offer them the form:
    /// a client of the house today, a sign-up of theirs waiting for a place with the last house day it is kept
    /// (T1a), or nothing to say.
    /// </summary>
    private async Task<(TraineeCallerSignUp? Kind, DateOnly? WaitingUntil)> CallerSignUpAsync(
        Tenant house,
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return (null, null);
        }

        if (await dbContext.TenantMemberships.AsNoTracking().AnyAsync(
                membership =>
                    membership.TenantId == house.Id &&
                    membership.UserId == userId &&
                    membership.Role == TenantRole.Client &&
                    membership.Status == MembershipStatus.Active,
                cancellationToken))
        {
            return (TraineeCallerSignUp.Joined, null);
        }

        var waiting = await dbContext.TraineeSignUps
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(signUp => signUp.TenantId == house.Id && signUp.UserId == userId && signUp.ConfirmedAtUtc == null)
            .Select(signUp => new { signUp.EmailConfirmedAtUtc, signUp.RequestedAtUtc })
            .SingleOrDefaultAsync(cancellationToken);
        if (waiting is null)
        {
            return (null, null);
        }

        // Someone signed in has a confirmed email, so their sign-up is kept as the sweep keeps a confirmed one.
        return (
            TraineeCallerSignUp.Waiting,
            TraineeSignUpRule.WaitingUntil(
                waiting.EmailConfirmedAtUtc ?? waiting.RequestedAtUtc,
                signUpOptions.Value.RemoveWaitingAfterDays,
                TimeZoneInfo.FindSystemTimeZoneById(house.TimeZoneId)));
    }

    private Task LockHouseAsync(CancellationToken cancellationToken) => houseJoin.LockHouseAsync(cancellationToken);

    /// <summary>
    /// The form's fields, as far as they can be weighed before anything is read. A missing name or date of birth is
    /// refused here for a new account only: someone signed in may be finishing their own waiting sign-up, which holds
    /// them, and is weighed once it is read (<see cref="MissingDetails"/>).
    /// </summary>
    private static Dictionary<string, string[]> Validate(RegisterTraineeRequest request, string email, bool newAccount)
    {
        var errors = new Dictionary<string, string[]>();
        if (NameIsWrong(request.FirstName, required: newAccount))
        {
            errors["firstName"] = [FirstNameMissing];
        }

        if (NameIsWrong(request.LastName, required: newAccount))
        {
            errors["lastName"] = [LastNameMissing];
        }

        // A new account's address meets the rule for a new address (CX07a); someone signed in sends the address their
        // account already holds, which is taken as it is.
        if (newAccount
                ? !EmailAddressRule.Accepts(email)
                : !MailAddress.TryCreate(email, out _) || email.Length > EmailAddressRule.MaximumLength)
        {
            errors["email"] = [EmailAddressRule.RefusedWords];
        }

        if (newAccount && request.BirthDate is null)
        {
            errors["birthDate"] = [BirthDateMissing];
        }

        return errors;
    }

    /// <summary>What a signed-in join still lacks once its own waiting sign-up filled what it could.</summary>
    private static Dictionary<string, string[]> MissingDetails(string? firstName, string? lastName, DateOnly? birthDate)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(firstName))
        {
            errors["firstName"] = [FirstNameMissing];
        }

        if (string.IsNullOrWhiteSpace(lastName))
        {
            errors["lastName"] = [LastNameMissing];
        }

        if (birthDate is null)
        {
            errors["birthDate"] = [BirthDateMissing];
        }

        return errors;
    }

    private static bool NameIsWrong(string? name, bool required) =>
        string.IsNullOrWhiteSpace(name)
            ? required
            : name.Trim().Length > TraineeSignUp.NameMaximumLength;

    private TraineeRegistrationResult Refuse(TraineeRegistrationStatus status, string reason, string email)
    {
        LogRefused(logger, reason, null);
        return new TraineeRegistrationResult(status, email);
    }

    private static string ReasonOf(TraineeRegistrationStatus status) => status switch
    {
        TraineeRegistrationStatus.Closed => "closed",
        TraineeRegistrationStatus.Full => "full",
        TraineeRegistrationStatus.Invalid => "validation",
        TraineeRegistrationStatus.AgeNotMet => "age",
        TraineeRegistrationStatus.WrongSignedInAccount => "wrong-account",
        TraineeRegistrationStatus.AlreadyJoined => "already-joined",
        TraineeRegistrationStatus.FormerStaff => "former-staff",
        TraineeRegistrationStatus.EndedByTheHouse => "ended-by-the-house",
        TraineeRegistrationStatus.AlreadySignedUpThisWeek => "once-a-week",
        TraineeRegistrationStatus.LegalAcceptanceRequired => "legal",
        _ => "conflict",
    };

    private sealed record Outcome(TraineeRegistrationResult Result, Guid UserId = default, Guid SignUpId = default)
    {
        public static Outcome Of(TraineeRegistrationStatus status, string email) =>
            new(new TraineeRegistrationResult(status, email));
    }

    /// <summary>What a form from someone signed out came to, and which mail it asks for once committed.</summary>
    private sealed record Anonymous(
        TraineeRegistrationResult Result,
        Mail Mail = Mail.Nobody,
        Guid UserId = default,
        Guid SignUpId = default)
    {
        public static Anonymous Of(TraineeRegistrationStatus status, string email) =>
            new(new TraineeRegistrationResult(status, email));
    }

    private enum Mail
    {
        /// <summary>No account is named: an unresolved request, the same work as any other.</summary>
        Nobody,

        /// <summary>A new account: its first confirmation link.</summary>
        NewAccount,

        /// <summary>An account still waiting for its confirmation: its link again, under the link's limit.</summary>
        LinkAgain,

        /// <summary>A confirmed account: a notice to its owner, under the notice's limit.</summary>
        Notice,
    }
}

/// <summary>
/// Confirms an email and, in the same transaction, completes what the confirmation was waiting for: a sign-up into
/// the house (CLI-024), or a coach's registration (T2c), whose password and documents are given here. Every account
/// still unconfirmed chooses its password here (T2a, T2c), so a password typed on a form before the mailbox was proven,
/// a coach's from before T2c included, never survives the confirmation.
/// </summary>
/// <remarks>
/// The link is judged before anything else is answered, so a caller without it learns nothing of the account. The
/// password chosen here replaces any the account had, which also rotates its security stamp, so this link and every
/// older one are spent and a session nobody proved the mailbox for cannot exist. A stranger's wrong passwords before
/// that count for nothing afterwards: the failed count and any lock are cleared with it.
/// <para>
/// Locks, in the order a sign-up, the sweep and a closing take them: the account's waiting sign-up row, the account's
/// row, then the house's lock and the legal documents' shared one. Two tabs confirming at once queue on the first,
/// and the second finds its link spent.
/// </para>
/// </remarks>
internal sealed class EmailConfirmationService(
    GymDbContext dbContext,
    UserManager<ApplicationUser> userManager,
    TraineeSignUpService signUps,
    HouseJoin houseJoin,
    LegalAcceptanceGate legal,
    IMutableTenantContext tenantContext,
    IClock clock)
    : IEmailConfirmationService
{
    public async Task<EmailConfirmationCheck?> CheckAsync(
        Guid userId,
        string token,
        CancellationToken cancellationToken)
    {
        var user = await FindAsync(userId);
        if (user is null || !await IsValidAsync(user, token))
        {
            return null;
        }

        var signUp = await WaitingSignUpAsync(user.Id, cancellationToken);
        var completesSignUp = CompletesSignUp(user, signUp);
        var ownedSpace = completesSignUp ? null : await RegisteredSpaceAsync(user, cancellationToken);
        IReadOnlyList<LegalDocumentToAccept> documents = completesSignUp
            ? await legal.ToAcceptAsync(LegalAudience.Trainee, user.Id, signUp!.TenantId, cancellationToken)
            : ownedSpace is { } space
                ? await legal.ToAcceptAsync(LegalAudience.Owner, user.Id, space, cancellationToken)
                : [];
        return new EmailConfirmationCheck(PasswordNeeded(user), documents, user.Email ?? string.Empty, completesSignUp);
    }

    public async Task<EmailConfirmationResult> ConfirmAsync(
        EmailConfirmationCommand command,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(command);
        // The stamp an attempt wrote with the password, kept across the strategy's retries: an attempt whose commit
        // landed but whose answer was lost is recognised by the next, which would otherwise find its own new stamp
        // and call the link spent.
        string? stampWritten = null;
        return await dbContext.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // A retry starts from what is stored: the account is read again inside each attempt. Every refusal below
            // returns before the commit, so it changes nothing, the link included.
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            await signUps.LockPendingAsync(command.UserId, cancellationToken);
            await dbContext.Database.ExecuteSqlAsync(
                $"""SELECT 1 FROM identity."Users" WHERE "Id" = {command.UserId} FOR UPDATE /* email-confirmation */""",
                cancellationToken);
            var user = await FindAsync(command.UserId);
            if (stampWritten is not null &&
                user is { EmailConfirmed: true } &&
                string.Equals(user.SecurityStamp, stampWritten, StringComparison.Ordinal))
            {
                return new EmailConfirmationResult(EmailConfirmationStatus.Confirmed, PasswordChosen: true);
            }

            if (user is null || !await IsValidAsync(user, command.Token))
            {
                return new EmailConfirmationResult(EmailConfirmationStatus.InvalidLink);
            }

            var signUp = await WaitingSignUpAsync(user.Id, cancellationToken);
            var completesSignUp = CompletesSignUp(user, signUp);
            var ownedSpace = completesSignUp ? null : await RegisteredSpaceAsync(user, cancellationToken);
            var passwordNeeded = PasswordNeeded(user);
            if (passwordNeeded)
            {
                if (string.IsNullOrEmpty(command.Password))
                {
                    return new EmailConfirmationResult(EmailConfirmationStatus.PasswordRequired);
                }

                var refused = await PasswordErrorsAsync(user, command.Password);
                if (refused.Count > 0)
                {
                    return new EmailConfirmationResult(EmailConfirmationStatus.PasswordRefused, PasswordErrors: refused);
                }
            }

            IReadOnlyList<CurrentLegalDocument> acceptances = [];
            if (completesSignUp)
            {
                // The order a signed-in join takes: the house's lock, then the documents' (CLI-010).
                tenantContext.SetTenant(signUp!.TenantId);
                await houseJoin.LockHouseAsync(cancellationToken);
                var named = await legal.CheckAsync(
                    LegalAudience.Trainee,
                    user.Id,
                    signUp.TenantId,
                    command.LegalDocumentIds,
                    cancellationToken);
                if (named is null)
                {
                    return new EmailConfirmationResult(EmailConfirmationStatus.LegalAcceptanceRequired);
                }

                acceptances = named;
            }
            else if (ownedSpace is { } space)
            {
                // A coach's registration (T2c): the documents in force for a new owner, for the platform and for the
                // space the form opened, are accepted here rather than on the form (CLI-010).
                var named = await legal.CheckAsync(
                    LegalAudience.Owner,
                    user.Id,
                    space,
                    command.LegalDocumentIds,
                    cancellationToken);
                if (named is null)
                {
                    return new EmailConfirmationResult(EmailConfirmationStatus.LegalAcceptanceRequired);
                }

                acceptances = named;
            }

            // Confirmed before the password changes the stamp the link was minted against.
            if (!(await userManager.ConfirmEmailAsync(user, command.Token)).Succeeded)
            {
                return new EmailConfirmationResult(EmailConfirmationStatus.InvalidLink);
            }

            if (passwordNeeded)
            {
                if (await userManager.HasPasswordAsync(user))
                {
                    Ensure(await userManager.RemovePasswordAsync(user));
                }

                var added = await userManager.AddPasswordAsync(user, command.Password!);
                if (!added.Succeeded)
                {
                    return new EmailConfirmationResult(
                        EmailConfirmationStatus.PasswordRefused,
                        PasswordErrors: added.Errors.Select(error => error.Description).ToArray());
                }

                user.AccessFailedCount = 0;
                user.LockoutEnd = null;
                if (completesSignUp)
                {
                    // The name the mailbox's owner gave last, which a form sent again may have replaced.
                    user.DisplayName = $"{signUp!.FirstName} {signUp.LastName}";
                }

                Ensure(await userManager.UpdateAsync(user));
            }

            if (completesSignUp)
            {
                legal.Record(acceptances, user.Id, signUp!.TenantId, clock.UtcNow);
            }
            else if (ownedSpace is { } space)
            {
                legal.Record(acceptances, user.Id, space, clock.UtcNow);
            }

            await signUps.CompleteAsync(user, cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            stampWritten = passwordNeeded ? user.SecurityStamp : null;
            await transaction.CommitAsync(cancellationToken);
            return new EmailConfirmationResult(EmailConfirmationStatus.Confirmed, PasswordChosen: passwordNeeded);
        });
    }

    /// <summary>
    /// The sign-up a confirmation completes: the account's own, still waiting, while its email is unproven. Once it
    /// is proven the account chose its password with that link, and its sign-up waits for a place alone.
    /// </summary>
    private static bool CompletesSignUp(ApplicationUser user, TraineeSignUp? signUp) =>
        signUp is not null && !user.EmailConfirmed;

    /// <summary>
    /// An account with no password, and every account still unconfirmed, choose one here (T2a, T2c): nobody had
    /// proven the mailbox when any earlier password was typed.
    /// </summary>
    private static bool PasswordNeeded(ApplicationUser user) =>
        user.PasswordHash is null || !user.EmailConfirmed;

    /// <summary>
    /// The space a coach's registration opened, while its email is unproven: the account's one active Owner
    /// membership. An account that a house sign-up waits for owns none, since neither form stores anything for an
    /// address that already has an account.
    /// </summary>
    private async Task<Guid?> RegisteredSpaceAsync(ApplicationUser user, CancellationToken cancellationToken) =>
        user.EmailConfirmed
            ? null
            : await dbContext.TenantMemberships
                .AsNoTracking()
                .IgnoreQueryFilters()
                .Where(membership =>
                    membership.UserId == user.Id &&
                    membership.Role == TenantRole.Owner &&
                    membership.Status == MembershipStatus.Active)
                .OrderBy(membership => membership.TenantId)
                .Select(membership => (Guid?)membership.TenantId)
                .FirstOrDefaultAsync(cancellationToken);

    private async Task<ApplicationUser?> FindAsync(Guid userId) =>
        userId == Guid.Empty ? null : await userManager.FindByIdAsync(userId.ToString());

    /// <summary>Whether the code is this account's live confirmation code. Spends nothing.</summary>
    private Task<bool> IsValidAsync(ApplicationUser user, string token) =>
        userManager.VerifyUserTokenAsync(
            user,
            userManager.Options.Tokens.EmailConfirmationTokenProvider,
            UserManager<ApplicationUser>.ConfirmEmailTokenPurpose,
            token);

    private Task<TraineeSignUp?> WaitingSignUpAsync(Guid userId, CancellationToken cancellationToken) =>
        dbContext.TraineeSignUps
            .IgnoreQueryFilters()
            .SingleOrDefaultAsync(
                signUp => signUp.UserId == userId && signUp.ConfirmedAtUtc == null,
                cancellationToken);

    /// <summary>The password rule's refusals in the app's own words, before anything is written.</summary>
    private async Task<IReadOnlyList<string>> PasswordErrorsAsync(ApplicationUser user, string password)
    {
        var errors = new List<string>();
        foreach (var validator in userManager.PasswordValidators)
        {
            var result = await validator.ValidateAsync(userManager, user, password);
            errors.AddRange(result.Errors.Select(error => error.Description));
        }

        return errors;
    }

    /// <summary>A write that cannot fail for a reason the person could fix; one that does stops the confirmation.</summary>
    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException("The account could not be updated while confirming its email.");
        }
    }
}
