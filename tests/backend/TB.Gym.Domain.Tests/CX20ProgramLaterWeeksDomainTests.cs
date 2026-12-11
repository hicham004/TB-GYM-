using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX20a5, <see cref="HouseProgramLaterWeeks"/> 1.0's fixed reference cases (TRN-043, the lead's
/// call L171): a program's page says "heavier" only where the program's own numbers say it, "the same lifts" where the
/// weeks keep week 1's sessions and lifts, and that they change otherwise; nothing for a program of one week. Every id is
/// the tests' own.
/// </summary>
[TestClass]
public sealed class CX20ProgramLaterWeeksDomainTests
{
    private static readonly Guid Tenant = Guid.Parse("0193a020-0000-7000-8000-000000000001");
    private static readonly Guid Template = Guid.Parse("0193a020-0000-7000-8000-000000000002");
    private static readonly Guid Squat = Guid.Parse("0193a020-0000-7000-8000-000000000003");
    private static readonly Guid Bench = Guid.Parse("0193a020-0000-7000-8000-000000000004");
    private static readonly Guid Row = Guid.Parse("0193a020-0000-7000-8000-000000000005");
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 10, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void CX20a5TheRuleIsPinnedByItsKeyAndVersion()
    {
        Assert.AreEqual(("HouseProgramLaterWeeks", "1.0"), (HouseProgramLaterWeeks.Key, HouseProgramLaterWeeks.Version));
    }

    [TestMethod]
    public void CX20a5AProgramOfOneWeekHasNoLaterWeeks()
    {
        Assert.IsNull(HouseProgramLaterWeeks.Of(Program(Week(Day("Day A", Lift(Squat, Share(70m), Share(70m)))))));
    }

    [TestMethod]
    public void CX20a5ASquatByShareAndABenchTypedRisingEveryWeekReadHeavier()
    {
        decimal[] shares = [70m, 75m, 80m, 85m];
        decimal[] bench = [40m, 42.5m, 45m, 47.5m];
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(4, week => Week(
                Day("Day A", Lift(Squat, Share(shares[week]), Share(shares[week]), Share(shares[week]))),
                Day("Day B", Lift(Bench, Typed(bench[week]), Typed(bench[week]))))));

        // In pounds alike.
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(4, week => Week(Day("Day A", Lift(Bench, Typed(bench[week] * 2, TrainingLoadUnit.Pound))))));
    }

    [TestMethod]
    public void CX20a5AWeekWhereALiftFallsOrNothingRisesReadsTheSameLifts()
    {
        foreach (var (what, shares) in new (string, decimal[])[]
        {
            ("70, 75, 80 then 65 %", [70m, 75m, 80m, 65m]),
            ("70, 70, 75, 80 %: a week where nothing rises", [70m, 70m, 75m, 80m]),
            ("level every week", [70m, 70m, 70m, 70m]),
        })
        {
            Assert.AreEqual(
                HouseProgramLaterWeeksAnswer.SameLifts,
                Of(4, week => Week(Day("Day A", Lift(Squat, Share(shares[week]), Share(shares[week]))))),
                what);
        }
    }

    [TestMethod]
    public void CX20a5OneLiftLevelAndAnotherRisingEveryWeekReadsHeavier()
    {
        decimal[] squat = [70m, 75m, 80m, 85m];
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(4, week => Week(Day("Day A", Lift(Squat, Share(squat[week])), Lift(Row, Share(70m))))));

        // A lift whose weight is none, by RPE, never falls and never rises: the squat still rises every week.
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(4, week => Week(Day("Day A", Lift(Squat, Share(squat[week])), Lift(Row, ByRpe(8m))))));
    }

    [TestMethod]
    public void CX20a5EveryLiftOnLastTimeAndStepOrByRpeReadsTheSameLifts()
    {
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(4, _ => Week(Day("Day A", Lift(Squat, LastTimeStep(), LastTimeStep()), Lift(Row, LastTimeStep())))));
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(4, week => Week(Day("Day A", Lift(Squat, ByRpe(7m + (week * 0.5m))), Lift(Row, Epley(7m + (week * 0.5m)))))));
    }

    [TestMethod]
    public void CX20a5ALiftThatChangesItsKindOrUnitReadsTheSameLifts()
    {
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(2, week => Week(Day("Day A", Lift(Squat, week == 0 ? Share(70m) : ByRpe(8m))))),
            "a share in week 1, by RPE in week 2");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(2, week => Week(Day("Day A", Lift(Squat, week == 0 ? Typed(60m) : Typed(140m, TrainingLoadUnit.Pound))))),
            "typed in kg, then in lb");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(2, week => Week(Day("Day A", Lift(Squat, week == 0 ? Typed(60m) : Share(80m))))),
            "typed, then a share");

        // Sets of one lift in one week that mix a share and a typed weight give no weight to compare.
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(2, week => Week(Day("Day A", Lift(Squat, Share(70m + (week * 5)), Typed(60m + (week * 5)))))),
            "a share and a typed weight mixed");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(2, week => Week(Day("Day A", Lift(Squat, Typed(60m + (week * 5)), Typed(130m + (week * 5), TrainingLoadUnit.Pound))))),
            "two units in one week");
    }

    [TestMethod]
    public void CX20a5MoreRepsAtTheSameWeightReadTheSameLiftsAndWarmUpsAreNotCounted()
    {
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLifts,
            Of(3, week => Week(Day("Day A", Lift(Squat, Typed(60m, reps: 5 + week), Typed(60m, reps: 5 + week))))),
            "more reps at the same weight");

        // Warm-ups that fall while the working sets rise: heavier.
        decimal[] working = [60m, 62.5m, 65m];
        decimal[] warmUp = [40m, 30m, 20m];
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(3, week => Week(Day("Day A", Lift(Squat, Typed(warmUp[week], warmUp: true), Typed(working[week]), Typed(working[week]))))));

        // The top working set decides: a back-off set that falls while the top set rises.
        decimal[] top = [80m, 82.5m, 85m];
        decimal[] backOff = [70m, 65m, 60m];
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(3, week => Week(Day("Day A", Lift(Squat, Share(top[week]), Share(backOff[week]))))));
    }

    [TestMethod]
    public void CX20a5AnotherLiftOrSessionOrOrderInALaterWeekReadsChanges()
    {
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.Changes,
            Of(4, week => Week(Day("Day A", week == 2 ? [Lift(Squat, Share(70m)), Lift(Row, Typed(30m))] : [Lift(Squat, Share(70m))]))),
            "another lift in week 3");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.Changes,
            Of(2, week => week == 0
                ? Week(Day("Day A", Lift(Squat, Share(70m))))
                : Week(Day("Day A", Lift(Squat, Share(75m))), Day("Day B", Lift(Bench, Typed(40m))))),
            "a session more in week 2");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.Changes,
            Of(2, week => Week(Day(
                "Day A",
                week == 0
                    ? [Lift(Squat, Share(70m)), Lift(Bench, Typed(40m))]
                    : [Lift(Bench, Typed(42.5m)), Lift(Squat, Share(75m))]))),
            "the same lifts in another order");
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.Changes,
            Of(2, week => Week(
                Day("Day A", Lift(week == 0 ? Squat : Bench, Share(70m))),
                Day("Day B", Lift(week == 0 ? Bench : Squat, Share(70m))))),
            "the same lifts on other days");

        // Another day's name or another weekday changes nothing the rule reads.
        Assert.AreEqual(
            HouseProgramLaterWeeksAnswer.SameLiftsHeavier,
            Of(2, week => Week(new TrainingSessionBlueprint(
                week == 0 ? "Day A" : "Heavy day",
                week * 2,
                null,
                [Lift(Squat, Share(70m + (week * 5))) with { Position = 1 }]))));
    }

    private static HouseProgramLaterWeeksAnswer? Of(int weeks, Func<int, TrainingWeekBlueprint> week) =>
        HouseProgramLaterWeeks.Of(Program([.. Enumerable.Range(0, weeks).Select(week)]));

    private static ProgramTemplateVersion Program(params TrainingWeekBlueprint[] weeks) =>
        ProgramTemplateVersion.Create(Tenant, Template, 1, new ProgramBlueprint("CX20 Strength", null, weeks), true, Now);

    private static TrainingWeekBlueprint Week(params TrainingSessionBlueprint[] sessions) => new(null, true, sessions);

    private static TrainingSessionBlueprint Day(string name, params ExercisePrescriptionBlueprint[] lifts) =>
        new(name, name == "Day A" ? 0 : 2, null, [.. lifts.Select((lift, index) => lift with { Position = index + 1 })]);

    private static ExercisePrescriptionBlueprint Lift(Guid exerciseId, params SetPrescriptionBlueprint[] sets) =>
        new(
            exerciseId,
            "Program's name",
            1,
            false,
            PrescriptionModificationPolicy.Locked,
            null,
            [],
            [],
            [.. sets.Select((set, index) => set with { Position = index + 1 })]);

    private static SetPrescriptionBlueprint Share(decimal percentage, int reps = 5) =>
        Set(TrainingLoadStrategy.PercentageWorkingMax, reps, percentage: percentage);

    private static SetPrescriptionBlueprint Typed(
        decimal weight,
        TrainingLoadUnit unit = TrainingLoadUnit.Kilogram,
        int reps = 5,
        bool warmUp = false) =>
        Set(TrainingLoadStrategy.Direct, reps, direct: weight, unit: unit, warmUp: warmUp);

    /// <summary>A set the trainee picks a weight for at an RPE, with no load prescribed.</summary>
    private static SetPrescriptionBlueprint ByRpe(decimal rpe) => Set(TrainingLoadStrategy.None, 5, rpe: rpe);

    /// <summary>A set whose weight the Epley curve works out from the max at an RPE.</summary>
    private static SetPrescriptionBlueprint Epley(decimal rpe) => Set(TrainingLoadStrategy.RpeBasedEpley, 5, rpe: rpe);

    private static SetPrescriptionBlueprint LastTimeStep() =>
        Set(TrainingLoadStrategy.LastTimeStep, 8, direct: 40m, step: 2.5m);

    private static SetPrescriptionBlueprint Set(
        TrainingLoadStrategy strategy,
        int reps,
        decimal? direct = null,
        decimal? percentage = null,
        decimal? rpe = null,
        decimal? step = null,
        TrainingLoadUnit unit = TrainingLoadUnit.Kilogram,
        bool warmUp = false) =>
        new(
            1,
            warmUp ? TrainingSetType.WarmUp : TrainingSetType.Normal,
            reps,
            reps,
            strategy,
            direct,
            strategy == TrainingLoadStrategy.None ? null : unit,
            percentage,
            step,
            rpe,
            ExertionDisplayPreference.Rpe,
            null,
            null,
            null);
}
