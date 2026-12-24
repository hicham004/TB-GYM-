using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T2a1, the public sign-up made safe (CLI-024, ADR 0041, ADR 0021): one mailbox takes one
/// place of a house week (<see cref="TraineeMailboxRule"/> v1, L20), a sign-up still waiting for its email takes the
/// latest details, and the account queue's notice that somebody tried to sign up carries no token. Every address here
/// is the tests' own.
/// </summary>
[TestClass]
public sealed class T2aSignUpDoorDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-000000002a01");
    private static readonly Guid UserId = Guid.Parse("20000000-0000-0000-0000-000000002a01");
    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-000000002a01");
    private static readonly Guid RequestId = Guid.Parse("40000000-0000-0000-0000-000000002a01");
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);
    private static readonly string[] AccountKinds =
        ["ConfirmEmail", "ResetPassword", "SignUpAttempted", "PasswordChanged", "RegistrationAttempted"];

    [TestMethod]
    public void TheMailboxRuleIsNamedAndVersioned() =>
        Assert.AreEqual(("TraineeMailbox", 1), (TraineeMailboxRule.Key, TraineeMailboxRule.Version));

    /// <summary>
    /// Gmail, on Google's own word: dots and anything from the first "+" leave the name, and googlemail.com is
    /// gmail.com. The key is lower-case, as the address it compares.
    /// </summary>
    [TestMethod]
    [DataRow("dalia.mansour@gmail.com", "daliamansour@gmail.com")]
    [DataRow("Dalia.Mansour+gym@Gmail.com", "daliamansour@gmail.com")]
    [DataRow("d.a.l.i.a.mansour+one+two@googlemail.com", "daliamansour@gmail.com")]
    [DataRow("  daliamansour@GOOGLEMAIL.COM ", "daliamansour@gmail.com")]
    public void AGmailAddressReachesItsMailboxWithoutDotsOrATag(string address, string key) =>
        Assert.AreEqual(key, TraineeMailboxRule.KeyOf(address));

    /// <summary>Proton and Fastmail, on their own help pages' word: a "+" tag reaches the mailbox; a dot is a letter.</summary>
    [TestMethod]
    [DataRow("dalia.mansour+gym@proton.me", "dalia.mansour@proton.me")]
    [DataRow("dalia+gym@protonmail.com", "dalia@protonmail.com")]
    [DataRow("dalia+gym@protonmail.ch", "dalia@protonmail.ch")]
    [DataRow("dalia+gym@pm.me", "dalia@pm.me")]
    [DataRow("Dalia.Mansour+gym@Fastmail.com", "dalia.mansour@fastmail.com")]
    [DataRow("dalia+gym@fastmail.fm", "dalia@fastmail.fm")]
    public void AProtonOrFastmailAddressLosesOnlyItsTag(string address, string key) =>
        Assert.AreEqual(key, TraineeMailboxRule.KeyOf(address));

    /// <summary>
    /// Every other provider stays as typed (lower-cased): Exchange can give a "+" address a mailbox of its own, Yahoo's
    /// aliases use "-", and iCloud's page could not be read. A name the rule would empty stays as typed too.
    /// </summary>
    [TestMethod]
    [DataRow("dalia.mansour+gym@outlook.com", "dalia.mansour+gym@outlook.com")]
    [DataRow("dalia.mansour+gym@hotmail.com", "dalia.mansour+gym@hotmail.com")]
    [DataRow("dalia.mansour+gym@live.com", "dalia.mansour+gym@live.com")]
    [DataRow("Dalia.Mansour+gym@iCloud.com", "dalia.mansour+gym@icloud.com")]
    [DataRow("dalia-gym@yahoo.com", "dalia-gym@yahoo.com")]
    [DataRow("dalia.mansour+gym@example.test", "dalia.mansour+gym@example.test")]
    [DataRow("dalia.mansour@gmail.com.example.test", "dalia.mansour@gmail.com.example.test")]
    [DataRow("+gym@gmail.com", "+gym@gmail.com")]
    [DataRow("...@gmail.com", "...@gmail.com")]
    [DataRow("+gym@proton.me", "+gym@proton.me")]
    [DataRow("no-at-sign", "no-at-sign")]
    public void AnyOtherAddressStaysAsTyped(string address, string key) =>
        Assert.AreEqual(key, TraineeMailboxRule.KeyOf(address));

    [TestMethod]
    public void TwoSpellingsOfOneGmailMailboxAreOneAndTwoOutlookAddressesAreTwo()
    {
        Assert.AreEqual(TraineeMailboxRule.KeyOf("dalia.mansour@gmail.com"), TraineeMailboxRule.KeyOf("DaliaMansour+week2@googlemail.com"));
        Assert.AreEqual(TraineeMailboxRule.KeyOf("dalia+a@proton.me"), TraineeMailboxRule.KeyOf("dalia+b@proton.me"));
        Assert.AreNotEqual(TraineeMailboxRule.KeyOf("dalia+a@outlook.com"), TraineeMailboxRule.KeyOf("dalia+b@outlook.com"));
        Assert.AreNotEqual(TraineeMailboxRule.KeyOf("dalia.mansour@proton.me"), TraineeMailboxRule.KeyOf("daliamansour@proton.me"));
        Assert.AreNotEqual(TraineeMailboxRule.KeyOf("dalia@gmail.com"), TraineeMailboxRule.KeyOf("dalia@proton.me"));
    }

    /// <summary>
    /// The form sent again for an address still unproven: the latest name and date of birth replace the ones the
    /// sign-up held, tidied as the form's own are, and nothing else moves.
    /// </summary>
    [TestMethod]
    public void AnUnprovenSignUpTakesTheLatestDetailsAndKeepsItsMoment()
    {
        var signUp = TraineeSignUp.Request(HouseId, UserId, "Somebody", "Else", new DateOnly(1970, 1, 1), Now);

        signUp.ReplaceDetails("  Dalia ", " Mansour  ", new DateOnly(1994, 3, 9));

        Assert.AreEqual(("Dalia", "Mansour", new DateOnly(1994, 3, 9)), (signUp.FirstName, signUp.LastName, signUp.BirthDate));
        Assert.AreEqual(Now, signUp.RequestedAtUtc);
        Assert.IsNull(signUp.EmailConfirmedAtUtc);
        Assert.IsTrue(signUp.IsPending);
    }

    /// <summary>Once the email is proven, or the place given, what was typed is the mailbox owner's and stays.</summary>
    [TestMethod]
    public void AProvenOrPlacedSignUpTakesNoNewDetails()
    {
        var proven = TraineeSignUp.Request(HouseId, UserId, "Dalia", "Mansour", new DateOnly(1994, 3, 9), Now);
        proven.MarkEmailConfirmed(Now.AddHours(1));
        Assert.Throws<InvalidOperationException>(() =>
            proven.ReplaceDetails("Somebody", "Else", new DateOnly(1970, 1, 1)));
        Assert.AreEqual(("Dalia", "Mansour"), (proven.FirstName, proven.LastName));

        var placed = TraineeSignUp.Request(HouseId, UserId, "Dalia", "Mansour", new DateOnly(1994, 3, 9), Now);
        placed.Confirm(ProfileId, Now.AddHours(1));
        Assert.Throws<InvalidOperationException>(() =>
            placed.ReplaceDetails("Somebody", "Else", new DateOnly(1970, 1, 1)));
        Assert.IsNull(placed.FirstName);
    }

    [TestMethod]
    public void OnlyTheTwoActionsMintATokenAndTheNoticesComeAfterThem()
    {
        Assert.IsTrue(AccountActionKinds.MintsToken(AccountActionKind.ConfirmEmail));
        Assert.IsTrue(AccountActionKinds.MintsToken(AccountActionKind.ResetPassword));
        Assert.IsFalse(AccountActionKinds.MintsToken(AccountActionKind.SignUpAttempted));
        Assert.IsFalse(AccountActionKinds.MintsToken(AccountActionKind.PasswordChanged));
        Assert.IsFalse(AccountActionKinds.MintsToken(AccountActionKind.RegistrationAttempted));
        CollectionAssert.AreEqual(AccountKinds, Enum.GetNames<AccountActionKind>());
    }

    /// <summary>A notice's attempt never records a mint; an action's still records exactly one.</summary>
    [TestMethod]
    public void ANoticeAttemptRefusesAMintAndAnActionAttemptRecordsOne()
    {
        var key = AccountActionMailAttempt.BuildProviderIdempotencyKey(RequestId, 1, new string('e', 64));
        var notice = AccountActionMailAttempt.Start(RequestId, AccountActionKind.SignUpAttempted, 1, Guid.NewGuid(), key, Now);
        Assert.Throws<InvalidOperationException>(() => notice.RecordTokenMinted(Now));
        Assert.IsNull(notice.TokenMintedAtUtc);
        notice.Succeed(Now.AddSeconds(1));
        Assert.IsTrue(notice.IsCompleted);

        var action = AccountActionMailAttempt.Start(RequestId, AccountActionKind.ConfirmEmail, 1, Guid.NewGuid(), key, Now);
        action.RecordTokenMinted(Now);
        Assert.AreEqual(Now, action.TokenMintedAtUtc);
    }

    /// <summary>
    /// The notice's words are the row's, its one link is the page it is given, and it repeats nothing anybody typed:
    /// no name, no date, no address, no house, plan, price or day.
    /// </summary>
    [TestMethod]
    public void TheSignUpNoticeSaysWhatToDoAndCarriesOnlyItsLink()
    {
        const string link = "https://app.tbgym.test/train";
        var notice = AccountActionEmailTemplates.Render(AccountActionKind.SignUpAttempted, link);

        Assert.AreEqual(("account.sign-up-attempted", 1), (notice.TemplateKey, notice.TemplateVersion));
        Assert.AreEqual("Somebody tried to sign up with your TB Gym email", notice.Subject);
        Assert.Contains(
            "Somebody tried to sign up to train with TB Gym with this email, which already has an account.",
            notice.Body);
        Assert.Contains("Sign in, then open Train with TB Gym:", notice.Body);
        Assert.Contains("If this wasn't you, ignore this message.", notice.Body);
        Assert.AreEqual(1, notice.Body.Split("https://", StringSplitOptions.None).Length - 1);
        Assert.Contains(link, notice.Body);
        CollectionAssert.Contains(AccountActionEmailTemplates.PublishedKeys.ToArray(), notice.TemplateKey);
        Assert.Throws<ArgumentException>(() => AccountActionEmailTemplates.Render(AccountActionKind.SignUpAttempted, " "));
    }
}
