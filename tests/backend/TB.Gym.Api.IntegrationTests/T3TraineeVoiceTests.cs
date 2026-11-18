using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TB.Gym.Modules.Clients;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Trainee plan T3, the server's half (builds 5, 6 and 7; CLI-022, CLI-026, NOT-006), against PostgreSQL: the house is
/// marked in its own members' lists of spaces and nowhere else; a trainee whom Max does not coach reads no coach, while a
/// Max trainee with a coach and a coach's client read theirs; and the notices a coach would have sent reach such a
/// trainee in TB Gym's words, while a Max trainee and a coach's client keep the coach's. Every name and address is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string T3OwnCoachUrl = "/api/client-profile/me/coach";

    /// <summary>A price no owner's offer uses (N7's trap): the test's own figure.</summary>
    private const decimal T3PlanPrice = 37.31m;

    // ---------- 1. the house's mark (CLI-022) ----------

    [TestMethod]
    public async Task T3TheHouseIsMarkedInItsOwnMembersListsOfSpacesAndNowhereElse()
    {
        const string karimsEmail = "t3-mark-karim@example.test";
        using var house = await N9a1OpenHouseAsync("t3-mark", withCoach: true);
        using var zeina = CreateClient();
        var zeinasSpace = await RegisterCoachAsync(zeina, "t3-mark-zeina@example.test", "Zeina Aoun", "T3 Mark Zeina Gym");

        // Karim is Zeina's client, then joins the house signed in: one person in both spaces.
        using var karim = CreateClient();
        await InviteAndAcceptAsync(zeina, karim, karimsEmail, true);
        var joined = await N9a1SignUpAsync(karim, karimsEmail, "Karim", "Nassar", "1990-12-05");
        await AssertStatusAsync(joined, HttpStatusCode.OK);
        using var trainee = await N9a1TraineeAsync(house.TenantId, "t3-mark-dalia@example.test");

        // His list marks the house alone, and every membership says which it is.
        var karimsSpaces = await T3SpacesAsync(karim);
        CollectionAssert.AreEquivalent(
            new[] { (house.TenantId, "Client", true), (zeinasSpace, "Client", false) },
            karimsSpaces);

        // The house's own members read it marked, staff and trainee alike.
        foreach (var (member, role, who) in new[]
        {
            (house.Owner, "Owner", "the owner"),
            (house.Coach!, "Coach", "the Coach"),
            (trainee.Client, "Client", "a trainee"),
        })
        {
            CollectionAssert.AreEqual(new[] { (house.TenantId, role, true) }, await T3SpacesAsync(member), who);
        }

        // A coach who is no member of the house reads her own space, unmarked, and nothing of the house.
        var zeinasSpaces = await T3SpacesAsync(zeina);
        CollectionAssert.AreEqual(new[] { (zeinasSpace, "Owner", false) }, zeinasSpaces);
        Assert.IsFalse(zeinasSpaces.Any(space => space.IsHouse || space.TenantId == house.TenantId));

        // Nobody signed in reads no list at all.
        using var stranger = CreateClient();
        await AssertStatusAsync(await stranger.GetAsync("/api/tenants"), HttpStatusCode.Unauthorized);
    }

    // ---------- 2. who coaches a trainee (CLI-026) ----------

    [TestMethod]
    public async Task T3ATraineeWhomMaxDoesNotCoachReadsNoCoachWhileMaxAndACoachsClientReadTheirs()
    {
        var today = N9b1FStartAtMidday();
        const string farahsEmail = "t3-coach-farah@example.test";
        // A house with no Coach: each trainee waits for a coach until the owner takes them.
        using var space = await N9c5MaxSpaceAsync("t3-coach", withCoach: false);
        var house = space.House;
        using var farah = await N9a1TraineeAsync(house.TenantId, farahsEmail, "Farah", "Saleh");
        using var paul = await N9a1TraineeAsync(house.TenantId, "t3-coach-paul@example.test", "Paul", "Nader");
        using var maya = await N9a1TraineeAsync(house.TenantId, "t3-coach-maya@example.test", "Maya", "Rahman");
        await N9c1AskAndBookAsync(space.Space, paul);
        await N9c5OnMaxAsync(space, maya);

        // Waiting for a coach, Max included, nobody has one to read (CLI-012).
        foreach (var (trainee, who) in new[] { (farah, "Free"), (paul, "Pro+"), (maya, "Max") })
        {
            await T3AssertNoCoachAsync(trainee.Client, $"{who}, waiting for a coach");
        }

        // The owner takes all three. Max coaches Maya, so she reads her coach; on Free and Pro+ the owner's name on the
        // record is the house's bookkeeping, and nobody is their coach.
        foreach (var trainee in new[] { farah, paul, maya })
        {
            await ReassignAsync(house.Owner, trainee.ProfileId, house.OwnerUserId, null);
        }

        await T3AssertNoCoachAsync(farah.Client, "Free, the owner on the record");
        await T3AssertNoCoachAsync(paul.Client, "Pro+, the owner on the record");
        Assert.AreEqual("Nour Haddad", (await ReadSliceAsync<OwnCoachView>(maya.Client, T3OwnCoachUrl)).Name);

        // A client the owner invited reads the owner as their coach, as before.
        using var rita = CreateClient();
        await R31InviteAsync(house.Owner, rita, house.TenantId, "t3-coach-rita@example.test", "Rita", "Daher");
        Assert.AreEqual("Nour Haddad", (await ReadSliceAsync<OwnCoachView>(rita, T3OwnCoachUrl)).Name);

        // The house's day Max ends, Maya trains as her own coach again and reads no coach; Rita still does.
        N9b1FSetHouseDay(today.AddDays(28));
        await T3AssertNoCoachAsync(maya.Client, "the day Max ended");
        Assert.AreEqual("Nour Haddad", (await ReadSliceAsync<OwnCoachView>(rita, T3OwnCoachUrl)).Name);

        // Farah is a coach's client elsewhere too: there she reads her coach, in the house still none.
        using var zeina = CreateClient();
        await RegisterCoachAsync(zeina, "t3-coach-zeina@example.test", "Zeina Aoun", "T3 Coach Zeina Gym");
        await InviteAndAcceptAsync(zeina, farah.Client, farahsEmail, false);
        Assert.AreEqual("Zeina Aoun", (await ReadSliceAsync<OwnCoachView>(farah.Client, T3OwnCoachUrl)).Name);
        SetTenant(farah.Client, house.TenantId);
        await T3AssertNoCoachAsync(farah.Client, "Free, back in the house");

        // The read is a client's own: nobody signed in, the house's staff and a space the trainee is not in are refused.
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await AssertStatusAsync(await stranger.GetAsync(T3OwnCoachUrl), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await house.Owner.GetAsync(T3OwnCoachUrl), HttpStatusCode.Forbidden);
        SetTenant(farah.Client, Guid.NewGuid());
        await AssertStatusAsync(await farah.Client.GetAsync(T3OwnCoachUrl), HttpStatusCode.Forbidden);
    }

    // ---------- 3. the notices' voice (NOT-006) ----------

    [TestMethod]
    public async Task T3TheNoticesSpeakAsTbGymToATraineeNobodyCoachesAndAsTheCoachOnMaxAndToACoachsClient()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("t3-voice");
        var house = space.House;
        using var farah = await N9a1TraineeAsync(house.TenantId, "t3-voice-farah@example.test", "Farah", "Saleh");
        using var maya = await N9a1TraineeAsync(house.TenantId, "t3-voice-maya@example.test", "Maya", "Rahman");
        var booked = await N9c5OnMaxAsync(space, maya);
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "t3-voice-rita@example.test", "Rita", "Daher");
        var ritaUserId = await N9a1UserIdAsync(rita);
        // The house's Coach is on both trainees' records, as on Rita's.
        Assert.IsTrue(
            (await N9a1ClientsAsync(house.Owner)).All(client => client.AssignedCoachUserId == house.CoachUserId),
            "Every record names the house's Coach.");

        // The Coach gives each the same one-week program from today: Farah's on a training plan of the staff's, Maya's on
        // Max, Rita's on a plan of her own.
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 1, today);
        var farahsBlock = await AssignAsync(house.Coach!, farah.ProfileId, training, today);
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(booked.Outcome!.EnrollmentId!.Value, today.AddDays(28), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
        };
        var mayasBlock = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today);
        var ritas = training with
        {
            Enrollment = await CreateTrainingEnrollmentAsync(house.Coach!, ritaId, today, 8),
            Max = await RecordWorkingMaxAsync(house.Coach!, ritaId, training.Exercise.Id, 100m),
        };
        var ritasBlock = await AssignAsync(house.Coach!, ritaId, ritas, today);

        // Farah's program is from TB Gym; Maya's and Rita's from their coach. The payload of Farah's alone carries the flag.
        await R51cSweepAsync();
        var people = new (HttpClient Client, Guid UserId, Guid Block, bool Trainee, string Who)[]
        {
            (farah.Client, farah.UserId, farahsBlock.Id, true, "Farah, on Free"),
            (maya.Client, maya.UserId, mayasBlock.Id, false, "Maya, on Max"),
            (rita, ritaUserId, ritasBlock.Id, false, "Rita, a coach's client"),
        };
        foreach (var (client, userId, block, trainee, who) in people)
        {
            var assigned = await T3NoticeAsync(client, "ProgramAssigned");
            Assert.AreEqual(
                (trainee ? "TB Gym set up a new program" : "Your coach set up a new program",
                    "Open Training to see your program and its first workouts."),
                (assigned.Title, assigned.Body),
                who);
            CollectionAssert.AreEqual(
                new[] { trainee ? "training.trainee-program-assigned v1" : "training.program-assigned v1" },
                await N9d1bTemplatesAsync("ProgramAssigned", userId),
                who);
            Assert.AreEqual(
                trainee
                    ? "clientProfileId,mesocycleId,schemaVersion,sessionId,traineeWording,weeks,workoutExecutionId"
                    : "clientProfileId,mesocycleId,schemaVersion,sessionId,weeks,workoutExecutionId",
                await R51cPayloadKeysAsync(block, "ProgramAssigned"),
                who);
        }

        // Each starts today's workout and writes on it; the Coach answers on each. Farah hears it from TB Gym.
        var workouts = new Dictionary<Guid, Guid>
        {
            [farah.UserId] = await N9a1NoteOnTodaysWorkoutAsync(farah.Client, "Felt strong today"),
            [maya.UserId] = await N9a1NoteOnTodaysWorkoutAsync(maya.Client, "Felt strong too"),
            [ritaUserId] = await N9a1NoteOnTodaysWorkoutAsync(rita, "Left knee hurt on the last set"),
        };
        foreach (var workout in workouts.Values)
        {
            await RefreshCsrfAsync(house.Coach!);
            await AssertStatusAsync(
                await house.Coach!.PostAsJsonAsync(
                    $"/api/training/workouts/{workout}/notes",
                    new { exercisePerformanceId = (Guid?)null, text = "Ease off next time" }),
                HttpStatusCode.OK);
        }

        await R51cSweepAsync();
        foreach (var (client, userId, _, trainee, who) in people)
        {
            var note = await T3NoticeAsync(client, "CoachWorkoutNote");
            Assert.AreEqual(
                (trainee ? "TB Gym left a note on Squat day 1" : "Your coach left a note on Squat day 1",
                    "Open the workout to read it.",
                    (Guid?)workouts[userId]),
                (note.Title, note.Body, note.WorkoutExecutionId),
                who);
            Assert.DoesNotContain("Ease", note.Title + note.Body, StringComparison.OrdinalIgnoreCase, who);
            CollectionAssert.AreEqual(
                new[] { trainee ? "training.trainee-coach-workout-note v1" : "training.coach-workout-note v2" },
                await N9d1bTemplatesAsync("CoachWorkoutNote", userId),
                who);
        }

        // The staff start a priced plan for each: Farah's waits for TB Gym to have her payment, the others' for their coach.
        var library = await A7ProductAsync(house.Owner, "T3 Video Library", T3PlanPrice, 4, "ResourceLibrary");
        var plans = new Dictionary<Guid, Guid>();
        foreach (var (profileId, userId) in new[] { (farah.ProfileId, farah.UserId), (maya.ProfileId, maya.UserId), (ritaId, ritaUserId) })
        {
            var plan = await A7EnrollAsync(house.Owner, profileId, library.Offers[0].Id, today);
            Assert.AreEqual(TB.Gym.Modules.Subscriptions.EnrollmentStatus.PendingPayment, plan.StoredStatus);
            plans[userId] = plan.Id;
        }

        await R51cSweepAsync();
        foreach (var (client, userId, _, trainee, who) in people)
        {
            var payment = await T3NoticeAsync(client, "PaymentRequired");
            Assert.AreEqual(
                ("Your new plan is waiting for payment",
                    trainee ? "It starts once TB Gym has your payment." : "It starts once your coach has your payment."),
                (payment.Title, payment.Body),
                who);
            CollectionAssert.AreEqual(
                new[] { trainee ? "commercial.trainee-payment-required v1" : "commercial.payment-required v2" },
                await N9d1bTemplatesAsync("PaymentRequired", userId),
                who);
            var payload = (await R51cPayloadsAsync(plans[userId], "PaymentRequired")).Single();
            using var document = JsonDocument.Parse(payload);
            Assert.AreEqual(
                trainee,
                document.RootElement.TryGetProperty("traineeWording", out var flag) && flag.GetBoolean(),
                who);
            Assert.DoesNotContain(T3PlanPrice.ToString(System.Globalization.CultureInfo.InvariantCulture), payment.Title + payment.Body, who);
        }
    }

    /// <summary>The caller's own list of spaces, each as its id, the caller's role and whether it is the house.</summary>
    private static async Task<(Guid TenantId, string Role, bool IsHouse)[]> T3SpacesAsync(HttpClient member)
    {
        var response = await member.GetAsync("/api/tenants");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        // GetProperty, not TryGetProperty: every membership must say whether it is the house.
        return
        [
            .. body.RootElement.EnumerateArray().Select(item => (
                item.GetProperty("tenantId").GetGuid(),
                item.GetProperty("role").GetString()!,
                item.GetProperty("isHouse").GetBoolean())),
        ];
    }

    /// <summary>The own coach read answers the bare 404 a client with no coach gets, saying nothing.</summary>
    private static async Task T3AssertNoCoachAsync(HttpClient client, string because)
    {
        var response = await client.GetAsync(T3OwnCoachUrl);
        Assert.AreEqual(HttpStatusCode.NotFound, response.StatusCode, because);
        Assert.AreEqual(string.Empty, await response.Content.ReadAsStringAsync(), because);
    }

    /// <summary>The reader's one notice of a kind in their inbox.</summary>
    private static async Task<R51cNotice> T3NoticeAsync(HttpClient reader, string kind) =>
        (await R51cInboxAsync(reader)).Items.Single(item => item.Kind == kind);
}
