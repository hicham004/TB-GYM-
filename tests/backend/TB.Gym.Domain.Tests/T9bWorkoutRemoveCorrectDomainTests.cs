using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T9b (ADR 0042, decision D5): a finished workout of one's own is removed, stamped with who and
/// when and keeping when it was finished; a logged set of one is corrected within a logged set's limits, numbers that
/// already stand changing nothing; a program's workout, a running one and a removed one are never removed or corrected,
/// each refusal leaving the workout as it was.
/// </summary>
[TestClass]
public sealed class T9bWorkoutRemoveCorrectDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-0000000009b1");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-0000000009b1");
    private static readonly Guid UserId = Guid.Parse("40000000-0000-0000-0000-0000000009b1");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-0000000009b1");
    private static readonly DateTimeOffset Now = new(2026, 11, 19, 9, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Finished = Now.AddMinutes(40);
    private static readonly DateTimeOffset Later = Now.AddDays(1);

    [TestMethod]
    public void T9bAFinishedWorkoutOfOnesOwnIsRemovedWithWhoAndWhenAndKeepsItsRows()
    {
        var (workout, squat) = FinishedOwn();
        var sequence = workout.MutationSequence;

        workout.Remove(UserId, Later);

        Assert.AreEqual(
            (WorkoutExecutionStatus.Voided, (DateTimeOffset?)Later, (Guid?)UserId, true, (DateTimeOffset?)Finished, sequence + 1),
            (workout.Status, workout.RemovedAtUtc, workout.RemovedByUserId, workout.IsRemoved, workout.CompletedAtUtc, workout.MutationSequence));
        Assert.AreEqual((1, 2), (workout.Exercises.Count, squat.Sets.Count), "Nothing in it is erased.");
        Assert.AreEqual((5, 800m, true), (squat.Sets.First().ActualRepetitions, squat.Sets.First().ActualLoad, squat.Sets.First().IsCompleted));
    }

    [TestMethod]
    public void T9bARemovedWorkoutTakesNoChangeAndStaysAsItWas()
    {
        var (workout, squat) = FinishedOwn();
        var set = squat.Sets.First();
        workout.Remove(UserId, Later);
        var sequence = workout.MutationSequence;
        Action[] changes =
        [
            () => workout.AddOwnExercise(SquatId, "Back Squat", 1),
            () => workout.AddOwnSet(squat.Id),
            () => workout.RemoveOwnSet(squat.Sets.Last().Id),
            () => workout.RecordSetActual(set.Id, 5, 80m, TrainingLoadUnit.Kilogram, null, true, null),
            () => workout.Complete(Later),
            () => workout.Discard(UserId, Later),
            () => workout.Remove(UserId, Later.AddMinutes(1)),
            () => workout.CorrectSet(set.Id, 5, 80m, TrainingLoadUnit.Kilogram, null),
            () => workout.RegisterMutation(),
        ];

        foreach (var change in changes)
        {
            var refused = Assert.ThrowsExactly<InvalidOperationException>(change);
            Assert.AreEqual(WorkoutExecution.VoidedRefusal, refused.Message);
        }

        Assert.AreEqual(
            (WorkoutExecutionStatus.Voided, (DateTimeOffset?)Later, sequence, (DateTimeOffset?)Finished, 1, 2, (decimal?)800m),
            (workout.Status, workout.RemovedAtUtc, workout.MutationSequence, workout.CompletedAtUtc, workout.Exercises.Count,
                squat.Sets.Count, set.ActualLoad));
    }

    [TestMethod]
    public void T9bAProgramsWorkoutARunningOneAndADiscardedOneAreNeverRemovedOrCorrected()
    {
        // A program's workout, running or finished: refused as a program's, unchanged.
        var program = N9b2OwnWorkoutDomainTests.StartProgram();
        var programSet = program.Exercises.Single().Sets.First();
        program.RecordSetActual(programSet.Id, 5, 80m, TrainingLoadUnit.Kilogram, 8m, true, null);
        foreach (var finish in new[] { false, true })
        {
            if (finish)
            {
                program.Complete(Finished);
            }

            var sequence = program.MutationSequence;
            var notOwnRemove = Assert.ThrowsExactly<OwnWorkoutConflictException>(() => program.Remove(UserId, Later));
            var notOwnCorrect = Assert.ThrowsExactly<OwnWorkoutConflictException>(
                () => program.CorrectSet(programSet.Id, 5, 85m, TrainingLoadUnit.Kilogram, 8m));
            Assert.AreEqual(
                (OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnRemoveMessage,
                    OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnCorrectMessage),
                (notOwnRemove.Code, notOwnRemove.Message, notOwnCorrect.Code, notOwnCorrect.Message));
            Assert.AreEqual(
                (sequence, (DateTimeOffset?)null, (decimal?)80m),
                (program.MutationSequence, program.RemovedAtUtc, programSet.ActualLoad));
        }

        // A workout of one's own still running is changed in the player or discarded.
        var running = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = running.AddOwnExercise(SquatId, "Back Squat", 1);
        running.RecordSetActual(squat.Sets.Single().Id, 5, 800m, TrainingLoadUnit.Kilogram, null, true, null);
        var runningSequence = running.MutationSequence;
        var notFinishedRemove = Assert.ThrowsExactly<OwnWorkoutConflictException>(() => running.Remove(UserId, Later));
        var notFinishedCorrect = Assert.ThrowsExactly<OwnWorkoutConflictException>(
            () => running.CorrectSet(squat.Sets.Single().Id, 5, 80m, TrainingLoadUnit.Kilogram, null));
        Assert.AreEqual(
            (OwnWorkoutConflictException.NotFinishedCode, OwnWorkoutConflictException.NotFinishedRemoveMessage,
                OwnWorkoutConflictException.NotFinishedCode, OwnWorkoutConflictException.NotFinishedCorrectMessage),
            (notFinishedRemove.Code, notFinishedRemove.Message, notFinishedCorrect.Code, notFinishedCorrect.Message));
        Assert.AreEqual(
            (WorkoutExecutionStatus.InProgress, runningSequence, (decimal?)800m),
            (running.Status, running.MutationSequence, squat.Sets.Single().ActualLoad));

        // A discarded one is out of the record.
        running.Discard(UserId, Finished);
        foreach (var change in new Action[]
                 {
                     () => running.Remove(UserId, Later),
                     () => running.CorrectSet(squat.Sets.Single().Id, 5, 80m, TrainingLoadUnit.Kilogram, null),
                 })
        {
            Assert.AreEqual(WorkoutExecution.RemovedRefusal, Assert.ThrowsExactly<InvalidOperationException>(change).Message);
        }

        Assert.AreEqual(WorkoutExecutionStatus.Discarded, running.Status);
        var (finished, _) = FinishedOwn();
        Assert.ThrowsExactly<ArgumentException>(() => finished.Remove(Guid.Empty, Later));
        Assert.AreEqual((WorkoutExecutionStatus.Completed, false), (finished.Status, finished.IsRemoved));
    }

    [TestMethod]
    public void T9bALoggedSetIsCorrectedWithinItsLimitsAndKeepsItsTickAndNote()
    {
        var workout = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 1);
        var set = squat.Sets.Single();
        workout.RecordSetActual(set.Id, 5, 800m, TrainingLoadUnit.Kilogram, 8m, true, "Felt light.");
        workout.Complete(Finished);
        var sequence = workout.MutationSequence;

        Assert.IsTrue(workout.CorrectSet(set.Id, 6, 80.0004m, TrainingLoadUnit.Kilogram, 7.5m));

        Assert.AreEqual(
            ((int?)6, (decimal?)80m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (decimal?)7.5m, true, "Felt light."),
            (set.ActualRepetitions, set.ActualLoad, set.ActualLoadUnit, set.ActualRpe, set.IsCompleted, set.ClientNote));
        Assert.AreEqual(
            (WorkoutExecutionStatus.Completed, sequence + 1, (DateTimeOffset?)Finished, false),
            (workout.Status, workout.MutationSequence, workout.CompletedAtUtc, workout.IsRemoved));

        // Numbers that already stand change nothing, 80 being 80.000; a unit with no weight means nothing.
        Assert.IsFalse(workout.CorrectSet(set.Id, 6, 80.000m, TrainingLoadUnit.Kilogram, 7.5m));
        Assert.AreEqual(sequence + 1, workout.MutationSequence);
        Assert.IsTrue(workout.CorrectSet(set.Id, 6, null, TrainingLoadUnit.Pound, null));
        Assert.AreEqual(
            ((int?)6, (decimal?)null, (TrainingLoadUnit?)null, (decimal?)null, sequence + 2),
            (set.ActualRepetitions, set.ActualLoad, set.ActualLoadUnit, set.ActualRpe, workout.MutationSequence));
        Assert.IsFalse(workout.CorrectSet(set.Id, 6, null, TrainingLoadUnit.Kilogram, null));

        // Another unit is a correction of its own: kilograms are never turned into pounds.
        Assert.IsTrue(workout.CorrectSet(set.Id, 6, 175m, TrainingLoadUnit.Pound, null));
        Assert.AreEqual(((decimal?)175m, (TrainingLoadUnit?)TrainingLoadUnit.Pound), (set.ActualLoad, set.ActualLoadUnit));
        Assert.AreEqual(sequence + 3, workout.MutationSequence);
    }

    [TestMethod]
    public void T9bACorrectionIsRefusedAsTheSetRouteRefusesAndLeavesTheSetAsItWas()
    {
        var workout = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 2);
        var logged = squat.Sets.First();
        var empty = squat.Sets.Last();
        workout.RecordSetActual(logged.Id, 5, 100m, TrainingLoadUnit.Kilogram, 8m, true, null);
        workout.RecordSetActual(empty.Id, 3, null, null, null, false, null);
        workout.Complete(Finished);
        var sequence = workout.MutationSequence;

        // Nothing typed: T5a's words.
        Assert.AreEqual(
            OwnWorkoutRule.NothingTypedRefusal,
            Assert.ThrowsExactly<ArgumentException>(() => workout.CorrectSet(logged.Id, null, null, null, null)).Message);
        // The limits: reps, a weight, a weight with no unit, an effort off the scale.
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.CorrectSet(logged.Id, 201, 100m, TrainingLoadUnit.Kilogram, null));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.CorrectSet(logged.Id, 5, 2_001m, TrainingLoadUnit.Kilogram, null));
        Assert.ThrowsExactly<ArgumentException>(() => workout.CorrectSet(logged.Id, 5, 100m, null, null));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.CorrectSet(logged.Id, 5, 100m, TrainingLoadUnit.Kilogram, 10.5m));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => workout.CorrectSet(logged.Id, 5, 100m, TrainingLoadUnit.Kilogram, 7.25m));
        // A set never ticked done, and a set of another workout.
        var notLogged = Assert.ThrowsExactly<OwnWorkoutConflictException>(
            () => workout.CorrectSet(empty.Id, 3, 60m, TrainingLoadUnit.Kilogram, null));
        Assert.AreEqual(
            (OwnWorkoutConflictException.SetNotLoggedCode, OwnWorkoutConflictException.SetNotLoggedMessage),
            (notLogged.Code, notLogged.Message));
        Assert.ThrowsExactly<ArgumentException>(() => workout.CorrectSet(Guid.NewGuid(), 5, 80m, TrainingLoadUnit.Kilogram, null));

        Assert.AreEqual(
            ((int?)5, (decimal?)100m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (decimal?)8m, true),
            (logged.ActualRepetitions, logged.ActualLoad, logged.ActualLoadUnit, logged.ActualRpe, logged.IsCompleted));
        Assert.AreEqual(((int?)3, (decimal?)null, false), (empty.ActualRepetitions, empty.ActualLoad, empty.IsCompleted));
        Assert.AreEqual(sequence, workout.MutationSequence);
    }

    /// <summary>A finished workout of one's own: a squat of two sets, the first logged 5 × 800 kg, the second not.</summary>
    private static (WorkoutExecution Workout, WorkoutExercisePerformance Squat) FinishedOwn()
    {
        var workout = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 2);
        workout.RecordSetActual(squat.Sets.First().Id, 5, 800m, TrainingLoadUnit.Kilogram, null, true, null);
        workout.Complete(Finished);
        return (workout, squat);
    }
}
