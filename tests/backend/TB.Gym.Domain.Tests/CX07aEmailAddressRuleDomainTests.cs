using TB.Gym.Modules.Identity;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX07a (CLI-024, CLI-029, the owner's D19): a new account's address is one
/// <c>MailAddress</c> reads as exactly itself, at most 320 characters, whose domain holds a dot with at least two
/// characters after the last one. Every address here is the tests' own.
/// </summary>
[TestClass]
public sealed class CX07aEmailAddressRuleDomainTests
{
    [TestMethod]
    public void TheRuleIsVersionOneOfAtMost320CharactersAndATopLevelOfTwo() =>
        Assert.AreEqual((1, 320, 2, "A valid email address is required."), (
            EmailAddressRule.Version,
            EmailAddressRule.MaximumLength,
            EmailAddressRule.ShortestTopLevelDomain,
            EmailAddressRule.RefusedWords));

    [TestMethod]
    [DataRow("rami@gmail.com")]
    [DataRow("rami@sub.example.lb")]
    [DataRow("rami@xn--mgbh0fb.xn--mgbx4cd0ab")]
    [DataRow("rami.haddad+gym@example.lb")]
    [DataRow("r@ex.co")]
    public void AnAddressWithARealDomainIsAccepted(string address) =>
        Assert.IsTrue(EmailAddressRule.Accepts(address), address);

    /// <summary>A domain with no dot, or nothing or one character after its last dot, can receive no link.</summary>
    [TestMethod]
    [DataRow("rami@gmail")]
    [DataRow("rami@gmail.")]
    [DataRow("rami@gmail.c")]
    [DataRow("rami@localhost")]
    [DataRow("rami@[127.0.0.1]")]
    public void AnAddressWhoseDomainIsNoRealDomainIsRefused(string address) =>
        Assert.IsFalse(EmailAddressRule.Accepts(address), address);

    /// <summary>What <c>MailAddress</c> reads as something else than the text sent: a display name, brackets, spaces.</summary>
    [TestMethod]
    [DataRow("Rami Haddad <rami@gmail.com>")]
    [DataRow("<rami@gmail.com>")]
    [DataRow("\"Rami\" rami@gmail.com")]
    [DataRow(" rami@gmail.com")]
    [DataRow("rami@gmail.com ")]
    public void AnAddressMailAddressReadsAsSomethingElseIsRefused(string address) =>
        Assert.IsFalse(EmailAddressRule.Accepts(address), address);

    [TestMethod]
    [DataRow("")]
    [DataRow("rami")]
    [DataRow("@gmail.com")]
    [DataRow("rami@")]
    [DataRow("rami@@gmail.com")]
    public void WhatIsNoAddressIsRefused(string address)
    {
        Assert.IsFalse(EmailAddressRule.Accepts(address), address);
        Assert.IsFalse(EmailAddressRule.Accepts(null));
    }

    /// <summary>320 characters are the most an address may hold; 321 are refused whatever they are.</summary>
    [TestMethod]
    public void ThreeHundredAndTwentyOneCharactersAreRefused()
    {
        // 64 characters of name, "@", then three labels of 63, one of 60 and "lb", with their dots: 320.
        var name = new string('r', 64);
        var label = new string('a', 63);
        var at320 = $"{name}@{label}.{label}.{label}.{new string('b', 60)}.lb";
        Assert.AreEqual(320, at320.Length);
        Assert.IsTrue(EmailAddressRule.Accepts(at320));

        var at321 = $"{name}@{label}.{label}.{label}.{new string('b', 61)}.lb";
        Assert.AreEqual(321, at321.Length);
        Assert.IsFalse(EmailAddressRule.Accepts(at321));
    }
}
