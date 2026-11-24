using TB.Gym.Modules.Media;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// A video link's shape (UI plan R8.1b, MED-016): upright when its provider says it is taller than wide, wide
/// otherwise, unknown when the provider gave no size; a link keeps the first shape and title it was given, and an
/// upload never has one.
/// </summary>
[TestClass]
public sealed class R81bVideoShapeDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("81b81b81-0000-0000-0000-000000000001");
    private static readonly Guid OwnerId = Guid.Parse("81b81b81-0000-0000-0000-000000000002");

    [TestMethod]
    public void R81bTheProvidersSizeSaysUprightOnlyWhenTallerThanWide()
    {
        // As YouTube answered on 2026-11-24: a Short asked with its Shorts address, an ordinary video, an old 4:3 one;
        // and Vimeo's own sizes, a video filmed on a phone held up among them.
        Assert.AreEqual(ExternalVideoShape.Upright, ExternalVideoShapes.FromSize(113, 200));
        Assert.AreEqual(ExternalVideoShape.Wide, ExternalVideoShapes.FromSize(200, 113));
        Assert.AreEqual(ExternalVideoShape.Wide, ExternalVideoShapes.FromSize(200, 150));
        Assert.AreEqual(ExternalVideoShape.Wide, ExternalVideoShapes.FromSize(426, 240));
        Assert.AreEqual(ExternalVideoShape.Upright, ExternalVideoShapes.FromSize(1080, 1920));

        // A square video shows whole in a wide frame.
        Assert.AreEqual(ExternalVideoShape.Wide, ExternalVideoShapes.FromSize(480, 480));

        // No size, half a size, or a size that is no size is no shape: the player draws it wide.
        foreach (var (width, height) in new (int?, int?)[] { (null, null), (113, null), (null, 200), (0, 200), (113, 0), (-113, 200), (113, -200) })
        {
            Assert.IsNull(ExternalVideoShapes.FromSize(width, height), $"{width} by {height}");
        }
    }

    [TestMethod]
    public void R81bALinkKeepsTheFirstShapeItIsGivenAndNeverAnUnknownOne()
    {
        var link = Link();
        Assert.IsNull(link.ExternalShape);
        Assert.IsTrue(link.LacksProviderAnswer());

        Assert.IsFalse(link.TakeExternalShape(null), "A provider that said nothing leaves it unknown.");
        Assert.IsFalse(link.TakeExternalShape((ExternalVideoShape)7), "Only the two shapes the player draws.");
        Assert.IsNull(link.ExternalShape);

        Assert.IsTrue(link.TakeExternalShape(ExternalVideoShape.Upright));
        Assert.IsFalse(link.TakeExternalShape(ExternalVideoShape.Wide), "The first shape stands.");
        Assert.AreEqual(ExternalVideoShape.Upright, link.ExternalShape);
    }

    [TestMethod]
    public void R81bAProvidersAnswerFillsOnlyWhatALinkLacks()
    {
        // Nothing said, nothing taken.
        var link = Link();
        Assert.IsFalse(link.TakeProviderAnswer(ExternalVideoAnswer.None));

        // A title without a size, then the size from a later answer whose title changed meanwhile.
        Assert.IsTrue(link.TakeProviderAnswer(new ExternalVideoAnswer("How to Do a Pull-Up", null)));
        Assert.IsTrue(link.LacksProviderAnswer());
        Assert.IsTrue(link.TakeProviderAnswer(new ExternalVideoAnswer("Renamed on YouTube", ExternalVideoShape.Upright)));
        Assert.AreEqual(("How to Do a Pull-Up", ExternalVideoShape.Upright), (link.ExternalTitle, link.ExternalShape));
        Assert.IsFalse(link.LacksProviderAnswer());

        // With both, a later answer changes nothing.
        Assert.IsFalse(link.TakeProviderAnswer(new ExternalVideoAnswer("Another", ExternalVideoShape.Wide)));
        Assert.AreEqual(("How to Do a Pull-Up", ExternalVideoShape.Upright), (link.ExternalTitle, link.ExternalShape));

        // A shape alone is taken too, for a video whose provider gives no title.
        var untitled = Link();
        Assert.IsTrue(untitled.TakeProviderAnswer(new ExternalVideoAnswer("   ", ExternalVideoShape.Wide)));
        Assert.AreEqual(((string?)null, (ExternalVideoShape?)ExternalVideoShape.Wide), (untitled.ExternalTitle, untitled.ExternalShape));
    }

    [TestMethod]
    public void R81bAnUploadHasNoShapeFromAProvider()
    {
        var upload = MediaAsset.RegisterUpload(
            TenantId,
            OwnerId,
            "Back squat",
            MediaKind.Video,
            "squat.mp4",
            "video/mp4",
            "video/mp4",
            1_024,
            new string('c', 64),
            new StorageObjectLocator(TenantId, MediaStorageLocations.LocalV1, $"{TenantId:N}/squat"));

        Assert.ThrowsExactly<InvalidOperationException>(() => upload.TakeExternalShape(ExternalVideoShape.Upright));
        Assert.ThrowsExactly<InvalidOperationException>(() =>
            upload.TakeProviderAnswer(new ExternalVideoAnswer("Back squat", ExternalVideoShape.Wide)));
        Assert.IsNull(upload.ExternalShape);
    }

    private static MediaAsset Link() =>
        MediaAsset.RegisterExternalEmbed(TenantId, OwnerId, "Pull-up", ExternalMediaProvider.YouTube, "lkqw5Ysf3zA");
}
