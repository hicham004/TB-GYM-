using TB.Gym.Modules.Subscriptions;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX03a (SUB-019; the owner's Q3, 2 December 2026): a person reads the house's tiers as Free,
/// Pro and Max, from one source; <see cref="HouseTier.ProPlus"/> keeps its name in code, and the sentences that name a
/// tier take it from that source.
/// </summary>
[TestClass]
public sealed class CX03aHouseTierNamesDomainTests
{
    private static readonly string[] SentencesBefore =
    [
        "A Max place isn't open for you yet. Your ask is kept in line; don't send money until a place opens.",
        "Max is closed: TB Gym's settings give it no places. Book this ask once Max opens again, or close it.",
        "Max is booked from the trainee's ask, so its places are kept.",
        "Free is TB Gym's own plan for people training on their own: it starts and renews by itself, and nobody changes it by hand.",
        "Free",
    ];

    [TestMethod]
    public void CX03aEveryTierIsNamedAndProPlusReadsPro()
    {
        var named = Enum.GetValues<HouseTier>().Select(tier => (tier, HouseTierNames.Of(tier))).ToArray();

        CollectionAssert.AreEqual(
            new[] { (HouseTier.Free, "Free"), (HouseTier.ProPlus, "Pro"), (HouseTier.Max, "Max") },
            named);
        Assert.AreEqual(nameof(HouseTier.ProPlus), HouseTier.ProPlus.ToString(), "The code's name stays ProPlus.");
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => HouseTierNames.Of((HouseTier)0));
    }

    [TestMethod]
    public void CX03aTheSentencesThatNameATierTakeItFromTheSource()
    {
        // The words stay as they were: only where the names come from changed. Free's stored name is data, not the
        // screen's name, and keeps its own constant.
        string[] said =
        [
            MaxPlacesRule.PlaceNotOpenMessage,
            MaxPlacesRule.ClosedForStaffMessage,
            MaxPlanRule.ByAskRefusal,
            new HouseFreePlanException().Message,
            HouseFreePlanRule.Name,
        ];
        CollectionAssert.AreEqual(SentencesBefore, said);
    }
}
