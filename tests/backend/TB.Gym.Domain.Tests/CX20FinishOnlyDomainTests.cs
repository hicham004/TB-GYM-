using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX20a2 (E2, the lead's call L154): finishing a block's last session completes the block by
/// default (TRN-015), and with <c>completeWhenAllDone</c> false leaves it as it is, every session done, so a Start under
/// the next plan can close it (TRN-013) where a completed block would keep its days to its last day.
/// </summary>
[TestClass]
public sealed class CX20FinishOnlyDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("10000000-0000-0000-0000-00000000c20a");
    private static readonly Guid ClientId = Guid.Parse("20000000-0000-0000-0000-00000000c20a");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-00000000c20a");
    private static readonly DateOnly Start = new(2026, 12, 7);
    private static readonly DateTimeOffset Now = new(2026, 12, 8, 10, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void CX20a2TheLastFinishLeftOpenMarksEverySessionDoneCompletesNothingAndTheBlockStillCancels()
    {
        var block = Block();
        var sessions = Sessions(block);
        foreach (var session in sessions)
        {
            block.MarkSessionStarted(session.Id);
        }

        Assert.IsFalse(block.MarkSessionCompleted(sessions[0].Id, Now, completeWhenAllDone: false));
        Assert.IsFalse(block.MarkSessionCompleted(sessions[1].Id, Now, completeWhenAllDone: false), "The last finish completes nothing.");
        Assert.IsTrue(sessions.All(session => session.IsCompleted));
        Assert.AreEqual(MesocycleStatus.Planned, block.Status);
        Assert.IsTrue(block.BlocksPrimaryOverlap);

        // Left open with nothing in progress, the next Start's close goes through and frees the days.
        block.Cancel(Now.AddDays(1));
        Assert.AreEqual((MesocycleStatus.Cancelled, false), (block.Status, block.BlocksPrimaryOverlap));
    }

    [TestMethod]
    public void CX20a2ByDefaultTheLastFinishCompletesTheBlockAsBefore()
    {
        var block = Block();
        var sessions = Sessions(block);
        foreach (var session in sessions)
        {
            block.MarkSessionStarted(session.Id);
        }

        Assert.IsFalse(block.MarkSessionCompleted(sessions[0].Id, Now));
        Assert.AreEqual(MesocycleStatus.Planned, block.Status);
        Assert.IsTrue(block.MarkSessionCompleted(sessions[1].Id, Now));
        Assert.AreEqual(MesocycleStatus.Completed, block.Status);
        Assert.ThrowsExactly<InvalidOperationException>(() => block.Cancel(Now.AddDays(1)), "A completed block is history.");
    }

    [TestMethod]
    public void CX20a2LeftOpenAFinishBeforeTheLastIsTheSameAndASessionIsNeverFinishedTwice()
    {
        var block = Block();
        var sessions = Sessions(block);
        block.MarkSessionStarted(sessions[0].Id);
        Assert.IsFalse(block.MarkSessionCompleted(sessions[0].Id, Now, completeWhenAllDone: false));
        Assert.AreEqual((true, false), (sessions[0].IsCompleted, sessions[1].IsCompleted));
        Assert.ThrowsExactly<InvalidOperationException>(
            () => block.MarkSessionCompleted(sessions[0].Id, Now, completeWhenAllDone: false));

        // A session not started is never finished, whichever way.
        Assert.ThrowsExactly<InvalidOperationException>(
            () => block.MarkSessionCompleted(sessions[1].Id, Now, completeWhenAllDone: false));
    }

    private static TrainingSession[] Sessions(TrainingMesocycle block) =>
        [.. block.Weeks.Single().Sessions.OrderBy(session => session.ScheduledDate)];

    /// <summary>A one-week block of two sessions, Monday and Wednesday, one typed 40 kg set of 5 each.</summary>
    private static TrainingMesocycle Block() =>
        TrainingMesocycle.CreateSnapshot(
            TenantId,
            ClientId,
            Guid.NewGuid(),
            Guid.NewGuid(),
            Guid.NewGuid(),
            "CX20 Base",
            Start,
            "Asia/Beirut",
            MesocycleKind.Primary,
            TrainingLoadUnit.Kilogram,
            2.5m,
            TrainingLoadRoundingMode.Nearest,
            Guid.NewGuid(),
            new ProgramBlueprint("CX20 Base", null, [new TrainingWeekBlueprint("Week 1", true, [Session("Day A", 0), Session("Day B", 2)])]));

    private static TrainingSessionBlueprint Session(string name, int dayOffset) =>
        new(name, dayOffset, null,
        [
            new ExercisePrescriptionBlueprint(SquatId, "CX20 Back Squat", 1, false, PrescriptionModificationPolicy.CoachApprovedSwap,
                null, [], [],
                [
                    new SetPrescriptionBlueprint(1, TrainingSetType.Normal, 5, 5, TrainingLoadStrategy.Direct, 40m,
                        TrainingLoadUnit.Kilogram, null, null, null, ExertionDisplayPreference.Rpe, 90, null, null,
                        UnroundedRecommendedLoad: 40m, PrescribedLoad: 40m, CalculationStrategyKey: "CoachDirect",
                        CalculationStrategyVersion: "1.0"),
                ]),
        ]);
}
