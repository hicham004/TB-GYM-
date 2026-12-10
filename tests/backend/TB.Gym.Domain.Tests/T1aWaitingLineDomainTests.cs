using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T1a, sign-up's dead ends (D13, CLI-024, CLI-025): a sign-up whose email is proven waits in
/// the house's line for a place and is kept to a house day, the sweep's setting for how long, the date of birth sign-up
/// checked that stays on a trainee's profile, and the email that tells a person let in that their place is open. The
/// house keeps Beirut's time: two hours ahead of UTC in winter and three from 00:00 on Sun 29 Mar 2026, whose midnight
/// the clocks skipped, until Sun 25 Oct 2026, when 23:00 to 24:00 on Saturday came twice. Read on Tue 17 Nov 2026.
/// Every name, number and address here is the tests' own.
/// </summary>
[TestClass]
public sealed class T1aWaitingLineDomainTests
{
    private static readonly TimeZoneInfo Beirut = TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut");
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-00000000071a");
    private static readonly Guid TraineeUserId = Guid.Parse("20000000-0000-0000-0000-00000000071a");
    private static readonly Guid HouseCoachUserId = Guid.Parse("20000000-0000-0000-0000-00000000071b");
    private static readonly Guid InvitedUserId = Guid.Parse("20000000-0000-0000-0000-00000000071c");
    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-00000000071a");
    private static readonly DateOnly Today = new(2026, 11, 17);
    private static readonly DateTimeOffset Now = new(2026, 11, 17, 9, 0, 0, TimeSpan.Zero);

    /// <summary>The date of birth sign-up checked against the house's age.</summary>
    private static readonly DateOnly SignUpBirthDate = new(1990, 6, 1);

    private const string BirthDateStays = "Your date of birth stays on your profile. Change it if it is wrong.";

    private const string WaitingDaysSentence =
        "TraineeSignUps:RemoveWaitingAfterDays must be a whole number of days from 1 to 365.";

    private const string UnconfirmedDaysSentence =
        "TraineeSignUps:RemoveUnconfirmedAfterDays must be a whole number of days from 1 to 90.";

    private const string IntervalSentence = "TraineeSignUps:SweepIntervalSeconds must be from 60 to 86400 seconds.";

    private const string PlaceOpenedSentence = "A place opened and your account is ready. Sign in to start training.";

    private const string SignInUrl = "https://app.oakhall.example/auth/sign-in";

    // ---- the last day a waiting sign-up is kept (D13, L4) ----

    [TestMethod]
    public void AConfirmationLateInTheEveningUtcIsAlreadyTheNextDayInBeirutAndIsCountedFromThere()
    {
        // Thu 12 Nov 2026 22:30 UTC is Fri 13 Nov 00:30 in Beirut: its first day is Friday, not UTC's Thursday.
        var winter = Utc(2026, 11, 12, 22, 30);
        Assert.AreEqual(Day(2026, 11, 13), TraineeSignUpRule.WaitingUntil(winter, 0, Beirut));
        Assert.AreEqual(Day(2027, 2, 11), TraineeSignUpRule.WaitingUntil(winter, 90, Beirut), "Ninety days after Friday.");
        Assert.AreEqual(
            Day(2027, 2, 10),
            TraineeSignUpRule.WaitingUntil(winter, 90, TimeZoneInfo.Utc),
            "A house that kept UTC would count from Thursday: the zone is the house's.");

        // A second before Beirut's midnight is still Thursday there.
        Assert.AreEqual(Day(2026, 11, 12), TraineeSignUpRule.WaitingUntil(Utc(2026, 11, 12, 21, 59, 59), 0, Beirut));
        Assert.AreEqual(Day(2026, 11, 13), TraineeSignUpRule.WaitingUntil(Utc(2026, 11, 12, 22, 0), 0, Beirut));

        // Kept through 11 Feb 2027, ninety calendar days after Friday, and over at Beirut's next midnight.
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(winter, 90, Beirut, Utc(2027, 2, 10, 22, 30)), "Ninety days exactly.");
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(winter, 90, Beirut, Utc(2027, 2, 11, 21, 59, 59)), "Its last second.");
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(winter, 90, Beirut, Utc(2027, 2, 11, 22, 0)), "00:00 on 12 Feb.");

        // Sun 12 Jul 2026 21:30 UTC is Mon 13 Jul 00:30 on summer time.
        var summer = Utc(2026, 7, 12, 21, 30);
        Assert.AreEqual(Day(2026, 7, 13), TraineeSignUpRule.WaitingUntil(summer, 0, Beirut));
        Assert.AreEqual(Day(2026, 10, 11), TraineeSignUpRule.WaitingUntil(summer, 90, Beirut));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(summer, 90, Beirut, Utc(2026, 10, 11, 20, 59, 59)));
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(summer, 90, Beirut, Utc(2026, 10, 11, 21, 0)), "00:00 on 12 Oct, summer time.");
    }

    [TestMethod]
    public void NinetyDaysAcrossTheMarchClockChangeEndAtSummerTimesMidnight()
    {
        // Thu 15 Jan 2026 at 12:00 in Beirut, on winter time: its last day is Wed 15 Apr, on summer time.
        var since = Utc(2026, 1, 15, 10, 0);
        Assert.AreEqual(Day(2026, 4, 15), TraineeSignUpRule.WaitingUntil(since, 90, Beirut));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 4, 15, 20, 59, 59)), "23:59:59 on its last day.");
        Assert.IsTrue(
            TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 4, 15, 21, 0)),
            "00:00 on 16 Apr is 21:00 UTC on summer time, an hour before winter time's midnight.");
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 4, 15, 21, 30)));

        // The day before the change, Sat 28 Mar at 12:00: Fri 26 Jun.
        Assert.AreEqual(Day(2026, 6, 26), TraineeSignUpRule.WaitingUntil(Utc(2026, 3, 28, 10, 0), 90, Beirut));
    }

    [TestMethod]
    public void NinetyDaysAcrossTheOctoberClockChangeEndAtWinterTimesMidnight()
    {
        // Thu 20 Aug 2026 at 12:00 in Beirut, on summer time: its last day is Wed 18 Nov, on winter time.
        var since = Utc(2026, 8, 20, 9, 0);
        Assert.AreEqual(Day(2026, 11, 18), TraineeSignUpRule.WaitingUntil(since, 90, Beirut));
        Assert.IsFalse(
            TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 11, 18, 21, 30)),
            "Still 23:30 on its last day: summer time's midnight is past, winter time's is not.");
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 11, 18, 21, 59, 59)));
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(since, 90, Beirut, Utc(2026, 11, 18, 22, 0)), "00:00 on 19 Nov.");
    }

    [TestMethod]
    public void TheNightsTheClocksChangeAreReadOnTheHousesClock()
    {
        // Forward: Sat 28 Mar 2026 23:59:59 is followed by Sun 29 Mar 01:00.
        var lastSecondOfSaturday = Utc(2026, 3, 28, 21, 59, 59);
        Assert.AreEqual(Day(2026, 3, 28), TraineeSignUpRule.WaitingUntil(lastSecondOfSaturday, 0, Beirut));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(lastSecondOfSaturday, 0, Beirut, lastSecondOfSaturday));
        Assert.IsTrue(
            TraineeSignUpRule.WaitingIsOver(lastSecondOfSaturday, 0, Beirut, Utc(2026, 3, 28, 22, 0)),
            "Over as the clocks land at 01:00 on Sunday.");

        var asTheClocksLand = Utc(2026, 3, 28, 22, 0);
        Assert.AreEqual(Day(2026, 3, 29), TraineeSignUpRule.WaitingUntil(asTheClocksLand, 0, Beirut));
        Assert.IsFalse(
            TraineeSignUpRule.WaitingIsOver(asTheClocksLand, 0, Beirut, Utc(2026, 3, 29, 20, 59, 59)),
            "Sunday is twenty-three hours long and kept whole.");
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(asTheClocksLand, 0, Beirut, Utc(2026, 3, 29, 21, 0)), "00:00 on Monday.");

        // A day kept from Saturday 00:30 ends with Sunday, the day whose midnight was skipped.
        Assert.AreEqual(Day(2026, 3, 29), TraineeSignUpRule.WaitingUntil(Utc(2026, 3, 27, 22, 30), 1, Beirut));

        // Back: Sat 24 Oct 2026 23:00 to 24:00 came twice, and Saturday is twenty-five hours long.
        var firstTime = Utc(2026, 10, 24, 20, 30);
        var secondTime = Utc(2026, 10, 24, 21, 30);
        foreach (var since in new[] { Utc(2026, 10, 23, 21, 0), firstTime, secondTime })
        {
            Assert.AreEqual(Day(2026, 10, 24), TraineeSignUpRule.WaitingUntil(since, 0, Beirut), $"{since:u}");
            Assert.IsFalse(
                TraineeSignUpRule.WaitingIsOver(since, 0, Beirut, Utc(2026, 10, 24, 21, 59, 59)),
                $"{since:u}: 23:59:59 on Saturday, the second time.");
            Assert.IsTrue(
                TraineeSignUpRule.WaitingIsOver(since, 0, Beirut, Utc(2026, 10, 24, 22, 0)),
                $"{since:u}: 00:00 on Sunday, which came once.");
        }
    }

    [TestMethod]
    public void DaysAreCountedOnTheHousesCalendarSoAClockChangeNeverMovesTheLastDay()
    {
        // The last day is the house day the wait started on, plus the days kept: an hour next to midnight across a
        // clock change lands on the same last day as the rest of that day.

        // Fri 20 Mar 2026 23:30 and 22:30 on winter time: ninety calendar days later is Thu 18 Jun, on summer time.
        Assert.AreEqual(Day(2026, 6, 18), TraineeSignUpRule.WaitingUntil(Utc(2026, 3, 20, 21, 30), 90, Beirut));
        Assert.AreEqual(Day(2026, 6, 18), TraineeSignUpRule.WaitingUntil(Utc(2026, 3, 20, 20, 30), 90, Beirut));

        // Sat 1 Aug 2026 00:30 and 01:30 on summer time: Fri 30 Oct, on winter time.
        var afterMidnight = Utc(2026, 7, 31, 21, 30);
        Assert.AreEqual(Day(2026, 10, 30), TraineeSignUpRule.WaitingUntil(afterMidnight, 90, Beirut));
        Assert.AreEqual(Day(2026, 10, 30), TraineeSignUpRule.WaitingUntil(Utc(2026, 7, 31, 22, 30), 90, Beirut));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(afterMidnight, 90, Beirut, Utc(2026, 10, 30, 21, 59, 59)));
        Assert.IsTrue(
            TraineeSignUpRule.WaitingIsOver(afterMidnight, 90, Beirut, Utc(2026, 10, 30, 22, 0)),
            "00:00 on Sat 31 Oct, winter time.");

        // One day kept from Sat 24 Oct 00:30, the night whose 23:00 to 24:00 came twice: Sunday 25 Oct.
        Assert.AreEqual(Day(2026, 10, 25), TraineeSignUpRule.WaitingUntil(Utc(2026, 10, 23, 21, 30), 1, Beirut));
    }

    [TestMethod]
    public void OnEveryHalfHourOf2026TheWaitEndsAtAHouseMidnightAndNeverBeforeItsDaysHavePassed()
    {
        var wrong = new List<string>();
        for (var since = Utc(2026, 1, 1, 0, 0); since < Utc(2027, 1, 1, 0, 0); since = since.AddMinutes(30))
        {
            var local = TimeZoneInfo.ConvertTime(since, Beirut);
            var startedOn = DateOnly.FromDateTime(local.DateTime);
            foreach (var keepDays in new[] { 0, 1, 90 })
            {
                var until = TraineeSignUpRule.WaitingUntil(since, keepDays, Beirut);
                var nextMidnight = TraineeSignUpRule.StartOfDayUtc(until.AddDays(1), Beirut);
                var fullDays = since.AddDays(keepDays);

                // The house's calendar alone; across the spring change the days kept are an hour short of whole.
                if (until != startedOn.AddDays(keepDays) ||
                    TraineeSignUpRule.WaitingIsOver(since, keepDays, Beirut, nextMidnight.AddSeconds(-1)) ||
                    !TraineeSignUpRule.WaitingIsOver(since, keepDays, Beirut, nextMidnight) ||
                    nextMidnight <= fullDays.AddHours(-1) ||
                    nextMidnight > fullDays.AddHours(25))
                {
                    wrong.Add($"{since:u} kept {keepDays}: until {until:yyyy-MM-dd}, over at {nextMidnight:u}");
                }
            }
        }

        // Over exactly at the house's midnight after the last day, as the week's own days read it: the calendar's count
        // of days, never more than an hour short of the days kept in full, and within the day after.
        Assert.AreEqual(string.Empty, string.Join(Environment.NewLine, wrong.Take(10)), $"{wrong.Count} instants");
    }

    [TestMethod]
    public void KeepingNoDaysKeepsTheHouseDayItStartedAndANegativeKeepingOrNoZoneIsRefused()
    {
        // Tue 17 Nov 2026 at 11:00 in Beirut.
        Assert.AreEqual(Today, TraineeSignUpRule.WaitingUntil(Now, 0, Beirut));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(Now, 0, Beirut, Now));
        Assert.IsFalse(TraineeSignUpRule.WaitingIsOver(Now, 0, Beirut, Utc(2026, 11, 17, 21, 59, 59)), "The day itself is kept.");
        Assert.IsTrue(TraineeSignUpRule.WaitingIsOver(Now, 0, Beirut, Utc(2026, 11, 17, 22, 0)), "The next day it is over.");
        Assert.AreEqual(Today.AddDays(1), TraineeSignUpRule.WaitingUntil(Now, 1, Beirut));
        Assert.AreEqual(Day(2027, 2, 15), TraineeSignUpRule.WaitingUntil(Now, 90, Beirut));

        foreach (var keepDays in new[] { -1, -90, int.MinValue })
        {
            Assert.ThrowsExactly<ArgumentOutOfRangeException>(
                () => TraineeSignUpRule.WaitingUntil(Now, keepDays, Beirut), $"{keepDays}");
            Assert.ThrowsExactly<ArgumentOutOfRangeException>(
                () => TraineeSignUpRule.WaitingIsOver(Now, keepDays, Beirut, Now), $"{keepDays}");
        }

        Assert.ThrowsExactly<ArgumentNullException>(() => TraineeSignUpRule.WaitingUntil(Now, 90, null!));
        Assert.ThrowsExactly<ArgumentNullException>(() => TraineeSignUpRule.WaitingIsOver(Now, 90, null!, Now));
    }

    // ---- when the email was proven, and the line's turn (D13) ----

    [TestMethod]
    public void AnEmailProvenThroughItsLinkIsMarkedOnceAndALaterTapKeepsTheFirstMoment()
    {
        var signUp = Waiting();
        Assert.IsNull(signUp.EmailConfirmedAtUtc);
        Assert.AreEqual(Now, signUp.WaitingSinceUtc, "Until the link is tapped, the wait counts from the form.");

        signUp.MarkEmailConfirmed(Now.AddHours(2));

        Assert.AreEqual(Now.AddHours(2), signUp.EmailConfirmedAtUtc);
        Assert.AreEqual(Now.AddHours(2), signUp.WaitingSinceUtc, "The turn in the line is the confirmation's.");

        // A link tapped again, later or with an earlier clock, keeps the first moment.
        signUp.MarkEmailConfirmed(Now.AddDays(1));
        signUp.MarkEmailConfirmed(Now.AddHours(1));
        Assert.AreEqual(Now.AddHours(2), signUp.EmailConfirmedAtUtc);
        Assert.AreEqual(Now.AddHours(2), signUp.WaitingSinceUtc);

        // Proving the email gives no place: the sign-up still waits, with what was typed.
        Assert.IsTrue(signUp.IsPending);
        Assert.IsNull(signUp.ConfirmedAtUtc);
        Assert.IsNull(signUp.ClientProfileId);
        Assert.AreEqual(("Lina", "Haddad", (DateOnly?)SignUpBirthDate), (signUp.FirstName, signUp.LastName, signUp.BirthDate));
        Assert.AreEqual(Now, signUp.RequestedAtUtc, "When the form was sent never moves.");
    }

    [TestMethod]
    public void AConfirmationStampedBeforeTheFormWasSentIsCountedFromTheForm()
    {
        var early = Waiting();
        early.MarkEmailConfirmed(Now.AddMinutes(-3));
        Assert.AreEqual(Now, early.EmailConfirmedAtUtc, "Never before the form, as the database's check says.");
        Assert.AreEqual(Now, early.WaitingSinceUtc);

        var atOnce = Waiting();
        atOnce.MarkEmailConfirmed(Now);
        Assert.AreEqual(Now, atOnce.EmailConfirmedAtUtc);

        var aSecondLater = Waiting();
        aSecondLater.MarkEmailConfirmed(Now.AddSeconds(1));
        Assert.AreEqual(Now.AddSeconds(1), aSecondLater.EmailConfirmedAtUtc);
    }

    [TestMethod]
    public void ASignUpThatAlreadyHasItsPlaceIsNeverMarked()
    {
        // Someone signed in who joined at once proved nothing through a link.
        var joined = TraineeSignUp.Joined(HouseId, TraineeUserId, ProfileId, Now);
        joined.MarkEmailConfirmed(Now.AddHours(1));
        Assert.IsNull(joined.EmailConfirmedAtUtc);
        Assert.AreEqual(Now, joined.WaitingSinceUtc);

        // A sign-up given its place before its link was tapped is not marked afterwards.
        var confirmed = Waiting();
        confirmed.Confirm(ProfileId, Now.AddHours(1));
        confirmed.MarkEmailConfirmed(Now.AddHours(2));
        Assert.IsNull(confirmed.EmailConfirmedAtUtc);
        Assert.AreEqual(Now.AddHours(1), confirmed.ConfirmedAtUtc);
    }

    [TestMethod]
    public void TakingAPlaceKeepsWhenTheEmailWasProven()
    {
        var signUp = Waiting();
        signUp.MarkEmailConfirmed(Now.AddHours(1));

        // Let in three days later, when the week had room.
        signUp.Confirm(ProfileId, Now.AddDays(3));

        Assert.AreEqual(Now.AddHours(1), signUp.EmailConfirmedAtUtc, "The two moments are two columns.");
        Assert.AreEqual(Now.AddDays(3), signUp.ConfirmedAtUtc, "The week's count reads when the place was given.");
        Assert.AreEqual(Now.AddHours(1), signUp.WaitingSinceUtc);
        Assert.IsFalse(signUp.IsPending);
        Assert.AreEqual(ProfileId, signUp.ClientProfileId);
        Assert.IsNull(signUp.FirstName, "What was typed lives on the profile alone from here.");
        Assert.IsNull(signUp.LastName);
        Assert.IsNull(signUp.BirthDate);

        signUp.MarkEmailConfirmed(Now.AddDays(4));
        Assert.AreEqual(Now.AddHours(1), signUp.EmailConfirmedAtUtc);
    }

    // ---- how long a waiting sign-up is kept: the setting (CLI-025) ----

    [TestMethod]
    public void AWaitingSignUpIsKeptNinetyDaysAsShippedAndFromOneToThreeHundredAndSixtyFive()
    {
        var shipped = new TraineeSignUpOptions();
        Assert.AreEqual(90, shipped.RemoveWaitingAfterDays);
        Assert.AreEqual(
            (1, 365),
            (TraineeSignUpOptions.MinimumRemoveWaitingAfterDays, TraineeSignUpOptions.MaximumRemoveWaitingAfterDays));
        Assert.IsNull(shipped.Validate());

        (int Days, string? Refusal)[] cases =
        [
            (1, null),
            (2, null),
            (90, null),
            (364, null),
            (365, null),
            (0, WaitingDaysSentence),
            (366, WaitingDaysSentence),
            (-1, WaitingDaysSentence),
            (-90, WaitingDaysSentence),
            (int.MinValue, WaitingDaysSentence),
            (int.MaxValue, WaitingDaysSentence),
        ];

        foreach (var (days, refusal) in cases)
        {
            Assert.AreEqual(refusal, new TraineeSignUpOptions { RemoveWaitingAfterDays = days }.Validate(), $"{days} days");
        }

        // A sweep switched off still has to read: a host with a wrong setting does not start.
        Assert.AreEqual(
            WaitingDaysSentence,
            new TraineeSignUpOptions { SweepEnabled = false, RemoveWaitingAfterDays = 0 }.Validate());
    }

    [TestMethod]
    public void AWrongWaitingKeepIsNamedAfterTheConfirmationDaysAndBeforeTheInterval()
    {
        (int Unconfirmed, int Waiting, int Seconds, string Refusal)[] cases =
        [
            (0, 0, 3_600, UnconfirmedDaysSentence),
            (91, 366, 59, UnconfirmedDaysSentence),
            (2, 0, 59, WaitingDaysSentence),
            (2, 366, 86_401, WaitingDaysSentence),
            (2, int.MinValue, 0, WaitingDaysSentence),
            (2, 90, 59, IntervalSentence),
            (2, 365, 86_401, IntervalSentence),
        ];

        foreach (var (unconfirmed, waiting, seconds, refusal) in cases)
        {
            var options = new TraineeSignUpOptions
            {
                RemoveUnconfirmedAfterDays = unconfirmed,
                RemoveWaitingAfterDays = waiting,
                SweepIntervalSeconds = seconds,
            };

            Assert.AreEqual(refusal, options.Validate(), $"{unconfirmed} days, {waiting} days, {seconds} seconds");
        }
    }

    [TestMethod]
    public void ARefusedWaitingKeepIsNamedAndItsValueIsNeverQuoted()
    {
        (int Days, string Wrong)[] cases =
        [
            (4_321, "4321"),
            (-37, "37"),
            (366, "366"),
            (98_765, "98765"),
            (int.MaxValue, "2147483647"),
            (int.MinValue, "2147483648"),
        ];

        foreach (var (days, wrong) in cases)
        {
            var refusal = new TraineeSignUpOptions { RemoveWaitingAfterDays = days }.Validate();

            Assert.IsNotNull(refusal, $"{days} days");
            Assert.Contains("TraineeSignUps:RemoveWaitingAfterDays", refusal);
            Assert.DoesNotContain("RemoveUnconfirmedAfterDays", refusal);
            Assert.DoesNotContain("SweepIntervalSeconds", refusal);
            Assert.DoesNotContain(wrong, refusal, "The refusal reaches a log line: it never carries what was set.");
        }
    }

    // ---- the status read's day ----

    [TestMethod]
    public void TheStatusReadsLastDayIsAddedLastAndSaysNothingUnlessTold()
    {
        // Added after every older one, and followed only by TB Gym's coach card (the trainee fix plan's CX19c) and
        // TB Gym's WhatsApp (CX30).
        var parameters = typeof(TraineeSignUpStatusView).GetConstructors().Single().GetParameters();
        var day = parameters[^3];
        var coach = parameters[^2];
        var contact = parameters[^1];

        Assert.AreEqual(nameof(TraineeSignUpStatusView.WaitingUntil), day.Name);
        Assert.AreEqual(typeof(DateOnly?), day.ParameterType);
        Assert.IsTrue(day.HasDefaultValue);
        Assert.IsNull(day.DefaultValue);
        Assert.AreEqual(nameof(TraineeSignUpStatusView.Coach), coach.Name);
        Assert.AreEqual(typeof(HouseCoachCardView), coach.ParameterType);
        Assert.IsTrue(coach.HasDefaultValue);
        Assert.IsNull(coach.DefaultValue);
        Assert.AreEqual(nameof(TraineeSignUpStatusView.Contact), contact.Name);
        Assert.AreEqual(typeof(TraineeSignUpContactView), contact.ParameterType);
        Assert.IsTrue(contact.HasDefaultValue);
        Assert.IsNull(contact.DefaultValue);
        var closed = new TraineeSignUpStatusView(TraineeSignUpStatus.Closed);
        Assert.IsNull(closed.WaitingUntil);
        Assert.IsNull(closed.Coach);
        Assert.IsNull(closed.Contact);
    }

    // ---- the date of birth stays (CLI-024) ----

    [TestMethod]
    public void ATraineesProfileIsMadeWithTheDateSignUpChecked()
    {
        var birthDate = typeof(ClientProfile)
            .GetMethod(nameof(ClientProfile.CreateForHouseSignUp))!
            .GetParameters()
            .Single(parameter => parameter.Name == "birthDate");
        Assert.AreEqual(typeof(DateOnly), birthDate.ParameterType, "Never without one.");

        Assert.AreEqual(SignUpBirthDate, Trainee().BirthDate);
    }

    [TestMethod]
    public void ATraineesIntakeWithoutADateOfBirthIsRefusedAndChangesNothing()
    {
        var profile = Trainee();

        // The same save changes a name and a goal too: the whole save is refused.
        var refusal = Assert.ThrowsExactly<ArgumentException>(
            () => profile.UpdateIntake(Intake(null, firstName: "Rana", goals: "Run a 10k"), Today));

        Assert.AreEqual(BirthDateStays, refusal.Message);
        Assert.AreEqual(ClientProfile.BirthDateStaysSentence, refusal.Message, "The API answers with the same sentence.");
        Assert.AreEqual(BirthDateStays, refusal.PersonMessage());
        Assert.AreEqual(SignUpBirthDate, profile.BirthDate);
        Assert.AreEqual(("Lina", (string?)null, (decimal?)null), (profile.FirstName, profile.Goals, profile.HeightCentimeters));
        Assert.AreEqual(ClientOnboardingStatus.NotStarted, profile.OnboardingStatus);
    }

    [TestMethod]
    public void AnEmptiedDateIsRefusedBeforeTheHealthStepAndTheSetUpChecks()
    {
        // An intake that is valid in every other way: still refused, the date named.
        var valid = Trainee();
        var refusal = Assert.ThrowsExactly<ArgumentException>(() => valid.UpdateIntake(Intake(null), Today));
        Assert.AreEqual(BirthDateStays, refusal.Message);
        Assert.AreEqual(SignUpBirthDate, valid.BirthDate);

        // A health answer added while the step is closed is refused for the date first: the date is the first thing said.
        var closedStep = Trainee();
        var dateFirst = Assert.ThrowsExactly<ArgumentException>(
            () => closedStep.UpdateIntake(Intake(null, allergies: "Hazelnut weals"), Today, healthStepOpen: false));
        Assert.AreEqual(BirthDateStays, dateFirst.Message);
        Assert.ThrowsExactly<HealthStepClosedException>(
            () => closedStep.UpdateIntake(Intake(SignUpBirthDate, allergies: "Hazelnut weals"), Today, healthStepOpen: false),
            "With the date kept, the health step's own refusal stands.");
        Assert.IsNull(closedStep.Allergies);

        // Finishing the set-up without a date is refused the same way, before the set-up's own sentence.
        var finishing = Trainee();
        var onboarding = Assert.ThrowsExactly<ArgumentException>(() => finishing.CompleteOnboarding(Intake(null), Today, Now));
        Assert.AreEqual(BirthDateStays, onboarding.Message);
        Assert.AreEqual(ClientOnboardingStatus.NotStarted, finishing.OnboardingStatus);
        Assert.IsNull(finishing.OnboardingCompletedAtUtc);

        // And once set up, the date's sentence comes before the one about what set-up asked for.
        var setUp = Trainee();
        setUp.CompleteOnboarding(Intake(SignUpBirthDate), Today, Now);
        Assert.AreEqual(ClientOnboardingStatus.Completed, setUp.OnboardingStatus);
        var afterSetUp = Assert.ThrowsExactly<ArgumentException>(() => setUp.UpdateIntake(Intake(null), Today));
        Assert.AreEqual(BirthDateStays, afterSetUp.Message);
        Assert.AreEqual(SignUpBirthDate, setUp.BirthDate);
    }

    [TestMethod]
    public void ATraineeMayCorrectTheDate()
    {
        var profile = Trainee();
        var corrected = Day(1991, 2, 14);

        var changed = profile.UpdateIntake(Intake(corrected), Today);

        Assert.AreEqual(corrected, profile.BirthDate);
        Assert.Contains(nameof(ClientProfile.BirthDate), changed);

        // The same date sent again changes nothing of it.
        var again = profile.UpdateIntake(Intake(corrected), Today);
        Assert.DoesNotContain(nameof(ClientProfile.BirthDate), again);
        Assert.AreEqual(corrected, profile.BirthDate);
    }

    [TestMethod]
    public void AnInvitedClientsIntakeMayStillBeSavedWithoutADate()
    {
        var invited = ClientProfile.CreateForAcceptedInvitation(
            HouseId, InvitedUserId, HouseCoachUserId, "Mira", "Haddad", "mira.haddad@oakhall.example", null, SignUpBirthDate);
        Assert.IsFalse(invited.IsSelfDirected);

        var changed = invited.UpdateIntake(Intake(null, firstName: "Mira"), Today);

        Assert.IsNull(invited.BirthDate, "A coach's client may leave it empty, as before.");
        Assert.Contains(nameof(ClientProfile.BirthDate), changed);

        var neverGiven = ClientProfile.CreateForAcceptedInvitation(
            HouseId, InvitedUserId, HouseCoachUserId, "Mira", "Haddad", "mira.haddad@oakhall.example", null, null);
        neverGiven.UpdateIntake(Intake(null, firstName: "Mira"), Today);
        Assert.IsNull(neverGiven.BirthDate);
    }

    [TestMethod]
    public void AnEndedTraineeIsRefusedAsEndedAndClosingTheAccountStillEmptiesTheDate()
    {
        var profile = Trainee();
        profile.Release(HouseCoachUserId, Now);

        // Ended first: the date's sentence is never what an ended record answers.
        Assert.ThrowsExactly<ClientReleasedException>(() => profile.UpdateIntake(Intake(null), Today));
        Assert.AreEqual(SignUpBirthDate, profile.BirthDate);

        // Closing the account erases the person, the date included (CLI-027); the check allows an anonymised record.
        var changed = profile.Anonymise(Now.AddMinutes(1));
        Assert.Contains(nameof(ClientProfile.BirthDate), changed);
        Assert.IsNull(profile.BirthDate);
        Assert.IsTrue(profile.IsAnonymised);
        Assert.IsTrue(profile.IsSelfDirected);
    }

    // ---- the email a person let in gets (D13, ADR 0021) ----

    [TestMethod]
    public void ThePlaceOpenedEmailSaysAPlaceOpenedAndLinksToSignIn()
    {
        var content = WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened, SignInUrl);

        Assert.AreEqual(
            new WorkspaceNoticeEmailContent(
                "workspace-notice.place-opened",
                1,
                "Your place at TB Gym is open",
                "A place opened and your account is ready. Sign in to start training.\n\nhttps://app.oakhall.example/auth/sign-in\n"),
            content);
        Assert.AreEqual(WorkspaceNoticeEmailTemplates.PlaceOpenedKey, content.TemplateKey);
        Assert.AreEqual(WorkspaceNoticeEmailTemplates.CurrentVersion, content.TemplateVersion);
    }

    [TestMethod]
    public void WithoutAnOriginThePlaceOpenedEmailSaysTheSameWithoutALink()
    {
        foreach (var none in new string?[] { null, string.Empty, "   " })
        {
            var content = WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened, none);

            Assert.AreEqual(
                new WorkspaceNoticeEmailContent(
                    "workspace-notice.place-opened",
                    1,
                    "Your place at TB Gym is open",
                    "A place opened and your account is ready. Sign in to start training.\n"),
                content,
                $"'{none}'");
        }

        Assert.AreEqual(
            WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened, null),
            WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened));
    }

    [TestMethod]
    public void ThePlaceOpenedEmailNamesNoPersonWorkspaceOrDate()
    {
        var content = WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened);
        var withLink = WorkspaceNoticeEmailTemplates.Render(WorkspaceNoticeKind.PlaceOpened, SignInUrl);

        foreach (var text in new[] { content.Subject, content.Body })
        {
            Assert.IsFalse(text.Any(char.IsDigit), $"No date, week or count: '{text}'");
            Assert.DoesNotContain("{", text, "Nothing is composed into the wording.");
            Assert.DoesNotContain("workspace", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("coach", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("@", text);
        }

        // The link is the sign-in page's, the same for everybody: nothing else is added with it.
        Assert.AreEqual(string.Concat(PlaceOpenedSentence, "\n\n", SignInUrl, "\n"), withLink.Body);
        Assert.AreEqual(content.Subject, withLink.Subject);
    }

    [TestMethod]
    public void EveryOtherNoticeIgnoresTheSignInLink()
    {
        var others = Enum.GetValues<WorkspaceNoticeKind>().Where(kind => kind != WorkspaceNoticeKind.PlaceOpened).ToArray();
        Assert.HasCount(5, others);

        foreach (var kind in others)
        {
            var withLink = WorkspaceNoticeEmailTemplates.Render(kind, SignInUrl);

            Assert.AreEqual(WorkspaceNoticeEmailTemplates.Render(kind), withLink, kind.ToString());
            Assert.DoesNotContain("http", withLink.Body, kind.ToString());
            Assert.DoesNotContain("http", withLink.Subject, kind.ToString());
        }

        // A kind with no published wording is refused, link or none.
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => WorkspaceNoticeEmailTemplates.Render(0, SignInUrl));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => WorkspaceNoticeEmailTemplates.Render((WorkspaceNoticeKind)7, SignInUrl));
    }

    [TestMethod]
    public void ThePlaceOpenedKindIsSixAndHasItsOwnWording()
    {
        // Stored by name and number: neither is ever given to another.
        Assert.AreEqual(
            "ClientReleased 1, CoachDeparted 2, InvoiceIssued 3, InvoiceDueSoon 4, InvoiceOverdue 5, PlaceOpened 6",
            string.Join(", ", Enum.GetValues<WorkspaceNoticeKind>().Select(kind => $"{kind} {(int)kind}")));

        var wordings = Enum.GetValues<WorkspaceNoticeKind>().Select(kind => WorkspaceNoticeEmailTemplates.Render(kind)).ToArray();
        Assert.HasCount(6, wordings.Select(wording => wording.TemplateKey).Distinct());
        Assert.HasCount(6, wordings.Select(wording => wording.Subject).Distinct());
        // The removal email alone moved on: since trainee plan T3 its last line names the people who run the space.
        Assert.AreEqual(
            "ClientReleased 2, CoachDeparted 1, InvoiceIssued 1, InvoiceDueSoon 1, InvoiceOverdue 1, PlaceOpened 1",
            string.Join(", ", Enum.GetValues<WorkspaceNoticeKind>()
                .Select(kind => $"{kind} {WorkspaceNoticeEmailTemplates.Render(kind).TemplateVersion}")));
    }

    [TestMethod]
    public void APlaceOpenedNoticeIsAboutTheSignUpForItsPersonAndNamesNoRequester()
    {
        var signUp = Waiting();

        var request = WorkspaceNoticeMailRequest.PlaceOpened(HouseId, TraineeUserId, signUp.Id, Now);

        Assert.AreEqual(WorkspaceNoticeKind.PlaceOpened, request.Kind);
        Assert.AreEqual(HouseId, request.TenantId);
        Assert.AreEqual(TraineeUserId, request.RecipientUserId);
        Assert.AreEqual(signUp.Id, request.SubjectId, "Keyed by the sign-up, so a person let in once is told once.");
        Assert.IsNull(request.RequestedByUserId, "The house's own sweep asked for it.");
        Assert.AreEqual(Now, request.RequestedAtUtc);
        Assert.AreEqual(Now, request.NextAttemptAtUtc);
        Assert.AreEqual(WorkspaceNoticeMailStatus.Pending, request.Status);
        Assert.AreEqual(0, request.AttemptCount);
        Assert.AreEqual(WorkspaceNoticeMailRequest.CurrentSchemaVersion, request.SchemaVersion);
        Assert.IsTrue(request.IsClaimable(Now));

        Assert.ThrowsExactly<ArgumentException>(() => WorkspaceNoticeMailRequest.PlaceOpened(HouseId, Guid.Empty, signUp.Id, Now));
        Assert.ThrowsExactly<ArgumentException>(() => WorkspaceNoticeMailRequest.PlaceOpened(HouseId, TraineeUserId, Guid.Empty, Now));
        Assert.ThrowsExactly<ArgumentException>(() => WorkspaceNoticeMailRequest.PlaceOpened(Guid.Empty, TraineeUserId, signUp.Id, Now));
    }

    // ---- helpers ----

    private static DateOnly Day(int year, int month, int day) => new(year, month, day);

    private static DateTimeOffset Utc(int year, int month, int day, int hour, int minute, int second = 0) =>
        new(year, month, day, hour, minute, second, TimeSpan.Zero);

    /// <summary>A new account's sign-up, sent at <see cref="Now"/> and waiting for its email.</summary>
    private static TraineeSignUp Waiting() =>
        TraineeSignUp.Request(HouseId, TraineeUserId, "Lina", "Haddad", SignUpBirthDate, Now);

    private static ClientProfile Trainee() =>
        ClientProfile.CreateForHouseSignUp(
            HouseId, TraineeUserId, HouseCoachUserId, "Lina", "Haddad", "lina.haddad@oakhall.example", SignUpBirthDate);

    /// <summary>An intake valid in every way but the date it is given.</summary>
    private static ClientIntakeInput Intake(
        DateOnly? birthDate,
        string firstName = "Lina",
        string? goals = "Build strength",
        string? allergies = null) =>
        new(
            firstName,
            "Haddad",
            null,
            birthDate,
            168m,
            LengthUnit.Centimeter,
            null,
            null,
            null,
            null,
            null,
            goals,
            allergies,
            null,
            null);
}
