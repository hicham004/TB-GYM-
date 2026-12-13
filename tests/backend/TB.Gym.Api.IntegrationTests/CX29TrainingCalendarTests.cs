using System.Net;
using System.Text;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX29a (NOT-037, NOT-038, the lead's calls L408 to L412) through its routes: a current trainee of
/// the house whom Max does not coach reads the days their profile keeps as one weekly calendar file at the time the
/// address carries, in the house's zone, its first event on the first chosen day after the house's today; a time not
/// <c>HH:mm</c> is refused on <c>at</c>, a profile with no weekday is asked for its days, anyone else is refused as the
/// answers' routes refuse, and the read writes nothing. A trainee's finish says whether it is their first finished
/// workout, Max included; a coach's client's finish and the past workout's read say nothing. A plain link names its
/// workspace in the address (CX29b1), checked as the header is. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX29aUrl = "/api/client-profile/me/training-calendar";

    private const string CX29aZone = "Asia/Beirut";

    // ---------- 1. the file ----------

    [TestMethod]
    public async Task CX29aATraineeReadsTheirOwnChosenDaysAsOneWeeklyFileInTheHousesZone()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx29a-file");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29a-file-talia@example.test", "Talia", "Wexford", address: "198.51.100.211");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx29a-file-jad@example.test", "Jad", "Saliba", address: "198.51.100.212");
        DayOfWeek[] chosen = [DayOfWeek.Tuesday, DayOfWeek.Thursday, DayOfWeek.Saturday];
        await CX29aChooseAsync(talia.Client, chosen);
        await CX29aChooseAsync(jad.Client, DayOfWeek.Monday, DayOfWeek.Wednesday);

        // The file, as an attachment never kept by a cache, in UTF-8 with no byte order mark.
        var response = await talia.Client.GetAsync($"{CX29aUrl}?at=18:30");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        Assert.AreEqual(TrainingCalendarFile.ContentType, response.Content.Headers.ContentType?.ToString());
        Assert.AreEqual("attachment; filename=\"training.ics\"", response.Content.Headers.GetValues("Content-Disposition").Single());
        Assert.IsTrue(response.Headers.CacheControl?.NoStore, "Cache-Control: no-store.");
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.AreNotEqual((byte)0xEF, bytes[0], "No byte order mark.");
        var file = Encoding.UTF8.GetString(bytes);

        // Its first event is the first of Tuesday, Thursday and Saturday after the house's today, at 18:30 in Beirut; the
        // whole file is the rule's for Talia's profile, days and time, stamped now.
        var first = CX29aFirstAfter(today, chosen);
        StringAssert.Contains(file, $"DTSTART;TZID={CX29aZone}:{first:yyyyMMdd}T183000\r\n");
        StringAssert.Contains(file, "RRULE:FREQ=WEEKLY;BYDAY=TU,TH,SA\r\n");
        StringAssert.Contains(file, "SUMMARY:Training · TB Gym\r\n");
        StringAssert.Contains(file, "TRIGGER:-PT30M\r\n");
        StringAssert.Contains(file, $"BEGIN:VTIMEZONE\r\nTZID:{CX29aZone}\r\n");
        Assert.AreEqual(
            TrainingCalendarFile.Write(new TrainingCalendarInput(
                chosen, new TimeOnly(18, 30), first, CX29aZone, talia.ProfileId, RequiredTestClock.UtcNow)),
            file);

        // The time travels in the address and nowhere else: another time, another file, and nothing names a person.
        var early = await CX29aFileAsync(talia.Client, "06:00");
        StringAssert.Contains(early, $"DTSTART;TZID={CX29aZone}:{first:yyyyMMdd}T060000\r\n");
        Assert.AreNotEqual(CX29aUid(file), CX29aUid(early));
        Assert.IsFalse(file.Contains("Talia", StringComparison.OrdinalIgnoreCase) || file.Contains("Wexford", StringComparison.OrdinalIgnoreCase));
        Assert.IsFalse(file.Contains(talia.ProfileId.ToString(), StringComparison.OrdinalIgnoreCase), "The UID is a hash.");

        // Days changed on her answers change the next file.
        await CX29aChooseAsync(talia.Client, DayOfWeek.Monday, DayOfWeek.Friday);
        var changed = await CX29aFileAsync(talia.Client, "18:30");
        StringAssert.Contains(changed, "RRULE:FREQ=WEEKLY;BYDAY=MO,FR\r\n");
        StringAssert.Contains(
            changed,
            $"DTSTART;TZID={CX29aZone}:{CX29aFirstAfter(today, DayOfWeek.Monday, DayOfWeek.Friday):yyyyMMdd}T183000\r\n");
        Assert.AreNotEqual(CX29aUid(file), CX29aUid(changed));

        // Each reads their own days.
        var jads = await CX29aFileAsync(jad.Client, "18:30");
        StringAssert.Contains(jads, "RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\n");
        StringAssert.Contains(
            jads,
            $"DTSTART;TZID={CX29aZone}:{CX29aFirstAfter(today, DayOfWeek.Monday, DayOfWeek.Wednesday):yyyyMMdd}T183000\r\n");
    }

    [TestMethod]
    public async Task CX29aATimeThatIsNotHoursAndMinutesIsRefusedOnAtAndAProfileWithNoWeekdayIsAskedForItsDays()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx29a-refused");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29a-refused-talia@example.test", "Talia", "Wexford", address: "198.51.100.221");
        using var count = await N9a1TraineeAsync(house.TenantId, "cx29a-refused-rami@example.test", "Rami", "Nassar", address: "198.51.100.222");
        using var notSure = await N9a1TraineeAsync(house.TenantId, "cx29a-refused-hala@example.test", "Hala", "Saad", address: "198.51.100.223");
        using var none = await N9a1TraineeAsync(house.TenantId, "cx29a-refused-omar@example.test", "Omar", "Khalil", address: "198.51.100.224");
        await CX29aChooseAsync(talia.Client, DayOfWeek.Tuesday, DayOfWeek.Saturday);
        await CX13aChangedAsync(count.Client, CX13aBody((await CX13aSelfAsync(count.Client)).Version, daysPerWeek: 3));
        await CX13aChangedAsync(notSure.Client, CX13aBody((await CX13aSelfAsync(notSure.Client)).Version, notSure: true));

        // Missing, past the day's last minute, with a dot, in words and with one digit of hours: 400 on `at`, in its words.
        foreach (var query in new[] { string.Empty, "?at=", "?at=25:00", "?at=18.30", "?at=6pm", "?at=8:30", "?at=24:00" })
        {
            Assert.AreEqual(
                "Pick a time, such as 18:30.",
                await A7FieldErrorAsync(await talia.Client.GetAsync($"{CX29aUrl}{query}"), "at"),
                query);
        }

        // Days kept as a count, as "Not sure yet", or not at all name no weekday: 409, and the time is read first.
        foreach (var (who, caller) in new[] { ("a count", count.Client), ("not sure", notSure.Client), ("nothing", none.Client) })
        {
            Assert.AreEqual(
                ("training_days_needed", "Choose your training days on Me first."),
                await A7ConflictAsync(await caller.GetAsync($"{CX29aUrl}?at=18:30")),
                who);
            Assert.AreEqual(
                TrainingCalendarFile.TimeMessage,
                await A7FieldErrorAsync(await caller.GetAsync($"{CX29aUrl}?at=6pm"), "at"),
                $"{who}: a bad time first");
        }
    }

    [TestMethod]
    public async Task CX29aOnlyTheHousesOwnTraineeOffMaxReadsTheFileAndAReturningTraineeReadsTheirNewDays()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx29a-who");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29a-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.231");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx29a-who-maya@example.test", "Maya", "Rahman", address: "198.51.100.232");
        using var nour = await N9a1TraineeAsync(house.TenantId, "cx29a-who-nour@example.test", "Nour", "Fares", address: "198.51.100.233");
        await CX29aChooseAsync(talia.Client, DayOfWeek.Tuesday, DayOfWeek.Friday);
        await CX29aChooseAsync(maya.Client, DayOfWeek.Tuesday, DayOfWeek.Friday);
        await CX29aChooseAsync(nour.Client, DayOfWeek.Tuesday, DayOfWeek.Friday);
        await N9c5OnMaxAsync(space, maya);
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx29a-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx29a-who-zeina@example.test", "Zeina Aoun", "CX29a Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx29a-who-karim@example.test", true);

        async Task AssertAsync(HttpClient caller, HttpStatusCode status, string who) =>
            Assert.AreEqual(status, (await caller.GetAsync($"{CX29aUrl}?at=18:30")).StatusCode, who);

        await AssertAsync(talia.Client, HttpStatusCode.OK, "the trainee off Max");

        // A trainee Max coaches (whose coach plans their week), a client the house invited and a coach's client in their
        // own space: as if nothing were there, with no body.
        foreach (var (who, caller) in new[] { ("a trainee on Max", maya.Client), ("a client the house invited", rita), ("a coach's client", karim) })
        {
            var refused = await caller.GetAsync($"{CX29aUrl}?at=18:30");
            await AssertStatusAsync(refused, HttpStatusCode.NotFound);
            Assert.AreEqual(string.Empty, await refused.Content.ReadAsStringAsync(), who);
        }

        // Even a bad time reads 404 for them: who comes first.
        await AssertStatusAsync(await maya.Client.GetAsync($"{CX29aUrl}?at=6pm"), HttpStatusCode.NotFound);

        // The house's staff, and someone signed out.
        await AssertAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        await AssertAsync(stranger, HttpStatusCode.Unauthorized, "signed out");

        // The trainee naming the coach's space, and the coach's client naming the house: refused where they are nobody.
        SetTenant(talia.Client, outside);
        await AssertAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Released by the house: a former client, refused by the tenant check (403) before the route reads anything.
        await ReleaseAsync(house.Owner, nour.ProfileId, "Moved away");
        await AssertAsync(nour.Client, HttpStatusCode.Forbidden, "a released trainee");

        // Gone and back the next house week: the new profile keeps no days yet, then reads its own new ones.
        await N9a1LeaveAsync(talia.Client, "Training elsewhere for now");
        await AssertAsync(talia.Client, HttpStatusCode.Forbidden, "a trainee who left");
        var back = today.AddDays(7);
        N9b1FSetHouseDay(back);
        await AssertStatusAsync(
            await N9a1SignUpAsync(talia.Client, "cx29a-who-talia@example.test", "Talia", "Wexford"),
            HttpStatusCode.OK);
        Assert.AreNotEqual(talia.ProfileId, (await CX13aSelfAsync(talia.Client)).Id);
        Assert.AreEqual(
            (TrainingCalendarFile.DaysNeededCode, TrainingCalendarFile.DaysNeededMessage),
            await A7ConflictAsync(await talia.Client.GetAsync($"{CX29aUrl}?at=18:30")));
        await CX29aChooseAsync(talia.Client, DayOfWeek.Wednesday, DayOfWeek.Sunday);
        var file = await CX29aFileAsync(talia.Client, "07:30");
        StringAssert.Contains(file, "RRULE:FREQ=WEEKLY;BYDAY=WE,SU\r\n");
        StringAssert.Contains(
            file,
            $"DTSTART;TZID={CX29aZone}:{CX29aFirstAfter(back, DayOfWeek.Wednesday, DayOfWeek.Sunday):yyyyMMdd}T073000\r\n");
    }

    [TestMethod]
    public async Task CX29aReadingTheFileWritesNothing()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx29a-nothing");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29a-nothing-talia@example.test", "Talia", "Wexford", address: "198.51.100.241");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx29a-nothing-omar@example.test", "Omar", "Khalil", address: "198.51.100.242");
        await CX29aChooseAsync(talia.Client, DayOfWeek.Monday, DayOfWeek.Thursday);
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);

        // A file, a bad time, no days, someone signed out and staff: no row of any table changes.
        var rows = await CX22EveryRowAsync();
        await CX29aFileAsync(talia.Client, "18:30");
        await AssertStatusAsync(await talia.Client.GetAsync($"{CX29aUrl}?at=6pm"), HttpStatusCode.BadRequest);
        await AssertStatusAsync(await omar.Client.GetAsync($"{CX29aUrl}?at=18:30"), HttpStatusCode.Conflict);
        await AssertStatusAsync(await stranger.GetAsync($"{CX29aUrl}?at=18:30"), HttpStatusCode.Unauthorized);
        await AssertStatusAsync(await house.Owner.GetAsync($"{CX29aUrl}?at=18:30"), HttpStatusCode.Forbidden);
        Assert.AreEqual(rows, await CX22EveryRowAsync(), "The read wrote nothing.");
    }

    [TestMethod]
    public async Task CX29b1APlainLinkNamesItsWorkspaceInTheAddressAndIsCheckedAsTheHeaderIs()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx29b1-link");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29b1-link-talia@example.test", "Talia", "Wexford", address: "198.51.100.281");
        await CX29aChooseAsync(talia.Client, DayOfWeek.Tuesday, DayOfWeek.Saturday);
        var withHeader = await CX29aFileAsync(talia.Client, "18:30");
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx29b1-link-zeina@example.test", "Zeina Aoun", "CX29b1 Link Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx29b1-link-karim@example.test", true);
        var link = $"{TrainingCalendarFile.RoutePath}?at=18:30&{TrainingCalendarFile.LinkTenantField}=";

        // A link sends no header: the house named in its address reads the same file the header reads.
        talia.Client.DefaultRequestHeaders.Remove("X-Tenant-Id");
        var linked = await talia.Client.GetAsync($"{link}{house.TenantId}");
        await AssertStatusAsync(linked, HttpStatusCode.OK);
        Assert.AreEqual(TrainingCalendarFile.ContentType, linked.Content.Headers.ContentType?.ToString());
        Assert.AreEqual(withHeader, await linked.Content.ReadAsStringAsync());

        // No workspace, one that is no id, two of them, or a space she is nobody in: refused by the tenant check.
        foreach (var (what, address) in new[]
                 {
                     ("none", $"{TrainingCalendarFile.RoutePath}?at=18:30"),
                     ("not an id", $"{link}house"),
                     ("two", $"{link}{house.TenantId}&{TrainingCalendarFile.LinkTenantField}={house.TenantId}"),
                     ("another space", $"{link}{outside}"),
                 })
        {
            Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync(address)).StatusCode, what);
        }

        // The address stands in on the calendar file alone: her own profile read is refused without the header.
        Assert.AreEqual(
            HttpStatusCode.Forbidden,
            (await talia.Client.GetAsync($"/api/client-profile/me?{TrainingCalendarFile.LinkTenantField}={house.TenantId}")).StatusCode);

        // A header sent wins over the address.
        SetTenant(talia.Client, outside);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await talia.Client.GetAsync($"{link}{house.TenantId}")).StatusCode);

        // A coach's client naming the house in the address, and someone signed out.
        karim.DefaultRequestHeaders.Remove("X-Tenant-Id");
        Assert.AreEqual(HttpStatusCode.Forbidden, (await karim.GetAsync($"{link}{house.TenantId}")).StatusCode);
        using var stranger = CreateClient();
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync($"{link}{house.TenantId}")).StatusCode);
    }

    // ---------- 2. the first finish ----------

    [TestMethod]
    public async Task CX29aATraineesFirstFinishedWorkoutOfTheirOwnIsTheirFirstAndTheNextIsNot()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx29a-first");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx29a-first-talia@example.test", "Talia", "Wexford", address: "198.51.100.251");

        // A workout started and discarded is no finish.
        var discarded = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        await AssertStatusAsync(
            await T9aDiscardAsync(talia.Client, discarded.WorkoutExecutionId, discarded.Version), HttpStatusCode.NoContent);

        // The first finish: true, asked in one tagged command.
        var opened = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(talia.Client));
        RequiredTodayQueryCounter.Reset();
        var first = await N9b2AOkAsync<WorkoutExecutionView>(
            N9b2AFinishAsync(talia.Client, opened.WorkoutExecutionId, opened.Version));
        Assert.IsTrue(first.FinishSummary?.FirstWorkout);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.FinishFirstTag).Commands);

        // Sent again, the finish is refused as finished, changing nothing; the rule sets the workout itself aside, so the
        // answer it gave stands. The past workout's read carries nothing.
        await AssertStatusAsync(
            await N9b2AFinishAsync(talia.Client, opened.WorkoutExecutionId, opened.Version), HttpStatusCode.Conflict);
        await AssertStatusAsync(
            await N9b2AFinishAsync(talia.Client, opened.WorkoutExecutionId, first.Version), HttpStatusCode.Conflict);
        Assert.IsNull((await T9bReadAsync(talia.Client, opened.WorkoutExecutionId)).Summary?.FirstWorkout);

        // The second: false.
        N9b1FSetHouseDay(today.AddDays(1));
        var second = await CX29aFinishedOwnAsync(talia.Client);
        Assert.IsFalse(second.FinishSummary?.FirstWorkout);
        Assert.IsNull((await T9bReadAsync(talia.Client, second.Id)).Summary?.FirstWorkout);

        // Both removed, they leave the record (ADR 0042), so the next finish is a first again.
        foreach (var id in new[] { opened.WorkoutExecutionId, second.Id })
        {
            await AssertStatusAsync(
                await T9bRemoveAsync(talia.Client, id, (await T9bReadAsync(talia.Client, id)).Own!.Version),
                HttpStatusCode.NoContent);
        }

        Assert.IsTrue((await CX29aFinishedOwnAsync(talia.Client)).FinishSummary?.FirstWorkout);
    }

    [TestMethod]
    public async Task CX29aAFirstCoachsWorkoutOfTheStarterIsTheTraineesFirstAndTheSecondIsNot()
    {
        var today = N9b1FStartAtMidday();
        using var setup = await CX11a2HouseAsync("cx29a-starter");
        using var sara = await N9a1TraineeAsync(setup.House.TenantId, "cx29a-starter-sara@example.test", "Sara", "Haddad", address: "198.51.100.261");
        await CX11aFollowedAsync(sara.Client, setup.StarterListing.ListingId, setup.Starter.Id, today, Guid.NewGuid());
        var sessions = await CX11a2SessionsAsync(setup.Starter.Id);

        var dayA = await CX11a2DoneAsync(sara.Client, await CX11a2StartedAsync(sara.Client, sessions[0]));
        Assert.IsTrue(dayA.FinishSummary?.FirstWorkout);
        N9b1FSetHouseDay(today.AddDays(2));
        var dayB = await CX11a2DoneAsync(sara.Client, await CX11a2StartedAsync(sara.Client, sessions[1]));
        Assert.IsFalse(dayB.FinishSummary?.FirstWorkout);
    }

    [TestMethod]
    public async Task CX29aATraineeMaxCoachesHearsOfTheirFirstFinishAndACoachsClientHearsNothing()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx29a-max");
        using var mira = await N9a1TraineeAsync(space.House.TenantId, "cx29a-max-mira@example.test", "Mira", "Fares", address: "198.51.100.271");
        await N9c5OnMaxAsync(space, mira);

        // On Max: the first finish is a first (for the install moment), the second is not.
        Assert.IsTrue((await CX29aFinishedOwnAsync(mira.Client)).FinishSummary?.FirstWorkout);
        Assert.IsFalse((await CX29aFinishedOwnAsync(mira.Client)).FinishSummary?.FirstWorkout);

        // A coach's client in their own space: their first finish carries nothing, and nothing is asked.
        using var coach = CreateClient();
        using var karim = CreateClient();
        await RegisterCoachAsync(coach, "cx29a-max-zeina@example.test", "Zeina Aoun", "CX29a Max Gym");
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx29a-max-karim@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 8, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        var (workout, day) = await A3StartTodayAsync(karim);
        var saved = await A3LogAsync(
            karim, workout.Id, day.Exercises.Single().Sets.Single().PerformanceId!.Value, 5, 60m, null, workout.Version);
        RequiredTodayQueryCounter.Reset();
        var finished = await A3FinishAsync(karim, workout.Id, saved.ExecutionVersion);
        Assert.IsNotNull(finished.FinishSummary);
        Assert.IsNull(finished.FinishSummary.FirstWorkout);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(TrainingApplicationService.FinishFirstTag).Commands);
        Assert.IsNull((await T9bReadAsync(karim, workout.Id)).Summary?.FirstWorkout);
    }

    // ---------- helpers ----------

    /// <summary>The trainee's chosen weekdays, sent on their answers.</summary>
    private static async Task CX29aChooseAsync(HttpClient trainee, params DayOfWeek[] days) =>
        await CX13aChangedAsync(
            trainee,
            CX13aBody((await CX13aSelfAsync(trainee)).Version, days: [.. days.Select(day => day.ToString())]));

    /// <summary>The file at <paramref name="at"/>, answered 200.</summary>
    private static async Task<string> CX29aFileAsync(HttpClient trainee, string at)
    {
        var response = await trainee.GetAsync($"{CX29aUrl}?at={at}");
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await response.Content.ReadAsStringAsync();
    }

    /// <summary>The first of <paramref name="days"/> after <paramref name="today"/>, counted here day by day.</summary>
    private static DateOnly CX29aFirstAfter(DateOnly today, params DayOfWeek[] days) =>
        Enumerable.Range(1, 7).Select(today.AddDays).First(day => days.Contains(day.DayOfWeek));

    private static string CX29aUid(string file) =>
        file.Split("\r\n").Single(line => line.StartsWith("UID:", StringComparison.Ordinal));

    /// <summary>A workout of one's own started and finished empty, as the finish answers it.</summary>
    private static async Task<WorkoutExecutionView> CX29aFinishedOwnAsync(HttpClient trainee)
    {
        var opened = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(trainee));
        return await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(trainee, opened.WorkoutExecutionId, opened.Version));
    }
}
