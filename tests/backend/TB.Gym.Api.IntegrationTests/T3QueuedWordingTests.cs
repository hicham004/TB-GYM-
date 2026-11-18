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
}
