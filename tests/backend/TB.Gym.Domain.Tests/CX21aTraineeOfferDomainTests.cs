using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX21a (TRN-047, TRN-049, the lead's calls L252 to L255): `TraineeOffers` 1.0 makes one offer at
/// most, in its order (Pro on, then the program after the starter, then a stall to read), with Free's 28 quiet days after
/// an answer and nothing on the day the starter was finished; and `HouseProgramRules.AfterStarter` names the program after
/// the starter from the shelf's one order.
/// </summary>
[TestClass]
public sealed class CX21aTraineeOfferDomainTests
{
    private static readonly DateOnly Today = new(2026, 12, 14);
    private static readonly Guid Plan = Guid.Parse("40000000-0000-0000-0000-0000000c21a1");
    private static readonly Guid NewPlan = Guid.Parse("40000000-0000-0000-0000-0000000c21a2");
    private static readonly Guid After = Guid.Parse("50000000-0000-0000-0000-0000000c21a1");
    private static readonly Guid Other = Guid.Parse("50000000-0000-0000-0000-0000000c21a2");
    private static readonly Guid Bench = Guid.Parse("30000000-0000-0000-0000-0000000c21a1");

    [TestMethod]
    public void CX21aTheRuleIsNamedAndVersioned()
    {
        Assert.AreEqual(("TraineeOffers", "1.0", 28), (TraineeOfferRule.Key, TraineeOfferRule.Version, TraineeOfferRule.QuietDays));
        Assert.AreEqual(
            "ProOn=1 AfterStarter=2 Stall=3",
            string.Join(' ', Enum.GetValues<TraineeOfferKind>().Select(kind => $"{kind}={(int)kind}")));
    }

    [TestMethod]
    public void CX21aOnProPlanIsOnWhileNoProgramHoldsDaysAndNoAnswerNamesThatPlan()
    {
        Assert.AreEqual(new TraineeOfferNext(TraineeOfferKind.ProOn, Plan), TraineeOfferRule.Next(Pro()));
        Assert.IsNull(TraineeOfferRule.Next(Pro() with { ProgramHoldsDays = true }), "A program holds days.");
        Assert.IsNull(TraineeOfferRule.Next(Pro() with { ProPlanId = null }), "No plan grants today.");
        Assert.IsNull(TraineeOfferRule.Next(Pro([Answer(TraineeOfferKind.ProOn, Plan, Today.AddDays(-90))])), "That plan answered, for good.");
        Assert.AreEqual(
            new TraineeOfferNext(TraineeOfferKind.ProOn, NewPlan),
            TraineeOfferRule.Next(Pro([Answer(TraineeOfferKind.ProOn, Plan, Today)]) with { ProPlanId = NewPlan }),
            "A new plan is a new offer.");

        // Only Pro on is offered on Pro: not on the day the starter was finished, not the program after it, never a stall,
        // and Free's quiet days do not touch it.
        var everything = Pro([Answer(TraineeOfferKind.Stall, Bench, Today)]) with
        {
            Starter = TraineeStarterStanding.FinishedToday,
            ListingAfterStarter = After,
            ShelfHoldsProgram = true,
        };
        Assert.AreEqual(new TraineeOfferNext(TraineeOfferKind.ProOn, Plan), TraineeOfferRule.Next(everything));
        Assert.IsNull(TraineeOfferRule.Next(everything with { ProgramHoldsDays = true }));
        Assert.IsNull(TraineeOfferRule.Next(everything with { Starter = TraineeStarterStanding.Finished, ProgramHoldsDays = true }));
    }

    [TestMethod]
    public void CX21aOnFreeTheStarterHandsOverFromItsLastWeekAndAStallWaitsForNoStarter()
    {
        var afterStarter = new TraineeOfferNext(TraineeOfferKind.AfterStarter, After);
        var stall = new TraineeOfferNext(TraineeOfferKind.Stall, null);
        foreach (var (starter, expected) in new (TraineeStarterStanding, TraineeOfferNext?)[]
        {
            (TraineeStarterStanding.None, stall),
            (TraineeStarterStanding.Following, null),
            (TraineeStarterStanding.LastWeek, afterStarter),
            (TraineeStarterStanding.FinishedToday, null),
            (TraineeStarterStanding.Finished, afterStarter),
        })
        {
            Assert.AreEqual(expected, TraineeOfferRule.Next(Free(starter)), $"{starter}");
        }

        // With no program after the starter: nothing while it runs, a stall to read once it is finished.
        foreach (var (starter, expected) in new (TraineeStarterStanding, TraineeOfferNext?)[]
        {
            (TraineeStarterStanding.Following, null),
            (TraineeStarterStanding.LastWeek, null),
            (TraineeStarterStanding.FinishedToday, null),
            (TraineeStarterStanding.Finished, stall),
            (TraineeStarterStanding.None, stall),
        })
        {
            Assert.AreEqual(expected, TraineeOfferRule.Next(Free(starter) with { ListingAfterStarter = null }), $"{starter}, none after");
        }

        // That program answered: never named again; a stall once the starter is finished.
        var answered = new[] { Answer(TraineeOfferKind.AfterStarter, After, Today.AddDays(-40)) };
        Assert.IsNull(TraineeOfferRule.Next(Free(TraineeStarterStanding.LastWeek, answered)));
        Assert.AreEqual(stall, TraineeOfferRule.Next(Free(TraineeStarterStanding.Finished, answered)));
        Assert.AreEqual(
            new TraineeOfferNext(TraineeOfferKind.AfterStarter, Other),
            TraineeOfferRule.Next(Free(TraineeStarterStanding.Finished, answered) with { ListingAfterStarter = Other }),
            "Another program after it is another offer.");

        // No program on the shelf that does not start here: no stall to read.
        Assert.IsNull(TraineeOfferRule.Next(Free(TraineeStarterStanding.None) with { ShelfHoldsProgram = false }));
        Assert.IsNull(TraineeOfferRule.Next(Free(TraineeStarterStanding.Finished) with { ListingAfterStarter = null, ShelfHoldsProgram = false }));

        // On the day the starter was finished, nothing at all on Free, a stall included.
        Assert.IsNull(TraineeOfferRule.Next(Free(TraineeStarterStanding.FinishedToday) with { ListingAfterStarter = null }));
    }

    [TestMethod]
    public void CX21aAfterAnAnswerOnFreeNothingIsOfferedForTwentyEightHouseDays()
    {
        foreach (var kind in new[] { TraineeOfferKind.AfterStarter, TraineeOfferKind.Stall })
        {
            // Answered 27 days ago: the quiet time's last day. 28 days ago: the 29th day, offered again.
            var lastQuietDay = new[] { Answer(kind, Other, Today.AddDays(-27)) };
            var dayAfter = new[] { Answer(kind, Other, Today.AddDays(-28)) };
            Assert.IsTrue(TraineeOfferRule.IsQuiet(lastQuietDay, Today), $"{kind}");
            Assert.IsFalse(TraineeOfferRule.IsQuiet(dayAfter, Today), $"{kind}");
            Assert.IsTrue(TraineeOfferRule.IsQuiet([Answer(kind, Other, Today)], Today), $"{kind}, the same day");
            foreach (var starter in new[] { TraineeStarterStanding.None, TraineeStarterStanding.LastWeek, TraineeStarterStanding.Finished })
            {
                Assert.IsNull(TraineeOfferRule.Next(Free(starter, lastQuietDay)), $"{kind}, {starter}, quiet");
                Assert.IsNotNull(TraineeOfferRule.Next(Free(starter, dayAfter)), $"{kind}, {starter}, the day after");
            }
        }

        // An answer to Pro on keeps nothing on Free quiet.
        Assert.IsFalse(TraineeOfferRule.IsQuiet([Answer(TraineeOfferKind.ProOn, Plan, Today)], Today));
        Assert.AreEqual(
            new TraineeOfferNext(TraineeOfferKind.Stall, null),
            TraineeOfferRule.Next(Free(TraineeStarterStanding.None, [Answer(TraineeOfferKind.ProOn, Plan, Today)])));
    }

    [TestMethod]
    public void CX21aNeitherFreeNorProIsOfferedNothing()
    {
        var none = Free(TraineeStarterStanding.Finished) with { Standing = TraineeOfferStanding.None, ProPlanId = Plan };
        Assert.IsNull(TraineeOfferRule.Next(none));
        Assert.IsNull(TraineeOfferRule.Next(none with { Starter = TraineeStarterStanding.None }));
    }

    [TestMethod]
    public void CX21aTheStartersStandingIsReadFromItsWeekAndTheShelfOnlyWhenTheRuleCanUseIt()
    {
        Assert.AreEqual(TraineeStarterStanding.None, TraineeOfferRule.StarterStanding(null, Today));
        Assert.AreEqual(TraineeStarterStanding.None, TraineeOfferRule.StarterStanding(Reading(1, 1, 0, 0, false, null), Today));
        Assert.AreEqual(TraineeStarterStanding.Following, TraineeOfferRule.StarterStanding(Reading(1, 4, 0, 8, false, null), Today));
        Assert.AreEqual(TraineeStarterStanding.Following, TraineeOfferRule.StarterStanding(Reading(3, 4, 6, 8, false, null), Today));
        Assert.AreEqual(TraineeStarterStanding.LastWeek, TraineeOfferRule.StarterStanding(Reading(4, 4, 6, 8, false, null), Today));
        Assert.AreEqual(
            TraineeStarterStanding.Following,
            TraineeOfferRule.StarterStanding(Reading(1, 1, 0, 2, false, null), Today),
            "A starter of one week is not in its last week before its first finish.");
        Assert.AreEqual(TraineeStarterStanding.LastWeek, TraineeOfferRule.StarterStanding(Reading(1, 1, 1, 2, false, null), Today));
        Assert.AreEqual(TraineeStarterStanding.FinishedToday, TraineeOfferRule.StarterStanding(Reading(null, 4, 8, 8, true, Today), Today));
        Assert.AreEqual(
            TraineeStarterStanding.Finished,
            TraineeOfferRule.StarterStanding(Reading(null, 4, 8, 8, true, Today.AddDays(-1)), Today));

        Assert.AreEqual(
            "None=True Following=False LastWeek=True FinishedToday=False Finished=True",
            string.Join(' ', Enum.GetValues<TraineeStarterStanding>().Select(item => $"{item}={TraineeOfferRule.ReadsShelf(item)}")));
    }

    [TestMethod]
    public void CX21aTheRouteNamesAKindByItsNameWhateverItsCaseAndNothingElse()
    {
        Assert.AreEqual(TraineeOfferKind.ProOn, TraineeOfferRule.KindOf("proon"));
        Assert.AreEqual(TraineeOfferKind.AfterStarter, TraineeOfferRule.KindOf("AFTERSTARTER"));
        Assert.AreEqual(TraineeOfferKind.Stall, TraineeOfferRule.KindOf("Stall"));
        foreach (var name in new[] { null, "", "1", "3", "Stalls", "pro-on", "Pro" })
        {
            Assert.IsNull(TraineeOfferRule.KindOf(name), name ?? "null");
        }
    }

    [TestMethod]
    public void CX21aAnAnswerHoldsAKindASubjectAndADayAlone()
    {
        var tenant = Guid.Parse("10000000-0000-0000-0000-0000000c21a1");
        var profile = Guid.Parse("20000000-0000-0000-0000-0000000c21a1");
        var answer = TraineeOfferAnswer.Record(tenant, profile, TraineeOfferKind.Stall, Bench, Today);
        Assert.AreEqual(
            (tenant, profile, TraineeOfferKind.Stall, Bench, Today),
            (answer.TenantId, answer.ClientProfileId, answer.Kind, answer.SubjectId, answer.AnsweredOn));
        Assert.ThrowsExactly<ArgumentException>(() => TraineeOfferAnswer.Record(tenant, Guid.Empty, TraineeOfferKind.Stall, Bench, Today));
        Assert.ThrowsExactly<ArgumentException>(() => TraineeOfferAnswer.Record(tenant, profile, TraineeOfferKind.Stall, Guid.Empty, Today));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => TraineeOfferAnswer.Record(tenant, profile, (TraineeOfferKind)9, Bench, Today));
    }

    [TestMethod]
    public void CX21aTheProgramAfterTheStarterIsTheFirstFirstBlockOnTheShelfAtTheStartersPlace()
    {
        var starter = Entry("Starter", startsHere: true, place: HouseProgramPlace.Gym);
        var homeStarter = Entry("Home starter", startsHere: true, place: HouseProgramPlace.Home);
        var later = Entry("Base 2", run: "base", position: 2, place: HouseProgramPlace.Gym);
        var gym = Entry("Base 1", run: "base", position: 1, place: HouseProgramPlace.Gym);
        var anywhere = Entry("Anywhere", place: null);
        var home = Entry("Home strength", place: HouseProgramPlace.Home);

        // Start-here entries and a run's later block are skipped; the first that is left at the starter's place wins.
        Assert.AreEqual(gym, HouseProgramRules.AfterStarter([starter, homeStarter, later, gym, anywhere, home], HouseProgramPlace.Gym));
        Assert.AreEqual(anywhere, HouseProgramRules.AfterStarter([starter, homeStarter, gym, anywhere, home], HouseProgramPlace.Home),
            "The home starter is never given a gym program; one with no place is given to both.");
        Assert.AreEqual(home, HouseProgramRules.AfterStarter([homeStarter, gym, home, anywhere], HouseProgramPlace.Home));
        Assert.AreEqual(gym, HouseProgramRules.AfterStarter([gym, home], null), "A starter with no place takes any.");
        Assert.AreEqual(anywhere, HouseProgramRules.AfterStarter([anywhere, gym], HouseProgramPlace.Gym));
        Assert.IsNull(HouseProgramRules.AfterStarter([starter, later, home], HouseProgramPlace.Gym));
        Assert.IsNull(HouseProgramRules.AfterStarter([], HouseProgramPlace.Gym));
    }

    private static TraineeOfferAnswerFact Answer(TraineeOfferKind kind, Guid subjectId, DateOnly on) => new(kind, subjectId, on);

    private static TraineeOfferFacts Pro(TraineeOfferAnswerFact[]? answers = null) =>
        new(Today, TraineeOfferStanding.Pro, Plan, false, TraineeStarterStanding.None, null, false, answers ?? []);

    private static TraineeOfferFacts Free(TraineeStarterStanding starter, TraineeOfferAnswerFact[]? answers = null) =>
        new(Today, TraineeOfferStanding.Free, null, false, starter, After, true, answers ?? []);

    private static StarterWeekReading Reading(int? programWeek, int weekCount, int doneCount, int sessionCount, bool finished, DateOnly? finishedOn) =>
        new(
            Today,
            false,
            programWeek,
            weekCount,
            0,
            0,
            [],
            null,
            null,
            false,
            null,
            null,
            false,
            doneCount,
            sessionCount,
            finished,
            null,
            finishedOn,
            [],
            null);

    private static HouseProgramShelfEntry Entry(
        string name,
        bool startsHere = false,
        HouseProgramPlace? place = null,
        string? run = null,
        int? position = null) =>
        new(Guid.NewGuid(), name, run, run, position, null, startsHere, place, false);
}
