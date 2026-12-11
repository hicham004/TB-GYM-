using System.Globalization;
using System.Text;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>
/// A published program the house's staff offer to its self-directed trainees (TRN-034, notes plan N9c3; decisions 29
/// and 30): a line on whom it suits, its place in a run of blocks, and how its weights are rounded when a trainee
/// starts it. The house's alone (a trigger); changing it never touches a program a trainee already started, which is
/// their own snapshot (TRN-001).
/// </summary>
public sealed class HouseProgramListing : TenantEntity
{
    private HouseProgramListing()
    {
    }

    private HouseProgramListing(Guid tenantId, Guid templateId)
        : base(tenantId)
    {
        if (templateId == Guid.Empty)
        {
            throw new ArgumentException("A program is required.", nameof(templateId));
        }

        TemplateId = templateId;
    }

    public Guid TemplateId { get; private set; }

    public string Suits { get; private set; } = string.Empty;

    public string? RunName { get; private set; }

    /// <summary>The run's name as runs are matched: trimmed, single-spaced and lower-case.</summary>
    public string? RunKey { get; private set; }

    public int? RunPosition { get; private set; }

    public decimal LoadIncrement { get; private set; }

    public TrainingLoadRoundingMode LoadRoundingMode { get; private set; }

    public bool IsOffered { get; private set; }

    /// <summary>One line trainees read under the name (trainee plan CX19a), or none.</summary>
    public string? Promise { get; private set; }

    /// <summary>About how long a session takes, rests included, as the staff typed it (10 to 180), or none.</summary>
    public int? MinutesPerSession { get; private set; }

    /// <summary>Whom it is for, in a form <see cref="StarterMatch"/> reads, or none.</summary>
    public HouseProgramLevel? Level { get; private set; }

    /// <summary>Where it is done, which <see cref="StarterMatch"/> reads, or none.</summary>
    public HouseProgramPlace? Place { get; private set; }

    /// <summary>
    /// The program someone new starts with at its place: one offered a place, on a program for people new to the gym
    /// with a place and in no run, while its latest published version works no weight out from a max.
    /// </summary>
    public bool StartsHere { get; private set; }

    /// <summary>The order trainees read (1 to 99), never on a run's later block; none comes after every number.</summary>
    public int? ShelfOrder { get; private set; }

    /// <summary>
    /// What the house writes for trainees about the program (trainee plan CX20a3, TRN-042), its line breaks kept, or none:
    /// trainees read this, never the template's description, which is written for the team.
    /// </summary>
    public string? About { get; private set; }

    public static HouseProgramListing Offer(Guid tenantId, Guid templateId, HouseProgramTerms terms)
    {
        var listing = new HouseProgramListing(tenantId, templateId);
        listing.Change(terms);
        return listing;
    }

    /// <summary>New terms, and the program offered again if it had been withdrawn.</summary>
    public void Change(HouseProgramTerms terms)
    {
        ArgumentNullException.ThrowIfNull(terms);
        Suits = terms.Suits;
        RunName = terms.RunName;
        RunKey = terms.RunKey;
        RunPosition = terms.RunPosition;
        LoadIncrement = terms.LoadIncrement;
        LoadRoundingMode = terms.LoadRoundingMode;
        Promise = terms.Promise;
        MinutesPerSession = terms.MinutesPerSession;
        Level = terms.Level;
        Place = terms.Place;
        StartsHere = terms.StartsHere;
        ShelfOrder = terms.ShelfOrder;
        About = terms.About;
        IsOffered = true;
    }

    public void Withdraw() => IsOffered = false;
}

/// <summary>
/// Checked terms of a listing; build them with <see cref="HouseProgramRules.Terms"/>. The six facts after the rounding
/// are trainee plan CX19a's, each optional, and <c>About</c> CX20a3's, what trainees read about the program.
/// </summary>
public sealed record HouseProgramTerms(
    string Suits,
    string? RunName,
    string? RunKey,
    int? RunPosition,
    decimal LoadIncrement,
    TrainingLoadRoundingMode LoadRoundingMode,
    string? Promise = null,
    int? MinutesPerSession = null,
    HouseProgramLevel? Level = null,
    HouseProgramPlace? Place = null,
    bool StartsHere = false,
    int? ShelfOrder = null,
    string? About = null);

/// <summary>
/// Whom a house program is for, in the two words the coachless plan names (trainee plan CX19a): "for people new to the
/// gym" and "for people who've used a barbell". Stored by name; a third is <see cref="StarterMatch"/>'s version 2.
/// </summary>
public enum HouseProgramLevel
{
    NewToTheGym = 1,
    UsedABarbell = 2,
}

/// <summary>Where a house program is done (trainee plan CX19a). Stored by name.</summary>
public enum HouseProgramPlace
{
    Gym = 1,
    Home = 2,
}

/// <summary>
/// One program as the shelf's order reads it (<see cref="HouseProgramRules.OrderShelf"/>): its run, its order, whether
/// it starts here as a trainee's read sends it, its place, and whether its own sets work a weight out from a max.
/// </summary>
public sealed record HouseProgramShelfEntry(
    Guid ListingId,
    string Name,
    string? RunName,
    string? RunKey,
    int? RunPosition,
    int? ShelfOrder,
    bool StartsHere,
    HouseProgramPlace? Place,
    bool NeedsMax);

/// <summary>
/// That a trainee started a program from the house's list (TRN-034): the run and place it had then, the plan it was
/// started under and its program. Append-only; a later block of the run opens from these rows.
/// </summary>
public sealed class HouseProgramStart : TenantEntity
{
    private HouseProgramStart()
    {
    }

    private HouseProgramStart(
        Guid tenantId,
        Guid clientProfileId,
        Guid mesocycleId,
        Guid listingId,
        Guid templateId,
        Guid templateVersionId,
        Guid enrollmentId,
        string? runName,
        string? runKey,
        int? runPosition,
        DateOnly startDate)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || mesocycleId == Guid.Empty || listingId == Guid.Empty ||
            templateId == Guid.Empty || templateVersionId == Guid.Empty || enrollmentId == Guid.Empty)
        {
            throw new ArgumentException("A started program names its trainee, program, listing and plan.");
        }

        ClientProfileId = clientProfileId;
        MesocycleId = mesocycleId;
        ListingId = listingId;
        TemplateId = templateId;
        TemplateVersionId = templateVersionId;
        EnrollmentId = enrollmentId;
        RunName = runName;
        RunKey = runKey;
        RunPosition = runPosition;
        StartDate = startDate;
    }

    public Guid ClientProfileId { get; private set; }

    public Guid MesocycleId { get; private set; }

    public Guid ListingId { get; private set; }

    public Guid TemplateId { get; private set; }

    public Guid TemplateVersionId { get; private set; }

    public Guid EnrollmentId { get; private set; }

    public string? RunName { get; private set; }

    public string? RunKey { get; private set; }

    public int? RunPosition { get; private set; }

    public DateOnly StartDate { get; private set; }

    public static HouseProgramStart Record(
        HouseProgramListing listing,
        TrainingMesocycle mesocycle,
        Guid templateVersionId)
    {
        ArgumentNullException.ThrowIfNull(listing);
        ArgumentNullException.ThrowIfNull(mesocycle);
        return new HouseProgramStart(
            mesocycle.TenantId,
            mesocycle.ClientProfileId,
            mesocycle.Id,
            listing.Id,
            listing.TemplateId,
            templateVersionId,
            mesocycle.EnrollmentId,
            listing.RunName,
            listing.RunKey,
            listing.RunPosition,
            mesocycle.StartDate);
    }
}

/// <summary>
/// One earlier start of a run's block, as <see cref="HouseProgramRules.Opening"/> reads it: the day it was started
/// (<see cref="HouseProgramStart.StartDate"/>), the day it ended or ends, and whether it was cancelled so that it does
/// not count.
/// </summary>
public sealed record HouseProgramRunBlock(int Position, DateOnly StartDate, DateOnly EndDateExclusive, bool IsCancelled);

/// <summary>Whether a block may be started today, and from which day it may if not.</summary>
public sealed record HouseProgramBlockOpening(bool IsOpen, bool BlockBeforeStarted, DateOnly? OpensOn);

/// <summary>A max a lift could start from: one the trainee or their coach recorded, or their last program's.</summary>
public sealed record HouseProgramMaxCandidate(
    Guid Id,
    decimal Value,
    DateOnly On,
    bool IsTrainingMax,
    DateTimeOffset RecordedAtUtc);

public enum HouseProgramMaxSource
{
    Typed = 1,
    LastProgram = 2,
}

public sealed record HouseProgramMaxPick(HouseProgramMaxSource Source, Guid Id, decimal Value, DateOnly On);

/// <summary>The loaded sets' unit of a program: one unit, or none when its sets mix kilograms and pounds.</summary>
public sealed record HouseProgramUnit(bool IsMixed, TrainingLoadUnit Unit);

/// <summary>
/// The rules of the house's programs (TRN-034, HouseProgramStart v1.2). A trainee starts a block today, under a Pro+
/// pass, only when the block ends inside the pass; a run's later block only once the one before has ended; one
/// program at a time (TRN-011's overlap constraint). Since 1.1 (trainee plan CX20a1, D2 and the lead's call L14) it
/// counts the days a plan leaves to start a block (<see cref="StartDays"/>) and opens a run's next block after the
/// newest start of the block before it. Since 1.2 (trainee plan CX20a3, the lead's calls L12 and L158, TRN-041) a
/// trainee starts at most <see cref="MaximumStartsPerDay"/> programs a house day, stopped ones included, and a listing
/// carries what trainees read about it (<see cref="AboutMaximumLength"/>, TRN-042).
/// </summary>
public static class HouseProgramRules
{
    public const string Key = "HouseProgramStart";
    public const string Version = "1.2";

    /// <summary>
    /// The most programs a trainee starts in one house day, each start copying a whole program (TRN-041, the lead's call
    /// L158): every start dated that day counts, a stopped one too.
    /// </summary>
    public const int MaximumStartsPerDay = 3;

    /// <summary>What trainees read about a program, line breaks counted as one character each (the lead's call L161).</summary>
    public const int AboutMaximumLength = 600;

    /// <summary>
    /// The days a plan should leave to start a block (D2: a plan is sold at least a week longer than its programs, which
    /// leaves eight): at this many or fewer the staff are warned and the trainee told (the lead's calls L14 and L147).
    /// Nothing is refused for it.
    /// </summary>
    public const int ComfortableStartDays = 7;
    public const int SuitsMaximumLength = 200;
    public const int RunNameMaximumLength = 80;
    public const int MaximumRunPosition = 52;
    public const decimal DefaultLoadIncrement = 2.5m;
    public const decimal MaximumLoadIncrement = 50m;
    public const TrainingLoadRoundingMode DefaultLoadRoundingMode = TrainingLoadRoundingMode.Nearest;
    public const int PromiseMaximumLength = 120;
    public const int MinimumMinutesPerSession = 10;
    public const int MaximumMinutesPerSession = 180;
    public const int MaximumShelfOrder = 99;

    /// <summary>
    /// Checks a listing's terms. Answers the terms, or the problems by field ("suits", "runName", "runPosition",
    /// "loadIncrement", "loadRoundingMode", CX19a's "promise", "minutesPerSession", "level", "place", "startsHere"
    /// and "shelfOrder", and CX20a3's "about") in plain words. Whether a start-here program's version works a weight out
    /// from a max is Infrastructure's to check, with the version.
    /// </summary>
    public static (HouseProgramTerms? Terms, IReadOnlyDictionary<string, string> Problems) Terms(
        string? suits,
        string? runName,
        int? runPosition,
        decimal? loadIncrement,
        TrainingLoadRoundingMode? loadRoundingMode,
        string? promise = null,
        int? minutesPerSession = null,
        HouseProgramLevel? level = null,
        HouseProgramPlace? place = null,
        bool startsHere = false,
        int? shelfOrder = null,
        string? about = null)
    {
        var problems = new Dictionary<string, string>(StringComparer.Ordinal);
        var suitsText = suits?.Trim();
        if (string.IsNullOrEmpty(suitsText))
        {
            problems["suits"] = "Say in one line whom this program suits.";
        }
        else if (HasControlCharacter(suitsText))
        {
            problems["suits"] = "Keep whom it suits to one line.";
        }
        else if (suitsText.Length > SuitsMaximumLength)
        {
            problems["suits"] = $"Keep whom it suits to {SuitsMaximumLength} characters or fewer.";
        }

        var run = SingleSpaced(runName);
        if (run is null)
        {
            if (runPosition is not null)
            {
                problems["runName"] = "Name the run this block belongs to, or leave its place empty.";
            }
        }
        else
        {
            if (HasControlCharacter(run))
            {
                problems["runName"] = "Keep the run's name to one line.";
            }
            else if (run.Length > RunNameMaximumLength)
            {
                problems["runName"] = $"Keep the run's name to {RunNameMaximumLength} characters or fewer.";
            }

            if (runPosition is null)
            {
                problems["runPosition"] = "Say which block of the run this is: 1 for the first.";
            }
            else if (runPosition < 1 || runPosition > MaximumRunPosition)
            {
                problems["runPosition"] = $"A block's place in its run is from 1 to {MaximumRunPosition}.";
            }
        }

        var increment = loadIncrement ?? DefaultLoadIncrement;
        if (increment <= 0m || increment > MaximumLoadIncrement || decimal.Round(increment, 2) != increment)
        {
            problems["loadIncrement"] = "Round weights to a step above 0 and at most 50, with two decimals at most.";
        }

        var rounding = loadRoundingMode ?? DefaultLoadRoundingMode;
        if (!Enum.IsDefined(rounding))
        {
            problems["loadRoundingMode"] = "Round to the nearest step, down or up.";
        }

        var promiseText = string.IsNullOrWhiteSpace(promise) ? null : promise.Trim();
        if (promiseText is not null)
        {
            if (HasControlCharacter(promiseText))
            {
                problems["promise"] = "Keep the promise to one line.";
            }
            else if (promiseText.Length > PromiseMaximumLength)
            {
                problems["promise"] = $"Keep the promise to {PromiseMaximumLength} characters or fewer.";
            }
        }

        if (minutesPerSession is < MinimumMinutesPerSession or > MaximumMinutesPerSession)
        {
            problems["minutesPerSession"] =
                $"A session's minutes are a whole number from {MinimumMinutesPerSession} to {MaximumMinutesPerSession}.";
        }

        if (level is { } levelValue && !Enum.IsDefined(levelValue))
        {
            problems["level"] = "Say whether it is for people new to the gym or for people who've used a barbell.";
        }

        if (place is { } placeValue && !Enum.IsDefined(placeValue))
        {
            problems["place"] = "Say whether it is done at a gym or at home.";
        }

        // A starter is followed, never started (CX11a1), so a run's next block could never open from it: it stands alone.
        if (startsHere)
        {
            if (level != HouseProgramLevel.NewToTheGym)
            {
                problems["startsHere"] = "A program to start here is for people new to the gym. Set its level first.";
            }
            else if (place is null)
            {
                problems["startsHere"] = "Say whether it is done at a gym or at home.";
            }
            else if (run is not null)
            {
                problems["startsHere"] = "A program to start here stands on its own. Take it out of its run first.";
            }
        }

        if (shelfOrder is { } order)
        {
            if (order < 1 || order > MaximumShelfOrder)
            {
                problems["shelfOrder"] = $"The order is a whole number from 1 to {MaximumShelfOrder}.";
            }
            else if (run is not null && runPosition is > 1)
            {
                problems["shelfOrder"] = "A run's later block follows its first block, so it takes no order of its own.";
            }
        }

        // TRN-042 (the lead's call L161): trimmed, spaces alone read as none, every line ending kept as one line break, and
        // no other control character.
        var aboutText = AboutOf(about);
        if (aboutText is not null)
        {
            if (aboutText.Any(character => character != '\n' && IsControlCharacter(character)))
            {
                problems["about"] = "Use plain text for what trainees read about it.";
            }
            else if (aboutText.Length > AboutMaximumLength)
            {
                problems["about"] = $"Keep what trainees read about it to {AboutMaximumLength} characters or fewer.";
            }
        }

        return problems.Count > 0
            ? (null, problems)
            : (new HouseProgramTerms(
                    suitsText!,
                    run,
                    RunKeyOf(run),
                    run is null ? null : runPosition,
                    increment,
                    rounding,
                    promiseText,
                    minutesPerSession,
                    level,
                    place,
                    startsHere,
                    shelfOrder,
                    aboutText),
                problems);
    }

    /// <summary>
    /// Whether a trainee who started <paramref name="startsToday"/> programs this house day may start another (TRN-041):
    /// fewer than <see cref="MaximumStartsPerDay"/>.
    /// </summary>
    public static bool StartsLeftToday(int startsToday) => startsToday < MaximumStartsPerDay;

    /// <summary>
    /// The one order of the house's programs (TRN-034, trainee plan CX19a), for the trainee's read and the staff's
    /// offered listings alike. Each run is placed whole by its first block on the list, its blocks after it by block
    /// wherever it stands. First the programs that start here, a gym's before home's; then the ones with an order, by
    /// it; then the ones with none in CX16a's rule: those whose first block works no weight out from a max first, and
    /// inside each part runs by name, then the programs in no run by name. Ties go by name, then id.
    /// </summary>
    public static IReadOnlyList<HouseProgramShelfEntry> OrderShelf(IEnumerable<HouseProgramShelfEntry> entries)
    {
        ArgumentNullException.ThrowIfNull(entries);
        var units = entries
            .GroupBy(entry => entry.RunKey is null ? "\u0001" + entry.ListingId.ToString("N") : "\u0002" + entry.RunKey, StringComparer.Ordinal)
            .Select(group => group.OrderBy(entry => entry.RunPosition ?? 0).ThenBy(entry => entry.ListingId).ToArray())
            .ToArray();
        return units
            .OrderBy(unit => ShelfTier(unit[0]))
            .ThenBy(unit => unit[0].StartsHere && unit[0].RunKey is null ? PlaceRank(unit[0].Place) : 0)
            .ThenBy(unit => unit[0].ShelfOrder ?? int.MaxValue)
            // CX16a's rule, which only the programs with no order (and so never one that starts here) still need.
            .ThenBy(unit => ShelfTier(unit[0]) == 2 && unit[0].NeedsMax ? 1 : 0)
            .ThenBy(unit => ShelfTier(unit[0]) == 2 && unit[0].RunKey is null ? 1 : 0)
            .ThenBy(unit => ShelfTier(unit[0]) == 2 ? unit[0].RunName ?? string.Empty : string.Empty, StringComparer.OrdinalIgnoreCase)
            .ThenBy(unit => ShelfTier(unit[0]) == 2 ? unit[0].RunKey ?? string.Empty : string.Empty, StringComparer.Ordinal)
            .ThenBy(unit => unit[0].Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(unit => unit[0].ListingId)
            .SelectMany(unit => unit)
            .ToArray();
    }

    /// <summary>
    /// The program after TB Gym's starter (TRN-047, the trainee fix plan's CX21a, the lead's call L254): the first entry of
    /// the shelf's one order (<see cref="OrderShelf"/>'s list) that does not start here, is in no run or is its run's first
    /// block, and whose place is the starter's or is not set on one of the two; null with none. The starter's offer, the
    /// starter's finish and Today's card that day all name this one program.
    /// </summary>
    public static HouseProgramShelfEntry? AfterStarter(
        IEnumerable<HouseProgramShelfEntry> shelfInOrder,
        HouseProgramPlace? starterPlace)
    {
        ArgumentNullException.ThrowIfNull(shelfInOrder);
        return shelfInOrder.FirstOrDefault(entry =>
            !entry.StartsHere &&
            (entry.RunKey is null || entry.RunPosition is null or 1) &&
            (entry.Place is null || starterPlace is null || entry.Place == starterPlace));
    }

    private static int ShelfTier(HouseProgramShelfEntry first) =>
        first.StartsHere && first.RunKey is null ? 0 : first.ShelfOrder is not null ? 1 : 2;

    private static int PlaceRank(HouseProgramPlace? place) => place switch
    {
        HouseProgramPlace.Gym => 0,
        HouseProgramPlace.Home => 1,
        _ => 2,
    };

    /// <summary>How runs are matched: the name trimmed, single-spaced and lower-case; null for no run.</summary>
    public static string? RunKeyOf(string? runName) =>
        SingleSpaced(runName)?.ToLowerInvariant();

    /// <summary>
    /// The unit of a program's loaded sets (every set that is not "no prescribed load"). A program with none is in
    /// kilograms; one mixing kilograms and pounds cannot be started, since nothing converts the two (TRN-016).
    /// </summary>
    public static HouseProgramUnit UnitOf(IEnumerable<(TrainingLoadStrategy Strategy, TrainingLoadUnit? Unit)> sets)
    {
        ArgumentNullException.ThrowIfNull(sets);
        var units = sets
            .Where(set => set.Strategy != TrainingLoadStrategy.None && set.Unit is not null)
            .Select(set => set.Unit!.Value)
            .Distinct()
            .ToArray();
        return units.Length switch
        {
            0 => new HouseProgramUnit(false, TrainingLoadUnit.Kilogram),
            1 => new HouseProgramUnit(false, units[0]),
            _ => new HouseProgramUnit(true, TrainingLoadUnit.Kilogram),
        };
    }

    /// <summary>Whether a set works its weight out from a training max (STR-002): a share, the Epley curve or the chart.</summary>
    public static bool NeedsMax(TrainingLoadStrategy strategy) =>
        strategy is TrainingLoadStrategy.PercentageWorkingMax or TrainingLoadStrategy.RpeBasedEpley
            or TrainingLoadStrategy.RpeChart;

    /// <summary>A block's half-open dates when started on <paramref name="start"/> (TRN-007: whole weeks).</summary>
    public static DateOnly EndExclusive(DateOnly start, int weeks) =>
        start.AddDays(checked(Math.Max(weeks, 1) * 7));

    /// <summary>The last day a block of <paramref name="weeks"/> can start and still end inside a pass.</summary>
    public static DateOnly LastStartDay(DateOnly passEndExclusive, int weeks) =>
        passEndExclusive.AddDays(-checked(Math.Max(weeks, 1) * 7));

    /// <summary>
    /// How many days, from a plan's first day, a block of <paramref name="weeks"/> can start on and still end inside a
    /// plan of <paramref name="passDays"/> days: <c>passDays − weeks × 7 + 1</c>, and 0 when the block is longer than
    /// the plan (the lead's call L148). <paramref name="weeks"/> below 1 counts as 1, as <see cref="LastStartDay"/>
    /// reads it.
    /// </summary>
    public static int StartDays(int passDays, int weeks) =>
        Math.Max(0, checked(passDays - (Math.Max(weeks, 1) * 7) + 1));

    /// <summary>Whether a plan leaves few days to start a block: <see cref="ComfortableStartDays"/> or fewer (L147).</summary>
    public static bool StartsTight(int startDays) => startDays <= ComfortableStartDays;

    /// <summary>Whether a block started on <paramref name="start"/> runs wholly inside the pass (TRN-011).</summary>
    public static bool Fits(DateOnly start, int weeks, DateOnly passStart, DateOnly passEndExclusive) =>
        start >= passStart && EndExclusive(start, weeks) <= passEndExclusive;

    /// <summary>
    /// Whether a run's block may start today. A block with no run, or the first, always may. A later block opens once
    /// the trainee started the block before it and that program's dates have ended (the day after its last day),
    /// whether every session was done or not; a cancelled one does not count. Of two or more starts of the block before,
    /// the one started last decides, the later end on a tie (1.1, the lead's call L150), so a block started again holds
    /// the next until the new run ends. A later block is never started first.
    /// </summary>
    public static HouseProgramBlockOpening Opening(
        int? position,
        IEnumerable<HouseProgramRunBlock> startedInRun,
        DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(startedInRun);
        if (position is null or <= 1)
        {
            return new HouseProgramBlockOpening(true, false, null);
        }

        var newest = startedInRun
            .Where(block => block.Position == position - 1 && !block.IsCancelled)
            .OrderByDescending(block => block.StartDate)
            .ThenByDescending(block => block.EndDateExclusive)
            .FirstOrDefault();
        if (newest is null)
        {
            return new HouseProgramBlockOpening(false, false, null);
        }

        var opensOn = newest.EndDateExclusive;
        return new HouseProgramBlockOpening(today >= opensOn, true, opensOn);
    }

    /// <summary>
    /// Whether <paramref name="sessionDate"/> falls in the program week <paramref name="today"/> is in: the seven days
    /// from a week's first day, counted from the program's start (TRN-007). A self-directed trainee starts any session
    /// of that week before its day (TRN-020).
    /// </summary>
    public static bool InCurrentWeek(DateOnly programStart, DateOnly sessionDate, DateOnly today) =>
        today >= programStart && sessionDate >= programStart &&
        (today.DayNumber - programStart.DayNumber) / 7 == (sessionDate.DayNumber - programStart.DayNumber) / 7;

    /// <summary>
    /// The max a lift starts from (STR-014 as Assign program offers it): of the maxes recorded in the program's unit,
    /// the newest training max, else the newest of any kind; the last program's max in use instead when nothing is
    /// recorded or what is recorded is not newer than it (a later day, or the same day and recorded after it). Null
    /// when there is neither.
    /// </summary>
    public static HouseProgramMaxPick? PickMax(
        IEnumerable<HouseProgramMaxCandidate> recorded,
        HouseProgramMaxCandidate? lastProgram)
    {
        ArgumentNullException.ThrowIfNull(recorded);
        var ordered = recorded
            .OrderByDescending(item => item.On)
            .ThenByDescending(item => item.RecordedAtUtc)
            .ThenByDescending(item => item.Id)
            .ToArray();
        var newest = ordered.FirstOrDefault(item => item.IsTrainingMax) ?? ordered.FirstOrDefault();
        if (newest is not null && (lastProgram is null || newest.On > lastProgram.On ||
                                   (newest.On == lastProgram.On && newest.RecordedAtUtc > lastProgram.RecordedAtUtc)))
        {
            return new HouseProgramMaxPick(HouseProgramMaxSource.Typed, newest.Id, newest.Value, newest.On);
        }

        return lastProgram is null
            ? null
            : new HouseProgramMaxPick(HouseProgramMaxSource.LastProgram, lastProgram.Id, lastProgram.Value, lastProgram.On);
    }

    /// <summary>"Squat, Bench Press and Deadlift": the lifts a sentence names.</summary>
    public static string Names(IReadOnlyList<string> names)
    {
        ArgumentNullException.ThrowIfNull(names);
        return names.Count switch
        {
            0 => string.Empty,
            1 => names[0],
            _ => string.Join(", ", names.Take(names.Count - 1)) + " and " + names[^1],
        };
    }

    public static string Day(DateOnly day) =>
        day.ToString("ddd d MMM yyyy", CultureInfo.InvariantCulture);

    private static string? SingleSpaced(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var builder = new StringBuilder(value.Length);
        var space = false;
        foreach (var character in value.Trim())
        {
            if (character == ' ')
            {
                space = true;
                continue;
            }

            if (space)
            {
                builder.Append(' ');
                space = false;
            }

            builder.Append(character);
        }

        return builder.ToString();
    }

    private static bool HasControlCharacter(string value) => value.Any(IsControlCharacter);

    private static bool IsControlCharacter(char character) =>
        char.IsControl(character) ||
        CharUnicodeInfo.GetUnicodeCategory(character) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator;

    /// <summary>The About as kept: "\r\n" and a lone "\r" read as "\n", then trimmed; none when nothing is left.</summary>
    private static string? AboutOf(string? about)
    {
        if (string.IsNullOrWhiteSpace(about))
        {
            return null;
        }

        var text = about.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Trim();
        return text.Length == 0 ? null : text;
    }
}

/// <summary>The codes a trainee's Start and the house's programs read answer with (TRN-034).</summary>
public static class HouseProgramCodes
{
    public const string NotOffered = "house_program_not_offered";
    public const string NeedsPass = "house_program_needs_pass";
    public const string Changed = "house_program_changed";
    public const string MixedUnits = "house_program_unit";
    public const string BlockNotOpen = "house_program_block_not_open";
    public const string Overlap = "mesocycle_overlap";
    public const string DoesNotFit = "house_program_does_not_fit";
    public const string NeedsMaxes = "house_program_needs_maxes";
    public const string PositionTaken = "house_program_run_position_taken";
    public const string PlanClosed = "program_plan_closed";
    public const string StartHereTaken = "house_program_start_here_taken";

    /// <summary>The fourth start in one house day (TRN-041, trainee plan CX20a3).</summary>
    public const string DailyLimit = "house_program_daily_limit";

    /// <summary>Stop while a workout of the program is in progress (TRN-041, the lead's call L163).</summary>
    public const string WorkoutOpen = "program_workout_open";
}

/// <summary>
/// <c>HouseProgramDays</c> 1.0 (TRN-044, the trainee fix plan's CX20a6, the lead's calls L174 to L176): the days of each week
/// a program a self-directed trainee starts falls on. Pure: Infrastructure feeds it the weekdays the trainee chose (from
/// their own module, as plain values), the block's first day and each week's count of sessions. All or nothing for a block:
/// the chosen weekdays are followed only when at least one is chosen and they number at least the sessions of the busiest
/// week; else every week keeps the program's own days. Assign program never uses it.
/// </summary>
public static class HouseProgramDays
{
    public const string Key = "HouseProgramDays";

    public const string Version = "1.0";

    /// <summary>The sessions of the busiest week: the fewest chosen weekdays a program follows; 0 for no session.</summary>
    public static int DaysNeeded(IEnumerable<int> sessionsPerWeek)
    {
        ArgumentNullException.ThrowIfNull(sessionsPerWeek);
        return sessionsPerWeek.DefaultIfEmpty(0).Max();
    }

    /// <summary>
    /// Whether a block is placed on <paramref name="chosenDays"/> (the lead's call L175): at least one weekday is chosen
    /// and they number at least <see cref="DaysNeeded"/>.
    /// </summary>
    public static bool Follows(IReadOnlyCollection<DayOfWeek> chosenDays, IEnumerable<int> sessionsPerWeek)
    {
        var chosen = Chosen(chosenDays);
        return chosen.Count > 0 && chosen.Count >= DaysNeeded(sessionsPerWeek);
    }

    /// <summary>
    /// A week's days for <paramref name="sessions"/> sessions, one for each in order, each 0 to 6 days after the weekday of
    /// <paramref name="startsOn"/> (the lead's call L176). The chosen weekdays are counted from the start day, earliest
    /// first; the first session takes the first, and the others are spread over the rest to leave the largest smallest
    /// gap, the gap to the next week's first session counted, the earliest winning a tie (<c>StarterWeek</c>'s own spread).
    /// </summary>
    public static IReadOnlyList<int> Offsets(DateOnly startsOn, IReadOnlyCollection<DayOfWeek> chosenDays, int sessions)
    {
        var chosen = Chosen(chosenDays);
        ArgumentOutOfRangeException.ThrowIfNegative(sessions);
        if (sessions == 0)
        {
            return [];
        }

        if (chosen.Count < sessions)
        {
            throw new ArgumentException("A week is placed on as many chosen days as it has sessions, or more.", nameof(chosenDays));
        }

        var slots = Enumerable.Range(0, 7).Select(startsOn.AddDays).Where(day => chosen.Contains(day.DayOfWeek)).ToList();
        var first = slots[0];
        slots.RemoveAt(0);
        var rest = StarterWeek.WidestPlacement(first, slots, sessions - 1, first.AddDays(7));
        return [.. new[] { first }.Concat(rest).Select(day => day.DayNumber - startsOn.DayNumber)];
    }

    private static HashSet<DayOfWeek> Chosen(IReadOnlyCollection<DayOfWeek> chosenDays)
    {
        ArgumentNullException.ThrowIfNull(chosenDays);
        if (chosenDays.Any(day => !Enum.IsDefined(day)))
        {
            throw new ArgumentOutOfRangeException(nameof(chosenDays), "A weekday the rule does not know.");
        }

        return [.. chosenDays];
    }
}

/// <summary>What a program's page says of its weeks after the first (TRN-043, <see cref="HouseProgramLaterWeeks"/>).</summary>
public enum HouseProgramLaterWeeksAnswer
{
    /// <summary>Every later week has week 1's sessions and lifts, and nothing says they get heavier.</summary>
    SameLifts = 1,

    /// <summary>The same sessions and lifts, and the program's own numbers rise every week.</summary>
    SameLiftsHeavier = 2,

    /// <summary>A later week holds another session or lift, or the same in another order.</summary>
    Changes = 3,
}

/// <summary>
/// <c>HouseProgramLaterWeeks</c> 1.0 (TRN-043, the trainee fix plan's CX20a5, the lead's call L171): one true word on a
/// program's weeks after the first, read from its published version alone, so a page says "heavier" only where the
/// program's own numbers say it. Pure and explainable: it reads, never works a weight out from a max.
/// </summary>
public static class HouseProgramLaterWeeks
{
    public const string Key = "HouseProgramLaterWeeks";

    public const string Version = "1.0";

    /// <summary>
    /// None for a program of one week. <see cref="HouseProgramLaterWeeksAnswer.Changes"/> unless every later week has
    /// week 1's sessions, by place, each with week 1's lifts in week 1's order. Then
    /// <see cref="HouseProgramLaterWeeksAnswer.SameLiftsHeavier"/> where, from each week to the next, no lift's weight
    /// falls, no lift changes its kind or unit, and at least one rises; else
    /// <see cref="HouseProgramLaterWeeksAnswer.SameLifts"/>. A lift's weight in a week is read from its sets in that week
    /// that are not warm-ups: the highest share where each is a share of the max, the highest typed weight where each is
    /// a typed weight in one unit, and none otherwise (by RPE, last time + step, no load, a mix, or no such set).
    /// </summary>
    public static HouseProgramLaterWeeksAnswer? Of(ProgramTemplateVersion version)
    {
        ArgumentNullException.ThrowIfNull(version);
        var weeks = version.Weeks.OrderBy(week => week.WeekNumber).ToArray();
        if (weeks.Length <= 1)
        {
            return null;
        }

        var shapes = weeks.Select(Shape).ToArray();
        if (shapes.Skip(1).Any(shape => !SameShape(shapes[0], shape)))
        {
            return HouseProgramLaterWeeksAnswer.Changes;
        }

        var lifts = shapes[0].SelectMany(session => session).Distinct().ToArray();
        var weights = weeks.Select(week => WeightsOf(week, lifts)).ToArray();
        for (var index = 1; index < weights.Length; index++)
        {
            var (before, after) = (weights[index - 1], weights[index]);
            var rises = false;
            foreach (var lift in lifts)
            {
                var (was, now) = (before[lift], after[lift]);
                if (was.Kind != now.Kind || was.Unit != now.Unit || now.Value < was.Value)
                {
                    return HouseProgramLaterWeeksAnswer.SameLifts;
                }

                rises |= now.Value > was.Value;
            }

            if (!rises)
            {
                return HouseProgramLaterWeeksAnswer.SameLifts;
            }
        }

        return HouseProgramLaterWeeksAnswer.SameLiftsHeavier;
    }

    /// <summary>A week's sessions by place, each its lifts in their order.</summary>
    private static Guid[][] Shape(ProgramTemplateWeek week) =>
        [.. week.Sessions.OrderBy(session => session.Position)
            .Select(session => session.Exercises
                .OrderBy(exercise => exercise.Position)
                .ThenBy(exercise => exercise.Id)
                .Select(exercise => exercise.ExerciseId)
                .ToArray())];

    private static bool SameShape(Guid[][] first, Guid[][] other) =>
        first.Length == other.Length && first.Zip(other).All(pair => pair.First.SequenceEqual(pair.Second));

    private static Dictionary<Guid, LiftWeight> WeightsOf(ProgramTemplateWeek week, Guid[] lifts)
    {
        var sets = week.Sessions
            .SelectMany(session => session.Exercises)
            .SelectMany(exercise => exercise.Sets
                .Where(set => set.SetType != TrainingSetType.WarmUp)
                .Select(set => (exercise.ExerciseId, Set: set)))
            .ToLookup(item => item.ExerciseId, item => item.Set);
        return lifts.ToDictionary(lift => lift, lift => WeightOf([.. sets[lift]]));
    }

    private static LiftWeight WeightOf(ProgramTemplateSet[] working)
    {
        if (working.Length > 0 &&
            working.All(set => set.LoadStrategy == TrainingLoadStrategy.PercentageWorkingMax && set.PercentageWorkingMax is not null))
        {
            return new LiftWeight(LiftWeightKind.Share, null, working.Max(set => set.PercentageWorkingMax!.Value));
        }

        if (working.Length > 0 &&
            working.All(set => set.LoadStrategy == TrainingLoadStrategy.Direct && set.DirectLoad is not null && set.LoadUnit is not null) &&
            working.Select(set => set.LoadUnit).Distinct().Count() == 1)
        {
            return new LiftWeight(LiftWeightKind.Typed, working[0].LoadUnit, working.Max(set => set.DirectLoad!.Value));
        }

        return new LiftWeight(LiftWeightKind.None, null, 0m);
    }

    private enum LiftWeightKind
    {
        None = 1,
        Share = 2,
        Typed = 3,
    }

    private readonly record struct LiftWeight(LiftWeightKind Kind, TrainingLoadUnit? Unit, decimal Value);
}
