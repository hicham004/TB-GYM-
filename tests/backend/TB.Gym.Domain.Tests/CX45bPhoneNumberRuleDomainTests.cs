using TB.Gym.Modules.Clients;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX45b1 (CLI-006, the lead's call L37): a new or changed phone, trimmed, is at most 32
/// characters, may have a "+" before its first digit and otherwise only digits, spaces, dashes, dots and brackets, and
/// holds 7 to 15 digits. It is stored trimmed, as typed; a stored phone that breaks the rule stays until someone edits
/// it. Every name, address and number here is the tests' own.
/// </summary>
[TestClass]
public sealed class CX45bPhoneNumberRuleDomainTests
{
    private static readonly Guid SpaceId = Guid.Parse("10000000-0000-0000-0000-0000000c45b1");
    private static readonly Guid ClientUserId = Guid.Parse("20000000-0000-0000-0000-0000000c45b1");
    private static readonly Guid CoachUserId = Guid.Parse("20000000-0000-0000-0000-0000000c45b2");
    private static readonly DateOnly Today = new(2026, 12, 4);
    private static readonly DateTimeOffset Now = new(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);

    private const string Words =
        "Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.";

    [TestMethod]
    public void TheRuleIsVersionOneOfAtMost32CharactersAndSevenToFifteenDigits() =>
        Assert.AreEqual((1, 32, 7, 15, Words), (
            PhoneNumberRule.Version,
            PhoneNumberRule.MaximumLength,
            PhoneNumberRule.MinimumDigits,
            PhoneNumberRule.MaximumDigits,
            PhoneNumberRule.RefusedWords));

    [TestMethod]
    [DataRow("+961 70 123 456")]
    [DataRow("70123456")]
    [DataRow("03 123 456")]
    [DataRow("(01) 234-567")]
    [DataRow("+1 (555) 010-2000")]
    [DataRow("70.123.456")]
    [DataRow("(+961) 70 123 456")]
    [DataRow("1234567")]
    [DataRow("123456789012345")]
    [DataRow("+96170000000")]
    public void APhoneNumberIsAccepted(string phone) =>
        Assert.IsTrue(PhoneNumberRule.Accepts(phone), phone);

    [TestMethod]
    [DataRow("call me maybe")]
    [DataRow("+")]
    [DataRow("123456")]
    [DataRow("1234567890123456")]
    [DataRow("70+123456")]
    [DataRow("++96170123456")]
    [DataRow("+961 +70123456")]
    [DataRow("70 12a 3456")]
    [DataRow("70/123/456")]
    [DataRow("70123456 ext 2")]
    [DataRow("٧٠١٢٣٤٥٦")]
    [DataRow("70\t123456")]
    [DataRow("")]
    public void WhatIsNoPhoneNumberIsRefused(string phone)
    {
        Assert.IsFalse(PhoneNumberRule.Accepts(phone), phone);
        Assert.IsFalse(PhoneNumberRule.Accepts(null));
    }

    [TestMethod]
    public void ThirtyTwoCharactersPassAndThirtyThreeAreRefusedWhateverTheDigits()
    {
        var longest = "+961" + new string(' ', 20) + "70123456";
        var tooLong = "+961" + new string(' ', 21) + "70123456";
        Assert.AreEqual((32, 33), (longest.Length, tooLong.Length));

        Assert.IsTrue(PhoneNumberRule.Accepts(longest));
        Assert.IsFalse(PhoneNumberRule.Accepts(tooLong));
    }

    // ---- the intake ----

    [TestMethod]
    public void ANewPhoneThatBreaksTheRuleIsRefusedBeforeAnyFieldChanges()
    {
        foreach (var phone in new[] { "call me maybe", "123456", " 70+123456 ", "+961" + new string(' ', 21) + "70123456" })
        {
            var profile = Invited(phone: null);

            var refusal = Assert.ThrowsExactly<ArgumentException>(
                () => profile.UpdateIntake(Intake(phone, firstName: "Ranya", goals: "Run a 10k"), Today),
                phone);

            Assert.AreEqual(Words, refusal.Message, phone);
            Assert.AreEqual(("Rita", (string?)null, (string?)null), (profile.FirstName, profile.Goals, profile.PhoneNumber), phone);
            Assert.AreEqual(ClientOnboardingStatus.NotStarted, profile.OnboardingStatus, phone);
        }
    }

    [TestMethod]
    public void AChangedPhoneThatBreaksTheRuleIsRefusedAndTheStoredOneKept()
    {
        var profile = Invited(phone: "+961 70 123 456");

        Assert.ThrowsExactly<ArgumentException>(() => profile.UpdateIntake(Intake("+961 70 123 456 or 03"), Today));

        Assert.AreEqual("+961 70 123 456", profile.PhoneNumber);
    }

    [TestMethod]
    public void AGoodPhoneIsStoredTrimmedAsTyped()
    {
        var profile = Invited(phone: null);

        var changed = profile.UpdateIntake(Intake("  (01) 234-567 "), Today);

        Assert.AreEqual("(01) 234-567", profile.PhoneNumber);
        CollectionAssert.Contains(changed.ToArray(), nameof(ClientProfile.PhoneNumber));
    }

    [TestMethod]
    public void AStoredPhoneThatBreaksTheRuleIsKeptBesideAChangedAnswer()
    {
        // As an invitation made before the rule leaves it.
        var profile = Invited(phone: "call me maybe");

        var changed = profile.UpdateIntake(Intake(" call me maybe ", goals: "Run a 10k"), Today);

        Assert.AreEqual(("call me maybe", "Run a 10k"), (profile.PhoneNumber, profile.Goals));
        CollectionAssert.DoesNotContain(changed.ToArray(), nameof(ClientProfile.PhoneNumber));
    }

    [TestMethod]
    public void AnEmptiedPhonePassesEvenWhenTheStoredOneBrokeTheRule()
    {
        foreach (var emptied in new[] { null, "", "   " })
        {
            var profile = Invited(phone: "call me maybe");

            var changed = profile.UpdateIntake(Intake(emptied), Today);

            Assert.IsNull(profile.PhoneNumber, emptied ?? "null");
            CollectionAssert.Contains(changed.ToArray(), nameof(ClientProfile.PhoneNumber), emptied ?? "null");
        }
    }

    [TestMethod]
    public void FinishingTheSetUpKeepsTheRule()
    {
        var refused = Invited(phone: null);
        Assert.ThrowsExactly<ArgumentException>(() => refused.CompleteOnboarding(Intake("call me maybe"), Today, Now));
        Assert.AreEqual((ClientOnboardingStatus.NotStarted, (string?)null), (refused.OnboardingStatus, refused.PhoneNumber));

        var kept = Invited(phone: "call me maybe");
        kept.CompleteOnboarding(Intake("call me maybe"), Today, Now);
        Assert.AreEqual((ClientOnboardingStatus.Completed, "call me maybe"), (kept.OnboardingStatus, kept.PhoneNumber));

        var finished = Invited(phone: null);
        finished.CompleteOnboarding(Intake("+961 70 123 456"), Today, Now);
        Assert.AreEqual((ClientOnboardingStatus.Completed, "+961 70 123 456"), (finished.OnboardingStatus, finished.PhoneNumber));
    }

    [TestMethod]
    public void AHouseTraineesNewPhoneKeepsTheSameRule()
    {
        var trainee = ClientProfile.CreateForHouseSignUp(
            SpaceId, ClientUserId, CoachUserId, "Lina", "Haddad", "lina.haddad@cedarhall.example", new DateOnly(1990, 1, 1));

        Assert.ThrowsExactly<ArgumentException>(() => trainee.UpdateIntake(Intake("call me maybe"), Today));
        Assert.IsNull(trainee.PhoneNumber);
    }

    // ---- the invitation's phone ----

    [TestMethod]
    public void AnInvitationsPhoneComesToItsProfileAsItCame()
    {
        Assert.AreEqual("call me maybe", Invited(phone: " call me maybe ").PhoneNumber);
        Assert.AreEqual("+961 70 123 456", Invited(phone: "+961 70 123 456").PhoneNumber);
    }

    private static ClientProfile Invited(string? phone) =>
        ClientProfile.CreateForAcceptedInvitation(
            SpaceId, ClientUserId, CoachUserId, "Rita", "Daher", "rita.daher@cedarhall.example", phone, null);

    private static ClientIntakeInput Intake(string? phone, string firstName = "Rita", string? goals = "Build strength") =>
        new(
            firstName,
            "Daher",
            phone,
            new DateOnly(1994, 3, 9),
            168m,
            LengthUnit.Centimeter,
            null,
            null,
            null,
            null,
            null,
            goals,
            null,
            null,
            null);
}
