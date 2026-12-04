using TB.Gym.Modules.Media;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX10a: the server's reader of a YouTube or Vimeo address, which follows the web's
/// <c>parseVideoLink</c> rule for rule. The first test is that function's own block in
/// <c>exercise-library.models.spec.ts</c>, copied; the others pin each rule the web applies.
/// </summary>
[TestClass]
public sealed class ExternalVideoLinkDomainTests
{
    [TestMethod]
    public void CX10aTheReaderFindsTheVideoInTheLinksCoachesCopyAsTheWebDoes()
    {
        Assert.AreEqual(YouTube("dQw4w9WgXcQ"), Read("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42"));
        Assert.AreEqual(YouTube("dQw4w9WgXcQ"), Read("youtu.be/dQw4w9WgXcQ"));
        Assert.AreEqual(YouTube("dQw4w9WgXcQ"), Read("https://youtube.com/shorts/dQw4w9WgXcQ"));
        Assert.AreEqual(YouTube("dQw4w9WgXcQ"), Read("https://m.youtube.com/embed/dQw4w9WgXcQ"));
        Assert.AreEqual(Vimeo("123456789"), Read("https://vimeo.com/channels/staff/123456789"));
        Assert.AreEqual(Vimeo("76979871"), Read("https://player.vimeo.com/video/76979871"));
        Assert.IsNull(Read("https://www.youtube.com/watch?v=short"));
        Assert.IsNull(Read("https://example.com/watch?v=dQw4w9WgXcQ"));
        Assert.IsNull(Read("not a link"));
    }

    [TestMethod]
    public void CX10aEachOfTheWebsRulesHoldsOnTheServer()
    {
        foreach (var (text, expected) in new (string Text, ExternalVideoLink? Expected)[]
                 {
                     // Any scheme, or none; the cell's spaces trimmed.
                     ("  http://youtu.be/dQw4w9WgXcQ  ", YouTube("dQw4w9WgXcQ")),
                     ("HTTPS://WWW.YOUTUBE.COM/watch?v=dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("vimeo.com/76979871", Vimeo("76979871")),

                     // The four YouTube hosts, and one leading www. or m. dropped, never two.
                     ("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x", YouTube("dQw4w9WgXcQ")),
                     ("https://www.music.youtube.com/watch?v=dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("https://m.youtu.be/dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("https://www.m.youtube.com/watch?v=dQw4w9WgXcQ", null),
                     ("https://studio.youtube.com/watch?v=dQw4w9WgXcQ", null),
                     ("https://youtube.com.example/watch?v=dQw4w9WgXcQ", null),

                     // The watch path's v=, as a query reads it (the first one, a plus a space, percent-decoded), and
                     // the shorts, embed, live and v paths; nothing else, and the path's words in their case.
                     ("https://youtube.com/watch?v=dQw4w9WgXcQ&v=aBcDeFgHiJk", YouTube("dQw4w9WgXcQ")),
                     ("https://youtube.com/watch?v=dQw4w9WgXc%51", YouTube("dQw4w9WgXcQ")),
                     ("https://youtube.com/watch?v=dQw4w9WgXc+", null),
                     ("https://youtube.com/watch", null),
                     ("https://youtube.com/watch?vv=dQw4w9WgXcQ", null),
                     ("https://youtube.com/live/Xyz_123-abC?si=share", YouTube("Xyz_123-abC")),
                     ("https://youtube.com/v/dQw4w9WgXcQ", YouTube("dQw4w9WgXcQ")),
                     ("https://youtube.com/shorts/", null),
                     ("https://youtube.com/Shorts/dQw4w9WgXcQ", null),
                     ("https://youtube.com/Watch?v=dQw4w9WgXcQ", null),
                     ("https://youtube.com/playlist?list=dQw4w9WgXcQ", null),
                     ("https://youtube.com/@coach", null),

                     // An id of exactly 11 letters, digits, - and _.
                     ("youtu.be/dQw4w9WgXc", null),
                     ("youtu.be/dQw4w9WgXcQQ", null),
                     ("youtu.be/dQw4w9WgX.Q", null),
                     ("youtu.be/dQw4w9WgXé", null),
                     ("youtu.be/", null),

                     // Vimeo: the last path part made of 5 to 12 digits, which may stand before an unlisted video's key.
                     ("https://vimeo.com/123456789/abcdef1234", Vimeo("123456789")),
                     ("https://vimeo.com/12345", Vimeo("12345")),
                     ("https://vimeo.com/123456789012", Vimeo("123456789012")),
                     ("https://vimeo.com/1234", null),
                     ("https://vimeo.com/1234567890123", null),
                     ("https://vimeo.com/staff", null),
                     ("https://vimeo.com/١٢٣٤٥٦٧", null),
                     ("https://example.vimeo.com/76979871", null),

                     // Not an address at all.
                     (string.Empty, null),
                     ("   ", null),
                     ("javascript:alert(1)", null),
                     ("dQw4w9WgXcQ", null),
                 })
        {
            Assert.AreEqual(expected, Read(text), text);
        }

        Assert.IsFalse(ExternalVideoLink.TryRead(null, out var none));
        Assert.IsNull(none);
    }

    [TestMethod]
    public void CX10aAReadIdIsOneTheMediaAssetTakes()
    {
        var link = Read("https://youtube.com/shorts/Xyz_123-abC")!;
        var asset = MediaAsset.RegisterExternalEmbed(Guid.NewGuid(), Guid.NewGuid(), "Deadlift (library link)", link.Provider, link.Id);
        Assert.AreEqual((ExternalMediaProvider.YouTube, "Xyz_123-abC"), (asset.ExternalProvider!.Value, asset.ExternalMediaId));
    }

    private static ExternalVideoLink? Read(string text) => ExternalVideoLink.TryRead(text, out var link) ? link : null;

    private static ExternalVideoLink YouTube(string id) => new(ExternalMediaProvider.YouTube, id);

    private static ExternalVideoLink Vimeo(string id) => new(ExternalMediaProvider.Vimeo, id);
}
