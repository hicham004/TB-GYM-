using System.Net;
using System.Net.Http.Json;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX20a6 (its CX20a6b half, STR-024), against PostgreSQL: a set of a program a trainee started from
/// the house's shelf says the share of the max its weight was worked out from, and that max, on Today, on Upcoming's
/// workouts left open and on a workout's page, before the workout starts and after; it says nothing for a typed weight, a
/// "last time + step" set, a set by RPE, a weight set by hand, a swapped lift, a max in another unit, a weight no longer
/// the prescription's or a workout kept back; a coach's client, a client the house's staff gave a program and a coach's
/// program on Max read none; and the read costs one tagged query, in the house alone. Every name and address is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX20XUpcomingUrl = "/api/training/me/upcoming";

    private static readonly ClientSetMaxShareView CX20XSeventyOf140 = new(70m, 140m, TrainingLoadUnit.Kilogram);

    private static readonly ClientSetMaxShareView CX20XFiftyOf140 = new(50m, 140m, TrainingLoadUnit.Kilogram);

    // ---------- 1. the share on Today, Upcoming and a workout's page ----------

    [TestMethod]
    public async Task CX20a6bASetAtSeventyPercentOfA140KgMaxReadsItsShareOnTodayUpcomingAndTheWorkoutsPage()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20x-share", withCoach: true);
        var owner = space.House.Owner;
        var squat = await CreateExerciseAsync(owner, "CX20X Share Squat", [], []);
        var bench = await CreateExerciseAsync(owner, "CX20X Share Bench", [], []);
        var row = await CreateExerciseAsync(owner, "CX20X Share Row", [], []);
        var deadlift = await CreateExerciseAsync(owner, "CX20X Share Deadlift", [], []);
        var version = await PublishProgramAsync(owner, CX20XProgram(
            "CX20X Share",
            [[0, 3], [0, 3]],
            CX20XLift(squat.Id, 1, [], CX20XShareSet(1, 50m, "WarmUp"), CX20XShareSet(2, 70m)),
            CX20XLift(bench.Id, 2, [], CX20XTypedSet(1, 60m)),
            CX20XLift(row.Id, 3, [], N6aStepSet(1, 2.5m, 40m)),
            CX20XLift(deadlift.Id, 4, [], P1Set(1, "RpeChart"))));
        var listing = await N9c3SOfferAsync(owner, version.TemplateId);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20x-share-talia@example.test", "Talia", "Wexford", address: "10.20.11.1");
        await N9c1AskAndBookAsync(space, talia);
        await N9c3ATypedAsync(talia.Client, squat.Id, 140m);
        await N9c3ATypedAsync(talia.Client, deadlift.Id, 180m);
        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, Guid.NewGuid());

        // Not started: 70 kg at 50% and 97.5 kg at 70% of 140 kg (98 kg rounded); the typed, stepped and RPE sets none.
        var dayA = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.IsNull(dayA.WorkoutExecutionId);
        CX20XAssertDayA(dayA, "Today, not started");

        // On the wire: the share as stored, the max and the unit's name.
        var wire = (await CX20PJsonAsync(talia.Client, CX14aTodayUrl)).GetProperty("workouts")[0]
            .GetProperty("exercises")[0].GetProperty("sets")[1].GetProperty("maxShare");
        Assert.AreEqual(
            (70m, 140m, "Kilogram"),
            (wire.GetProperty("percent").GetDecimal(), wire.GetProperty("max").GetDecimal(), wire.GetProperty("unit").GetString()));

        // Started: the same, set by set.
        var workout = await CX20XStartAsync(talia.Client, dayA.SessionId);
        var running = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.AreEqual((Guid?)workout.Id, running.WorkoutExecutionId);
        CX20XAssertDayA(running, "Today, started");

        // Left open into another day: Upcoming's workouts left open, and the workout's page.
        N9b1FSetHouseDay(today.AddDays(1));
        var upcoming = await ReadSliceAsync<ClientTrainingUpcomingView>(talia.Client, CX20XUpcomingUrl);
        CX20XAssertDayA(upcoming.UnfinishedWorkouts.Single(item => item.Workout.WorkoutExecutionId == workout.Id).Workout, "Upcoming");
        CX20XAssertDayA(await CX20XPageAsync(talia.Client, workout.Id), "the workout's page");

        // The house's Coach reads the same workout with the weights and no share: the coach's read, which shares the
        // client's loader, never carries it (the lead's call L178).
        var coachs = await ReadSliceAsync<CoachWorkoutDetailResult>(
            space.House.Coach!, $"/api/training/clients/{talia.ProfileId}/workouts/{workout.Id}");
        var coachsSquat = coachs.Detail!.Workout.Exercises[0].Sets;
        Assert.AreEqual(
            ((decimal?)70m, (decimal?)97.5m),
            (coachsSquat[0].PrescribedLoad, coachsSquat[1].PrescribedLoad));
        Assert.IsTrue(
            coachs.Detail.Workout.Exercises.SelectMany(exercise => exercise.Sets).All(set => set.MaxShare is null),
            "No share on the coach's read.");
    }

    // ---------- 2. where a set says nothing ----------

    [TestMethod]
    public async Task CX20a6bASwappedLiftAWeightSetByHandAMaxInAnotherUnitOrAWeightNoLongerThePrescriptionsReadNoShare()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20x-none", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var squat = await CreateExerciseAsync(owner, "CX20X None Squat", [], []);
        var frontSquat = await CreateExerciseAsync(owner, "CX20X None Front Squat", [], []);
        var bench = await CreateExerciseAsync(owner, "CX20X None Bench", [], []);
        var version = await PublishProgramAsync(owner, CX20XProgram(
            "CX20X None",
            [[0, 3], [0, 3]],
            CX20XLift(squat.Id, 1, [frontSquat.Id], CX20XShareSet(1, 70m)),
            CX20XLift(bench.Id, 2, [], CX20XShareSet(1, 50m, "WarmUp"), CX20XShareSet(2, 70m))));
        var listing = await N9c3SOfferAsync(owner, version.TemplateId);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20x-none-talia@example.test", "Talia", "Wexford", address: "10.20.11.11");
        await N9c1AskAndBookAsync(space, talia);
        await N9c3ATypedAsync(talia.Client, squat.Id, 140m);
        await N9c3ATypedAsync(talia.Client, bench.Id, 100m);
        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, Guid.NewGuid());
        var benchFifty = new ClientSetMaxShareView(50m, 100m, TrainingLoadUnit.Kilogram);
        var benchSeventy = new ClientSetMaxShareView(70m, 100m, TrainingLoadUnit.Kilogram);

        // A swapped lift: its sets read no share, the bench's keep theirs.
        var dayA = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        var workout = await CX20XStartAsync(talia.Client, dayA.SessionId);
        var opened = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        await AssertStatusAsync(
            await A3SwapAsync(talia.Client, workout.Id, opened.Exercises[0].PerformanceId!.Value, frontSquat.Id, opened.ExecutionVersion!.Value),
            HttpStatusCode.OK);
        var swapped = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.AreEqual((frontSquat.Id, true), (swapped.Exercises[0].ActualExerciseId, swapped.Exercises[0].WasSubstituted));
        Assert.IsNull(swapped.Exercises[0].Sets.Single().MaxShare, "a swapped lift");
        CollectionAssert.AreEqual(new[] { benchFifty, benchSeventy }, CX20XShares(swapped.Exercises[1]));

        // A started set whose weight is no longer its prescription's (a crafted row: the database keeps a started
        // workout's snapshot): that set none, the warm-up still its own.
        await Phase6ExecuteAsync(
            """
            ALTER TABLE training."WorkoutSetPerformances" DISABLE TRIGGER "TR_WorkoutSetPerformances_ProtectHistory";
            UPDATE training."WorkoutSetPerformances" SET "PrescribedLoad" = 72.5 WHERE "Id" = @id;
            ALTER TABLE training."WorkoutSetPerformances" ENABLE TRIGGER "TR_WorkoutSetPerformances_ProtectHistory";
            """,
            ("id", swapped.Exercises[1].Sets[1].PerformanceId!.Value));
        var moved = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.AreEqual((decimal?)72.5m, moved.Exercises[1].Sets[1].PrescribedLoad);
        CollectionAssert.AreEqual(new[] { benchFifty, null }, CX20XShares(moved.Exercises[1]));
        await A3FinishAsync(talia.Client, workout.Id, moved.ExecutionVersion!.Value);

        // A weight the house's staff set by hand on Day B: none on the session, and none on the workout started from it
        // (a started session's sets never change, so no workout is started before such a change).
        var block = await N9c3ABlockAsync(coach, started.ProgramId);
        var weekOne = block.Weeks.Single(week => week.WeekNumber == 1).Sessions.OrderBy(session => session.Position).ToArray();
        var dayB = weekOne[1];
        var byHand = P3bRequest(dayB);
        byHand = byHand with
        {
            Exercises =
            [
                .. byHand.Exercises.Select(exercise => exercise.ExerciseId != bench.Id
                    ? exercise
                    : exercise with
                    {
                        Sets = [.. exercise.Sets.Select(set => set.Position == 2 ? set with { ManualLoadOverride = 75m } : set)],
                    }),
            ],
        };
        await RefreshCsrfAsync(coach);
        await AssertStatusAsync(
            await coach.PutAsJsonAsync(
                $"/api/training/mesocycles/{started.ProgramId}/sessions/{dayB.Id}",
                new ReplaceTrainingSessionRequest(byHand, block.Version),
                SliceReadJson),
            HttpStatusCode.OK);
        N9b1FSetHouseDay(today.AddDays(3));
        var handSet = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.AreEqual(dayB.Id, handSet.SessionId);
        Assert.AreEqual(
            ((decimal?)75m, (TrainingLoadStrategy?)TrainingLoadStrategy.Direct),
            (handSet.Exercises[1].Sets[1].PrescribedLoad, handSet.Exercises[1].Sets[1].LoadStrategy));
        CollectionAssert.AreEqual(new[] { benchFifty, null }, CX20XShares(handSet.Exercises[1]));
        Assert.AreEqual(CX20XSeventyOf140, handSet.Exercises[0].Sets.Single().MaxShare, "the squat as written");
        var dayBWorkout = await CX20XStartAsync(talia.Client, dayB.Id);
        var handSetStarted = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        CollectionAssert.AreEqual(new[] { benchFifty, null }, CX20XShares(handSetStarted.Exercises[1]));
        await A3FinishAsync(talia.Client, dayBWorkout.Id, handSetStarted.ExecutionVersion!.Value);

        // A max in another unit than the set (a crafted row: Start never writes one): that set none.
        var weekTwoDayA = block.Weeks.Single(week => week.WeekNumber == 2).Sessions.OrderBy(session => session.Position).First();
        var benchWorking = weekTwoDayA.Exercises.Single(exercise => exercise.ExerciseId == bench.Id).Sets.Single(set => set.Position == 2);
        await Phase6ExecuteAsync(
            """UPDATE training."SetPrescriptions" SET "LoadUnit" = 'Pound' WHERE "Id" = @id""",
            ("id", benchWorking.Id));
        N9b1FSetHouseDay(today.AddDays(7));
        var otherUnit = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        Assert.AreEqual(weekTwoDayA.Id, otherUnit.SessionId);
        Assert.AreEqual((TrainingLoadUnit?)TrainingLoadUnit.Pound, otherUnit.Exercises[1].Sets[1].PrescribedLoadUnit);
        CollectionAssert.AreEqual(new[] { benchFifty, null }, CX20XShares(otherUnit.Exercises[1]));
    }

    // ---------- 3. pounds, a newer max, a workout kept back ----------

    [TestMethod]
    public async Task CX20a6bAProgramInPoundsANewerMaxAndAStoppedProgramKeptBackReadTheirShareOrNone()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20x-later", withCoach: true);
        var owner = space.House.Owner;
        var coach = space.House.Coach!;
        var squat = await CreateExerciseAsync(owner, "CX20X Later Squat", [], []);
        var press = await CreateExerciseAsync(owner, "CX20X Later Press", [], []);
        var kilos = await PublishProgramAsync(owner, CX20XProgram("CX20X Later Kilos", [[0], [0]], CX20XLift(squat.Id, 1, [], CX20XShareSet(1, 70m))));
        var pounds = await PublishProgramAsync(owner, CX20XProgram(
            "CX20X Later Pounds", [[0], [0]], CX20XLift(press.Id, 1, [], CX20XShareSet(1, 72.5m, unit: "Pound"))));
        var kilosListing = await N9c3SOfferAsync(owner, kilos.TemplateId);
        var poundsListing = await N9c3SOfferAsync(owner, pounds.TemplateId);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20x-later-talia@example.test", "Talia", "Wexford", address: "10.20.11.21");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20x-later-nour@example.test", "Nour", "Khoury", address: "10.20.11.22");

        // A program in pounds: the unit reads lb, the share as stored (72.5) of 200 lb.
        await N9c1AskAndBookAsync(space, nour);
        await N9c3ATypedAsync(nour.Client, press.Id, 200m, "Pound");
        var inPounds = await N9c3AStartedAsync(nour.Client, poundsListing.ListingId, pounds.Id, Guid.NewGuid());
        var poundSet = (await CX20XWorkoutTodayAsync(nour.Client, inPounds.ProgramId)).Exercises.Single().Sets.Single();
        Assert.AreEqual((TrainingLoadUnit?)TrainingLoadUnit.Pound, poundSet.PrescribedLoadUnit);
        Assert.AreEqual(new ClientSetMaxShareView(72.5m, 200m, TrainingLoadUnit.Pound), poundSet.MaxShare);

        // Week 1 started at 140 kg; the house's staff then raise the max to 150 kg, which works week 2 out again.
        await N9c1AskAndBookAsync(space, talia);
        await N9c3ATypedAsync(talia.Client, squat.Id, 140m);
        var started = await N9c3AStartedAsync(talia.Client, kilosListing.ListingId, kilos.Id, Guid.NewGuid());
        var weekOne = await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId);
        var workout = await CX20XStartAsync(talia.Client, weekOne.SessionId);
        var block = await N9c3ABlockAsync(coach, started.ProgramId);
        var raise = new[] { P2Change(squat.Id, value: 150m) };
        var preview = await P2PreviewOkAsync(coach, block.Id, block.Version, raise);
        var raised = await P2ApplyOkAsync(coach, block.Id, block.Version, raise, null, preview.PreviewHash, Guid.NewGuid());
        Assert.HasCount(2, raised.WorkingMaxes);

        // The workout started before reads the max it was worked out from; week 2 the newer one.
        var page = await CX20XPageAsync(talia.Client, workout.Id);
        Assert.AreEqual(((decimal?)97.5m, CX20XSeventyOf140), (page.Exercises.Single().Sets.Single().PrescribedLoad, page.Exercises.Single().Sets.Single().MaxShare));
        await A3FinishAsync(talia.Client, workout.Id, (await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId)).ExecutionVersion!.Value);
        N9b1FSetHouseDay(today.AddDays(7));
        var weekTwo = (await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId)).Exercises.Single().Sets.Single();
        Assert.AreEqual(
            ((decimal?)105m, new ClientSetMaxShareView(70m, 150m, TrainingLoadUnit.Kilogram)),
            (weekTwo.PrescribedLoad, weekTwo.MaxShare));

        // Stopped, its finished workout's page keeps its share while the trainee may see finished programs, and has none
        // once the house's staff keep them back (TRN-031: the prescription goes, the share with it).
        var shelf = await N9c3SHouseProgramsAsync(talia.Client);
        await CX20SStoppedAsync(talia.Client, started.ProgramId, shelf.Running!.Version);
        Assert.AreEqual(CX20XSeventyOf140, (await CX20XPageAsync(talia.Client, workout.Id)).Exercises.Single().Sets.Single().MaxShare);
        await B19SetAsync(coach, talia.ProfileId, false, 0);
        var keptBack = (await CX20XPageAsync(talia.Client, workout.Id)).Exercises.Single().Sets.Single();
        Assert.AreEqual(((decimal?)null, (ClientSetMaxShareView?)null), (keptBack.PrescribedLoad, keptBack.MaxShare));
    }

    // ---------- 4. who reads a share ----------

    [TestMethod]
    public async Task CX20a6bOnlyAProgramStartedFromTheShelfCarriesAShareAndTheReadsKeepTheirDoors()
    {
        var today = N9b1FStartAtMidday();
        using var max = await N9c5MaxSpaceAsync("cx20x-who");
        var house = max.House;
        var owner = house.Owner;
        var squat = await CreateExerciseAsync(owner, "CX20X Who Squat", [], []);
        var version = await PublishProgramAsync(owner, CX20XProgram("CX20X Who", [[0, 3]], CX20XLift(squat.Id, 1, [], CX20XShareSet(1, 70m))));
        var listing = await N9c3SOfferAsync(owner, version.TemplateId);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx20x-who-talia@example.test", "Talia", "Wexford", address: "10.20.11.31");
        using var rana = await N9a1TraineeAsync(house.TenantId, "cx20x-who-rana@example.test", "Rana", "Saab", address: "10.20.11.32");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx20x-who-maya@example.test", "Maya", "Rahman", address: "10.20.11.33");

        // Started from the shelf: the share.
        await N9c1AskAndBookAsync(max.Space, talia);
        await N9c3ATypedAsync(talia.Client, squat.Id, 140m);
        var started = await N9c3AStartedAsync(talia.Client, listing.ListingId, version.Id, Guid.NewGuid());
        Assert.AreEqual(CX20XSeventyOf140, (await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId)).Exercises.Single().Sets.Single().MaxShare);

        // A Pro trainee the house's staff gave the same program, and a coach's program on Max: the weight, no share.
        var ranasPlan = (await N9c1AskAndBookAsync(max.Space, rana)).Outcome!.EnrollmentId!.Value;
        var ranas = await CX20XAssignedAsync(house.Coach!, rana.ProfileId, ranasPlan, version.Id, today, squat.Id, 140m);
        var mayasPlan = (await N9c5OnMaxAsync(max, maya)).Outcome!.EnrollmentId!.Value;
        var mayas = await CX20XAssignedAsync(house.Coach!, maya.ProfileId, mayasPlan, version.Id, today, squat.Id, 140m);
        foreach (var (trainee, programId, who) in new[] { (rana, ranas, "a client the staff gave a program"), (maya, mayas, "a coach's program on Max") })
        {
            var day = await CX20XWorkoutTodayAsync(trainee.Client, programId);
            Assert.AreEqual(((decimal?)97.5m, (ClientSetMaxShareView?)null), (day.Exercises.Single().Sets.Single().PrescribedLoad, day.Exercises.Single().Sets.Single().MaxShare), who);
            var running = await CX20XStartAsync(trainee.Client, day.SessionId);
            Assert.IsNull((await CX20XWorkoutTodayAsync(trainee.Client, programId)).Exercises.Single().Sets.Single().MaxShare, who);
            Assert.IsNull((await CX20XPageAsync(trainee.Client, running.Id)).Exercises.Single().Sets.Single().MaxShare, who);
        }

        // A coach's client in a coaching space on a program by shares: no share on any read, and no query by the tag.
        using var outsider = CreateClient();
        var tenant = await RegisterCoachAsync(outsider, "cx20x-who-coach@example.test", "CX20X Coach", "CX20X Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(outsider, karim, "cx20x-who-karim@example.test", true);
        SetTenant(karim, tenant);
        var plan = await CreateTrainingEnrollmentAsync(outsider, karimId, today, 8);
        var lift = await CreateExerciseAsync(outsider, "CX20X Coach Squat", [], []);
        var coached = await PublishProgramAsync(outsider, CX20XProgram("CX20X Coached", [[0, 3]], CX20XLift(lift.Id, 1, [], CX20XShareSet(1, 70m))));
        var karims = await CX20XAssignedAsync(outsider, karimId, plan.Id, coached.Id, today, lift.Id, 140m);
        RequiredTodayQueryCounter.Reset();
        var karimsDay = await CX20XWorkoutTodayAsync(karim, karims);
        Assert.AreEqual(((decimal?)97.5m, (ClientSetMaxShareView?)null), (karimsDay.Exercises.Single().Sets.Single().PrescribedLoad, karimsDay.Exercises.Single().Sets.Single().MaxShare));
        var karimsWorkout = await CX20XStartAsync(karim, karimsDay.SessionId);
        Assert.IsNull((await CX20XWorkoutTodayAsync(karim, karims)).Exercises.Single().Sets.Single().MaxShare);
        Assert.IsNull((await CX20XPageAsync(karim, karimsWorkout.Id)).Exercises.Single().Sets.Single().MaxShare);
        N9b1FSetHouseDay(today.AddDays(1));
        var karimsUpcoming = await ReadSliceAsync<ClientTrainingUpcomingView>(karim, CX20XUpcomingUrl);
        Assert.IsNull(karimsUpcoming.UnfinishedWorkouts.Single().Workout.Exercises.Single().Sets.Single().MaxShare);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.ClientSetMaxShareTag).Commands);

        // The doors stand: another trainee's workout page is missing, a member of another space naming the house is
        // refused, and a trainee who left reads nothing.
        N9b1FSetHouseDay(today);
        var taliasWorkout = await CX20XStartAsync(talia.Client, (await CX20XWorkoutTodayAsync(talia.Client, started.ProgramId)).SessionId);
        Assert.AreEqual(HttpStatusCode.NotFound, (await rana.Client.GetAsync(CX20XPageUrl(taliasWorkout.Id))).StatusCode, "another trainee's workout");
        SetTenant(karim, house.TenantId);
        foreach (var url in new[] { CX14aTodayUrl, CX20XUpcomingUrl, CX20XPageUrl(taliasWorkout.Id) })
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await karim.GetAsync(url)).StatusCode, $"another space's member naming the house: {url}");
        }

        await N9a1LeaveAsync(talia.Client, "Training at home for now");
        foreach (var url in new[] { CX14aTodayUrl, CX20XUpcomingUrl, CX20XPageUrl(taliasWorkout.Id) })
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(url)).StatusCode, $"a trainee who left: {url}");
        }
    }

    // ---------- 5. the cost ----------

    [TestMethod]
    public async Task CX20a6bTheShareCostsOneTaggedQueryForADayOfTwoSessionsOrFiveAndNoneForADayWithoutAShare()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx20x-cost", withCoach: true);
        var owner = space.House.Owner;
        var squat = await CreateExerciseAsync(owner, "CX20X Cost Squat", [], []);
        var bench = await CreateExerciseAsync(owner, "CX20X Cost Bench", [], []);
        object[] lifts =
        [
            CX20XLift(squat.Id, 1, [], CX20XShareSet(1, 50m, "WarmUp"), CX20XShareSet(2, 70m)),
            CX20XLift(bench.Id, 2, [], CX20XShareSet(1, 70m), CX20XShareSet(2, 75m)),
        ];
        var two = await PublishProgramAsync(owner, CX20XProgram("CX20X Cost Two", [[0, 0]], lifts));
        var five = await PublishProgramAsync(owner, CX20XProgram("CX20X Cost Five", [[0, 0, 0, 0, 0]], lifts));
        var typed = await PublishProgramAsync(owner, CX20XProgram("CX20X Cost Typed", [[0, 0]], CX20XLift(squat.Id, 1, [], CX20XTypedSet(1, 60m))));
        var twoListing = await N9c3SOfferAsync(owner, two.TemplateId);
        var fiveListing = await N9c3SOfferAsync(owner, five.TemplateId);
        var typedListing = await N9c3SOfferAsync(owner, typed.TemplateId);
        using var talia = await N9a1TraineeAsync(space.House.TenantId, "cx20x-cost-talia@example.test", "Talia", "Wexford", address: "10.20.11.41");
        using var nour = await N9a1TraineeAsync(space.House.TenantId, "cx20x-cost-nour@example.test", "Nour", "Khoury", address: "10.20.11.42");
        using var jad = await N9a1TraineeAsync(space.House.TenantId, "cx20x-cost-jad@example.test", "Jad", "Aoun", address: "10.20.11.43");
        foreach (var (trainee, listing, version) in new[] { (talia, twoListing, two), (nour, fiveListing, five) })
        {
            await N9c1AskAndBookAsync(space, trainee);
            await N9c3ATypedAsync(trainee.Client, squat.Id, 140m);
            await N9c3ATypedAsync(trainee.Client, bench.Id, 100m);
            await N9c3AStartedAsync(trainee.Client, listing.ListingId, version.Id, Guid.NewGuid());
        }

        await N9c1AskAndBookAsync(space, jad);
        await N9c3AStartedAsync(jad.Client, typedListing.ListingId, typed.Id, Guid.NewGuid());

        async Task<(int Queries, T Read)> TaggedAsync<T>(HttpClient client, string url)
        {
            RequiredTodayQueryCounter.Reset();
            var read = await ReadSliceAsync<T>(client, url);
            return (RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.ClientSetMaxShareTag).Commands, read);
        }

        // Two sessions and five on one day: one query each, every set with its share.
        foreach (var (trainee, sessions) in new[] { (talia, 2), (nour, 5) })
        {
            var (queries, day) = await TaggedAsync<ClientTrainingDayResult>(trainee.Client, CX14aTodayUrl);
            Assert.AreEqual((1, sessions), (queries, day.Workouts.Count), $"{sessions} sessions");
            Assert.IsTrue(day.Workouts.SelectMany(workout => workout.Exercises).SelectMany(exercise => exercise.Sets).All(set => set.MaxShare is not null));
        }

        // Some started and some not: still one; Upcoming's workouts left open and a workout's page, one each.
        var nourDay = await ReadSliceAsync<ClientTrainingDayResult>(nour.Client, CX14aTodayUrl);
        var first = await CX20XStartAsync(nour.Client, nourDay.Workouts[0].SessionId);
        await CX20XStartAsync(nour.Client, nourDay.Workouts[1].SessionId);
        var (mixed, mixedDay) = await TaggedAsync<ClientTrainingDayResult>(nour.Client, CX14aTodayUrl);
        Assert.AreEqual((1, 2), (mixed, mixedDay.Workouts.Count(workout => workout.WorkoutExecutionId is not null)));
        Assert.IsTrue(mixedDay.Workouts.SelectMany(workout => workout.Exercises).SelectMany(exercise => exercise.Sets).All(set => set.MaxShare is not null));
        N9b1FSetHouseDay(today.AddDays(1));
        var (upcomingQueries, upcoming) = await TaggedAsync<ClientTrainingUpcomingView>(nour.Client, CX20XUpcomingUrl);
        Assert.AreEqual((1, 2), (upcomingQueries, upcoming.UnfinishedWorkouts.Count));
        Assert.AreEqual(1, (await TaggedAsync<ClientWorkoutDetailResult>(nour.Client, CX20XPageUrl(first.Id))).Queries);

        // A day whose sets are none a share asks nothing.
        N9b1FSetHouseDay(today);
        var (none, jadsDay) = await TaggedAsync<ClientTrainingDayResult>(jad.Client, CX14aTodayUrl);
        Assert.AreEqual((0, 2), (none, jadsDay.Workouts.Count));
    }

    // ---------- helpers ----------

    private static string CX20XPageUrl(Guid workoutId) => $"/api/training/me/workouts/{workoutId}";

    /// <summary>A program whose every session, on the weeks' day offsets given, holds the lifts given.</summary>
    private static object CX20XProgram(string name, int[][] weeks, params object[] lifts) => new
    {
        name,
        description = "CX20X block",
        weeks = weeks.Select((offsets, index) => new
        {
            label = $"Week {index + 1}",
            isPublished = true,
            sessions = offsets.Select((offset, place) => new
            {
                name = $"Week {index + 1} session {place + 1}",
                dayOffset = offset,
                coachNotes = (string?)null,
                exercises = lifts,
            }).ToArray(),
        }).ToArray(),
    };

    private static object CX20XLift(Guid exerciseId, int position, Guid[] alternatives, params object[] sets) => new
    {
        exerciseId,
        position,
        isMainLift = false,
        modificationPolicy = "CoachApprovedSwap",
        coachNotes = (string?)null,
        approvedAlternativeExerciseIds = alternatives,
        sets,
    };

    /// <summary>A set of 5 at <paramref name="percentage"/>% of the lift's training max.</summary>
    private static object CX20XShareSet(int position, decimal percentage, string setType = "Normal", string unit = "Kilogram") => new
    {
        position,
        setType,
        repetitionsMinimum = 5,
        repetitionsMaximum = 5,
        loadStrategy = "PercentageWorkingMax",
        directLoad = (decimal?)null,
        loadUnit = unit,
        percentageWorkingMax = percentage,
        loadStep = (decimal?)null,
        targetRpe = (decimal?)null,
        targetRir = (decimal?)null,
        exertionDisplayPreference = "Rpe",
        restSeconds = (int?)null,
        tempo = (string?)null,
        coachNotes = (string?)null,
        manualLoadOverride = (decimal?)null,
    };

    /// <summary>A typed set of 5 at <paramref name="load"/> kg.</summary>
    private static object CX20XTypedSet(int position, decimal load) => P1Set(position, "Direct", rpe: null, direct: load);

    /// <summary>Day A of the first test: 70 kg at 50% and 97.5 kg at 70% of 140 kg, the typed, stepped and RPE sets none.</summary>
    private static void CX20XAssertDayA(ClientWorkoutView workout, string where)
    {
        var squat = workout.Exercises[0].Sets;
        Assert.AreEqual(
            ((decimal?)70m, CX20XFiftyOf140, (decimal?)97.5m, CX20XSeventyOf140),
            (squat[0].PrescribedLoad, squat[0].MaxShare, squat[1].PrescribedLoad, squat[1].MaxShare),
            where);
        Assert.AreEqual(TrainingSetType.WarmUp, squat[0].SetType, where);
        foreach (var (exercise, kind) in new[] { (workout.Exercises[1], "typed"), (workout.Exercises[2], "last time + step"), (workout.Exercises[3], "by RPE") })
        {
            Assert.IsNull(exercise.Sets.Single().MaxShare, $"{where}: {kind}");
        }
    }

    private static ClientSetMaxShareView?[] CX20XShares(ClientExerciseView exercise) => [.. exercise.Sets.Select(set => set.MaxShare)];

    /// <summary>Today's workout of the given program.</summary>
    private static async Task<ClientWorkoutView> CX20XWorkoutTodayAsync(HttpClient client, Guid programId) =>
        (await ReadSliceAsync<ClientTrainingDayResult>(client, CX14aTodayUrl)).Workouts.Single(workout => workout.MesocycleId == programId);

    private static async Task<WorkoutExecutionView> CX20XStartAsync(HttpClient client, Guid sessionId)
    {
        await RefreshCsrfAsync(client);
        var response = await client.PostAsync($"/api/training/me/sessions/{sessionId}/start", null);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<WorkoutExecutionView>(response);
    }

    /// <summary>A program's workout as its page reads it.</summary>
    private static async Task<ClientWorkoutView> CX20XPageAsync(HttpClient client, Guid workoutId) =>
        (await ReadSliceAsync<ClientWorkoutDetailResult>(client, CX20XPageUrl(workoutId))).Program
        ?? throw new AssertFailedException("The page read no program's workout.");

    /// <summary>Assign program by staff: a block of the version from the day given, with a typed max for the lift.</summary>
    private static async Task<Guid> CX20XAssignedAsync(
        HttpClient staff,
        Guid clientProfileId,
        Guid enrollmentId,
        Guid templateVersionId,
        DateOnly startDate,
        Guid exerciseId,
        decimal max)
    {
        await RefreshCsrfAsync(staff);
        var response = await staff.PostAsJsonAsync($"/api/training/clients/{clientProfileId}/mesocycles", new
        {
            enrollmentId,
            templateVersionId,
            startDate = N9a1Day(startDate),
            kind = "Primary",
            loadUnit = "Kilogram",
            loadIncrement = 2.5m,
            loadRoundingMode = "Nearest",
            workingMaxes = new[]
            {
                new { exerciseId, strengthMaxRecordId = (Guid?)null, value = (decimal?)max, unit = "Kilogram", weekOneWeight = (decimal?)null },
            },
            idempotencyKey = Guid.NewGuid(),
        });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return (await RequiredJsonAsync<N9b1FBlock>(response)).Id;
    }
}
