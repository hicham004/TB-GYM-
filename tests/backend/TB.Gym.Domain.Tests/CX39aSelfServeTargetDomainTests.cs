using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX39a (NUT-017, ADR 0008 amended): SelfServeTarget 1.0's fixed reference cases, each with its
/// arithmetic in the comment (the coachless plan's 3.6 and its safety review's S11), its guards in their order, the number
/// shown, protein and its BMI ceiling, PersonChosenTarget 1.0 within the worked-out target's guards, and the rules beside
/// them. Every person here is invented for the test.
/// </summary>
[TestClass]
public sealed class CX39aSelfServeTargetDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("30000000-0000-0000-0000-0000000039a0");

    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-0000000039a1");

    private static readonly DateOnly Day = new(2026, 12, 6);

    // ---------- the reference cases ----------

    [TestMethod]
    public void NoGuardBindsForAManLosingHalfAPercent()
    {
        // Resting 10 × 80 + 6.25 × 178 − 5 × 28 + 5 = 1,777.5. Seated with 6,000 steps is low active, × 1.50, plus three
        // workouts × 0.02 = 1.56. Burns 1,777.5 × 1.56 = 2,772.9. Lose 0.5%: 0.4 kg × 7,700 ÷ 7 = −440. Target 2,332.9,
        // shown as 2,350. Floor: the higher of 1,500 and 1,777.5. Protein 1.6 × 80 = 128 g (BMI 80 ÷ 1.78² = 25.249337).
        var result = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Lose, 0.5m));

        Assert.AreEqual((1_777.5m, 1.56m, 2_772.9m), (result.RestingEstimate.KilocaloriesPerDay, result.Activity.Pal, result.Burn.KilocaloriesPerDay));
        Assert.AreEqual((25.249337m, -440m, 2_332.9m, 2_350m), (result.Bmi, result.GoalAdjustment, result.TargetCalories, result.ShownCalories));
        Assert.AreEqual((1_777.5m, OwnTargetGuard.RestingFloor, (OwnTargetGuard?)null), (result.FloorCalories, result.FloorKind, result.Guard));
        Assert.AreEqual(((decimal?)128m, (decimal?)80m, (OwnTargetProteinMissing?)null), (result.ProteinGrams, result.ProteinWeightKilograms, result.ProteinMissing));
        Assert.AreEqual((1.6m, (decimal?)0.5m), (result.Input.ProteinGramsPerKilogram, result.Input.PacePercent));
    }

    [TestMethod]
    public void TheDeficitIsCappedAt750AndNoProteinIsGivenAboveABmiOf30()
    {
        // Resting 1,200 + 1,125 − 200 + 5 = 2,130. Seated with 3,000 steps is sedentary, × 1.45, no workouts. Burns
        // 3,088.5. Lose 0.75%: 0.9 kg × 7,700 ÷ 7 = −990, capped at −750. Target 2,338.5, shown as 2,350, over the floor of
        // 2,130. BMI 120 ÷ 1.8² = 37.037037: no protein number until a dietitian names the adjusted weight (L116).
        var result = SelfServeTarget.Work(Input(120m, 180m, 40, FormulaSex.Male, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));

        Assert.AreEqual((2_130m, 1.45m, 3_088.5m), (result.RestingEstimate.KilocaloriesPerDay, result.Activity.Pal, result.Burn.KilocaloriesPerDay));
        Assert.AreEqual((-990m, 2_338.5m, 2_350m, (OwnTargetGuard?)OwnTargetGuard.DeficitCap), (result.GoalAdjustment, result.TargetCalories, result.ShownCalories, result.Guard));
        Assert.AreEqual((2_130m, OwnTargetGuard.RestingFloor), (result.FloorCalories, result.FloorKind));
        Assert.AreEqual((37.037037m, (decimal?)null, (decimal?)null, (OwnTargetProteinMissing?)OwnTargetProteinMissing.AdjustedWeightNeeded), (result.Bmi, result.ProteinGrams, result.ProteinWeightKilograms, result.ProteinMissing));
    }

    [TestMethod]
    public void TheRestingFloorRaisesTheTargetAndTheNumberShownRoundsUp()
    {
        // Resting 900 + 1,031.25 − 250 − 161 = 1,520.25. Burns 1,520.25 × 1.45 = 2,204.3625, kept as 2,204.363. Lose 0.75%:
        // 0.675 kg × 7,700 ÷ 7 = −742.5, giving 1,461.863, under the floor (the higher of 1,200 and 1,520.25). So the target
        // is 1,520.25, RestingFloor, shown as 1,550: the nearest 50 would be 1,500, under the floor (L120).
        var result = SelfServeTarget.Work(Input(90m, 165m, 50, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));

        Assert.AreEqual((1_520.25m, 2_204.363m, -742.5m), (result.RestingEstimate.KilocaloriesPerDay, result.Burn.KilocaloriesPerDay, result.GoalAdjustment));
        Assert.AreEqual((1_520.25m, 1_550m, (OwnTargetGuard?)OwnTargetGuard.RestingFloor), (result.TargetCalories, result.ShownCalories, result.Guard));
        Assert.AreEqual((1_520.25m, OwnTargetGuard.RestingFloor), (result.FloorCalories, result.FloorKind));
    }

    [TestMethod]
    public void TheSexFloorRaisesAnOlderWomansTarget()
    {
        // Resting 550 + 1,000 − 400 − 161 = 989. Burns 989 × 1.45 = 1,434.05. Lose 0.75%: 0.4125 kg × 7,700 ÷ 7 = −453.75,
        // giving 980.3, under the floor of 1,200 (higher than 989). Target 1,200, SexFloor, shown as 1,200. Protein 88 g.
        var result = SelfServeTarget.Work(Input(55m, 160m, 80, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));

        Assert.AreEqual((989m, 1_434.05m, -453.75m), (result.RestingEstimate.KilocaloriesPerDay, result.Burn.KilocaloriesPerDay, result.GoalAdjustment));
        Assert.AreEqual((1_200m, 1_200m, (OwnTargetGuard?)OwnTargetGuard.SexFloor), (result.TargetCalories, result.ShownCalories, result.Guard));
        Assert.AreEqual((1_200m, OwnTargetGuard.SexFloor, (decimal?)88m), (result.FloorCalories, result.FloorKind, result.ProteinGrams));
    }

    [TestMethod]
    public void WhenTheCapAndAFloorBothActTheFloorIsNamed()
    {
        // Resting 1,000 + 937.5 − 350 − 161 = 1,426.5. Burns 2,068.425. Lose 0.75%: −825, capped at −750, giving 1,318.425,
        // under the floor of 1,426.5. The floor acted last: RestingFloor, target 1,426.5, shown as 1,450.
        var result = SelfServeTarget.Work(Input(100m, 150m, 70, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));

        Assert.AreEqual((1_426.5m, 2_068.425m, -825m), (result.RestingEstimate.KilocaloriesPerDay, result.Burn.KilocaloriesPerDay, result.GoalAdjustment));
        Assert.AreEqual((1_426.5m, 1_450m, (OwnTargetGuard?)OwnTargetGuard.RestingFloor), (result.TargetCalories, result.ShownCalories, result.Guard));
    }

    [TestMethod]
    public void SexNotGivenTakesTheMaleConstantAndTheFloorOf1500()
    {
        // The sex floor's woman of 80 without a sex: resting 550 + 1,000 − 400 + 5 = 1,155, not 989. Burns 1,155 × 1.45 =
        // 1,674.75. Lose 0.75%: −453.75, giving 1,221, under the floor of 1,500 (higher than 1,155), never 1,200.
        var result = SelfServeTarget.Work(Input(55m, 160m, 80, null, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));

        Assert.AreEqual((1_155m, 1_674.75m), (result.RestingEstimate.KilocaloriesPerDay, result.Burn.KilocaloriesPerDay));
        Assert.AreEqual(FormulaSex.Male, result.RestingEstimate.Input.Sex);
        Assert.IsNull(result.Input.Sex, "The input as used keeps no sex.");
        Assert.AreEqual((1_500m, OwnTargetGuard.SexFloor, 1_500m, 1_500m, (OwnTargetGuard?)OwnTargetGuard.SexFloor), (result.FloorCalories, result.FloorKind, result.TargetCalories, result.ShownCalories, result.Guard));
    }

    [TestMethod]
    public void BelowABmiOf18AndAHalfEveryGoalWorksOutAtWhatTheyBurn()
    {
        // Resting 480 + 1,031.25 − 125 − 161 = 1,225.25. Burns 1,225.25 × 1.45 = 1,776.6125, kept as 1,776.613. BMI 48 ÷
        // 1.65² = 17.630854. Lose 0.5% (−264) and Gain 0.25% (+132) both work out at 1,776.613, LowBmi, shown as 1,800.
        foreach (var (goal, pace, adjustment) in new[] { (OwnTargetGoal.Lose, (decimal?)0.5m, -264m), (OwnTargetGoal.Gain, (decimal?)0.25m, 132m) })
        {
            var result = SelfServeTarget.Work(Input(48m, 165m, 25, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, goal, pace));
            Assert.AreEqual((17.630854m, adjustment), (result.Bmi, result.GoalAdjustment), goal.ToString());
            Assert.AreEqual((1_776.613m, 1_800m, (OwnTargetGuard?)OwnTargetGuard.LowBmi), (result.TargetCalories, result.ShownCalories, result.Guard), goal.ToString());
        }

        // Maintaining changes nothing, so no guard is named (it binds only when it changes the number).
        var maintain = SelfServeTarget.Work(Input(48m, 165m, 25, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Maintain, null));
        Assert.AreEqual((1_776.613m, (OwnTargetGuard?)null), (maintain.TargetCalories, maintain.Guard));
    }

    [TestMethod]
    public void AGainAndMaintainingWorkOutAboveWhatTheyBurnAndAtIt()
    {
        // The first case's man: Gain 0.25% is 0.2 kg × 7,700 ÷ 7 = +220, target 2,992.9, shown as 3,000; Gain 0.5% +440,
        // 3,212.9, shown as 3,200; Maintain 2,772.9, shown as 2,750.
        var gain = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Gain, 0.25m));
        Assert.AreEqual((220m, 2_992.9m, 3_000m, (OwnTargetGuard?)null), (gain.GoalAdjustment, gain.TargetCalories, gain.ShownCalories, gain.Guard));
        var faster = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Gain, 0.5m));
        Assert.AreEqual((440m, 3_212.9m, 3_200m), (faster.GoalAdjustment, faster.TargetCalories, faster.ShownCalories));
        var keep = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null));
        Assert.AreEqual((0m, 2_772.9m, 2_750m, (decimal?)null), (keep.GoalAdjustment, keep.TargetCalories, keep.ShownCalories, keep.Input.PacePercent));
    }

    // ---------- the presets and protein ----------

    [TestMethod]
    public void OnlyThePresetPacesAreTakenAndNoneAbove1Percent()
    {
        foreach (var pace in SelfServeTarget.LosePaces)
        {
            Assert.AreEqual((decimal?)pace, Work(OwnTargetGoal.Lose, pace).Input.PacePercent);
        }

        foreach (var pace in SelfServeTarget.GainPaces)
        {
            Assert.AreEqual((decimal?)pace, Work(OwnTargetGoal.Gain, pace).Input.PacePercent);
        }

        Assert.AreEqual(5, SelfServeTarget.LosePaces.Count + SelfServeTarget.GainPaces.Count);
        Assert.AreEqual((decimal?)0.5m, Work(OwnTargetGoal.Lose, 0.50m).Input.PacePercent, "0.50 is the preset 0.5.");

        foreach (var (goal, pace, message) in new (OwnTargetGoal, decimal?, string)[]
        {
            (OwnTargetGoal.Lose, 0.3m, SelfServeTarget.LosePaceMessage),
            (OwnTargetGoal.Lose, 1.25m, SelfServeTarget.LosePaceMessage),
            (OwnTargetGoal.Lose, 1m, SelfServeTarget.LosePaceMessage),
            (OwnTargetGoal.Lose, null, SelfServeTarget.LosePaceMessage),
            (OwnTargetGoal.Gain, 0.75m, SelfServeTarget.GainPaceMessage),
            (OwnTargetGoal.Gain, 1.25m, SelfServeTarget.GainPaceMessage),
            (OwnTargetGoal.Gain, null, SelfServeTarget.GainPaceMessage),
            (OwnTargetGoal.Maintain, 0.25m, SelfServeTarget.MaintainPaceMessage),
        })
        {
            var refused = Assert.ThrowsExactly<OwnTargetInputException>(() => Work(goal, pace), $"{goal} {pace}");
            Assert.AreEqual(("pacePercent", message), (refused.Field, refused.Message), $"{goal} {pace}");
        }
    }

    [TestMethod]
    public void ProteinsPicksAreTakenUpTo22AndABmiOfExactly30StillGetsANumber()
    {
        foreach (var pick in SelfServeTarget.ProteinPicks)
        {
            var result = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null, pick));
            Assert.AreEqual((decimal?)(80m * pick), result.ProteinGrams, pick.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }

        foreach (var pick in new[] { 2.4m, 1.4m, 1.7m })
        {
            var refused = Assert.ThrowsExactly<OwnTargetInputException>(
                () => SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null, pick)));
            Assert.AreEqual(("proteinGramsPerKilogram", SelfServeTarget.ProteinMessage), (refused.Field, refused.Message));
        }

        // 76.8 kg at 160 cm is a BMI of exactly 30: 1.6 × 76.8 = 122.88 g. At 77 kg (30.078125) there is none.
        var atThirty = SelfServeTarget.Work(Input(76.8m, 160m, 30, FormulaSex.Female, OccupationActivityType.Mixed, 8_000, 2, OwnTargetGoal.Maintain, null));
        Assert.AreEqual((30m, (decimal?)122.88m), (atThirty.Bmi, atThirty.ProteinGrams));
        var above = SelfServeTarget.Work(Input(77m, 160m, 30, FormulaSex.Female, OccupationActivityType.Mixed, 8_000, 2, OwnTargetGoal.Maintain, null));
        Assert.AreEqual((30.078125m, (decimal?)null, (OwnTargetProteinMissing?)OwnTargetProteinMissing.AdjustedWeightNeeded), (above.Bmi, above.ProteinGrams, above.ProteinMissing));
        Assert.IsGreaterThan(0m, above.TargetCalories, "The calories are worked out as for anyone.");
    }

    [TestMethod]
    public void EachInputIsRefusedBesideItsFieldInTheCoachToolsBounds()
    {
        (Func<SelfServeTargetInput> Make, string Field)[] cases =
        [
            (() => Input(19.9m, 178m, 28, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "weighIn"),
            (() => Input(500.1m, 178m, 28, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "weighIn"),
            (() => Input(80m, 49m, 28, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "heightCentimeters"),
            (() => Input(80m, 301m, 28, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "heightCentimeters"),
            (() => Input(80m, 178m, 17, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "birthDate"),
            (() => Input(80m, 178m, 121, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "birthDate"),
            (() => Input(80m, 178m, 28, null, OccupationActivityType.Physical, 6_000, 3, OwnTargetGoal.Maintain, null), "kindOfWork"),
            (() => Input(80m, 178m, 28, null, OccupationActivityType.Seated, -1, 3, OwnTargetGoal.Maintain, null), "averageDailySteps"),
            (() => Input(80m, 178m, 28, null, OccupationActivityType.Seated, 100_001, 3, OwnTargetGoal.Maintain, null), "averageDailySteps"),
            (() => Input(80m, 178m, 28, null, OccupationActivityType.Seated, 6_000, 8, OwnTargetGoal.Maintain, null), "workoutsPerWeek"),
            (() => Input(80m, 178m, 28, null, OccupationActivityType.Seated, 6_000, 3, (OwnTargetGoal)9, null), "goal"),

            // Each inside its bound, yet the formula gives 200 + 312.5 − 600 + 5 = −82.5 at rest.
            (() => Input(20m, 50m, 120, null, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Maintain, null), "weighIn"),
        ];
        foreach (var (make, field) in cases)
        {
            Assert.AreEqual(field, Assert.ThrowsExactly<OwnTargetInputException>(() => SelfServeTarget.Work(make())).Field);
        }

        // The bounds themselves are taken: version 2's four kinds of work, 0 and 100,000 steps, 0 and 7 workouts.
        foreach (var kind in OccupationStepsActivityModelVersion2.KindsOfWork)
        {
            Assert.IsGreaterThan(0m, SelfServeTarget.Work(Input(20m, 50m, 18, null, kind, 100_000, 7, OwnTargetGoal.Maintain, null)).TargetCalories);
        }

        Assert.IsGreaterThan(0m, SelfServeTarget.Work(Input(500m, 300m, 18, null, OccupationActivityType.Seated, 0, 0, OwnTargetGoal.Maintain, null)).TargetCalories);
    }

    [TestMethod]
    public void TheNumberShownIsTheNearestFiftyAndNeverUnderTheFloor()
    {
        Assert.AreEqual(2_350m, SelfServeTarget.Shown(2_332.9m, 1_777.5m));
        Assert.AreEqual(1_250m, SelfServeTarget.Shown(1_225m, 1_200m), "Half away from zero.");
        Assert.AreEqual(1_200m, SelfServeTarget.Shown(1_200m, 1_200m));
        Assert.AreEqual(1_550m, SelfServeTarget.Shown(1_520.25m, 1_520.25m));
        Assert.AreEqual(1_550m, SelfServeTarget.Shown(1_524m, 1_520.25m), "1,500 would be under the floor.");
        Assert.AreEqual(1_550m, SelfServeTarget.Shown(1_560m, 1_520.25m));
    }

    [TestMethod]
    public void TheVersionIsPinnedToItsPartsWhateverTheCoachsEnergyVersion()
    {
        Assert.AreEqual(("SelfServeTarget", "1.0"), (SelfServeTarget.Key, SelfServeTarget.Version));
        CollectionAssert.AreEqual(
            new[]
            {
                new OwnTargetPart(OwnTargetPartRole.RestingEstimate, "MifflinStJeor", "1.0"),
                new OwnTargetPart(OwnTargetPartRole.Activity, "OccupationStepsPal", "2.0"),
                new OwnTargetPart(OwnTargetPartRole.Burn, "BmrTimesPal", "1.0"),
                new OwnTargetPart(OwnTargetPartRole.GoalAdjustment, "WeeklyWeightChange", "1.0"),
            },
            SelfServeTarget.Parts.ToArray());
        var result = Work(OwnTargetGoal.Lose, 0.5m);
        Assert.AreEqual(("OccupationStepsPal", "2.0"), (result.Activity.MethodKey, result.Activity.MethodVersion));
        Assert.AreEqual(("MifflinStJeor", "1.0"), (result.RestingEstimate.MethodKey, result.RestingEstimate.MethodVersion));
    }

    // ---------- a number of one's own ----------

    [TestMethod]
    public void ANumberOfOnesOwnIsTakenOnlyWithinTheWorkedOutTargetsGuards()
    {
        // The first case: floor 1,777.5, burns 2,772.9. 750 under it is 2,022.9, the higher bound: 2,023 is taken, 2,022 not.
        var first = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Lose, 0.5m));
        Assert.AreEqual(2_022.9m, PersonChosenTarget.LowestAllowed(first.FloorCalories, first.Burn.KilocaloriesPerDay, first.Bmi));
        Assert.IsTrue(PersonChosenTarget.IsAllowed(2_023m, first.FloorCalories, first.Burn.KilocaloriesPerDay, first.Bmi));
        Assert.IsFalse(PersonChosenTarget.IsAllowed(2_022m, first.FloorCalories, first.Burn.KilocaloriesPerDay, first.Bmi));
        Assert.IsTrue(PersonChosenTarget.IsAllowed(4_000m, first.FloorCalories, first.Burn.KilocaloriesPerDay, first.Bmi), "Above the target is the person's own call.");

        // The resting floor's case: floor 1,520.25 is above 2,204.363 − 750 = 1,454.363: 1,521 is taken, 1,520 not.
        var floored = SelfServeTarget.Work(Input(90m, 165m, 50, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Lose, 0.75m));
        Assert.IsTrue(PersonChosenTarget.IsAllowed(1_521m, floored.FloorCalories, floored.Burn.KilocaloriesPerDay, floored.Bmi));
        Assert.IsFalse(PersonChosenTarget.IsAllowed(1_520m, floored.FloorCalories, floored.Burn.KilocaloriesPerDay, floored.Bmi));

        // Below a BMI of 18.5 never under what they burn, 1,776.613: 1,777 is taken, 1,776 not.
        var low = SelfServeTarget.Work(Input(48m, 165m, 25, FormulaSex.Female, OccupationActivityType.Seated, 3_000, 0, OwnTargetGoal.Maintain, null));
        Assert.IsTrue(PersonChosenTarget.IsAllowed(1_777m, low.FloorCalories, low.Burn.KilocaloriesPerDay, low.Bmi));
        Assert.IsFalse(PersonChosenTarget.IsAllowed(1_776m, low.FloorCalories, low.Burn.KilocaloriesPerDay, low.Bmi));
    }

    [TestMethod]
    public void ANumberOfOnesOwnIsWholeFrom1To20000AndSitsOnlyOverAWorkedOutTarget()
    {
        Assert.AreEqual((1m, 20_000m, 2_100m), (PersonChosenTarget.Normalize(1m), PersonChosenTarget.Normalize(20_000m), PersonChosenTarget.Normalize(2_100.0m)));
        foreach (var calories in new decimal?[] { null, 0m, 20_001m, 1_800.5m, -5m })
        {
            var refused = Assert.ThrowsExactly<OwnTargetInputException>(() => PersonChosenTarget.Normalize(calories), calories?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "none");
            Assert.AreEqual(("calories", PersonChosenTarget.CaloriesMessage), (refused.Field, refused.Message));
        }

        var worked = WorkedOutTarget(sequence: 1);
        var own = OwnNutritionTarget.Own(TenantId, 2, Day, worked, 2_500m, Guid.NewGuid(), new string('b', 64));
        Assert.AreEqual(
            (OwnTargetKind.OwnNumber, "PersonChosenTarget", "1.0", 2_500m, 2_500m, (Guid?)worked.Id),
            (own.Kind, own.MethodKey, own.MethodVersion, own.TargetCalories, own.ShownCalories, own.OverTargetId));
        Assert.AreEqual((worked.ProteinGrams, worked.FloorCalories, worked.FloorKind, (OwnTargetGuard?)null), (own.ProteinGrams, own.FloorCalories, own.FloorKind, own.Guard));
        Assert.IsNull(own.WorkedOutInputs());

        // Under the guards, or over a number of one's own, it is never made.
        Assert.ThrowsExactly<InvalidOperationException>(() => OwnNutritionTarget.Own(TenantId, 3, Day, worked, 2_000m, Guid.NewGuid(), new string('c', 64)));
        Assert.ThrowsExactly<InvalidOperationException>(() => OwnNutritionTarget.Own(TenantId, 3, Day, own, 2_600m, Guid.NewGuid(), new string('d', 64)));
    }

    // ---------- the rules beside them ----------

    [TestMethod]
    public void AWorkedOutTargetKeepsItsPartsInputsAndTheTargetUnrounded()
    {
        var target = WorkedOutTarget(sequence: 1);

        Assert.AreEqual((OwnTargetKind.WorkedOut, "SelfServeTarget", "1.0", 2_332.9m, 2_350m), (target.Kind, target.MethodKey, target.MethodVersion, target.TargetCalories, target.ShownCalories));
        Assert.AreEqual(((decimal?)1_777.5m, (decimal?)1.56m, (decimal?)2_772.9m, (decimal?)25.249337m, (decimal?)(-440m)), (target.RestingCalories, target.Pal, target.BurnCalories, target.Bmi, target.GoalAdjustment));
        Assert.AreEqual(((OwnTargetGoal?)OwnTargetGoal.Lose, (decimal?)0.5m, (decimal?)1.6m, (OwnTargetGuard?)null), (target.Goal, target.PacePercent, target.ProteinGramsPerKilogram, target.Guard));
        var inputs = target.WorkedOutInputs()!;
        Assert.AreEqual((80m, 178m, OwnTargetHeightSource.Profile, 28, (FormulaSex?)FormulaSex.Male), (inputs.WeightKilograms, inputs.HeightCentimeters, inputs.HeightSource, inputs.AgeYears, inputs.Sex));
        Assert.DoesNotContain("birth", target.InputsJson, StringComparison.OrdinalIgnoreCase);
    }

    [TestMethod]
    public void TheTargetInForceIsTheNewestTakingEffectOnOrBeforeTheDay()
    {
        var targets = new[] { (Day: Day.AddDays(-3), Sequence: 1), (Day: Day, Sequence: 2), (Day: Day, Sequence: 3) };
        Assert.AreEqual(3, OwnTargetRule.InForce(targets.Select(item => new Holder(item.Day, item.Sequence)), Day, item => item.Day, item => item.Sequence)!.Sequence);
        Assert.AreEqual(1, OwnTargetRule.InForce(targets.Select(item => new Holder(item.Day, item.Sequence)), Day.AddDays(-1), item => item.Day, item => item.Sequence)!.Sequence);
        Assert.IsNull(OwnTargetRule.InForce(targets.Select(item => new Holder(item.Day, item.Sequence)), Day.AddDays(-4), item => item.Day, item => item.Sequence));
    }

    [TestMethod]
    public void AgeIsWholeYearsOnTheTargetsDay()
    {
        Assert.AreEqual(32, OwnTargetRule.AgeOn(new DateOnly(1994, 3, 17), Day));
        Assert.AreEqual(31, OwnTargetRule.AgeOn(new DateOnly(1994, 12, 7), Day));
        Assert.AreEqual(32, OwnTargetRule.AgeOn(new DateOnly(1994, 12, 6), Day));
    }

    [TestMethod]
    public void TheFingerprintIsBoundToTheAnswersTheProfileAndTheWeighInRead()
    {
        var weighIn = Guid.Parse("30000000-0000-0000-0000-0000000039a2");
        var answers = SelfServeTarget.Normalize(null, FormulaSex.Female, OccupationActivityType.Mixed, 7_000, 3, OwnTargetGoal.Lose, 0.5m, null);
        var same = SelfServeTarget.Normalize(null, FormulaSex.Female, OccupationActivityType.Mixed, 7_000, 3, OwnTargetGoal.Lose, 0.50m, 1.60m);
        var first = OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, ProfileId, weighIn, answers, null);

        Assert.AreEqual(first, OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, ProfileId, weighIn, same, null), "0.50 is 0.5, and 1.6 is protein's default.");
        Assert.AreEqual(64, first.Length);
        Assert.AreNotEqual(first, OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, ProfileId, Guid.NewGuid(), answers, null));
        Assert.AreNotEqual(first, OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, Guid.NewGuid(), weighIn, answers, null));
        Assert.AreNotEqual(first, OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, ProfileId, weighIn, answers with { AverageDailySteps = 7_001 }, null));
        Assert.AreNotEqual(first, OwnTargetRule.Fingerprint(OwnTargetKind.WorkedOut, TenantId, ProfileId, weighIn, answers with { HeightCentimeters = 170m }, null));
        Assert.AreNotEqual(
            OwnTargetRule.Fingerprint(OwnTargetKind.OwnNumber, TenantId, ProfileId, null, null, 2_100m),
            OwnTargetRule.Fingerprint(OwnTargetKind.OwnNumber, TenantId, ProfileId, null, null, 2_150m));
    }

    private static SelfServeTargetResult Work(OwnTargetGoal goal, decimal? pace) =>
        SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, goal, pace));

    private static SelfServeTargetInput Input(
        decimal weight,
        decimal height,
        int age,
        FormulaSex? sex,
        OccupationActivityType kind,
        int steps,
        int workouts,
        OwnTargetGoal goal,
        decimal? pace,
        decimal protein = 1.6m) =>
        new(weight, height, age, sex, kind, steps, workouts, goal, pace, protein);

    private static OwnNutritionTarget WorkedOutTarget(int sequence)
    {
        var result = SelfServeTarget.Work(Input(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Lose, 0.5m));
        var inputs = new OwnTargetInputs(
            Guid.NewGuid(),
            Day.AddDays(-1),
            80m,
            178m,
            OwnTargetHeightSource.Profile,
            28,
            FormulaSex.Male,
            OccupationActivityType.Seated,
            6_000,
            3,
            1.6m,
            result.Bmi);
        return OwnNutritionTarget.WorkedOut(TenantId, ProfileId, sequence, Day, result, inputs, Guid.NewGuid(), new string('a', 64));
    }

    private sealed record Holder(DateOnly Day, int Sequence);
}
