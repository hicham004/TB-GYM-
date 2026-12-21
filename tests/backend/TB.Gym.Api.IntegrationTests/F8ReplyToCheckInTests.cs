using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Messaging;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F8 (MSG-024): a reply written on a check-in's review names that check-in in the chat. The
/// message keeps the check-in and its due day and both sides read it back; another client's check-in, another
/// workspace's and a client naming one are refused as a missing conversation is, with nothing written; and the
/// idempotency key binds what the message answers.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task F8AReplyNamesItsCheckInForBothSides()
    {
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "f8-reply-coach@example.test", "F8 Coach", "F8 Gym");
        var form = await Phase6CreateFormAsync(coach, "Weekly check-in", Phase6ShortText("How was your week?"));
        var version = await Phase6PublishAsync(coach, form.Form.Id, form.Versions[0]);
        using var client = CreateClient();
        var clientId = await InviteAndAcceptAsync(coach, client, "f8-reply-client@example.test", true);
        await GrantFreeFeaturesAsync(coach, clientId, "Messaging", "CheckIns");
        var dueDate = Phase6WorkspaceToday().AddDays(3);
        var checkIn = await B3bAssignAsync(coach, clientId, version.Id, dueDate);
        var nextCheckIn = await B3bAssignAsync(coach, clientId, version.Id, dueDate.AddDays(7));
        var thread = await StartChatAsync(coach, clientId);
        var url = $"/api/messaging/conversations/{thread}/messages";

        // The coach's reply keeps the check-in and its due day, and both sides read it back.
        var key = Guid.NewGuid();
        await RefreshCsrfAsync(coach);
        var sent = await coach.PostAsJsonAsync(
            url,
            new { body = "Great week.", idempotencyKey = key, replyTo = new { kind = "CheckIn", id = checkIn } });
        await AssertStatusAsync(sent, HttpStatusCode.OK);
        var expected = new F8ReplyTo("CheckIn", checkIn, dueDate);
        Assert.AreEqual(expected, (await RequiredJsonAsync<F8Message>(sent)).ReplyTo);
        Assert.AreEqual(expected, (await RequiredJsonAsync<F8MessagePage>(await coach.GetAsync(url))).Items.Single().ReplyTo);
        Assert.AreEqual(expected, (await RequiredJsonAsync<F8MessagePage>(await client.GetAsync(url))).Items.Single().ReplyTo);

        // Another client's check-in, even the same coach's, answers as a missing conversation does.
        using var otherClient = CreateClient();
        var otherClientId = await InviteAndAcceptAsync(coach, otherClient, "f8-reply-other@example.test", true);
        await GrantFreeFeaturesAsync(coach, otherClientId, "CheckIns");
        var otherClientsCheckIn = await B3bAssignAsync(coach, otherClientId, version.Id, dueDate);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync(
                url,
                new { body = "Wrong check-in.", idempotencyKey = Guid.NewGuid(), replyTo = new { kind = "CheckIn", id = otherClientsCheckIn } }),
            HttpStatusCode.NotFound);

        // So does another workspace's.
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "f8-reply-stranger@example.test", "F8 Stranger", "F8 Other Gym");
        var strangerForm = await Phase6CreateFormAsync(stranger, "Their check-in", Phase6ShortText("How was it?"));
        var strangerVersion = await Phase6PublishAsync(stranger, strangerForm.Form.Id, strangerForm.Versions[0]);
        using var strangerClient = CreateClient();
        var strangerClientId = await InviteAndAcceptAsync(stranger, strangerClient, "f8-reply-their@example.test", true);
        await GrantFreeFeaturesAsync(stranger, strangerClientId, "CheckIns");
        var foreignCheckIn = await B3bAssignAsync(stranger, strangerClientId, strangerVersion.Id, dueDate);
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PostAsJsonAsync(
                url,
                new { body = "Their check-in.", idempotencyKey = Guid.NewGuid(), replyTo = new { kind = "CheckIn", id = foreignCheckIn } }),
            HttpStatusCode.NotFound);

        // Only the coach names a check-in: the client naming their own is refused the same way.
        await RefreshCsrfAsync(client);
        await AssertStatusAsync(
            await client.PostAsJsonAsync(
                url,
                new { body = "About my check-in.", idempotencyKey = Guid.NewGuid(), replyTo = new { kind = "CheckIn", id = checkIn } }),
            HttpStatusCode.NotFound);

        // The first reply's key with another check-in is another command.
        await RefreshCsrfAsync(coach);
        var reused = await coach.PostAsJsonAsync(
            url,
            new { body = "Great week.", idempotencyKey = key, replyTo = new { kind = "CheckIn", id = nextCheckIn } });
        await AssertStatusAsync(reused, HttpStatusCode.Conflict);
        StringAssert.Contains(await reused.Content.ReadAsStringAsync(), MessagingConflictCodes.IdempotencyKeyReused);

        Assert.AreEqual(
            1L,
            await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM messaging."Messages" WHERE "ConversationId" = @id""",
                thread),
            "Nothing but the first reply was written.");
    }

    private sealed record F8ReplyTo(string Kind, Guid Id, DateOnly Date);

    private sealed record F8Message(Guid Id, string? Body, F8ReplyTo? ReplyTo);

    private sealed record F8MessagePage(F8Message[] Items);
}
