using TB.Gym.Modules.Strength;
using StrengthLoadUnit = TB.Gym.Modules.Strength.LoadUnit;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX20a4: a trainee's own max goes under an idempotency key bound to the trainee, the lift and
/// the numbers (STR-022), and the coaches' calculator opens to them (STR-023, decision D18): a set's weight × reps gives
/// the estimate by Epley v1 and the training max at 90 % by TrainingMaxShare v1, under a typed max's bounds (the lead's
/// call L166). Fixed reference numbers pin each bound and each sentence.
/// </summary>
[TestClass]
public sealed class CX20TraineeMaxDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("c20a4c20-0000-0000-0000-000000000001");
    private static readonly Guid ProfileId = Guid.Parse("c20a4c20-0000-0000-0000-000000000002");
    private static readonly Guid SquatId = Guid.Parse("c20a4c20-0000-0000-0000-000000000003");
    private static readonly Guid OtherProfileId = Guid.Parse("c20a4c20-0000-0000-0000-000000000004");
    private static readonly Guid BenchId = Guid.Parse("c20a4c20-0000-0000-0000-000000000005");
    private static readonly Guid Key = Guid.Parse("c20a4c20-0000-0000-0000-0000000000aa");
    private static readonly DateOnly Today = new(2026, 12, 11);

    private const string Repetitions =
        "A max from a set takes 1 to 10 reps: past 10, an estimate from reps is too rough to use.";

    private const string KilogramWeight = "Enter a weight above 0 and at most 500 kg, with two decimals at most.";

    private const string PoundWeight = "Enter a weight above 0 and at most 1,100 lb, with two decimals at most.";

    private const string KilogramCeiling = "That set works out to a training max above 500 kg. Enter a lighter set.";

    private const string PoundCeiling = "That set works out to a training max above 1,100 lb. Enter a lighter set.";

    // ---------- the set's bounds ----------

    [TestMethod]
    public void CX20a4ASensibleSetGivesNoProblemInKilogramsOrPounds()
    {
        foreach (var (load, repetitions, unit) in new (decimal, int, StrengthLoadUnit)[]
        {
            (100m, 5, StrengthLoadUnit.Kilogram), (0.01m, 1, StrengthLoadUnit.Kilogram), (102.25m, 10, StrengthLoadUnit.Kilogram),
            (500m, 1, StrengthLoadUnit.Kilogram), (500m, 3, StrengthLoadUnit.Kilogram), (225.5m, 8, StrengthLoadUnit.Pound),
            (1100m, 1, StrengthLoadUnit.Pound), (1100m, 3, StrengthLoadUnit.Pound),
        })
        {
            Assert.IsEmpty(TraineeMaxRule.SetProblems(load, repetitions, unit), $"{load} × {repetitions} {unit}");
        }
    }

    [TestMethod]
    public void CX20a4TheSetsWeightKeepsATypedMaxsBoundsInEachUnit()
    {
        foreach (var (load, unit, words) in new (decimal, StrengthLoadUnit, string)[]
        {
            (0m, StrengthLoadUnit.Kilogram, KilogramWeight), (-1m, StrengthLoadUnit.Kilogram, KilogramWeight),
            (500.01m, StrengthLoadUnit.Kilogram, KilogramWeight), (100.125m, StrengthLoadUnit.Kilogram, KilogramWeight),
            (0.001m, StrengthLoadUnit.Kilogram, KilogramWeight), (0m, StrengthLoadUnit.Pound, PoundWeight),
            (1100.01m, StrengthLoadUnit.Pound, PoundWeight), (225.555m, StrengthLoadUnit.Pound, PoundWeight),
            (1500m, StrengthLoadUnit.Pound, PoundWeight),
        })
        {
            var problems = TraineeMaxRule.SetProblems(load, 5, unit);
            Assert.AreEqual("load", Keys(problems), $"{load} {unit}");
            Assert.AreEqual(words, problems["load"], $"{load} {unit}");
        }

        // Two decimals are kept, three refused: a bound on what a trainee types.
        Assert.IsEmpty(TraineeMaxRule.SetProblems(100.25m, 5, StrengthLoadUnit.Kilogram));
        Assert.AreEqual("load", Keys(TraineeMaxRule.SetProblems(100.251m, 5, StrengthLoadUnit.Kilogram)));
    }

    [TestMethod]
    public void CX20a4OneToTenRepsInTheCoachsSentence()
    {
        foreach (var repetitions in new[] { 0, -1, 11, 12, 30 })
        {
            var problems = TraineeMaxRule.SetProblems(100m, repetitions, StrengthLoadUnit.Kilogram);
            Assert.AreEqual("repetitions", Keys(problems), $"{repetitions}");
            Assert.AreEqual(Repetitions, problems["repetitions"], $"{repetitions}");
        }

        Assert.IsEmpty(TraineeMaxRule.SetProblems(100m, 1, StrengthLoadUnit.Kilogram));
        Assert.IsEmpty(TraineeMaxRule.SetProblems(100m, 10, StrengthLoadUnit.Kilogram));

        // Reps past 10 and a heavy weight: the reps alone are said, since no training max is worked out from them.
        Assert.AreEqual("repetitions", Keys(TraineeMaxRule.SetProblems(500m, 11, StrengthLoadUnit.Kilogram)));
        Assert.AreEqual("load,repetitions", Keys(TraineeMaxRule.SetProblems(0m, 0, StrengthLoadUnit.Kilogram)));
    }

    [TestMethod]
    public void CX20a4ASetWhoseTrainingMaxPassesTheCeilingIsRefusedWhileItsEstimateMayPassIt()
    {
        // 500 kg × 4: Epley v1 gives 566.667, 90 % of it 510; 500 kg × 3 gives 550 and 495, within.
        var heavy = TraineeMaxRule.SetProblems(500m, 4, StrengthLoadUnit.Kilogram);
        Assert.AreEqual(("load", KilogramCeiling), (Keys(heavy), heavy["load"]));
        Assert.IsEmpty(TraineeMaxRule.SetProblems(500m, 3, StrengthLoadUnit.Kilogram));
        // At 10 reps the edge is 416.67 kg (555.56, 500.004 kg); 416.66 kg gives 555.547 and 499.992 kg.
        Assert.AreEqual("load", Keys(TraineeMaxRule.SetProblems(416.67m, 10, StrengthLoadUnit.Kilogram)));
        Assert.IsEmpty(TraineeMaxRule.SetProblems(416.66m, 10, StrengthLoadUnit.Kilogram));

        // 1,100 lb × 4: 1,246.667 and 1,122; × 3: 1,210 and 1,089.
        var pounds = TraineeMaxRule.SetProblems(1100m, 4, StrengthLoadUnit.Pound);
        Assert.AreEqual(("load", PoundCeiling), (Keys(pounds), pounds["load"]));
        Assert.IsEmpty(TraineeMaxRule.SetProblems(1100m, 3, StrengthLoadUnit.Pound));
    }

    [TestMethod]
    public void CX20a4AnUnknownUnitIsAskedAsATypedMaxAsksIt()
    {
        foreach (var unit in new[] { (StrengthLoadUnit)0, (StrengthLoadUnit)3 })
        {
            var problems = TraineeMaxRule.SetProblems(100m, 5, unit);
            Assert.AreEqual(("unit", "Choose kg or lb."), (Keys(problems), problems["unit"]), $"{unit}");
            Assert.AreEqual("unit", Keys(TraineeMaxRule.SetProblems(-1m, 5, unit)), "No weight is weighed without a unit.");
            Assert.AreEqual("repetitions,unit", Keys(TraineeMaxRule.SetProblems(100m, 11, unit)));
        }
    }

    // ---------- the records ----------

    [TestMethod]
    public void CX20a4AMaxFromASetIsTheCoachsTwoRecordsTheEstimateUnderTheKey()
    {
        var recorded = TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram, Today, Key);
        var estimate = recorded.Estimate;
        var coachs = StrengthMaxRecord.EstimateFromSet(HouseId, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram, Today, null);
        Assert.AreEqual(
            (coachs.Kind, coachs.Value, coachs.Unit, coachs.EffectiveDate, coachs.Source, coachs.MethodKey, coachs.MethodVersion),
            (estimate.Kind, estimate.Value, estimate.Unit, estimate.EffectiveDate, estimate.Source, estimate.MethodKey, estimate.MethodVersion));
        Assert.AreEqual(
            (StrengthMaxKind.EstimatedOneRepMax, 116.667m, "Epley", "1.0", 100m, (int?)5),
            (estimate.Kind, estimate.Value, estimate.MethodKey, estimate.MethodVersion, estimate.BasisLoad, estimate.BasisRepetitions));
        Assert.AreEqual((HouseId, ProfileId, SquatId, Today), (estimate.TenantId, estimate.ClientProfileId, estimate.ExerciseId, estimate.EffectiveDate));
        Assert.AreEqual((Guid?)Key, estimate.IdempotencyKey);
        Assert.IsNull(estimate.Note);

        var trainingMax = recorded.TrainingMax;
        Assert.AreEqual(
            (StrengthMaxKind.CoachWorkingMax, 105m, StrengthLoadUnit.Kilogram, Today, StrengthMaxSource.Calculation, "TrainingMaxShare", "1.0"),
            (trainingMax.Kind, trainingMax.Value, trainingMax.Unit, trainingMax.EffectiveDate, trainingMax.Source, trainingMax.MethodKey, trainingMax.MethodVersion));
        Assert.AreEqual(((Guid?)estimate.Id, (decimal?)116.667m, (decimal?)90m), (trainingMax.SourceEstimateId, trainingMax.EstimateValue, trainingMax.SharePercent));
        Assert.IsNull(trainingMax.IdempotencyKey, "The key is the estimate's: one row a key.");
        Assert.IsNull(trainingMax.Note);

        // A training max from a set may have three decimals, as a coach's does; pounds stay pounds.
        Assert.AreEqual(
            (119.583m, 107.625m),
            Values(TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 102.5m, 5, StrengthLoadUnit.Kilogram, Today, Key)));
        var pounds = TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 195m, 4, StrengthLoadUnit.Pound, Today, Key);
        Assert.AreEqual((221m, 198.9m, StrengthLoadUnit.Pound), (pounds.Estimate.Value, pounds.TrainingMax.Value, pounds.TrainingMax.Unit));
    }

    [TestMethod]
    public void CX20a4ASetPastItsBoundsOrAnEmptyKeyRecordsNothing()
    {
        foreach (var (load, repetitions, unit) in new (decimal, int, StrengthLoadUnit)[]
        {
            (0m, 5, StrengthLoadUnit.Kilogram), (100m, 11, StrengthLoadUnit.Kilogram), (500m, 4, StrengthLoadUnit.Kilogram),
            (100.125m, 5, StrengthLoadUnit.Kilogram), (100m, 5, (StrengthLoadUnit)0),
        })
        {
            Assert.ThrowsExactly<ArgumentException>(
                () => TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, load, repetitions, unit, Today, Key),
                $"{load} × {repetitions} {unit}");
        }

        Assert.AreEqual(
            "idempotencyKey",
            Assert.ThrowsExactly<ArgumentException>(
                () => TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram, Today, Guid.Empty)).ParamName);
        Assert.AreEqual(
            "idempotencyKey",
            Assert.ThrowsExactly<ArgumentException>(
                () => TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 100m, StrengthLoadUnit.Kilogram, Today, Guid.Empty)).ParamName);
    }

    [TestMethod]
    public void CX20a4ATypedMaxHoldsTheKeySentAndTheCoachsFactoriesLeaveItNull()
    {
        Assert.AreEqual(
            (Guid?)Key,
            TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 110m, StrengthLoadUnit.Kilogram, Today, Key).IdempotencyKey);
        Assert.IsNull(TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 110m, StrengthLoadUnit.Kilogram, Today).IdempotencyKey);

        var typed = StrengthMaxRecord.Create(
            HouseId, ProfileId, SquatId, StrengthMaxKind.CoachWorkingMax, 120m, StrengthLoadUnit.Kilogram, Today,
            StrengthMaxSource.Manual, "CoachSelection", "1.0", null, null);
        var estimate = StrengthMaxRecord.EstimateFromSet(HouseId, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram, Today, "Belt");
        var trainingMax = StrengthMaxRecord.TrainingMaxFromEstimate(estimate);
        Assert.AreEqual(((Guid?)null, (Guid?)null, (Guid?)null), (typed.IdempotencyKey, estimate.IdempotencyKey, trainingMax.IdempotencyKey));
    }

    // ---------- a retry ----------

    [TestMethod]
    public void CX20a4ATypedMaxSentAgainIsARetryOnlyForTheSameTraineeLiftNumberAndUnit()
    {
        var typed = TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 110m, StrengthLoadUnit.Kilogram, Today, Key);
        Assert.IsTrue(TraineeMaxRule.IsTypedRetry(typed, ProfileId, SquatId, 110m, StrengthLoadUnit.Kilogram));
        Assert.IsTrue(TraineeMaxRule.IsTypedRetry(typed, ProfileId, SquatId, 110.000m, StrengthLoadUnit.Kilogram), "The same number at any scale.");
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(typed, ProfileId, SquatId, 112.5m, StrengthLoadUnit.Kilogram), "another number");
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(typed, ProfileId, BenchId, 110m, StrengthLoadUnit.Kilogram), "another lift");
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(typed, ProfileId, SquatId, 110m, StrengthLoadUnit.Pound), "another unit");
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(typed, OtherProfileId, SquatId, 110m, StrengthLoadUnit.Kilogram), "another trainee");

        // A max from a set under the key is no typed max, whatever its numbers.
        var fromSet = TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 100m, 1, StrengthLoadUnit.Kilogram, Today, Key);
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(fromSet.Estimate, ProfileId, SquatId, 100m, StrengthLoadUnit.Kilogram));
        Assert.IsFalse(TraineeMaxRule.IsTypedRetry(fromSet.TrainingMax, ProfileId, SquatId, 90m, StrengthLoadUnit.Kilogram));
    }

    [TestMethod]
    public void CX20a4AMaxFromASetSentAgainIsARetryOnlyForTheSameTraineeLiftSetAndUnit()
    {
        var estimate = TraineeMaxRule.FromSet(HouseId, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram, Today, Key).Estimate;
        Assert.IsTrue(TraineeMaxRule.IsSetRetry(estimate, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram));
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(estimate, ProfileId, SquatId, 102.5m, 5, StrengthLoadUnit.Kilogram), "another weight");
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(estimate, ProfileId, SquatId, 100m, 6, StrengthLoadUnit.Kilogram), "other reps");
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(estimate, ProfileId, SquatId, 100m, 5, StrengthLoadUnit.Pound), "another unit");
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(estimate, ProfileId, BenchId, 100m, 5, StrengthLoadUnit.Kilogram), "another lift");
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(estimate, OtherProfileId, SquatId, 100m, 5, StrengthLoadUnit.Kilogram), "another trainee");

        // A typed max under the key is no set: 116.667 typed is not 100 × 5.
        var typed = TraineeMaxRule.Record(HouseId, ProfileId, SquatId, 105m, StrengthLoadUnit.Kilogram, Today, Key);
        Assert.IsFalse(TraineeMaxRule.IsSetRetry(typed, ProfileId, SquatId, 105m, 1, StrengthLoadUnit.Kilogram));
    }

    private static (decimal Estimate, decimal TrainingMax) Values(TraineeMaxFromSet recorded) =>
        (recorded.Estimate.Value, recorded.TrainingMax.Value);

    private static string Keys(IReadOnlyDictionary<string, string> problems) =>
        string.Join(",", problems.Keys.OrderBy(key => key, StringComparer.Ordinal));
}
