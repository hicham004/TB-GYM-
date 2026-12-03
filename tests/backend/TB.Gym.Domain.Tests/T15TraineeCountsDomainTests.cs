using TB.Gym.Modules.Clients;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T15 (decision D15, CLI-020, SUB-018): the house's trainees are counted on a line of their own,
/// each on the tier the house's read found today, and a trainee on no tier, such as a blocked one, in the total alone.
/// The staff's reads say who is a trainee with flags added last and optional, so a reader that says nothing of them
/// keeps a coach's client.
/// </summary>
[TestClass]
public sealed class T15TraineeCountsDomainTests
{
    [TestMethod]
    public void EachTraineeCountsOnTheirTierAndOneOnNoTierInTheTotalAlone()
    {
        TraineeTier?[] tiers =
        [
            TraineeTier.Free,
            TraineeTier.Free,
            TraineeTier.Free,
            TraineeTier.ProPlus,
            TraineeTier.Max,
            null,
        ];

        var counts = CoachTraineeCountsView.Of(tiers);

        Assert.AreEqual(new CoachTraineeCountsView(6, 3, 1, 1), counts);
        Assert.AreEqual(counts!.Total, counts.Free + counts.ProPlus + counts.Max + 1, "The blocked trainee is in the total alone.");
    }

    [TestMethod]
    public void NoTraineeIsNoLine()
    {
        Assert.IsNull(CoachTraineeCountsView.Of([]));
        Assert.AreEqual(new CoachTraineeCountsView(1, 0, 0, 0), CoachTraineeCountsView.Of([null]), "One blocked trainee is still a trainee.");
        Assert.ThrowsExactly<ArgumentNullException>(() => CoachTraineeCountsView.Of(null!));
    }

    [TestMethod]
    public void TheStaffsReadsAddWhoIsATraineeLastAndOptional()
    {
        foreach (var (record, parameter) in new[]
        {
            (typeof(ClientOverviewRow), nameof(ClientOverviewRow.Trainee)),
            (typeof(CoachClientDetails), nameof(CoachClientDetails.Trainee)),
            (typeof(ClientPlanSummary), nameof(ClientPlanSummary.IsHouseFree)),
        })
        {
            var found = record.GetConstructors().Single().GetParameters().Single(item => item.Name == parameter);
            Assert.IsTrue(found.HasDefaultValue && found.DefaultValue is false, $"{record.Name}.{parameter}");
        }

        foreach (var (record, parameter) in new[]
        {
            (typeof(ClientOverviewRow), nameof(ClientOverviewRow.HouseTier)),
            (typeof(CoachClientDetails), nameof(CoachClientDetails.HouseTier)),
            (typeof(CoachMonthView), nameof(CoachMonthView.Trainees)),
            (typeof(CoachMonthReportView), nameof(CoachMonthReportView.Trainees)),
        })
        {
            var found = record.GetConstructors().Single().GetParameters().Single(item => item.Name == parameter);
            Assert.IsTrue(found.HasDefaultValue && found.DefaultValue is null, $"{record.Name}.{parameter}");
        }
    }
}
