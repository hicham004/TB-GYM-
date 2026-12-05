using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX13a1, a trainee's answers on the server (CLI-032), against PostgreSQL: a self-directed
/// trainee of the house off Max changes their five answers and taps "I want one" under the rules, each refusal changing
/// nothing; the place is taken only once a start-here program at home is offered; a followed starter stays untouched;
/// only the house's own trainee off Max reaches the two routes; their named coach reads the answers and no other staff
/// do; and the database refuses what the rules refuse, whoever writes. No answer reaches a log line. CX13a2, the first
/// run: who it is due for, its read, the reveal's preview with StarterWeek's dates, and its end keeping the answers, the
/// end and the starter's follow together under a key, or nothing; the own profile asks one tagged query more only while
/// the run may be due. Every name and address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX13aAnswersUrl = "/api/client-profile/me/answers";

    private const string CX13aHomeUrl = "/api/client-profile/me/home-program";

    private const string CX13aSelfUrl = "/api/client-profile/me";

    private const string CX13aGymStarter = "CX13a Gym Starter";

    private const string CX13aHomeStarter = "CX13a Home Starter";

    private const string CX13aRunUrl = "/api/client-profile/me/first-run";

    private const string CX13aPreviewUrl = "/api/client-profile/me/first-run/preview";

    private const string CX13aPaidName = "CX13a Barbell Base";

    private const string CX13aConcurrencyMessage = "The client profile was changed by another request.";

    /// <summary>A fingerprint of the form the first run keeps: lower-case hex SHA-256.</summary>
    private const string CX13aFingerprint = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

    /// <summary>Every answer empty and the mark off, as a trainee who has answered nothing reads them.</summary>
    private static readonly (string? Experience, string? Place, string Days, int? DaysPerWeek, bool NotSure, string? Goal) CX13aNothing =
        (null, null, string.Empty, null, false, null);

    // ---------- 1. the answers, changed under the rules ----------

    [TestMethod]
    public async Task CX13aATraineeChangesTheirAnswersUnderTheRulesAndARefusedChangeChangesNothing()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9c3AOpenAsync("cx13a-change", withCoach: true);
        var gym = await PublishProgramAsync(house.Owner, N9c3ADirectProgram(CX13aGymStarter, 1, house.RowId));
        var gymListing = await CX19aOfferedAsync(house.Owner, gym.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-change-talia@example.test", "Talia", "Wexford", address: "198.51.100.131");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx13a-change-jad@example.test", "Jad", "Saliba", address: "198.51.100.132");
        var follow = await CX11aFollowedAsync(talia.Client, gymListing.ListingId, gym.Id, today, Guid.NewGuid());
        var taliaBefore = await CX13aHistoryAsync(talia.ProfileId);
        var jadBefore = await CX13aHistoryAsync(jad.ProfileId);

        // Nothing answered yet: every answer empty on the trainee's own read.
        var self = await CX13aSelfAsync(talia.Client);
        Assert.AreEqual(CX13aNothing, CX13aShape(self.Answers));

        // The experience, the goal and the days, Thursday sent before Monday: kept Monday first, with their count.
        self = await CX13aChangedAsync(
            talia.Client,
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Thursday", "Monday"], goal: "BuildMuscle"));
        var kept = ((string?)"UnderAYear", (string?)null, "Monday,Thursday", (int?)2, false, (string?)"BuildMuscle");
        Assert.AreEqual(kept, CX13aShape(self.Answers));
        Assert.AreEqual(kept, CX13aShape((await CX13aSelfAsync(talia.Client)).Answers));

        // A stale version changes nothing, even for answers that would be kept.
        Assert.AreEqual(
            ("concurrency_conflict", "The client profile was changed by another request."),
            await A7ConflictAsync(await CX13aChangeAsync(
                talia.Client,
                CX13aBody(self.Version - 1, experience: "OneToThreeYears", days: ["Monday", "Thursday"], goal: "BuildMuscle"))));

        // Each refusal answers 400 on its own field in words that repeat no answer.
        async Task RefusedAsync(object body, string field, string words, string what) =>
            Assert.AreEqual(words, await A7FieldErrorAsync(await CX13aChangeAsync(talia.Client, body), field), what);

        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Friday"], goal: "BuildMuscle"),
            "days", TraineeAnswersRule.TwoDaysMessage, "one day");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Friday", "Friday"], goal: "BuildMuscle"),
            "days", TraineeAnswersRule.TwoDaysMessage, "one day sent twice");
        await RefusedAsync(
            CX13aBody(self.Version, days: ["Monday", "Thursday"], goal: "BuildMuscle"),
            "experience", TraineeAnswersRule.KeptMessage, "a kept experience emptied");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Monday", "Thursday"]),
            "goal", TraineeAnswersRule.KeptMessage, "a kept goal emptied");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", goal: "BuildMuscle"),
            "days", TraineeAnswersRule.KeptMessage, "the days emptied: none of the three sent");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", days: [], goal: "BuildMuscle"),
            "days", TraineeAnswersRule.KeptMessage, "an empty list of days is not sent");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Monday", "Thursday"], daysPerWeek: 2, goal: "BuildMuscle"),
            "days", TraineeAnswersRule.OneOfThreeMessage, "the days and a count");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", daysPerWeek: 3, goal: "BuildMuscle"),
            "daysPerWeek", TraineeAnswersRule.DaysKeptMessage, "a count while days are kept");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", notSure: true, goal: "BuildMuscle"),
            "daysPerWeekNotSure", TraineeAnswersRule.DaysKeptMessage, "the mark while days are kept");
        await RefusedAsync(
            CX13aBody(self.Version, experience: "UnderAYear", place: "Gym", days: ["Monday", "Thursday"], goal: "BuildMuscle"),
            "place", TraineeAnswersRule.PlaceNotAskedMessage, "a place while no start-here program at home is offered");

        // A name outside the codes is refused before any rule reads it.
        foreach (var body in new[]
        {
            CX13aBody(self.Version, experience: "Decades", days: ["Monday", "Thursday"], goal: "BuildMuscle"),
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Monday", "Thursday"], goal: "Everything"),
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Someday", "Thursday"], goal: "BuildMuscle"),
        })
        {
            await AssertStatusAsync(await CX13aChangeAsync(talia.Client, body), HttpStatusCode.BadRequest);
        }

        var unchanged = await CX13aSelfAsync(talia.Client);
        Assert.AreEqual((self.Version, kept), (unchanged.Version, CX13aShape(unchanged.Answers)));

        // The same answers sent again change nothing and write no history.
        self = await CX13aChangedAsync(
            talia.Client,
            CX13aBody(self.Version, experience: "UnderAYear", days: ["Monday", "Thursday"], goal: "BuildMuscle"));
        Assert.AreEqual((unchanged.Version, kept), (self.Version, CX13aShape(self.Answers)));

        // With days kept, the days sent alone of the three are kept, their count with them.
        self = await CX13aChangedAsync(
            talia.Client,
            CX13aBody(self.Version, experience: "OneToThreeYears", days: ["Friday", "Monday", "Wednesday"], goal: "BuildMuscle"));
        Assert.AreEqual(
            ((string?)"OneToThreeYears", (string?)null, "Monday,Wednesday,Friday", (int?)3, false, (string?)"BuildMuscle"),
            CX13aShape(self.Answers));

        // Once the house offers a start-here program at home, the place is asked and kept; once kept, never emptied.
        var home = await PublishProgramAsync(house.Owner, N9c3ADirectProgram(CX13aHomeStarter, 1, house.RowId));
        await CX19aOfferedAsync(house.Owner, home.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true);
        self = await CX13aChangedAsync(
            talia.Client,
            CX13aBody(self.Version, experience: "OneToThreeYears", place: "HomeWithDumbbells", days: ["Monday", "Wednesday", "Friday"], goal: "BuildMuscle"));
        Assert.AreEqual("HomeWithDumbbells", CX13aShape(self.Answers).Place);
        await RefusedAsync(
            CX13aBody(self.Version, experience: "OneToThreeYears", days: ["Monday", "Wednesday", "Friday"], goal: "BuildMuscle"),
            "place", TraineeAnswersRule.KeptMessage, "a kept place emptied");

        // The history names fields alone, one row a change that changed something.
        Assert.AreEqual(
            "DaysPerWeek,TrainingDays,TrainingExperience | DaysPerWeek,TrainingDays,TrainingExperience,TrainingGoal | TrainingPlace",
            CX13aRows(CX13aSince(taliaBefore, await CX13aHistoryAsync(talia.ProfileId))));

        // The followed starter stays as it was: live, from the same day.
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
        var followed = await CX11aEndOfAsync(follow.FollowId);
        Assert.AreEqual(((DateTimeOffset?)null, today), (followed.EndedAtUtc, followed.StartsOn));

        // With no days kept: a count alone is kept; the mark alone is kept and empties the count; a count outside 2 to
        // 7, or a count and the mark together, are refused; days sent replace the mark.
        var jadSelf = await CX13aSelfAsync(jad.Client);
        jadSelf = await CX13aChangedAsync(jad.Client, CX13aBody(jadSelf.Version, daysPerWeek: 3));
        Assert.AreEqual(CX13aNothing with { DaysPerWeek = 3 }, CX13aShape(jadSelf.Answers));
        jadSelf = await CX13aChangedAsync(jad.Client, CX13aBody(jadSelf.Version, notSure: true));
        Assert.AreEqual(CX13aNothing with { NotSure = true }, CX13aShape(jadSelf.Answers));
        foreach (var count in new[] { 1, 8 })
        {
            Assert.AreEqual(
                TraineeAnswersRule.DaysPerWeekMessage,
                await A7FieldErrorAsync(await CX13aChangeAsync(jad.Client, CX13aBody(jadSelf.Version, daysPerWeek: count)), "daysPerWeek"),
                $"{count} days a week");
        }

        Assert.AreEqual(
            TraineeAnswersRule.OneOfThreeMessage,
            await A7FieldErrorAsync(await CX13aChangeAsync(jad.Client, CX13aBody(jadSelf.Version, daysPerWeek: 4, notSure: true)), "days"));
        Assert.AreEqual(CX13aNothing with { NotSure = true }, CX13aShape((await CX13aSelfAsync(jad.Client)).Answers));
        jadSelf = await CX13aChangedAsync(jad.Client, CX13aBody(jadSelf.Version, days: ["Saturday", "Tuesday"]));
        Assert.AreEqual(CX13aNothing with { Days = "Tuesday,Saturday", DaysPerWeek = 2 }, CX13aShape(jadSelf.Answers));
        Assert.AreEqual(
            "DaysPerWeek | DaysPerWeek,DaysPerWeekNotSure | DaysPerWeek,DaysPerWeekNotSure,TrainingDays",
            CX13aRows(CX13aSince(jadBefore, await CX13aHistoryAsync(jad.ProfileId))));

        // "I want one" is kept once: a second tap changes nothing and writes no history.
        await AssertStatusAsync(await CX13aAskHomeAsync(talia.Client), HttpStatusCode.NoContent);
        var askedAt = await CX13aHomeAskedAtAsync(talia.ProfileId);
        Assert.IsNotNull(askedAt);
        var afterAsk = await CX13aSelfAsync(talia.Client);
        RequiredTestClock.Advance(TimeSpan.FromHours(2));
        await AssertStatusAsync(await CX13aAskHomeAsync(talia.Client), HttpStatusCode.NoContent);
        Assert.AreEqual(askedAt, await CX13aHomeAskedAtAsync(talia.ProfileId));
        Assert.AreEqual(afterAsk.Version, (await CX13aSelfAsync(talia.Client)).Version);
        Assert.AreEqual(
            1,
            CX13aSince(taliaBefore, await CX13aHistoryAsync(talia.ProfileId)).Count(item => item == "HomeProgramAskedAtUtc"));
        Assert.IsNull(await CX13aHomeAskedAtAsync(jad.ProfileId));

        // No answer reached a log line.
        foreach (var code in new[] { "UnderAYear", "OneToThreeYears", "HomeWithDumbbells", "BuildMuscle" })
        {
            Assert.DoesNotContain(code, RequiredEveryLogLine.Text, code);
        }
    }

    // ---------- 2. the house's own trainee off Max alone ----------

    [TestMethod]
    public async Task CX13aOnlyTheHousesOwnTraineeOffMaxChangesTheirAnswersOrAsksForAHomeProgram()
    {
        N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx13a-who");
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.141");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx13a-who-maya@example.test", "Maya", "Rahman", address: "198.51.100.142");
        await N9c5OnMaxAsync(space, maya);
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx13a-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx13a-who-zeina@example.test", "Zeina Aoun", "CX13a Who Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx13a-who-karim@example.test", true);

        // The trainee off Max changes an answer and asks for a program at home.
        var self = await CX13aSelfAsync(talia.Client);
        await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, days: ["Monday", "Thursday"]));
        await AssertStatusAsync(await CX13aAskHomeAsync(talia.Client), HttpStatusCode.NoContent);

        async Task AssertBothAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(
                status,
                (await CX13aChangeAsync(caller, CX13aBody(0, days: ["Tuesday", "Friday"]))).StatusCode,
                $"{who}: answers");
            Assert.AreEqual(status, (await CX13aAskHomeAsync(caller)).StatusCode, $"{who}: home program");
        }

        // A trainee on Max, a client the house invited and a coach's client in their own space: as if nothing were there.
        await AssertBothAsync(maya.Client, HttpStatusCode.NotFound, "a trainee on Max");
        await AssertBothAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertBothAsync(karim, HttpStatusCode.NotFound, "a coach's client");

        // The house's staff, and someone signed out.
        await AssertBothAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertBothAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(
            HttpStatusCode.Unauthorized,
            (await stranger.PutAsJsonAsync(CX13aAnswersUrl, CX13aBody(0, days: ["Tuesday", "Friday"]))).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.PostAsync(CX13aHomeUrl, null)).StatusCode);

        // The trainee naming the coach's space, and the coach's client naming the house: refused where they are nobody.
        SetTenant(talia.Client, outside);
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertBothAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Without the antiforgery token: refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PutAsJsonAsync(CX13aAnswersUrl, CX13aBody((await CX13aSelfAsync(talia.Client)).Version, days: ["Tuesday", "Friday"])),
                HttpStatusCode.BadRequest));
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(await talia.Client.PostAsync(CX13aHomeUrl, null), HttpStatusCode.BadRequest));
        Assert.AreEqual("Monday,Thursday", CX13aShape((await CX13aSelfAsync(talia.Client)).Answers).Days);

        // Once the trainee leaves, their membership is gone: refused at the workspace's door, the answers kept as they were.
        await N9a1LeaveAsync(talia.Client, "Training elsewhere for now");
        await AssertBothAsync(talia.Client, HttpStatusCode.Forbidden, "a trainee who left");

        // Nothing was written for anyone else.
        Assert.AreEqual(1L, await A7ScalarAsync(
            """
            SELECT count(*) FROM clients."ClientProfiles"
            WHERE "TrainingExperience" IS NOT NULL OR "TrainingPlace" IS NOT NULL OR "TrainingDays" IS NOT NULL
               OR "DaysPerWeek" IS NOT NULL OR "DaysPerWeekNotSure" OR "TrainingGoal" IS NOT NULL
               OR "HomeProgramAskedAtUtc" IS NOT NULL
            """));
        foreach (var other in new[] { maya.ProfileId, ritaId, karimId })
        {
            Assert.IsNull(await CX13aHomeAskedAtAsync(other));
        }
    }

    // ---------- 3. who reads them ----------

    [TestMethod]
    public async Task CX13aTheNamedCoachReadsATraineesAnswersAndNoOtherStaffDo()
    {
        N9b1FStartAtMidday();
        using var space = await N9c1OpenAsync("cx13a-staff", withCoach: true);
        var house = space.House;
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-staff-talia@example.test", "Talia", "Wexford", address: "198.51.100.151");
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx13a-staff-rita@example.test", true);
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "cx13a-staff-zeina@example.test", "Zeina Aoun", "CX13a Staff Gym");

        var self = await CX13aSelfAsync(talia.Client);
        await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, experience: "MoreThanThreeYears", notSure: true, goal: "GetStronger"));
        var answers = ((string?)"MoreThanThreeYears", (string?)null, string.Empty, (int?)null, true, (string?)"GetStronger");

        // The house's Coach coaches Talia and reads her answers; the Owner, who does not, reads none.
        var byCoach = await N9c5HStaffAsync(house.Coach!, talia.ProfileId);
        Assert.IsTrue(byCoach.MayCoach);
        Assert.AreEqual(answers, CX13aShape(byCoach.Answers));
        var byOwner = await N9c5HStaffAsync(house.Owner, talia.ProfileId);
        Assert.AreEqual((false, (TraineeAnswersView?)null), (byOwner.MayCoach, byOwner.Answers));

        // A client the house invited has no answers, on their own read or their coach's.
        Assert.IsNull((await CX13aSelfAsync(rita)).Answers);
        var ritaByOwner = await N9c5HStaffAsync(house.Owner, ritaId);
        Assert.AreEqual((true, (TraineeAnswersView?)null), (ritaByOwner.MayCoach, ritaByOwner.Answers));

        // Another workspace reads nothing of her.
        Assert.AreEqual(HttpStatusCode.NotFound, (await coach.GetAsync($"/api/clients/{talia.ProfileId}")).StatusCode);
    }

    // ---------- 4. the database's own refusals ----------

    [TestMethod]
    public async Task CX13aTheDatabaseRefusesAnswersTheRulesRefuseWhoeverWrites()
    {
        using var house = await N9a1OpenHouseAsync("cx13a-db");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-db-talia@example.test", "Talia", "Wexford", address: "198.51.100.161");
        using var closing = await N9a1TraineeAsync(house.TenantId, "cx13a-db-hana@example.test", "Hana", "Ostrova", address: "198.51.100.162");
        using var rita = CreateClient();
        var ritaId = await InviteAndAcceptAsync(house.Owner, rita, "cx13a-db-rita@example.test", true);
        var key = Guid.NewGuid();

        async Task RefusedAsync(Guid profileId, string set, string constraint)
        {
            var refused = await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(
                $"""UPDATE clients."ClientProfiles" SET {set} WHERE "Id" = @id""",
                ("id", profileId)));
            Assert.AreEqual(("23514", (string?)constraint), (refused.SqlState, refused.ConstraintName), set);
        }

        // A name outside each list.
        await RefusedAsync(talia.ProfileId, """ "TrainingExperience" = 'Decades' """, "CK_ClientProfiles_TrainingExperience");
        await RefusedAsync(talia.ProfileId, """ "TrainingPlace" = 'Beach' """, "CK_ClientProfiles_TrainingPlace");
        await RefusedAsync(talia.ProfileId, """ "TrainingGoal" = 'Everything' """, "CK_ClientProfiles_TrainingGoal");

        // One day (Monday alone, bit 1), a day outside the seven, and a count unlike the days kept or missing. A table's
        // checks run in the order of their names, so each row breaks the one check named.
        await RefusedAsync(talia.ProfileId, """ "TrainingDays" = 2, "DaysPerWeek" = 2 """, "CK_ClientProfiles_TrainingDays");
        await RefusedAsync(talia.ProfileId, """ "TrainingDays" = 130, "DaysPerWeek" = 2 """, "CK_ClientProfiles_TrainingDays");
        await RefusedAsync(talia.ProfileId, """ "TrainingDays" = 18, "DaysPerWeek" = 3 """, "CK_ClientProfiles_TrainingDays");
        await RefusedAsync(talia.ProfileId, """ "TrainingDays" = 18 """, "CK_ClientProfiles_TrainingDays");
        await RefusedAsync(talia.ProfileId, """ "DaysPerWeek" = 8 """, "CK_ClientProfiles_DaysPerWeek");

        // The mark with days or a count kept.
        await RefusedAsync(talia.ProfileId, """ "TrainingDays" = 18, "DaysPerWeek" = 2, "DaysPerWeekNotSure" = TRUE """, "CK_ClientProfiles_DaysPerWeekNotSure");
        await RefusedAsync(talia.ProfileId, """ "DaysPerWeek" = 4, "DaysPerWeekNotSure" = TRUE """, "CK_ClientProfiles_DaysPerWeekNotSure");

        // The first run's key, end and fingerprint go together, the fingerprint in its form.
        var upper = CX13aFingerprint.ToUpperInvariant();
        await RefusedAsync(talia.ProfileId, $""" "RunCommandId" = '{key}' """, "CK_ClientProfiles_RunKey");
        await RefusedAsync(talia.ProfileId, """ "FirstRunEndedAtUtc" = now() """, "CK_ClientProfiles_RunKey");
        await RefusedAsync(talia.ProfileId, $""" "RunCommandId" = '{key}', "FirstRunEndedAtUtc" = now() """, "CK_ClientProfiles_RunKey");
        await RefusedAsync(
            talia.ProfileId,
            $""" "RunCommandId" = '{key}', "FirstRunEndedAtUtc" = now(), "RunFingerprint" = '{upper}' """,
            "CK_ClientProfiles_RunKey");
        await RefusedAsync(talia.ProfileId, $""" "RunFingerprint" = '{CX13aFingerprint}' """, "CK_ClientProfiles_RunKey");

        // What the rules keep is kept.
        await Phase6ExecuteAsync(
            $"""
            UPDATE clients."ClientProfiles"
            SET "TrainingExperience" = 'UnderAYear', "TrainingPlace" = 'Gym', "TrainingDays" = 18, "DaysPerWeek" = 2,
                "TrainingGoal" = 'LoseFat', "RunCommandId" = @key, "FirstRunEndedAtUtc" = now(),
                "RunFingerprint" = '{CX13aFingerprint}', "HomeProgramAskedAtUtc" = now()
            WHERE "Id" = @id
            """,
            ("id", talia.ProfileId),
            ("key", key));
        Assert.AreEqual(
            ((string?)"UnderAYear", (string?)"Gym", "Monday,Thursday", (int?)2, false, (string?)"LoseFat"),
            CX13aShape((await CX13aSelfAsync(talia.Client)).Answers));

        // A key is used once in the house.
        var twice = await Assert.ThrowsExactlyAsync<PostgresException>(() => Phase6ExecuteAsync(
            $"""
            UPDATE clients."ClientProfiles"
            SET "RunCommandId" = @key, "FirstRunEndedAtUtc" = now(), "RunFingerprint" = '{CX13aFingerprint}'
            WHERE "Id" = @id
            """,
            ("id", closing.ProfileId),
            ("key", key)));
        Assert.AreEqual("23505", twice.SqlState);

        // A coach's client's profile holds no answer, no mark, no end and no home ask.
        foreach (var set in new[]
        {
            """ "TrainingExperience" = 'UnderAYear' """,
            """ "TrainingGoal" = 'LoseFat' """,
            """ "DaysPerWeek" = 3 """,
            """ "DaysPerWeekNotSure" = TRUE """,
            """ "HomeProgramAskedAtUtc" = now() """,
        })
        {
            await RefusedAsync(ritaId, set, "CK_ClientProfiles_AnswersSelfDirected");
        }

        // An anonymised record holds no answer, even with the triggers off (only the checks then refuse).
        await AssertStatusAsync(await N9eCloseAsync(closing.Client, Password), HttpStatusCode.NoContent);
        foreach (var set in new[]
        {
            """ "TrainingGoal" = 'LoseFat' """,
            """ "DaysPerWeekNotSure" = TRUE """,
            """ "HomeProgramAskedAtUtc" = now() """,
        })
        {
            var anonymised = await Assert.ThrowsExactlyAsync<PostgresException>(() => N9d1bWithTriggersOffAsync(
                $"""UPDATE clients."ClientProfiles" SET {set} WHERE "Id" = '{closing.ProfileId}'"""));
            Assert.AreEqual(("23514", (string?)"CK_ClientProfiles_Anonymised"), (anonymised.SqlState, anonymised.ConstraintName), set);
        }
    }

    // ---------- 5. the way back ----------

    [TestMethod]
    public async Task CX13aTheMigrationRevertsWhileNobodyHasAnsweredAndRefusesOnceSomeoneHas()
    {
        const string schemaSql =
            """
            SELECT (SELECT count(*) FROM information_schema.columns
                    WHERE table_schema = 'clients' AND table_name = 'ClientProfiles'
                      AND column_name IN ('TrainingExperience', 'TrainingPlace', 'TrainingDays', 'DaysPerWeek',
                          'DaysPerWeekNotSure', 'TrainingGoal', 'FirstRunEndedAtUtc', 'RunCommandId', 'RunFingerprint',
                          'HomeProgramAskedAtUtc'))
                 + (SELECT count(*) FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'clients' AND p.proname = 'freeze_released_client'
                      AND p.prosrc LIKE '%FirstRunEndedAtUtc%')
            """;
        using var house = await N9a1OpenHouseAsync("cx13a-migration");
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-migration-talia@example.test", "Talia", "Wexford", address: "198.51.100.191");
        Assert.AreEqual(11L, await A7ScalarAsync(schemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_TraineeAnswers", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // With nobody's answer: back to the schema before it, the trainee kept and AccountClosure's freeze as it was;
        // then up again.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(schemaSql));
        Assert.AreEqual(1L, await Phase6CountAsync(RequiredDatabaseConnection, """SELECT count(*) FROM clients."ClientProfiles" WHERE "Id" = @id""", talia.ProfileId));
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(11L, await A7ScalarAsync(schemaSql));

        // Once someone has answered, the way back stops with a plain message and the migration stays.
        var self = await CX13aSelfAsync(talia.Client);
        await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, days: ["Monday", "Thursday"]));
        var thrown = await Assert.ThrowsAsync<Exception>(() => migrator.MigrateAsync(previous));
        var refused = thrown as PostgresException ?? thrown.InnerException as PostgresException
            ?? throw new AssertFailedException($"Expected PostgreSQL's refusal, not {thrown}");
        Assert.AreEqual("55000", refused.SqlState, refused.MessageText);
        Assert.Contains("roll forward", refused.MessageText);
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(11L, await A7ScalarAsync(schemaSql));
        // A refused way back still reverted the later migrations, each in its own transaction: up again before the app is
        // used (trainee plan CX42a's HideWeightLine is one of them).
        await migrator.MigrateAsync();
        Assert.AreEqual("Monday,Thursday", CX13aShape((await CX13aSelfAsync(talia.Client)).Answers).Days);
    }

    // ---------- 6. who the first run is due for, and its read (CX13a2) ----------

    [TestMethod]
    public async Task CX13aANewTraineeIsDueAndReadsTheFirstRunWhoseStartDayFollowsTheDaysKept()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("due", today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-due-talia@example.test", "Talia", "Wexford", address: "198.51.100.171");

        // A new trainee on Free is due, on their own profile and on the first run's read.
        var self = await CX13aSelfAsync(talia.Client);
        Assert.IsTrue(self.FirstRunDue);
        var run = await CX13aRunReadAsync(talia.Client);
        Assert.AreEqual(
            (true, true, false, false, today, today.AddDays(1).DayOfWeek, (DateOnly?)null),
            (run.Due, run.MayRun, run.Ended, run.AskPlace, run.Today, run.WeekStartsOn, run.StartsOn));
        Assert.IsNull(run.Following);
        Assert.AreEqual(("StarterMatch", "1.0", self.Version), (run.Rule, run.RuleVersion, run.Version));
        Assert.AreEqual(CX13aNothing, CX13aShape(run.Answers));
        var starter = CX13aProgram(house.StarterListing.ListingId, CX13aGymStarter, startsHere: true, readsMaxes: false);
        var paid = CX13aProgram(house.PaidListing.ListingId, CX13aPaidName, startsHere: false, readsMaxes: true);
        Assert.AreEqual(starter, run.FreeStarter);

        // With no home starter offered the place is not asked: one pick for each experience, the newcomers' the free
        // starter and a barbell's the program that needs Pro.
        Assert.AreEqual(
            $"NeverOrNotForYears/-: {starter} | UnderAYear/-: {starter} | OneToThreeYears/-: {paid} | MoreThanThreeYears/-: {paid}",
            CX13aMatches(run));

        // Days kept: the start day is the next chosen day, or today when today is chosen.
        self = await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, days: CX13aDays(today.AddDays(3), today.AddDays(5))));
        Assert.AreEqual((DateOnly?)today.AddDays(3), (await CX13aRunReadAsync(talia.Client)).StartsOn);
        self = await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, days: CX13aDays(today, today.AddDays(2))));
        Assert.AreEqual((DateOnly?)today, (await CX13aRunReadAsync(talia.Client)).StartsOn);

        // Once a home starter is offered the place is asked: a pick for each experience and place, the home starter
        // standing in for a barbell's at home, where nothing at their level is offered.
        var home = await PublishProgramAsync(house.Owner, CX11a2Program(CX13aHomeStarter, 1, house.House.SquatId, house.House.RowId));
        var homeListing = await CX19aOfferedAsync(house.Owner, home.TemplateId, level: "NewToTheGym", place: "Home", startsHere: true);
        var homeStarter = CX13aProgram(homeListing.ListingId, CX13aHomeStarter, startsHere: true, readsMaxes: false);
        run = await CX13aRunReadAsync(talia.Client);
        Assert.IsTrue(run.AskPlace);
        Assert.HasCount(12, run.Matches);
        Assert.AreEqual(
            $"UnderAYear/HomeWithDumbbells: {homeStarter} | MoreThanThreeYears/Gym: {paid} | MoreThanThreeYears/HomeWithNothing: {homeStarter}",
            CX13aMatches(
                run,
                (TraineeExperience.UnderAYear, TraineePlace.HomeWithDumbbells),
                (TraineeExperience.MoreThanThreeYears, TraineePlace.Gym),
                (TraineeExperience.MoreThanThreeYears, TraineePlace.HomeWithNothing)));

        // The free starter follows the place kept.
        await CX13aChangedAsync(talia.Client, CX13aBody(self.Version, place: "HomeWithNothing", days: CX13aDays(today, today.AddDays(2))));
        Assert.AreEqual(homeStarter, (await CX13aRunReadAsync(talia.Client)).FreeStarter);

        // With no start-here program offered, the first run is neither due nor open.
        await N9c3AWithdrawnAsync(house.Owner, house.Starter.TemplateId, house.StarterListing.Version);
        await N9c3AWithdrawnAsync(house.Owner, home.TemplateId, homeListing.Version);
        run = await CX13aRunReadAsync(talia.Client);
        Assert.AreEqual((false, false), (run.Due, run.MayRun));
        Assert.IsNull(run.FreeStarter);
        Assert.IsFalse((await CX13aSelfAsync(talia.Client)).FirstRunDue);
    }

    [TestMethod]
    public async Task CX13aTheFirstRunIsNotDueOnceEndedTrainedFollowingInAProgramOrBlocked()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("not-due", today);
        using var ended = await N9a1TraineeAsync(house.TenantId, "cx13a-not-due-lina@example.test", "Lina", "Haddad", address: "198.51.100.172");
        using var trained = await N9a1TraineeAsync(house.TenantId, "cx13a-not-due-omar@example.test", "Omar", "Saleh", address: "198.51.100.173");
        using var following = await N9a1TraineeAsync(house.TenantId, "cx13a-not-due-rana@example.test", "Rana", "Aziz", address: "198.51.100.174");
        using var inAProgram = await N9a1TraineeAsync(house.TenantId, "cx13a-not-due-sami@example.test", "Sami", "Khalil", address: "198.51.100.175");
        using var blocked = await N9a1TraineeAsync(house.TenantId, "cx13a-not-due-jad@example.test", "Jad", "Rizk", address: "198.51.100.176");
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx13a-not-due-rita@example.test", true);

        async Task<(bool SelfDue, bool Due, bool MayRun, bool Ended)> StandingAsync(HttpClient client)
        {
            var read = await CX13aRunReadAsync(client);
            return ((await CX13aSelfAsync(client)).FirstRunDue, read.Due, read.MayRun, read.Ended);
        }

        // Ended with nothing chosen ("Just log my workouts"): not due, and a run may still follow a starter.
        await CX13aEndedAsync(ended.Client, CX13aEndBody((await CX13aSelfAsync(ended.Client)).Version, Guid.NewGuid()));
        Assert.AreEqual((false, false, true, true), await StandingAsync(ended.Client));

        // A workout of one's own finished: not due, and a run may still follow a starter.
        await CX23TrainAsync(trained.Client);
        Assert.AreEqual((false, false, true, false), await StandingAsync(trained.Client));

        // Following the starter, unfinished: neither due nor open, and the read names the follow.
        var follow = await CX11aFollowedAsync(following.Client, house.StarterListing.ListingId, house.Starter.Id, today, Guid.NewGuid());
        Assert.AreEqual((false, false, false, false), await StandingAsync(following.Client));
        Assert.AreEqual(
            new FirstRunFollowingView(follow.FollowId, house.StarterListing.ListingId, CX13aGymStarter),
            (await CX13aRunReadAsync(following.Client)).Following);

        // Every session of it done: still not due (a workout is finished), but open again.
        foreach (var session in await CX11a2SessionsAsync(house.Starter.Id))
        {
            await CX11a2DoneAsync(following.Client, await CX11a2StartedAsync(following.Client, session));
        }

        Assert.AreEqual((false, false, true, false), await StandingAsync(following.Client));

        // A program of theirs running, started under Pro: neither due nor open.
        await N9c1AskAndBookAsync(house.House.Space, inAProgram);
        await N9c3ATypedAsync(inAProgram.Client, house.House.SquatId, 100m);
        await N9c3AStartedAsync(inAProgram.Client, house.PaidListing.ListingId, house.Paid.Id, Guid.NewGuid());
        Assert.AreEqual((false, false, false, false), await StandingAsync(inAProgram.Client));

        // Blocked by the house: on no tier, so neither due nor open.
        await N9c1RelationshipAsync(house.Owner, blocked.ProfileId, "block");
        Assert.AreEqual((false, false, false, false), await StandingAsync(blocked.Client));

        // A client the house invited is never due.
        Assert.IsFalse((await CX13aSelfAsync(rita)).FirstRunDue);
    }

    // ---------- 7. the reveal's preview ----------

    [TestMethod]
    public async Task CX13aThePreviewPlacesTheWeekFromTheStartDayAndWritesNothing()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("preview", today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-preview-talia@example.test", "Talia", "Wexford", address: "198.51.100.177");
        var before = await CX13aSelfAsync(talia.Client);
        var history = await CX13aHistoryAsync(talia.ProfileId);
        var starter = CX13aProgram(house.StarterListing.ListingId, CX13aGymStarter, startsHere: true, readsMaxes: false);
        var paid = CX13aProgram(house.PaidListing.ListingId, CX13aPaidName, startsHere: false, readsMaxes: true);
        var later = CX13aDays(today.AddDays(3), today.AddDays(5));
        string Week(Guid listingId, DateOnly startsOn, bool startToday, string first, DateOnly a, string second, DateOnly b) =>
            $"{listingId} from {N9c3ADay(startsOn)} today:{startToday} StarterWeek 2.0: {first} {N9c3ADay(a)}, {second} {N9c3ADay(b)}";

        // The house's week ends today. A newcomer choosing two later days: the free starter at their level, place not
        // asked, the same days; Day A on the first chosen day, Day B on the next; "Start today instead" applies.
        var preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("UnderAYear", later));
        Assert.AreEqual(
            ((FirstRunProgramView?)starter, (FirstRunLevelFit?)FirstRunLevelFit.Matched, (FirstRunPlaceFit?)FirstRunPlaceFit.NotAsked,
                (FirstRunDaysFit?)FirstRunDaysFit.Same, "StarterMatch", "1.0"),
            (preview.Pick, preview.LevelFit, preview.PlaceFit, preview.DaysFit, preview.Rule, preview.RuleVersion));
        Assert.IsNull(preview.FreeStarter);
        var starterId = house.StarterListing.ListingId;
        Assert.AreEqual(
            Week(starterId, today.AddDays(3), true, "A Day A", today.AddDays(3), "B Day B", today.AddDays(5)),
            CX13aWeek(preview.Week));
        CollectionAssert.AreEqual(
            await CX11aWeekOneSessionsAsync(house.Starter.Id),
            preview.Week!.Sessions.Select(session => session.SessionId).ToArray());

        // The start day's other forms: today chosen (no "Start today instead"); tomorrow, the next house week's first day;
        // today asked, Day B then on the next house week's first chosen day; and the day offered asked as itself.
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("UnderAYear", CX13aDays(today, today.AddDays(2))));
        Assert.AreEqual(
            Week(starterId, today, false, "A Day A", today, "B Day B", today.AddDays(2)),
            CX13aWeek(preview.Week));
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("UnderAYear", CX13aDays(today.AddDays(1), today.AddDays(4))));
        Assert.AreEqual(
            Week(starterId, today.AddDays(1), true, "A Day A", today.AddDays(1), "B Day B", today.AddDays(4)),
            CX13aWeek(preview.Week));
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("UnderAYear", later, startsOn: today));
        Assert.AreEqual(
            Week(starterId, today, true, "A Day A", today, "B Day B", today.AddDays(3)),
            CX13aWeek(preview.Week));
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("UnderAYear", later, startsOn: today.AddDays(3)));
        Assert.AreEqual(today.AddDays(3), preview.Week!.StartsOn);

        // Three days for a program of two: More.
        preview = await CX13aPreviewedAsync(
            talia.Client, CX13aPreviewBody("UnderAYear", CX13aDays(today.AddDays(1), today.AddDays(3), today.AddDays(5))));
        Assert.AreEqual((FirstRunDaysFit?)FirstRunDaysFit.More, preview.DaysFit);

        // A barbell's pick needs Pro: the free starter stands beside it, and the week is the pick's unless the starter's is
        // asked.
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("MoreThanThreeYears", later));
        Assert.AreEqual(
            ((FirstRunProgramView?)paid, (FirstRunLevelFit?)FirstRunLevelFit.Matched, (FirstRunProgramView?)starter),
            (preview.Pick, preview.LevelFit, preview.FreeStarter));
        Assert.AreEqual(
            Week(house.PaidListing.ListingId, today.AddDays(3), true, "A Lower", today.AddDays(3), "B Pull", today.AddDays(5)),
            CX13aWeek(preview.Week));
        preview = await CX13aPreviewedAsync(talia.Client, CX13aPreviewBody("MoreThanThreeYears", later, listingId: starterId));
        Assert.AreEqual(starterId, preview.Week!.ListingId);

        // Each refusal answers 400 on its field.
        async Task RefusedAsync(object body, string field, string words, string what) =>
            Assert.AreEqual(words, await A7FieldErrorAsync(await CX13aPreviewAsync(talia.Client, body), field), what);

        await RefusedAsync(CX13aPreviewBody(null, later), "experience", FirstRunRule.ExperienceMissingMessage, "no experience");
        await RefusedAsync(CX13aPreviewBody("UnderAYear", later, goal: null), "goal", FirstRunRule.GoalMissingMessage, "no goal");
        await RefusedAsync(CX13aPreviewBody("UnderAYear", CX13aDays(today)), "days", TraineeAnswersRule.TwoDaysMessage, "one day");
        await RefusedAsync(CX13aPreviewBody("UnderAYear", null), "days", TraineeAnswersRule.TwoDaysMessage, "no days");
        await RefusedAsync(
            CX13aPreviewBody("UnderAYear", later, place: "Gym"), "place", TraineeAnswersRule.PlaceNotAskedMessage, "a place not asked");
        await RefusedAsync(
            CX13aPreviewBody("UnderAYear", later, listingId: house.PaidListing.ListingId),
            "listingId", FirstRunRule.ListingNotOfferedMessage, "a program needing Pro beside a free pick");
        await RefusedAsync(
            CX13aPreviewBody("UnderAYear", later, listingId: Guid.NewGuid()),
            "listingId", FirstRunRule.ListingNotOfferedMessage, "a listing nobody offered");
        await RefusedAsync(
            CX13aPreviewBody("UnderAYear", later, startsOn: today.AddDays(1)),
            "startsOn", FirstRunRule.StartsOnNotOfferedMessage, "a day neither offered nor today");
        await AssertStatusAsync(await CX13aPreviewAsync(talia.Client, CX13aPreviewBody("Decades", later)), HttpStatusCode.BadRequest);

        // Without its antiforgery token: refused.
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PostAsJsonAsync(CX13aPreviewUrl, CX13aPreviewBody("UnderAYear", later)),
                HttpStatusCode.BadRequest));

        // Nothing was written: the same version, no answer, no end, no history and no follow.
        var after = await CX13aSelfAsync(talia.Client);
        Assert.AreEqual((before.Version, CX13aNothing, true), (after.Version, CX13aShape(after.Answers), after.FirstRunDue));
        Assert.AreEqual(new CX13aRunRow(null, null, null), await CX13aRunOfAsync(talia.ProfileId));
        Assert.HasCount(history.Count, await CX13aHistoryAsync(talia.ProfileId));
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(talia.ProfileId));
    }

    // ---------- 8. ending a run ----------

    [TestMethod]
    public async Task CX13aEndingARunKeepsTheAnswersTheEndAndTheFollowTogetherOrNothing()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("end", today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-end-talia@example.test", "Talia", "Wexford", address: "198.51.100.181");
        using var omar = await N9a1TraineeAsync(house.TenantId, "cx13a-end-omar@example.test", "Omar", "Saleh", address: "198.51.100.182");
        using var rana = await N9a1TraineeAsync(house.TenantId, "cx13a-end-rana@example.test", "Rana", "Aziz", address: "198.51.100.183");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx13a-end-jad@example.test", "Jad", "Rizk", address: "198.51.100.184");
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx13a-end-lina@example.test", "Lina", "Haddad", address: "198.51.100.185");
        using var sami = await N9a1TraineeAsync(house.TenantId, "cx13a-end-sami@example.test", "Sami", "Khalil", address: "198.51.100.186");
        var later = CX13aDays(today.AddDays(3), today.AddDays(5));
        var newcomer = CX13aRunAnswers("UnderAYear", later, "LoseFat");
        var starterId = house.StarterListing.ListingId;

        // The answers and the free starter: the answers, the end, the key and the follow from the day offered, and one
        // history row naming fields alone.
        var taliaHistory = await CX13aHistoryAsync(talia.ProfileId);
        var key = Guid.NewGuid();
        var self = await CX13aEndedAsync(
            talia.Client, CX13aEndBody((await CX13aSelfAsync(talia.Client)).Version, key, newcomer, starterId));
        Assert.IsFalse(self.FirstRunDue);
        Assert.AreEqual(
            ((string?)"UnderAYear", (string?)null, CX13aJoined(later), (int?)2, false, (string?)"LoseFat"),
            CX13aShape(self.Answers));
        var kept = await CX13aRunOfAsync(talia.ProfileId);
        Assert.AreEqual((true, (Guid?)key), (kept.EndedAt is not null, kept.Key));
        Assert.IsTrue(System.Text.RegularExpressions.Regex.IsMatch(kept.Fingerprint ?? string.Empty, "^[0-9a-f]{64}$"));
        var followed = (await CX11a3ReadAsync(talia.Client)).Follow!;
        Assert.AreEqual((starterId, house.Starter.Id, today.AddDays(3)), (followed.ListingId, followed.TemplateVersionId, followed.StartsOn));
        Assert.AreEqual(
            "DaysPerWeek,FirstRunEndedAtUtc,RunCommandId,RunFingerprint,TrainingDays,TrainingExperience,TrainingGoal",
            CX13aRows(CX13aSince(taliaHistory, await CX13aHistoryAsync(talia.ProfileId))));
        var run = await CX13aRunReadAsync(talia.Client);
        Assert.AreEqual((false, false, true, (Guid?)followed.FollowId), (run.Due, run.MayRun, run.Ended, run.Following?.FollowId));

        // A barbell's answers: the program needing Pro is not on offer to follow, a day neither offered nor today is
        // refused, and each refusal keeps nothing; the free starter beside it is followed from today.
        var barbell = CX13aRunAnswers("MoreThanThreeYears", later, "GetStronger");
        var omarVersion = (await CX13aSelfAsync(omar.Client)).Version;
        var omarHistory = await CX13aHistoryAsync(omar.ProfileId);
        Assert.AreEqual(
            (FirstRunRule.NotOfferedCode, FirstRunRule.NotOfferedMessage),
            await A7ConflictAsync(await CX13aEndAsync(
                omar.Client, CX13aEndBody(omarVersion, Guid.NewGuid(), barbell, house.PaidListing.ListingId))));
        Assert.AreEqual(
            (FirstRunRule.StartDayCode, FirstRunRule.StartDayMessage),
            await A7ConflictAsync(await CX13aEndAsync(
                omar.Client, CX13aEndBody(omarVersion, Guid.NewGuid(), barbell, starterId, today.AddDays(1)))));
        await CX13aAssertNothingKeptAsync(omar, omarVersion, omarHistory);
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(omar.ProfileId));
        await CX13aEndedAsync(omar.Client, CX13aEndBody(omarVersion, Guid.NewGuid(), barbell, starterId, today));
        Assert.AreEqual(today, (await CX11a3ReadAsync(omar.Client)).Follow!.StartsOn);

        // Already following the starter: closed, in its words, and nothing kept.
        await CX11aFollowedAsync(rana.Client, starterId, house.Starter.Id, today, Guid.NewGuid());
        var ranaVersion = (await CX13aSelfAsync(rana.Client)).Version;
        var ranaHistory = await CX13aHistoryAsync(rana.ProfileId);
        Assert.AreEqual(
            (FirstRunRule.ClosedCode, FirstRunRule.ClosedMessage),
            await A7ConflictAsync(await CX13aEndAsync(rana.Client, CX13aEndBody(ranaVersion, Guid.NewGuid(), newcomer, starterId))));
        await CX13aAssertNothingKeptAsync(rana, ranaVersion, ranaHistory);
        Assert.AreEqual(1L, await CX11aFollowsOfAsync(rana.ProfileId));

        // A refusal of the follow's own, Training closed to a blocked trainee: no answer, no end, no follow.
        await N9c1RelationshipAsync(house.Owner, jad.ProfileId, "block");
        var jadVersion = (await CX13aSelfAsync(jad.Client)).Version;
        var jadHistory = await CX13aHistoryAsync(jad.ProfileId);
        await AssertStatusAsync(
            await CX13aEndAsync(jad.Client, CX13aEndBody(jadVersion, Guid.NewGuid(), newcomer, starterId)),
            HttpStatusCode.Forbidden);
        await CX13aAssertNothingKeptAsync(jad, jadVersion, jadHistory);
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(jad.ProfileId));

        // The answers alone: kept, the first run ended, nothing followed.
        self = await CX13aEndedAsync(lina.Client, CX13aEndBody((await CX13aSelfAsync(lina.Client)).Version, Guid.NewGuid(), newcomer));
        Assert.AreEqual((false, (string?)"UnderAYear"), (self.FirstRunDue, CX13aShape(self.Answers).Experience));
        Assert.IsNotNull((await CX13aRunOfAsync(lina.ProfileId)).EndedAt);
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(lina.ProfileId));

        // Neither: the first run ends with no answer kept; after an end, another such run changes nothing.
        var samiKey = Guid.NewGuid();
        self = await CX13aEndedAsync(sami.Client, CX13aEndBody((await CX13aSelfAsync(sami.Client)).Version, samiKey));
        Assert.AreEqual((false, CX13aNothing), (self.FirstRunDue, CX13aShape(self.Answers)));
        var samiRun = await CX13aRunOfAsync(sami.ProfileId);
        Assert.AreEqual((Guid?)samiKey, samiRun.Key);
        Assert.AreEqual(self.Version, (await CX13aEndedAsync(sami.Client, CX13aEndBody(self.Version, Guid.NewGuid()))).Version);
        Assert.AreEqual(samiRun, await CX13aRunOfAsync(sami.ProfileId));

        // Shapes refused before anything is read: an empty key, a starter with no answers, a start day with no starter.
        Assert.AreEqual(
            FirstRunRule.EmptyKeyMessage,
            await A7FieldErrorAsync(await CX13aEndAsync(sami.Client, CX13aEndBody(self.Version, Guid.Empty)), "idempotencyKey"));
        Assert.AreEqual(
            FirstRunRule.StarterNeedsAnswersMessage,
            await A7FieldErrorAsync(
                await CX13aEndAsync(sami.Client, CX13aEndBody(self.Version, Guid.NewGuid(), starter: starterId)), "answers"));
        Assert.AreEqual(
            FirstRunRule.StartsOnNeedsStarterMessage,
            await A7FieldErrorAsync(
                await CX13aEndAsync(sami.Client, CX13aEndBody(self.Version, Guid.NewGuid(), newcomer, startsOn: today)), "startsOn"));

        // No answer reached a log line.
        foreach (var code in new[] { "MoreThanThreeYears", "GetStronger", "LoseFat" })
        {
            Assert.DoesNotContain(code, RequiredEveryLogLine.Text, code);
        }
    }

    // ---------- 9. the run's key ----------

    [TestMethod]
    public async Task CX13aARunsKeyAnswersARetryAsTheFirstTimeAndRefusesAnotherPayload()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("key", today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-key-talia@example.test", "Talia", "Wexford", address: "198.51.100.187");
        using var jad = await N9a1TraineeAsync(house.TenantId, "cx13a-key-jad@example.test", "Jad", "Rizk", address: "198.51.100.188");
        using var rana = await N9a1TraineeAsync(house.TenantId, "cx13a-key-rana@example.test", "Rana", "Aziz", address: "198.51.100.189");
        var later = CX13aDays(today.AddDays(3), today.AddDays(5));
        var answers = CX13aRunAnswers("UnderAYear", later, "FeelFitter");
        var starterId = house.StarterListing.ListingId;

        // The first run, the answers alone.
        var key = Guid.NewGuid();
        var version = (await CX13aSelfAsync(talia.Client)).Version;
        var first = await CX13aEndedAsync(talia.Client, CX13aEndBody(version, key, answers));
        var firstRun = await CX13aRunOfAsync(talia.ProfileId);
        var history = await CX13aHistoryAsync(talia.ProfileId);

        // A retry, its version now stale, answers as the first time and writes nothing.
        RequiredTestClock.Advance(TimeSpan.FromMinutes(1));
        var replay = await CX13aEndedAsync(talia.Client, CX13aEndBody(version, key, answers));
        Assert.AreEqual((first.Version, CX13aShape(first.Answers)), (replay.Version, CX13aShape(replay.Answers)));
        Assert.AreEqual(firstRun, await CX13aRunOfAsync(talia.ProfileId));
        Assert.HasCount(history.Count, await CX13aHistoryAsync(talia.ProfileId));

        // The same key with other answers, a starter, a start day or nothing at all: refused, nothing written.
        foreach (var (body, what) in new (object Body, string What)[]
        {
            (CX13aEndBody(first.Version, key, CX13aRunAnswers("UnderAYear", later, "LoseFat")), "other answers"),
            (CX13aEndBody(first.Version, key, answers, starterId), "a starter"),
            (CX13aEndBody(first.Version, key, answers, starterId, today), "a starter and a day"),
            (CX13aEndBody(first.Version, key), "neither"),
        })
        {
            Assert.AreEqual(
                (FirstRunRule.KeyReusedCode, FirstRunRule.KeyReusedMessage),
                await A7ConflictAsync(await CX13aEndAsync(talia.Client, body)),
                what);
        }

        Assert.AreEqual(first.Version, (await CX13aSelfAsync(talia.Client)).Version);
        Assert.AreEqual(firstRun, await CX13aRunOfAsync(talia.ProfileId));
        Assert.AreEqual(0L, await CX11aFollowsOfAsync(talia.ProfileId));

        // A run again from Your answers, under a new key on the current version: kept with its starter, the end unmoved.
        var second = Guid.NewGuid();
        var rerun = await CX13aEndedAsync(talia.Client, CX13aEndBody(first.Version, second, answers, starterId));
        var secondRun = await CX13aRunOfAsync(talia.ProfileId);
        Assert.AreEqual((firstRun.EndedAt, (Guid?)second), (secondRun.EndedAt, secondRun.Key));
        Assert.AreNotEqual(firstRun.Fingerprint, secondRun.Fingerprint);
        Assert.AreEqual(1L, await CX11aLiveFollowsOfAsync(talia.ProfileId));
        Assert.AreEqual("RunCommandId,RunFingerprint", CX13aRows(CX13aSince(history, await CX13aHistoryAsync(talia.ProfileId))));

        // The first key sent again now: its version is stale, so it changes nothing.
        Assert.AreEqual(
            ("concurrency_conflict", CX13aConcurrencyMessage),
            await A7ConflictAsync(await CX13aEndAsync(talia.Client, CX13aEndBody(version, key, answers))));
        Assert.AreEqual(rerun.Version, (await CX13aSelfAsync(talia.Client)).Version);

        // Two ends at once under two keys on one version: one is kept, the other is stale.
        var jadVersion = (await CX13aSelfAsync(jad.Client)).Version;
        await RefreshCsrfAsync(jad.Client);
        var both = await Task.WhenAll(
            jad.Client.PostAsJsonAsync(CX13aRunUrl, CX13aEndBody(jadVersion, Guid.NewGuid(), answers, starterId)),
            jad.Client.PostAsJsonAsync(CX13aRunUrl, CX13aEndBody(jadVersion, Guid.NewGuid(), answers, starterId)));
        CollectionAssert.AreEquivalent(
            new[] { HttpStatusCode.OK, HttpStatusCode.Conflict },
            both.Select(response => response.StatusCode).ToArray());
        Assert.AreEqual(
            ("concurrency_conflict", CX13aConcurrencyMessage),
            await A7ConflictAsync(both.Single(response => response.StatusCode == HttpStatusCode.Conflict)));
        Assert.AreEqual(1L, await CX11aFollowsOfAsync(jad.ProfileId));

        // The same key twice at once: one run kept, both answered as it.
        var ranaHistory = await CX13aHistoryAsync(rana.ProfileId);
        var ranaKey = Guid.NewGuid();
        var ranaBody = CX13aEndBody((await CX13aSelfAsync(rana.Client)).Version, ranaKey, answers, starterId);
        await RefreshCsrfAsync(rana.Client);
        var twice = await Task.WhenAll(
            rana.Client.PostAsJsonAsync(CX13aRunUrl, ranaBody),
            rana.Client.PostAsJsonAsync(CX13aRunUrl, ranaBody));
        foreach (var response in twice)
        {
            await AssertStatusAsync(response, HttpStatusCode.OK);
        }

        Assert.AreEqual((Guid?)ranaKey, (await CX13aRunOfAsync(rana.ProfileId)).Key);
        Assert.AreEqual(1L, await CX11aFollowsOfAsync(rana.ProfileId));
        Assert.HasCount(1, CX13aSince(ranaHistory, await CX13aHistoryAsync(rana.ProfileId)));
    }

    // ---------- 10. who reads, previews and ends it ----------

    [TestMethod]
    public async Task CX13aOnlyTheHousesOwnTraineeOffMaxReadsPreviewsOrEndsTheFirstRun()
    {
        var today = N9b1FStartAtMidday();
        using var space = await N9c5MaxSpaceAsync("cx13a-run-who");
        var house = space.House;
        var row = await CreateExerciseAsync(house.Owner, "CX13a Who Row", [], []);
        var starter = await PublishProgramAsync(house.Owner, N9c3ADirectProgram(CX13aGymStarter, 1, row.Id));
        var listing = await CX19aOfferedAsync(house.Owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-run-who-talia@example.test", "Talia", "Wexford", address: "198.51.100.191");
        using var maya = await N9a1TraineeAsync(house.TenantId, "cx13a-run-who-maya@example.test", "Maya", "Rahman", address: "198.51.100.192");
        await N9c5OnMaxAsync(space, maya);
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx13a-run-who-rita@example.test", true);
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx13a-run-who-zeina@example.test", "Zeina Aoun", "CX13a Run Who Gym");
        using var karim = CreateClient();
        await InviteAndAcceptAsync(coach, karim, "cx13a-run-who-karim@example.test", true);
        var preview = CX13aPreviewBody("UnderAYear", CX13aDays(today.AddDays(3), today.AddDays(5)));
        var end = CX13aEndBody(0, Guid.NewGuid());

        // The trainee off Max reads it and previews it.
        Assert.IsTrue((await CX13aRunReadAsync(talia.Client)).Due);
        Assert.AreEqual(listing.ListingId, (await CX13aPreviewedAsync(talia.Client, preview)).Pick!.ListingId);

        async Task AssertAllAsync(HttpClient caller, HttpStatusCode status, string who)
        {
            Assert.AreEqual(status, (await caller.GetAsync(CX13aRunUrl)).StatusCode, $"{who}: read");
            Assert.AreEqual(status, (await CX13aPreviewAsync(caller, preview)).StatusCode, $"{who}: preview");
            Assert.AreEqual(status, (await CX13aEndAsync(caller, end)).StatusCode, $"{who}: end");
        }

        // A trainee on Max, a client the house invited and a coach's client in their own space: as if nothing were there.
        await AssertAllAsync(maya.Client, HttpStatusCode.NotFound, "a trainee on Max");
        await AssertAllAsync(rita, HttpStatusCode.NotFound, "a client the house invited");
        await AssertAllAsync(karim, HttpStatusCode.NotFound, "a coach's client");
        Assert.IsFalse((await CX13aSelfAsync(maya.Client)).FirstRunDue, "Max is never due.");

        // The house's staff, someone signed out, and each naming a space where they are nobody.
        await AssertAllAsync(house.Owner, HttpStatusCode.Forbidden, "the owner");
        await AssertAllAsync(house.Coach!, HttpStatusCode.Forbidden, "the coach");
        using var stranger = CreateClient();
        SetTenant(stranger, house.TenantId);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.GetAsync(CX13aRunUrl)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.PostAsJsonAsync(CX13aPreviewUrl, preview)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await stranger.PostAsJsonAsync(CX13aRunUrl, end)).StatusCode);
        SetTenant(talia.Client, outside);
        await AssertAllAsync(talia.Client, HttpStatusCode.Forbidden, "the trainee in another space");
        SetTenant(talia.Client, house.TenantId);
        SetTenant(karim, house.TenantId);
        await AssertAllAsync(karim, HttpStatusCode.Forbidden, "a coach's client naming the house");

        // Without the antiforgery token the end is refused, and nothing is kept.
        var version = (await CX13aSelfAsync(talia.Client)).Version;
        talia.Client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        Assert.AreEqual(
            "antiforgery_token_invalid",
            await N9c3ACodeAsync(
                await talia.Client.PostAsJsonAsync(CX13aRunUrl, CX13aEndBody(version, Guid.NewGuid())),
                HttpStatusCode.BadRequest));
        Assert.IsNull((await CX13aRunOfAsync(talia.ProfileId)).EndedAt);

        // Once the trainee leaves: refused at the workspace's door. Signed up again the next house week, the new profile is
        // due again.
        await N9a1LeaveAsync(talia.Client, "Training elsewhere for now");
        await AssertAllAsync(talia.Client, HttpStatusCode.Forbidden, "a trainee who left");
        N9b1FSetHouseDay(today.AddDays(7));
        await AssertStatusAsync(
            await N9a1SignUpAsync(talia.Client, "cx13a-run-who-talia@example.test", "Talia", "Wexford"),
            HttpStatusCode.OK);
        var back = await CX13aSelfAsync(talia.Client);
        Assert.AreNotEqual(talia.ProfileId, back.Id);
        Assert.AreEqual((true, true), (back.FirstRunDue, (await CX13aRunReadAsync(talia.Client)).Due));
    }

    // ---------- 11. what the own profile costs ----------

    [TestMethod]
    public async Task CX13aTheOwnProfileAsksOneTaggedQueryMoreOnlyWhileTheFirstRunMayBeDue()
    {
        var today = N9b1FStartAtMidday();
        using var house = await CX13aRunHouseAsync("queries", today);
        using var talia = await N9a1TraineeAsync(house.TenantId, "cx13a-queries-talia@example.test", "Talia", "Wexford", address: "198.51.100.193");
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx13a-queries-lina@example.test", "Lina", "Haddad", address: "198.51.100.194");
        using var rita = CreateClient();
        await InviteAndAcceptAsync(house.Owner, rita, "cx13a-queries-rita@example.test", true);
        await CX13aEndedAsync(lina.Client, CX13aEndBody((await CX13aSelfAsync(lina.Client)).Version, Guid.NewGuid()));
        foreach (var caller in new[] { rita, lina.Client, talia.Client })
        {
            await CX13aSelfAsync(caller);
        }

        // A client the house invited: no tier read and no first-run query.
        await N9c5CMeasureTiersAsync(rita, CX13aSelfUrl, "CX13a an invited client's own profile", 0);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(FirstRunStandingReader.Tag).Commands);

        // A trainee whose first run has ended: the tiers read once, and no first-run query.
        var ended = await N9c5CMeasureTiersAsync(lina.Client, CX13aSelfUrl, "CX13a an ended trainee's own profile", 1);
        Assert.AreEqual(0, RequiredTodayQueryCounter.ReadsTagged(FirstRunStandingReader.Tag).Commands);

        // A trainee whose first run may be due: one tagged query more, the tiers still read once.
        var due = await N9c5CMeasureTiersAsync(talia.Client, CX13aSelfUrl, "CX13a a new trainee's own profile", 1);
        Assert.AreEqual(1, RequiredTodayQueryCounter.ReadsTagged(FirstRunStandingReader.Tag).Commands);
        Assert.AreEqual(ended + 1, due);
    }

    // ---------- helpers ----------

    private static object CX13aBody(
        uint version,
        string? experience = null,
        string? place = null,
        string[]? days = null,
        int? daysPerWeek = null,
        bool? notSure = null,
        string? goal = null) =>
        new { experience, place, days, daysPerWeek, daysPerWeekNotSure = notSure, goal, version };

    private static async Task<HttpResponseMessage> CX13aChangeAsync(HttpClient caller, object body)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PutAsJsonAsync(CX13aAnswersUrl, body);
    }

    /// <summary>A change that stands, answered with the trainee's own profile as it now stands.</summary>
    private static async Task<CX13aSelf> CX13aChangedAsync(HttpClient caller, object body)
    {
        var response = await CX13aChangeAsync(caller, body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<CX13aSelf>(response);
    }

    private static async Task<HttpResponseMessage> CX13aAskHomeAsync(HttpClient caller)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsync(CX13aHomeUrl, null);
    }

    private static Task<CX13aSelf> CX13aSelfAsync(HttpClient client) => ReadSliceAsync<CX13aSelf>(client, CX13aSelfUrl);

    /// <summary>The answers as one comparable value: the days by name, Monday first, joined.</summary>
    private static (string? Experience, string? Place, string Days, int? DaysPerWeek, bool NotSure, string? Goal) CX13aShape(
        TraineeAnswersView? answers) =>
        answers is null
            ? throw new AssertFailedException("The read holds no answers.")
            : (answers.Experience?.ToString(),
                answers.Place?.ToString(),
                string.Join(',', answers.Days),
                answers.DaysPerWeek,
                answers.DaysPerWeekNotSure,
                answers.Goal?.ToString());

    /// <summary>The fields each change by the person named, as the profile's history keeps them.</summary>
    private async Task<List<string>> CX13aHistoryAsync(Guid clientProfileId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT "ChangedFields" FROM clients."ClientProfileChanges" WHERE "ClientProfileId" = @id AND "Source" = 'Client'""";
        command.Parameters.AddWithValue("id", clientProfileId);
        var fields = new List<string>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            fields.Add(reader.GetString(0));
        }

        return fields;
    }

    /// <summary>The history rows kept after <paramref name="before"/> was read.</summary>
    private static List<string> CX13aSince(List<string> before, List<string> after)
    {
        var added = new List<string>(after);
        foreach (var row in before)
        {
            added.Remove(row);
        }

        return added;
    }

    /// <summary>History rows as one comparable value, in ordinal order.</summary>
    private static string CX13aRows(IEnumerable<string> rows) => string.Join(" | ", rows.Order(StringComparer.Ordinal));

    private async Task<DateTimeOffset?> CX13aHomeAskedAtAsync(Guid clientProfileId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """SELECT "HomeProgramAskedAtUtc" FROM clients."ClientProfiles" WHERE "Id" = @id""";
        command.Parameters.AddWithValue("id", clientProfileId);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), "No such profile.");
        return reader.IsDBNull(0) ? null : reader.GetFieldValue<DateTimeOffset>(0);
    }

    // ---------- helpers (CX13a2) ----------

    /// <summary>
    /// A house of N9c3 offering <see cref="CX13aGymStarter"/> (one week of <see cref="CX11a2Program"/>, Day A and Day B)
    /// as the gym's start-here program for newcomers and <see cref="CX13aPaidName"/> (one week of
    /// <see cref="N9c3AProgram"/>, which reads a max) for those who have used a barbell, its week ending today.
    /// </summary>
    private async Task<CX13aRunHouse> CX13aRunHouseAsync(string tag, DateOnly today)
    {
        var house = await N9c3AOpenAsync($"cx13a-run-{tag}", withCoach: true);
        var starter = await PublishProgramAsync(house.Owner, CX11a2Program(CX13aGymStarter, 1, house.SquatId, house.RowId));
        var starterListing = await CX19aOfferedAsync(house.Owner, starter.TemplateId, level: "NewToTheGym", place: "Gym", startsHere: true);
        var paid = await PublishProgramAsync(house.Owner, N9c3AProgram(CX13aPaidName, 1, house.SquatId, house.RowId));
        var paidListing = await CX19aOfferedAsync(house.Owner, paid.TemplateId, level: "UsedABarbell", place: "Gym");
        await CX11a3WeekEndsTodayAsync(house.TenantId, today);
        return new CX13aRunHouse(house, starter, starterListing, paid, paidListing);
    }

    private static FirstRunProgramView CX13aProgram(Guid listingId, string name, bool startsHere, bool readsMaxes) =>
        new(listingId, name, startsHere, readsMaxes, 2);

    private static Task<FirstRunView> CX13aRunReadAsync(HttpClient client) => ReadSliceAsync<FirstRunView>(client, CX13aRunUrl);

    /// <summary>The read's picks as one comparable value, each "experience/place: program", only those named if any.</summary>
    private static string CX13aMatches(FirstRunView run, params (TraineeExperience Experience, TraineePlace? Place)[] only) =>
        string.Join(
            " | ",
            run.Matches
                .Where(match => only.Length == 0 || only.Contains((match.Experience, match.Place)))
                .Select(match => $"{match.Experience}/{match.Place?.ToString() ?? "-"}: {match.Program}"));

    /// <summary>The weekdays of <paramref name="days"/>, by name.</summary>
    private static string[] CX13aDays(params DateOnly[] days) => [.. days.Select(day => day.DayOfWeek.ToString())];

    /// <summary>Days by name as the answers read them: Monday first, joined.</summary>
    private static string CX13aJoined(string[] days) =>
        string.Join(',', days.Select(Enum.Parse<DayOfWeek>).OrderBy(day => ((int)day + 6) % 7));

    private static object CX13aPreviewBody(
        string? experience,
        string[]? days,
        string? goal = "BuildMuscle",
        string? place = null,
        Guid? listingId = null,
        DateOnly? startsOn = null) =>
        new { experience, place, days, goal, listingId, startsOn = startsOn is { } day ? N9c3ADay(day) : null };

    private static async Task<HttpResponseMessage> CX13aPreviewAsync(HttpClient caller, object body)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsJsonAsync(CX13aPreviewUrl, body);
    }

    private static async Task<FirstRunPreviewView> CX13aPreviewedAsync(HttpClient caller, object body)
    {
        var response = await CX13aPreviewAsync(caller, body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<FirstRunPreviewView>(response);
    }

    /// <summary>The week as one comparable value: its program, start, "Start today instead", rule and each session.</summary>
    private static string CX13aWeek(FirstRunWeekView? week) =>
        week is null
            ? "-"
            : $"{week.ListingId} from {N9c3ADay(week.StartsOn)} today:{week.StartTodayApplies} {week.Placing} {week.PlacingVersion}: "
              + string.Join(", ", week.Sessions.Select(session => $"{session.Letter} {session.Name} {N9c3ADay(session.Date)}"));

    private static object CX13aRunAnswers(string experience, string[] days, string goal, string? place = null) =>
        new { experience, place, days, goal };

    private static object CX13aEndBody(
        uint version,
        Guid key,
        object? answers = null,
        Guid? starter = null,
        DateOnly? startsOn = null) =>
        new
        {
            answers,
            starterListingId = starter,
            startsOn = startsOn is { } day ? N9c3ADay(day) : null,
            version,
            idempotencyKey = key,
        };

    private static async Task<HttpResponseMessage> CX13aEndAsync(HttpClient caller, object body)
    {
        await RefreshCsrfAsync(caller);
        return await caller.PostAsJsonAsync(CX13aRunUrl, body);
    }

    /// <summary>An end that stands, answered with the trainee's own profile as it now stands.</summary>
    private static async Task<CX13aSelf> CX13aEndedAsync(HttpClient caller, object body)
    {
        var response = await CX13aEndAsync(caller, body);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<CX13aSelf>(response);
    }

    /// <summary>The first run's end, key and fingerprint as the profile's row holds them.</summary>
    private async Task<CX13aRunRow> CX13aRunOfAsync(Guid clientProfileId)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            """SELECT "FirstRunEndedAtUtc", "RunCommandId", "RunFingerprint" FROM clients."ClientProfiles" WHERE "Id" = @id""";
        command.Parameters.AddWithValue("id", clientProfileId);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.IsTrue(await reader.ReadAsync(), "No such profile.");
        return new CX13aRunRow(
            reader.IsDBNull(0) ? null : reader.GetFieldValue<DateTimeOffset>(0),
            reader.IsDBNull(1) ? null : reader.GetGuid(1),
            reader.IsDBNull(2) ? null : reader.GetString(2));
    }

    /// <summary>A refused end kept nothing: the same version, no answer, no end, no new history row.</summary>
    private async Task CX13aAssertNothingKeptAsync(N9a1Trainee trainee, uint version, List<string> history)
    {
        var self = await CX13aSelfAsync(trainee.Client);
        Assert.AreEqual((version, CX13aNothing), (self.Version, CX13aShape(self.Answers)));
        Assert.AreEqual(new CX13aRunRow(null, null, null), await CX13aRunOfAsync(trainee.ProfileId));
        Assert.HasCount(history.Count, await CX13aHistoryAsync(trainee.ProfileId));
    }

    private sealed record CX13aSelf(Guid Id, uint Version, bool SelfDirected, TraineeAnswersView? Answers, bool FirstRunDue = false);

    private sealed record CX13aRunRow(DateTimeOffset? EndedAt, Guid? Key, string? Fingerprint);

    private sealed record CX13aRunHouse(
        N9c3AHouse House,
        TemplateVersion Starter,
        HouseProgramListingView StarterListing,
        TemplateVersion Paid,
        HouseProgramListingView PaidListing) : IDisposable
    {
        public HttpClient Owner => House.Owner;

        public Guid TenantId => House.TenantId;

        public void Dispose() => House.Dispose();
    }
}
