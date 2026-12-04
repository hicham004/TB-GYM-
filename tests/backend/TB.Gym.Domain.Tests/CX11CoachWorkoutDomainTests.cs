using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX11a1, following TB Gym's starter (TRN-038): a follow's first day falls from the house's today
/// to six days on; a stop ends it once, with its reason beside its end; and the words a refusal uses. Every id and day is
/// the tests' own.
/// </summary>
[TestClass]
public sealed class CX11CoachWorkoutDomainTests
{
    private static readonly Guid Tenant = Guid.Parse("0193a000-0000-7000-8000-000000000001");
    private static readonly Guid Profile = Guid.Parse("0193a000-0000-7000-8000-000000000002");
    private static readonly Guid Listing = Guid.Parse("0193a000-0000-7000-8000-000000000003");
    private static readonly Guid Template = Guid.Parse("0193a000-0000-7000-8000-000000000004");
    private static readonly Guid Version = Guid.Parse("0193a000-0000-7000-8000-000000000005");
    private static readonly Guid Key = Guid.Parse("0193a000-0000-7000-8000-000000000006");
    private static readonly DateOnly Today = new(2026, 12, 4);

    [TestMethod]
    public void CX11aAFollowStartsFromTodayToSixDaysOn()
    {
        foreach (var days in new[] { 0, 1, 5, 6 })
        {
            var follow = Follow(Today.AddDays(days));
            Assert.AreEqual(
                (Today.AddDays(days), true, (DateTimeOffset?)null, (StarterFollowEndReason?)null, 0),
                (follow.StartsOn, follow.IsLive, follow.EndedAtUtc, follow.EndReason, follow.MutationSequence),
                $"{days} days on");
            Assert.IsTrue(StarterFollowRule.InWindow(Today.AddDays(days), Today));
        }

        // Seven days on and yesterday are refused, in the words the route answers with.
        foreach (var day in new[] { Today.AddDays(7), Today.AddDays(-1), DateOnly.MinValue })
        {
            Assert.IsFalse(StarterFollowRule.InWindow(day, Today), $"{day}");
            var refused = Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => Follow(day));
            StringAssert.StartsWith(refused.Message, "Pick a day from today to Thu 10 Dec 2026.");
        }

        Assert.AreEqual(Today.AddDays(6), StarterFollowRule.LastStartDay(Today));
        Assert.AreEqual("Pick a day from today to Thu 10 Dec 2026.", StarterFollowRule.DayRefusal(Today));
    }

    [TestMethod]
    public void CX11aAFollowNamesItsTraineeListingProgramVersionAndKey()
    {
        foreach (var (profile, listing, template, version, key) in new[]
        {
            (Guid.Empty, Listing, Template, Version, Key),
            (Profile, Guid.Empty, Template, Version, Key),
            (Profile, Listing, Guid.Empty, Version, Key),
            (Profile, Listing, Template, Guid.Empty, Key),
            (Profile, Listing, Template, Version, Guid.Empty),
        })
        {
            Assert.ThrowsExactly<ArgumentException>(
                () => StarterFollow.Follow(Tenant, profile, listing, template, version, Today, Today, key));
        }

        Assert.ThrowsExactly<ArgumentException>(
            () => StarterFollow.Follow(Guid.Empty, Profile, Listing, Template, Version, Today, Today, Key));
        var follow = Follow(Today);
        Assert.AreEqual(
            (Tenant, Profile, Listing, Template, Version, Key),
            (follow.TenantId, follow.ClientProfileId, follow.ListingId, follow.TemplateId, follow.TemplateVersionId, follow.IdempotencyKey));
    }

    [TestMethod]
    public void CX11aAStopEndsAFollowOnceWithItsReasonBesideItsEnd()
    {
        var follow = Follow(Today.AddDays(2));
        var stoppedAt = new DateTimeOffset(2026, 12, 4, 10, 30, 0, TimeSpan.Zero);
        Assert.IsTrue(follow.Stop(stoppedAt));
        Assert.AreEqual(
            (false, (DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.Stopped, 1),
            (follow.IsLive, follow.EndedAtUtc, follow.EndReason, follow.MutationSequence));

        // Stopped twice: nothing changes, the first end and its reason stand, and following again ends nothing more.
        Assert.IsFalse(follow.Stop(stoppedAt.AddMinutes(5)));
        Assert.IsFalse(follow.EndFollowedAgain(stoppedAt.AddMinutes(6)));
        Assert.AreEqual(
            ((DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.Stopped, 1),
            (follow.EndedAtUtc, follow.EndReason, follow.MutationSequence));

        // Ended by a new follow (CX11a2's): its own reason, beside its own end.
        var again = Follow(Today);
        Assert.IsTrue(again.EndFollowedAgain(stoppedAt));
        Assert.AreEqual(
            ((DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.FollowedAgain),
            (again.EndedAtUtc, again.EndReason));
        Assert.IsFalse(again.Stop(stoppedAt.AddMinutes(1)));
        Assert.AreEqual(StarterFollowEndReason.FollowedAgain, again.EndReason);
    }

    [TestMethod]
    public void CX11aTheRefusalsSayWhatToDoInPlainWords()
    {
        Assert.AreEqual(
            ("house_program_starter", "TB Gym's starter is free: start it from its card, no plan needed."),
            (StarterFollowRule.StarterCode, StarterFollowRule.StarterMessage));
        Assert.AreEqual(
            ("starter_not_offered", "TB Gym's starter isn't offered now. Pick a program from the list."),
            (StarterFollowRule.NotOfferedCode, StarterFollowRule.NotOfferedMessage));
        Assert.AreEqual(
            ("starter_followed", "You've started Full Body Starter already. Carry on with it, or stop it to start again from week 1."),
            (StarterFollowRule.FollowedCode, StarterFollowRule.FollowedMessage("Full Body Starter")));
    }

    private static StarterFollow Follow(DateOnly startsOn) =>
        StarterFollow.Follow(Tenant, Profile, Listing, Template, Version, startsOn, Today, Key);
}
