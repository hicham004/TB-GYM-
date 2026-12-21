using System.Net;
using System.Net.Http.Json;
using TB.Gym.Modules.Clients;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The review fix plan's F5, a coach leaves (CLI-014, ADR 0026), against PostgreSQL: when the owner ticks Give them all
/// to me on a removal, the same transaction gives each of the coach's clients and pending client invitations to the
/// owner as the owner's own reassignment, one entry each naming the owner and "You have a new coach" in-app, and never
/// the departure's notice or email. Unticked, a removal stays N9d1b's, which its own tests pin, as they pin who may
/// remove a coach.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    [TestMethod]
    public async Task F5TheOwnerTicksToTakeALeavingCoachsClientsAndInvitationsInTheSameStep()
    {
        R61aStartAtMidday();
        using var owner = CreateClient();
        var tenant = await RegisterCoachAsync(owner, "f5-take-owner@example.test", "Karim Haddad", "F5 Take");
        var ownerId = await N9a1UserIdAsync(owner);
        using var lea = CreateClient();
        var leaId = await JoinAsCoachAsync(owner, lea, "f5-take-lea@example.test", "Lea Khoury");
        using var mayaClient = CreateClient();
        var mayaId = await R31InviteAsync(lea, mayaClient, tenant, "f5-take-maya@example.test", "Maya", "Rahman");
        using var jadClient = CreateClient();
        var jadId = await R31InviteAsync(lea, jadClient, tenant, "f5-take-jad@example.test", "Jad", "Aoun");
        var pendingLink = await InviteClientAsync(lea, "f5-take-pending@example.test");

        var leaRow = (await TeamMembersAsync(owner)).Single(item => item.UserId == leaId);
        Assert.AreEqual(2, leaRow.AssignedClientCount);
        RequiredTestClock.Advance(TimeSpan.FromMinutes(5));
        var removedAt = RequiredTestClock.UtcNow;
        await RefreshCsrfAsync(owner);
        var removed = await owner.PostAsJsonAsync(
            $"/api/team/members/{leaId}/remove", new { version = leaRow.Version, takeClients = true });
        await AssertStatusAsync(removed, HttpStatusCode.OK);
        Assert.AreEqual(new F5Removal(0, 0, 2, 1), await RequiredJsonAsync<F5Removal>(removed), "Nobody waits; the owner took both and the invitation.");

        // Lea is off the team, and both her clients are the owner's: one entry each, the owner's reassignment from Lea,
        // and the owner, now their coach, opens their private side. Nobody waits.
        Assert.AreEqual("Karim Haddad Owner 2", N9d1bSayTeam(await TeamMembersAsync(owner)));
        foreach (var clientId in new[] { mayaId, jadId })
        {
            var history = await N9d1bHistoryAsync(owner, clientId);
            Assert.AreEqual(
                "1 Invitation Lea Khoury after nobody, 2 Reassigned Karim Haddad after Lea Khoury",
                N9d1bSay(history));
            Assert.AreEqual(
                ((Guid?)ownerId, (Guid?)leaId, (Guid?)ownerId, (string?)null, removedAt),
                (history[1].CoachUserId, history[1].PreviousCoachUserId, history[1].AssignedByUserId, history[1].Note,
                    history[1].AssignedAtUtc));
            var details = await ReadSliceAsync<CoachClientDetails>(owner, $"/api/clients/{clientId}");
            Assert.AreEqual(((Guid?)ownerId, "Karim Haddad", true), (details.AssignedCoachUserId, details.AssignedCoachName, details.MayCoach));
            await N9d1aAssertReadAsync(owner, "the owner, their coach now", $"/api/progress/clients/{clientId}/dashboard", HttpStatusCode.OK);
            await N9d1aAssertReadAsync(lea, "Lea, removed", $"/api/clients/{clientId}", HttpStatusCode.Forbidden);

            // Told once, as any reassignment tells them, keyed by that entry; no departure notice and no email.
            var userId = details.UserId!.Value;
            var queued = (await N9d1bQueuedAsync("CoachAssigned", userId)).Single();
            Assert.AreEqual((history[1].Id, $"coach-assigned:{history[1].Id:N}:v1"), (queued.AggregateId, queued.DeduplicationKey));
            Assert.IsEmpty(await N9d1bQueuedAsync("CoachDeparted", userId));
            Assert.AreEqual(0L, await Phase6CountAsync(
                RequiredDatabaseConnection,
                """SELECT count(*) FROM tenancy."NoticeMailRequests" WHERE "RecipientUserId" = @id""",
                userId));
        }

        Assert.IsEmpty((await ReadSliceAsync<CoachTodayView>(owner, CoachTodayUrl)).WaitingForCoach!);

        // Swept: each inbox says they have a new coach, and no email goes.
        await SweepDepartureNotificationsAsync();
        foreach (var reader in new[] { mayaClient, jadClient })
        {
            var inbox = await N9d1bInboxAsync(reader);
            var told = inbox.Single(item => item.Kind == "CoachAssigned");
            Assert.AreEqual((N9d1bAssignedTitle, N9d1bAssignedBody), (told.Title, told.Body));
            Assert.IsFalse(inbox.Any(item => item.Kind == "CoachDeparted"));
        }

        CapturedNoticeMail.Clear();
        Assert.AreEqual(0, (await SweepWorkspaceNoticesAsync()).Total, "A new coach is told in-app alone.");

        // Lea's pending invitation names the owner, and whoever accepts it lands with the owner.
        Assert.AreEqual(1L, await Phase6CountAsync(
            RequiredDatabaseConnection,
            """
            SELECT count(*) FROM invitations."ClientInvitations"
            WHERE "TenantId" = @id AND "Email" = 'f5-take-pending@example.test'
              AND "Kind" = 'Client' AND "Status" = 'Pending' AND "AssignedCoachUserId" = (
                SELECT "UserId" FROM tenancy."Memberships" WHERE "TenantId" = @id AND "Role" = 'Owner')
            """,
            tenant));
        using var lateClient = CreateClient();
        var lateId = await AcceptClientLinkAsync(lateClient, pendingLink);
        Assert.AreEqual("1 Invitation Karim Haddad after nobody", N9d1bSay(await N9d1bHistoryAsync(owner, lateId)));
    }

    private sealed record F5Removal(
        int ReassignedClientCount,
        int ReassignedInvitationCount,
        int TakenClientCount,
        int TakenInvitationCount);
}
