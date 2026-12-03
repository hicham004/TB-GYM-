using System.Text.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Notifications;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// T3a's review: a started in-app attempt re-entered after a lost commit resolves its template from the payload
/// alone, and still in the words the notice was queued with, so a trainee nobody coaches never hears a coach.
/// No database: it reads the payloads as the outbox stores them.
/// </summary>
[TestClass]
public sealed class T3QueuedWordingTests
{
    private static readonly JsonSerializerOptions Stored = new(JsonSerializerDefaults.Web);

    [TestMethod]
    public void T3ARePreparedNoticeKeepsTheWordsItWasQueuedWith()
    {
        var trainee = JsonSerializer.Serialize(
            new TrainingNotificationPayload(Guid.NewGuid(), Guid.NewGuid(), [], TraineeWording: true), Stored);
        var coached = JsonSerializer.Serialize(new TrainingNotificationPayload(Guid.NewGuid(), Guid.NewGuid(), []), Stored);
        var commercial = JsonSerializer.Serialize(
            new CommercialNotificationPayload(Guid.NewGuid(), Guid.NewGuid(), TraineeWording: true), Stored);

        Assert.IsTrue(NotificationDispatchService.QueuedInTraineeWording(trainee));
        Assert.IsTrue(NotificationDispatchService.QueuedInTraineeWording(commercial));
        Assert.IsFalse(NotificationDispatchService.QueuedInTraineeWording(coached));
        Assert.IsFalse(coached.Contains("traineeWording", StringComparison.Ordinal));
        // Older rows, and anything unreadable, keep the coach's words they always had.
        Assert.IsFalse(NotificationDispatchService.QueuedInTraineeWording("{}"));
        Assert.IsFalse(NotificationDispatchService.QueuedInTraineeWording("[]"));
        Assert.IsFalse(NotificationDispatchService.QueuedInTraineeWording("{\"traineeWording\":\"yes\"}"));
        Assert.IsFalse(NotificationDispatchService.QueuedInTraineeWording("not json"));

        Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(
            CommercialNotificationKind.ProgramAssigned, "en", NotificationDispatchService.QueuedInTraineeWording(trainee), out var template));
        Assert.AreEqual("TB Gym set up a new program", template.Title);
        Assert.IsTrue(NotificationTemplateCatalog.TryResolveForTrainee(
            CommercialNotificationKind.ProgramAssigned, "en", NotificationDispatchService.QueuedInTraineeWording(coached), out template));
        Assert.AreEqual("Your coach set up a new program", template.Title);
    }

    /// <summary>
    /// Trainee plan CX02a: a plan notice re-entered after a lost commit keeps TB Gym's words for a self-directed trainee
    /// (a pack its own), the house's own kinds have no other words, and the staff's ask notices carry the ask only when
    /// it is set, so a row queued before it reads as it always did.
    /// </summary>
    [TestMethod]
    public void CX02a1ARePreparedPlanNoticeKeepsTheWordsItWasQueuedWith()
    {
        var trainee = JsonSerializer.Serialize(
            new CommercialNotificationPayload(Guid.NewGuid(), Guid.NewGuid(), TraineeWording: true), Stored);
        var coached = JsonSerializer.Serialize(new CommercialNotificationPayload(Guid.NewGuid(), Guid.NewGuid()), Stored);
        var toTrainee = NotificationDispatchService.QueuedInTraineeWording(trainee);
        var toClient = NotificationDispatchService.QueuedInTraineeWording(coached);

        foreach (var (kind, tbGym, coach) in new[]
        {
            (CommercialNotificationKind.EnrollmentActivated, "Your plan has started", "Your plan has started"),
            (CommercialNotificationKind.EnrollmentRenewed, "TB Gym set up your next plan", "Your coach set up your next plan"),
            (CommercialNotificationKind.EnrollmentEndingSoon, "Your plan ends soon", "Your plan ends soon"),
            (CommercialNotificationKind.EnrollmentExpired, "Your plan has ended", "Your plan has ended"),
        })
        {
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", false, toTrainee, out var said));
            Assert.AreEqual(tbGym, said.Title, kind.ToString());
            StringAssert.StartsWith(said.Key, "commercial.trainee-", kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", false, toClient, out said));
            Assert.AreEqual(coach, said.Title, kind.ToString());
            Assert.IsFalse(said.Key.StartsWith("commercial.trainee-", StringComparison.Ordinal), kind.ToString());
            Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", true, toTrainee, out said));
            StringAssert.StartsWith(said.Key, "commercial.pack-", kind.ToString());
        }

        foreach (var (kind, title) in new[]
        {
            (CommercialNotificationKind.HousePlanBooked, "TB Gym booked your plan"),
            (CommercialNotificationKind.HousePlanAskClosed, "TB Gym closed your ask for a plan"),
            (CommercialNotificationKind.HousePlanCancelled, "TB Gym cancelled your plan"),
        })
        {
            foreach (var flag in new[] { toTrainee, toClient })
            {
                Assert.IsTrue(NotificationTemplateCatalog.TryResolveForEnrollment(kind, "en", false, flag, out var said));
                Assert.AreEqual(title, said.Title, kind.ToString());
            }
        }

        var askId = Guid.NewGuid();
        Assert.AreEqual(
            $$"""{"clientProfileId":"{{Guid.Empty}}","schemaVersion":1,"askId":"{{askId}}"}""",
            JsonSerializer.Serialize(new WorkspaceNotificationPayload(Guid.Empty, AskId: askId), Stored));
        Assert.AreEqual(
            $$"""{"clientProfileId":"{{Guid.Empty}}","schemaVersion":1}""",
            JsonSerializer.Serialize(new WorkspaceNotificationPayload(Guid.Empty), Stored));
        Assert.IsNull(JsonSerializer.Deserialize<WorkspaceNotificationPayload>("""{"clientProfileId":"00000000-0000-0000-0000-000000000001","schemaVersion":1}""", Stored)!.AskId);
        Assert.AreEqual(
            $$"""{"clientProfileId":"{{Guid.Empty}}","askId":"{{askId}}","schemaVersion":1}""",
            JsonSerializer.Serialize(new HousePlanAskNotificationPayload(Guid.Empty, askId), Stored));
    }
}
