using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The notes plan's N9c3, the house's programs and Start (TRN-034) and a trainee's own max (STR-021): a listing's
/// terms, how runs are matched, a program's unit and the lifts that need a max, a block's dates inside a pass, when a
/// run's later block opens, the program week a session may be started early in, which max a lift starts from, the
/// listing and the start row, and the bounds of a max a trainee types. Every name, date and figure is the tests' own.
/// </summary>
[TestClass]
public sealed class N9c3HouseProgramDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-0000000009c3");
    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-0000000009c3");
    private static readonly Guid TemplateId = Guid.Parse("50000000-0000-0000-0000-0000000009c3");
    private static readonly Guid VersionId = Guid.Parse("50000000-0000-0000-0000-0000000019c3");
    private static readonly Guid EnrollmentId = Guid.Parse("60000000-0000-0000-0000-0000000009c3");
    private static readonly Guid MesocycleId = Guid.Parse("70000000-0000-0000-0000-0000000009c3");
    private static readonly Guid SquatId = Guid.Parse("80000000-0000-0000-0000-0000000009c3");

    // A Saturday, in the house's day.
    private static readonly DateOnly Today = new(2026, 11, 14);

    // ---------- a listing's terms ----------

    [TestMethod]
    public void N9c3TermsTrimTheSuitsLineAndDefaultTheIncrementAndRoundingWithNoRun()
    {
        var (terms, problems) = HouseProgramRules.Terms("  Lifters new to a barbell.  ", null, null, null, null);
        Assert.IsEmpty(problems);
        Assert.AreEqual(
            new HouseProgramTerms("Lifters new to a barbell.", null, null, null, 2.5m, TrainingLoadRoundingMode.Nearest),
            terms);

        // A run's name of spaces alone is no run, and nothing asks for its place.
        var (noRun, noRunProblems) = HouseProgramRules.Terms("Anyone", "   ", null, null, null);
        Assert.IsEmpty(noRunProblems);
        Assert.AreEqual(((string?)null, (string?)null, (int?)null), (noRun!.RunName, noRun.RunKey, noRun.RunPosition));
    }

    [TestMethod]
    public void N9c3TermsKeepARunSingleSpacedWithItsKeyPlaceIncrementAndRounding()
    {
        var (terms, problems) = HouseProgramRules.Terms("Anyone", "  Strength   Base  ", 2, 1.25m, TrainingLoadRoundingMode.Down);
        Assert.IsEmpty(problems);
        Assert.AreEqual(
            new HouseProgramTerms("Anyone", "Strength Base", "strength base", 2, 1.25m, TrainingLoadRoundingMode.Down),
            terms);

        var (up, _) = HouseProgramRules.Terms("Anyone", "Peak", 52, 5m, TrainingLoadRoundingMode.Up);
        Assert.AreEqual((52, 5m, TrainingLoadRoundingMode.Up), (up!.RunPosition, up.LoadIncrement, up.LoadRoundingMode));
    }

    [TestMethod]
    public void N9c3SuitsIsRequiredOnOneLineOfAtMostTwoHundredCharacters()
    {
        foreach (var empty in new[] { null, string.Empty, "   ", " \r\n " })
        {
            var (terms, problems) = HouseProgramRules.Terms(empty, null, null, null, null);
            Assert.IsNull(terms, $"'{empty}'");
            Assert.AreEqual("suits", Keys(problems), $"'{empty}'");
            Assert.AreEqual("Say in one line whom this program suits.", problems["suits"]);
        }

        foreach (var twoLines in new[] { "Line one\nLine two", "Line one\rLine two", "Tab\there", $"Line one{(char)0x2028}Line two", $"Line one{(char)0x2029}Line two" })
        {
            var (terms, problems) = HouseProgramRules.Terms(twoLines, null, null, null, null);
            Assert.IsNull(terms, twoLines);
            Assert.AreEqual("Keep whom it suits to one line.", problems["suits"], twoLines);
        }

        var longest = new string('s', 200);
        Assert.AreEqual(longest, HouseProgramRules.Terms(longest, null, null, null, null).Terms!.Suits);
        Assert.AreEqual(longest, HouseProgramRules.Terms("  " + longest + "  ", null, null, null, null).Terms!.Suits, "Counted after trimming.");
        var (tooLong, tooLongProblems) = HouseProgramRules.Terms(longest + "s", null, null, null, null);
        Assert.IsNull(tooLong);
        Assert.AreEqual("Keep whom it suits to 200 characters or fewer.", tooLongProblems["suits"]);
    }

    [TestMethod]
    public void N9c3ARunsNameAndPlaceGoTogetherFromOneToFiftyTwo()
    {
        Assert.AreEqual("runPosition", Keys(HouseProgramRules.Terms("Anyone", "Strength Base", null, null, null).Problems));
        Assert.AreEqual("runName", Keys(HouseProgramRules.Terms("Anyone", null, 2, null, null).Problems));
        Assert.AreEqual("runName", Keys(HouseProgramRules.Terms("Anyone", "   ", 2, null, null).Problems));

        foreach (var refused in new[] { int.MinValue, -1, 0, 53, int.MaxValue })
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", "Strength Base", refused, null, null);
            Assert.IsNull(terms, $"{refused}");
            Assert.AreEqual("runPosition", Keys(problems), $"{refused}");
        }

        foreach (var kept in new[] { 1, 2, 51, 52 })
        {
            Assert.AreEqual(kept, HouseProgramRules.Terms("Anyone", "Strength Base", kept, null, null).Terms!.RunPosition);
        }
    }

    [TestMethod]
    public void N9c3ARunsNameIsOneLineOfAtMostEightyCharactersOnceSingleSpaced()
    {
        foreach (var twoLines in new[] { "Strength\nBase", "Strength\tBase", $"Strength{(char)0x2028}Base" })
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", twoLines, 1, null, null);
            Assert.IsNull(terms, twoLines);
            Assert.AreEqual("runName", Keys(problems), twoLines);
            Assert.AreEqual("Keep the run's name to one line.", problems["runName"]);
        }

        var longest = new string('r', 80);
        Assert.AreEqual(longest, HouseProgramRules.Terms("Anyone", longest, 1, null, null).Terms!.RunName);
        var (tooLong, tooLongProblems) = HouseProgramRules.Terms("Anyone", longest + "r", 1, null, null);
        Assert.IsNull(tooLong);
        Assert.AreEqual("Keep the run's name to 80 characters or fewer.", tooLongProblems["runName"]);

        // 84 characters as typed, 80 once its spaces are collapsed.
        var spaced = new string('a', 40) + "     " + new string('b', 39);
        var (collapsed, _) = HouseProgramRules.Terms("Anyone", spaced, 1, null, null);
        Assert.AreEqual(new string('a', 40) + " " + new string('b', 39), collapsed!.RunName);

        // Both of a run's problems at once.
        Assert.AreEqual("runName,runPosition", Keys(HouseProgramRules.Terms("Anyone", longest + "r", null, null, null).Problems));
    }

    [TestMethod]
    public void N9c3TheIncrementIsAboveZeroAtMostFiftyWithTwoDecimalsAtMost()
    {
        foreach (var kept in new[] { 0.01m, 0.5m, 1.25m, 1.250m, 2.5m, 5m, 49.99m, 50m, 50.00m })
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", null, null, kept, null);
            Assert.IsEmpty(problems, $"{kept}");
            Assert.AreEqual(kept, terms!.LoadIncrement);
        }

        foreach (var refused in new[] { -2.5m, -0.01m, 0m, 0.001m, 1.255m, 50.01m, 50.001m, 100m })
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", null, null, refused, null);
            Assert.IsNull(terms, $"{refused}");
            Assert.AreEqual("loadIncrement", Keys(problems), $"{refused}");
        }
    }

    [TestMethod]
    public void N9c3TheRoundingIsNearestDownOrUpAndEveryProblemIsAnsweredAtOnce()
    {
        foreach (var refused in new[] { (TrainingLoadRoundingMode)0, (TrainingLoadRoundingMode)4, (TrainingLoadRoundingMode)(-1) })
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", null, null, null, refused);
            Assert.IsNull(terms);
            Assert.AreEqual("loadRoundingMode", Keys(problems), $"{refused}");
        }

        var (none, all) = HouseProgramRules.Terms(null, null, 3, 0m, (TrainingLoadRoundingMode)9);
        Assert.IsNull(none);
        Assert.AreEqual("loadIncrement,loadRoundingMode,runName,suits", Keys(all));
    }

    // ---------- a listing's facts (trainee plan CX19a) ----------

    [TestMethod]
    public void CX19aAListingWithNoFactsKeepsNoneAndEveryFactIsKeptAsTyped()
    {
        var (none, noProblems) = HouseProgramRules.Terms("Anyone", null, null, null, null);
        Assert.IsEmpty(noProblems);
        Assert.AreEqual(
            ((string?)null, (int?)null, (HouseProgramLevel?)null, (HouseProgramPlace?)null, false, (int?)null),
            (none!.Promise, none.MinutesPerSession, none.Level, none.Place, none.StartsHere, none.ShelfOrder));

        var (all, problems) = HouseProgramRules.Terms(
            "Anyone",
            null,
            null,
            null,
            null,
            "  Your first 3 weeks in a gym, two days a week.  ",
            35,
            HouseProgramLevel.NewToTheGym,
            HouseProgramPlace.Gym,
            true,
            1);
        Assert.IsEmpty(problems, string.Join("; ", problems.Values));
        Assert.AreEqual(
            new HouseProgramTerms(
                "Anyone",
                null,
                null,
                null,
                2.5m,
                TrainingLoadRoundingMode.Nearest,
                "Your first 3 weeks in a gym, two days a week.",
                35,
                HouseProgramLevel.NewToTheGym,
                HouseProgramPlace.Gym,
                true,
                1),
            all);

        // A promise of spaces alone is none; a run's first block takes an order; a barbell program at home is kept.
        var (blank, _) = HouseProgramRules.Terms("Anyone", "Base", 1, null, null, " \t ", null, HouseProgramLevel.UsedABarbell, HouseProgramPlace.Home, false, 2);
        Assert.AreEqual(
            ((string?)null, (int?)2, (HouseProgramLevel?)HouseProgramLevel.UsedABarbell, (HouseProgramPlace?)HouseProgramPlace.Home, (int?)1),
            (blank!.Promise, blank.ShelfOrder, blank.Level, blank.Place, blank.RunPosition));
    }

    [TestMethod]
    public void CX19aThePromiseIsOneLineOfAtMostOneHundredTwentyCharactersOnceTrimmed()
    {
        var longest = new string('p', 120);
        Assert.AreEqual(longest, Facts(promise: "  " + longest + "  ").Terms!.Promise);
        Assert.AreEqual(
            ("promise", "Keep the promise to 120 characters or fewer."),
            Only(Facts(promise: longest + "p").Problems));
        foreach (var twoLines in new[] { "Line one\nLine two", "Tab\there", $"Line one{(char)0x2028}Line two", $"Line one{(char)0x2029}Line two" })
        {
            Assert.AreEqual(("promise", "Keep the promise to one line."), Only(Facts(promise: twoLines).Problems), twoLines);
        }
    }

    [TestMethod]
    public void CX19aASessionsMinutesAreFromTenToOneHundredEighty()
    {
        foreach (var kept in new[] { 10, 11, 50, 179, 180 })
        {
            Assert.AreEqual(kept, Facts(minutes: kept).Terms!.MinutesPerSession);
        }

        foreach (var refused in new[] { int.MinValue, -1, 0, 9, 181, int.MaxValue })
        {
            Assert.AreEqual(
                ("minutesPerSession", "A session's minutes are a whole number from 10 to 180."),
                Only(Facts(minutes: refused).Problems),
                $"{refused}");
        }
    }

    [TestMethod]
    public void CX19aALevelAndAPlaceAreTheTwoNamedOrNoneAndAnUnknownOneIsRefused()
    {
        Assert.AreEqual(
            "NewToTheGym UsedABarbell",
            string.Join(" ", Enum.GetNames<HouseProgramLevel>()),
            "The database check names the same two.");
        Assert.AreEqual("Gym Home", string.Join(" ", Enum.GetNames<HouseProgramPlace>()));
        foreach (var level in Enum.GetValues<HouseProgramLevel>())
        {
            Assert.AreEqual(level, Facts(level: level).Terms!.Level);
        }

        foreach (var place in Enum.GetValues<HouseProgramPlace>())
        {
            Assert.AreEqual(place, Facts(place: place).Terms!.Place);
        }

        foreach (var unknown in new[] { 0, 3, -1 })
        {
            Assert.AreEqual(
                ("level", "Say whether it is for people new to the gym or for people who've used a barbell."),
                Only(Facts(level: (HouseProgramLevel)unknown).Problems));
            Assert.AreEqual(("place", "Say whether it is done at a gym or at home."), Only(Facts(place: (HouseProgramPlace)unknown).Problems));
        }
    }

    [TestMethod]
    public void CX19aStartHereIsForANewcomersProgramWithAPlaceThatStandsOutsideRuns()
    {
        foreach (var place in Enum.GetValues<HouseProgramPlace>())
        {
            var (terms, problems) = HouseProgramRules.Terms("Anyone", null, null, null, null, null, null, HouseProgramLevel.NewToTheGym, place, true);
            Assert.IsEmpty(problems);
            Assert.AreEqual((true, (HouseProgramPlace?)place), (terms!.StartsHere, terms.Place));
        }

        const string level = "A program to start here is for people new to the gym. Set its level first.";
        Assert.AreEqual(("startsHere", level), Only(Facts(place: HouseProgramPlace.Gym, startsHere: true).Problems), "No level.");
        Assert.AreEqual(
            ("startsHere", level),
            Only(Facts(level: HouseProgramLevel.UsedABarbell, place: HouseProgramPlace.Gym, startsHere: true).Problems),
            "For people who've used a barbell.");
        Assert.AreEqual(
            ("startsHere", "Say whether it is done at a gym or at home."),
            Only(Facts(level: HouseProgramLevel.NewToTheGym, startsHere: true).Problems),
            "No place.");

        // Block 1 of a run marked Start here, or a run named on a program marked Start here: one terms, one refusal.
        const string alone = "A program to start here stands on its own. Take it out of its run first.";
        foreach (var position in new[] { 1, 2 })
        {
            var (terms, problems) = HouseProgramRules.Terms(
                "Anyone", "Starter Run", position, null, null, null, null, HouseProgramLevel.NewToTheGym, HouseProgramPlace.Gym, true);
            Assert.IsNull(terms);
            Assert.AreEqual(("startsHere", alone), Only(problems), $"Block {position}.");
        }

        // The level is said first, then the place, then the run.
        var (_, first) = HouseProgramRules.Terms("Anyone", "Starter Run", 1, null, null, null, null, null, null, true);
        Assert.AreEqual(("startsHere", level), Only(first));

        // Unmarked, a newcomer's program may sit in a run with no place.
        var (inRun, inRunProblems) = HouseProgramRules.Terms("Anyone", "Starter Run", 1, null, null, null, null, HouseProgramLevel.NewToTheGym);
        Assert.IsEmpty(inRunProblems);
        Assert.IsFalse(inRun!.StartsHere);
    }

    [TestMethod]
    public void CX19aTheOrderIsFromOneToNinetyNineAndNeverOnARunsLaterBlock()
    {
        foreach (var kept in new[] { 1, 2, 98, 99 })
        {
            Assert.AreEqual(kept, Facts(order: kept).Terms!.ShelfOrder);
            Assert.AreEqual(kept, HouseProgramRules.Terms("Anyone", "Base", 1, null, null, shelfOrder: kept).Terms!.ShelfOrder, "A run's first block.");
        }

        foreach (var refused in new[] { int.MinValue, -1, 0, 100, int.MaxValue })
        {
            Assert.AreEqual(("shelfOrder", "The order is a whole number from 1 to 99."), Only(Facts(order: refused).Problems), $"{refused}");
        }

        foreach (var later in new[] { 2, 3, 52 })
        {
            Assert.AreEqual(
                ("shelfOrder", "A run's later block follows its first block, so it takes no order of its own."),
                Only(HouseProgramRules.Terms("Anyone", "Base", later, null, null, shelfOrder: 1).Problems),
                $"Block {later}.");
        }

        // Every problem at once, each under its field.
        var (none, all) = HouseProgramRules.Terms(
            null, "Base", 2, null, null, new string('p', 121), 9, (HouseProgramLevel)7, (HouseProgramPlace)7, true, 1);
        Assert.IsNull(none);
        Assert.AreEqual("level,minutesPerSession,place,promise,shelfOrder,startsHere,suits", Keys(all));
    }

    [TestMethod]
    public void CX19aAChangeReplacesEveryFactAndWithdrawingKeepsThem()
    {
        var listing = HouseProgramListing.Offer(
            HouseId,
            TemplateId,
            HouseProgramRules.Terms("Anyone", null, null, null, null, "Two days a week.", 35, HouseProgramLevel.NewToTheGym, HouseProgramPlace.Home, true, 3).Terms!);
        Assert.AreEqual(
            ((string?)"Two days a week.", (int?)35, (HouseProgramLevel?)HouseProgramLevel.NewToTheGym, (HouseProgramPlace?)HouseProgramPlace.Home, true, (int?)3),
            (listing.Promise, listing.MinutesPerSession, listing.Level, listing.Place, listing.StartsHere, listing.ShelfOrder));

        listing.Withdraw();
        Assert.AreEqual((false, true, (int?)3), (listing.IsOffered, listing.StartsHere, listing.ShelfOrder), "Withdrawing keeps the facts.");

        listing.Change(Terms("Anyone", null, null, null, null));
        Assert.AreEqual(
            ((string?)null, (int?)null, (HouseProgramLevel?)null, (HouseProgramPlace?)null, false, (int?)null, true),
            (listing.Promise, listing.MinutesPerSession, listing.Level, listing.Place, listing.StartsHere, listing.ShelfOrder, listing.IsOffered),
            "A change with no facts clears them and offers it again.");
    }

    // ---------- what trainees read about a program (trainee plan CX20a3) ----------

    [TestMethod]
    public void CX20a3AboutIsTrimmedKeepsItsLineBreaksInOneFormAndSpacesAloneAreNone()
    {
        Assert.AreEqual("Three days a week.", About("  Three days a week.  ").Terms!.About);
        Assert.AreEqual(
            "Line one\nLine two\nLine three\nLine four",
            About("Line one\r\nLine two\rLine three\nLine four").Terms!.About,
            "Every line ending is kept as one line break.");
        Assert.AreEqual(
            "Two lines\n\nwith a blank line between.",
            About("\r\n  Two lines\r\n\r\nwith a blank line between.\r\n").Terms!.About,
            "Trimmed of the line breaks around it too.");
        foreach (var none in new[] { null, string.Empty, "   ", " \r\n \n ", "\t" })
        {
            var (terms, problems) = About(none);
            Assert.IsEmpty(problems, $"'{none}'");
            Assert.IsNull(terms!.About, $"'{none}'");
        }

        Assert.IsNull(HouseProgramRules.Terms("Anyone", null, null, null, null).Terms!.About, "None when left out.");
    }

    [TestMethod]
    public void CX20a3AboutIsAtMostSixHundredCharactersOfPlainText()
    {
        var longest = new string('a', 600);
        Assert.AreEqual(longest, About("  " + longest + "  ").Terms!.About, "Counted after trimming.");
        Assert.AreEqual(
            ("about", "Keep what trainees read about it to 600 characters or fewer."),
            Only(About(longest + "a").Problems));

        // A line ending counts as one character, however it was sent.
        var twoParts = new string('a', 299) + "\r\n" + new string('b', 300);
        Assert.AreEqual(600, About(twoParts).Terms!.About!.Length);

        foreach (var control in new[] { '\t', '\u0007', '\u0085', (char)0x2028, (char)0x2029, '\u001b' })
        {
            Assert.AreEqual(
                ("about", "Use plain text for what trainees read about it."),
                Only(About($"Week one\nthen{control}week two").Problems),
                $"U+{(int)control:X4}");
        }
    }

    [TestMethod]
    public void CX20a3AListingKeepsItsAboutAndAChangeWithoutOneClearsIt()
    {
        var listing = HouseProgramListing.Offer(HouseId, TemplateId, About("Three days a week.\nNo max needed.").Terms!);
        Assert.AreEqual("Three days a week.\nNo max needed.", listing.About);

        listing.Withdraw();
        Assert.AreEqual("Three days a week.\nNo max needed.", listing.About, "Withdrawing keeps it.");

        listing.Change(Terms("Anyone", null, null, null, null));
        Assert.AreEqual(((string?)null, true), (listing.About, listing.IsOffered), "A change with none clears it.");
    }

    [TestMethod]
    public void CX20a3ATraineeStartsThreeProgramsAHouseDayAtMost()
    {
        Assert.AreEqual((3, 600), (HouseProgramRules.MaximumStartsPerDay, HouseProgramRules.AboutMaximumLength));
        Assert.AreEqual(
            "0:True 1:True 2:True 3:False 4:False",
            string.Join(' ', Enumerable.Range(0, 5).Select(count => $"{count}:{HouseProgramRules.StartsLeftToday(count)}")));
    }

    // ---------- the shelf's order (trainee plan CX19a) ----------

    [TestMethod]
    public void CX19aTheShelfPutsStartHereFirstAGymsBeforeHomesThenTheOrderThenCX16asRule()
    {
        var homeStarter = Shelf(1, "Home Starter", startsHere: true, place: HouseProgramPlace.Home);
        var gymStarter = Shelf(2, "Gym Starter", startsHere: true, place: HouseProgramPlace.Gym, order: 5);
        var orderTwo = Shelf(3, "Ordered Two", order: 2, needsMax: true);
        var orderOneB = Shelf(4, "Ordered One B", order: 1);
        var orderOneA = Shelf(5, "ordered one a", order: 1);
        var heavy = Shelf(6, "Heavy", needsMax: true);
        var light = Shelf(7, "Light");
        var lightTwin = Shelf(8, "Light");
        var baseOne = Shelf(9, "Base One", run: ("Base", 1), needsMax: true);
        var baseTwo = Shelf(10, "Base Two", run: ("Base", 2));
        var peakOne = Shelf(11, "Peak One", run: ("Peak", 1), order: 3);
        var peakTwo = Shelf(12, "Peak Two", run: ("PEAK", 2), needsMax: true);

        var expected = new[]
        {
            gymStarter, homeStarter, // start here, a gym's first, whatever its order
            orderOneA, orderOneB, orderTwo, peakOne, peakTwo, // by order, ties by name; a run whole by its first block's
            light, lightTwin, // no order and no max: no run here, then by name and id
            baseOne, baseTwo, heavy, // no order, a max: runs first, then the programs in no run
        };
        var shuffled = new[] { peakTwo, heavy, baseTwo, lightTwin, homeStarter, orderTwo, baseOne, light, orderOneB, peakOne, gymStarter, orderOneA };
        CollectionAssert.AreEqual(expected, HouseProgramRules.OrderShelf(shuffled).ToArray());
        CollectionAssert.AreEqual(expected, HouseProgramRules.OrderShelf(Enumerable.Reverse(shuffled)).ToArray(), "The same whatever order it is given.");

        Assert.IsEmpty(HouseProgramRules.OrderShelf([]));
        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramRules.OrderShelf(null!));
    }

    [TestMethod]
    public void CX19aWithNoFactsTheShelfKeepsCX16asRuleAndARunFollowsItsFirstBlockOnTheList()
    {
        // CX16a's reference: no max first, a run whole by its first block, runs by name before the programs in no run.
        var baseOne = Shelf(1, "Base One", run: ("Base", 1), needsMax: true);
        var baseTwo = Shelf(2, "Base Two", run: ("Base", 2));
        var peakOne = Shelf(3, "Peak One", run: ("Peak", 1));
        var peakTwo = Shelf(4, "Peak Two", run: ("PEAK", 2), needsMax: true);
        var starter = Shelf(5, "Starter");
        var heavy = Shelf(6, "Heavy", needsMax: true);
        CollectionAssert.AreEqual(
            new[] { peakOne, peakTwo, starter, baseOne, baseTwo, heavy },
            HouseProgramRules.OrderShelf([heavy, starter, peakTwo, baseTwo, peakOne, baseOne]).ToArray());

        // Block 1 not on the list: block 2 leads its run, and the run goes where block 2 goes.
        CollectionAssert.AreEqual(
            new[] { baseTwo, peakOne, peakTwo, starter, heavy },
            HouseProgramRules.OrderShelf([heavy, starter, peakTwo, baseTwo, peakOne]).ToArray());

        // A run's later block follows its first block wherever that stands, here under an order.
        var orderedBase = baseOne with { ShelfOrder = 1 };
        CollectionAssert.AreEqual(
            new[] { orderedBase, baseTwo, peakOne, peakTwo, starter, heavy },
            HouseProgramRules.OrderShelf([heavy, starter, peakTwo, baseTwo, peakOne, orderedBase]).ToArray());

        // A start-here mark the trainee's read does not send (its version needs a max) leaves it with the others.
        var notNow = starter with { StartsHere = false, Place = HouseProgramPlace.Gym };
        var gymStarter = Shelf(7, "Zulu Starter", startsHere: true, place: HouseProgramPlace.Gym);
        CollectionAssert.AreEqual(
            new[] { gymStarter, notNow, heavy },
            HouseProgramRules.OrderShelf([heavy, notNow, gymStarter]).ToArray());
    }

    // ---------- runs ----------

    [TestMethod]
    public void N9c3ARunIsMatchedByItsNameTrimmedSingleSpacedAndLowerCase()
    {
        Assert.IsNull(HouseProgramRules.RunKeyOf(null));
        Assert.IsNull(HouseProgramRules.RunKeyOf(string.Empty));
        Assert.IsNull(HouseProgramRules.RunKeyOf("    "));
        foreach (var typed in new[] { "Strength Base", "strength base", "STRENGTH BASE", "  Strength    Base ", "sTrEnGtH  bAsE" })
        {
            Assert.AreEqual("strength base", HouseProgramRules.RunKeyOf(typed), typed);
        }

        Assert.AreEqual("été fort", HouseProgramRules.RunKeyOf(" ÉTÉ  Fort "));
        Assert.AreNotEqual(HouseProgramRules.RunKeyOf("Strength Base"), HouseProgramRules.RunKeyOf("StrengthBase"));
    }

    // ---------- a program's unit and its lifts that need a max ----------

    [TestMethod]
    public void N9c3AProgramsUnitIsItsLoadedSetsUnitKilogramsWithNoneAndMixedWhenTheyDiffer()
    {
        Assert.AreEqual(new HouseProgramUnit(false, TrainingLoadUnit.Kilogram), HouseProgramRules.UnitOf([]));

        // "No prescribed load" sets never count, whatever unit they carry.
        Assert.AreEqual(
            new HouseProgramUnit(false, TrainingLoadUnit.Kilogram),
            HouseProgramRules.UnitOf([(TrainingLoadStrategy.None, null), (TrainingLoadStrategy.None, TrainingLoadUnit.Pound)]));
        Assert.AreEqual(
            new HouseProgramUnit(false, TrainingLoadUnit.Pound),
            HouseProgramRules.UnitOf(
            [
                (TrainingLoadStrategy.Direct, TrainingLoadUnit.Pound),
                (TrainingLoadStrategy.PercentageWorkingMax, TrainingLoadUnit.Pound),
                (TrainingLoadStrategy.None, TrainingLoadUnit.Kilogram),
                (TrainingLoadStrategy.LastTimeStep, null),
            ]));
        Assert.AreEqual(
            new HouseProgramUnit(false, TrainingLoadUnit.Kilogram),
            HouseProgramRules.UnitOf([(TrainingLoadStrategy.RpeChart, TrainingLoadUnit.Kilogram), (TrainingLoadStrategy.Direct, TrainingLoadUnit.Kilogram)]));

        var mixed = HouseProgramRules.UnitOf(
        [
            (TrainingLoadStrategy.Direct, TrainingLoadUnit.Kilogram),
            (TrainingLoadStrategy.RpeBasedEpley, TrainingLoadUnit.Pound),
        ]);
        Assert.IsTrue(mixed.IsMixed);
        Assert.IsTrue(HouseProgramRules.UnitOf([(TrainingLoadStrategy.LastTimeStep, TrainingLoadUnit.Pound), (TrainingLoadStrategy.Direct, TrainingLoadUnit.Kilogram)]).IsMixed);

        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramRules.UnitOf(null!));
    }

    [TestMethod]
    public void N9c3OnlyASetWorkedOutFromAMaxNeedsOne()
    {
        var needing = Enum.GetValues<TrainingLoadStrategy>().Where(HouseProgramRules.NeedsMax).ToArray();
        CollectionAssert.AreEquivalent(
            new[] { TrainingLoadStrategy.PercentageWorkingMax, TrainingLoadStrategy.RpeBasedEpley, TrainingLoadStrategy.RpeChart },
            needing);
        Assert.IsFalse(HouseProgramRules.NeedsMax(TrainingLoadStrategy.None));
        Assert.IsFalse(HouseProgramRules.NeedsMax(TrainingLoadStrategy.Direct));
        Assert.IsFalse(HouseProgramRules.NeedsMax(TrainingLoadStrategy.LastTimeStep));
    }

    // ---------- a block's dates inside a pass ----------

    [TestMethod]
    public void N9c3ABlockRunsWholeWeeksHalfOpenFromItsStart()
    {
        Assert.AreEqual(new DateOnly(2026, 12, 12), HouseProgramRules.EndExclusive(Today, 4));
        Assert.AreEqual(new DateOnly(2026, 11, 21), HouseProgramRules.EndExclusive(Today, 1));
        Assert.AreEqual(new DateOnly(2028, 1, 31), HouseProgramRules.EndExclusive(new DateOnly(2027, 12, 20), 6));
        Assert.AreEqual(new DateOnly(2028, 2, 29), HouseProgramRules.EndExclusive(new DateOnly(2028, 2, 1), 4));

        // A program of no weeks is still a week long.
        Assert.AreEqual(Today.AddDays(7), HouseProgramRules.EndExclusive(Today, 0));
        Assert.AreEqual(Today.AddDays(7), HouseProgramRules.EndExclusive(Today, -3));

        Assert.AreEqual(new DateOnly(2026, 11, 16), HouseProgramRules.LastStartDay(new DateOnly(2026, 12, 14), 4));
        Assert.AreEqual(new DateOnly(2028, 2, 23), HouseProgramRules.LastStartDay(new DateOnly(2028, 3, 1), 1));
        Assert.AreEqual(new DateOnly(2026, 12, 7), HouseProgramRules.LastStartDay(new DateOnly(2026, 12, 14), 0));
    }

    [TestMethod]
    public void N9c3ABlockFitsWhenItEndsOnThePassesEndAndNotADayLater()
    {
        // A pass of 30 days: Saturday 14 November to Sunday 13 December 2026, its end exclusive Monday 14 December.
        var passStart = Today;
        var passEnd = new DateOnly(2026, 12, 14);

        Assert.IsTrue(HouseProgramRules.Fits(passStart, 4, passStart, passEnd), "From the pass's first day.");
        var last = HouseProgramRules.LastStartDay(passEnd, 4);
        Assert.AreEqual(new DateOnly(2026, 11, 16), last);
        Assert.AreEqual(passEnd, HouseProgramRules.EndExclusive(last, 4));
        Assert.IsTrue(HouseProgramRules.Fits(last, 4, passStart, passEnd), "Its end exclusive is the pass's: it fits.");
        Assert.IsFalse(HouseProgramRules.Fits(last.AddDays(1), 4, passStart, passEnd), "A day later it would outrun the pass.");
        Assert.IsFalse(HouseProgramRules.Fits(passStart.AddDays(-1), 4, passStart, passEnd), "Never before the pass starts.");

        for (var weeks = 1; weeks <= 4; weeks++)
        {
            var lastDay = HouseProgramRules.LastStartDay(passEnd, weeks);
            Assert.IsTrue(HouseProgramRules.Fits(lastDay, weeks, passStart, passEnd), $"{weeks} weeks");
            Assert.IsFalse(HouseProgramRules.Fits(lastDay.AddDays(1), weeks, passStart, passEnd), $"{weeks} weeks");
        }

        // A block longer than the pass never fits: its last start day is before the pass begins.
        Assert.AreEqual(new DateOnly(2026, 11, 9), HouseProgramRules.LastStartDay(passEnd, 5));
        Assert.IsTrue(HouseProgramRules.LastStartDay(passEnd, 5) < passStart);
        Assert.IsFalse(HouseProgramRules.Fits(passStart, 5, passStart, passEnd));
        Assert.IsFalse(HouseProgramRules.Fits(HouseProgramRules.LastStartDay(passEnd, 5), 5, passStart, passEnd));
        Assert.IsFalse(HouseProgramRules.Fits(passStart, 52, passStart, passEnd));
    }

    // ---------- the days a plan leaves to start a block (SUB-022, trainee plan CX20a1) ----------

    [TestMethod]
    public void CX20a1TheDaysAPlanLeavesToStartABlockAreItsDaysLessTheBlocksPlusOneAndSevenOrFewerAreTight()
    {
        // D2's week to spare: a plan a week longer than its block leaves eight days, one more than few.
        Assert.IsTrue(HouseProgramRules.StartsTight(7));
        Assert.IsFalse(HouseProgramRules.StartsTight(HouseProgramRules.StartDays(28 + 7, 4)));

        // The fixed reference cases: a plan's days and a block's weeks, the days it can start on, and whether that is few.
        foreach (var (passDays, weeks, startDays, tight) in new[]
                 {
                     (28, 4, 1, true),
                     (34, 4, 7, true),
                     (35, 4, 8, false),
                     (21, 4, 0, true),
                     (7, 1, 1, true),
                     (14, 1, 8, false),
                 })
        {
            Assert.AreEqual(
                (startDays, tight),
                (HouseProgramRules.StartDays(passDays, weeks), HouseProgramRules.StartsTight(HouseProgramRules.StartDays(passDays, weeks))),
                $"{passDays} days, {weeks} weeks");
        }

        // A block longer than the plan reads 0, never below; a block of no weeks counts as one, as LastStartDay reads it.
        Assert.AreEqual(0, HouseProgramRules.StartDays(28, 52));
        Assert.AreEqual(0, HouseProgramRules.StartDays(0, 1));
        Assert.AreEqual(8, HouseProgramRules.StartDays(14, 0));
        Assert.AreEqual(8, HouseProgramRules.StartDays(14, -3));
        Assert.IsTrue(HouseProgramRules.StartsTight(0));
        Assert.IsFalse(HouseProgramRules.StartsTight(HouseProgramRules.ComfortableStartDays + 1));

        // They are the days from a plan's first day to its last day to start, both counted: a 30-day plan and a 4-week
        // block leave three, the plan's first day to LastStartDay.
        var passStart = Today;
        var passEnd = passStart.AddDays(30);
        Assert.AreEqual(3, HouseProgramRules.StartDays(30, 4));
        Assert.AreEqual(passStart.AddDays(2), HouseProgramRules.LastStartDay(passEnd, 4));
        for (var weeks = 1; weeks <= 5; weeks++)
        {
            var days = HouseProgramRules.StartDays(30, weeks);
            Assert.AreEqual(days, Math.Max(0, HouseProgramRules.LastStartDay(passEnd, weeks).DayNumber - passStart.DayNumber + 1), $"{weeks} weeks");
        }
    }

    // ---------- when a run's block opens ----------

    [TestMethod]
    public void N9c3ABlockWithNoRunOrTheFirstOfARunAlwaysOpens()
    {
        var opened = new HouseProgramBlockOpening(true, false, null);
        Assert.AreEqual(opened, HouseProgramRules.Opening(null, [], Today));
        Assert.AreEqual(opened, HouseProgramRules.Opening(1, [], Today));
        Assert.AreEqual(opened, HouseProgramRules.Opening(1, [Block(1, Today.AddDays(20)), Block(2, Today.AddDays(40))], Today));
        Assert.AreEqual(opened, HouseProgramRules.Opening(null, [Block(1, Today.AddDays(20))], Today));

        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramRules.Opening(2, null!, Today));
    }

    [TestMethod]
    public void N9c3ALaterBlockOpensOnTheDayTheBlockBeforeHasEnded()
    {
        // Never started first.
        Assert.AreEqual(new HouseProgramBlockOpening(false, false, null), HouseProgramRules.Opening(2, [], Today));

        // Started and still running: it opens on the block before's end exclusive.
        var running = new DateOnly(2026, 12, 12);
        Assert.AreEqual(new HouseProgramBlockOpening(false, true, running), HouseProgramRules.Opening(2, [Block(1, running)], Today));

        // Its last day is today: still running.
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, true, Today.AddDays(1)),
            HouseProgramRules.Opening(2, [Block(1, Today.AddDays(1))], Today));

        // Its last day was yesterday: open from today, done or not.
        Assert.AreEqual(new HouseProgramBlockOpening(true, true, Today), HouseProgramRules.Opening(2, [Block(1, Today)], Today));
        var longAgo = new DateOnly(2026, 10, 1);
        Assert.AreEqual(new HouseProgramBlockOpening(true, true, longAgo), HouseProgramRules.Opening(2, [Block(1, longAgo)], Today));
        Assert.AreEqual(new HouseProgramBlockOpening(true, true, longAgo), HouseProgramRules.Opening(52, [Block(51, longAgo)], Today));
    }

    [TestMethod]
    public void CX20a1ACancelledBlockDoesNotCountAndTheNewestStartOfTheBlockBeforeDecides()
    {
        var longAgo = new DateOnly(2026, 10, 1);
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, false, null),
            HouseProgramRules.Opening(2, [Block(1, longAgo, cancelled: true)], Today));
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 12)),
            HouseProgramRules.Opening(2, [Block(1, longAgo, cancelled: true), Block(1, new DateOnly(2026, 12, 12))], Today));

        // Block 1 run to its end in October and started again on 14 November: the new run holds block 2 until it ends,
        // whichever order the starts come in (1.1; under 1.0 the earliest end opened it at once).
        var first = Block(1, new DateOnly(2026, 11, 1), startDate: new DateOnly(2026, 10, 4));
        var again = Block(1, new DateOnly(2026, 12, 12), startDate: Today);
        Assert.AreEqual(new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 12)), HouseProgramRules.Opening(2, [first, again], Today));
        Assert.AreEqual(new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 12)), HouseProgramRules.Opening(2, [again, first], Today));
        Assert.AreEqual(
            new HouseProgramBlockOpening(true, true, new DateOnly(2026, 12, 12)),
            HouseProgramRules.Opening(2, [first, again], new DateOnly(2026, 12, 12)),
            "Open on the new run's end.");

        // T24b2's journey: block 1's plan cancelled on 1 November counts it ended that day; started again under the next
        // plan on 5 November, the new run decides.
        var cut = Block(1, new DateOnly(2026, 11, 1), startDate: new DateOnly(2026, 10, 20));
        var restarted = Block(1, new DateOnly(2026, 12, 3), startDate: new DateOnly(2026, 11, 5));
        Assert.AreEqual(new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 3)), HouseProgramRules.Opening(2, [cut, restarted], Today));

        // The newest start cancelled leaves the one before it to decide.
        Assert.AreEqual(
            new HouseProgramBlockOpening(true, true, new DateOnly(2026, 11, 1)),
            HouseProgramRules.Opening(2, [first, Block(1, new DateOnly(2026, 12, 12), cancelled: true, startDate: Today)], Today));

        // Two starts on one day: the later end decides (a plan cancelled the day its block started, then the block again).
        var sameDay = new DateOnly(2026, 11, 10);
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 8)),
            HouseProgramRules.Opening(2, [Block(1, sameDay, startDate: sameDay), Block(1, new DateOnly(2026, 12, 8), startDate: sameDay)], Today));
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, true, new DateOnly(2026, 12, 8)),
            HouseProgramRules.Opening(2, [Block(1, new DateOnly(2026, 12, 8), startDate: sameDay), Block(1, sameDay, startDate: sameDay)], Today));
    }

    [TestMethod]
    public void N9c3OnlyTheBlockJustBeforeOpensALaterOne()
    {
        var longAgo = new DateOnly(2026, 10, 1);
        Assert.AreEqual(new HouseProgramBlockOpening(false, false, null), HouseProgramRules.Opening(3, [Block(1, longAgo)], Today));
        Assert.AreEqual(
            new HouseProgramBlockOpening(false, false, null),
            HouseProgramRules.Opening(2, [Block(2, longAgo), Block(3, longAgo)], Today));
        Assert.AreEqual(
            new HouseProgramBlockOpening(true, true, longAgo),
            HouseProgramRules.Opening(3, [Block(1, longAgo), Block(2, longAgo)], Today));
    }

    // ---------- the program week a session may be started early in ----------

    [TestMethod]
    public void N9c3ASessionOfTheCurrentProgramWeekCountsFromTheProgramsStartNotTheCalendar()
    {
        var start = new DateOnly(2026, 11, 12);
        Assert.AreEqual(DayOfWeek.Thursday, start.DayOfWeek);
        var cases = new (DateOnly Session, DateOnly Today, bool Expected, string Why)[]
        {
            (new(2026, 11, 12), new(2026, 11, 12), true, "the first day itself"),
            (new(2026, 11, 18), new(2026, 11, 12), true, "week 1's last day from its first"),
            (new(2026, 11, 16), new(2026, 11, 14), true, "a later day of week 1"),
            (new(2026, 11, 16), new(2026, 11, 15), true, "Sunday to Monday: a calendar week apart, one program week"),
            (new(2026, 11, 13), new(2026, 11, 16), true, "an earlier day of the same week"),
            (new(2026, 11, 19), new(2026, 11, 18), false, "next week's first day from week 1's last"),
            (new(2026, 11, 19), new(2026, 11, 14), false, "next week"),
            (new(2026, 11, 25), new(2026, 11, 19), true, "week 2's last day from its first"),
            (new(2026, 11, 26), new(2026, 11, 25), false, "week 3 from week 2"),
            (new(2026, 11, 18), new(2026, 11, 19), false, "last week's day"),
            (new(2026, 11, 12), new(2026, 11, 11), false, "before the program starts"),
            (new(2026, 11, 13), new(2026, 11, 11), false, "before the program starts, a day of its first week"),
            (new(2026, 11, 9), new(2026, 11, 12), false, "a day before the program's start"),
        };
        foreach (var (session, today, expected, why) in cases)
        {
            Assert.AreEqual(expected, HouseProgramRules.InCurrentWeek(start, session, today), why);
        }
    }

    // ---------- which max a lift starts from ----------

    [TestMethod]
    public void N9c3ARecordedTrainingMaxBeatsATestedOneWhateverItsDate()
    {
        var trainingMax = Candidate(1, 100m, new DateOnly(2026, 11, 1), trainingMax: true);
        var olderTested = Candidate(2, 120m, new DateOnly(2026, 10, 20), trainingMax: false);
        var newerTested = Candidate(3, 125m, new DateOnly(2026, 11, 10), trainingMax: false);

        Assert.AreEqual(Typed(trainingMax), HouseProgramRules.PickMax([olderTested, trainingMax], null));
        Assert.AreEqual(Typed(trainingMax), HouseProgramRules.PickMax([newerTested, trainingMax, olderTested], null));

        // The newest training max of several: by its date, then by when it was recorded.
        var newerTraining = Candidate(4, 105m, new DateOnly(2026, 11, 5), trainingMax: true, hour: 9);
        var sameDayLater = Candidate(5, 107.5m, new DateOnly(2026, 11, 5), trainingMax: true, hour: 10);
        Assert.AreEqual(Typed(newerTraining), HouseProgramRules.PickMax([trainingMax, newerTraining], null));
        Assert.AreEqual(Typed(sameDayLater), HouseProgramRules.PickMax([sameDayLater, trainingMax, newerTraining], null));
    }

    [TestMethod]
    public void N9c3WithNoTrainingMaxTheNewestOfAnyKindIsTaken()
    {
        var older = Candidate(1, 120m, new DateOnly(2026, 10, 20), trainingMax: false);
        var newer = Candidate(2, 125m, new DateOnly(2026, 11, 8), trainingMax: false);
        Assert.AreEqual(Typed(newer), HouseProgramRules.PickMax([newer, older], null));
        Assert.AreEqual(Typed(newer), HouseProgramRules.PickMax([older, newer], null));
    }

    [TestMethod]
    public void N9c3TheLastProgramsMaxWinsATieAndWhenNewerAndARecordedOneWinsWhenNewer()
    {
        var recorded = Candidate(1, 105m, new DateOnly(2026, 11, 5), trainingMax: true);

        // The same day: the one recorded later wins, and the carried one an exact tie.
        var carriedLater = Candidate(9, 102.5m, new DateOnly(2026, 11, 5), trainingMax: true, hour: 10);
        Assert.AreEqual(Carried(carriedLater), HouseProgramRules.PickMax([recorded], carriedLater));
        var carriedEarlier = Candidate(9, 102.5m, new DateOnly(2026, 11, 5), trainingMax: true, hour: 8);
        Assert.AreEqual(Typed(recorded), HouseProgramRules.PickMax([recorded], carriedEarlier), "Typed after it the same day.");
        var tie = Candidate(9, 102.5m, new DateOnly(2026, 11, 5), trainingMax: true);
        Assert.AreEqual(Carried(tie), HouseProgramRules.PickMax([recorded], tie), "An exact tie goes to the carried max.");

        var newerCarried = Candidate(9, 110m, new DateOnly(2026, 11, 10), trainingMax: true);
        Assert.AreEqual(Carried(newerCarried), HouseProgramRules.PickMax([recorded], newerCarried));

        var olderCarried = Candidate(9, 95m, new DateOnly(2026, 11, 1), trainingMax: true);
        Assert.AreEqual(Typed(recorded), HouseProgramRules.PickMax([recorded], olderCarried));

        // The recorded side is its training max, even when a tested max of theirs is newer than the carried one.
        var newerTested = Candidate(2, 130m, new DateOnly(2026, 11, 12), trainingMax: false);
        Assert.AreEqual(Carried(newerCarried), HouseProgramRules.PickMax([recorded, newerTested], newerCarried));
        Assert.AreEqual(Typed(newerTested), HouseProgramRules.PickMax([newerTested], newerCarried));
    }

    [TestMethod]
    public void N9c3WithNothingRecordedTheLastProgramsMaxIsTakenAndWithNeitherNone()
    {
        var carried = Candidate(9, 100m, new DateOnly(2026, 10, 1), trainingMax: true);
        Assert.AreEqual(Carried(carried), HouseProgramRules.PickMax([], carried));
        Assert.IsNull(HouseProgramRules.PickMax([], null));

        var recorded = Candidate(1, 100m, new DateOnly(2026, 10, 1), trainingMax: true);
        Assert.AreEqual(Typed(recorded), HouseProgramRules.PickMax([recorded], null));

        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramRules.PickMax(null!, carried));
    }

    // ---------- words ----------

    [TestMethod]
    public void N9c3TheLiftsASentenceNamesAndTheDaysItSays()
    {
        Assert.AreEqual(string.Empty, HouseProgramRules.Names([]));
        Assert.AreEqual("Back Squat", HouseProgramRules.Names(["Back Squat"]));
        Assert.AreEqual("Back Squat and Bench Press", HouseProgramRules.Names(["Back Squat", "Bench Press"]));
        Assert.AreEqual("Back Squat, Bench Press and Deadlift", HouseProgramRules.Names(["Back Squat", "Bench Press", "Deadlift"]));
        Assert.AreEqual(
            "Back Squat, Bench Press, Deadlift and Overhead Press",
            HouseProgramRules.Names(["Back Squat", "Bench Press", "Deadlift", "Overhead Press"]));
        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramRules.Names(null!));

        Assert.AreEqual("Sat 14 Nov 2026", HouseProgramRules.Day(Today));
        Assert.AreEqual("Tue 29 Feb 2028", HouseProgramRules.Day(new DateOnly(2028, 2, 29)));
    }

    [TestMethod]
    public void N9c3TheRuleIsNamedAndVersionedAndItsCodesAreTheContracts()
    {
        Assert.AreEqual(("HouseProgramStart", "1.2"), (HouseProgramRules.Key, HouseProgramRules.Version));
        Assert.AreEqual(
            "house_program_not_offered house_program_needs_pass house_program_changed house_program_unit " +
            "house_program_block_not_open mesocycle_overlap house_program_does_not_fit house_program_needs_maxes " +
            "house_program_run_position_taken program_plan_closed house_program_start_here_taken " +
            "house_program_daily_limit program_workout_open",
            string.Join(
                " ",
                HouseProgramCodes.NotOffered,
                HouseProgramCodes.NeedsPass,
                HouseProgramCodes.Changed,
                HouseProgramCodes.MixedUnits,
                HouseProgramCodes.BlockNotOpen,
                HouseProgramCodes.Overlap,
                HouseProgramCodes.DoesNotFit,
                HouseProgramCodes.NeedsMaxes,
                HouseProgramCodes.PositionTaken,
                HouseProgramCodes.PlanClosed,
                HouseProgramCodes.StartHereTaken,
                HouseProgramCodes.DailyLimit,
                HouseProgramCodes.WorkoutOpen));
    }

    // ---------- the listing ----------

    [TestMethod]
    public void N9c3AListingIsOfferedWithItsTermsWithdrawnAndOfferedAgainByAChange()
    {
        var first = Terms("Lifters new to a barbell.", "Strength Base", 1, 2.5m, TrainingLoadRoundingMode.Nearest);
        var listing = HouseProgramListing.Offer(HouseId, TemplateId, first);
        Assert.AreNotEqual(Guid.Empty, listing.Id);
        Assert.AreEqual(
            (HouseId, TemplateId, "Lifters new to a barbell.", "Strength Base", "strength base", (int?)1, 2.5m, TrainingLoadRoundingMode.Nearest, true),
            (listing.TenantId, listing.TemplateId, listing.Suits, listing.RunName, listing.RunKey, listing.RunPosition,
                listing.LoadIncrement, listing.LoadRoundingMode, listing.IsOffered));

        listing.Withdraw();
        Assert.IsFalse(listing.IsOffered);
        Assert.AreEqual(("Strength Base", (int?)1), (listing.RunName, listing.RunPosition), "Withdrawing keeps its terms.");
        listing.Withdraw();
        Assert.IsFalse(listing.IsOffered);

        var id = listing.Id;
        listing.Change(Terms("Lifters past their first year.", "  Strength  Peak ", 2, 1.25m, TrainingLoadRoundingMode.Down));
        Assert.AreEqual(
            (id, TemplateId, "Lifters past their first year.", "Strength Peak", "strength peak", (int?)2, 1.25m, TrainingLoadRoundingMode.Down, true),
            (listing.Id, listing.TemplateId, listing.Suits, listing.RunName, listing.RunKey, listing.RunPosition,
                listing.LoadIncrement, listing.LoadRoundingMode, listing.IsOffered),
            "A change offers it again.");

        listing.Change(Terms("Anyone", null, null, null, null));
        Assert.AreEqual(((string?)null, (string?)null, (int?)null, true), (listing.RunName, listing.RunKey, listing.RunPosition, listing.IsOffered));

        Assert.ThrowsExactly<ArgumentNullException>(() => listing.Change(null!));
        Assert.ThrowsExactly<ArgumentException>(() => HouseProgramListing.Offer(HouseId, Guid.Empty, first));
        Assert.ThrowsExactly<ArgumentException>(() => HouseProgramListing.Offer(Guid.Empty, TemplateId, first));
        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramListing.Offer(HouseId, TemplateId, null!));
    }

    // ---------- the start row ----------

    [TestMethod]
    public void N9c3AStartCopiesTheListingsRunAndTheProgramsPlanAndDay()
    {
        var listing = HouseProgramListing.Offer(HouseId, TemplateId, Terms("Anyone", "Strength Base", 2, 2.5m, TrainingLoadRoundingMode.Nearest));
        var program = Program(Today);

        var start = HouseProgramStart.Record(listing, program, VersionId);
        Assert.AreNotEqual(Guid.Empty, start.Id);
        Assert.AreEqual(
            (HouseId, ProfileId, MesocycleId, listing.Id, TemplateId, VersionId, EnrollmentId),
            (start.TenantId, start.ClientProfileId, start.MesocycleId, start.ListingId, start.TemplateId, start.TemplateVersionId, start.EnrollmentId));
        Assert.AreEqual(("Strength Base", "strength base", (int?)2, Today), (start.RunName, start.RunKey, start.RunPosition, start.StartDate));

        // The listing changed or withdrawn later: the start keeps the run it had then.
        listing.Change(Terms("Anyone", "Peak", 1, 2.5m, TrainingLoadRoundingMode.Nearest));
        listing.Withdraw();
        Assert.AreEqual(("Strength Base", "strength base", (int?)2), (start.RunName, start.RunKey, start.RunPosition));

        var alone = HouseProgramListing.Offer(HouseId, TemplateId, Terms("Anyone", null, null, null, null));
        var noRun = HouseProgramStart.Record(alone, Program(new DateOnly(2026, 11, 20)), VersionId);
        Assert.AreEqual(((string?)null, (string?)null, (int?)null, new DateOnly(2026, 11, 20)), (noRun.RunName, noRun.RunKey, noRun.RunPosition, noRun.StartDate));

        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramStart.Record(null!, program, VersionId));
        Assert.ThrowsExactly<ArgumentNullException>(() => HouseProgramStart.Record(listing, null!, VersionId));
        Assert.ThrowsExactly<ArgumentException>(() => HouseProgramStart.Record(listing, program, Guid.Empty));
    }

    // ---------- a trainee's own max ----------

    [TestMethod]
    public void N9c3ATraineesMaxIsAboveZeroAtMostFiveHundredKilogramsOrElevenHundredPoundsWithTwoDecimals()
    {
        var kept = new (decimal Value, LoadUnit Unit)[]
        {
            (0.01m, LoadUnit.Kilogram), (142.5m, LoadUnit.Kilogram), (102.25m, LoadUnit.Kilogram), (500m, LoadUnit.Kilogram),
            (500.00m, LoadUnit.Kilogram), (0.01m, LoadUnit.Pound), (500.01m, LoadUnit.Pound), (1100m, LoadUnit.Pound),
        };
        foreach (var (value, unit) in kept)
        {
            Assert.IsEmpty(TraineeMaxRule.Problems(value, unit), $"{value} {unit}");
        }

        var refused = new (decimal Value, LoadUnit Unit)[]
        {
            (0m, LoadUnit.Kilogram), (-1m, LoadUnit.Kilogram), (-0.01m, LoadUnit.Pound), (500.01m, LoadUnit.Kilogram),
            (600m, LoadUnit.Kilogram), (1100.01m, LoadUnit.Pound), (2000m, LoadUnit.Pound), (100.125m, LoadUnit.Kilogram),
            (0.001m, LoadUnit.Kilogram), (225.005m, LoadUnit.Pound),
        };
        foreach (var (value, unit) in refused)
        {
            var problems = TraineeMaxRule.Problems(value, unit);
            Assert.AreEqual("value", Keys(problems), $"{value} {unit}");
            StringAssert.Contains(problems["value"], unit == LoadUnit.Pound ? " lb" : " kg", $"{value} {unit}");
        }

        Assert.AreEqual((500m, 1100m), (TraineeMaxRule.KilogramCeiling, TraineeMaxRule.PoundCeiling));

        foreach (var unit in new[] { (LoadUnit)0, (LoadUnit)3 })
        {
            Assert.AreEqual("unit", Keys(TraineeMaxRule.Problems(100m, unit)), $"{unit}");
            Assert.AreEqual("unit", Keys(TraineeMaxRule.Problems(-1m, unit)), "An unknown unit is answered first.");
        }
    }

    [TestMethod]
    public void N9c3ATraineesMaxIsATrainingMaxTypedByHandDatedTheHousesDay()
    {
        var max = TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 142.5m, LoadUnit.Kilogram, Today);
        Assert.AreNotEqual(Guid.Empty, max.Id);
        Assert.AreEqual(
            (HouseId, ProfileId, SquatId, StrengthMaxKind.CoachWorkingMax, 142.5m, LoadUnit.Kilogram, Today, StrengthMaxSource.Manual),
            (max.TenantId, max.ClientProfileId, max.ExerciseId, max.Kind, max.Value, max.Unit, max.EffectiveDate, max.Source));
        Assert.AreEqual(("TraineeTyped", "1.0"), (max.MethodKey, max.MethodVersion));
        Assert.AreEqual(("TraineeTyped", "1.0"), (TraineeMaxRule.MethodKey, TraineeMaxRule.MethodVersion));
        Assert.IsNull(max.SourceWorkoutExecutionId);
        Assert.IsNull(max.Note);
        Assert.IsNull(max.BasisLoad);

        var pounds = TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 1100m, LoadUnit.Pound, new DateOnly(2026, 11, 20));
        Assert.AreEqual((1100m, LoadUnit.Pound, new DateOnly(2026, 11, 20)), (pounds.Value, pounds.Unit, pounds.EffectiveDate));

        foreach (var (value, unit) in new (decimal, LoadUnit)[]
                 {
                     (0m, LoadUnit.Kilogram), (500.01m, LoadUnit.Kilogram), (1100.01m, LoadUnit.Pound),
                     (100.125m, LoadUnit.Kilogram), (100m, (LoadUnit)0),
                 })
        {
            Assert.ThrowsExactly<ArgumentException>(
                () => TraineeMaxRule.Record(HouseId, ProfileId, SquatId, value, unit, Today),
                $"{value} {unit}");
        }
    }

    private static string Keys(IReadOnlyDictionary<string, string> problems) =>
        string.Join(",", problems.Keys.OrderBy(key => key, StringComparer.Ordinal));

    private static (string Field, string Message) Only(IReadOnlyDictionary<string, string> problems)
    {
        Assert.HasCount(1, problems, string.Join("; ", problems.Select(item => $"{item.Key}: {item.Value}")));
        var only = problems.Single();
        return (only.Key, only.Value);
    }

    /// <summary>Terms with no run and the given CX19a facts.</summary>
    private static (HouseProgramTerms? Terms, IReadOnlyDictionary<string, string> Problems) Facts(
        string? promise = null,
        int? minutes = null,
        HouseProgramLevel? level = null,
        HouseProgramPlace? place = null,
        bool startsHere = false,
        int? order = null) =>
        HouseProgramRules.Terms("Anyone", null, null, null, null, promise, minutes, level, place, startsHere, order);

    /// <summary>Terms with no run and no CX19a fact, and the About given (CX20a3).</summary>
    private static (HouseProgramTerms? Terms, IReadOnlyDictionary<string, string> Problems) About(string? about) =>
        HouseProgramRules.Terms("Anyone", null, null, null, null, about: about);

    private static HouseProgramShelfEntry Shelf(
        int id,
        string name,
        (string Name, int Position)? run = null,
        int? order = null,
        bool startsHere = false,
        HouseProgramPlace? place = null,
        bool needsMax = false) =>
        new(
            Guid.Parse($"b0000000-0000-0000-0000-{id:D12}"),
            name,
            run?.Name,
            HouseProgramRules.RunKeyOf(run?.Name),
            run?.Position,
            order,
            startsHere,
            place,
            needsMax);

    private static HouseProgramTerms Terms(
        string suits,
        string? runName,
        int? runPosition,
        decimal? increment,
        TrainingLoadRoundingMode? rounding)
    {
        var (terms, problems) = HouseProgramRules.Terms(suits, runName, runPosition, increment, rounding);
        Assert.IsEmpty(problems, string.Join("; ", problems.Values));
        return terms!;
    }

    /// <summary>A start of a run's block; started four weeks before its end unless <paramref name="startDate"/> says.</summary>
    private static HouseProgramRunBlock Block(int position, DateOnly endExclusive, bool cancelled = false, DateOnly? startDate = null) =>
        new(position, startDate ?? endExclusive.AddDays(-28), endExclusive, cancelled);

    private static HouseProgramMaxCandidate Candidate(int id, decimal value, DateOnly on, bool trainingMax, int hour = 9) =>
        new(
            Guid.Parse($"90000000-0000-0000-0000-{id:D12}"),
            value,
            on,
            trainingMax,
            new DateTimeOffset(on.Year, on.Month, on.Day, hour, 0, 0, TimeSpan.Zero));

    private static HouseProgramMaxPick Typed(HouseProgramMaxCandidate candidate) =>
        new(HouseProgramMaxSource.Typed, candidate.Id, candidate.Value, candidate.On);

    private static HouseProgramMaxPick Carried(HouseProgramMaxCandidate candidate) =>
        new(HouseProgramMaxSource.LastProgram, candidate.Id, candidate.Value, candidate.On);

    private static TrainingMesocycle Program(DateOnly start) =>
        TrainingMesocycle.CreateSnapshot(
            HouseId,
            ProfileId,
            EnrollmentId,
            TemplateId,
            VersionId,
            "Strength Base",
            start,
            "Asia/Beirut",
            MesocycleKind.Primary,
            TrainingLoadUnit.Kilogram,
            2.5m,
            TrainingLoadRoundingMode.Nearest,
            Guid.Parse("a0000000-0000-0000-0000-0000000009c3"),
            new ProgramBlueprint(
                "Strength Base",
                null,
                [
                    new TrainingWeekBlueprint(
                        null,
                        true,
                        [
                            new TrainingSessionBlueprint(
                                "Lower A",
                                0,
                                null,
                                [
                                    new ExercisePrescriptionBlueprint(
                                        SquatId,
                                        "Back Squat",
                                        0,
                                        true,
                                        PrescriptionModificationPolicy.CoachApprovedSwap,
                                        null,
                                        [],
                                        [],
                                        [
                                            new SetPrescriptionBlueprint(
                                                0,
                                                TrainingSetType.Normal,
                                                5,
                                                5,
                                                TrainingLoadStrategy.Direct,
                                                100m,
                                                TrainingLoadUnit.Kilogram,
                                                null,
                                                LoadStep: null,
                                                8m,
                                                ExertionDisplayPreference.Rpe,
                                                120,
                                                null,
                                                null,
                                                PrescribedLoad: 100m,
                                                CalculationStrategyKey: "CoachDirect",
                                                CalculationStrategyVersion: "1.0"),
                                        ]),
                                ]),
                        ]),
                ]),
            MesocycleId);
}
