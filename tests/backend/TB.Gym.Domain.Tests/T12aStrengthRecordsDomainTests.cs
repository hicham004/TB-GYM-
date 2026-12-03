using System.Globalization;
using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T12a (decision D10, ADR 0043): records by strength. `SetStrength` v1 ranks a set by load ×
/// (1 + reps ÷ 30), a single by its load, reps above 30 as 30, to three decimals; `StrengthRecords` v2 marks a set PR,
/// Heaviest weight or Most reps against everything finished before its workout began, the first workout of a line being
/// its starting line. The owner's example: 110 kg × 15 is a stronger performance than 120 kg × 5.
/// </summary>
[TestClass]
public sealed class T12aStrengthRecordsDomainTests
{
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-000000012a01");
    private static readonly Guid BenchId = Guid.Parse("30000000-0000-0000-0000-000000012a02");
    private static readonly Guid PullUpId = Guid.Parse("30000000-0000-0000-0000-000000012a03");

    [TestMethod]
    public void TheRuleAndTheStrengthAreNamedAndVersioned()
    {
        Assert.AreEqual(("StrengthRecords", 2), (StrengthRecords.Key, StrengthRecords.Version));
        Assert.AreEqual(("SetStrength", 1, 30), (SetStrength.Key, SetStrength.Version, SetStrength.RepetitionCeiling));
        Assert.AreEqual(
            "StrongestSet=1 HeaviestWeight=2 MostReps=3",
            string.Join(' ', Enum.GetValues<WorkoutRecordKind>().Select(kind => $"{kind}={(int)kind}")));
    }

    [TestMethod]
    [DataRow("100", 10, "133.333")]
    [DataRow("110", 15, "165.000")]
    [DataRow("120", 5, "140.000")]
    [DataRow("60", 8, "76.000")]
    [DataRow("60", 7, "74.000")]
    [DataRow("100", 5, "116.667")]
    [DataRow("112.5", 1, "112.5")]
    [DataRow("50", 30, "100.000")]
    [DataRow("50", 40, "100.000")]
    [DataRow("50", 200, "100.000")]
    [DataRow("1.375", 15, "2.063")]
    [DataRow("100.005", 7, "123.340")]
    public void ASetsStrengthIsItsLoadTimesOnePlusRepsOverThirtyToThreeDecimals(string load, int repetitions, string strength)
    {
        // A single is its load, not 1.033 times it; above 30 reps counts as 30; a midpoint rounds away from zero, and the
        // division comes last so 100.005 × 7 lands on its exact 123.3395 and rounds up.
        Assert.AreEqual(
            decimal.Parse(strength, CultureInfo.InvariantCulture),
            SetStrength.Of(decimal.Parse(load, CultureInfo.InvariantCulture), repetitions));
    }

    [TestMethod]
    public void AStrengthNeedsALoadAndAtLeastOneRep()
    {
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => SetStrength.Of(0m, 5));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => SetStrength.Of(-1m, 5));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => SetStrength.Of(60m, 0));
    }

    [TestMethod]
    public void TheOwnersExampleIsAPrAndThenAHeaviestWeight()
    {
        PerformedSet[] earlier = [Kg(SquatId, 10, 100m)];
        var fifteen = Kg(SquatId, 15, 110m);
        var five = Kg(SquatId, 5, 120m);

        // In one workout: 110 × 15 (165.000) beats 100 × 10 (133.333); 120 × 5 (140.000) is not stronger, only heavier.
        Assert.AreEqual(
            $"{fifteen.SetId} StrongestSet 165.000 | {five.SetId} HeaviestWeight -",
            Marks(StrengthRecords.Of([fifteen, five], earlier)));

        // Across workouts, the same.
        Assert.AreEqual($"{fifteen.SetId} StrongestSet 165.000", Marks(StrengthRecords.Of([fifteen], earlier)));
        Assert.AreEqual(
            $"{five.SetId} HeaviestWeight -",
            Marks(StrengthRecords.Of([five], [.. earlier, fifteen])));
    }

    [TestMethod]
    public void FewerRepsAtTheSameWeightAndASingleBelowTheEstimateAreNotPrs()
    {
        // 60 × 8 then 60 × 7: neither stronger nor heavier.
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of([Kg(SquatId, 7, 60m)], [Kg(SquatId, 8, 60m)])));

        // 112.5 × 1 after 100 × 5 (116.667): heavier, not stronger.
        var single = Kg(SquatId, 1, 112.5m);
        Assert.AreEqual(
            $"{single.SetId} HeaviestWeight -",
            Marks(StrengthRecords.Of([single], [Kg(SquatId, 5, 100m)])));
    }

    [TestMethod]
    public void FortyRepsCountAsThirty()
    {
        PerformedSet[] earlier = [Kg(SquatId, 30, 50m)];
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of([Kg(SquatId, 40, 50m)], earlier)), "A tie at 100.000.");
        var heavier = Kg(SquatId, 40, 50.5m);
        Assert.AreEqual($"{heavier.SetId} StrongestSet 101.000", Marks(StrengthRecords.Of([heavier], earlier)));
    }

    [TestMethod]
    public void TheFirstWorkoutOfALineIsItsStartingLineAndMarksNothing()
    {
        // Nothing in the first workout is a record, not even a later set beating an earlier one in it.
        PerformedSet[] first = [Kg(SquatId, 5, 100m), Kg(SquatId, 5, 110m), Kg(SquatId, 3, 130m), Bare(PullUpId, 8), Bare(PullUpId, 10)];
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of(first, Array.Empty<PerformedSet>())));

        // The next workout is read against it.
        var weaker = Kg(SquatId, 5, 115m);
        var stronger = Kg(SquatId, 5, 125m);
        var moreReps = Bare(PullUpId, 11);
        Assert.AreEqual(
            $"{stronger.SetId} StrongestSet 145.833 | {moreReps.SetId} MostReps -",
            Marks(StrengthRecords.Of([weaker, stronger, moreReps], first)),
            "115 × 5 (134.167) is weaker than the first workout's 130 × 3 (143.000); 125 × 5 (145.833) is not.");
    }

    [TestMethod]
    public void PoundsAfterKilogramsStartTheirOwnLineAndAreNeverCompared()
    {
        PerformedSet[] earlier = [Kg(SquatId, 5, 100m)];
        var pounds = Set(SquatId, 5, 300m, TrainingLoadUnit.Pound);
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of([pounds], earlier)), "The first set in pounds starts a line.");

        // Each unit is read against its own line alone.
        var morePounds = Set(SquatId, 5, 310m, TrainingLoadUnit.Pound);
        var kilograms = Kg(SquatId, 5, 101m);
        Assert.AreEqual(
            $"{morePounds.SetId} StrongestSet 361.667 | {kilograms.SetId} StrongestSet 117.833",
            Marks(StrengthRecords.Of([morePounds, kilograms], [.. earlier, pounds])));
    }

    [TestMethod]
    public void ATieIsNotARecordAndAStrongerHeavierSetIsAPrAlone()
    {
        PerformedSet[] earlier = [Kg(BenchId, 10, 100m)];
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of([Kg(BenchId, 10, 100m)], earlier)), "The same set again.");

        // 105 × 10 is both the strongest and the heaviest: one mark, PR.
        var both = Kg(BenchId, 10, 105m);
        Assert.AreEqual($"{both.SetId} StrongestSet 140.000", Marks(StrengthRecords.Of([both], earlier)));

        // Within a workout a later set must beat the earlier ones too: the second 105 × 10 ties the first.
        var again = Kg(BenchId, 10, 105m);
        Assert.AreEqual($"{both.SetId} StrongestSet 140.000", Marks(StrengthRecords.Of([both, again], earlier)));
    }

    [TestMethod]
    public void ASetWithNoWeightCountsItsRepsOnALineOfItsOwn()
    {
        // A weighted squat history, then the first squat with no weight: it starts the no-weight line.
        PerformedSet[] earlier = [Kg(SquatId, 5, 100m)];
        var firstBare = Bare(SquatId, 20);
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of([firstBare], earlier)));

        // Then more reps is Most reps; as many, or a weighted set, are judged on their own lines. A load of zero is no
        // weight, and a unit a set of reps alone still carries changes nothing.
        var more = Bare(SquatId, 21);
        var same = Bare(SquatId, 21);
        var zero = Set(SquatId, 22, 0m, TrainingLoadUnit.Kilogram);
        var withUnit = new PerformedSet(Guid.NewGuid(), SquatId, 23, null, TrainingLoadUnit.Pound, true);
        Assert.AreEqual(
            $"{more.SetId} MostReps - | {zero.SetId} MostReps - | {withUnit.SetId} MostReps -",
            Marks(StrengthRecords.Of([more, same, zero, withUnit], [.. earlier, firstBare])));
    }

    [TestMethod]
    public void UnfinishedSetsAndSetsMissingANumberAreNeverCounted()
    {
        PerformedSet[] earlier =
        [
            Kg(BenchId, 5, 60m),
            Set(BenchId, 5, 200m, TrainingLoadUnit.Kilogram, isCompleted: false),
            new(Guid.NewGuid(), BenchId, null, 200m, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 0, 200m, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 5, 200m, null, true),
        ];
        Assert.HasCount(1, StrengthRecords.Bests(earlier));
        var next = Kg(BenchId, 5, 62.5m);
        Assert.AreEqual(
            $"{next.SetId} StrongestSet 72.917",
            Marks(StrengthRecords.Of([Set(BenchId, 5, 300m, TrainingLoadUnit.Kilogram, isCompleted: false), next], earlier)));
    }

    [TestMethod]
    public void TheSetSaveAsksTheSummarysQuestionOfOneLift()
    {
        // The set save reads only the saved set's lift (WorkoutRecordsReader); the summary reads the whole workout. Lines
        // are per lift, so each set gets the same answer either way.
        PerformedSet[] earlier = [Kg(SquatId, 5, 100m), Kg(BenchId, 8, 60m), Bare(PullUpId, 8)];
        PerformedSet[] workout =
        [
            Kg(SquatId, 5, 95m), Kg(BenchId, 8, 62.5m), Kg(SquatId, 3, 115m), Bare(PullUpId, 9),
            Kg(SquatId, 5, 105m), Kg(BenchId, 6, 70m), Bare(PullUpId, 9), Kg(BenchId, 1, 75m),
        ];
        var summary = StrengthRecords.Of(workout, earlier).ToDictionary(item => item.SetId);
        foreach (var set in workout)
        {
            var save = StrengthRecords.Of(workout.Where(item => item.ExerciseId == set.ExerciseId), earlier)
                .SingleOrDefault(item => item.SetId == set.SetId);
            Assert.AreEqual(summary.GetValueOrDefault(set.SetId), save, $"{set.Repetitions} × {set.Load}");
        }

        Assert.HasCount(5, summary);
    }

    [TestMethod]
    public void GroupedRowsGiveTheBestsTheSetsGive()
    {
        PerformedSet[] earlier =
        [
            Kg(SquatId, 5, 80m), Kg(SquatId, 5, 85m), Kg(SquatId, 3, 95m), Set(SquatId, 5, 150m, TrainingLoadUnit.Pound),
            Bare(PullUpId, 8), Bare(PullUpId, 12), Set(PullUpId, 10, 0m, TrainingLoadUnit.Kilogram),
        ];
        var rows = earlier.Select(StrengthRecords.RowOf).OfType<RecordRow>()
            .GroupBy(item => (item.Line, item.Repetitions))
            .Select(group => new RecordRow(group.Key.Line, group.Key.Repetitions, group.Max(item => item.Load)));
        var fromRows = StrengthRecords.Bests(rows);
        var fromSets = StrengthRecords.Bests(earlier);

        CollectionAssert.AreEquivalent(fromSets.ToArray(), fromRows.ToArray());
        Assert.AreEqual(new RecordBest(104.5m, 95m, 0), fromSets[new RecordLine(SquatId, TrainingLoadUnit.Kilogram)]);
        Assert.AreEqual(new RecordBest(175m, 150m, 0), fromSets[new RecordLine(SquatId, TrainingLoadUnit.Pound)]);
        Assert.AreEqual(new RecordBest(0m, 0m, 12), fromSets[new RecordLine(PullUpId, null)]);
    }

    [TestMethod]
    public void TheStandingRecordsAreTheStrongestTheHeavierWhenAnotherAndTheMostReps()
    {
        var day = new DateOnly(2026, 11, 15);
        DatedRecordRow[] rows =
        [
            Dated(SquatId, TrainingLoadUnit.Kilogram, 10, 100m, day),
            Dated(SquatId, TrainingLoadUnit.Kilogram, 15, 110m, day.AddDays(2)),
            Dated(SquatId, TrainingLoadUnit.Kilogram, 5, 120m, day.AddDays(4)),
            // 165.000 again, later and heavier: a tie leaves the PR where it first stood, while the heaviest weight moves.
            Dated(SquatId, TrainingLoadUnit.Kilogram, 10, 123.75m, day.AddDays(6)),
            // The bench's strongest set is also its heaviest: no second line for it.
            Dated(BenchId, TrainingLoadUnit.Kilogram, 5, 80m, day.AddDays(1)),
            Dated(BenchId, TrainingLoadUnit.Kilogram, 8, 70m, day.AddDays(3)),
            Dated(BenchId, TrainingLoadUnit.Pound, 5, 150m, day.AddDays(5)),
            Dated(PullUpId, null, 8, null, day),
            Dated(PullUpId, null, 12, null, day.AddDays(3)),
        ];

        var standing = StrengthRecords.Standing(rows)
            .OrderBy(item => item.Line.ExerciseId).ThenBy(item => item.Line.Unit).ThenBy(item => item.Kind)
            .Select(item => string.Create(
                CultureInfo.InvariantCulture,
                $"{item.Kind} {item.Line.Unit} {item.Repetitions}x{item.Load} {item.Strength:0.000} {item.On:dd}"));
        Assert.AreEqual(
            "StrongestSet Kilogram 15x110 165.000 17 | HeaviestWeight Kilogram 10x123.75  21 | " +
            "StrongestSet Kilogram 5x80 93.333 16 | StrongestSet Pound 5x150 175.000 20 | MostReps  12x  18",
            string.Join(" | ", standing));
    }

    [TestMethod]
    public void AFirstWorkoutNamesTheLinesItStartedInKilogramsPoundsAndWithNoWeight()
    {
        // CX04: the finish says the lines a first workout started. Each line once, where its first counted set stands,
        // with its counted sets and its strongest set; kilograms and pounds of one lift are two lines.
        PerformedSet[] first =
        [
            Bare(PullUpId, 8),
            Kg(SquatId, 8, 60m),
            Bare(PullUpId, 12),
            Set(SquatId, 5, 135m, TrainingLoadUnit.Pound),
            Kg(SquatId, 8, 60m),
            Kg(SquatId, 6, 62.5m),
            Bare(PullUpId, 10),
        ];
        Assert.AreEqual(
            $"{PullUpId} - 3 12x- | {SquatId} Kilogram 3 8x60 | {SquatId} Pound 1 5x135",
            Lines(StrengthRecords.StartingLines(first, StrengthRecords.Bests(Array.Empty<PerformedSet>()))),
            "60 × 8 (76.000) is stronger than 62.5 × 6 (75.000); with no weight the most reps.");
        Assert.AreEqual(string.Empty, Marks(StrengthRecords.Of(first, Array.Empty<PerformedSet>())));
    }

    [TestMethod]
    public void ALaterWorkoutStartsNoLineThatAnEarlierOneHolds()
    {
        PerformedSet[] earlier = [Kg(SquatId, 5, 100m), Bare(PullUpId, 8)];
        PerformedSet[] next = [Kg(SquatId, 5, 90m), Kg(SquatId, 5, 105m), Bare(PullUpId, 9)];
        Assert.AreEqual(string.Empty, Lines(StrengthRecords.StartingLines(next, StrengthRecords.Bests(earlier))));

        // Pounds after kilograms start their own line, and the kilograms beside them start none.
        var pounds = Set(SquatId, 5, 225m, TrainingLoadUnit.Pound);
        Assert.AreEqual(
            $"{SquatId} Pound 1 5x225",
            Lines(StrengthRecords.StartingLines([Kg(SquatId, 5, 110m), pounds], StrengthRecords.Bests(earlier))));
    }

    [TestMethod]
    public void ASetThatDoesNotCountStartsNoLine()
    {
        PerformedSet[] none =
        [
            Set(BenchId, 5, 60m, TrainingLoadUnit.Kilogram, isCompleted: false),
            new(Guid.NewGuid(), BenchId, null, 60m, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 0, 60m, TrainingLoadUnit.Kilogram, true),
            new(Guid.NewGuid(), BenchId, 5, 60m, null, true),
        ];
        Assert.AreEqual(string.Empty, Lines(StrengthRecords.StartingLines(none, StrengthRecords.Bests(Array.Empty<PerformedSet>()))));

        // A load of zero is no weight, and an unfinished set is not counted among a line's sets.
        PerformedSet[] some = [.. none, Set(BenchId, 10, 0m, TrainingLoadUnit.Kilogram), Kg(BenchId, 5, 60m)];
        Assert.AreEqual(
            $"{BenchId} - 1 10x- | {BenchId} Kilogram 1 5x60",
            Lines(StrengthRecords.StartingLines(some, StrengthRecords.Bests(Array.Empty<PerformedSet>()))));
    }

    [TestMethod]
    public void AStartingLinesStrongestSetIsByStrengthTheHeavierOnATie()
    {
        // The owner's example in one first workout: 110 × 15 (165.000) is the line's best, not the earlier 100 × 10.
        var ten = Kg(SquatId, 10, 100m);
        var fifteen = Kg(SquatId, 15, 110m);
        var five = Kg(SquatId, 5, 120m);
        var lines = StrengthRecords.StartingLines([ten, fifteen, five], StrengthRecords.Bests(Array.Empty<PerformedSet>()));
        Assert.AreEqual($"{SquatId} Kilogram 3 15x110", Lines(lines));
        Assert.AreEqual(fifteen.SetId, lines.Single().StrongestSetId);

        // 60 × 30 and 120 × 1 are both 120.000: the heavier is the best, as the records list ranks one day's sets.
        var light = Kg(BenchId, 30, 60m);
        var single = Kg(BenchId, 1, 120m);
        Assert.AreEqual(
            $"{BenchId} Kilogram 2 1x120",
            Lines(StrengthRecords.StartingLines([light, single], StrengthRecords.Bests(Array.Empty<PerformedSet>()))));
        Assert.AreEqual(
            $"{BenchId} Kilogram 2 1x120",
            Lines(StrengthRecords.StartingLines([single, light], StrengthRecords.Bests(Array.Empty<PerformedSet>()))));

        // With no weight, the most reps; the first of equal counts.
        var twelve = Bare(PullUpId, 12);
        var again = Bare(PullUpId, 12);
        var bare = StrengthRecords.StartingLines([Bare(PullUpId, 9), twelve, again], StrengthRecords.Bests(Array.Empty<PerformedSet>()));
        Assert.AreEqual($"{PullUpId} - 3 12x-", Lines(bare));
        Assert.AreEqual(twelve.SetId, bare.Single().StrongestSetId);
    }

    [TestMethod]
    public void EverySetOnAStartingLineIsUnmarkedAndEveryOtherLineIsReadForRecords()
    {
        // A workout that starts the pounds line and the pull-up line while it beats the kilograms line: the records fall
        // on the kilograms line alone, and the starting lines are exactly the lines no earlier best holds.
        PerformedSet[] earlier = [Kg(SquatId, 5, 100m)];
        PerformedSet[] workout =
        [
            Set(SquatId, 5, 225m, TrainingLoadUnit.Pound),
            Kg(SquatId, 5, 105m),
            Bare(PullUpId, 6),
            Set(SquatId, 3, 245m, TrainingLoadUnit.Pound),
            Bare(PullUpId, 9),
        ];
        var bests = StrengthRecords.Bests(earlier);
        var lines = StrengthRecords.StartingLines(workout, bests);
        var records = StrengthRecords.Of(workout, bests);
        Assert.AreEqual(
            $"{SquatId} Pound 2 3x245 | {PullUpId} - 2 9x-",
            Lines(lines),
            "245 × 3 (269.500) is stronger than 225 × 5 (262.500).");
        Assert.AreEqual($"{workout[1].SetId} StrongestSet 122.500", Marks(records));
        var started = lines.Select(item => item.Line).ToHashSet();
        Assert.IsFalse(records.Any(record => started.Contains(StrengthRecords.LineOf(workout.Single(set => set.SetId == record.SetId))!.Value)));
        Assert.IsTrue(workout.Select(StrengthRecords.LineOf).OfType<RecordLine>()
            .All(line => started.Contains(line) != bests.ContainsKey(line)));
    }

    private static string Lines(IEnumerable<StartingLine> lines) =>
        string.Join(" | ", lines.Select(item =>
            $"{item.Line.ExerciseId} {(item.Line.Unit is { } unit ? unit.ToString() : "-")} {item.SetCount} " +
            $"{item.Repetitions}x{(item.Load is { } load ? load.ToString("0.###", CultureInfo.InvariantCulture) : "-")}"));

    private static string Marks(IEnumerable<SetRecord> records) =>
        string.Join(" | ", records.Select(item =>
            $"{item.SetId} {item.Kind} {(item.Strength is { } strength ? strength.ToString("0.000", CultureInfo.InvariantCulture) : "-")}"));

    private static DatedRecordRow Dated(Guid exerciseId, TrainingLoadUnit? unit, int repetitions, decimal? load, DateOnly on) =>
        new(new RecordRow(new RecordLine(exerciseId, unit), repetitions, load), on);

    private static PerformedSet Kg(Guid exerciseId, int repetitions, decimal load) =>
        Set(exerciseId, repetitions, load, TrainingLoadUnit.Kilogram);

    private static PerformedSet Bare(Guid exerciseId, int repetitions) =>
        new(Guid.NewGuid(), exerciseId, repetitions, null, null, true);

    private static PerformedSet Set(
        Guid exerciseId,
        int repetitions,
        decimal load,
        TrainingLoadUnit unit,
        bool isCompleted = true) =>
        new(Guid.NewGuid(), exerciseId, repetitions, load, unit, isCompleted);
}
