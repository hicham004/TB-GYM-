using TB.Gym.Modules.Identity;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T2a2 (CLI-019, the lead's calls L25 and L27): the password rule is at least 12 characters and
/// at most 128 with no rule about kinds, refusing a password on the bundled list of common ones and one holding the
/// email's name; and the account queue's second notice, that a password changed, carries no token. Every address and
/// password here is the tests' own.
/// </summary>
[TestClass]
public sealed class T2a2PasswordRuleDomainTests
{
    private const string Email = "dalia.mansour@example.test";

    private static readonly Guid RequestId = Guid.Parse("40000000-0000-0000-0000-000000002a02");
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void TheRuleIsTwelveToOneHundredAndTwentyEightCharactersAndItsListHoldsTenThousand() =>
        Assert.AreEqual((12, 128, 4, 10_000), (
            PasswordRule.MinimumLength,
            PasswordRule.MaximumLength,
            PasswordRule.ShortestEmailName,
            PasswordRule.CommonPasswordCount));

    /// <summary>No kinds are asked: twelve small letters, or a few words with spaces, are enough.</summary>
    [TestMethod]
    [DataRow("mountainlake")]
    [DataRow("beirutsunset")]
    [DataRow("cedar and sea at dawn")]
    [DataRow("1234 lemon bicycle")]
    public void APasswordOfTwelveOrMoreWithNoKindsIsAccepted(string password) =>
        Assert.IsNull(PasswordRule.Check(password, Email));

    /// <summary>Shorter than twelve, this rule says nothing: Identity's own "Use at least 12 characters." is the one.</summary>
    [TestMethod]
    [DataRow("")]
    [DataRow("password")]
    [DataRow("dalia.mans")]
    [DataRow("mountainlak")]
    public void APasswordShorterThanTwelveIsLeftToIdentitysLengthCheck(string password)
    {
        Assert.IsNull(PasswordRule.Check(password, Email));
        Assert.IsNull(PasswordRule.Check(null, Email));
    }

    [TestMethod]
    [DataRow("password1234")]
    [DataRow("Password1234")]
    [DataRow("PASSWORDPASSWORD")]
    [DataRow("qwertyqwerty")]
    [DataRow("123qweasdzxc")]
    [DataRow("abcdefghijkl")]
    [DataRow("123456789012")]
    public void APasswordOnTheListIsRefusedWhateverItsCapitals(string password)
    {
        Assert.IsTrue(PasswordRule.IsCommon(password));
        Assert.AreEqual(PasswordRefusal.TooCommon, PasswordRule.Check(password, Email));
    }

    /// <summary>The list's notes (its source and licence) are not passwords.</summary>
    [TestMethod]
    public void TheListsNotesAreNotEntries()
    {
        Assert.IsFalse(PasswordRule.IsCommon("# mit license"));
        Assert.IsFalse(PasswordRule.IsCommon("#"));
        Assert.IsFalse(PasswordRule.IsCommon("mountainlake"));
    }

    /// <summary>
    /// The email's name is the part before the "@" and before any "+" tag, lower-cased and kept whole; a name shorter
    /// than four characters is not looked for, and the domain never is.
    /// </summary>
    [TestMethod]
    [DataRow("Dalia.Mansour@Example.test", "dalia.mansour")]
    [DataRow("dalia.mansour+gym@gmail.com", "dalia.mansour")]
    [DataRow("omar@atlas.example", "omar")]
    [DataRow("lea@atlas.example", null)]
    [DataRow("@example.test", null)]
    [DataRow("no-at-sign", null)]
    [DataRow("", null)]
    public void TheEmailsNameIsItsWholeLocalPart(string email, string? name)
    {
        Assert.AreEqual(name, PasswordRule.EmailName(email));
        Assert.IsNull(PasswordRule.EmailName(null));
    }

    [TestMethod]
    [DataRow("Dalia.Mansour-2026", "dalia.mansour@example.test", true)]
    [DataRow("my-dalia.mansour!", "dalia.mansour+gym@gmail.com", true)]
    [DataRow("omar-lifts-heavy", "omar@atlas.example", true)]
    [DataRow("DaliaMansour-2026", "dalia.mansour@example.test", false)]
    [DataRow("please-let-me-in", "lea@atlas.example", false)]
    [DataRow("AtlasDemo-2026!", "karim@atlas.example", false)]
    public void APasswordHoldingTheEmailsNameIsRefused(string password, string email, bool refused) =>
        Assert.AreEqual(refused ? (PasswordRefusal?)PasswordRefusal.HoldsEmailName : null, PasswordRule.Check(password, email));

    [TestMethod]
    public void UpToOneHundredAndTwentyEightCharactersAreAccepted()
    {
        var longest = string.Concat(Enumerable.Repeat("cedar sea ", 13))[..128];
        Assert.IsNull(PasswordRule.Check(longest, Email));
        Assert.AreEqual(PasswordRefusal.TooLong, PasswordRule.Check(longest + "x", Email));
    }

    /// <summary>The validator Identity runs gives one refusal at most, with a stable code and the app's own words.</summary>
    [TestMethod]
    public async Task TheValidatorAnswersWithTheRulesCodeAndWords()
    {
        var validator = new PasswordRuleValidator();
        var user = new ApplicationUser { Email = Email, UserName = Email };

        Assert.IsTrue((await validator.ValidateAsync(null!, user, "mountainlake")).Succeeded);
        foreach (var (password, code, words) in new[]
                 {
                     ("Password1234", PasswordRule.TooCommonCode, "This password is too common and easy to guess. Try a few words together."),
                     ("Dalia.Mansour-2026", PasswordRule.HoldsEmailNameCode, "Your password can't contain the first part of your email address."),
                     (new string('k', 129), PasswordRule.TooLongCode, "Use at most 128 characters."),
                 })
        {
            var result = await validator.ValidateAsync(null!, user, password);
            Assert.IsFalse(result.Succeeded);
            Assert.AreEqual((code, words), (result.Errors.Single().Code, result.Errors.Single().Description));
            Assert.DoesNotContain(password, words);
        }
    }

    /// <summary>
    /// The notice's words are the row's, its one link is the recovery page it is given, and it names nothing: no
    /// address, no account, no code.
    /// </summary>
    [TestMethod]
    public void TheChangedPasswordNoticeSaysWhatToDoAndCarriesOnlyItsLink()
    {
        const string link = "https://app.tbgym.test/auth/forgot-password";
        var notice = AccountActionEmailTemplates.Render(AccountActionKind.PasswordChanged, link);

        Assert.AreEqual(("account.password-changed", 1), (notice.TemplateKey, notice.TemplateVersion));
        Assert.AreEqual("Your TB Gym password was changed", notice.Subject);
        Assert.Contains("If this was you, nothing else is needed. If it wasn't, reset your password now.", notice.Body);
        Assert.AreEqual(1, notice.Body.Split("https://", StringSplitOptions.None).Length - 1);
        Assert.Contains(link, notice.Body);
        Assert.DoesNotContain("code=", notice.Body);
        Assert.DoesNotContain("userId", notice.Body);
        CollectionAssert.Contains(AccountActionEmailTemplates.PublishedKeys.ToArray(), notice.TemplateKey);
        Assert.Throws<ArgumentException>(() => AccountActionEmailTemplates.Render(AccountActionKind.PasswordChanged, " "));
    }

    [TestMethod]
    public void TheChangedPasswordNoticeMintsNothing()
    {
        Assert.IsFalse(AccountActionKinds.MintsToken(AccountActionKind.PasswordChanged));
        var key = AccountActionMailAttempt.BuildProviderIdempotencyKey(RequestId, 1, new string('f', 64));
        var notice = AccountActionMailAttempt.Start(RequestId, AccountActionKind.PasswordChanged, 1, Guid.NewGuid(), key, Now);
        Assert.Throws<InvalidOperationException>(() => notice.RecordTokenMinted(Now));
        Assert.IsNull(notice.TokenMintedAtUtc);
    }
}
