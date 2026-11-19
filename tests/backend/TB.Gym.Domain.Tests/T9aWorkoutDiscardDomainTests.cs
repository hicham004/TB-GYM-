using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T9a (ADR 0042, decision D5): a workout of one's own still running is discarded, stamped with
/// who and when and nothing else lost; a program's workout and a finished one never are; and a discarded workout takes
/// no change at all, each refusal leaving it as it was.
/// </summary>
[TestClass]
public sealed class T9aWorkoutDiscardDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-0000000009a1");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-0000000009a1");
    private static readonly Guid UserId = Guid.Parse("40000000-0000-0000-0000-0000000009a1");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-0000000009a1");
    private static readonly DateTimeOffset Now = new(2026, 11, 19, 9, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Later = Now.AddMinutes(12);

    [TestMethod]
    public void T9aARunningWorkoutOfOnesOwnIsDiscardedWithWhoAndWhenAndKeepsItsRows()
    {
        var workout = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 2);
        workout.RecordSetActual(squat.Sets.First().Id, 5, 100m, TrainingLoadUnit.Kilogram, null, true, null);
        var sequence = workout.MutationSequence;

        workout.Discard(UserId, Later);

        Assert.AreEqual(
            (WorkoutExecutionStatus.Discarded, (DateTimeOffset?)Later, (Guid?)UserId, true, (DateTimeOffset?)null, sequence + 1),
            (workout.Status, workout.RemovedAtUtc, workout.RemovedByUserId, workout.IsRemoved, workout.CompletedAtUtc, workout.MutationSequence));
        Assert.AreEqual((1, 2), (workout.Exercises.Count, squat.Sets.Count), "Nothing in it is erased.");
        Assert.AreEqual((5, 100m), (squat.Sets.First().ActualRepetitions, squat.Sets.First().ActualLoad));
    }

    [TestMethod]
    public void T9aADiscardedWorkoutTakesNoChangeAndStaysAsItWas()
    {
        var workout = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var squat = workout.AddOwnExercise(SquatId, "Back Squat", 2);
        var set = squat.Sets.Last();
        workout.Discard(UserId, Later);
        var sequence = workout.MutationSequence;
        Action[] changes =
        [
            () => workout.AddOwnExercise(SquatId, "Back Squat", 1),
            () => workout.AddOwnSet(squat.Id),
            () => workout.RemoveOwnSet(set.Id),
            () => workout.RemoveOwnExercise(squat.Id),
            () => workout.RecordSetActual(set.Id, 5, 100m, TrainingLoadUnit.Kilogram, null, true, null),
            () => workout.Complete(Later),
            () => workout.Discard(UserId, Later.AddMinutes(1)),
            () => workout.RegisterMutation(),
        ];

        foreach (var change in changes)
        {
            var refused = Assert.ThrowsExactly<InvalidOperationException>(change);
            Assert.AreEqual(WorkoutExecution.RemovedRefusal, refused.Message);
        }

        Assert.AreEqual(
            (WorkoutExecutionStatus.Discarded, (DateTimeOffset?)Later, sequence, (DateTimeOffset?)null, 1, 2),
            (workout.Status, workout.RemovedAtUtc, workout.MutationSequence, workout.CompletedAtUtc, workout.Exercises.Count, squat.Sets.Count));
    }

    [TestMethod]
    public void T9aAProgramsWorkoutAndAFinishedOneAreNeverDiscarded()
    {
        var program = N9b2OwnWorkoutDomainTests.StartProgram();
        var sequence = program.MutationSequence;
        var notOwn = Assert.ThrowsExactly<OwnWorkoutConflictException>(() => program.Discard(UserId, Later));
        Assert.AreEqual(
            (OwnWorkoutConflictException.NotOwnCode, OwnWorkoutConflictException.NotOwnDiscardMessage),
            (notOwn.Code, notOwn.Message));
        Assert.AreEqual(
            (WorkoutExecutionStatus.InProgress, (DateTimeOffset?)null, (Guid?)null, sequence),
            (program.Status, program.RemovedAtUtc, program.RemovedByUserId, program.MutationSequence));

        var finished = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        finished.Complete(Later);
        var frozen = Assert.ThrowsExactly<InvalidOperationException>(() => finished.Discard(UserId, Later));
        Assert.AreEqual("Completed workout history is immutable.", frozen.Message);
        Assert.AreEqual((WorkoutExecutionStatus.Completed, false), (finished.Status, finished.IsRemoved));

        var running = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        Assert.ThrowsExactly<ArgumentException>(() => running.Discard(Guid.Empty, Later));
        Assert.AreEqual((WorkoutExecutionStatus.InProgress, 0), (running.Status, running.MutationSequence));
    }
}
