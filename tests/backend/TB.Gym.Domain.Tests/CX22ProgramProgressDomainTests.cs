using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX22a (TRN-050, the lead's calls L279 and L281): `ProgramProgress` v1, fixed reference cases. A
/// line is one lift in one unit, or one lift with no weight; a workout's mark is its strongest row there (`SetStrength` v1,
/// the heavier on a tie; with no weight the most reps); a line two workouts or more hold gives its first, its last and its
/// best (the earliest on a tie), whether the last stands above the first, and the one headline a finish says. Every load is
/// in kilograms unless said.
/// </summary>
[TestClass]
public sealed class CX22ProgramProgressDomainTests
{
    private static readonly Guid Squat = Guid.Parse("30000000-0000-0000-0000-00000000c221");
    private static readonly Guid Row = Guid.Parse("30000000-0000-0000-0000-00000000c222");
    private static readonly Guid PushUp = Guid.Parse("30000000-0000-0000-0000-00000000c223");
    private static readonly Guid Press = Guid.Parse("30000000-0000-0000-0000-00000000c224");
    private static readonly DateOnly Day1 = new(2026, 12, 3);
    private static readonly bool[] TheFirst = [true, false, false];
    private static readonly bool[] TheSecond = [false, true, false];

    private static readonly Guid[] Workouts =
    [
        Guid.Parse("40000000-0000-0000-0000-00000000c221"),
        Guid.Parse("40000000-0000-0000-0000-00000000c222"),
        Guid.Parse("40000000-0000-0000-0000-00000000c223"),
        Guid.Parse("40000000-0000-0000-0000-00000000c224"),
        Guid.Parse("40000000-0000-0000-0000-00000000c225"),
    ];

    [TestMethod]
    public void CX22TheRuleIsNamedAndVersioned()
    {
        Assert.AreEqual(("ProgramProgress", 1), (ProgramProgress.Key, ProgramProgress.Version));
    }

    [TestMethod]
    public void CX22ALiftInThreeWorkoutsWhoseMiddleIsTheStrongestGivesFirstLastAndBestAsLogged()
    {
        var line = ProgramProgress.Read(
        [
            Kg(0, 1, Squat, 5, 60m),
            Kg(0, 1, Squat, 8, 50m),
            Kg(1, 1, Squat, 5, 70m),
            Kg(2, 1, Squat, 5, 65m),
        ]).Single();

        // 60 × 5 (70) is stronger than 50 × 8 (63.333) in the first workout.
        Assert.AreEqual(
            (new RecordLine(Squat, TrainingLoadUnit.Kilogram), Mark(0, 5, 60m), Mark(2, 5, 65m), Mark(1, 5, 70m), true, true, true),
            (line.Line, line.First, line.Last, line.Best, line.Stronger, line.BestStandsApart, line.Headline));
    }

    [TestMethod]
    public void CX22ALiftInOneWorkoutHasNothingToStandAgainst()
    {
        Assert.IsEmpty(ProgramProgress.Read([Kg(0, 1, Squat, 5, 60m), Kg(0, 1, Squat, 3, 70m)]));
        Assert.IsEmpty(ProgramProgress.Read([]));
    }

    [TestMethod]
    public void CX22KilogramsAndPoundsAreTwoLinesEachNeedingItsOwnTwoWorkouts()
    {
        List<ProgramProgressRow> rows =
        [
            Kg(0, 1, Squat, 5, 60m),
            Lb(1, 1, Squat, 5, 135m),
            Kg(2, 1, Squat, 5, 62.5m),
        ];

        // 135 lb is never read against 60 kg: the kilograms' line stands on its own two workouts, pounds hold one.
        var kilograms = ProgramProgress.Read(rows).Single();
        Assert.AreEqual(
            (new RecordLine(Squat, TrainingLoadUnit.Kilogram), Mark(0, 5, 60m), Mark(2, 5, 62.5m), true),
            (kilograms.Line, kilograms.First, kilograms.Last, kilograms.Stronger));

        rows.Add(Lb(3, 1, Squat, 5, 140m));
        var lines = ProgramProgress.Read(rows);
        CollectionAssert.AreEqual(
            new[] { new RecordLine(Squat, TrainingLoadUnit.Kilogram), new RecordLine(Squat, TrainingLoadUnit.Pound) },
            lines.Select(item => item.Line).ToArray());
        Assert.AreEqual((Mark(1, 5, 135m), Mark(3, 5, 140m), true), (lines[1].First, lines[1].Last, lines[1].Stronger));
    }

    [TestMethod]
    public void CX22ALiftWithNoWeightIsReadByReps()
    {
        var line = ProgramProgress.Read(
        [
            Reps(0, 1, PushUp, 12),
            Reps(0, 1, PushUp, 10),
            Reps(1, 1, PushUp, 15),
        ]).Single();

        Assert.AreEqual(
            (new RecordLine(PushUp, null), Mark(0, 12, null), Mark(1, 15, null), true, false),
            (line.Line, line.First, line.Last, line.Stronger, line.BestStandsApart));
        Assert.AreEqual(Mark(1, 15, null), line.Best);
    }

    [TestMethod]
    public void CX22TwoRowsEqualBySetStrengthMarkTheHeavier()
    {
        // 93.75 × 2 is 100 by `SetStrength` v1, as 100 × 1 is: the heavier set is the workout's mark, both ways round.
        Assert.AreEqual(SetStrength.Of(100m, 1), SetStrength.Of(93.75m, 2));
        var line = ProgramProgress.Read(
        [
            Kg(0, 1, Squat, 2, 93.75m),
            Kg(0, 1, Squat, 1, 100m),
            Kg(1, 1, Squat, 1, 100m),
            Kg(1, 1, Squat, 2, 93.75m),
        ]).Single();

        Assert.AreEqual((Mark(0, 1, 100m), Mark(1, 1, 100m), false), (line.First, line.Last, line.Stronger));

        // And 100 × 1 after 93.75 × 2 stands above it: the same strength, a heavier load.
        Assert.IsTrue(ProgramProgress.Read([Kg(0, 1, Squat, 2, 93.75m), Kg(1, 1, Squat, 1, 100m)]).Single().Stronger);
    }

    [TestMethod]
    public void CX22TwoWorkoutsOnOneDayStandInTheOrderTheyWereFinished()
    {
        var morning = new ProgramProgressRow(
            Workouts[3], Day1, At(Day1, 8), 1, new RecordRow(new RecordLine(Squat, TrainingLoadUnit.Kilogram), 5, 60m));
        var evening = new ProgramProgressRow(
            Workouts[0], Day1, At(Day1, 19), 1, new RecordRow(new RecordLine(Squat, TrainingLoadUnit.Kilogram), 5, 62.5m));

        // The evening's workout has the lower id, yet the morning's was finished first.
        var line = ProgramProgress.Read([evening, morning]).Single();
        Assert.AreEqual(
            (Workouts[3], Workouts[0], true),
            (line.First.WorkoutId, line.Last.WorkoutId, line.Stronger));
    }

    [TestMethod]
    public void CX22ALastEqualToTheFirstOrLighterIsNotStrongerAndALighterLastWeekKeepsItsBest()
    {
        var same = ProgramProgress.Read([Kg(0, 1, Squat, 5, 60m), Kg(1, 1, Squat, 5, 60m)]).Single();
        Assert.AreEqual((false, false, Mark(0, 5, 60m)), (same.Stronger, same.BestStandsApart, same.Best));

        // 70, 75, 80 then 65 per cent of a 140 kg max: 98, 105, 112, 91.
        var deload = ProgramProgress.Read(
        [
            Kg(0, 1, Squat, 5, 98m),
            Kg(1, 1, Squat, 5, 105m),
            Kg(2, 1, Squat, 5, 112m),
            Kg(3, 1, Squat, 5, 91m),
        ]).Single();
        Assert.AreEqual(
            (Mark(0, 5, 98m), Mark(3, 5, 91m), Mark(2, 5, 112m), false, true, false),
            (deload.First, deload.Last, deload.Best, deload.Stronger, deload.BestStandsApart, deload.Headline));

        // A best tied later is the earliest, and a best equal to the last does not stand apart.
        var tie = ProgramProgress.Read([Kg(0, 1, Squat, 5, 60m), Kg(1, 1, Squat, 5, 70m), Kg(2, 1, Squat, 5, 70m)]).Single();
        Assert.AreEqual((Mark(1, 5, 70m), false, true), (tie.Best, tie.BestStandsApart, tie.Stronger));
    }

    [TestMethod]
    public void CX22LinesComeInTheOrderTheRunFirstMetThem()
    {
        var lines = ProgramProgress.Read(
        [
            Kg(0, 2, Row, 8, 30m),
            Kg(0, 1, Squat, 5, 60m),
            Kg(1, 1, Press, 5, 40m),
            Reps(1, 3, PushUp, 10),
            Kg(1, 2, Squat, 5, 62.5m),
            Kg(1, 3, Row, 8, 32.5m),
            Kg(2, 1, Press, 5, 42.5m),
            Reps(2, 1, PushUp, 12),
        ]);

        // Workout 1: the squat at place 1, the row at place 2; workout 2 met the press, then the push-up.
        CollectionAssert.AreEqual(
            new[] { Squat, Row, Press, PushUp },
            lines.Select(item => item.Line.ExerciseId).ToArray());
    }

    [TestMethod]
    public void CX22TheHeadlineIsFromTheLastWorkoutFirstThenFromTheRunThenNone()
    {
        List<ProgramProgressRow> rows =
        [
            Kg(0, 1, Squat, 5, 60m),
            Kg(0, 2, Row, 8, 30m),
            Kg(1, 1, Squat, 5, 65m),
            Kg(2, 1, Press, 5, 40m),
            Kg(2, 2, Row, 8, 35m),
            Kg(3, 1, Press, 5, 40m),
            Kg(3, 2, Row, 8, 32.5m),
        ];

        // The last workout holds the press (a tie) and the row (stronger than its first): the row, though the squat is first.
        var lines = ProgramProgress.Read(rows);
        CollectionAssert.AreEqual(new[] { Squat, Row, Press }, lines.Select(item => item.Line.ExerciseId).ToArray());
        CollectionAssert.AreEqual(TheSecond, lines.Select(item => item.Headline).ToArray());

        // With no line stronger in the run's last finished workout (one that counted no set here), the first of the run.
        var fromRun = ProgramProgress.Read(rows, Workouts[4]);
        CollectionAssert.AreEqual(TheFirst, fromRun.Select(item => item.Headline).ToArray());

        // With the row's last lighter than its first and the squat done once, no line ended stronger: no headline.
        var none = ProgramProgress.Read([Kg(0, 1, Squat, 5, 60m), Kg(0, 2, Row, 8, 30m), Kg(1, 2, Row, 8, 27.5m)]);
        Assert.AreEqual((1, false, false), (none.Count, none[0].Stronger, none[0].Headline));
    }

    private static ProgramProgressRow Kg(int workout, int place, Guid exerciseId, int repetitions, decimal load) =>
        RowOf(workout, place, new RecordRow(new RecordLine(exerciseId, TrainingLoadUnit.Kilogram), repetitions, load));

    private static ProgramProgressRow Lb(int workout, int place, Guid exerciseId, int repetitions, decimal load) =>
        RowOf(workout, place, new RecordRow(new RecordLine(exerciseId, TrainingLoadUnit.Pound), repetitions, load));

    private static ProgramProgressRow Reps(int workout, int place, Guid exerciseId, int repetitions) =>
        RowOf(workout, place, new RecordRow(new RecordLine(exerciseId, null), repetitions, null));

    /// <summary>Workout n is done n days after day 1, finished at noon.</summary>
    private static ProgramProgressRow RowOf(int workout, int place, RecordRow row) =>
        new(Workouts[workout], Day1.AddDays(workout), At(Day1.AddDays(workout), 12), place, row);

    private static ProgramProgressMark Mark(int workout, int repetitions, decimal? load) =>
        new(Workouts[workout], Day1.AddDays(workout), repetitions, load);

    private static DateTimeOffset At(DateOnly day, int hour) => new(day.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.Zero);
}
