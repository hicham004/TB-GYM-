using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX13a1, a trainee's answers on the server (CLI-032), against PostgreSQL: a self-directed
/// trainee of the house off Max changes their five answers and taps "I want one" under the rules, each refusal changing
/// nothing; the place is taken only once a start-here program at home is offered; a followed starter stays untouched;
/// only the house's own trainee off Max reaches the two routes; their named coach reads the answers and no other staff
/// do; and the database refuses what the rules refuse, whoever writes. No answer reaches a log line. Every name and
/// address here is invented.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX13aAnswersUrl = "/api/client-profile/me/answers";

    private const string CX13aHomeUrl = "/api/client-profile/me/home-program";

    private const string CX13aSelfUrl = "/api/client-profile/me";

    private const string CX13aGymStarter = "CX13a Gym Starter";

    private const string CX13aHomeStarter = "CX13a Home Starter";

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
        Assert.AreEqual("Monday,Thursday", CX13aShape((await CX13aSelfAsync(talia.Client)).Answers).Days);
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

    private sealed record CX13aSelf(Guid Id, uint Version, bool SelfDirected, TraineeAnswersView? Answers);
}
