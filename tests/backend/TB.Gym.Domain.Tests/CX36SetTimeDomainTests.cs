using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX36a2, a set's time (TRN-055, the lead's calls L357 to L361): a workout's exercise keeps the
/// way it was added with; a hold holds 1 to 3,600 seconds with a weight and an effort when there are some, never reps;
/// cardio holds 1 to 600 whole minutes and nothing else; a set of reps holds no time, a program's included; a tick of
/// one's own holds its way's value; a correction replaces five values by the way and keeps that value; and a coach's
/// workout logs every exercise in reps. Every id and day is the tests' own.
/// </summary>
[TestClass]
public sealed class CX36SetTimeDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-000000000c36");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-000000000c36");
    private static readonly Guid PlankId = Guid.Parse("30000000-0000-0000-0000-000000000c36");
    private static readonly Guid WalkId = Guid.Parse("30000000-0000-0000-0000-000000001c36");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-000000002c36");
    private static readonly Guid TemplateId = Guid.Parse("40000000-0000-0000-0000-000000000c36");
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 9, 0, 0, TimeSpan.Zero);
    private static readonly Guid UserId = Guid.Parse("50000000-0000-0000-0000-000000000c36");

    [TestMethod]
    public void CX36bAnExerciseKeepsTheWayItWasAddedWithAndAProgramsOrACoachsWorkoutsLogReps()
    {
        var workout = StartOwn();
        var plank = workout.AddOwnExercise(PlankId, "Plank", 1, SetLogging.Seconds);
        var walk = workout.AddOwnExercise(WalkId, "Incline walk", 1, SetLogging.Minutes);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 1);
        Assert.AreEqual(
            (SetLogging.Seconds, SetLogging.Minutes, SetLogging.Reps),
            (plank.LoggedAs, walk.LoggedAs, squat.LoggedAs));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.AddOwnExercise(SquatId, "Back Squat", 1, (SetLogging)9));

        // A program's exercise and every exercise of a coach's workout log reps, whatever the library says now (L361).
        Assert.IsTrue(N9b2OwnWorkoutDomainTests.StartProgram().Exercises.All(item => item.LoggedAs == SetLogging.Reps));
        var coach = WorkoutExecution.StartFromHouseSession(
            HouseId,
            ProfileId,
            "Asia/Beirut",
            Now,
            TemplateId,
            HouseSession(PlankId, SquatId),
            null,
            new Dictionary<Guid, string> { [PlankId] = "Plank", [SquatId] = "Back Squat" });
        CollectionAssert.AreEqual(
            new[] { ("Plank", SetLogging.Reps), ("Back Squat", SetLogging.Reps) },
            coach.Exercises.Select(item => (item.ActualExerciseName, item.LoggedAs)).ToArray());

        // An exercise added to a coach's workout later takes the way it is added with, as any exercise of one's own.
        Assert.AreEqual(SetLogging.Seconds, coach.AddOwnExercise(WalkId, "Side plank", 1, SetLogging.Seconds).LoggedAs);
    }

    [TestMethod]
    public void CX36bAHoldTakesOneSecondToAnHourWithAWeightAndAnEffortButNoReps()
    {
        var workout = StartOwn();
        var set = workout.AddOwnExercise(PlankId, "Plank", 1, SetLogging.Seconds).Sets.Single();

        // The edges: 1 and 3,600 kept, 0 and 3,601 refused.
        foreach (var seconds in new[] { 1, 3_600 })
        {
            workout.RecordSetActual(set.Id, null, null, null, null, true, null, seconds);
            Assert.AreEqual((int?)seconds, set.ActualDurationSeconds);
        }

        foreach (var seconds in new[] { 0, 3_601, -5 })
        {
            Assert.AreEqual(
                OwnWorkoutRule.HoldRangeRefusal,
                Refusal(() => workout.RecordSetActual(set.Id, null, null, null, null, true, null, seconds)));
        }

        // A weighted hold keeps its weight in its unit, never converted, and its effort; reps are refused.
        workout.RecordSetActual(set.Id, null, 10m, TrainingLoadUnit.Pound, 8m, true, "Shaky at the end.", 45);
        Assert.AreEqual(
            ((int?)null, (decimal?)10m, (TrainingLoadUnit?)TrainingLoadUnit.Pound, (decimal?)8m, (int?)45, true),
            (set.ActualRepetitions, set.ActualLoad, set.ActualLoadUnit, set.ActualRpe, set.ActualDurationSeconds, set.IsCompleted));
        Assert.AreEqual(
            OwnWorkoutRule.HoldRepsRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, 20, null, null, null, true, null, 45)));
        Assert.AreEqual(
            OwnWorkoutRule.HoldRepsRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, 20, null, null, null, false, null, null)));

        // A tick needs the seconds; a weight alone is not a hold. Unticked, what is typed within the limits is kept.
        Assert.AreEqual(
            OwnWorkoutRule.SecondsMissingRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, null, 10m, TrainingLoadUnit.Kilogram, null, true, null)));
        workout.RecordSetActual(set.Id, null, 12.5m, TrainingLoadUnit.Kilogram, null, false, null);
        Assert.AreEqual(((decimal?)12.5m, (int?)null, false), (set.ActualLoad, set.ActualDurationSeconds, set.IsCompleted));
        workout.RecordSetActual(set.Id, null, null, null, null, false, null);
        Assert.AreEqual(((decimal?)null, (int?)null, false), (set.ActualLoad, set.ActualDurationSeconds, set.IsCompleted));

        // The limits every set keeps hold for a hold: a weight with its unit, RPE 5 to 10.
        Assert.ThrowsExactly<ArgumentException>(() => workout.RecordSetActual(set.Id, null, 10m, null, null, true, null, 45));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.RecordSetActual(set.Id, null, 2_001m, TrainingLoadUnit.Kilogram, null, true, null, 45));
    }

    [TestMethod]
    public void CX36bCardioTakesOneToSixHundredWholeMinutesAndNothingElse()
    {
        var workout = StartOwn();
        var set = workout.AddOwnExercise(WalkId, "Incline walk", 1, SetLogging.Minutes).Sets.Single();

        // The edges: 60 and 36,000 kept; 59, 61 (no whole minute), 36,060 and 0 refused.
        foreach (var seconds in new[] { 60, 36_000, 1_500 })
        {
            workout.RecordSetActual(set.Id, null, null, null, null, true, null, seconds);
            Assert.AreEqual((int?)seconds, set.ActualDurationSeconds);
        }

        foreach (var seconds in new[] { 59, 61, 36_060, 0 })
        {
            Assert.AreEqual(
                OwnWorkoutRule.CardioRangeRefusal,
                Refusal(() => workout.RecordSetActual(set.Id, null, null, null, null, true, null, seconds)),
                seconds.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }

        // Reps, a weight or an effort beside the minutes, or alone: refused (L359).
        foreach (var (reps, load, rpe) in new (int?, decimal?, decimal?)[] { (10, null, null), (null, 20m, null), (null, null, 7m) })
        {
            Assert.AreEqual(
                OwnWorkoutRule.CardioAloneRefusal,
                Refusal(() => workout.RecordSetActual(
                    set.Id, reps, load, load is null ? null : TrainingLoadUnit.Kilogram, rpe, true, null, 1_500)));
            Assert.AreEqual(
                OwnWorkoutRule.CardioAloneRefusal,
                Refusal(() => workout.RecordSetActual(
                    set.Id, reps, load, load is null ? null : TrainingLoadUnit.Kilogram, rpe, false, null, null)));
        }

        // A tick needs the minutes; a unit sent alone is kept nowhere, since cardio holds no weight.
        Assert.AreEqual(
            OwnWorkoutRule.MinutesMissingRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, null, null, null, null, true, null)));
        workout.RecordSetActual(set.Id, null, null, TrainingLoadUnit.Kilogram, null, true, "Easy pace.", 1_500);
        Assert.AreEqual(
            ((int?)1_500, (TrainingLoadUnit?)null, true, (string?)"Easy pace."),
            (set.ActualDurationSeconds, set.ActualLoadUnit, set.IsCompleted, set.ClientNote));
    }

    [TestMethod]
    public void CX36bASetOfRepsHoldsNoTimeAProgramsIncludedAndItsTickIsAsBefore()
    {
        var workout = StartOwn();
        var set = workout.AddOwnExercise(SquatId, "Back Squat", 1).Sets.Single();
        Assert.AreEqual(
            OwnWorkoutRule.RepsOnlyRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, 5, 100m, TrainingLoadUnit.Kilogram, null, true, null, 30)));
        Assert.AreEqual(
            OwnWorkoutRule.NothingTypedRefusal,
            Refusal(() => workout.RecordSetActual(set.Id, null, null, null, null, true, null)));
        workout.RecordSetActual(set.Id, 5, null, null, null, true, null);
        Assert.AreEqual(((int?)5, (int?)null), (set.ActualRepetitions, set.ActualDurationSeconds));

        // A program's set refuses a time, ticked or not; its tick with nothing typed stays valid, as a mobility set.
        var program = N9b2OwnWorkoutDomainTests.StartProgram();
        var programSet = program.Exercises.First().Sets.First();
        Assert.AreEqual(
            OwnWorkoutRule.RepsOnlyRefusal,
            Refusal(() => program.RecordSetActual(programSet.Id, null, null, null, null, true, null, 45)));
        Assert.AreEqual(
            OwnWorkoutRule.RepsOnlyRefusal,
            Refusal(() => program.RecordSetActual(programSet.Id, 5, 80m, TrainingLoadUnit.Kilogram, null, false, null, 45)));
        program.RecordSetActual(programSet.Id, null, null, null, null, true, null);
        Assert.AreEqual((true, (int?)null), (programSet.IsCompleted, programSet.ActualDurationSeconds));

        // A finished program's workout answers as frozen before any time is read, as every other save does.
        program.Complete(Now);
        Assert.ThrowsExactly<InvalidOperationException>(
            () => program.RecordSetActual(programSet.Id, null, null, null, null, true, null, 45));
    }

    [TestMethod]
    public void CX36bACorrectionReplacesFiveValuesByTheWayAndKeepsItsValue()
    {
        var workout = StartOwn();
        var plank = workout.AddOwnExercise(PlankId, "Plank", 1, SetLogging.Seconds).Sets.Single();
        var walk = workout.AddOwnExercise(WalkId, "Incline walk", 1, SetLogging.Minutes).Sets.Single();
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 1).Sets.Single();
        workout.RecordSetActual(plank.Id, null, 10m, TrainingLoadUnit.Kilogram, null, true, null, 45);
        workout.RecordSetActual(walk.Id, null, null, null, null, true, null, 1_500);
        workout.RecordSetActual(squat.Id, 5, 100m, TrainingLoadUnit.Kilogram, 8m, true, null);
        workout.Complete(Now);
        var sequence = workout.MutationSequence;

        // What stands writes nothing; a hold's correction sent with no seconds is refused by the tick's words.
        Assert.IsFalse(workout.CorrectSet(plank.Id, null, 10m, TrainingLoadUnit.Kilogram, null, 45));
        Assert.IsFalse(workout.CorrectSet(walk.Id, null, null, null, null, 1_500));
        Assert.IsFalse(workout.CorrectSet(squat.Id, 5, 100m, TrainingLoadUnit.Kilogram, 8m));
        Assert.AreEqual(sequence, workout.MutationSequence);
        Assert.AreEqual(
            OwnWorkoutRule.SecondsMissingRefusal,
            Refusal(() => workout.CorrectSet(plank.Id, null, 10m, TrainingLoadUnit.Kilogram, null)));
        Assert.AreEqual(
            OwnWorkoutRule.MinutesMissingRefusal,
            Refusal(() => workout.CorrectSet(walk.Id, null, null, null, null)));
        Assert.AreEqual(
            OwnWorkoutRule.NothingTypedRefusal,
            Refusal(() => workout.CorrectSet(squat.Id, null, null, null, 8m)));

        // Each way's shape and limits hold for a correction too.
        Assert.AreEqual(OwnWorkoutRule.HoldRepsRefusal, Refusal(() => workout.CorrectSet(plank.Id, 3, null, null, null, 45)));
        Assert.AreEqual(OwnWorkoutRule.HoldRangeRefusal, Refusal(() => workout.CorrectSet(plank.Id, null, null, null, null, 3_601)));
        Assert.AreEqual(OwnWorkoutRule.CardioAloneRefusal, Refusal(() => workout.CorrectSet(walk.Id, null, null, null, 6m, 1_500)));
        Assert.AreEqual(OwnWorkoutRule.CardioRangeRefusal, Refusal(() => workout.CorrectSet(walk.Id, null, null, null, null, 1_530)));
        Assert.AreEqual(OwnWorkoutRule.RepsOnlyRefusal, Refusal(() => workout.CorrectSet(squat.Id, 5, 100m, TrainingLoadUnit.Kilogram, 8m, 30)));
        Assert.AreEqual(sequence, workout.MutationSequence);

        // The five values replaced: the hold's weight dropped and its seconds changed, the walk's minutes, the squat's reps.
        Assert.IsTrue(workout.CorrectSet(plank.Id, null, null, TrainingLoadUnit.Kilogram, null, 60));
        Assert.AreEqual(
            ((decimal?)null, (TrainingLoadUnit?)null, (int?)60, true),
            (plank.ActualLoad, plank.ActualLoadUnit, plank.ActualDurationSeconds, plank.IsCompleted));
        Assert.IsTrue(workout.CorrectSet(walk.Id, null, null, null, null, 1_800));
        Assert.AreEqual((int?)1_800, walk.ActualDurationSeconds);
        Assert.IsTrue(workout.CorrectSet(squat.Id, 6, 100m, TrainingLoadUnit.Kilogram, 8m));
        Assert.AreEqual(((int?)6, (int?)null), (squat.ActualRepetitions, squat.ActualDurationSeconds));
        Assert.AreEqual(sequence + 3, workout.MutationSequence);

        // Removed, nothing is corrected again.
        workout.Remove(UserId, Now);
        Assert.ThrowsExactly<InvalidOperationException>(() => workout.CorrectSet(plank.Id, null, null, null, null, 30));
    }

    private static WorkoutExecution StartOwn() => WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);

    /// <summary>The words a refusal says to the person, as the set route answers them.</summary>
    private static string Refusal(Action action)
    {
        try
        {
            action();
        }
        catch (ArgumentException exception)
        {
            return TB.Gym.SharedKernel.PersonFacingMessages.PersonMessage(exception);
        }

        throw new AssertFailedException("The change was taken.");
    }

    /// <summary>A published house session of these lifts, one set each, as a coach's workout reads it.</summary>
    private static ProgramTemplateSession HouseSession(params Guid[] exerciseIds) =>
        ProgramTemplateVersion.Create(
                HouseId,
                TemplateId,
                1,
                new ProgramBlueprint(
                    "Full Body Starter",
                    null,
                    [
                        new TrainingWeekBlueprint(
                            "Week 1",
                            true,
                            [
                                new TrainingSessionBlueprint(
                                    "Day A",
                                    0,
                                    null,
                                    [
                                        .. exerciseIds.Select((id, index) => new ExercisePrescriptionBlueprint(
                                            id,
                                            "Program's name",
                                            index + 1,
                                            false,
                                            PrescriptionModificationPolicy.Locked,
                                            null,
                                            [],
                                            [],
                                            [
                                                new SetPrescriptionBlueprint(
                                                    1,
                                                    TrainingSetType.Normal,
                                                    8,
                                                    12,
                                                    TrainingLoadStrategy.None,
                                                    null,
                                                    null,
                                                    null,
                                                    null,
                                                    null,
                                                    ExertionDisplayPreference.Rpe,
                                                    null,
                                                    null,
                                                    null),
                                            ])),
                                    ]),
                            ]),
                    ]),
                true,
                Now)
            .Weeks.Single().Sessions.Single();
}
