using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX13a, a trainee's answers on their profile (CLI-032): the five answers and the days-a-week mark
/// live on a self-directed profile alone and never change on an ended one; the days are two to seven weekdays with their
/// count; a count or "Not sure yet" stands only while no days are kept, each replacing the other; a kept answer is
/// changed, never emptied; the history names fields, never values; the home ask is kept once; a run kept sets the first
/// run's end once; closing an account empties the answers, the mark, the fingerprint and the home ask and keeps the end
/// and the key; and every code has StarterMatch's counterpart by name. Every name and id is the tests' own.
/// </summary>
[TestClass]
public sealed class CX13TraineeAnswersDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-00000000c13a");
    private static readonly Guid TraineeUserId = Guid.Parse("20000000-0000-0000-0000-00000000c13a");
    private static readonly Guid OwnerUserId = Guid.Parse("20000000-0000-0000-0000-00000000c13b");
    private static readonly DateTimeOffset Now = new(2026, 12, 5, 9, 0, 0, TimeSpan.Zero);
    private static readonly string Fingerprint = new('a', 64);
    private static readonly string OtherFingerprint = new('0', 64);

    private static readonly DayOfWeek[] MondayThursday = [DayOfWeek.Thursday, DayOfWeek.Monday];

    [TestMethod]
    public void CX13TheAnswersLiveOnASelfDirectedProfileAloneAndNeverChangeOnAnEndedOne()
    {
        var invited = ClientProfile.CreateForAcceptedInvitation(
            HouseId, TraineeUserId, OwnerUserId, "Rana", "Haddad", "rana@example.test", null, new DateOnly(1990, 4, 2));
        Assert.IsNull(invited.TraineeAnswers(), "A client the house invited has no answers to read.");
        AssertRefusedForNotSelfDirected(() => invited.ChangeAnswers(Answers(experience: TraineeExperience.UnderAYear), placeAsked: true));
        AssertRefusedForNotSelfDirected(() => invited.AskForHomeProgram(Now));
        AssertRefusedForNotSelfDirected(() => invited.KeepRun(Guid.NewGuid(), Fingerprint, Now));

        var trainee = Trainee();
        Assert.AreEqual(Nothing, Shape(trainee), "A new trainee has answered nothing.");

        var ended = Trainee();
        ended.ChangeAnswers(Answers(experience: TraineeExperience.UnderAYear), placeAsked: false);
        ended.Release(OwnerUserId, Now);
        Assert.ThrowsExactly<ClientReleasedException>(
            () => ended.ChangeAnswers(Answers(experience: TraineeExperience.OneToThreeYears), placeAsked: true));
        Assert.ThrowsExactly<ClientReleasedException>(() => ended.AskForHomeProgram(Now));
        Assert.ThrowsExactly<ClientReleasedException>(() => ended.KeepRun(Guid.NewGuid(), Fingerprint, Now));
        Assert.AreEqual(TraineeExperience.UnderAYear, ended.TraineeAnswers()!.Experience, "The ended record keeps its answer, read-only.");
    }

    [TestMethod]
    public void CX13TheDaysAreTwoToSevenDistinctWeekdaysKeptWithTheirCount()
    {
        var trainee = Trainee();
        foreach (var days in new[] { new[] { DayOfWeek.Monday }, [DayOfWeek.Friday, DayOfWeek.Friday] })
        {
            AssertRefused(trainee, Answers(days: days), "days", TraineeAnswersRule.TwoDaysMessage);
        }

        Assert.IsNull(trainee.TrainingDays, "A refusal keeps nothing.");

        trainee.ChangeAnswers(Answers(days: MondayThursday), placeAsked: false);
        var read = trainee.TraineeAnswers()!;
        CollectionAssert.AreEqual(new[] { DayOfWeek.Monday, DayOfWeek.Thursday }, read.Days.ToArray(), "Monday first.");
        Assert.AreEqual((2, false), (read.DaysPerWeek, read.DaysPerWeekNotSure));
        Assert.AreEqual(TraineeAnswersRule.ToBits(MondayThursday), trainee.TrainingDays);

        // Sunday comes last in the read, and every day of the week is seven.
        trainee.ChangeAnswers(Answers(days: Enum.GetValues<DayOfWeek>()), placeAsked: false);
        read = trainee.TraineeAnswers()!;
        Assert.AreEqual((7, DayOfWeek.Monday, DayOfWeek.Sunday), (read.DaysPerWeek, read.Days[0], read.Days[^1]));
        Assert.AreEqual(127, trainee.TrainingDays);

        trainee.ChangeAnswers(Answers(days: [DayOfWeek.Sunday, DayOfWeek.Wednesday, DayOfWeek.Saturday]), placeAsked: false);
        read = trainee.TraineeAnswers()!;
        CollectionAssert.AreEqual(
            new[] { DayOfWeek.Wednesday, DayOfWeek.Saturday, DayOfWeek.Sunday },
            read.Days.ToArray());
        Assert.AreEqual(3, read.DaysPerWeek, "The count always follows the days kept.");
    }

    [TestMethod]
    public void CX13ACountOrNotSureStandsOnlyWhileNoDaysAreKeptAndEachReplacesTheOther()
    {
        var trainee = Trainee();

        // The mark alone, then a count in its place, then the mark again in the count's.
        trainee.ChangeAnswers(Answers(notSure: true), placeAsked: false);
        Assert.AreEqual(((int?)null, true), (trainee.DaysPerWeek, trainee.DaysPerWeekNotSure));
        trainee.ChangeAnswers(Answers(daysPerWeek: 3), placeAsked: false);
        Assert.AreEqual(((int?)3, false), (trainee.DaysPerWeek, trainee.DaysPerWeekNotSure));
        trainee.ChangeAnswers(Answers(notSure: true), placeAsked: false);
        Assert.AreEqual(((int?)null, true), (trainee.DaysPerWeek, trainee.DaysPerWeekNotSure));

        // A count outside 2 to 7, and two of the three at once, are refused.
        foreach (var count in new[] { 1, 8 })
        {
            AssertRefused(trainee, Answers(daysPerWeek: count), "daysPerWeek", TraineeAnswersRule.DaysPerWeekMessage);
        }

        AssertRefused(trainee, Answers(days: MondayThursday, daysPerWeek: 2), "days", TraineeAnswersRule.OneOfThreeMessage);
        AssertRefused(trainee, Answers(days: MondayThursday, notSure: true), "days", TraineeAnswersRule.OneOfThreeMessage);
        AssertRefused(trainee, Answers(daysPerWeek: 4, notSure: true), "days", TraineeAnswersRule.OneOfThreeMessage);

        // Days replace the mark, and once days are kept neither a count nor the mark is taken.
        trainee.ChangeAnswers(Answers(days: MondayThursday), placeAsked: false);
        Assert.AreEqual(((int?)2, false), (trainee.DaysPerWeek, trainee.DaysPerWeekNotSure));
        AssertRefused(trainee, Answers(daysPerWeek: 4), "daysPerWeek", TraineeAnswersRule.DaysKeptMessage);
        AssertRefused(trainee, Answers(notSure: true), "daysPerWeekNotSure", TraineeAnswersRule.DaysKeptMessage);

        // A false mark is not sent, so days sent beside it are taken.
        trainee.ChangeAnswers(Answers(days: [DayOfWeek.Tuesday, DayOfWeek.Friday, DayOfWeek.Sunday], notSure: false), placeAsked: false);
        Assert.AreEqual(((int?)3, false), (trainee.DaysPerWeek, trainee.DaysPerWeekNotSure));

        // A count replaces nothing kept as days, but days replace a count.
        var counted = Trainee();
        counted.ChangeAnswers(Answers(daysPerWeek: 5), placeAsked: false);
        counted.ChangeAnswers(Answers(days: MondayThursday), placeAsked: false);
        Assert.AreEqual(((int?)2, false), (counted.DaysPerWeek, counted.DaysPerWeekNotSure));
    }

    [TestMethod]
    public void CX13AKeptAnswerIsChangedNeverEmptiedAndAPlaceIsTakenOnlyWhileAsked()
    {
        var trainee = Trainee();

        // Nothing kept: nothing sent changes nothing, an empty list of days included.
        Assert.HasCount(0, trainee.ChangeAnswers(Answers(days: []), placeAsked: false));

        // A place is taken only while it is asked.
        AssertRefused(trainee, Answers(place: TraineePlace.HomeWithDumbbells), "place", TraineeAnswersRule.PlaceNotAskedMessage);
        trainee.ChangeAnswers(
            Answers(TraineeExperience.UnderAYear, TraineePlace.HomeWithDumbbells, MondayThursday, goal: TraineeGoal.LoseFat),
            placeAsked: true);

        // Once kept, a place changes while it is no longer asked.
        trainee.ChangeAnswers(
            Answers(TraineeExperience.UnderAYear, TraineePlace.Gym, MondayThursday, goal: TraineeGoal.LoseFat),
            placeAsked: false);
        Assert.AreEqual(TraineePlace.Gym, trainee.TrainingPlace);

        // Each kept answer left out is refused on its own field, and nothing changes.
        var full = Answers(TraineeExperience.UnderAYear, TraineePlace.Gym, MondayThursday, goal: TraineeGoal.LoseFat);
        AssertRefused(trainee, full with { Experience = null }, "experience", TraineeAnswersRule.KeptMessage);
        AssertRefused(trainee, full with { Place = null }, "place", TraineeAnswersRule.KeptMessage);
        AssertRefused(trainee, full with { Goal = null }, "goal", TraineeAnswersRule.KeptMessage);
        AssertRefused(trainee, full with { Days = null }, "days", TraineeAnswersRule.KeptMessage);
        AssertRefused(trainee, full with { Days = [] }, "days", TraineeAnswersRule.KeptMessage);
        Assert.AreEqual(
            ((TraineeExperience?)TraineeExperience.UnderAYear, (TraineePlace?)TraineePlace.Gym, "Monday,Thursday", (int?)2, false, (TraineeGoal?)TraineeGoal.LoseFat),
            Shape(trainee));

        // A count kept, or the mark, is emptied by nothing sent either.
        var counted = Trainee();
        counted.ChangeAnswers(Answers(daysPerWeek: 3), placeAsked: false);
        AssertRefused(counted, Answers(), "days", TraineeAnswersRule.KeptMessage);
        var unsure = Trainee();
        unsure.ChangeAnswers(Answers(notSure: true), placeAsked: false);
        AssertRefused(unsure, Answers(notSure: false), "days", TraineeAnswersRule.KeptMessage);
        Assert.IsTrue(unsure.DaysPerWeekNotSure);
    }

    [TestMethod]
    public void CX13TheHistoryNamesTheFieldsThatChangedAndNeverTheirValues()
    {
        var trainee = Trainee();
        var changed = trainee.ChangeAnswers(
            Answers(TraineeExperience.OneToThreeYears, null, MondayThursday, goal: TraineeGoal.BuildMuscle),
            placeAsked: false);
        Assert.AreEqual(
            "DaysPerWeek,TrainingDays,TrainingExperience,TrainingGoal",
            Fields(changed));
        var history = ClientProfileChange.Create(HouseId, trainee.Id, ClientChangeSource.Client, changed).ChangedFields;
        foreach (var value in new[] { "OneToThreeYears", "Monday", "Thursday", "BuildMuscle", "2", "9" })
        {
            Assert.IsFalse(history.Contains(value, StringComparison.Ordinal), $"The history names {value}.");
        }

        // The same answers again change nothing; a count after the mark names both.
        Assert.HasCount(
            0,
            trainee.ChangeAnswers(
                Answers(TraineeExperience.OneToThreeYears, null, MondayThursday, goal: TraineeGoal.BuildMuscle),
                placeAsked: false));
        var unsure = Trainee();
        unsure.ChangeAnswers(Answers(notSure: true), placeAsked: false);
        Assert.AreEqual(
            "DaysPerWeek,DaysPerWeekNotSure",
            Fields(unsure.ChangeAnswers(Answers(daysPerWeek: 4), placeAsked: false)));
    }

    [TestMethod]
    public void CX13TheHomeAskIsKeptOnceAndARunKeptEndsTheFirstRunOnce()
    {
        var trainee = Trainee();
        Assert.IsTrue(trainee.AskForHomeProgram(Now));
        Assert.IsFalse(trainee.AskForHomeProgram(Now.AddDays(1)), "A second tap changes nothing.");
        Assert.AreEqual(Now, trainee.HomeProgramAskedAtUtc);

        Assert.ThrowsExactly<ArgumentException>(() => trainee.KeepRun(Guid.Empty, Fingerprint, Now));
        foreach (var fingerprint in new[] { "", new string('A', 64), new string('a', 63), new string('g', 64) })
        {
            Assert.ThrowsExactly<ArgumentException>(() => trainee.KeepRun(Guid.NewGuid(), fingerprint, Now), fingerprint);
        }

        Assert.IsNull(trainee.FirstRunEndedAtUtc, "A refused run keeps nothing.");
        var first = Guid.NewGuid();
        Assert.AreEqual(
            "FirstRunEndedAtUtc,RunCommandId,RunFingerprint",
            Fields(trainee.KeepRun(first, Fingerprint, Now)));
        Assert.AreEqual(((Guid?)first, Fingerprint, (DateTimeOffset?)Now), (trainee.RunCommandId, trainee.RunFingerprint, trainee.FirstRunEndedAtUtc));

        // A run again replaces the key and the fingerprint; the end stays where the first run put it.
        var again = Guid.NewGuid();
        Assert.AreEqual(
            "RunCommandId,RunFingerprint",
            Fields(trainee.KeepRun(again, OtherFingerprint, Now.AddDays(9))));
        Assert.AreEqual(((Guid?)again, OtherFingerprint, (DateTimeOffset?)Now), (trainee.RunCommandId, trainee.RunFingerprint, trainee.FirstRunEndedAtUtc));
    }

    [TestMethod]
    public void CX13ClosingAnAccountEmptiesTheAnswersTheMarkTheFingerprintAndTheHomeAskAndKeepsTheEndAndTheKey()
    {
        var trainee = Trainee();
        trainee.ChangeAnswers(
            Answers(TraineeExperience.MoreThanThreeYears, TraineePlace.HomeWithNothing, MondayThursday, goal: TraineeGoal.FeelFitter),
            placeAsked: true);
        trainee.AskForHomeProgram(Now);
        var key = Guid.NewGuid();
        trainee.KeepRun(key, Fingerprint, Now);
        trainee.Release(OwnerUserId, Now);

        var changed = trainee.Anonymise(Now.AddDays(1));
        foreach (var field in new[]
                 {
                     "TrainingExperience", "TrainingPlace", "TrainingDays", "DaysPerWeek", "TrainingGoal", "RunFingerprint",
                     "HomeProgramAskedAtUtc",
                 })
        {
            CollectionAssert.Contains(changed.ToArray(), field);
        }

        CollectionAssert.DoesNotContain(changed.ToArray(), "FirstRunEndedAtUtc");
        CollectionAssert.DoesNotContain(changed.ToArray(), "RunCommandId");
        Assert.AreEqual(Nothing, Shape(trainee));
        Assert.AreEqual(
            ((string?)null, (DateTimeOffset?)null, (Guid?)key, (DateTimeOffset?)Now),
            (trainee.RunFingerprint, trainee.HomeProgramAskedAtUtc, trainee.RunCommandId, trainee.FirstRunEndedAtUtc));

        // The mark goes too.
        var unsure = Trainee();
        unsure.ChangeAnswers(Answers(notSure: true), placeAsked: false);
        unsure.Release(OwnerUserId, Now);
        CollectionAssert.Contains(unsure.Anonymise(Now).ToArray(), "DaysPerWeekNotSure");
        Assert.IsFalse(unsure.DaysPerWeekNotSure);
    }

    [TestMethod]
    public void CX13EachTraineeCodeHasStarterMatchsCounterpartByName()
    {
        CollectionAssert.AreEquivalent(Enum.GetNames<StarterExperience>(), Enum.GetNames<TraineeExperience>());
        CollectionAssert.AreEquivalent(Enum.GetNames<StarterPlace>(), Enum.GetNames<TraineePlace>());
        foreach (var experience in Enum.GetValues<TraineeExperience>())
        {
            Assert.AreEqual(experience.ToString(), Enum.Parse<StarterExperience>(experience.ToString()).ToString());
        }
    }

    [TestMethod]
    public void CX13EachFitOfTheRevealHasStarterMatchsCounterpartByName()
    {
        CollectionAssert.AreEquivalent(Enum.GetNames<StarterLevelFit>(), Enum.GetNames<FirstRunLevelFit>());
        CollectionAssert.AreEquivalent(Enum.GetNames<StarterPlaceFit>(), Enum.GetNames<FirstRunPlaceFit>());
        CollectionAssert.AreEquivalent(Enum.GetNames<StarterDaysFit>(), Enum.GetNames<FirstRunDaysFit>());
    }

    [TestMethod]
    public void CX13ARunsFingerprintBindsItsPayloadWhateverTheDaysOrder()
    {
        var listing = Guid.Parse("30000000-0000-0000-0000-00000000c13a");
        var answers = new FirstRunAnswers(
            TraineeExperience.UnderAYear, null, [DayOfWeek.Thursday, DayOfWeek.Monday], TraineeGoal.BuildMuscle);
        var profileId = Guid.Parse("40000000-0000-0000-0000-00000000c13a");
        var first = FirstRunRule.Fingerprint(HouseId, profileId, answers, listing, null);
        Assert.AreEqual(64, first.Length);
        Assert.AreEqual(first, first.ToLowerInvariant());

        // The days in another order, or sent twice, are the same run.
        Assert.AreEqual(first, FirstRunRule.Fingerprint(
            HouseId, profileId, answers with { Days = [DayOfWeek.Monday, DayOfWeek.Thursday, DayOfWeek.Monday] }, listing, null));

        // Another answer, way, starter, day, profile or workspace is another run.
        string[] others =
        [
            FirstRunRule.Fingerprint(HouseId, profileId, answers with { Goal = TraineeGoal.LoseFat }, listing, null),
            FirstRunRule.Fingerprint(HouseId, profileId, answers with { Days = [DayOfWeek.Monday, DayOfWeek.Friday] }, listing, null),
            FirstRunRule.Fingerprint(HouseId, profileId, answers, null, null),
            FirstRunRule.Fingerprint(HouseId, profileId, null, null, null),
            FirstRunRule.Fingerprint(HouseId, profileId, answers, Guid.NewGuid(), null),
            FirstRunRule.Fingerprint(HouseId, profileId, answers, listing, new DateOnly(2026, 12, 9)),
            FirstRunRule.Fingerprint(HouseId, Guid.NewGuid(), answers, listing, null),
            FirstRunRule.Fingerprint(Guid.NewGuid(), profileId, answers, listing, null),
        ];
        Assert.DoesNotContain(first, others);
        Assert.HasCount(others.Length, others.Distinct());
    }

    [TestMethod]
    public void CX13WholeAnswersRefuseAMissingUnknownOrUnaskedAnswerOnItsField()
    {
        DayOfWeek[] two = [DayOfWeek.Monday, DayOfWeek.Thursday];
        void Refused(Action check, string field, string message)
        {
            var refusal = Assert.ThrowsExactly<TraineeAnswerRefusedException>(check);
            Assert.AreEqual((field, message), (refusal.Field, refusal.Message));
        }

        Refused(() => FirstRunRule.EnsureWhole(null, null, two, TraineeGoal.LoseFat, false, false),
            "experience", FirstRunRule.ExperienceMissingMessage);
        Refused(() => FirstRunRule.EnsureWhole((TraineeExperience)9, null, two, TraineeGoal.LoseFat, false, false),
            "experience", FirstRunRule.UnknownAnswerMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, TraineePlace.Gym, two, TraineeGoal.LoseFat, false, false),
            "place", TraineeAnswersRule.PlaceNotAskedMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, two, TraineeGoal.LoseFat, true, false),
            "place", FirstRunRule.PlaceMissingMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, two, TraineeGoal.LoseFat, false, true),
            "place", FirstRunRule.PlaceMissingMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, [DayOfWeek.Monday, DayOfWeek.Monday], TraineeGoal.LoseFat, false, false),
            "days", TraineeAnswersRule.TwoDaysMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, null, TraineeGoal.LoseFat, false, false),
            "days", TraineeAnswersRule.TwoDaysMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, [DayOfWeek.Monday, (DayOfWeek)8], TraineeGoal.LoseFat, false, false),
            "days", FirstRunRule.UnknownAnswerMessage);
        Refused(() => FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, two, null, false, false),
            "goal", FirstRunRule.GoalMissingMessage);

        // Whole: a place while asked, or once kept though no longer asked; none while neither.
        FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, TraineePlace.HomeWithNothing, two, TraineeGoal.LoseFat, true, false);
        FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, TraineePlace.Gym, two, TraineeGoal.LoseFat, false, true);
        FirstRunRule.EnsureWhole(TraineeExperience.UnderAYear, null, two, TraineeGoal.LoseFat, false, false);
    }

    private static ClientProfile Trainee() =>
        ClientProfile.CreateForHouseSignUp(
            HouseId, TraineeUserId, OwnerUserId, "Maya", "Khoury", "maya@example.test", new DateOnly(1995, 6, 1));

    private static TraineeAnswersInput Answers(
        TraineeExperience? experience = null,
        TraineePlace? place = null,
        IReadOnlyCollection<DayOfWeek>? days = null,
        int? daysPerWeek = null,
        bool? notSure = null,
        TraineeGoal? goal = null) =>
        new(experience, place, days, daysPerWeek, notSure, goal);

    private static void AssertRefused(ClientProfile profile, TraineeAnswersInput input, string field, string message)
    {
        var before = Shape(profile);
        var refusal = Assert.ThrowsExactly<TraineeAnswerRefusedException>(() => profile.ChangeAnswers(input, placeAsked: false));
        Assert.AreEqual((field, message), (refusal.Field, refusal.Message));
        Assert.AreEqual(before, Shape(profile), "A refusal changes nothing.");
    }

    private static readonly (TraineeExperience?, TraineePlace?, string, int?, bool, TraineeGoal?) Nothing =
        (null, null, string.Empty, null, false, null);

    /// <summary>The read as plain values, its days joined Monday first, so two reads compare by what they say.</summary>
    private static (TraineeExperience?, TraineePlace?, string, int?, bool, TraineeGoal?) Shape(ClientProfile profile)
    {
        var read = profile.TraineeAnswers() ?? throw new AssertFailedException("The profile has no answers to read.");
        return (read.Experience, read.Place, string.Join(',', read.Days), read.DaysPerWeek, read.DaysPerWeekNotSure, read.Goal);
    }

    /// <summary>Field names as the history keeps them: in order, joined.</summary>
    private static string Fields(IEnumerable<string> fields) => string.Join(',', fields.Order(StringComparer.Ordinal));

    private static void AssertRefusedForNotSelfDirected(Action action) =>
        Assert.AreEqual(
            TraineeAnswersRule.NotSelfDirectedMessage,
            Assert.ThrowsExactly<InvalidOperationException>(action).Message);
}
