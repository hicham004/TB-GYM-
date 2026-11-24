using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Npgsql;
using TB.Gym.Infrastructure.Initialization;
using MediaAssetView = TB.Gym.Modules.Media.MediaAssetView;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// A Short plays upright (UI plan R8.1b, MED-016): a link keeps the shape its provider gave with its title, upright
/// or wide, asked of YouTube with the video's Shorts address (the only one that tells a Short's shape); a provider
/// that gives no size leaves it unknown, which the player draws wide. The grant and the coach's media list carry it,
/// each workspace keeps its own, and the <c>video-titles</c> command fills a missing one once, never changing one a
/// link has.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string R81bShort = "lkqw5Ysf3zA";
    private const string R81bWide = "KEFQyLkDYtI";

    [TestMethod]
    public async Task R81bALinkKeepsTheShapeItsProviderGaveAndItsGrantAndListCarryIt()
    {
        var fake = oEmbed ?? throw new InvalidOperationException("The video title fake is not running.");
        fake.Shorts[R81bShort] = true;
        fake.Titles[R81bShort] = "How to Do a Pull-Up | Proper Form | SEQD";
        fake.Titles[R81bWide] = "Pushup";
        fake.Titles["22439234"] = "Filmed held up";
        fake.VimeoSizes["22439234"] = (1080, 1920);
        fake.Titles["76979871"] = "The Hip Hinge";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "r81b-shape-coach@example.test", "R81b Coach", "R81b Shapes");

        // A Short, asked with its Shorts address, is upright; an ordinary video wide.
        var pullUp = await R51bAddLinkOkAsync(coach, R81bShort, "Pull-up");
        Assert.AreEqual(("How to Do a Pull-Up | Proper Form | SEQD", (string?)"Upright"), (pullUp.ExternalTitle, R81bShape(pullUp)));
        CollectionAssert.Contains(
            fake.Asked.ToArray(),
            $"https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fshorts%2F{R81bShort}");
        Assert.IsFalse(fake.Asked.Any(address => address.Contains("watch%3Fv%3D", StringComparison.Ordinal)), "Never the watch address, which calls a Short wide.");
        var pushUp = await R51bAddLinkOkAsync(coach, R81bWide, "Push-up");
        Assert.AreEqual("Wide", R81bShape(pushUp));

        // Vimeo gives a video's own size: one filmed on a phone held up is upright, an ordinary one wide.
        var heldUp = await R81bAddVimeoAsync(coach, "22439234", "Held up");
        var hinge = await R81bAddVimeoAsync(coach, "76979871", "Hinge");
        Assert.AreEqual(("Upright", "Wide"), (R81bShape(heldUp), R81bShape(hinge)));

        // A provider that gives no size, a size in words, or no answer at all: the shape is unknown, drawn wide,
        // and the title is kept where there is one.
        var sizeless = await R51bAddLinkOkAsync(coach, OEmbedFake.NoSizeId, "Sizeless demo");
        var worded = await R51bAddLinkOkAsync(coach, OEmbedFake.WordSizeId, "Worded demo");
        var silent = await R51bAddLinkOkAsync(coach, OEmbedFake.NotFoundId, "Silent demo");
        Assert.AreEqual(
            ("Sizeless", (string?)null, "Worded", (string?)null, (string?)null, (string?)null),
            (sizeless.ExternalTitle, R81bShape(sizeless), worded.ExternalTitle, R81bShape(worded), silent.ExternalTitle, R81bShape(silent)));

        // The coach's media list and each grant carry it; an upload's grant names none.
        foreach (var (link, shape) in new (MediaAssetView Link, string? Shape)[] { (pullUp, "Upright"), (pushUp, "Wide"), (heldUp, "Upright"), (hinge, "Wide"), (sizeless, null) })
        {
            Assert.AreEqual(shape, (await R81bListedAsync(coach, link.Id)).Shape, link.ExternalMediaId);
            Assert.AreEqual(shape, await R81bGrantedShapeAsync(coach, link.Id), link.ExternalMediaId);
        }

        var upload = await UploadJpegAsync(coach);
        Assert.IsNull(await R81bGrantedShapeAsync(coach, upload.Id));

        // Adding a link again fills a shape it lacks; one it has stays, even when the provider says otherwise now.
        fake.Titles[OEmbedFake.NotFoundId] = "Found at last";
        fake.Shorts[OEmbedFake.NotFoundId] = true;
        var found = await R51bAddLinkOkAsync(coach, OEmbedFake.NotFoundId, "Again");
        Assert.AreEqual((silent.Id, "Found at last", (string?)"Upright"), (found.Id, found.ExternalTitle, R81bShape(found)));
        fake.Shorts[R81bWide] = true;
        var asked = fake.Asked.Count;
        Assert.AreEqual("Wide", R81bShape(await R51bAddLinkOkAsync(coach, R81bWide, "Push-up again")));
        Assert.HasCount(asked, fake.Asked, "A link with its title and shape is not asked about again.");

        // Only a link holds a shape, and only one of the two the player draws.
        var onUpload = await Assert.ThrowsExactlyAsync<PostgresException>(() => B9ExecuteAsync(
            "UPDATE media.\"Assets\" SET \"ExternalShape\" = 'Wide' WHERE \"Id\" = @id", upload.Id));
        Assert.AreEqual("CK_MediaAssets_ExternalShape", onUpload.ConstraintName);
        var unknown = await Assert.ThrowsExactlyAsync<PostgresException>(() => B9ExecuteAsync(
            "UPDATE media.\"Assets\" SET \"ExternalShape\" = 'Square' WHERE \"Id\" = @id", hinge.Id));
        Assert.AreEqual("CK_MediaAssets_ExternalShape", unknown.ConstraintName);
    }

    [TestMethod]
    public async Task R81bAnotherWorkspacesLinkToTheSameVideoKeepsItsOwnShape()
    {
        var fake = oEmbed ?? throw new InvalidOperationException("The video title fake is not running.");
        using var stranger = CreateClient();
        await RegisterCoachAsync(stranger, "r81b-stranger@example.test", "R81b Stranger", "R81b Stranger Gym");
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "r81b-own-coach@example.test", "R81b Coach", "R81b Own Gym");

        // The other workspace added the Short while YouTube said nothing; this one adds it once YouTube answers.
        var theirs = await R51bAddLinkOkAsync(stranger, "ShortVid002", "Their pull-up");
        fake.Shorts["ShortVid002"] = true;
        fake.Titles["ShortVid002"] = "A Short";
        var ours = await R51bAddLinkOkAsync(coach, "ShortVid002", "Our pull-up");
        Assert.AreEqual(("Upright", (string?)null), (R81bShape(ours), R81bShape(theirs)));

        // Their row, list and grant are as they were; neither workspace reaches the other's link.
        Assert.AreEqual(((string?)null, (string?)null), await R81bListedAsync(stranger, theirs.Id));
        Assert.IsNull(await R81bGrantedShapeAsync(stranger, theirs.Id));
        Assert.AreEqual(1, await R81bRowCountAsync("\"Id\" = @id AND \"ExternalShape\" IS NULL AND \"ExternalTitle\" IS NULL", theirs.Id));
        await RefreshCsrfAsync(stranger);
        Assert.AreEqual(HttpStatusCode.NotFound, (await stranger.PostAsync($"/api/media/{ours.Id}/access", null)).StatusCode);
        await RefreshCsrfAsync(coach);
        Assert.AreEqual(HttpStatusCode.NotFound, (await coach.PostAsync($"/api/media/{theirs.Id}/access", null)).StatusCode);

        // The job fills theirs in their own row, and ours stays as it was.
        var before = await R81bRowAsync(ours.Id);
        using var output = new StringWriter();
        Assert.AreEqual(0, await VideoTitlesCommand.RunAsync(RequiredFactory.Services, [VideoTitlesCommand.Name], output));
        StringAssert.Contains(output.ToString(), "Video links missing a title or shape: 1");
        Assert.AreEqual(("A Short", "Upright"), await R81bListedAsync(stranger, theirs.Id));
        Assert.AreEqual(before, await R81bRowAsync(ours.Id));
    }

    [TestMethod]
    public async Task R81bTheJobFillsOnlyAMissingShapeOrTitleAndASecondRunChangesNothing()
    {
        var fake = oEmbed ?? throw new InvalidOperationException("The video title fake is not running.");
        fake.Titles["OldShort001"] = "An old Short";
        fake.Titles["OldWide0001"] = "An old video";
        fake.Titles["HasBoth0001"] = "Has both";
        using var coach = CreateClient();
        await RegisterCoachAsync(coach, "r81b-job-coach@example.test", "R81b Coach", "R81b Job");

        // Links from before R8.1b have a title and no shape; one whose provider gave a shape and no title; one with
        // both; one whose provider gives no size; and an upload.
        var oldShort = await R51bAddLinkOkAsync(coach, "OldShort001", "Old Short");
        var oldWide = await R51bAddLinkOkAsync(coach, "OldWide0001", "Old wide");
        var shapeOnly = await R51bAddLinkOkAsync(coach, "ShapeOnly01", "Shape only");
        var both = await R51bAddLinkOkAsync(coach, "HasBoth0001", "Both");
        var sizeless = await R51bAddLinkOkAsync(coach, OEmbedFake.NoSizeId, "Sizeless");
        await UploadJpegAsync(coach);
        await B9ExecuteAsync("UPDATE media.\"Assets\" SET \"ExternalShape\" = NULL WHERE \"Id\" = @id", oldShort.Id);
        await B9ExecuteAsync("UPDATE media.\"Assets\" SET \"ExternalShape\" = NULL WHERE \"Id\" = @id", oldWide.Id);
        await B9ExecuteAsync("UPDATE media.\"Assets\" SET \"ExternalShape\" = 'Wide' WHERE \"Id\" = @id", shapeOnly.Id);

        // Meanwhile YouTube renamed the videos, the one with a shape among them became a Short as YouTube says,
        // and the one with both too: neither the titles nor the shapes a link has change.
        fake.Shorts["OldShort001"] = true;
        fake.Titles["OldShort001"] = "Renamed Short";
        fake.Titles["OldWide0001"] = "Renamed video";
        fake.Titles["ShapeOnly01"] = "Its own title";
        fake.Shorts["ShapeOnly01"] = true;
        fake.Shorts["HasBoth0001"] = true;
        var before = await R81bRowsAsync();
        var asked = fake.Asked.Count;

        using (var output = new StringWriter())
        {
            Assert.AreEqual(0, await VideoTitlesCommand.RunAsync(RequiredFactory.Services, [VideoTitlesCommand.Name], output));
            Assert.AreEqual(
                string.Join(
                    Environment.NewLine,
                    "Video links missing a title or shape: 4",
                    "Given what they lacked: 3",
                    "Left as they are: 1",
                    "A video that is gone or private stays as it is. Running this again asks about these once more, " +
                    "which fills in any whose provider could not say just now.",
                    string.Empty),
                output.ToString());
        }

        Assert.AreEqual(4, fake.Asked.Count - asked);
        Assert.IsFalse(fake.Asked.Skip(asked).Any(address => address.Contains("HasBoth0001", StringComparison.Ordinal)));
        Assert.AreEqual(("An old Short", "Upright"), await R81bListedAsync(coach, oldShort.Id));
        Assert.AreEqual(("An old video", "Wide"), await R81bListedAsync(coach, oldWide.Id));
        Assert.AreEqual(("Its own title", "Wide"), await R81bListedAsync(coach, shapeOnly.Id));
        Assert.AreEqual(("Has both", "Wide"), await R81bListedAsync(coach, both.Id));
        Assert.AreEqual(("Sizeless", (string?)null), await R81bListedAsync(coach, sizeless.Id));
        var after = await R81bRowsAsync();
        Assert.HasCount(3, before.Keys.Where(id => before[id] != after[id]));

        // A second run asks only about the link whose provider gives no size, and changes nothing.
        asked = fake.Asked.Count;
        using (var second = new StringWriter())
        {
            Assert.AreEqual(0, await VideoTitlesCommand.RunAsync(RequiredFactory.Services, [VideoTitlesCommand.Name], second));
            StringAssert.Contains(second.ToString(), "Video links missing a title or shape: 1");
            StringAssert.Contains(second.ToString(), "Given what they lacked: 0");
        }

        Assert.AreEqual(1, fake.Asked.Count - asked);
        CollectionAssert.AreEquivalent(after, await R81bRowsAsync());
    }

    private static async Task<MediaAssetView> R81bAddVimeoAsync(HttpClient coach, string videoId, string title)
    {
        await RefreshCsrfAsync(coach);
        var response = await coach.PostAsJsonAsync("/api/media/external", new { title, provider = "Vimeo", externalMediaId = videoId });
        await AssertStatusAsync(response, HttpStatusCode.OK);
        return await ReadSlicePayloadAsync<MediaAssetView>(response);
    }

    private static string? R81bShape(MediaAssetView view) => view.ExternalShape?.ToString();

    /// <summary>What the coach's media list says of a link: its provider's title and its shape, as the JSON has them.</summary>
    private static async Task<(string? ExternalTitle, string? Shape)> R81bListedAsync(HttpClient coach, Guid id)
    {
        using var list = JsonDocument.Parse(await coach.GetStringAsync("/api/media?skip=0&take=100"));
        var row = list.RootElement.GetProperty("items").EnumerateArray()
            .Single(item => item.GetProperty("id").GetGuid() == id);
        return (row.GetProperty("externalTitle").GetString(), row.GetProperty("externalShape").GetString());
    }

    /// <summary>The shape a grant names, as the JSON has it.</summary>
    private static async Task<string?> R81bGrantedShapeAsync(HttpClient client, Guid id)
    {
        await RefreshCsrfAsync(client);
        var response = await client.PostAsync($"/api/media/{id}/access", null);
        await AssertStatusAsync(response, HttpStatusCode.OK);
        var grant = await response.Content.ReadFromJsonAsync<JsonElement>();
        return grant.GetProperty("externalShape").GetString();
    }

    /// <summary>Every media row as the database holds it, its row version among the rest, so that any write shows.</summary>
    private async Task<Dictionary<Guid, string>> R81bRowsAsync()
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText =
            "SELECT \"Id\", concat_ws(' | ', \"Title\", \"ExternalTitle\", \"ExternalShape\", \"Status\", \"UpdatedAtUtc\"::text, xmin::text) FROM media.\"Assets\"";
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new Dictionary<Guid, string>();
        while (await reader.ReadAsync())
        {
            rows[reader.GetGuid(0)] = reader.GetString(1);
        }

        return rows;
    }

    private async Task<string> R81bRowAsync(Guid id) => (await R81bRowsAsync())[id];

    private async Task<long> R81bRowCountAsync(string condition, Guid id)
    {
        await using var connection = new NpgsqlConnection(RequiredDatabaseConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT count(*) FROM media.\"Assets\" WHERE {condition}";
        command.Parameters.AddWithValue("id", id);
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
