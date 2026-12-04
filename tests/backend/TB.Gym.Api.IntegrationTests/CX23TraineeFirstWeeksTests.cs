using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX23a, the house's first weeks (CLI-030, trainee first weeks v1): for the house's Owner alone,
/// each of the last twelve house weeks' joiners, counted as the House page counts the week's places, and what they did in
/// their first 28 house days, counts only, none for a week of one to four. The house keeps Beirut's time here and its
/// weeks start on Sunday, so neither UTC nor Monday would give the right days.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX23Url = "/api/coach-month/first-weeks";

    // The read's commands, sign-in and tenant checks included, measured with CX23TheReadsArePinnedByTheirTags's own
    // trainees: the calendar and the twelve weeks' places always, and the three reads of what the joiners did only once
    // a week has five, one each whatever their number.
    private const int CX23NobodyCountedPin = 6;
    private const int CX23WeekCountedPin = 9;

    private static readonly string[] CX23Names =
    [
        "Rami", "Lina", "Karim", "Maya", "Omar", "Nadia", "Fadi", "Rana", "Ziad", "Hiba",
        "Samir", "Yara", "Tarek", "Dina", "Walid", "Sara", "Jad", "Mira", "Elie", "Joelle",
    ];

    private const string CX23LastName = "Tannous";

    private static readonly string[] CX23SmallWeekFields = ["startsOn", "endsOnExclusive", "joined", "fewerThanFive"];

    private static readonly string[] CX23Tags =
    [
        TraineeCohortReader.CalendarTag,
        TraineeCohortReader.PlacesTag,
        TraineeCohortReader.WorkoutsTag,
        TraineeCohortReader.AsksTag,
        TraineeCohortReader.PaymentsTag,
    ];

    private int cx23People;

    // ---------- 1. the weeks and what is sent ----------

    [TestMethod]
    public async Task CX23AWeekOfFiveSendsItsCountsAndAWeekOfFourNothingMoreNamingNobody()
    {
        // Friday 8 January 2027 in Beirut. Week A runs Sunday the 10th to the 16th, week B from Sunday the 17th.
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("counts");
        var weekA = new DateOnly(2027, 1, 10);
        var weekB = new DateOnly(2027, 1, 17);

        N9b1FSetHouseDay(weekA);
        var joinedA = await CX23JoinManyAsync(space, 0, 5);
        await CX23TrainAsync(joinedA[0].Client);
        N9b1FSetHouseDay(weekA.AddDays(1));
        await CX23TrainAsync(joinedA[0].Client);
        N9b1FSetHouseDay(weekA.AddDays(6));
        await CX23TrainAsync(joinedA[1].Client);

        N9b1FSetHouseDay(weekB.AddDays(1));
        var joinedB = await CX23JoinManyAsync(space, 5, 4);

        N9b1FSetHouseDay(weekB.AddDays(3));
        var logged = RequiredEveryLogLine.Text.Length;
        var response = await space.House.Owner.GetAsync(CX23Url);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var raw = await response.Content.ReadAsStringAsync();
        var read = await ReadSlicePayloadAsync<TraineeFirstWeeksView>(response);

        Assert.AreEqual(("TraineeCohorts", 1, weekB.AddDays(3)), (read.Rule, read.Version, read.Today));
        Assert.HasCount(12, read.Weeks);
        for (var index = 0; index < 12; index++)
        {
            var week = read.Weeks[index];
            Assert.AreEqual((weekB.AddDays(-7 * index), weekB.AddDays(-7 * index + 7)), (week.StartsOn, week.EndsOnExclusive), "Newest first.");
        }

        var a = CX23Week(read, weekA);
        Assert.AreEqual(((int?)5, false), (a.Joined, a.FewerThanFive));
        Assert.AreEqual("2~ 1~ 0~ 0~ 0~ 0~", CX23Counts(a), "Week one: the first two; two days: the first alone; all still running.");

        var b = CX23Week(read, weekB);
        Assert.AreEqual(((int?)null, true, "- - - - - -"), (b.Joined, b.FewerThanFive, CX23Counts(b)), "Four send neither a number nor a count.");
        foreach (var quiet in read.Weeks.Where(week => week.StartsOn < weekA))
        {
            Assert.AreEqual(((int?)0, false, "- - - - - -"), (quiet.Joined, quiet.FewerThanFive, CX23Counts(quiet)), $"Nobody joined {quiet.StartsOn}.");
        }

        // In the JSON a count left out is not there at all, and a small week's number is null.
        using var document = JsonDocument.Parse(raw);
        var weeks = document.RootElement.GetProperty("weeks");
        var small = weeks[0];
        Assert.AreEqual(JsonValueKind.Null, small.GetProperty("joined").ValueKind);
        Assert.IsTrue(small.GetProperty("fewerThanFive").GetBoolean());
        CollectionAssert.AreEquivalent(
            CX23SmallWeekFields,
            small.EnumerateObject().Select(property => property.Name).ToArray(),
            "A week of four carries no count.");
        Assert.AreEqual(4, weeks[2].EnumerateObject().Count(), "A week of none carries no count either.");
        Assert.AreEqual(
            """{"count":2,"soFar":true}""",
            weeks[1].GetProperty("trainedWeekOne").GetRawText());

        // Counts only: no name, email or id in the answer, and the read logs none.
        var logs = RequiredEveryLogLine.Text[logged..];
        foreach (var person in joinedA.Concat(joinedB))
        {
            foreach (var what in new[] { person.ProfileId.ToString(), person.UserId.ToString() })
            {
                Assert.IsFalse(raw.Contains(what, StringComparison.OrdinalIgnoreCase), "The answer names nobody.");
                Assert.IsFalse(logs.Contains(what, StringComparison.OrdinalIgnoreCase), "The read logs nobody.");
            }
        }

        foreach (var word in CX23Names.Take(9).Append(CX23LastName).Append("@"))
        {
            Assert.IsFalse(raw.Contains(word, StringComparison.OrdinalIgnoreCase), $"The answer holds {word}.");
            Assert.IsFalse(logs.Contains(word, StringComparison.OrdinalIgnoreCase), $"The read logs {word}.");
        }

        Assert.IsFalse(Regex.IsMatch(raw, "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-"), "No id of any kind.");
        CX23Dispose(joinedA.Concat(joinedB));
    }

    [TestMethod]
    public async Task CX23PlacesAtAWeeksLastMinuteAndItsFirstFallInTheirOwnWeeksAcrossTheMarchClockChange()
    {
        // Beirut moves its clocks forward at midnight on Sunday 28 March 2027: Saturday's 23:59 is one minute before
        // Sunday's first instant, 01:00. The house's weeks start on Sunday, so that minute is a week's boundary.
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut");
        var weekX = new DateOnly(2027, 3, 21);
        var weekY = new DateOnly(2027, 3, 28);
        var weekZ = new DateOnly(2027, 4, 4);
        var lastMinuteOfX = new DateTimeOffset(2027, 3, 27, 23, 59, 0, TimeSpan.FromHours(2)).ToUniversalTime();
        var firstInstantOfY = TraineeSignUpRule.StartOfDayUtc(weekY, zone);
        Assert.AreEqual(TimeSpan.FromMinutes(1), firstInstantOfY - lastMinuteOfX, "Sunday 28 March 2027 has no midnight in Beirut.");
        var lastMinuteOfY = new DateTimeOffset(2027, 4, 3, 23, 59, 0, TimeSpan.FromHours(3)).ToUniversalTime();
        var midnightOfZ = TraineeSignUpRule.StartOfDayUtc(weekZ, zone);
        Assert.AreEqual(new DateTimeOffset(2027, 4, 4, 0, 0, 0, TimeSpan.FromHours(3)), midnightOfZ, "Sunday 4 April has its midnight.");

        N9b1FSetHouseDay(weekX.AddDays(-1));
        using var space = await CX23HouseAsync("edges");

        N9b1FSetHouseDay(weekX.AddDays(3));
        var people = await CX23JoinManyAsync(space, 0, 4);
        RequiredTestClock.Set(lastMinuteOfX.AddMinutes(-1));
        var lastOfX = await CX23JoinAsync(space, 4, lastMinuteOfX);
        var firstOfY = await CX23JoinAsync(space, 5, firstInstantOfY);

        N9b1FSetHouseDay(weekY.AddDays(1));
        people.AddRange(await CX23JoinManyAsync(space, 6, 4));

        // Saturday 3 April is day 8 of whoever joined at Saturday's last minute, and day 7 of whoever joined a minute on.
        N9b1FSetHouseDay(weekY.AddDays(6));
        await CX23TrainAsync(lastOfX.Client);
        await CX23TrainAsync(firstOfY.Client);

        RequiredTestClock.Set(lastMinuteOfY.AddMinutes(-1));
        var lastOfY = await CX23JoinAsync(space, 10, lastMinuteOfY);
        var firstOfZ = await CX23JoinAsync(space, 11, midnightOfZ);

        N9b1FSetHouseDay(weekZ);
        var read = await CX23ReadAsync(space.House.Owner);

        var x = CX23Week(read, weekX);
        var y = CX23Week(read, weekY);
        var z = CX23Week(read, weekZ);
        Assert.AreEqual((int?)5, x.Joined, "Four in the week and one at its last minute.");
        Assert.AreEqual((int?)6, y.Joined, "One at its first instant, four more and one at its last minute.");
        Assert.AreEqual(((int?)null, true), (z.Joined, z.FewerThanFive), "The one at Sunday's midnight is the next week's.");
        Assert.AreEqual("0 0 1~ 0~ 0~ 0~", CX23Counts(x), "Saturday's last minute made Saturday day 1: Saturday 3 April is day 8. Week one is over.");
        Assert.AreEqual("1~ 0~ 0~ 0~ 0~ 0~", CX23Counts(y), "Sunday's first instant made Sunday day 1: Saturday 3 April is day 7.");
        CX23Dispose([.. people, lastOfX, firstOfY, lastOfY, firstOfZ]);
    }

    // ---------- 2. what counts ----------

    [TestMethod]
    public async Task CX23AWorkoutCountsOnItsOwnDayOnceFinishedAndNeverWhenDiscardedOrRemoved()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("workouts");
        var week = new DateOnly(2027, 1, 10);
        var dayOne = week.AddDays(1);

        N9b1FSetHouseDay(dayOne);
        var people = await CX23JoinManyAsync(space, 0, 5);
        var (twiceOnDaySeven, onDayEight, onDaysOneAndFive, leftOpen, discardedAndRemoved) =
            (people[0].Client, people[1].Client, people[2].Client, people[3].Client, people[4].Client);

        await CX23TrainAsync(onDaysOneAndFive);
        N9b1FSetHouseDay(dayOne.AddDays(1));
        var open = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(leftOpen));
        N9b1FSetHouseDay(dayOne.AddDays(2));
        var mistake = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(discardedAndRemoved));
        await AssertStatusAsync(await T9aDiscardAsync(discardedAndRemoved, mistake.WorkoutExecutionId, mistake.Version), HttpStatusCode.NoContent);
        N9b1FSetHouseDay(dayOne.AddDays(3));
        var removed = await CX23TrainAsync(discardedAndRemoved);
        await AssertStatusAsync(await T9bRemoveAsync(discardedAndRemoved, removed.Id, removed.Version), HttpStatusCode.NoContent);
        N9b1FSetHouseDay(dayOne.AddDays(4));
        await CX23TrainAsync(onDaysOneAndFive);
        N9b1FSetHouseDay(dayOne.AddDays(6));
        await CX23TrainAsync(twiceOnDaySeven);
        await CX23TrainAsync(twiceOnDaySeven);
        N9b1FSetHouseDay(dayOne.AddDays(7));
        await CX23TrainAsync(onDayEight);

        N9b1FSetHouseDay(dayOne.AddDays(8));
        Assert.AreEqual(
            "2~ 1~ 1~ 0~ 0~ 0~",
            CX23Counts(CX23Week(await CX23ReadAsync(space.House.Owner), week)),
            "Week one: day 7 twice and days 1 and 5; two days: days 1 and 5 alone; week two: day 8. Open, discarded and removed: nothing.");

        // The workout left open since day 2 is finished on day 9: it counts on the day it was done.
        await AssertStatusAsync(await N9b2AFinishAsync(leftOpen, open.WorkoutExecutionId, open.Version), HttpStatusCode.OK);
        Assert.AreEqual("3~ 1~ 1~ 0~ 0~ 0~", CX23Counts(CX23Week(await CX23ReadAsync(space.House.Owner), week)));
        CX23Dispose(people);
    }

    [TestMethod]
    public async Task CX23AnAskAndAPaymentOnDayTwentyEightCountAndOnDayTwentyNineDoNot()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("money");
        var week = new DateOnly(2027, 1, 10);

        N9b1FSetHouseDay(week);
        var people = await CX23JoinManyAsync(space, 0, 5);
        var (onDay28, onDay29, askedOn27PaidOn29) = (people[0], people[1], people[2]);

        N9b1FSetHouseDay(week.AddDays(26));
        var earlyAsk = await N9c1AskedAsync(askedOn27PaidOn29.Client, space.OfferId);
        N9b1FSetHouseDay(week.AddDays(27));
        await N9c1AskAndBookAsync(space, onDay28);
        // Day 29 at half past midnight in Beirut is still day 28 in UTC: a payment's day is the house's.
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut");
        var justAfterDay29Starts = TraineeSignUpRule.StartOfDayUtc(week.AddDays(28), zone).AddMinutes(30);
        Assert.AreEqual(week.AddDays(27), DateOnly.FromDateTime(justAfterDay29Starts.UtcDateTime), "Still day 28 in UTC.");
        RequiredTestClock.Set(justAfterDay29Starts);
        await N9c1AskAndBookAsync(space, onDay29);
        await N9c1BookedAsync(space.House.Owner, askedOn27PaidOn29.ProfileId, earlyAsk.Id, Guid.NewGuid());

        Assert.AreEqual(
            "0 0 0 0~ 2~ 1~",
            CX23Counts(CX23Week(await CX23ReadAsync(space.House.Owner), week)),
            "Asked: days 27 and 28; paid: day 28 alone, the money of day 29 being after the four weeks, though UTC calls it day 28.");
        CX23Dispose(people);
    }

    [TestMethod]
    public async Task CX23ATraineeWhoCameBackCountsInBothWeeksAndOneReleasedOrClosedStaysInTheirs()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("stays");
        var weekA = new DateOnly(2027, 1, 10);
        var weekB = new DateOnly(2027, 1, 17);

        N9b1FSetHouseDay(weekA);
        var firstWeek = await CX23JoinManyAsync(space, 0, 5);
        var (cameBack, released, closed) = (firstWeek[0], firstWeek[1], firstWeek[2]);
        foreach (var person in new[] { cameBack, released, closed })
        {
            await CX23TrainAsync(person.Client);
        }

        N9b1FSetHouseDay(weekA.AddDays(1));
        await ReleaseAsync(space.House.Owner, released.ProfileId, "Moving away");
        await AssertStatusAsync(await N9eCloseAsync(closed.Client, Password), HttpStatusCode.NoContent);
        await N9a1LeaveAsync(cameBack.Client, "Trying it alone");

        // The next house week, the one who left signs up again, signed in, and trains on their new record that day.
        N9b1FSetHouseDay(weekB);
        var cameBackEmail = CX23Email(0);
        var again = await N9a1SignUpAsync(cameBack.Client, cameBackEmail, CX23Names[0], CX23LastName);
        await AssertStatusAsync(again, HttpStatusCode.OK);
        Assert.IsTrue((await RequiredJsonAsync<N9a1Answer>(again)).Joined);
        var newRecord = await RequiredJsonAsync<N9a1Self>(await cameBack.Client.GetAsync("/api/client-profile/me"));
        Assert.AreNotEqual(cameBack.ProfileId, newRecord.Id);
        await CX23TrainAsync(cameBack.Client);
        var secondWeek = await CX23JoinManyAsync(space, 5, 4);

        N9b1FSetHouseDay(weekB.AddDays(2));
        var read = await CX23ReadAsync(space.House.Owner);
        var a = CX23Week(read, weekA);
        var b = CX23Week(read, weekB);
        Assert.AreEqual((int?)5, a.Joined, "Whoever came back, was released or closed their account stays in their week.");
        Assert.AreEqual(
            "3~ 0~ 0~ 0~ 0~ 0~",
            CX23Counts(a),
            "All three trained on day 1; the workout on the new record, day 8 of the first, is not the old record's.");
        Assert.AreEqual(((int?)5, "1~ 0~ 0~ 0~ 0~ 0~"), (b.Joined, CX23Counts(b)), "Back, they count again in their new week.");
        CX23Dispose(firstWeek.Concat(secondWeek));
    }

    [TestMethod]
    public async Task CX23AMeasureIsSoFarUntilItsWindowClosedForTheWeeksLastDayAndFinalTheDayAfter()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("so-far");
        var week = new DateOnly(2027, 1, 10);
        var dayOne = week.AddDays(1);

        N9b1FSetHouseDay(dayOne);
        var people = await CX23JoinManyAsync(space, 0, 5);
        var steady = people[0].Client;
        await CX23TrainAsync(steady);
        N9b1FSetHouseDay(dayOne.AddDays(7));
        await CX23TrainAsync(steady);

        await CX23AssertOnAsync(space, week, week.AddDays(12), "1~ 0~ 1~ 0~ 0~ 0~", "Whoever joins on the week's last day still has day 7.");
        await CX23AssertOnAsync(space, week, week.AddDays(13), "1 0 1~ 0~ 0~ 0~", "Week one is over for everyone.");
        N9b1FSetHouseDay(dayOne.AddDays(14));
        await CX23TrainAsync(steady);
        await CX23AssertOnAsync(space, week, week.AddDays(19), "1 0 1~ 0~ 0~ 0~", "Week two still has a day.");
        await CX23AssertOnAsync(space, week, week.AddDays(20), "1 0 1 0~ 0~ 0~", "Week two is over.");
        N9b1FSetHouseDay(dayOne.AddDays(21));
        await CX23TrainAsync(steady);
        await CX23AssertOnAsync(space, week, week.AddDays(33), "1 0 1 1~ 0~ 0~", "Day 28 of the week's last day.");
        await CX23AssertOnAsync(space, week, week.AddDays(34), "1 0 1 1 0 0", "Every window closed.");
        CX23Dispose(people);
    }

    // ---------- 3. who reads it, and what it costs ----------

    [TestMethod]
    public async Task CX23OnlyTheHousesOwnerReadsItAndAnotherSpaceHasNone()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 13));
        using var space = await CX23HouseAsync("who", withCoach: true);
        using var trainee = await CX23JoinAsync(space, 0);

        var empty = await CX23ReadAsync(space.House.Owner);
        Assert.HasCount(12, empty.Weeks);
        Assert.AreEqual(((int?)null, true), (empty.Weeks[0].Joined, empty.Weeks[0].FewerThanFive), "One joined this week.");
        Assert.IsTrue(empty.Weeks.Skip(1).All(week => week.Joined == 0 && CX23Counts(week) == "- - - - - -"));

        await AssertStatusAsync(await space.House.Coach!.GetAsync(CX23Url), HttpStatusCode.Forbidden);
        await AssertStatusAsync(await trainee.Client.GetAsync(CX23Url), HttpStatusCode.Forbidden);
        using var anonymous = CreateClient();
        await AssertStatusAsync(await anonymous.GetAsync(CX23Url), HttpStatusCode.Unauthorized);

        // The Owner of a coach's own space: no membership of the house, and no first weeks in their own.
        using var coachOwner = CreateClient();
        var ownSpace = await RegisterCoachAsync(coachOwner, "cx23-coach-owner@example.test", "Rita Nasr", "CX23 Rita Coaching");
        SetTenant(coachOwner, space.House.TenantId);
        await AssertStatusAsync(await coachOwner.GetAsync(CX23Url), HttpStatusCode.Forbidden);
        SetTenant(coachOwner, ownSpace);
        var none = await coachOwner.GetAsync(CX23Url);
        await AssertStatusAsync(none, HttpStatusCode.NotFound);
        Assert.AreEqual(string.Empty, await none.Content.ReadAsStringAsync(), "A coach's space says nothing more.");
    }

    [TestMethod]
    public async Task CX23TheReadsArePinnedByTheirTagsWhateverTheNumberOfTrainees()
    {
        N9b1FSetHouseDay(new DateOnly(2027, 1, 8));
        using var space = await CX23HouseAsync("pins");
        var week = new DateOnly(2027, 1, 10);
        Assert.AreEqual((CX23NobodyCountedPin, "1 1 0 0 0"), await CX23MeasureAsync(space.House.Owner, "nobody"));

        N9b1FSetHouseDay(week.AddDays(1));
        var people = await CX23JoinManyAsync(space, 0, 4);
        Assert.AreEqual((CX23NobodyCountedPin, "1 1 0 0 0"), await CX23MeasureAsync(space.House.Owner, "four"), "Four read nothing more.");

        people.Add(await CX23JoinAsync(space, 4));
        await CX23TrainAsync(people[0].Client);
        await N9c1AskAndBookAsync(space, people[1]);
        Assert.AreEqual((CX23WeekCountedPin, "1 1 1 1 1"), await CX23MeasureAsync(space.House.Owner, "five"));

        // Three times the trainees, each training, two more asking and paying: not one command more.
        people.AddRange(await CX23JoinManyAsync(space, 5, 10));
        foreach (var person in people.Skip(5))
        {
            await CX23TrainAsync(person.Client);
        }

        await N9c1AskAndBookAsync(space, people[5]);
        await N9c1AskAndBookAsync(space, people[6]);
        Assert.AreEqual((CX23WeekCountedPin, "1 1 1 1 1"), await CX23MeasureAsync(space.House.Owner, "fifteen"));
        Assert.AreEqual(
            "11~ 0~ 0~ 0~ 3~ 3~",
            CX23Counts(CX23Week(await CX23ReadAsync(space.House.Owner), week)));
        CX23Dispose(people);
    }

    // ---------- helpers ----------

    /// <summary>The house as N9c1 opens it, a Pro plan on sale, its weeks starting on Sunday.</summary>
    private async Task<N9c1Space> CX23HouseAsync(string tag, bool withCoach = false)
    {
        var space = await N9c1OpenAsync($"cx23-{tag}", withCoach);
        var owner = space.House.Owner;
        var workspace = await RequiredJsonAsync<N9a1Workspace>(await owner.GetAsync("/api/workspace"));
        await RefreshCsrfAsync(owner);
        await AssertStatusAsync(
            await owner.PutAsJsonAsync("/api/workspace", new
            {
                name = workspace.Name,
                timeZoneId = workspace.TimeZoneId,
                defaultCulture = workspace.DefaultCulture,
                defaultCurrencyCode = workspace.DefaultCurrencyCode,
                weekStartsOn = "Sunday",
                version = workspace.Version,
            }),
            HttpStatusCode.OK);
        return space;
    }

    private static string CX23Email(int person) => $"cx23-{CX23Names[person].ToLowerInvariant()}@example.test";

    /// <summary>
    /// A person of <see cref="CX23Names"/> signs up from an address of their own and confirms: the place is given at
    /// <paramref name="placeAtUtc"/> when one is named, else at the clock's instant five seconds on.
    /// </summary>
    private async Task<N9a1Trainee> CX23JoinAsync(N9c1Space space, int person, DateTimeOffset? placeAtUtc = null)
    {
        var email = CX23Email(person);
        var client = CreateClient();
        var address = cx23People++;
        client.DefaultRequestHeaders.Add("X-Test-Remote-Ip", $"10.23.{address / 200}.{address % 200 + 1}");
        var answer = await N9a1AnswerAsync(
            await N9a1SignUpAsync(client, email, CX23Names[person], CX23LastName),
            HttpStatusCode.Accepted);
        if (placeAtUtc is { } placeAt)
        {
            Assert.IsTrue(placeAt >= RequiredTestClock.UtcNow, "The clock only moves on.");
            RequiredTestClock.Set(placeAt);
        }

        await AssertStatusAsync(await N9a1ConfirmAsync(client, answer.DevelopmentConfirmationUrl!), HttpStatusCode.NoContent);
        await N9a1SignInAsync(client, email);
        SetTenant(client, space.House.TenantId);
        var self = await RequiredJsonAsync<N9a1Self>(await client.GetAsync("/api/client-profile/me"));
        Assert.IsTrue(self.SelfDirected);
        return new N9a1Trainee(client, self.Id, await N9a1UserIdAsync(client));
    }

    private async Task<List<N9a1Trainee>> CX23JoinManyAsync(N9c1Space space, int first, int count)
    {
        var people = new List<N9a1Trainee>();
        for (var person = first; person < first + count; person++)
        {
            people.Add(await CX23JoinAsync(space, person));
        }

        return people;
    }

    /// <summary>An empty workout of one's own, started and finished at the clock's instant.</summary>
    private static async Task<WorkoutExecutionView> CX23TrainAsync(HttpClient trainee)
    {
        var workout = await N9b2AOkAsync<OwnWorkoutView>(N9b2AStartAsync(trainee));
        return await N9b2AOkAsync<WorkoutExecutionView>(N9b2AFinishAsync(trainee, workout.WorkoutExecutionId, workout.Version));
    }

    private static Task<TraineeFirstWeeksView> CX23ReadAsync(HttpClient owner) =>
        ReadSliceAsync<TraineeFirstWeeksView>(owner, CX23Url);

    private static TraineeFirstWeekView CX23Week(TraineeFirstWeeksView read, DateOnly startsOn) =>
        read.Weeks.Single(week => week.StartsOn == startsOn);

    /// <summary>The six counts in order, "~" on one so far and "-" for one not sent.</summary>
    private static string CX23Counts(TraineeFirstWeekView week) =>
        string.Join(' ', new[]
        {
            week.TrainedWeekOne, week.TwoDaysWeekOne, week.TrainedWeekTwo, week.EveryWeekOfFour, week.Asked, week.Paid,
        }.Select(count => count is null ? "-" : count.SoFar ? $"{count.Count}~" : $"{count.Count}"));

    private async Task CX23AssertOnAsync(N9c1Space space, DateOnly week, DateOnly day, string expected, string because)
    {
        N9b1FSetHouseDay(day);
        Assert.AreEqual(expected, CX23Counts(CX23Week(await CX23ReadAsync(space.House.Owner), week)), because);
    }

    /// <summary>Reads the weeks once and returns every command it took, and how many carry each of the five tags.</summary>
    private async Task<(int Commands, string ByTag)> CX23MeasureAsync(HttpClient owner, string label)
    {
        RequiredTodayQueryCounter.Reset();
        await AssertStatusAsync(await owner.GetAsync(CX23Url), HttpStatusCode.OK);
        var commands = RequiredTodayQueryCounter.Count;
        var byTag = string.Join(' ', CX23Tags.Select(tag => RequiredTodayQueryCounter.ReadsTagged(tag).Commands));
        Console.WriteLine($"MEASURE CX23 {label}: {commands} SQL commands, by tag {byTag}.");
        return (commands, byTag);
    }

    private static void CX23Dispose(IEnumerable<N9a1Trainee> people)
    {
        foreach (var person in people)
        {
            person.Dispose();
        }
    }
}
