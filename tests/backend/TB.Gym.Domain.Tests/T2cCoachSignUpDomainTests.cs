using TB.Gym.Modules.Identity;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T2c (D19, E18): the coaches' registration form tells nobody whether an email has an account,
/// so a confirmed account's owner is told by the account queue's third notice, which carries no token.
/// </summary>
[TestClass]
public sealed class T2cCoachSignUpDomainTests
{
    private static readonly Guid RequestId = Guid.Parse("40000000-0000-0000-0000-000000002c01");
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);

    /// <summary>
    /// The notice promises no new space (no account can open a second one), sends the owner to sign-in, which also
    /// offers the password reset, and repeats nothing the stranger typed: no name, no space, no address.
    /// </summary>
    [TestMethod]
    public void TheRegistrationNoticeSaysWhatToDoAndCarriesOnlyItsLink()
    {
        const string link = "https://app.tbgym.test/auth/sign-in";
        var notice = AccountActionEmailTemplates.Render(AccountActionKind.RegistrationAttempted, link);

        Assert.AreEqual(("account.registration-attempted", 1), (notice.TemplateKey, notice.TemplateVersion));
        Assert.AreEqual("Somebody tried to register with your TB Gym email", notice.Subject);
        Assert.Contains(
            "Somebody tried to create a coaching space on TB Gym with this email, which already has an account.",
            notice.Body);
        Assert.Contains("If it was you, sign in with it, or reset its password from the sign-in page:", notice.Body);
        Assert.Contains("If this wasn't you, ignore this message.", notice.Body);
        Assert.AreEqual(1, notice.Body.Split("https://", StringSplitOptions.None).Length - 1);
        Assert.Contains(link, notice.Body);
        Assert.DoesNotContain("code=", notice.Body);
        Assert.DoesNotContain("userId", notice.Body);
        CollectionAssert.Contains(AccountActionEmailTemplates.PublishedKeys.ToArray(), notice.TemplateKey);
        Assert.Throws<ArgumentException>(
            () => AccountActionEmailTemplates.Render(AccountActionKind.RegistrationAttempted, " "));
    }

    [TestMethod]
    public void TheRegistrationNoticeMintsNothing()
    {
        Assert.IsFalse(AccountActionKinds.MintsToken(AccountActionKind.RegistrationAttempted));
        var key = AccountActionMailAttempt.BuildProviderIdempotencyKey(RequestId, 1, new string('c', 64));
        var notice = AccountActionMailAttempt.Start(
            RequestId,
            AccountActionKind.RegistrationAttempted,
            1,
            Guid.NewGuid(),
            key,
            Now);
        Assert.Throws<InvalidOperationException>(() => notice.RecordTokenMinted(Now));
        Assert.IsNull(notice.TokenMintedAtUtc);
    }

    /// <summary>The two notices of a form that named an account are told apart by their own keys and words.</summary>
    [TestMethod]
    public void TheCoachesNoticeIsNotTheTraineesNotice()
    {
        var coaches = AccountActionEmailTemplates.Render(AccountActionKind.RegistrationAttempted, "https://app.tbgym.test/auth/sign-in");
        var trainees = AccountActionEmailTemplates.Render(AccountActionKind.SignUpAttempted, "https://app.tbgym.test/train");
        Assert.AreNotEqual(coaches.TemplateKey, trainees.TemplateKey);
        Assert.DoesNotContain("train", coaches.Body);
        Assert.AreEqual(
            AccountActionEmailTemplates.PublishedKeys.Count,
            AccountActionEmailTemplates.PublishedKeys.Distinct().Count());
    }
}
