namespace TB.Gym.Modules.Tenancy;

/// <summary>Sign-up into the house with no invitation (CLI-024, ADR 0041).</summary>
public interface ITraineeSignUpService
{
    /// <summary>What the public sign-up page may know: open, full for the week or closed.</summary>
    Task<TraineeSignUpStatusView> GetStatusAsync(CancellationToken cancellationToken);

    Task<TraineeRegistrationResult> RegisterAsync(
        RegisterTraineeRequest request,
        CancellationToken cancellationToken);
}

/// <summary>The platform admin's read of the house and the one write of its settings (CLI-023).</summary>
public interface IHouseAdminService
{
    Task<HouseAdminView> GetAsync(CancellationToken cancellationToken);

    Task<HouseSettingResult> ChangeSettingAsync(
        HouseSetting setting,
        ChangeHouseSettingRequest request,
        CancellationToken cancellationToken);
}

/// <summary>
/// Removes the house's sign-ups whose email was never confirmed, and those confirmed that waited for a place longer
/// than they are kept (CLI-025). The Worker runs it.
/// </summary>
public interface ITraineeSignUpSweep
{
    Task<TraineeSignUpSweepResult> RunAsync(CancellationToken cancellationToken);
}

/// <param name="Removed">Sign-ups removed, a never-confirmed one with its account emptied.</param>
/// <param name="Skipped">Sign-ups that changed while being swept, or failed, and wait for the next sweep.</param>
public sealed record TraineeSignUpSweepResult(int Removed, int Skipped);

/// <summary>
/// Lets confirmed sign-ups that wait for a place into the house as places open (D13, CLI-024): oldest first, while
/// sign-up is open and the week has room, each emailed once. The Worker runs it on every tick.
/// </summary>
public interface ITraineeAdmission
{
    Task<TraineeAdmissionResult> RunAsync(CancellationToken cancellationToken);
}

/// <param name="Admitted">Sign-ups that became trainees of the house, each emailed once.</param>
/// <param name="Skipped">
/// Sign-ups passed over this time: still waiting when too young for the age in force, blocked or changed while being
/// let in; removed as spent when the account came into the house another way (T1a).
/// </param>
public sealed record TraineeAdmissionResult(int Admitted, int Skipped);

/// <summary>
/// What the public page reads before it shows a form. A closed sign-up says nothing else to a stranger: not whether
/// a house exists, nor its name. Its own waiting sign-up is said to the person signed in (T1a).
/// </summary>
/// <param name="WorkspaceName">The house's name, while sign-up is open or full.</param>
/// <param name="TimeZoneId">The house's clock, which its training days follow; while open or full.</param>
/// <param name="MinimumAge">The age a person must have reached; while open or full.</param>
/// <param name="OpensAgainOn">While full: the first day of the house's next week, in the house's time.</param>
/// <param name="FormStamp">While open: the stamp the form sends back, proving it was on screen for a moment (WEB-002).</param>
/// <param name="CallerSignUp">
/// For someone signed in, while open, full or closed: whether they are a client of the house already, or have a
/// sign-up whose email was confirmed and which waits for a place. Null for anyone else.
/// </param>
/// <param name="WaitingUntil">
/// With <see cref="TraineeCallerSignUp.Waiting"/>: the last house day the waiting sign-up is kept, after which the
/// Worker removes it (D13, L4).
/// </param>
/// <param name="Coach">
/// TB Gym's coach card (CX19c), while sign-up is open or full and the house's settings hold the coach's name; never
/// while closed.
/// </param>
/// <param name="Contact">
/// TB Gym's WhatsApp and its hours (CLI-024, the trainee fix plan's CX30), while sign-up is open or full and the
/// house's number is set, to a visitor and to someone signed in alike; never while closed (ADR 0041).
/// </param>
public sealed record TraineeSignUpStatusView(
    TraineeSignUpStatus Status,
    string? WorkspaceName = null,
    string? TimeZoneId = null,
    int? MinimumAge = null,
    DateOnly? OpensAgainOn = null,
    string? FormStamp = null,
    TraineeCallerSignUp? CallerSignUp = null,
    DateOnly? WaitingUntil = null,
    HouseCoachCardView? Coach = null,
    TraineeSignUpContactView? Contact = null);

/// <summary>
/// TB Gym's WhatsApp as `/train` shows it (CLI-024, CX30), from the house's settings (CLI-023). Named apart from the
/// trainee's own read of it in Subscriptions, so the generated client keeps two schemas.
/// </summary>
/// <param name="WhatsAppNumber">The number in international form, a + and its digits, such as +96170123456.</param>
/// <param name="Hours">When TB Gym answers there, as the admin typed it; null shows the number alone.</param>
public sealed record TraineeSignUpContactView(string WhatsAppNumber, string? Hours)
{
    /// <summary>The contact the settings make, or none while the number is empty.</summary>
    public static TraineeSignUpContactView? From(HouseSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        return settings.ContactWhatsApp is { } number
            ? new TraineeSignUpContactView(number, settings.ContactWhatsAppHours)
            : null;
    }
}

/// <summary>
/// TB Gym's coach card (CLI-026, the trainee fix plan's CX19c): the first name and up to two lines, as the house's
/// settings hold them (<see cref="HouseCoachCard"/>). The photo is a file of the web build, never part of this.
/// </summary>
/// <param name="LineOne">The first line, or null while that setting is empty.</param>
/// <param name="LineTwo">The second line, or null while that setting is empty.</param>
public sealed record HouseCoachCardView(string FirstName, string? LineOne, string? LineTwo);

/// <summary>TB Gym's coach card for a current client of the house (CX19c).</summary>
public interface IHouseCoachCardService
{
    Task<HouseCoachCardRead> GetOwnAsync(CancellationToken cancellationToken);
}

/// <param name="Card">With <see cref="HouseCoachCardReadStatus.Card"/>: the card.</param>
public sealed record HouseCoachCardRead(HouseCoachCardReadStatus Status, HouseCoachCardView? Card = null);

public enum HouseCoachCardReadStatus
{
    /// <summary>Outside the house, or not a current client there.</summary>
    NotFound = 1,

    /// <summary>The house's settings hold no coach's name, so there is no card.</summary>
    Empty = 2,

    Card = 3,
}

public enum TraineeCallerSignUp
{
    /// <summary>A sign-up of theirs waits: for its email to be confirmed, or for a place of a week that was full.</summary>
    Waiting = 1,

    /// <summary>They are a client of the house today.</summary>
    Joined = 2,
}

/// <summary>
/// The sign-up form. Someone already signed in joins at once with the account they have; a new person gets an
/// account with no password, which waits for its email to be confirmed. The password and the documents are chosen
/// at that confirmation, once the mailbox is proven (T2a, L1), so the form asks for neither.
/// </summary>
/// <param name="FirstName">Required, except from someone signed in whose own sign-up waits: theirs is used (T1a).</param>
/// <param name="LastName">As <paramref name="FirstName"/>.</param>
/// <param name="BirthDate">As <paramref name="FirstName"/>.</param>
/// <param name="Website">The honeypot: a field no person sees. Filled, the request is answered as accepted and kept nowhere.</param>
/// <param name="FormStamp">The stamp the status read handed out.</param>
/// <param name="LegalDocumentIds">
/// Read only from someone signed in, who joins at once: the documents in force for a house trainee they ticked
/// (CLI-010). A new person accepts them when they confirm their email, so from anyone else they are ignored.
/// </param>
public sealed record RegisterTraineeRequest(
    string? FirstName,
    string? LastName,
    string Email,
    DateOnly? BirthDate,
    string? FormStamp = null,
    string? Website = null,
    IReadOnlyList<Guid>? LegalDocumentIds = null);

/// <param name="Joined">
/// True when the person was signed in and joined at once; false when a new account now waits for its confirmation.
/// </param>
/// <param name="EmailAvailable">False when this deployment sends no email, so no confirmation link is coming.</param>
public sealed record TraineeRegistrationResponse(
    string Email,
    string? DevelopmentConfirmationUrl,
    bool EmailAvailable,
    bool Joined);

public sealed record TraineeRegistrationResult(
    TraineeRegistrationStatus Status,
    string Email = "",
    string? DevelopmentConfirmationUrl = null,
    bool EmailAvailable = true,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    int? MinimumAge = null,
    DateOnly? OpensAgainOn = null);

public enum TraineeRegistrationStatus
{
    /// <summary>
    /// Answered for every new form from someone signed out (T2a): a new account stored, an unconfirmed one given the
    /// latest details and its link again, or a confirmed one told by email; one answer, so the form says nothing of
    /// whether the email has an account.
    /// </summary>
    Created = 1,

    /// <summary>A signed-in account joined the house at once.</summary>
    Joined = 2,

    /// <summary>The honeypot was filled: answered as created, kept nowhere.</summary>
    Dropped = 3,

    Closed = 4,

    Full = 5,

    Invalid = 6,

    /// <summary>Sent sooner after the form appeared than a person could.</summary>
    TooFast = 7,

    /// <summary>The form stamp is missing, forged or older than a day.</summary>
    StampInvalid = 8,

    /// <summary>The date of birth has not reached the house's age.</summary>
    AgeNotMet = 9,

    /// <summary>The form names a different email from the account that is signed in.</summary>
    WrongSignedInAccount = 11,

    /// <summary>The signed-in account is part of the house today, as a client or on its team.</summary>
    AlreadyJoined = 12,

    /// <summary>A legal document in force was not named, or one named has since been replaced.</summary>
    LegalAcceptanceRequired = 13,

    Conflict = 14,

    /// <summary>The signed-in account used to be on the house's team: its one membership row is a team member's.</summary>
    FormerStaff = 15,

    /// <summary>
    /// The house ended this person's coaching, or they left while it had blocked their access: coming back is the
    /// house's choice (an invitation), never their own.
    /// </summary>
    EndedByTheHouse = 16,

    /// <summary>
    /// The signed-in account, or another address of the same mailbox (<see cref="TraineeMailboxRule"/>), already took
    /// a place of this house week; it signs up again from the next.
    /// </summary>
    AlreadySignedUpThisWeek = 17,
}

/// <param name="House">The workspace marked as the house; null while none is.</param>
/// <param name="Settings">Every house setting, each with its value in force and who last changed it; empty with no house.</param>
/// <param name="SignUp">Where sign-up stands this week; null with no house.</param>
public sealed record HouseAdminView(
    HouseWorkspaceView? House,
    IReadOnlyList<HouseSettingView> Settings,
    HouseSignUpView? SignUp);

public sealed record HouseWorkspaceView(
    Guid TenantId,
    string Name,
    string Slug,
    string TimeZoneId,
    DayOfWeek WeekStartsOn,
    DateOnly CurrentDate);

/// <param name="Value">The value in force; null while the setting is empty.</param>
/// <param name="Version">The number of the change in force, 0 while the setting was never changed. A change sends it back.</param>
public sealed record HouseSettingView(
    HouseSetting Setting,
    string? Value,
    int Version,
    DateTimeOffset? ChangedAtUtc = null,
    Guid? ChangedByUserId = null,
    string? ChangedByName = null);

/// <param name="SignUpsThisWeek">The week's places taken: sign-ups confirmed in it.</param>
/// <param name="WaitingForConfirmation">
/// Sign-ups of any week that hold no place yet: their email is not confirmed, or it was confirmed while the week
/// was full.
/// </param>
/// <param name="ExercisesInUse">
/// The house's exercises not archived (T4): sign-up stays closed while there are none, since a new trainee would have
/// nothing to log.
/// </param>
/// <param name="DocumentsToAccept">
/// How many documents a person who signs up today is asked to accept: those in force for a trainee, one of each kind
/// (T4). Zero while none is published.
/// </param>
/// <param name="HomeProgramAsks">
/// The house's current trainees, not one who left, who tapped "I want one", a program at home (CLI-032, the trainee fix
/// plan's CX13a): a count, never who.
/// </param>
public sealed record HouseSignUpView(
    TraineeSignUpStatus Status,
    DateOnly WeekStartsOn,
    DateOnly WeekEndsOnExclusive,
    int SignUpsThisWeek,
    int WaitingForConfirmation,
    int ExercisesInUse,
    int DocumentsToAccept,
    int HomeProgramAsks);

/// <param name="Value">The new value as typed; null or blank empties the setting.</param>
/// <param name="ExpectedVersion">The version the admin's page read, so two admins never overwrite each other.</param>
public sealed record ChangeHouseSettingRequest(string? Value, int ExpectedVersion);

public sealed record HouseSettingResult(
    HouseSettingStatus Status,
    HouseSettingView? Setting = null,
    IReadOnlyDictionary<string, string[]>? Errors = null);

public enum HouseSettingStatus
{
    Changed = 1,

    /// <summary>No workspace is marked as the house, so it has no settings to change.</summary>
    NoHouse = 2,

    Invalid = 3,

    /// <summary>The setting changed since the page read it.</summary>
    Conflict = 4,

    NotFound = 5,
}
