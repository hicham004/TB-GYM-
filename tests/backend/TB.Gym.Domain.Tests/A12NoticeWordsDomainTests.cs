using TB.Gym.Modules.Notifications;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// Audit A12 (COACH-12, UIQ-21): the plan and team notices in the screens' words, published as version 2 of
/// their templates, a client leaving named to the staff it tells, and a note's notice naming the workout it
/// is on. A name is data: shortened, written out as typed, never read for tokens.
/// </summary>
[TestClass]
public sealed class A12NoticeWordsDomainTests
{
    private static readonly CommercialNotificationKind[] Reworded =
    [
        CommercialNotificationKind.PaymentRequired,
        CommercialNotificationKind.EnrollmentActivated,
        CommercialNotificationKind.EnrollmentEndingSoon,
        CommercialNotificationKind.EnrollmentExpired,
        CommercialNotificationKind.EnrollmentRenewed,
        CommercialNotificationKind.CoachDeparted,
        CommercialNotificationKind.ClientLeft,
        CommercialNotificationKind.CoachResigned,
        CommercialNotificationKind.CoachWorkoutNote,
        CommercialNotificationKind.ClientWorkoutNote,
    ];

    /// <summary>System words the glossary (UI plan section 6) keeps off screens.</summary>
    private static readonly string[] SystemWords = ["workspace", "service", "access", "enrollment", "activated"];

    [TestMethod]
    public void ThePlanAndTeamNoticesSpeakTheScreensWordsAtTheirSecondVersion()
    {
        foreach (var kind in Enum.GetValues<CommercialNotificationKind>())
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolve(kind, "en", out var template), kind.ToString());
            // A template changed only by this pass moves to version 2; the others keep the wording, and
            // the version, they were delivered with. Critique B14 moved two of them on, notes plan N9d1b the two
            // team notices, whose clients now wait for a coach (C8), and trainee plan T3 the trainee's team notice.
            var expected = kind switch
            {
                CommercialNotificationKind.EnrollmentRenewed => 3,
                CommercialNotificationKind.RenewalRequested => 2,
                CommercialNotificationKind.CoachDeparted or CommercialNotificationKind.CoachResigned => 3,
                CommercialNotificationKind.TraineeStaffChanged => 2,
                _ => Reworded.Contains(kind) ? 2 : 1,
            };
            Assert.AreEqual(expected, template.Version, kind.ToString());
            if (!Reworded.Contains(kind))
            {
                continue;
            }

            foreach (var word in SystemWords)
            {
                Assert.DoesNotContain(word, template.Title + " " + template.Body, StringComparison.OrdinalIgnoreCase,
                    $"The {kind} notice says '{word}'.");
            }
        }

        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.PaymentRequired, "en", out var payment));
        Assert.AreEqual(("Your new plan is waiting for payment", "It starts once your coach has your payment."), (payment.Title, payment.Body));
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.EnrollmentExpired, "en", out var ended));
        Assert.AreEqual(("Your plan has ended", "If you'd like to keep going, ask your coach to renew it."), (ended.Title, ended.Body));
        // A renewal may still be waiting for payment: it says only that the next plan was set up.
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.EnrollmentRenewed, "en", out var renewed));
        Assert.AreEqual("Your coach set up your next plan", renewed.Title);
        Assert.DoesNotContain("started", renewed.Title + renewed.Body, StringComparison.OrdinalIgnoreCase);
        // A coach's departure still names nobody (CLI-014).
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.CoachDeparted, "en", out var departed));
        Assert.DoesNotContain("{", departed.Title + departed.Body);
    }

    [TestMethod]
    public void AClientLeavingIsNamedToTheStaffItTells()
    {
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.ClientLeft, "en", out var template));

        var named = NotificationTemplateCatalog.NameClient(template, " Maya Rahman ");

        Assert.AreEqual("Maya Rahman left your coaching space", named.Title);
        Assert.AreEqual("Their record is kept, read-only, under Former clients.", named.Body);
    }

    [TestMethod]
    public void AWorkoutIsNamedAsPlainTextShortenedAndAWorkoutWithNoNameReadsAWorkout()
    {
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.CoachWorkoutNote, "en", out var coach));
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.ClientWorkoutNote, "en", out var client));

        Assert.AreEqual("Your coach left a note on a workout", NotificationTemplateCatalog.NameWorkout(coach, "   ").Title);
        Assert.AreEqual("Your coach left a note on a workout", NotificationTemplateCatalog.NameWorkout(coach, null).Title);
        Assert.AreEqual("Your coach left a note on <b>Squat</b>", NotificationTemplateCatalog.NameWorkout(coach, "<b>Squat</b>").Title);

        // Cut at 60 characters with an ellipsis, so the longest client and workout still fit the 200 column.
        var cut = NotificationTemplateCatalog.NameWorkout(coach, new string('W', 100)).Title;
        Assert.AreEqual("Your coach left a note on " + new string('W', 59) + "…", cut);
        var longest = NotificationTemplateCatalog.NameClientAndWorkout(client, new string('M', 300), new string('W', 300)).Title;
        Assert.IsLessThanOrEqualTo(200, longest.Length);
        StringAssert.StartsWith(longest, new string('M', 120) + " left a note on ");
    }

    /// <summary>
    /// Trainee plan CX02a (SUB-020, NOT-006): the house's three plan notices and the four plan notices a self-directed
    /// trainee hears in TB Gym's words, each at version 1 under a key of its own, pointing at Membership and naming no
    /// tier, price, day or person.
    /// </summary>
    [TestMethod]
    public void CX02a1TheHousesPlanNoticesNameNoTierPriceDayOrPerson()
    {
        var houseKinds = new (CommercialNotificationKind Kind, NotificationTemplate Words)[]
        {
            (CommercialNotificationKind.HousePlanBooked, new NotificationTemplate(
                "commercial.house-plan-booked", 1, "en",
                "TB Gym booked your plan", "Your payment is recorded. Open Membership to see the days it runs.")),
            (CommercialNotificationKind.HousePlanAskClosed, new NotificationTemplate(
                "commercial.house-plan-ask-closed", 1, "en",
                "TB Gym closed your ask for a plan", "Open Membership to read why. Nothing you have changes.")),
            (CommercialNotificationKind.HousePlanCancelled, new NotificationTemplate(
                "commercial.house-plan-cancelled", 1, "en",
                "TB Gym cancelled your plan",
                "Your own workouts keep going, and everything you logged stays yours. Open Membership.")),
        };
        var traineeWords = new (CommercialNotificationKind Kind, NotificationTemplate Words)[]
        {
            (CommercialNotificationKind.EnrollmentActivated, new NotificationTemplate(
                "commercial.trainee-enrollment-activated", 1, "en", "Your plan has started", "Open Today to start using it.")),
            (CommercialNotificationKind.EnrollmentEndingSoon, new NotificationTemplate(
                "commercial.trainee-enrollment-ending-soon", 1, "en",
                "Your plan ends soon", "Your own workouts keep going after it. To carry on, open Membership.")),
            (CommercialNotificationKind.EnrollmentExpired, new NotificationTemplate(
                "commercial.trainee-enrollment-expired", 1, "en",
                "Your plan has ended",
                "Your own workouts keep going, and everything you logged stays yours. To add a plan again, open Membership.")),
            (CommercialNotificationKind.EnrollmentRenewed, new NotificationTemplate(
                "commercial.trainee-enrollment-renewed", 1, "en",
                "TB Gym set up your next plan", "It follows on from this one. Open Membership to see where your plan stands.")),
        };

        foreach (var (kind, words) in houseKinds)
        {
            // TB Gym's words alone, whatever the payload says: the kind has no coach's wording.
            Assert.IsTrue(NotificationTemplateCatalog.TryResolve(kind, "en", out var template), kind.ToString());
            Assert.AreEqual(words, template, kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "ar-LB", false, true, out var flagged));
            Assert.AreSame(template, flagged, kind.ToString());
        }

        foreach (var (kind, words) in traineeWords)
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", false, true, out var toTrainee));
            Assert.AreEqual(words, toTrainee, kind.ToString());
            // Without the flag, the coach's words every coach's client always read; a session pack keeps its own.
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", false, false, out var coach));
            Assert.IsTrue(NotificationTemplateCatalog.TryResolve(kind, "en", out var asEver));
            Assert.AreSame(asEver, coach, kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", true, true, out var pack));
            StringAssert.StartsWith(pack.Key, "commercial.pack-", kind.ToString());
            Assert.Contains(words, NotificationTemplateCatalog.Published, kind.ToString());
        }

        string[] forbidden =
        [
            "coach", "price", "paid", "$", "USD", "LBP", "amount", "receipt", "invoice", "Whish", "reason",
            "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "tomorrow", "week", "month",
            "workspace", "service", "access", "enrollment", "activated", "pass", "My plan",
        ];
        foreach (var (kind, words) in houseKinds.Concat(traineeWords))
        {
            var said = words.Title + " " + words.Body;
            Assert.DoesNotContain("{", said, kind.ToString());
            Assert.IsFalse(System.Text.RegularExpressions.Regex.IsMatch(said, @"\d"), $"{kind} names a number.");
            // No tier (the owner's Q3 of 2 December 2026): Free, Pro and Max are named on the screens, never here.
            Assert.IsFalse(
                System.Text.RegularExpressions.Regex.IsMatch(said, @"\b(Free|Pro\+?|ProPlus|Max)\b"),
                $"{kind} names a tier: {said}");
            foreach (var term in forbidden)
            {
                Assert.DoesNotContain(term, said, StringComparison.OrdinalIgnoreCase, $"The {kind} notice says '{term}'.");
            }
        }

        // Every key is published once, and only the started plan's words send the trainee to Today rather than Membership.
        var keys = NotificationTemplateCatalog.Published.Select(template => template.Key).ToList();
        Assert.HasCount(keys.Count, keys.Distinct());
        foreach (var (kind, words) in houseKinds.Concat(traineeWords).Where(item => item.Kind != CommercialNotificationKind.EnrollmentActivated))
        {
            Assert.Contains("Membership", words.Body, kind.ToString());
        }
    }

    /// <summary>
    /// Trainee plan CX02a (NOT-009, NOT-010): every kind has a purpose; the house's three plan kinds are service notices
    /// like the plan kinds, neither workspace nor training kinds, so email is planned for them from the trainee's own
    /// switch where the deployment has email, and never otherwise.
    /// </summary>
    [TestMethod]
    public void CX02a1EveryKindHasAPurposeAndTheHousesPlanNoticesMayBeEmailed()
    {
        foreach (var kind in Enum.GetValues<CommercialNotificationKind>())
        {
            Assert.AreEqual(NotificationPurpose.ServiceTransactional, NotificationPurposeCatalog.For(kind), kind.ToString());
        }

        foreach (var kind in new[]
        {
            CommercialNotificationKind.HousePlanBooked,
            CommercialNotificationKind.HousePlanAskClosed,
            CommercialNotificationKind.HousePlanCancelled,
        })
        {
            Assert.IsFalse(NotificationPurposeCatalog.IsWorkspaceKind(kind), kind.ToString());
            Assert.IsFalse(NotificationPurposeCatalog.IsTrainingKind(kind), kind.ToString());
            var purpose = NotificationPurposeCatalog.For(kind);
            Assert.AreEqual(
                "InApp Email",
                string.Join(' ', NotificationChannelPlanner.Plan(purpose, new NotificationChannelPlanInputs(true, false, true))
                    .Select(selection => selection.Channel)),
                kind.ToString());
            Assert.AreEqual(
                "InApp",
                string.Join(' ', NotificationChannelPlanner.Plan(purpose, new NotificationChannelPlanInputs(false, true, true))
                    .Select(selection => selection.Channel)),
                $"{kind}: the switch off.");
            Assert.AreEqual(
                "InApp",
                string.Join(' ', NotificationChannelPlanner.Plan(purpose, new NotificationChannelPlanInputs(true, true, false))
                    .Select(selection => selection.Channel)),
                $"{kind}: no email in this deployment.");
        }
    }

    [TestMethod]
    public void NeitherNameIsReadForTheOthersToken()
    {
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.ClientWorkoutNote, "en", out var template));

        // Filled in one pass over the template's own words: what a name holds is written out as typed.
        Assert.AreEqual(
            "{workout} left a note on {client}",
            NotificationTemplateCatalog.NameClientAndWorkout(template, "{workout}", "{client}").Title);
        Assert.AreEqual(
            "{weeks} left a note on Lower A",
            NotificationTemplateCatalog.NameClientAndWorkout(template, "{weeks}", "Lower A").Title);
    }
}
