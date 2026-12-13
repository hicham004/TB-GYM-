using System.Net;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX47a (TRN-052, the lead's calls L313 to L315), against PostgreSQL: Today's bar letters a
/// program's sessions by their place in their own program week and names the week of today's or the next session, so a
/// house week that holds the end of one program week and the start of the next reads as the program's card does. The day
/// read and the week read give the same standing from one command, as before; a coach's client reads none. Every name is
/// invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private static readonly string[] CX47aBThenA = ["B", "A"];

    private static readonly int[] CX47aTwoDayOffsets = [0, 2];

    // ---------- 1. a house week across two program weeks ----------

    [TestMethod]
    public async Task CX47aAProgramStartedOnAnotherWeekdayLettersEachSessionByItsProgramWeekAndNamesTheComingWeek()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx47a-straddle");
        var house = setup.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx47a-straddle-maya@example.test", "Maya", "Haddad", address: "198.51.100.180");

        // A two-day program on her own days, today and three days on: week 1 Day A today and Day B on day 3, week 2 on days
        // 7 and 10. The house's week begins on day 3's weekday, so it holds week 1's Day B and week 2's Day A.
        await CX14aChooseDaysAsync(maya.Client, today, today.AddDays(3));
        await N9c1AskAndBookAsync(house.Space, maya);
        var started = await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        Assert.AreEqual((today, today.AddDays(14)), (started.StartDate, started.EndDateExclusive));
        await CX14aWeekStartsTodayAsync(house.TenantId, today.AddDays(3));

        // Day 3: week 1's Day B done.
        N9b1FSetHouseDay(today.AddDays(3));
        var (dayB, dayBRead) = await A3StartTodayAsync(maya.Client);
        Assert.AreEqual("Day B", dayBRead.Name);
        var saved = await A3LogAsync(maya.Client, dayB.Id, dayBRead.Exercises[0].Sets[0].PerformanceId!.Value, 10, 30m, null, dayB.Version);
        await A3FinishAsync(maya.Client, dayB.Id, saved.ExecutionVersion);

        // Day 6, a rest day before week 2's Day A: week 2, though the week holding today by dates is 1.
        N9b1FSetHouseDay(today.AddDays(6));
        var expected = new[]
        {
            new ClientWeekPairView("B", today.AddDays(3), true, false),
            new ClientWeekPairView("A", today.AddDays(7), false, false),
        };
        var standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual(
            (WeekStandingKind.Program, (int?)2, 1, (DateOnly?)null, (string?)CX11a2Plain, (int?)2, (int?)2),
            (standing.Kind, standing.Target, standing.Done, standing.DoneOn, standing.ProgramName, standing.Week, standing.Weeks));
        CollectionAssert.AreEqual(expected, standing.Pairs.ToArray());
        Assert.IsNull((await CX14aDayAsync(maya.Client)).Week?.WeekDoneOn);

        // Day 7, week 2's Day A today: the same pairs and week 2, as the program's card says it ("Week 2 of 2").
        N9b1FSetHouseDay(today.AddDays(7));
        standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual(((int?)2, 1, (DateOnly?)null), (standing.Week, standing.Done, standing.DoneOn));
        CollectionAssert.AreEqual(expected, standing.Pairs.ToArray());
        Assert.AreEqual(2, (await T8UpcomingAsync(maya.Client)).TodayCoverage?.ActiveBlock?.WeekNumber);

        // Each read asks this week's sessions once and which were finished once, as before.
        Assert.AreEqual((1, 1, 1, 0, 1, 1), await CX14aWeekReadsAsync(maya.Client, CX14aTodayUrl), "the day read");
        Assert.AreEqual((0, 1, 1, 0, 1, 1), await CX14aWeekReadsAsync(maya.Client, CX14aWeekUrl), "the week read");

        // Day A done today: the week is done today on both reads, and still week 2.
        await CX47aFinishTodaysDayAAsync(maya.Client);
        standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual(((int?)2, 2, (DateOnly?)today.AddDays(7)), (standing.Week, standing.Done, standing.DoneOn));
        Assert.AreEqual((DateOnly?)today.AddDays(7), (await CX14aDayAsync(maya.Client)).Week?.WeekDoneOn);

        // Day 9, every session of the house week done and none after today in it: the week by dates.
        N9b1FSetHouseDay(today.AddDays(9));
        standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual(((int?)2, 2, (DateOnly?)today.AddDays(7)), (standing.Week, standing.Done, standing.DoneOn));
        CollectionAssert.AreEqual(CX47aBThenA, standing.Pairs.Select(item => item.Letter).ToArray());
    }

    // ---------- 2. Max: a week with a session removed ----------

    [TestMethod]
    public async Task CX47aOnMaxACoachsWeekWithItsMiddleSessionGoneStillReadsAAndB()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx47a-max");
        var house = space.House;
        await CX14aWeekStartsTodayAsync(house.TenantId, today);
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx47a-max-maya@example.test", "Maya", "Rahman");
        using var farah = await N9a1TraineeAsync(house.TenantId, "cx47a-max-farah@example.test", "Farah", "Saleh");
        var booked = await N9c5OnMaxAsync(space, maya);

        // The house's Coach gives her a one-week program of two sessions, today and two days on (built on Farah's plan, as
        // N9c5's tests do).
        var training = await CreateTrainingResourcesAsync(house.Coach!, farah.ProfileId, 8, 1, today);
        var mayas = training with
        {
            Enrollment = new CoverageEnrollment(booked.Outcome!.EnrollmentId!.Value, today.AddDays(28), 0),
            Max = await RecordWorkingMaxAsync(house.Coach!, maya.ProfileId, training.Exercise.Id, 100m),
            Template = await PublishProgramAsync(house.Coach!, CX47aTwoDayWeek(training.Exercise.Id, training.Alternative.Id)),
        };
        var block = await AssignAsync(house.Coach!, maya.ProfileId, mayas, today);

        // The second session's place in its week moves from 1 to 2, as a week whose middle session was removed holds.
        await Phase6ExecuteAsync(
            """
            UPDATE training."Sessions" SET "Position" = 2
            WHERE "Position" = 1 AND "MesocycleWeekId" IN (SELECT "Id" FROM training."MesocycleWeeks" WHERE "MesocycleId" = @id)
            """,
            ("id", block.Id));
        Assert.AreEqual(1L, await N9c1CountAsync(
            """
            SELECT count(*) FROM training."Sessions"
            WHERE "Position" = 2 AND "MesocycleWeekId" IN (SELECT "Id" FROM training."MesocycleWeeks" WHERE "MesocycleId" = @id)
            """,
            block.Id));

        var standing = await CX14aStandingAsync(maya.Client);
        Assert.AreEqual((WeekStandingKind.Program, (int?)1, (int?)2), (standing.Kind, standing.Week, standing.Target));
        CollectionAssert.AreEqual(
            new[] { new ClientWeekPairView("A", today, false, false), new ClientWeekPairView("B", today.AddDays(2), false, false) },
            standing.Pairs.ToArray());
    }

    // ---------- 3. who reads it ----------

    [TestMethod]
    public async Task CX47aACoachsClientReadsNoStandingAnotherSpacesMemberIsRefusedAndATraineeWhoLeftAnswersAsBefore()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx47a-access");
        var house = setup.House;
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx47a-access-maya@example.test", "Maya", "Haddad", address: "198.51.100.181");
        await N9c1AskAndBookAsync(house.Space, maya);
        await N9c3AStartedAsync(maya.Client, setup.PlainListing.ListingId, setup.Plain.Id, Guid.NewGuid());
        Assert.AreEqual(WeekStandingKind.Program, (await CX14aStandingAsync(maya.Client)).Kind);

        // A coach's client with a program: the strip alone.
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx47a-access-zeina@example.test", "Zeina Aoun", "CX47a Access Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx47a-access-karim@example.test", true);
        await AssignAsync(coach, karimId, await CreateTrainingResourcesAsync(coach, karimId, 8, 1, today), today);
        var week = await T8WeekAsync(karim);
        Assert.AreEqual((true, (ClientWeekStandingView?)null), (week.IsAllowed, week.Standing));
        Assert.IsNull((await CX14aDayAsync(karim)).Week);

        // A member of another space sending the house's X-Tenant-Id is refused at the workspace.
        SetTenant(karim, house.TenantId);
        await AssertStatusAsync(await karim.GetAsync(CX14aWeekUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await karim.GetAsync(CX14aTodayUrl), HttpStatusCode.Forbidden);

        // A trainee who left is refused at the workspace, as before (ADR 0027).
        await N9a1LeaveAsync(maya.Client, "Training elsewhere for now");
        await AssertStatusAsync(await maya.Client.GetAsync(CX14aWeekUrl), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await maya.Client.GetAsync(CX14aTodayUrl), HttpStatusCode.Forbidden);
    }

    // ---------- helpers ----------

    /// <summary>Starts today's one session of <see cref="CX11a2Program"/>'s Day A, logs its first set and finishes it.</summary>
    private static async Task CX47aFinishTodaysDayAAsync(HttpClient client)
    {
        var (workout, day) = await A3StartTodayAsync(client);
        Assert.AreEqual("Day A", day.Name);
        var saved = await A3LogAsync(client, workout.Id, day.Exercises[0].Sets[0].PerformanceId!.Value, 8, 40m, null, workout.Version);
        await A3FinishAsync(client, workout.Id, saved.ExecutionVersion);
    }

    /// <summary>A one-week program of two sessions, two days apart, each one squat set worked out from the max at RPE 8.</summary>
    private static object CX47aTwoDayWeek(Guid exerciseId, Guid alternativeId) => new
    {
        name = "CX47a Two Days",
        description = "CX47a",
        weeks = new[]
        {
            new
            {
                label = "Week 1",
                isPublished = true,
                sessions = CX47aTwoDayOffsets.Select(offset => new
                {
                    name = offset == 0 ? "Squat day A" : "Squat day B",
                    dayOffset = offset,
                    coachNotes = (string?)null,
                    exercises = new[]
                    {
                        new
                        {
                            exerciseId,
                            position = 0,
                            isMainLift = false,
                            modificationPolicy = "CoachApprovedSwap",
                            coachNotes = (string?)null,
                            approvedAlternativeExerciseIds = new[] { alternativeId },
                            sets = new[]
                            {
                                new
                                {
                                    position = 0,
                                    setType = "Normal",
                                    repetitionsMinimum = 5,
                                    repetitionsMaximum = 5,
                                    loadStrategy = "RpeBasedEpley",
                                    directLoad = (decimal?)null,
                                    loadUnit = "Kilogram",
                                    percentageWorkingMax = (decimal?)null,
                                    targetRpe = 8m,
                                    targetRir = (decimal?)null,
                                    exertionDisplayPreference = "Rpe",
                                    restSeconds = 180,
                                    tempo = (string?)null,
                                    coachNotes = (string?)null,
                                    manualLoadOverride = (decimal?)null,
                                },
                            },
                        },
                    },
                }).ToArray(),
            },
        },
    };
}
