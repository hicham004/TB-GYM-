using TB.Gym.Modules.Nutrition;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX39b (NUT-018, ADR 0008 amended): SelfServeWeeklyMove 1.0's fixed reference cases, each with its
/// arithmetic in the comment: the energy a trend's change stands for at 7,700 kcal a kilogram, what they burned, the target
/// wanted, a move of at most 150 kcal either way, held under 50, never under the floor; the low-BMI hold and the deficit cap
/// kept from SelfServeTarget; no move in the first two weeks; the pauses for weigh-ins and for unlogged days; and the
/// facts gathered from a window. Every person and figure here is invented for the test.
/// </summary>
[TestClass]
public sealed class CX39bWeeklyMoveDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("30000000-0000-0000-0000-0000000039b0");

    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-0000000039b1");

    // The day the reference target took effect; its first week due starts 14 days later.
    private static readonly DateOnly SetOn = new(2026, 12, 7);

    private static readonly DateOnly WeekStart = SetOn.AddDays(14);

    // ---------- the reference move ----------

    [TestMethod]
    public void TheReferenceMoveFollowsWhatWasEatenAndHowTheTrendMoved()
    {
        // CX39a's reference target: 2,332.9, floor 1,777.5, goal −440, 178 cm. Six weigh-ins, the trend 80.0 on day 0 and
        // 79.6 on day 13: −0.4 kg over 13 days × 7,700 = −236.923077 kcal a day. Every day logged, a mean of 2,400: burned
        // 2,400 + 236.923077 = 2,636.923077; wanted 2,636.923077 − 440 = 2,196.923077; the move 2,196.923077 − 2,332.9 =
        // −135.976923, inside 150. The target becomes 2,196.923077, shown as 2,200.
        var result = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, WeekStart, false, (OwnTargetGuard?)null), (result.Outcome, result.WeekStart, result.StoppedAtFloor, result.Guard));
        Assert.AreEqual(((decimal?)-236.923077m, (decimal?)2_636.923077m, (decimal?)2_196.923077m), (result.EnergyCalories, result.BurnedCalories, result.WantedCalories));
        Assert.AreEqual((2_332.9m, 2_196.923077m, 2_200m, -135.976923m), (result.BeforeCalories, result.AfterCalories, result.ShownCalories, result.MoveCalories));
        Assert.AreEqual(-135.98m, decimal.Round(result.MoveCalories, 2));
        // BMI at the last trend weight: 79.6 ÷ 1.78² = 25.1230905, kept as 25.123091.
        Assert.AreEqual((decimal?)25.123091m, result.Bmi);
        Assert.AreEqual((WeekStart.AddDays(-14), WeekStart, 6, 7, 7, (decimal?)2_400m), (result.Facts.WindowStart, result.Facts.WindowEnd, result.Facts.WeighIns.Count, result.Facts.FirstHalfLoggedDays, result.Facts.SecondHalfLoggedDays, result.Facts.MeanIntakeCalories));
    }

    [TestMethod]
    public void AMoveDownIsCappedAt150()
    {
        // A mean of 2,200: burned 2,436.923077, wanted 1,996.923077, so −335.976923 wanted, capped at −150. The target
        // becomes 2,182.9, shown as 2,200.
        var result = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_200m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -150m, 2_182.9m, 2_200m), (result.Outcome, result.MoveCalories, result.AfterCalories, result.ShownCalories));
        Assert.AreEqual((decimal?)1_996.923077m, result.WantedCalories);
    }

    [TestMethod]
    public void AMoveUpIsCappedAt150()
    {
        // A mean of 2,800: burned 3,036.923077, wanted 2,596.923077, so +264.023077 wanted, capped at +150: 2,482.9.
        var result = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_800m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 150m, 2_482.9m, 2_500m), (result.Outcome, result.MoveCalories, result.AfterCalories, result.ShownCalories));
    }

    [TestMethod]
    public void AMoveUnder50EitherWayIsHeld()
    {
        // A mean of 2,500: wanted 2,296.923077, −35.976923 from 2,332.9: held, the target stays (L124). A mean of 2,580:
        // wanted 2,376.923077, +44.023077: held too.
        foreach (var mean in new[] { 2_500m, 2_580m })
        {
            var result = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(mean));

            Assert.AreEqual((OwnTargetWeeklyOutcome.Held, 0m, 2_332.9m, 2_350m, false), (result.Outcome, result.MoveCalories, result.AfterCalories, result.ShownCalories, result.StoppedAtFloor), mean.ToString(System.Globalization.CultureInfo.InvariantCulture));
            Assert.IsNotNull(result.WantedCalories);
        }

        // A mean of 2,486: wanted 2,282.923077, −49.976923, still under 50; a mean of 2,485.9 gives −50.076923, a move.
        Assert.AreEqual(OwnTargetWeeklyOutcome.Held, SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_486m)).Outcome);
        var fifty = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_485.9m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -50.076923m), (fifty.Outcome, fifty.MoveCalories));
    }

    [TestMethod]
    public void AMoveStopsAtTheFloor()
    {
        // Target 1,850 over the floor of 1,777.5. A mean of 1,800: burned 2,036.923077, wanted 1,596.923077, so −253.076923
        // wanted, capped at −150 to 1,700, under the floor: it stops at 1,777.5, a move of −72.5, the floor named.
        var result = SelfServeWeeklyMove.Weigh(Reference() with { Calories = 1_850m }, WeekStart, Facts(1_800m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -72.5m, 1_777.5m, 1_800m), (result.Outcome, result.MoveCalories, result.AfterCalories, result.ShownCalories));
        Assert.AreEqual((true, (OwnTargetGuard?)OwnTargetGuard.RestingFloor), (result.StoppedAtFloor, result.Guard));

        // From 1,800 the floor leaves 22.5: under 50, so held, the floor still named for what stopped it.
        var held = SelfServeWeeklyMove.Weigh(Reference() with { Calories = 1_800m }, WeekStart, Facts(1_800m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Held, 0m, 1_800m, true, (OwnTargetGuard?)OwnTargetGuard.RestingFloor), (held.Outcome, held.MoveCalories, held.AfterCalories, held.StoppedAtFloor, held.Guard));
    }

    [TestMethod]
    public void ATargetAtItsFloorWithALowerWantedOneIsAtFloor()
    {
        // At its floor of 1,777.5 (shown 1,800) with 1,596.923077 wanted: it stays, carrying the floor's guard, whose
        // sentence CX17b2 says. With more eaten (a mean of 2,400, wanted 2,196.923077) it moves up, capped at 150.
        var floor = Reference() with { Calories = 1_777.5m };
        var at = SelfServeWeeklyMove.Weigh(floor, WeekStart, Facts(1_800m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.AtFloor, 0m, 1_777.5m, 1_800m), (at.Outcome, at.MoveCalories, at.AfterCalories, at.ShownCalories));
        Assert.AreEqual((false, (OwnTargetGuard?)OwnTargetGuard.RestingFloor), (at.StoppedAtFloor, at.Guard));
        var up = SelfServeWeeklyMove.Weigh(floor, WeekStart, Facts(2_400m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 150m, 1_927.5m, (OwnTargetGuard?)null), (up.Outcome, up.MoveCalories, up.AfterCalories, up.Guard));
    }

    // ---------- the guards kept from SelfServeTarget ----------

    [TestMethod]
    public void ALossTargetWhoseTrendWeightGivesABmiUnder185WantsWhatTheyBurned()
    {
        // 165 cm, the trend 50.4 on day 0 and 50.0 on day 13: −236.923077 a day. BMI 50 ÷ 1.65² = 18.365473, under 18.5, so
        // the goal's −300 is dropped (LowBmi). A mean of 1,700: burned 1,936.923077, wanted the same, +136.923077 from 1,800.
        // Without the hold it would want 1,636.923077, a move down.
        var target = new OwnTargetWeeklyTarget(1_800m, 1_300m, OwnTargetGuard.RestingFloor, -300m, 165m, SetOn);
        var result = SelfServeWeeklyMove.Weigh(target, WeekStart, Facts(1_700m, first: 50.4m, last: 50m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 136.923077m, 1_936.923077m, (OwnTargetGuard?)OwnTargetGuard.LowBmi), (result.Outcome, result.MoveCalories, result.AfterCalories, result.Guard));
        Assert.AreEqual(((decimal?)18.365473m, (decimal?)1_936.923077m), (result.Bmi, result.WantedCalories));

        // A BMI of 18.5 or more keeps the goal: 51 kg trend gives 18.732782, wanted 1,636.923077, capped at −150.
        var kept = SelfServeWeeklyMove.Weigh(target, WeekStart, Facts(1_700m, first: 51.4m, last: 51m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -150m, (OwnTargetGuard?)null), (kept.Outcome, kept.MoveCalories, kept.Guard));
    }

    [TestMethod]
    public void TheDeficitCapStaysInTheTargetWanted()
    {
        // CX39a's capped case: 2,338.5 over a floor of 2,130, its goal −990 at 180 cm. The trend 120.0 to 119.6: −236.923077.
        // A mean of 3,000: burned 3,236.923077; the goal is held to −750 as when it was set, so wanted 2,486.923077, a move of
        // +148.423077, DeficitCap named. With the raw −990 it would want 2,246.923077, a move down.
        var target = new OwnTargetWeeklyTarget(2_338.5m, 2_130m, OwnTargetGuard.RestingFloor, -990m, 180m, SetOn);
        var result = SelfServeWeeklyMove.Weigh(target, WeekStart, Facts(3_000m, first: 120m, last: 119.6m));

        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 148.423077m, (decimal?)2_486.923077m, (OwnTargetGuard?)OwnTargetGuard.DeficitCap), (result.Outcome, result.MoveCalories, result.WantedCalories, result.Guard));
    }

    [TestMethod]
    public void MaintainAndGainMoveTowardWhatTheyBurnedPlusTheirGoal()
    {
        // Maintain: no adjustment. A mean of 2,700 with the trend steady at 80.0: burned 2,700, from 2,772.9: −72.9.
        var maintain = new OwnTargetWeeklyTarget(2_772.9m, 1_777.5m, OwnTargetGuard.RestingFloor, 0m, 178m, SetOn);
        var steady = SelfServeWeeklyMove.Weigh(maintain, WeekStart, Facts(2_700m, first: 80m, last: 80m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, (decimal?)0m, (decimal?)2_700m, -72.9m), (steady.Outcome, steady.EnergyCalories, steady.WantedCalories, steady.MoveCalories));

        // Gain 0.25%: 0.2 kg × 7,700 ÷ 7 = +220, target 2,992.9. The trend 80.0 to 80.2: +0.2 kg over 13 days × 7,700 =
        // +118.461538 a day. A mean of 2,950: burned 2,831.538462, wanted 3,051.538462, a move of +58.638462.
        var gain = new OwnTargetWeeklyTarget(2_992.9m, 1_777.5m, OwnTargetGuard.RestingFloor, 220m, 178m, SetOn);
        var gaining = SelfServeWeeklyMove.Weigh(gain, WeekStart, Facts(2_950m, first: 80m, last: 80.2m));
        Assert.AreEqual(((decimal?)118.461538m, (decimal?)2_831.538462m, (decimal?)3_051.538462m), (gaining.EnergyCalories, gaining.BurnedCalories, gaining.WantedCalories));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 58.638462m, 3_051.538462m, 3_050m), (gaining.Outcome, gaining.MoveCalories, gaining.AfterCalories, gaining.ShownCalories));
    }

    // ---------- when a week is weighed, and the pauses ----------

    [TestMethod]
    public void NoWeekIsDueInTheFirstTwoWeeks()
    {
        // A week starting 13 days after the target took effect is not due: nothing is worked out. At 14 days it is.
        var early = SelfServeWeeklyMove.Weigh(Reference() with { EffectiveOn = WeekStart.AddDays(-13) }, WeekStart, Facts(2_400m));
        Assert.AreEqual((OwnTargetWeeklyOutcome.NotDue, 0m, 2_332.9m, (decimal?)null), (early.Outcome, early.MoveCalories, early.AfterCalories, early.WantedCalories));
        Assert.AreEqual(OwnTargetWeeklyOutcome.Moved, SelfServeWeeklyMove.Weigh(Reference() with { EffectiveOn = WeekStart.AddDays(-14) }, WeekStart, Facts(2_400m)).Outcome);

        // The week due is this house week once it starts 14 days or more after the target: a Monday week, set on Monday
        // 7 Dec 2026. Sunday 20 Dec is still the week of 14 Dec (7 days on); Monday 21 Dec starts a week 14 days on.
        Assert.IsNull(SelfServeWeeklyMove.DueWeek(SetOn, new DateOnly(2026, 12, 20), DayOfWeek.Monday));
        Assert.AreEqual((DateOnly?)new DateOnly(2026, 12, 21), SelfServeWeeklyMove.DueWeek(SetOn, new DateOnly(2026, 12, 21), DayOfWeek.Monday));
        Assert.AreEqual((DateOnly?)new DateOnly(2026, 12, 28), SelfServeWeeklyMove.DueWeek(SetOn, new DateOnly(2027, 1, 2), DayOfWeek.Monday));

        // Set on a Wednesday, with weeks from Monday: the Monday 12 days on is not due, the one 19 days on is.
        var wednesday = new DateOnly(2026, 12, 9);
        Assert.IsNull(SelfServeWeeklyMove.DueWeek(wednesday, new DateOnly(2026, 12, 21), DayOfWeek.Monday));
        Assert.AreEqual((DateOnly?)new DateOnly(2026, 12, 28), SelfServeWeeklyMove.DueWeek(wednesday, new DateOnly(2026, 12, 28), DayOfWeek.Monday));
    }

    [TestMethod]
    public void ThreeWeighInsPauseTheWeekAndFourDoNot()
    {
        var three = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, weighInDays: [0, 6, 13]));
        Assert.AreEqual((OwnTargetWeeklyOutcome.PausedWeighIns, 0m, 2_332.9m, (OwnTargetGuard?)null, (decimal?)null), (three.Outcome, three.MoveCalories, three.AfterCalories, three.Guard, three.WantedCalories));

        // Four, the trend 80.0 on day 0 and 79.6 on day 13: the reference move.
        var four = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, weighInDays: [0, 4, 9, 13]));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -135.976923m), (four.Outcome, four.MoveCalories));
    }

    [TestMethod]
    public void FourUnloggedDaysInEitherHalfPauseTheWeekAndThreeDoNot()
    {
        // Three logged days of the first half (four unlogged): paused, whatever the mean (L123).
        var first = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, firstHalfLogged: 3));
        Assert.AreEqual((OwnTargetWeeklyOutcome.PausedFood, 0m, (decimal?)null), (first.Outcome, first.MoveCalories, first.WantedCalories));
        var second = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, secondHalfLogged: 3));
        Assert.AreEqual(OwnTargetWeeklyOutcome.PausedFood, second.Outcome);

        // Four logged in each half (three unlogged): weighed.
        var weighed = SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, firstHalfLogged: 4, secondHalfLogged: 4));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, -135.976923m), (weighed.Outcome, weighed.MoveCalories));

        // The weigh-ins are counted first: too few weigh-ins and too few logged days pause for the weigh-ins.
        Assert.AreEqual(OwnTargetWeeklyOutcome.PausedWeighIns, SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m, weighInDays: [0], firstHalfLogged: 0)).Outcome);
    }

    // ---------- the facts and the record ----------

    [TestMethod]
    public void TheFactsAreTheFourteenDaysBeforeTheWeek()
    {
        // Points and days outside [weekStart − 14, weekStart) are left out. Logged: four days of the first half at 2,000
        // and 1,000, two of the second at 3,000: a mean of (2,000 + 1,000 + 2,000 + 1,000 + 3,000 + 3,000) ÷ 6 = 2,000. A
        // mean that does not divide evenly keeps six decimals: 2,000 over three days with 1 kcal is 666.666667.
        var windowStart = WeekStart.AddDays(-14);
        var trend = new[]
        {
            new OwnTargetTrendPoint(windowStart.AddDays(-1), 81m),
            new OwnTargetTrendPoint(windowStart.AddDays(2), 80m),
            new OwnTargetTrendPoint(windowStart, 80.2m),
            new OwnTargetTrendPoint(WeekStart, 79m),
        };
        var logged = new Dictionary<DateOnly, decimal>
        {
            [windowStart.AddDays(-1)] = 9_000m,
            [windowStart] = 2_000m,
            [windowStart.AddDays(1)] = 1_000m,
            [windowStart.AddDays(3)] = 2_000m,
            [windowStart.AddDays(6)] = 1_000m,
            [windowStart.AddDays(7)] = 3_000m,
            [windowStart.AddDays(13)] = 3_000m,
            [WeekStart] = 9_000m,
        };

        var facts = SelfServeWeeklyMove.Facts(WeekStart, trend, logged);

        Assert.AreEqual((windowStart, WeekStart, 4, 2, (decimal?)2_000m), (facts.WindowStart, facts.WindowEnd, facts.FirstHalfLoggedDays, facts.SecondHalfLoggedDays, facts.MeanIntakeCalories));
        CollectionAssert.AreEqual(new[] { new OwnTargetTrendPoint(windowStart, 80.2m), new OwnTargetTrendPoint(windowStart.AddDays(2), 80m) }, facts.WeighIns.ToArray());
        Assert.IsNull(SelfServeWeeklyMove.Facts(WeekStart, trend, new Dictionary<DateOnly, decimal>()).MeanIntakeCalories);
        var thirds = SelfServeWeeklyMove.Facts(WeekStart, [], new Dictionary<DateOnly, decimal> { [windowStart] = 2_000m, [windowStart.AddDays(1)] = 0m, [windowStart.AddDays(2)] = 0m });
        Assert.AreEqual((decimal?)666.666667m, thirds.MeanIntakeCalories);

        // Facts of another window are refused.
        Assert.ThrowsExactly<ArgumentException>(() => SelfServeWeeklyMove.Weigh(Reference(), WeekStart.AddDays(7), facts));
    }

    [TestMethod]
    public void AWeekIsKeptOnlyForAWorkedOutTargetOnceDue()
    {
        var worked = WorkedOutTarget();
        var check = OwnTargetWeeklyCheck.Keep(worked, SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m)));
        Assert.AreEqual((TenantId, ProfileId, worked.Id, WeekStart), (check.TenantId, check.ClientProfileId, check.OwnNutritionTargetId, check.WeekStart));
        Assert.AreEqual((OwnTargetWeeklyOutcome.Moved, 2_332.9m, 2_196.923077m, 2_200m, -135.976923m, 1_777.5m), (check.Outcome, check.BeforeCalories, check.AfterCalories, check.ShownCalories, check.MoveCalories, check.FloorCalories));
        Assert.AreEqual((SelfServeWeeklyMove.Key, SelfServeWeeklyMove.Version), (check.MethodKey, check.MethodVersion));
        var working = check.Working();
        Assert.AreEqual(((decimal?)2_636.923077m, (decimal?)2_196.923077m, 6, (decimal?)2_400m), (working.BurnedCalories, working.WantedCalories, working.Facts.WeighIns.Count, working.Facts.MeanIntakeCalories));
        Assert.AreEqual(new OwnTargetTrendPoint(WeekStart.AddDays(-1), 79.6m), working.Facts.WeighIns[^1]);

        // A week not due is never kept, nor a week of a number of one's own.
        Assert.ThrowsExactly<InvalidOperationException>(() => OwnTargetWeeklyCheck.Keep(worked, SelfServeWeeklyMove.Weigh(Reference(), WeekStart.AddDays(-7), Facts(2_400m, weekStart: WeekStart.AddDays(-7)))));
        var own = OwnNutritionTarget.Own(TenantId, 2, SetOn, worked, 2_400m, Guid.NewGuid(), new string('b', 64));
        Assert.ThrowsExactly<InvalidOperationException>(() => OwnTargetWeeklyCheck.Keep(own, SelfServeWeeklyMove.Weigh(Reference(), WeekStart, Facts(2_400m))));
    }

    // ---------- helpers ----------

    /// <summary>CX39a's reference target: 2,332.9 over the resting floor of 1,777.5, Lose 0.5% (−440), 178 cm.</summary>
    private static OwnTargetWeeklyTarget Reference() =>
        new(2_332.9m, 1_777.5m, OwnTargetGuard.RestingFloor, -440m, 178m, SetOn);

    /// <summary>
    /// The window's facts: weigh-ins on the given days of the window (six by default) with the trend falling evenly from
    /// <paramref name="first"/> to <paramref name="last"/>, and every logged day at <paramref name="mean"/>.
    /// </summary>
    private static OwnTargetWeeklyFacts Facts(
        decimal mean,
        decimal first = 80m,
        decimal last = 79.6m,
        int[]? weighInDays = null,
        int firstHalfLogged = 7,
        int secondHalfLogged = 7,
        DateOnly? weekStart = null)
    {
        var start = weekStart ?? WeekStart;
        var windowStart = start.AddDays(-14);
        int[] days = weighInDays ?? [0, 3, 5, 8, 10, 13];
        var span = days[^1] - days[0];
        var trend = days.Select(day => new OwnTargetTrendPoint(
            windowStart.AddDays(day),
            span == 0 ? first : first + ((last - first) * (day - days[0]) / span)));
        var logged = Enumerable.Range(0, firstHalfLogged).Concat(Enumerable.Range(7, secondHalfLogged))
            .ToDictionary(day => windowStart.AddDays(day), _ => mean);
        return SelfServeWeeklyMove.Facts(start, trend, logged);
    }

    private static OwnNutritionTarget WorkedOutTarget()
    {
        var result = SelfServeTarget.Work(new SelfServeTargetInput(80m, 178m, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, OwnTargetGoal.Lose, 0.5m, 1.6m));
        var inputs = new OwnTargetInputs(Guid.NewGuid(), SetOn, 80m, 178m, OwnTargetHeightSource.Sent, 28, FormulaSex.Male, OccupationActivityType.Seated, 6_000, 3, 1.6m, result.Bmi);
        return OwnNutritionTarget.WorkedOut(TenantId, ProfileId, 1, SetOn, result, inputs, Guid.NewGuid(), new string('a', 64));
    }
}
