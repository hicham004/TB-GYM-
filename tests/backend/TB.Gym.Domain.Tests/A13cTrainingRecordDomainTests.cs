using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// Audit batch A13c (BEB-2): Coach Today asks the database for each workout's grouped earlier bests instead of
/// reading every earlier set (the record reader every read shares since T12a). The record rule (`StrengthRecords` v2)
/// answers the same from those bests as from the sets themselves.
/// </summary>
[TestClass]
public sealed class A13cTrainingRecordDomainTests
{
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-0000000013c1");
    private static readonly Guid BenchId = Guid.Parse("30000000-0000-0000-0000-0000000013c2");
    private static readonly Guid RowId = Guid.Parse("30000000-0000-0000-0000-0000000013c3");

    [TestMethod]
    public void TheGroupedEarlierBestsGiveTheRecordsTheEarlierSetsGive()
    {
        PerformedSet[] earlier =
        [
            Set(SquatId, 5, 80m, TrainingLoadUnit.Kilogram),
            Set(SquatId, 5, 85m, TrainingLoadUnit.Kilogram),
            Set(SquatId, 3, 95m, TrainingLoadUnit.Kilogram),
            Set(SquatId, 5, 150m, TrainingLoadUnit.Pound),
            Set(BenchId, 8, 60m, TrainingLoadUnit.Kilogram),
            // Not done, or missing a number: never a best.
            Set(BenchId, 8, 100m, TrainingLoadUnit.Kilogram, isCompleted: false),
            new(Guid.NewGuid(), BenchId, null, 100m, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 8, null, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 8, 100m, null, true),
        ];
        var tie = Set(SquatId, 5, 85m, TrainingLoadUnit.Kilogram);
        var heavier = Set(SquatId, 5, 87.5m, TrainingLoadUnit.Kilogram);
        var sameAgain = Set(SquatId, 5, 87.5m, TrainingLoadUnit.Kilogram);
        var heavierStill = Set(SquatId, 5, 90m, TrainingLoadUnit.Kilogram);
        var lighterTriple = Set(SquatId, 3, 92.5m, TrainingLoadUnit.Kilogram);
        // 152.5 lb is far less than 87.5 kg, yet a record in pounds: the units are never compared.
        var pounds = Set(SquatId, 5, 152.5m, TrainingLoadUnit.Pound);
        var notDone = Set(BenchId, 8, 70m, TrainingLoadUnit.Kilogram, isCompleted: false);
        var bench = Set(BenchId, 8, 62.5m, TrainingLoadUnit.Kilogram);
        var firstRow = Set(RowId, 10, 40m, TrainingLoadUnit.Kilogram);
        var emptyRow = Set(RowId, 12, 0m, TrainingLoadUnit.Kilogram);
        PerformedSet[] workout = [tie, heavier, sameAgain, heavierStill, lighterTriple, pounds, notDone, bench, firstRow, emptyRow];

        var fromSets = StrengthRecords.Of(workout, earlier);
        // What the database hands over: the heaviest load at each lift, line and rep count.
        var rows = earlier.Select(StrengthRecords.RowOf).OfType<RecordRow>()
            .GroupBy(item => (item.Line, item.Repetitions))
            .Select(group => new RecordRow(group.Key.Line, group.Key.Repetitions, group.Max(item => item.Load)));
        var bests = StrengthRecords.Bests(rows);
        var fromBests = StrengthRecords.Of(workout, bests);

        // The squat's best is 95 × 3 (104.500): 90 × 5 (105.000) is the first set stronger. Rows start their lines.
        CollectionAssert.AreEqual(
            new[]
            {
                new SetRecord(heavierStill.SetId, WorkoutRecordKind.StrongestSet, 105m),
                new SetRecord(pounds.SetId, WorkoutRecordKind.StrongestSet, 177.917m),
                new SetRecord(bench.SetId, WorkoutRecordKind.StrongestSet, 79.167m),
            },
            fromSets.ToArray(),
            "A tie, a lighter or weaker set, a set not done, a first row and no weight are not records.");
        CollectionAssert.AreEqual(fromSets.ToArray(), fromBests.ToArray());

        // The bests themselves: per lift and unit the strongest set and heaviest load, and with no weight the most reps.
        Assert.HasCount(4, bests);
        Assert.AreEqual(new RecordBest(104.5m, 95m, 0), bests[new RecordLine(SquatId, TrainingLoadUnit.Kilogram)]);
        Assert.AreEqual(new RecordBest(175m, 150m, 0), bests[new RecordLine(SquatId, TrainingLoadUnit.Pound)]);
        Assert.AreEqual(new RecordBest(76m, 60m, 0), bests[new RecordLine(BenchId, TrainingLoadUnit.Kilogram)]);
        Assert.AreEqual(new RecordBest(0m, 0m, 8), bests[new RecordLine(BenchId, null)], "8 reps typed with no load.");
    }

    [TestMethod]
    public void WithNoEarlierBestTheWorkoutIsTheStartingLineAndTheBestsAreNotChanged()
    {
        var first = Set(SquatId, 5, 60m, TrainingLoadUnit.Kilogram);
        var second = Set(SquatId, 5, 62.5m, TrainingLoadUnit.Kilogram);
        var bests = new Dictionary<RecordLine, RecordBest>();

        Assert.IsEmpty(StrengthRecords.Of([first, second], bests));
        Assert.IsEmpty(bests, "Reading a workout never changes the bests it was given.");
    }

    private static PerformedSet Set(
        Guid exerciseId,
        int repetitions,
        decimal load,
        TrainingLoadUnit unit,
        bool isCompleted = true) =>
        new(Guid.NewGuid(), exerciseId, repetitions, load, unit, isCompleted);
}
