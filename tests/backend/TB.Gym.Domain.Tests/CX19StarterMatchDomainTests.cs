using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX19a, StarterMatch 1.0 (TRN-037, the coachless plan's 3.5): the fixed reference cases of
/// which offered program a person's first answers point to, with its level, place and days fits and whether a home
/// starter is offered. Every name and id is the tests' own.
/// </summary>
[TestClass]
public sealed class CX19StarterMatchDomainTests
{
    // The house as the demo has it: a gym starter for newcomers, its home version, and a run for people who've used a
    // barbell, whose block 2 is never a match.
    private static readonly StarterMatchCandidate GymStarter =
        Candidate(1, "Full Body Starter", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, startsHere: true, order: 1, days: 2);

    private static readonly StarterMatchCandidate HomeStarter =
        Candidate(2, "Home Starter", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Home, startsHere: true, days: 3);

    private static readonly StarterMatchCandidate BaseOne =
        Candidate(3, "Strength Base 1", HouseProgramLevel.UsedABarbell, HouseProgramPlace.Gym, order: 2, days: 3, runPosition: 1);

    private static readonly StarterMatchCandidate BaseTwo =
        Candidate(4, "Strength Base 2", HouseProgramLevel.UsedABarbell, HouseProgramPlace.Gym, days: 3, runPosition: 2);

    private static readonly StarterMatchCandidate[] House = [BaseTwo, HomeStarter, BaseOne, GymStarter];

    [TestMethod]
    public void CX19NewcomersAtAGymGetTheGymsStarter()
    {
        foreach (var experience in new[] { StarterExperience.NeverOrNotForYears, StarterExperience.UnderAYear })
        {
            Assert.AreEqual(
                Answer(GymStarter, StarterLevelFit.Matched, StarterPlaceFit.Matched, StarterDaysFit.Same, homeOffered: true),
                StarterMatch.Match(new StarterMatchAnswers(experience, StarterPlace.Gym, 2), House),
                $"{experience}");
        }
    }

    [TestMethod]
    public void CX19AYearOrMoreGetsTheBarbellRunsFirstBlockNeverItsSecond()
    {
        foreach (var experience in new[] { StarterExperience.OneToThreeYears, StarterExperience.MoreThanThreeYears })
        {
            Assert.AreEqual(
                Answer(BaseOne, StarterLevelFit.Matched, StarterPlaceFit.Matched, StarterDaysFit.Same, homeOffered: true),
                StarterMatch.Match(new StarterMatchAnswers(experience, StarterPlace.Gym, 3), House),
                $"{experience}");
        }

        // Block 2 alone is never a match: the newcomers' gym program is given instead, a level below.
        Assert.AreEqual(
            Answer(GymStarter, StarterLevelFit.Below, StarterPlaceFit.Matched, StarterDaysFit.More, homeOffered: false),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.OneToThreeYears, StarterPlace.Gym, 3), [BaseTwo, GymStarter]));
    }

    [TestMethod]
    public void CX19MoreThanThreeYearsWithNoBarbellProgramGetsTheNewcomersOneBelow()
    {
        Assert.AreEqual(
            Answer(GymStarter, StarterLevelFit.Below, StarterPlaceFit.Matched, StarterDaysFit.Same, homeOffered: true),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.MoreThanThreeYears, StarterPlace.Gym, 2), [GymStarter, HomeStarter]));
    }

    [TestMethod]
    public void CX19SomeoneNewIsNeverGivenAProgramForPeopleWhoveUsedABarbell()
    {
        var onlyBarbell = new[] { BaseOne, BaseTwo };
        Assert.AreEqual(
            new StarterMatchResult(null, null, StarterPlaceFit.NotOffered, null, false, "StarterMatch", "1.0"),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, StarterPlace.Gym, 2), onlyBarbell));
        Assert.AreEqual(
            new StarterMatchResult(null, null, StarterPlaceFit.NotAsked, StarterDaysFit.NotGiven, false, "StarterMatch", "1.0"),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.UnderAYear), onlyBarbell),
            "No place and no days: the fits it can still say.");
        Assert.AreEqual(
            new StarterMatchResult(null, null, StarterPlaceFit.NotAsked, StarterDaysFit.NotGiven, false, "StarterMatch", "1.0"),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.UnderAYear), []),
            "Nothing offered at all.");
    }

    [TestMethod]
    public void CX19EitherHomeAnswerGetsTheHomeProgramAndAGymIsGivenWhenHomeHasNone()
    {
        foreach (var home in new[] { StarterPlace.HomeWithDumbbells, StarterPlace.HomeWithNothing })
        {
            Assert.AreEqual(
                Answer(HomeStarter, StarterLevelFit.Matched, StarterPlaceFit.Matched, StarterDaysFit.Fewer, homeOffered: true),
                StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, home, 2), House),
                $"{home}");

            // No home program: the gym's, and no home starter is offered.
            Assert.AreEqual(
                Answer(GymStarter, StarterLevelFit.Matched, StarterPlaceFit.NotOffered, StarterDaysFit.Same, homeOffered: false),
                StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, home, 2), [GymStarter, BaseOne, BaseTwo]),
                $"{home}, none at home");
        }

        // A gym asked for and only a home starter offered: that one.
        Assert.AreEqual(
            Answer(HomeStarter, StarterLevelFit.Matched, StarterPlaceFit.NotOffered, StarterDaysFit.Fewer, homeOffered: true),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.UnderAYear, StarterPlace.Gym, 1), [HomeStarter]));
    }

    [TestMethod]
    public void CX19NoPlaceGivenIsAGymAndSaysSo()
    {
        Assert.AreEqual(
            Answer(GymStarter, StarterLevelFit.Matched, StarterPlaceFit.NotAsked, StarterDaysFit.NotGiven, homeOffered: true),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears), House));

        // No place and only a home program: the other place's, said as not offered.
        Assert.AreEqual(
            Answer(HomeStarter, StarterLevelFit.Matched, StarterPlaceFit.NotOffered, StarterDaysFit.NotGiven, homeOffered: true),
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears), [HomeStarter]));
    }

    [TestMethod]
    public void CX19HomeIsOfferedOnlyByAHomeProgramThatStartsHere()
    {
        var homeNotStarting = HomeStarter with { StartsHere = false };
        var answer = StarterMatch.Match(
            new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, StarterPlace.HomeWithNothing),
            [GymStarter, homeNotStarting]);
        Assert.IsFalse(answer.HomeOffered);
        Assert.AreEqual(homeNotStarting, answer.Program, "Still matched at home: the match reads the place, not the mark.");

        // A home starter with no level is no candidate, so it offers nothing.
        Assert.IsFalse(StarterMatch.Match(
            new StarterMatchAnswers(StarterExperience.NeverOrNotForYears),
            [GymStarter, HomeStarter with { Level = null }]).HomeOffered);
    }

    [TestMethod]
    public void CX19TheDaysFitIsThePersonsDaysAgainstTheProgramsWeek()
    {
        foreach (var (days, fit) in new (int?, StarterDaysFit)[]
                 {
                     (1, StarterDaysFit.Fewer), (2, StarterDaysFit.Same), (3, StarterDaysFit.More), (7, StarterDaysFit.More),
                     (null, StarterDaysFit.NotGiven),
                 })
        {
            Assert.AreEqual(
                fit,
                StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, StarterPlace.Gym, days), House).DaysFit,
                $"{days}");
        }
    }

    [TestMethod]
    public void CX19TiesGoToStartHereThenTheOrderThenTheNameThenTheId()
    {
        var plain = Candidate(10, "Alpha", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, days: 2);
        var ordered = Candidate(11, "Zulu", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, order: 9, days: 2);
        var starts = Candidate(12, "Yankee", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, startsHere: true, order: 50, days: 2);
        var twin = Candidate(13, "alpha", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, days: 2);
        var twinLater = Candidate(14, "alpha", HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, days: 2);
        var answers = new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, StarterPlace.Gym, 2);

        Assert.AreEqual(starts, StarterMatch.Match(answers, [plain, ordered, starts, twin]).Program, "Start here first.");
        Assert.AreEqual(ordered, StarterMatch.Match(answers, [plain, twin, ordered]).Program, "Then the lower order, none last.");
        Assert.AreEqual(plain, StarterMatch.Match(answers, [plain, ordered with { ShelfOrder = null }]).Program, "Then the name.");
        Assert.AreEqual(twin, StarterMatch.Match(answers, [twinLater, twin]).Program, "Then the id.");
    }

    [TestMethod]
    public void CX19AProgramWithNoLevelOrNoPlaceIsNeverChosen()
    {
        var noLevel = GymStarter with { Level = null };
        var noPlace = GymStarter with { Place = null };
        foreach (var missing in new[] { noLevel, noPlace })
        {
            var answer = StarterMatch.Match(new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, StarterPlace.Gym, 2), [missing]);
            Assert.IsNull(answer.Program);
            Assert.IsNull(answer.LevelFit);
        }

        Assert.AreEqual(
            BaseOne,
            StarterMatch.Match(new StarterMatchAnswers(StarterExperience.OneToThreeYears, StarterPlace.Gym), [noLevel, BaseOne]).Program);
    }

    [TestMethod]
    public void CX19TheSameAnswersGiveTheSameAnswerAndTheRuleIsNamedAndVersioned()
    {
        var answers = new StarterMatchAnswers(StarterExperience.UnderAYear, StarterPlace.HomeWithDumbbells, 3);
        var first = StarterMatch.Match(answers, House);
        Assert.AreEqual(first, StarterMatch.Match(answers, House));
        Assert.AreEqual(first, StarterMatch.Match(answers, Enumerable.Reverse(House)));
        Assert.AreEqual(("StarterMatch", "1.0"), (first.Key, first.Version));
        Assert.AreEqual(("StarterMatch", "1.0"), (StarterMatch.Key, StarterMatch.Version));
    }

    [TestMethod]
    public void CX19TheLevelAndPlaceOfEachAnswerAndWhatTheRuleRefuses()
    {
        Assert.AreEqual(HouseProgramLevel.NewToTheGym, StarterMatch.LevelOf(StarterExperience.NeverOrNotForYears));
        Assert.AreEqual(HouseProgramLevel.NewToTheGym, StarterMatch.LevelOf(StarterExperience.UnderAYear));
        Assert.AreEqual(HouseProgramLevel.UsedABarbell, StarterMatch.LevelOf(StarterExperience.OneToThreeYears));
        Assert.AreEqual(HouseProgramLevel.UsedABarbell, StarterMatch.LevelOf(StarterExperience.MoreThanThreeYears));
        Assert.AreEqual(HouseProgramPlace.Gym, StarterMatch.PlaceOf(null));
        Assert.AreEqual(HouseProgramPlace.Gym, StarterMatch.PlaceOf(StarterPlace.Gym));
        Assert.AreEqual(HouseProgramPlace.Home, StarterMatch.PlaceOf(StarterPlace.HomeWithDumbbells));
        Assert.AreEqual(HouseProgramPlace.Home, StarterMatch.PlaceOf(StarterPlace.HomeWithNothing));

        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => StarterMatch.LevelOf((StarterExperience)0));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => StarterMatch.PlaceOf((StarterPlace)9));
        foreach (var days in new[] { 0, 8, -1 })
        {
            Assert.ThrowsExactly<ArgumentOutOfRangeException>(
                () => StarterMatch.Match(new StarterMatchAnswers(StarterExperience.UnderAYear, null, days), House),
                $"{days}");
        }

        Assert.ThrowsExactly<ArgumentNullException>(() => StarterMatch.Match(null!, House));
        Assert.ThrowsExactly<ArgumentNullException>(() => StarterMatch.Match(new StarterMatchAnswers(StarterExperience.UnderAYear), null!));
    }

    private static StarterMatchCandidate Candidate(
        int id,
        string name,
        HouseProgramLevel? level,
        HouseProgramPlace? place,
        bool startsHere = false,
        int? order = null,
        int days = 2,
        int? runPosition = null) =>
        new(Guid.Parse($"c0000000-0000-0000-0000-{id:D12}"), name, level, place, startsHere, order, days, runPosition);

    private static StarterMatchResult Answer(
        StarterMatchCandidate program,
        StarterLevelFit levelFit,
        StarterPlaceFit placeFit,
        StarterDaysFit daysFit,
        bool homeOffered) =>
        new(program, levelFit, placeFit, daysFit, homeOffered, "StarterMatch", "1.0");
}
