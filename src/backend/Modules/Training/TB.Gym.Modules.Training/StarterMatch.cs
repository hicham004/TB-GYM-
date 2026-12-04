namespace TB.Gym.Modules.Training;

/// <summary>How long a person has trained with weights, in Training's own codes (TRN-037, trainee plan CX19a).</summary>
public enum StarterExperience
{
    NeverOrNotForYears = 1,
    UnderAYear = 2,
    OneToThreeYears = 3,
    MoreThanThreeYears = 4,
}

/// <summary>Where a person trains, in Training's own codes (TRN-037).</summary>
public enum StarterPlace
{
    Gym = 1,
    HomeWithDumbbells = 2,
    HomeWithNothing = 3,
}

/// <summary>Whether the program picked is at the person's level, or the level below for want of one.</summary>
public enum StarterLevelFit
{
    Matched = 1,
    Below = 2,
}

/// <summary>Whether the program picked is at the person's place, at the other for want of one, or no place was given.</summary>
public enum StarterPlaceFit
{
    Matched = 1,
    NotOffered = 2,
    NotAsked = 3,
}

/// <summary>The person's days a week against the picked program's: fewer, the same, more, or none given.</summary>
public enum StarterDaysFit
{
    Fewer = 1,
    Same = 2,
    More = 3,
    NotGiven = 4,
}

/// <summary>
/// A person's answers as plain values: how long they have trained (required), where (optional: the first run asks it
/// only while a home starter is offered) and days a week (1 to 7, optional). Nothing here is stored by the rule.
/// </summary>
public sealed record StarterMatchAnswers(StarterExperience Experience, StarterPlace? Place = null, int? DaysAWeek = null);

/// <summary>
/// One offered program as the rule weighs it: its level and place (a program missing either is never picked), whether
/// it starts here as the trainee's read sends it, its order, name and id, its place in a run (a later block is never
/// picked) and its days a week (week 1's distinct days).
/// </summary>
public sealed record StarterMatchCandidate(
    Guid ListingId,
    string Name,
    HouseProgramLevel? Level,
    HouseProgramPlace? Place,
    bool StartsHere,
    int? ShelfOrder,
    int DaysAWeek,
    int? RunPosition = null);

/// <summary>
/// The rule's answer: the program picked, or none, with the fits it could work out, whether a home starter is offered
/// (the first run asks the place only then), and the rule's key and version.
/// </summary>
public sealed record StarterMatchResult(
    StarterMatchCandidate? Program,
    StarterLevelFit? LevelFit,
    StarterPlaceFit? PlaceFit,
    StarterDaysFit? DaysFit,
    bool HomeOffered,
    string Key,
    string Version);

/// <summary>
/// StarterMatch 1.0 (TRN-037, the coachless plan's 3.5, trainee plan CX19a): which of the house's offered programs a
/// person's first answers point to. Pure: Infrastructure puts the candidates together from Training's listings and
/// their latest versions, with the person's answers mapped by name from their own module. The goal is not an input; it
/// changes the reveal's words, never the program. The match only suggests: the shelf still lists every program.
/// </summary>
public static class StarterMatch
{
    public const string Key = "StarterMatch";
    public const string Version = "1.0";

    /// <summary>Never or not for years, and under a year, are new to the gym; a year or more has used a barbell.</summary>
    public static HouseProgramLevel LevelOf(StarterExperience experience) => experience switch
    {
        StarterExperience.NeverOrNotForYears or StarterExperience.UnderAYear => HouseProgramLevel.NewToTheGym,
        StarterExperience.OneToThreeYears or StarterExperience.MoreThanThreeYears => HouseProgramLevel.UsedABarbell,
        _ => throw new ArgumentOutOfRangeException(nameof(experience), experience, "An experience the rule does not know."),
    };

    /// <summary>A gym, or no place given, is a gym; either home answer is home.</summary>
    public static HouseProgramPlace PlaceOf(StarterPlace? place) => place switch
    {
        null or StarterPlace.Gym => HouseProgramPlace.Gym,
        StarterPlace.HomeWithDumbbells or StarterPlace.HomeWithNothing => HouseProgramPlace.Home,
        _ => throw new ArgumentOutOfRangeException(nameof(place), place, "A place the rule does not know."),
    };

    public static StarterMatchResult Match(StarterMatchAnswers answers, IEnumerable<StarterMatchCandidate> candidates)
    {
        ArgumentNullException.ThrowIfNull(answers);
        ArgumentNullException.ThrowIfNull(candidates);
        if (answers.DaysAWeek is < 1 or > 7)
        {
            throw new ArgumentOutOfRangeException(nameof(answers), answers.DaysAWeek, "Days a week are 1 to 7.");
        }

        var level = LevelOf(answers.Experience);
        var place = PlaceOf(answers.Place);
        var eligible = Eligible(candidates);
        var homeOffered = HomeOfferedAmong(eligible);

        var (picked, levelFit) = AtPlace(eligible, place, level);
        var placeFit = answers.Place is null ? StarterPlaceFit.NotAsked : StarterPlaceFit.Matched;
        if (picked is null)
        {
            var other = place == HouseProgramPlace.Gym ? HouseProgramPlace.Home : HouseProgramPlace.Gym;
            (picked, levelFit) = AtPlace(eligible, other, level);
            placeFit = picked is null && answers.Place is null ? StarterPlaceFit.NotAsked : StarterPlaceFit.NotOffered;
        }

        StarterDaysFit? daysFit = answers.DaysAWeek is not { } days
            ? StarterDaysFit.NotGiven
            : picked is null
                ? null
                : days < picked.DaysAWeek ? StarterDaysFit.Fewer
                : days == picked.DaysAWeek ? StarterDaysFit.Same
                : StarterDaysFit.More;
        return new StarterMatchResult(picked, picked is null ? null : levelFit, placeFit, daysFit, homeOffered, Key, Version);
    }

    /// <summary>
    /// Whether a start-here program at home is offered among <paramref name="candidates"/>, as <see cref="Match"/> says
    /// it (<see cref="StarterMatchResult.HomeOffered"/>) whatever the answers: the first run asks the place only then
    /// (CX13a), and a place is kept only then or once kept.
    /// </summary>
    public static bool HomeOffered(IEnumerable<StarterMatchCandidate> candidates)
    {
        ArgumentNullException.ThrowIfNull(candidates);
        return HomeOfferedAmong(Eligible(candidates));
    }

    /// <summary>What the rule weighs: a level and a place, and never a run's later block.</summary>
    private static StarterMatchCandidate[] Eligible(IEnumerable<StarterMatchCandidate> candidates) =>
        candidates
            .Where(item => item is not null && item.Level is not null && item.Place is not null && item.RunPosition is null or <= 1)
            .ToArray();

    private static bool HomeOfferedAmong(StarterMatchCandidate[] eligible) =>
        eligible.Any(item => item.StartsHere && item.Place == HouseProgramPlace.Home);

    /// <summary>At one place: the programs at the person's level; with none, and the person past new, those for newcomers.</summary>
    private static (StarterMatchCandidate? Picked, StarterLevelFit? Fit) AtPlace(
        StarterMatchCandidate[] eligible,
        HouseProgramPlace place,
        HouseProgramLevel level)
    {
        var here = eligible.Where(item => item.Place == place).ToArray();
        if (Best(here.Where(item => item.Level == level)) is { } matched)
        {
            return (matched, StarterLevelFit.Matched);
        }

        // Someone new is never given a program for people who've used a barbell.
        return level == HouseProgramLevel.UsedABarbell &&
               Best(here.Where(item => item.Level == HouseProgramLevel.NewToTheGym)) is { } below
            ? (below, StarterLevelFit.Below)
            : (null, null);
    }

    private static StarterMatchCandidate? Best(IEnumerable<StarterMatchCandidate> candidates) =>
        candidates
            .OrderBy(item => item.StartsHere ? 0 : 1)
            .ThenBy(item => item.ShelfOrder ?? int.MaxValue)
            .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.Name, StringComparer.Ordinal)
            .ThenBy(item => item.ListingId)
            .FirstOrDefault();
}
