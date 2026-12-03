using System.Text.Json;
using TB.Gym.Modules.Notifications;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// Trainee plan T3 (builds 7, CLI-026, NOT-006): a trainee whom nobody coaches (self-directed, and not on Max today) hears
/// three notices in TB Gym's words, each under a key of its own, while a Max trainee and every coach's client keep the
/// coach's; the team notice only a trainee gets names TB Gym's team at its second version. Which words a notice takes is
/// recorded on its payload when it is queued, a flag written only when true and read as false when absent.
/// </summary>
[TestClass]
public sealed class T3TraineeNoticeWordsDomainTests
{
    private static readonly JsonSerializerOptions PayloadJson = new(JsonSerializerDefaults.Web);

    [TestMethod]
    public void TheThreeNoticesSpeakAsTbGymToATraineeAndAsTheCoachToEveryoneElse()
    {
        // (kind, the coach's words, the trainee's words), each as key, version, title and body.
        var expected = new (CommercialNotificationKind Kind, NotificationTemplate Coach, NotificationTemplate Trainee)[]
        {
            (
                CommercialNotificationKind.PaymentRequired,
                new NotificationTemplate(
                    "commercial.payment-required", 2, "en",
                    "Your new plan is waiting for payment", "It starts once your coach has your payment."),
                new NotificationTemplate(
                    "commercial.trainee-payment-required", 1, "en",
                    "Your new plan is waiting for payment", "It starts once TB Gym has your payment.")),
            (
                CommercialNotificationKind.ProgramAssigned,
                new NotificationTemplate(
                    "training.program-assigned", 1, "en",
                    "Your coach set up a new program", "Open Training to see your program and its first workouts."),
                new NotificationTemplate(
                    "training.trainee-program-assigned", 1, "en",
                    "TB Gym set up a new program", "Open Training to see your program and its first workouts.")),
            (
                CommercialNotificationKind.CoachWorkoutNote,
                new NotificationTemplate(
                    "training.coach-workout-note", 2, "en",
                    "Your coach left a note on {workout}", "Open the workout to read it."),
                new NotificationTemplate(
                    "training.trainee-coach-workout-note", 1, "en",
                    "TB Gym left a note on {workout}", "Open the workout to read it.")),
        };

        foreach (var (kind, coach, trainee) in expected)
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(kind, "en", toTrainee: false, out var asCoach), kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(kind, "en-LB", toTrainee: true, out var asTbGym), kind.ToString());
            Assert.AreEqual(coach, asCoach, kind.ToString());
            Assert.AreEqual(trainee, asTbGym, kind.ToString());

            // The coach's words are what every coach's client always read, unchanged by this row.
            Assert.IsTrue(NotificationTemplateCatalog.TryResolve(kind, "en", out var asEver), kind.ToString());
            Assert.AreEqual(asEver, asCoach, kind.ToString());
            Assert.AreNotEqual(coach.Key, trainee.Key, $"{kind}: the key tells which words were sent.");
            Assert.Contains(trainee, NotificationTemplateCatalog.Published, kind.ToString());

            // An Arabic workspace hears the same English trainee words until Arabic is written (audit INV-8).
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(kind, "ar-LB", toTrainee: true, out var arabic), kind.ToString());
            Assert.AreEqual(trainee, arabic, kind.ToString());
        }
    }

    [TestMethod]
    public void ATraineesNoteNamesTheWorkoutAsTheCoachsDoes()
    {
        Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(
            CommercialNotificationKind.CoachWorkoutNote, "en", toTrainee: true, out var template));

        Assert.AreEqual("TB Gym left a note on Squat day 1", NotificationTemplateCatalog.NameWorkout(template, " Squat day 1 ").Title);
        Assert.AreEqual("TB Gym left a note on a workout", NotificationTemplateCatalog.NameWorkout(template, null).Title);
        Assert.AreEqual(
            "TB Gym left a note on " + new string('W', 59) + "…",
            NotificationTemplateCatalog.NameWorkout(template, new string('W', 100)).Title);
        Assert.AreEqual("training.trainee-coach-workout-note", NotificationTemplateCatalog.NameWorkout(template, "Lower A").Key);
    }

    [TestMethod]
    public void EveryOtherKindIsSaidAsEverToATrainee()
    {
        // Trainee plan CX02a added four plan notices in TB Gym's words (A12NoticeWordsDomainTests pins them).
        var reworded = new[]
        {
            CommercialNotificationKind.PaymentRequired,
            CommercialNotificationKind.ProgramAssigned,
            CommercialNotificationKind.CoachWorkoutNote,
            CommercialNotificationKind.EnrollmentActivated,
            CommercialNotificationKind.EnrollmentEndingSoon,
            CommercialNotificationKind.EnrollmentExpired,
            CommercialNotificationKind.EnrollmentRenewed,
        };
        foreach (var kind in Enum.GetValues<CommercialNotificationKind>().Except(reworded))
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(kind, "en", toTrainee: true, out var toTrainee), kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolve(kind, "en", out var asEver), kind.ToString());
            Assert.AreSame(asEver, toTrainee, kind.ToString());
        }
    }

    [TestMethod]
    public void ATraineeHearsTheTeamNoticeAsTbGymsTeamAtItsSecondVersion()
    {
        // Only a trainee whom nobody coaches is ever sent it, so the template itself moved on (NOT-006).
        Assert.IsTrue(NotificationTemplateCatalog.TryResolve(CommercialNotificationKind.TraineeStaffChanged, "en", out var template));

        Assert.AreEqual(
            new NotificationTemplate(
                "workspace.trainee-staff-changed",
                2,
                "en",
                "Who can see your training changed",
                "Someone else on TB Gym's team can now see your training and progress. Your plan and history stay as they are."),
            template);
    }

    [TestMethod]
    public void ASessionPackKeepsItsOwnWordsWhoeverHearsThem()
    {
        Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(
            CommercialNotificationKind.PaymentRequired, "en", isSessionPack: true, toTrainee: true, out var pack));
        Assert.AreEqual(
            ("commercial.pack-payment-required", "They start once your coach has your payment."),
            (pack.Key, pack.Body));

        Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(
            CommercialNotificationKind.PaymentRequired, "en", isSessionPack: false, toTrainee: true, out var plan));
        Assert.AreEqual("commercial.trainee-payment-required", plan.Key);

        // The four-argument form is the coach's words, as before this row.
        foreach (var isSessionPack in new[] { false, true })
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(
                CommercialNotificationKind.PaymentRequired, "en", isSessionPack, out var before));
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(
                CommercialNotificationKind.PaymentRequired, "en", isSessionPack, toTrainee: false, out var after));
            Assert.AreSame(before, after, isSessionPack.ToString());
        }
    }

    [TestMethod]
    public void TheTraineesWordsAreAsGenericAsEveryNoticeAndEveryKeyIsPublishedOnce()
    {
        string[] forbidden =
        [
            "$", "USD", "amount", "price", "paid", "invoice", "receipt", "@", "kg", "weight", "calorie",
            "workspace", "service", "access", "enrollment", "activated", "your coach", "coaching space",
        ];
        var traineeKeys = new[]
        {
            "commercial.trainee-payment-required",
            "training.trainee-program-assigned",
            "training.trainee-coach-workout-note",
        };
        var published = NotificationTemplateCatalog.Published;
        foreach (var template in published.Where(item => traineeKeys.Contains(item.Key)))
        {
            var words = template.Title.Replace(NotificationTemplateCatalog.WorkoutToken, string.Empty, StringComparison.Ordinal) +
                " " + template.Body;
            Assert.DoesNotContain("{", words, template.Key);
            Assert.Contains("TB Gym", words, template.Key);
            foreach (var term in forbidden)
            {
                Assert.DoesNotContain(term, words, StringComparison.OrdinalIgnoreCase, $"{template.Key} says '{term}'.");
            }
        }

        Assert.HasCount(traineeKeys.Length, published.Where(item => traineeKeys.Contains(item.Key)));
        Assert.HasCount(published.Count, published.Select(item => item.Key).Distinct(), "Every published key is its own.");
    }

    [TestMethod]
    public void ThePayloadsWriteTheFlagOnlyWhenTrueAndReadItsAbsenceAsFalse()
    {
        var enrollmentId = Guid.CreateVersion7();
        var clientProfileId = Guid.CreateVersion7();
        var mesocycleId = Guid.CreateVersion7();

        // A coach's client's payload keeps the shape it always had, so rows already queued and their readers are unchanged.
        var plain = JsonSerializer.Serialize(new CommercialNotificationPayload(enrollmentId, clientProfileId), PayloadJson);
        Assert.AreEqual($$"""{"enrollmentId":"{{enrollmentId}}","clientProfileId":"{{clientProfileId}}","schemaVersion":1}""", plain);
        var toTrainee = JsonSerializer.Serialize(
            new CommercialNotificationPayload(enrollmentId, clientProfileId, TraineeWording: true), PayloadJson);
        Assert.AreEqual(
            $$"""{"enrollmentId":"{{enrollmentId}}","clientProfileId":"{{clientProfileId}}","schemaVersion":1,"traineeWording":true}""",
            toTrainee);

        Assert.IsFalse(JsonSerializer.Deserialize<CommercialNotificationPayload>(plain, PayloadJson)!.TraineeWording);
        // The flag needs no new schema version: a dispatcher that reads version 1 reads both.
        var read = JsonSerializer.Deserialize<CommercialNotificationPayload>(toTrainee, PayloadJson)!;
        Assert.AreEqual((true, 1), (read.TraineeWording, read.SchemaVersion));

        var training = JsonSerializer.Serialize(new TrainingNotificationPayload(clientProfileId, mesocycleId, []), PayloadJson);
        Assert.DoesNotContain("traineeWording", training);
        var trainingToTrainee = JsonSerializer.Serialize(
            new TrainingNotificationPayload(clientProfileId, mesocycleId, [], TraineeWording: true), PayloadJson);
        Assert.Contains("\"traineeWording\":true", trainingToTrainee);
        Assert.IsFalse(JsonSerializer.Deserialize<TrainingNotificationPayload>(training, PayloadJson)!.TraineeWording);
        var readTraining = JsonSerializer.Deserialize<TrainingNotificationPayload>(trainingToTrainee, PayloadJson)!;
        Assert.AreEqual((true, 1), (readTraining.TraineeWording, readTraining.SchemaVersion));
    }
}
