using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX21a (TRN-048, the lead's calls L249 to L251): `LiftStall` 1.0, fixed reference cases. A lift
/// is stalled when its three newest workouts among the ten newest each hold it with no record, none of them started it,
/// and its strongest set is the same in all three; the candidates are the newest workout's weighted lines of the lifts
/// that count, in its order. Every load is in kilograms unless said. The marks each workout carries are the ones
/// `StrengthRecords` 2 gives it against the workouts before it, as the reader reads them.
/// </summary>
[TestClass]
public sealed class CX21aLiftStallDomainTests
{
    private static readonly Guid Bench = Guid.Parse("30000000-0000-0000-0000-0000000c21a1");
    private static readonly Guid Row = Guid.Parse("30000000-0000-0000-0000-0000000c21a2");
    private static readonly Guid Plank = Guid.Parse("30000000-0000-0000-0000-0000000c21a3");
    private static readonly Guid Curl = Guid.Parse("30000000-0000-0000-0000-0000000c21a4");
    private static readonly IReadOnlySet<Guid> Counting = new HashSet<Guid> { Bench, Row, Plank };

    [TestMethod]
    public void CX21aTheRuleIsNamedAndVersioned()
    {
        Assert.AreEqual(("LiftStall", "1.0", 3, 10), (LiftStall.Key, LiftStall.Version, LiftStall.Workouts, LiftStall.Window));
    }

    [TestMethod]
    public void CX21aAStallNeedsThreeWorkoutsAtTheSameSetAfterTheLastRecord()
    {
        // 62.5 × 6 starts the line, 65 × 6 is a PR, then 65 × 6 ties three more times.
        List<Lifted[]> history = [[Kg(Bench, 6, 62.5m)], [Kg(Bench, 6, 65m)], [Kg(Bench, 6, 65m)], [Kg(Bench, 6, 65m)]];
        Assert.IsNull(Read(history), "The second tie still counts the PR among the three.");

        history.Add([Kg(Bench, 6, 65m)]);
        Assert.AreEqual(new LiftStallReading(new RecordLine(Bench, TrainingLoadUnit.Kilogram), 6, 65m), Read(history));
    }

    [TestMethod]
    public void CX21aAHeaviestWeightInTheMiddleWorkoutIsARecordSoNoStall()
    {
        List<Lifted[]> history =
        [
            [Kg(Bench, 6, 62.5m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m), Kg(Bench, 1, 70m)],
            [Kg(Bench, 6, 65m)],
        ];

        Assert.IsNull(Read(history), "70 × 1 is a heaviest weight (its 70 is below 65 × 6's 78): a record.");
    }

    [TestMethod]
    public void CX21aTopSetsThatDifferAreNoStall()
    {
        List<Lifted[]> history =
        [
            [Kg(Bench, 6, 70m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 5, 65m)],
        ];

        Assert.IsNull(Read(history));
    }

    [TestMethod]
    public void CX21aTheWorkoutThatStartedTheLineIsNeverOneOfTheThree()
    {
        List<Lifted[]> history = [[Kg(Bench, 6, 65m)], [Kg(Bench, 6, 65m)], [Kg(Bench, 6, 65m)]];
        Assert.IsNull(Read(history));

        history.Add([Kg(Bench, 6, 65m)]);
        Assert.AreEqual(6, Read(history)!.Repetitions);
    }

    [TestMethod]
    public void CX21aOfTwoSetsOfEqualStrengthTheHeavierIsTheStrongest()
    {
        // 60 × 9 and 65 × 6 are both 78.000: the heavier one, though it comes second.
        var both = new[] { Kg(Bench, 9, 60m), Kg(Bench, 6, 65m) };
        Assert.AreEqual(SetStrength.Of(60m, 9), SetStrength.Of(65m, 6));
        List<Lifted[]> history = [[Kg(Bench, 9, 60m), Kg(Bench, 6, 65m)], both, both, both];

        Assert.AreEqual(new LiftStallReading(new RecordLine(Bench, TrainingLoadUnit.Kilogram), 6, 65m), Read(history));
    }

    [TestMethod]
    public void CX21aPoundsAfterKilogramsAreTwoLinesAndNeitherStallsOnTheOthersWorkouts()
    {
        List<Lifted[]> history =
        [
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Lb(Bench, 6, 145m)],
            [Lb(Bench, 6, 145m)],
            [Lb(Bench, 6, 145m)],
        ];

        Assert.IsNull(Read(history), "Pounds started in the fourth workout; kilograms are not in the newest.");
    }

    [TestMethod]
    public void CX21aASetWithNoWeightAndALiftThatDoesNotCountAreNeverCandidatesAndTheNextIsRead()
    {
        // The newest workout's order: a plank with no weight, a curl that does not count, then the row, stalled.
        Lifted[] workout = [new(Plank, null, 60, null), Kg(Curl, 10, 12.5m), Kg(Row, 8, 50m)];
        List<Lifted[]> history = [workout, workout, workout, workout];

        Assert.AreEqual(new LiftStallReading(new RecordLine(Row, TrainingLoadUnit.Kilogram), 8, 50m), Read(history));
        Assert.AreEqual(
            new LiftStallReading(new RecordLine(Curl, TrainingLoadUnit.Kilogram), 10, 12.5m),
            Read(history, new HashSet<Guid> { Curl, Row }),
            "Once it counts, the curl comes first.");
    }

    [TestMethod]
    public void CX21aOfTwoStalledLiftsTheFirstInTheNewestWorkoutsOrderIsNamed()
    {
        List<Lifted[]> history =
        [
            [Kg(Bench, 6, 65m), Kg(Row, 8, 50m)],
            [Kg(Bench, 6, 65m), Kg(Row, 8, 50m)],
            [Kg(Bench, 6, 65m), Kg(Row, 8, 50m)],
            [Kg(Row, 8, 50m), Kg(Bench, 6, 65m)],
        ];

        Assert.AreEqual(Row, Read(history)!.Line.ExerciseId);
    }

    [TestMethod]
    public void CX21aAStalledLiftTheNewestWorkoutDoesNotHoldIsNoOffer()
    {
        List<Lifted[]> history =
        [
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Bench, 6, 65m)],
            [Kg(Row, 8, 50m)],
        ];

        Assert.IsNull(Read(history));
        Assert.IsNull(LiftStall.Read([], Counting), "No workout, no stall.");
    }

    [TestMethod]
    public void CX21aTheThirdWorkoutWithTheLiftAsTheEleventhNewestIsNoStall()
    {
        // Oldest first: the bench starts its line and ties once, eight workouts of rows, then the bench twice more. Newest
        // first the bench stands first, second and eleventh: only two of the ten newest hold it.
        List<Lifted[]> history = [[Kg(Bench, 6, 65m)], [Kg(Bench, 6, 65m)]];
        for (var row = 0; row < 8; row++)
        {
            history.Add([Kg(Row, 8, 50m + row)]);
        }

        history.Add([Kg(Bench, 6, 65m)]);
        history.Add([Kg(Bench, 6, 65m)]);
        Assert.IsNull(Read(history), "The third workout with the bench is the eleventh newest.");

        // With one workout of rows fewer it is the tenth newest, and the workout that started the line the eleventh.
        history.RemoveAt(2);
        Assert.AreEqual(Bench, Read(history)!.Line.ExerciseId);
    }

    /// <summary>One set as logged: a lift, its unit (none with no weight), reps and load.</summary>
    private sealed record Lifted(Guid ExerciseId, TrainingLoadUnit? Unit, int Repetitions, decimal? Load);

    private static Lifted Kg(Guid exerciseId, int repetitions, decimal load) =>
        new(exerciseId, TrainingLoadUnit.Kilogram, repetitions, load);

    private static Lifted Lb(Guid exerciseId, int repetitions, decimal load) =>
        new(exerciseId, TrainingLoadUnit.Pound, repetitions, load);

    /// <summary>
    /// Reads `LiftStall` over workouts given oldest first, each marked by `StrengthRecords` 2 against those before it, as
    /// the reader marks them.
    /// </summary>
    private static LiftStallReading? Read(IReadOnlyList<Lifted[]> oldestFirst, IReadOnlySet<Guid>? counting = null)
    {
        var earlier = new List<PerformedSet>();
        var workouts = new List<LiftStallWorkout>();
        foreach (var lifted in oldestFirst)
        {
            var sets = lifted
                .Select(item => new PerformedSet(Guid.NewGuid(), item.ExerciseId, item.Repetitions, item.Load, item.Unit, true))
                .ToArray();
            var bests = StrengthRecords.Bests(earlier);
            workouts.Add(new LiftStallWorkout(
                Guid.NewGuid(),
                sets,
                StrengthRecords.Of(sets, bests),
                StrengthRecords.StartingLines(sets, bests)));
            earlier.AddRange(sets);
        }

        workouts.Reverse();
        return LiftStall.Read(workouts, counting ?? Counting);
    }
}
