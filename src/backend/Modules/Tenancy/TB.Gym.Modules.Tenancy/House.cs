using System.Globalization;
using System.Text.RegularExpressions;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Tenancy;

public sealed partial class Tenant
{
    /// <summary>
    /// Whether this coaching space is the house (ADR 0041, CLI-022): TB Gym's own space, the one a person signs up
    /// into with no invitation. At most one workspace is, which a unique index keeps, and only the
    /// <c>platform-admin house</c> command sets or clears it.
    /// </summary>
    public bool IsHouse { get; private set; }

    /// <summary>Marks this workspace as the house; false when it already is.</summary>
    public bool MarkAsHouse()
    {
        if (IsHouse)
        {
            return false;
        }

        IsHouse = true;
        return true;
    }

    /// <summary>
    /// Takes the mark away; false when this is not the house. The database refuses it once the house holds a
    /// sign-up or a self-directed trainee.
    /// </summary>
    public bool ClearHouse()
    {
        if (!IsHouse)
        {
            return false;
        }

        IsHouse = false;
        return true;
    }
}

/// <summary>
/// The house's settings (CLI-023): figures the platform admin enters in the app, never a constant, a seed or a
/// document. Each starts empty, and an empty one closes what it governs (sign-up), leaves it without a limit (Free's
/// Progress) or leaves the platform's own figure in force (the media storage). A later row of the plan adds its own.
/// </summary>
public enum HouseSetting
{
    /// <summary>New sign-ups the house takes in one of its calendar weeks. Empty or zero keeps sign-up closed.</summary>
    SignUpsPerWeek = 1,

    /// <summary>The age a person must have reached to sign up. Empty keeps sign-up closed.</summary>
    MinimumSignUpAge = 2,

    /// <summary>
    /// How many days back a Free trainee's own Progress reaches (PRG-015). Empty means no limit; what is older is kept
    /// and shows again under any paid plan.
    /// </summary>
    FreeProgressDays = 3,

    /// <summary>
    /// The house's media storage, in whole gigabytes (MED-019). Empty leaves the platform's allowance, every coaching
    /// space's, in force.
    /// </summary>
    MediaStorageGigabytes = 4,

    /// <summary>
    /// The Whish number a trainee sends a paid plan's money to (SUB-020). Empty keeps asks for a paid plan closed: no
    /// trainee pays before the company's Whish account exists (notes plan N9c1, decisions 3 and 13).
    /// </summary>
    WhishNumber = 5,

    /// <summary>
    /// How many trainees Max coaches at a time (SUB-021), the trainer partner's hours. Empty or zero keeps Max closed
    /// (notes plan N9c5: built switched off); a booked Max plan holds a place until it ends.
    /// </summary>
    MaxPlaces = 6,

    /// <summary>
    /// How many routines a Free trainee keeps (TRN-036, the trainee fix plan's T10a, decision D9). Empty keeps routines
    /// switched off: their routes answer as missing and nothing shows. Under a paid plan the ceiling is
    /// <see cref="HouseSettingRule.MaximumRoutines"/>.
    /// </summary>
    RoutinesOnFree = 7,

    /// <summary>
    /// How many exercises of their own a trainee keeps (LIB-008, the trainee fix plan's T11a, decision D4), the same on
    /// every plan. Empty keeps exercises of one's own switched off: their routes answer as missing and none is offered.
    /// </summary>
    OwnExercisesPerTrainee = 8,

    /// <summary>
    /// TB Gym's WhatsApp number (SUB-020, CLI-023, the trainee fix plan's CX02a and CX30), in international form, for
    /// questions about joining and paying: on `/train` while sign-up is open or full, and to every trainee of the
    /// house who is not blocked (decision D11, widened by the owner's Q2 (a) of 3 December 2026). Empty shows it
    /// nowhere; `/train` keeps the website's own number while closed.
    /// </summary>
    ContactWhatsApp = 9,

    /// <summary>
    /// When TB Gym answers on that WhatsApp number, as the admin typed it on one line. Empty shows the number alone.
    /// </summary>
    ContactWhatsAppHours = 10,

    /// <summary>
    /// The first name on TB Gym's coach card (CLI-026, the trainee fix plan's CX19c, the owner's Q2 (a) of 3 Dec 2026),
    /// filled only once the coach agreed in writing to a public name and photo. Empty shows no card, no name and no
    /// photo anywhere.
    /// </summary>
    CoachCardName = 11,

    /// <summary>The card's first line, such as true qualifications and years. Empty leaves it out.</summary>
    CoachCardLineOne = 12,

    /// <summary>The card's second line, in the coach's own words. Empty leaves it out.</summary>
    CoachCardLineTwo = 13,
}

/// <summary>What a setting's typed value comes to: the stored form, or why it is refused.</summary>
public sealed record HouseSettingValue(bool IsValid, string? Value, string? Error)
{
    public static HouseSettingValue Empty { get; } = new(true, null, null);

    public static HouseSettingValue Of(string value) => new(true, value, null);

    public static HouseSettingValue Refused(string error) => new(false, null, error);
}

/// <summary>What each house setting may hold. A value is kept as text, in the one form this rule writes.</summary>
public static partial class HouseSettingRule
{
    public const int ValueMaximumLength = 200;

    public const int MaximumSignUpsPerWeek = 10_000;

    /// <summary>
    /// TB Gym is for adults (DOMAIN-RULES section 11, and the intake's own check, CLI-004): the house's age may be
    /// higher than this, never lower.
    /// </summary>
    public const int AdultAge = 18;

    public const int MaximumSignUpAge = 100;

    /// <summary>Ten years of days: past it a window means nothing a person could read on one page.</summary>
    public const int MaximumFreeProgressDays = 3_650;

    /// <summary>
    /// Ten terabytes, the platform's own ceiling for a workspace's allowance (Media:MaxWorkspaceStorageBytes), counted
    /// in binary gigabytes as that allowance is.
    /// </summary>
    public const int MaximumMediaStorageGigabytes = 10_240;

    public const long BytesPerGigabyte = 1024L * 1024L * 1024L;

    public const string SignUpsPerWeekRefusal =
        "Enter a whole number from 0 to 10,000, or leave it empty. Empty or 0 keeps sign-up closed.";

    public const string MinimumSignUpAgeRefusal =
        "Enter an age from 18 to 100, or leave it empty, which keeps sign-up closed. TB Gym is for adults, so the age cannot be under 18.";

    public const string FreeProgressDaysRefusal =
        "Enter a whole number of days from 1 to 3,650, or leave it empty. Empty means Free's Progress has no limit.";

    public const string MediaStorageGigabytesRefusal =
        "Enter a whole number of gigabytes from 1 to 10,240, or leave it empty. Empty gives the house the platform's allowance.";

    /// <summary>The longest Whish number kept, as the platform's own Whish number allows (PBL-008).</summary>
    public const int WhishNumberMaximumLength = 40;

    public const string WhishNumberRefusal =
        "Enter the Whish number trainees send money to: 6 to 20 digits, with a + in front if you like and spaces between groups. Or leave it empty, which keeps asks for a paid plan closed.";

    /// <summary>A thousand trainees at a time: past it the figure is a typing slip, not a coach's hours.</summary>
    public const int MaximumMaxPlaces = 1_000;

    public const string MaxPlacesRefusal =
        "Enter a whole number of places from 0 to 1,000, or leave it empty. Empty or 0 keeps Max closed.";

    /// <summary>
    /// The most routines anyone keeps, a paid plan's ceiling (TRN-036): Free's setting never passes it. The Training
    /// module holds the same figure (<c>WorkoutRoutineRule.MaximumPerTrainee</c>), and a test keeps the two equal.
    /// </summary>
    public const int MaximumRoutines = 50;

    public const string RoutinesOnFreeRefusal =
        "Enter a whole number of routines from 1 to 50, or leave it empty. Empty keeps routines switched off.";

    /// <summary>
    /// The most exercises of their own anyone keeps (LIB-008). The ExerciseLibrary module holds the same figure
    /// (<c>OwnExerciseRule.MaximumPerTrainee</c>), and a test keeps the two equal.
    /// </summary>
    public const int MaximumOwnExercises = 50;

    public const string OwnExercisesPerTraineeRefusal =
        "Enter a whole number of exercises from 1 to 50, or leave it empty. Empty keeps exercises of one's own switched off.";

    /// <summary>
    /// The fewest and most digits of a WhatsApp number after its +, the website's own rule
    /// (<c>Website:WhatsAppNumber</c>, which the Tenancy module cannot reach): E.164 allows at most 15.
    /// </summary>
    public const int ContactWhatsAppMinimumDigits = 7;

    public const int ContactWhatsAppMaximumDigits = 15;

    public const string ContactWhatsAppRefusal =
        "Enter the WhatsApp number in international form, such as +96170123456, or leave it empty, which shows it nowhere.";

    /// <summary>The longest the contact's hours may be, so they read on one line beside the number.</summary>
    public const int ContactWhatsAppHoursMaximumLength = 80;

    public const string ContactWhatsAppHoursRefusal =
        "Enter when TB Gym answers on WhatsApp, on one line of 80 characters at most, or leave it empty.";

    /// <summary>The longest first name the coach card shows.</summary>
    public const int CoachCardNameMaximumLength = 40;

    public const string CoachCardNameRefusal =
        "Enter the coach's first name on one line, 40 characters at most, or leave it empty, which shows no card.";

    /// <summary>The longest line the coach card shows under the name.</summary>
    public const int CoachCardLineMaximumLength = 120;

    public const string CoachCardLineRefusal = "Enter one line of 120 characters at most, or leave it empty.";

    /// <summary>
    /// For a card line holding one of the words ADR 0039 keeps out of what TB Gym says about a coach (the list
    /// <c>CoachCertificateLine</c> refuses in the Identity module, which Tenancy cannot reach; a test keeps the two alike).
    /// </summary>
    public const string CoachCardLineWordsRefusal =
        "Say what the coach did and for how long. TB Gym doesn't call its coach verified, licensed, qualified or approved.";

    public const string UnknownSettingRefusal = "Choose one of the house's settings.";

    /// <summary>The value as it is stored: trimmed, empty as none, a number without leading zeros.</summary>
    public static HouseSettingValue Normalize(HouseSetting setting, string? value)
    {
        if (!Enum.IsDefined(setting))
        {
            return HouseSettingValue.Refused(UnknownSettingRefusal);
        }

        var text = (value ?? string.Empty).Trim();
        if (text.Length == 0)
        {
            return HouseSettingValue.Empty;
        }

        return setting switch
        {
            HouseSetting.SignUpsPerWeek => WholeNumber(text, 0, MaximumSignUpsPerWeek, SignUpsPerWeekRefusal),
            HouseSetting.MinimumSignUpAge => WholeNumber(text, AdultAge, MaximumSignUpAge, MinimumSignUpAgeRefusal),
            HouseSetting.FreeProgressDays => WholeNumber(text, 1, MaximumFreeProgressDays, FreeProgressDaysRefusal),
            HouseSetting.MediaStorageGigabytes =>
                WholeNumber(text, 1, MaximumMediaStorageGigabytes, MediaStorageGigabytesRefusal),
            HouseSetting.WhishNumber => WhishNumber(text),
            HouseSetting.MaxPlaces => WholeNumber(text, 0, MaximumMaxPlaces, MaxPlacesRefusal),
            HouseSetting.RoutinesOnFree => WholeNumber(text, 1, MaximumRoutines, RoutinesOnFreeRefusal),
            HouseSetting.OwnExercisesPerTrainee =>
                WholeNumber(text, 1, MaximumOwnExercises, OwnExercisesPerTraineeRefusal),
            HouseSetting.ContactWhatsApp => ContactWhatsApp(text),
            HouseSetting.ContactWhatsAppHours => ContactWhatsAppHours(text),
            HouseSetting.CoachCardName => OneLine(text, CoachCardNameMaximumLength)
                ? HouseSettingValue.Of(text)
                : HouseSettingValue.Refused(CoachCardNameRefusal),
            HouseSetting.CoachCardLineOne or HouseSetting.CoachCardLineTwo => CoachCardLine(text),
            _ => HouseSettingValue.Refused(UnknownSettingRefusal),
        };
    }

    /// <summary>A stored whole number, or none when the setting is empty.</summary>
    public static int? Number(string? value) =>
        int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : null;

    /// <summary>
    /// A Whish number in the one form the house keeps: digits in the groups typed, single spaces between them, an
    /// optional + in front; 6 to 20 digits, 40 characters at most. The trainee's own number is kept in the same form
    /// (SUB-020), so the two read alike.
    /// </summary>
    private static HouseSettingValue WhishNumber(string text)
    {
        var groups = text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var joined = string.Join(' ', groups);
        if (joined.Length > WhishNumberMaximumLength)
        {
            return HouseSettingValue.Refused(WhishNumberRefusal);
        }

        var plus = joined.StartsWith('+');
        var body = plus ? joined[1..].TrimStart() : joined;
        var digits = 0;
        foreach (var character in body)
        {
            if (character is >= '0' and <= '9')
            {
                digits++;
            }
            else if (character != ' ')
            {
                return HouseSettingValue.Refused(WhishNumberRefusal);
            }
        }

        return digits is >= 6 and <= 20
            ? HouseSettingValue.Of(plus ? "+" + body : body)
            : HouseSettingValue.Refused(WhishNumberRefusal);
    }

    /// <summary>
    /// A WhatsApp number in the website's form: a + and 7 to 15 digits, the first not 0, stored with nothing between
    /// them. Spaces typed between groups are dropped; a dash, a bracket or a digit of another script is refused.
    /// </summary>
    private static HouseSettingValue ContactWhatsApp(string text)
    {
        var joined = string.Concat(text.Where(character => !char.IsWhiteSpace(character)));
        if (joined.Length < 1 + ContactWhatsAppMinimumDigits ||
            joined.Length > 1 + ContactWhatsAppMaximumDigits ||
            joined[0] != '+' ||
            joined[1] is < '1' or > '9')
        {
            return HouseSettingValue.Refused(ContactWhatsAppRefusal);
        }

        foreach (var character in joined.AsSpan(1))
        {
            if (character is < '0' or > '9')
            {
                return HouseSettingValue.Refused(ContactWhatsAppRefusal);
            }
        }

        return HouseSettingValue.Of(joined);
    }

    /// <summary>
    /// When TB Gym answers, kept as typed once trimmed: one line (no line break, tab or other control character) of 80
    /// characters at most.
    /// </summary>
    private static HouseSettingValue ContactWhatsAppHours(string text) =>
        OneLine(text, ContactWhatsAppHoursMaximumLength)
            ? HouseSettingValue.Of(text)
            : HouseSettingValue.Refused(ContactWhatsAppHoursRefusal);

    /// <summary>
    /// A coach card's line, kept as typed once trimmed: one line of 120 characters at most, holding none of ADR 0039's
    /// words. The words are looked for with invisible format characters taken out, so a soft hyphen cannot hide one;
    /// what is stored is what was typed.
    /// </summary>
    private static HouseSettingValue CoachCardLine(string text)
    {
        if (!OneLine(text, CoachCardLineMaximumLength))
        {
            return HouseSettingValue.Refused(CoachCardLineRefusal);
        }

        var visible = string.Concat(text.Where(character =>
            char.GetUnicodeCategory(character) != UnicodeCategory.Format));
        return RefusedCoachWords().IsMatch(visible)
            ? HouseSettingValue.Refused(CoachCardLineWordsRefusal)
            : HouseSettingValue.Of(text);
    }

    /// <summary>
    /// One line of at most <paramref name="maximumLength"/> characters: no line break, tab or other control character,
    /// and no line or paragraph separator.
    /// </summary>
    private static bool OneLine(string text, int maximumLength) =>
        text.Length <= maximumLength &&
        !text.Any(character => char.IsControl(character) || character is '\u2028' or '\u2029');

    /// <summary>ADR 0039's whole words, as <c>CoachCertificateLine</c> refuses them in a coach's certificate line.</summary>
    [GeneratedRegex(
        @"\b(?:verified|licensed|qualified|approved|physiotherapists?|physical[\s\p{Pd}]+therapists?|physios?)\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex RefusedCoachWords();

    private static HouseSettingValue WholeNumber(string text, int minimum, int maximum, string refusal) =>
        text.Length <= 9 &&
        int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var number) &&
        number >= minimum &&
        number <= maximum
            ? HouseSettingValue.Of(number.ToString(CultureInfo.InvariantCulture))
            : HouseSettingValue.Refused(refusal);
}

/// <summary>The house's settings as they stand: the latest change of each, read as what it means.</summary>
public sealed record HouseSettings(
    int? SignUpsPerWeek,
    int? MinimumSignUpAge,
    int? FreeProgressDays = null,
    int? MediaStorageGigabytes = null,
    string? WhishNumber = null,
    int? MaxPlaces = null,
    int? RoutinesOnFree = null,
    int? OwnExercisesPerTrainee = null,
    string? ContactWhatsApp = null,
    string? ContactWhatsAppHours = null,
    string? CoachCardName = null,
    string? CoachCardLineOne = null,
    string? CoachCardLineTwo = null)
{
    public static HouseSettings Empty { get; } = new(null, null);

    /// <summary>The house's media storage in bytes, or none while the platform's allowance stands (MED-019).</summary>
    public long? MediaStorageBytes => MediaStorageGigabytes * HouseSettingRule.BytesPerGigabyte;

    public static HouseSettings From(IEnumerable<KeyValuePair<HouseSetting, string?>> latest)
    {
        ArgumentNullException.ThrowIfNull(latest);
        var values = latest.ToDictionary(item => item.Key, item => item.Value);
        return new HouseSettings(
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.SignUpsPerWeek)),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.MinimumSignUpAge)),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.FreeProgressDays)),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.MediaStorageGigabytes)),
            values.GetValueOrDefault(HouseSetting.WhishNumber),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.MaxPlaces)),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.RoutinesOnFree)),
            HouseSettingRule.Number(values.GetValueOrDefault(HouseSetting.OwnExercisesPerTrainee)),
            values.GetValueOrDefault(HouseSetting.ContactWhatsApp),
            values.GetValueOrDefault(HouseSetting.ContactWhatsAppHours),
            values.GetValueOrDefault(HouseSetting.CoachCardName),
            values.GetValueOrDefault(HouseSetting.CoachCardLineOne),
            values.GetValueOrDefault(HouseSetting.CoachCardLineTwo));
    }
}

/// <summary>
/// TB Gym's coach card (CLI-026, the trainee fix plan's CX19c, the owner's Q2 (a) of 3 Dec 2026): the first name and
/// the two lines the house's settings hold. Shown only once the name is filled; a line left empty is left out.
/// </summary>
public static class HouseCoachCard
{
    /// <summary>The card the settings make, or none while the name is empty.</summary>
    public static HouseCoachCardView? From(HouseSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        return settings.CoachCardName is { } name
            ? new HouseCoachCardView(name, settings.CoachCardLineOne, settings.CoachCardLineTwo)
            : null;
    }
}

/// <summary>
/// One change of one house setting (CLI-023): what it became, who changed it and when. Rows are numbered 1, 2, 3
/// per setting and the highest is in force; none is ever edited or deleted, which a database trigger keeps.
/// </summary>
public sealed class HouseSettingChange : TenantEntity
{
    private HouseSettingChange()
    {
    }

    private HouseSettingChange(
        Guid tenantId,
        HouseSetting setting,
        int sequence,
        string? value,
        Guid changedByUserId,
        DateTimeOffset changedAtUtc)
        : base(tenantId)
    {
        Setting = setting;
        Sequence = sequence;
        Value = value;
        ChangedByUserId = changedByUserId;
        ChangedAtUtc = changedAtUtc;
    }

    public HouseSetting Setting { get; private set; }

    public int Sequence { get; private set; }

    /// <summary>The value in its stored form; null when the setting was emptied.</summary>
    public string? Value { get; private set; }

    public Guid ChangedByUserId { get; private set; }

    public DateTimeOffset ChangedAtUtc { get; private set; }

    public static HouseSettingChange Record(
        Guid tenantId,
        HouseSetting setting,
        int sequence,
        string? value,
        Guid changedByUserId,
        DateTimeOffset changedAtUtc)
    {
        if (sequence < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(sequence), "A setting's changes are numbered from 1.");
        }

        if (changedByUserId == Guid.Empty)
        {
            throw new ArgumentException("A setting is changed by somebody.", nameof(changedByUserId));
        }

        var normalized = HouseSettingRule.Normalize(setting, value);
        if (!normalized.IsValid)
        {
            throw new ArgumentException(normalized.Error, nameof(value));
        }

        return new HouseSettingChange(tenantId, setting, sequence, normalized.Value, changedByUserId, changedAtUtc);
    }
}

/// <summary>
/// One sign-up into the house (CLI-024, ADR 0041). A new account's sign-up waits here, with the name and date of
/// birth the person typed, until the email is confirmed: only then do the membership and the client profile exist,
/// and the typed details leave this row for the profile. A sign-up never confirmed is removed by the Worker; a
/// confirmed one stays as the fact the week's count reads.
/// </summary>
/// <remarks>
/// Two moments, two columns: <see cref="EmailConfirmedAtUtc"/> is when the person proved the email, and
/// <see cref="ConfirmedAtUtc"/> when the sign-up took a place of the house's week. Between the two the sign-up waits
/// for a place (D13): the Worker lets the oldest in as places open, and keeps it until
/// <see cref="TraineeSignUpRule.WaitingUntil"/>.
/// </remarks>
public sealed class TraineeSignUp : TenantEntity
{
    public const int NameMaximumLength = 100;

    private TraineeSignUp()
    {
    }

    private TraineeSignUp(Guid tenantId, Guid userId, DateTimeOffset requestedAtUtc)
        : base(tenantId)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("A sign-up belongs to an account.", nameof(userId));
        }

        UserId = userId;
        RequestedAtUtc = requestedAtUtc;
    }

    public Guid UserId { get; private set; }

    public string? FirstName { get; private set; }

    public string? LastName { get; private set; }

    public DateOnly? BirthDate { get; private set; }

    public DateTimeOffset RequestedAtUtc { get; private set; }

    /// <summary>When the place of a week was given: the moment the week's count reads.</summary>
    public DateTimeOffset? ConfirmedAtUtc { get; private set; }

    /// <summary>
    /// When the email was proven through this sign-up's link. Null for a sign-up still waiting for it, for one that
    /// joined signed in, and for one whose account was confirmed some other way.
    /// </summary>
    public DateTimeOffset? EmailConfirmedAtUtc { get; private set; }

    public Guid? ClientProfileId { get; private set; }

    public bool IsPending => ConfirmedAtUtc is null;

    /// <summary>
    /// Where a waiting sign-up's keeping is counted from, and its turn for a place: when its email was proven, or
    /// when the form was sent for one confirmed some other way.
    /// </summary>
    public DateTimeOffset WaitingSinceUtc => EmailConfirmedAtUtc ?? RequestedAtUtc;

    /// <summary>A new account's sign-up, waiting for its email to be confirmed.</summary>
    public static TraineeSignUp Request(
        Guid tenantId,
        Guid userId,
        string firstName,
        string lastName,
        DateOnly birthDate,
        DateTimeOffset requestedAtUtc)
    {
        var names = TraineeSignUpRule.NormalizeNames(firstName, lastName);
        return new TraineeSignUp(tenantId, userId, requestedAtUtc)
        {
            FirstName = names.FirstName,
            LastName = names.LastName,
            BirthDate = birthDate,
        };
    }

    /// <summary>A confirmed account that joined at once: nothing waits, so nothing typed is kept here.</summary>
    public static TraineeSignUp Joined(
        Guid tenantId,
        Guid userId,
        Guid clientProfileId,
        DateTimeOffset joinedAtUtc)
    {
        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A joined sign-up names its client profile.", nameof(clientProfileId));
        }

        return new TraineeSignUp(tenantId, userId, joinedAtUtc)
        {
            ConfirmedAtUtc = joinedAtUtc,
            ClientProfileId = clientProfileId,
        };
    }

    /// <summary>
    /// The form was sent again for an address whose email is still unproven (T2a): the latest name and date of birth
    /// replace the ones it held, since the mailbox's owner is the one who will confirm it. Nothing else changes, its
    /// form's moment included, and a sign-up whose email was proven or which has its place takes no new details.
    /// </summary>
    public void ReplaceDetails(string firstName, string lastName, DateOnly birthDate)
    {
        if (!IsPending || EmailConfirmedAtUtc is not null)
        {
            throw new InvalidOperationException("Only a sign-up still waiting for its email takes new details.");
        }

        var names = TraineeSignUpRule.NormalizeNames(firstName, lastName);
        FirstName = names.FirstName;
        LastName = names.LastName;
        BirthDate = birthDate;
    }

    /// <summary>
    /// The email was proven through this sign-up's link. Set once: a link tapped again keeps the first moment, which
    /// is the person's turn in the line for a place.
    /// </summary>
    public void MarkEmailConfirmed(DateTimeOffset confirmedAtUtc)
    {
        if (!IsPending || EmailConfirmedAtUtc is not null)
        {
            return;
        }

        EmailConfirmedAtUtc = confirmedAtUtc < RequestedAtUtc ? RequestedAtUtc : confirmedAtUtc;
    }

    /// <summary>The email was confirmed and the profile exists: the typed details now live there alone.</summary>
    public void Confirm(Guid clientProfileId, DateTimeOffset confirmedAtUtc)
    {
        if (!IsPending)
        {
            throw new InvalidOperationException("This sign-up was already confirmed.");
        }

        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A confirmed sign-up names its client profile.", nameof(clientProfileId));
        }

        ConfirmedAtUtc = confirmedAtUtc;
        ClientProfileId = clientProfileId;
        FirstName = null;
        LastName = null;
        BirthDate = null;
    }
}

public enum TraineeSignUpStatus
{
    /// <summary>
    /// No workspace is the house, one of the settings that open sign-up is empty, or (T4) the house's exercise library
    /// holds no exercise in use, so a new trainee would have nothing to log.
    /// </summary>
    Closed = 1,

    /// <summary>The house's week has taken every sign-up its setting allows.</summary>
    Full = 2,

    Open = 3,
}

public enum TraineeBirthDateCheck
{
    Valid = 1,

    /// <summary>Younger than the house's age on the house's day.</summary>
    TooYoung = 2,

    /// <summary>A day still to come, or more than 120 years ago.</summary>
    OutOfRange = 3,
}

/// <summary>
/// The house's calendar week holding an instant, in the house's own time: its days <c>[StartsOn, EndsOnExclusive)</c>
/// and the instants <c>[StartsAtUtc, EndsAtUtc)</c> the week's sign-ups are counted between.
/// </summary>
public sealed record TraineeSignUpWeek(
    DateOnly Today,
    DateOnly StartsOn,
    DateOnly EndsOnExclusive,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset EndsAtUtc);

/// <summary>
/// Trainee sign-up v2 (CLI-024): when the house's sign-up is open, which week a sign-up counts in, and who is old
/// enough. Every figure it weighs is a house setting or a count the caller reads; this rule holds none of its own.
/// v2 (T4, the lead's call L3): sign-up also stays closed while the house's library holds no exercise in use.
/// </summary>
public static class TraineeSignUpRule
{
    public const string Key = "TraineeSignUp";

    public const int Version = 2;

    /// <summary>The oldest date of birth accepted, as the intake's own range (CLI-004).</summary>
    public const int OldestAgeYears = 120;

    /// <summary>The sign-up form's request is small; anything larger is refused before it is read.</summary>
    public const int MaximumRequestBytes = 16 * 1024;

    /// <summary>
    /// Sign-up takes people only while both of its settings are filled, the week's number is above zero and the house's
    /// library holds at least one exercise in use (<paramref name="exercisesInUse"/>, its exercises not archived).
    /// </summary>
    public static bool IsOpenFor(HouseSettings settings, int exercisesInUse)
    {
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentOutOfRangeException.ThrowIfNegative(exercisesInUse);
        return settings.SignUpsPerWeek is > 0 && settings.MinimumSignUpAge is not null && exercisesInUse > 0;
    }

    public static TraineeSignUpStatus Status(bool hasHouse, HouseSettings settings, int exercisesInUse, int signUpsThisWeek)
    {
        ArgumentNullException.ThrowIfNull(settings);
        if (!hasHouse || !IsOpenFor(settings, exercisesInUse))
        {
            return TraineeSignUpStatus.Closed;
        }

        return signUpsThisWeek >= settings.SignUpsPerWeek ? TraineeSignUpStatus.Full : TraineeSignUpStatus.Open;
    }

    /// <summary>The house's week holding <paramref name="now"/>, starting on the house's first day of the week.</summary>
    public static TraineeSignUpWeek WeekOf(DateTimeOffset now, TimeZoneInfo houseZone, DayOfWeek weekStartsOn)
    {
        ArgumentNullException.ThrowIfNull(houseZone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, houseZone).DateTime);
        var daysIn = ((int)today.DayOfWeek - (int)weekStartsOn + 7) % 7;
        var startsOn = today.AddDays(-daysIn);
        var endsOn = startsOn.AddDays(7);
        return new TraineeSignUpWeek(
            today,
            startsOn,
            endsOn,
            StartOfDayUtc(startsOn, houseZone),
            StartOfDayUtc(endsOn, houseZone));
    }

    /// <summary>
    /// The last house day a waiting sign-up is kept (D13, L4): <paramref name="keepDays"/> house calendar days after
    /// the house day it started waiting, so a clock change never moves it. The Worker removes it once that day is
    /// over, so "kept until" names a day it is still there.
    /// </summary>
    public static DateOnly WaitingUntil(DateTimeOffset waitingSinceUtc, int keepDays, TimeZoneInfo houseZone)
    {
        ArgumentNullException.ThrowIfNull(houseZone);
        ArgumentOutOfRangeException.ThrowIfNegative(keepDays);
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(waitingSinceUtc, houseZone).DateTime).AddDays(keepDays);
    }

    /// <summary>Whether a waiting sign-up's last day (<see cref="WaitingUntil"/>) is over on the house's clock.</summary>
    public static bool WaitingIsOver(DateTimeOffset waitingSinceUtc, int keepDays, TimeZoneInfo houseZone, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(houseZone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, houseZone).DateTime);
        return WaitingUntil(waitingSinceUtc, keepDays, houseZone) < today;
    }

    /// <summary>
    /// The first instant of a day in the house's zone. A midnight the clocks skip (Beirut moves forward at 00:00)
    /// starts the day when they land; a midnight they pass twice starts it at the first pass.
    /// </summary>
    public static DateTimeOffset StartOfDayUtc(DateOnly day, TimeZoneInfo houseZone)
    {
        ArgumentNullException.ThrowIfNull(houseZone);
        var midnight = day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var local = midnight;
        while (houseZone.IsInvalidTime(local) && local < midnight.AddDays(1))
        {
            local = local.AddMinutes(1);
        }

        var offset = houseZone.IsAmbiguousTime(local)
            ? houseZone.GetAmbiguousTimeOffsets(local).Max()
            : houseZone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    /// <summary>
    /// Whether a date of birth has reached <paramref name="minimumAge"/> on the house's day: the birthday itself
    /// counts, and someone born on 29 February reaches an age on 28 February of a year without one.
    /// </summary>
    public static TraineeBirthDateCheck CheckBirthDate(DateOnly birthDate, int minimumAge, DateOnly houseToday)
    {
        if (birthDate > houseToday || birthDate < houseToday.AddYears(-OldestAgeYears))
        {
            return TraineeBirthDateCheck.OutOfRange;
        }

        return birthDate.AddYears(minimumAge) > houseToday
            ? TraineeBirthDateCheck.TooYoung
            : TraineeBirthDateCheck.Valid;
    }

    /// <summary>The names as a client profile keeps them: trimmed, each required and 100 characters at most.</summary>
    public static (string FirstName, string LastName) NormalizeNames(string? firstName, string? lastName)
    {
        var first = (firstName ?? string.Empty).Trim();
        var last = (lastName ?? string.Empty).Trim();
        if (first.Length == 0 || last.Length == 0)
        {
            throw new ArgumentException("First and last names are required.");
        }

        if (first.Length > TraineeSignUp.NameMaximumLength || last.Length > TraineeSignUp.NameMaximumLength)
        {
            throw new ArgumentException("First and last names cannot exceed 100 characters.");
        }

        return (first, last);
    }
}

/// <summary>
/// The Worker's housekeeping for the house's sign-ups, section <c>TraineeSignUps</c> (CLI-025): how long a sign-up
/// may wait for its email to be confirmed, how long a confirmed one waits for a place, and the sweep that removes the
/// ones that waited longer. Read when a host starts; a host whose settings are wrong refuses to start, naming the
/// setting and never quoting its value. The same Worker tick lets waiting sign-ups in as places open (D13) and renews
/// the house's Free (SUB-019): the interval paces all three, and the switch stops the removal sweep alone.
/// </summary>
public sealed class TraineeSignUpOptions
{
    public const string SectionName = "TraineeSignUps";

    public const int MinimumRemoveAfterDays = 1;

    public const int MaximumRemoveAfterDays = 90;

    public const int MinimumRemoveWaitingAfterDays = 1;

    public const int MaximumRemoveWaitingAfterDays = 365;

    public const int MinimumSweepIntervalSeconds = 60;

    public const int MaximumSweepIntervalSeconds = 86_400;

    /// <summary>
    /// Whole days a sign-up may wait for its confirmation before it is removed, counted from the form or from the
    /// last link asked for since (T1a). A link works for a day, so two days leaves room for a late email and then
    /// frees the address for the person to sign up again.
    /// </summary>
    public int RemoveUnconfirmedAfterDays { get; set; } = 2;

    /// <summary>
    /// Whole days a sign-up whose email is confirmed waits for a place before it is removed (D13, L4): 90, counted
    /// from the confirmation. Its account stays; only the waiting sign-up and what it holds go.
    /// </summary>
    public int RemoveWaitingAfterDays { get; set; } = 90;

    /// <summary>Whether the Worker runs the sign-up sweep at all. Free's renewal runs on the same tick either way.</summary>
    public bool SweepEnabled { get; set; } = true;

    /// <summary>Seconds between two ticks of the house's sweeps: once an hour.</summary>
    public int SweepIntervalSeconds { get; set; } = 3_600;

    /// <summary>The first setting that is wrong, named and never quoted; null when every one is right.</summary>
    public string? Validate()
    {
        if (RemoveUnconfirmedAfterDays is < MinimumRemoveAfterDays or > MaximumRemoveAfterDays)
        {
            return string.Create(
                CultureInfo.InvariantCulture,
                $"{SectionName}:RemoveUnconfirmedAfterDays must be a whole number of days from {MinimumRemoveAfterDays} to {MaximumRemoveAfterDays}.");
        }

        if (RemoveWaitingAfterDays is < MinimumRemoveWaitingAfterDays or > MaximumRemoveWaitingAfterDays)
        {
            return string.Create(
                CultureInfo.InvariantCulture,
                $"{SectionName}:RemoveWaitingAfterDays must be a whole number of days from {MinimumRemoveWaitingAfterDays} to {MaximumRemoveWaitingAfterDays}.");
        }

        return SweepIntervalSeconds is < MinimumSweepIntervalSeconds or > MaximumSweepIntervalSeconds
            ? string.Create(
                CultureInfo.InvariantCulture,
                $"{SectionName}:SweepIntervalSeconds must be from {MinimumSweepIntervalSeconds} to {MaximumSweepIntervalSeconds} seconds.")
            : null;
    }
}
