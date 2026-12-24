using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Domain.Tests;

[TestClass]
public sealed class SubscriptionRulesTests
{
    [TestMethod]
    public void AdjacentPeriodsDoNotOverlap()
    {
        var first = new SubscriptionPeriod(new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 29));
        var second = new SubscriptionPeriod(first.EndExclusive, new DateOnly(2026, 9, 26));

        Assert.IsFalse(first.Overlaps(second));
        Assert.AreEqual(new DateOnly(2026, 8, 28), first.LastActiveDate);
    }

    [TestMethod]
    public void IntersectingPeriodsOverlap()
    {
        var first = new SubscriptionPeriod(new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 29));
        var second = new SubscriptionPeriod(new DateOnly(2026, 8, 15), new DateOnly(2026, 9, 12));

        Assert.IsTrue(first.Overlaps(second));
        Assert.IsTrue(second.Overlaps(first));
    }
}
