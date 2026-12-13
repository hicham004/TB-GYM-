using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX14a, its CX14a2 half: what `StarterWeek` 2.0 (TRN-039) gives the bar (the held program week's
/// sessions on their days, the day that week was done) and the finish (a session's letter and whether it came back), and
/// the week's standing against the person's own target (PRG-009, R11) for a program and a logger. Fixed reference dates:
/// the house week runs Monday to Sunday from Monday 7 December 2026; the starter is two weeks of Day A (written for its
/// week's Monday) and Day B (its Thursday), followed on Monday 7 December with Monday and Thursday chosen.
/// </summary>
[TestClass]
public sealed class CX14a2WeekStandingDomainTests
{
    private static readonly DateOnly SundayDec6 = new(2026, 12, 6);
    private static readonly DateOnly MondayDec7 = new(2026, 12, 7);
    private static readonly DateOnly TuesdayDec8 = new(2026, 12, 8);
    private static readonly DateOnly WednesdayDec9 = new(2026, 12, 9);
    private static readonly DateOnly ThursdayDec10 = new(2026, 12, 10);
    private static readonly DateOnly FridayDec11 = new(2026, 12, 11);
    private static readonly DateOnly MondayDec14 = new(2026, 12, 14);
    private static readonly DateOnly TuesdayDec15 = new(2026, 12, 15);
    private static readonly DateOnly ThursdayDec17 = new(2026, 12, 17);

    private static readonly DayOfWeek[] MondayThursday = [DayOfWeek.Monday, DayOfWeek.Thursday];

    private static readonly Guid A1 = Id(1, 0);
    private static readonly Guid B1 = Id(1, 1);
    private static readonly Guid A2 = Id(2, 0);
    private static readonly Guid B2 = Id(2, 1);

    private static readonly StarterWeekSession[] TwoWeeks = [new(A1, 1, 0), new(B1, 1, 3), new(A2, 2, 0), new(B2, 2, 3)];

    // ---------- the bar's pairs and the week done ----------

    [TestMethod]
    public void CX14a2TheHeldWeeksSessionsStandOnTheirDaysAndTheWeekIsDoneOnTheLastOnesDay()
    {
        AssertPairs(Read(MondayDec7), (A1, "A", MondayDec7, false, false), (B1, "B", ThursdayDec10, false, false));
        Assert.IsNull(Read(MondayDec7).WeekDoneOn);

        // Day A done on its day, Day B done early on Tuesday: both stand where they were done; the week is done that day.
        var done = Read(WednesdayDec9, Done((A1, MondayDec7), (B1, TuesdayDec8)));
        AssertPairs(done, (A1, "A", MondayDec7, true, false), (B1, "B", TuesdayDec8, true, false));
        Assert.AreEqual((DateOnly?)TuesdayDec8, done.WeekDoneOn);
    }

    [TestMethod]
    public void CX14a2ASessionCarriedIntoANewWeekStandsThereAndOneDoneLastWeekHasNoDay()
    {
        // Day B missed in the first week: the next holds week 1 again, Day A done last week with no day, Day B on Monday.
        var carried = Read(MondayDec14, Done((A1, MondayDec7)));
        Assert.AreEqual((int?)1, carried.ProgramWeek);
        AssertPairs(carried, (A1, "A", null, true, false), (B1, "B", MondayDec14, false, false));
        Assert.IsNull(carried.WeekDoneOn);

        // Done on Tuesday: the week is done that day.
        Assert.AreEqual((DateOnly?)TuesdayDec15, Read(TuesdayDec15, Done((A1, MondayDec7), (B1, TuesdayDec15))).WeekDoneOn);
    }

    [TestMethod]
    public void CX14a2AMovedSessionIsMarkedAndAPausedWeekIsNeverDone()
    {
        AssertPairs(
            Read(MondayDec7, moves: Moves((B1, FridayDec11))),
            (A1, "A", MondayDec7, false, false),
            (B1, "B", FridayDec11, false, true));

        // A paused week places nothing: no day for either, and never done, even with both done from their pages.
        var paused = Read(ThursdayDec10, Done((A1, MondayDec7), (B1, ThursdayDec10)), paused: [MondayDec7]);
        AssertPairs(paused, (A1, "A", MondayDec7, true, false), (B1, "B", ThursdayDec10, true, false));
        Assert.IsNull(paused.WeekDoneOn);
        AssertPairs(Read(MondayDec7, paused: [MondayDec7]), (A1, "A", null, false, false), (B1, "B", null, false, false));
    }

    [TestMethod]
    public void CX14a2AWeekBeforeTheStartDaysPlacesNothingAndOnceEverySessionIsDoneTheBarHasNoWeek()
    {
        // Followed for next Monday: this week places nothing and holds week 1 with no day.
        var before = StarterWeek.Read(Input(SundayDec6, startsOn: MondayDec7));
        AssertPairs(before, (A1, "A", null, false, false), (B1, "B", null, false, false));
        Assert.IsNull(before.WeekDoneOn);

        // Everything done before this week: no program week, no pairs.
        var all = Read(MondayDec14.AddDays(7), Done((A1, MondayDec7), (B1, ThursdayDec10), (A2, MondayDec14), (B2, ThursdayDec17)));
        Assert.AreEqual(((int?)null, 0, (DateOnly?)null), (all.ProgramWeek, all.WeekSessions.Count, all.WeekDoneOn));
    }

    // ---------- the finish ----------

    [TestMethod]
    public void CX14a2AFinishNamesTheLetterAndCameBackOnlyForASessionStillHereOrCarried()
    {
        // On its day, and early: not back.
        Assert.AreEqual(new StarterSessionFinishReading("A", false), Finish(MondayDec7, A1, (A1, MondayDec7)));
        Assert.AreEqual(new StarterSessionFinishReading("B", false), Finish(TuesdayDec8, B1, (A1, MondayDec7), (B1, TuesdayDec8)));

        // Still here: placed Thursday, done Friday.
        Assert.AreEqual(new StarterSessionFinishReading("B", true), Finish(FridayDec11, B1, (A1, MondayDec7), (B1, FridayDec11)));

        // Carried: missed in the first week, done on the Monday the next week placed it on.
        Assert.AreEqual(new StarterSessionFinishReading("B", true), Finish(MondayDec14, B1, (A1, MondayDec7), (B1, MondayDec14)));

        // Week 2's Day A on its day after a whole first week: not back.
        Assert.AreEqual(
            new StarterSessionFinishReading("A", false),
            Finish(MondayDec14, A2, (A1, MondayDec7), (B1, ThursdayDec10), (A2, MondayDec14)));

        // A session the starter does not hold.
        Assert.IsNull(StarterWeek.ReadFinish(Input(MondayDec7), Guid.NewGuid()));
    }

    // ---------- the standing ----------

    [TestMethod]
    public void CX14a2AStartersStandingIsItsHeldWeekNamedByTheRule()
    {
        var standing = WeekStanding.Starter(Read(FridayDec11, Done((A1, MondayDec7), (B1, FridayDec11))), "Full Body Starter");
        Assert.AreEqual(
            (WeekStandingKind.Starter, (int?)2, 2, (DateOnly?)FridayDec11, false, "Full Body Starter", (int?)1, (int?)2, StarterWeek.Key, StarterWeek.Version),
            (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.Paused, standing.ProgramName, standing.Week,
                standing.Weeks, standing.Rule, standing.RuleVersion));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("A", MondayDec7, true, false), new ClientWeekPairView("B", FridayDec11, true, false) },
            standing.Pairs.ToArray());
        Assert.ThrowsExactly<ArgumentException>(() => WeekStanding.Starter(
            Read(MondayDec14.AddDays(7), Done((A1, MondayDec7), (B1, ThursdayDec10), (A2, MondayDec14), (B2, ThursdayDec17))),
            "Full Body Starter"));
    }

    [TestMethod]
    public void CX14a2AProgramsStandingLettersTheWeeksSessionsAndIsDoneOnTheLastOnesDay()
    {
        // Three sessions of one program week (CX47a's arguments: today, and each session's week, place and program).
        var open = WeekStanding.Program("Strength Base", 2, 6, MondayDec7, MondayDec7,
            [new(MondayDec7, MondayDec7, 2, 0, true), new(WednesdayDec9, null, 2, 1, true), new(FridayDec11, null, 2, 2, true)]);
        Assert.AreEqual(
            (WeekStandingKind.Program, (int?)3, 1, (DateOnly?)null, "Strength Base", (int?)2, (int?)6, (string?)null),
            (open.Kind, open.Target, open.Done, open.DoneOn, open.ProgramName, open.Week, open.Weeks, open.Rule));
        CollectionAssert.AreEqual(
            new[]
            {
                new ClientWeekPairView("A", MondayDec7, true, false),
                new ClientWeekPairView("B", WednesdayDec9, false, false),
                new ClientWeekPairView("C", FridayDec11, false, false),
            },
            open.Pairs.ToArray());

        // Wednesday's done late on Thursday, Friday's done early last week: done on Thursday, the early one with no day.
        var done = WeekStanding.Program("Strength Base", 2, 6, FridayDec11, MondayDec7,
            [new(MondayDec7, MondayDec7, 2, 0, true), new(WednesdayDec9, ThursdayDec10, 2, 1, true), new(FridayDec11, SundayDec6, 2, 2, true)]);
        Assert.AreEqual((3, (DateOnly?)ThursdayDec10), (done.Done, done.DoneOn));
        CollectionAssert.AreEqual(
            new DateOnly?[] { MondayDec7, ThursdayDec10, null },
            done.Pairs.Select(item => item.Day).ToArray());

        // Nothing planned this week: nothing to reach.
        var empty = WeekStanding.Program("Strength Base", 3, 6, MondayDec14, MondayDec14, []);
        Assert.AreEqual(((int?)0, 0, (DateOnly?)null, 0), (empty.Target, empty.Done, empty.DoneOn, empty.Pairs.Count));
    }

    [TestMethod]
    public void CX14a2ALoggersStandingCountsDaysOnceAndIsDoneOnTheDayTheTargetIsReached()
    {
        var two = WeekStanding.Logger(3, [MondayDec7, MondayDec7, WednesdayDec9]);
        Assert.AreEqual(
            (WeekStandingKind.Logger, (int?)3, 2, (DateOnly?)null, (string?)null, (int?)null, 0),
            (two.Kind, two.Target, two.Done, two.DoneOn, two.ProgramName, two.Week, two.Pairs.Count));

        // The third day reaches it; a fourth keeps the day it was reached.
        Assert.AreEqual((DateOnly?)FridayDec11, WeekStanding.Logger(3, [FridayDec11, MondayDec7, WednesdayDec9]).DoneOn);
        var four = WeekStanding.Logger(3, [MondayDec7, WednesdayDec9, FridayDec11, TuesdayDec8]);
        Assert.AreEqual((4, (DateOnly?)WednesdayDec9), (four.Done, four.DoneOn));

        // "Not sure yet", or no answer: counted, never reached.
        var unsure = WeekStanding.Logger(null, [MondayDec7, TuesdayDec8]);
        Assert.AreEqual(((int?)null, 2, (DateOnly?)null), (unsure.Target, unsure.Done, unsure.DoneOn));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => WeekStanding.Logger(0, []));
    }

    private static Guid Id(int week, int place) => new(week, (short)place, 0, new byte[8]);

    private static StarterWeekFinish[] Done(params (Guid Session, DateOnly On)[] finishes) =>
        [.. finishes.Select(item => new StarterWeekFinish(item.Session, item.On))];

    private static Dictionary<Guid, DateOnly> Moves(params (Guid Session, DateOnly To)[] moves) =>
        moves.ToDictionary(item => item.Session, item => item.To);

    private static StarterWeekInput Input(
        DateOnly today,
        StarterWeekFinish[]? done = null,
        DateOnly[]? paused = null,
        Dictionary<Guid, DateOnly>? moves = null,
        DateOnly? startsOn = null) =>
        new(today, DayOfWeek.Monday, startsOn ?? MondayDec7, MondayThursday, TwoWeeks, done ?? [], paused ?? [],
            moves ?? new Dictionary<Guid, DateOnly>());

    private static StarterWeekReading Read(
        DateOnly today,
        StarterWeekFinish[]? done = null,
        DateOnly[]? paused = null,
        Dictionary<Guid, DateOnly>? moves = null) =>
        StarterWeek.Read(Input(today, done, paused, moves));

    private static StarterSessionFinishReading? Finish(DateOnly today, Guid session, params (Guid Session, DateOnly On)[] done) =>
        StarterWeek.ReadFinish(Input(today, Done(done)), session);

    private static void AssertPairs(StarterWeekReading reading, params (Guid Session, string Letter, DateOnly? Day, bool Done, bool Moved)[] expected) =>
        CollectionAssert.AreEqual(
            expected,
            reading.WeekSessions.Select(item => (item.SessionId, item.Letter, item.Day, item.Done, item.Moved)).ToArray(),
            string.Join(", ", reading.WeekSessions.Select(item => $"{item.Letter} {item.Day:ddd d} {item.Done} {item.Moved}")));
}
