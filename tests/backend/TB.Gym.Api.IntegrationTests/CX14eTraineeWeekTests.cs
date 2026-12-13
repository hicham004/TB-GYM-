using System.Net;
using System.Net.Http.Json;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX14e: the staff's starter line (CLI-013, the coachless plan's default 19). On the client list
/// and a trainee's page, a trainee of the house carries their week: the workouts they finished (the business side, for
/// any staff who reads them) over the list's last seven days or the page's calendar week, and the starter they follow
/// (the private side, for whoever coaches them alone). The starter is CX11a2's, two program weeks of Day A and Day B.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    // ---------- 1. who reads what, over which days ----------

    [TestMethod]
    public async Task CX14eTheStaffReadATraineesWorkoutsAndOnlyTheirCoachReadsTheStarter()
    {
        var start = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14e-line");
        var house = setup.House.Space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx14e-line-talia@example.test", "Talia", "Wexford", address: "10.14.5.1");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx14e-line-nour@example.test", "Nour", "Khoury", address: "10.14.5.2");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx14e-line-omar@example.test", "Omar", "Aziz", address: "10.14.5.3");
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx14e-line-lina@example.test", "Lina", "Saleh", address: "10.14.5.4");
        using var rita = CreateClient();
        var ritaId = await R31InviteAsync(house.Coach!, rita, house.TenantId, "cx14e-line-rita@example.test", "Rita", "Daher");

        // Day 0: Talia follows the starter and does Day A; Omar finishes a workout, then the house blocks him; Lina finishes
        // one, then her plan loses Training. Nour finishes one of her own, finishes and removes another, and discards a third.
        await CX11aFollowedAsync(talia.Client, setup.StarterListing.ListingId, setup.Starter.Id, start, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
        await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, sessions[0]));
        await CX14eFinishedOwnAsync(omar.Client, setup.House.SquatId);
        await N9c1RelationshipAsync(house.Owner, omar.ProfileId, "block");
        await CX14eFinishedOwnAsync(lina.Client, setup.House.SquatId);
        await CX14eWithoutTrainingAsync(lina.ProfileId);
        await CX14eFinishedOwnAsync(nour.Client, setup.House.SquatId);
        var removed = await CX14eFinishedOwnAsync(nour.Client, setup.House.RowId);
        await AssertStatusAsync(await T9bRemoveAsync(nour.Client, removed.Id, removed.Version), HttpStatusCode.NoContent);
        var discarded = await N9b2ABuildAsync(nour.Client, new N9b2ALift(setup.House.SquatId, [new N9b2ADone(5, 60m)]));
        await AssertStatusAsync(await T9aDiscardAsync(nour.Client, discarded.WorkoutExecutionId, discarded.Version), HttpStatusCode.NoContent);

        // Day 1, the house's week starting today: Nour finishes one more.
        var today = start.AddDays(1);
        N9b1FSetHouseDay(today);
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        await CX14eFinishedOwnAsync(nour.Client, setup.House.SquatId);

        var starter = new TraineeWeekStarterView(CX11a2Starter, 1, 4);
        var coach = house.Coach!;
        // The Coach every trainee's sign-up named reads the starter; the Owner who coaches none of them the counts alone.
        // The row counts the last seven days (day 0 and today), the page the house's calendar week (today on).
        var (coachRows, coachReads) = await CX14eListAsync(coach);
        Assert.AreEqual(house.CoachUserId, coachRows[talia.ProfileId].Client.AssignedCoachUserId);
        Assert.AreEqual(2, coachReads, "The Coach's list reads the workouts and the starters.");
        Assert.AreEqual(new TraineeWeekView(starter, 1), coachRows[talia.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 2), coachRows[nour.ProfileId].TraineeWeek, "A discarded and a removed workout count nothing.");
        var (ownerRows, ownerReads) = await CX14eListAsync(house.Owner);
        Assert.AreEqual(1, ownerReads, "The Owner who coaches no trainee reads no starter.");
        Assert.AreEqual(new TraineeWeekView(null, 1), ownerRows[talia.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 2), ownerRows[nour.ProfileId].TraineeWeek);
        foreach (var (rows, who) in new[] { (coachRows, "the Coach"), (ownerRows, "the Owner") })
        {
            Assert.IsNull(rows[omar.ProfileId].TraineeWeek, $"Blocked, {who}.");
            Assert.IsNull(rows[lina.ProfileId].TraineeWeek, $"Training not in the plan, {who}.");
            Assert.IsNull(rows[ritaId].TraineeWeek, $"A client the house invited, {who}.");
        }

        Assert.AreEqual(new TraineeWeekView(starter, 0), (await CX14ePageAsync(coach, talia.ProfileId)).TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 1), (await CX14ePageAsync(coach, nour.ProfileId)).TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 0), (await CX14ePageAsync(house.Owner, talia.ProfileId)).TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 1), (await CX14ePageAsync(house.Owner, nour.ProfileId)).TraineeWeek);
        foreach (var id in new[] { omar.ProfileId, lina.ProfileId, ritaId })
        {
            Assert.IsNull((await CX14ePageAsync(house.Owner, id)).TraineeWeek, id.ToString());
            Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands, id.ToString());
        }

        // Day 7, the week's last day: day 0 has left the row's seven days. Day 8: day 1 has left them and the page's week.
        N9b1FSetHouseDay(start.AddDays(7));
        (coachRows, _) = await CX14eListAsync(coach);
        Assert.AreEqual(new TraineeWeekView(starter, 0), coachRows[talia.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 1), coachRows[nour.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 1), (await CX14ePageAsync(coach, nour.ProfileId)).TraineeWeek);
        N9b1FSetHouseDay(start.AddDays(8));
        Assert.AreEqual(new TraineeWeekView(null, 0), (await CX14eListAsync(coach)).Rows[nour.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 0), (await CX14ePageAsync(coach, nour.ProfileId)).TraineeWeek);

        // The Owner names themself on Talia's record: they coach her now and read her starter, and the Coach finds nothing.
        var details = await ReadSliceAsync<CoachClientDetails>(house.Owner, $"/api/clients/{talia.ProfileId}");
        await RefreshCsrfAsync(house.Owner);
        await AssertStatusAsync(
            await house.Owner.PostAsJsonAsync(
                $"/api/clients/{talia.ProfileId}/coach",
                new { coachUserId = house.OwnerUserId, note = (string?)null, version = details.Version }),
            HttpStatusCode.OK);
        (ownerRows, ownerReads) = await CX14eListAsync(house.Owner);
        Assert.AreEqual(2, ownerReads, "The coaching Owner's list reads the starters too.");
        Assert.AreEqual(new TraineeWeekView(starter, 0), ownerRows[talia.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(null, 0), ownerRows[nour.ProfileId].TraineeWeek);
        Assert.AreEqual(new TraineeWeekView(starter, 0), (await CX14ePageAsync(house.Owner, talia.ProfileId)).TraineeWeek);
        var hidden = await coach.GetAsync(R33bOverviewUrl(talia.ProfileId));
        Assert.AreEqual(HttpStatusCode.NotFound, hidden.StatusCode);
        Assert.AreEqual(string.Empty, await hidden.Content.ReadAsStringAsync());
        Assert.IsFalse((await CX14eListAsync(coach)).Rows.ContainsKey(talia.ProfileId));

        // A finished starter stays on the line, with every session done.
        foreach (var session in sessions.Skip(1))
        {
            await CX11a2DoneAsync(talia.Client, await CX11a2StartedAsync(talia.Client, session));
        }

        Assert.AreEqual(
            new TraineeWeekStarterView(CX11a2Starter, 4, 4),
            (await CX14ePageAsync(house.Owner, talia.ProfileId)).TraineeWeek?.Starter);

        // A coach's own space carries no week and reads none.
        using var karim = CreateClient();
        var outside = await RegisterCoachAsync(karim, "cx14e-line-karim@example.test", "Karim Haddad", "CX14e Elsewhere");
        using var sami = CreateClient();
        var samiId = await R31InviteAsync(karim, sami, outside, "cx14e-line-sami@example.test", "Sami", "Aoun");
        var (samis, samiReads) = await CX14eListAsync(karim);
        Assert.AreEqual((0, (TraineeWeekView?)null), (samiReads, samis[samiId].TraineeWeek));
        Assert.IsNull((await CX14ePageAsync(karim, samiId)).TraineeWeek);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands);

        // Its staff naming the house are refused there, and so is a caller who is not signed in.
        SetTenant(karim, house.TenantId);
        using var anonymous = CreateClient();
        SetTenant(anonymous, house.TenantId);
        foreach (var (caller, status) in new[] { (karim, HttpStatusCode.Forbidden), (anonymous, HttpStatusCode.Unauthorized) })
        {
            foreach (var url in new[] { ClientOverviewUrl, R33bOverviewUrl(talia.ProfileId) })
            {
                Assert.AreEqual(status, (await caller.GetAsync(url)).StatusCode, url);
            }
        }
    }

    /// <summary>
    /// "A walk counts" (the trainee fix plan's CX36a2, TRN-033): a workout of one walk of one's own counts once in the
    /// staff's week, on the client list's row and on the client's page, as any finished workout does.
    /// </summary>
    [TestMethod]
    public async Task CX14eAWorkoutOfOneWalkCountsInTheStaffsWeekAsAnyWorkout()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx14e-walk", withCoach: true);
        await N9a1SettingAsync(house.Admin, T11aSetting, "7");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx14e-walk-nour@example.test", "Nour", "Khoury", address: "10.14.5.9");
        var walk = await N9b2AOkAsync<TB.Gym.Modules.ExerciseLibrary.OwnExerciseView>(CX36AddAsync(nour.Client, "Incline walk", "Conditioning", "Minutes"));
        var workout = await CX36bEmptyAsync(nour.Client, (walk.ExerciseId, 1));
        var (_, version) = await CX36bLogEachAsync(nour.Client, workout, new CX36bSet(1_500));
        await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(nour.Client, workout.WorkoutExecutionId, version));

        foreach (var staff in new[] { house.Coach!, house.Owner })
        {
            Assert.AreEqual(new TraineeWeekView(null, 1), (await CX14eListAsync(staff)).Rows[nour.ProfileId].TraineeWeek);
            Assert.AreEqual(new TraineeWeekView(null, 1), (await CX14ePageAsync(staff, nour.ProfileId)).TraineeWeek);
        }
    }

    // ---------- 2. what the reads cost ----------

    [TestMethod]
    public async Task CX14eTheTraineesWeeksCostTheSameCommandsForThreeTimesTheTrainees()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx14e-cost");
        var house = setup.House.Space.House;
        var trainees = new List<N9a1Trainee>();
        try
        {
            // Two trainees, one following the starter with Day A done and one with a workout of her own.
            async Task AddPairAsync(int pair)
            {
                var follower = await N9a1TraineeAsync(
                    house.TenantId, $"cx14e-cost-follower{pair}@example.test", "Talia", $"Follower{pair}", address: $"10.14.6.{(2 * pair) + 1}");
                trainees.Add(follower);
                var logger = await N9a1TraineeAsync(
                    house.TenantId, $"cx14e-cost-logger{pair}@example.test", "Nour", $"Logger{pair}", address: $"10.14.6.{(2 * pair) + 2}");
                trainees.Add(logger);
                await CX11aFollowedAsync(follower.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
                var sessions = await CX11a2SessionsAsync(setup.Starter.Id);
                await CX11a2DoneAsync(follower.Client, await CX11a2StartedAsync(follower.Client, sessions[0]));
                await CX14eFinishedOwnAsync(logger.Client, setup.House.SquatId);
            }

            await AddPairAsync(0);
            var page = trainees[0].ProfileId;
            var coachList = await T15MeasureAsync(house.Coach!, ClientOverviewUrl, "CX14e list, 2 trainees, the Coach");
            var coachPage = await T15MeasureAsync(house.Coach!, R33bOverviewUrl(page), "CX14e page, 2 trainees, the Coach");
            var ownerList = await T15MeasureAsync(house.Owner, ClientOverviewUrl, "CX14e list, 2 trainees, the Owner");
            await AddPairAsync(1);
            await AddPairAsync(2);
            Assert.AreEqual(coachList, await T15MeasureAsync(house.Coach!, ClientOverviewUrl, "CX14e list, 6 trainees, the Coach"));
            Assert.AreEqual(2, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands);
            Assert.AreEqual(coachPage, await T15MeasureAsync(house.Coach!, R33bOverviewUrl(page), "CX14e page, 6 trainees, the Coach"));
            Assert.AreEqual(2, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands);
            Assert.AreEqual(ownerList, await T15MeasureAsync(house.Owner, ClientOverviewUrl, "CX14e list, 6 trainees, the Owner"));
            Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands);
            var rows = (await ReadSliceAsync<ClientOverviewView>(house.Coach!, ClientOverviewUrl)).Clients;
            Assert.AreEqual(3, rows.Count(row => row.TraineeWeek == new TraineeWeekView(new TraineeWeekStarterView(CX11a2Starter, 1, 4), 1)));
            Assert.AreEqual(3, rows.Count(row => row.TraineeWeek == new TraineeWeekView(null, 1)));
        }
        finally
        {
            trainees.ForEach(trainee => trainee.Dispose());
        }
    }

    // ---------- helpers ----------

    /// <summary>Finishes a workout of one's own of one set, 5 × 60 kg of <paramref name="exerciseId"/>.</summary>
    private static async Task<WorkoutExecutionView> CX14eFinishedOwnAsync(HttpClient trainee, Guid exerciseId)
    {
        var built = await N9b2ABuildAsync(trainee, new N9b2ALift(exerciseId, [new N9b2ADone(5, 60m)]));
        return await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(trainee, built.WorkoutExecutionId, built.Version));
    }

    /// <summary>
    /// Takes Training out of the trainee's plan, as a plan that never held it would leave them: the triggers that keep an
    /// entitlement are off for this one statement alone (session_replication_role, local to its transaction).
    /// </summary>
    private async Task CX14eWithoutTrainingAsync(Guid clientProfileId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        await using (var off = new NpgsqlCommand("SET LOCAL session_replication_role = replica", connection, transaction))
        {
            await off.ExecuteNonQueryAsync();
        }

        await using (var delete = new NpgsqlCommand(
            """DELETE FROM subscriptions."EnrollmentEntitlements" WHERE "ClientProfileId" = @id AND "Feature" = 'Training'""",
            connection,
            transaction))
        {
            delete.Parameters.AddWithValue("id", clientProfileId);
            Assert.IsGreaterThan(0, await delete.ExecuteNonQueryAsync(), "The trainee's plan held no Training.");
        }

        await transaction.CommitAsync();
    }

    /// <summary>The caller's client list by client, and how many of its commands read the trainees' weeks.</summary>
    private async Task<(Dictionary<Guid, ClientOverviewRow> Rows, int Reads)> CX14eListAsync(HttpClient caller)
    {
        RequiredTodayQueryCounter.Reset();
        var rows = (await ReadSliceAsync<ClientOverviewView>(caller, ClientOverviewUrl)).Clients
            .ToDictionary(row => row.Client.ClientProfileId);
        return (rows, RequiredTodayQueryCounter.ReadsTagged(CoachOverviewReader.TraineeWeekTag).Commands);
    }

    /// <summary>A client's page as the caller reads it, the counter reset before it.</summary>
    private async Task<ClientProfileOverviewView> CX14ePageAsync(HttpClient caller, Guid clientProfileId)
    {
        RequiredTodayQueryCounter.Reset();
        return await ReadSliceAsync<ClientProfileOverviewView>(caller, R33bOverviewUrl(clientProfileId));
    }
}
