using System.Diagnostics.CodeAnalysis;

namespace TB.Gym.Modules.Media;

/// <summary>
/// A YouTube or Vimeo video's address, as staff paste one, read into its provider and the video's id (the trainee fix
/// plan's CX10a, LIB-007). It follows the web's own reader, <c>parseVideoLink</c> in
/// <c>features/training/exercise-library.models.ts</c>, rule for rule, so the house library's sheet takes the addresses
/// the staff's exercise sheet takes; <see cref="MediaAsset"/> checks the id again when the link is added.
/// </summary>
public sealed record ExternalVideoLink(ExternalMediaProvider Provider, string Id)
{
    private const int YouTubeIdLength = 11;

    private static readonly string[] YouTubeHosts = ["youtube.com", "youtube-nocookie.com", "music.youtube.com"];

    private static readonly string[] YouTubeIdPaths = ["shorts", "embed", "live", "v"];

    /// <summary>
    /// Reads an address: any scheme, or none (then <c>https://</c>); one leading <c>www.</c> or <c>m.</c> dropped from
    /// the host; youtu.be with the id as the path, youtube.com, youtube-nocookie.com and music.youtube.com with the
    /// watch path's <c>v=</c> or the shorts, embed, live and v paths, the id 11 letters, digits, <c>-</c> or <c>_</c>;
    /// vimeo.com and player.vimeo.com with the last path part made of 5 to 12 digits. False for anything else.
    /// </summary>
    public static bool TryRead(string? text, [NotNullWhen(true)] out ExternalVideoLink? link)
    {
        link = null;
        var trimmed = text?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return false;
        }

        if (!Uri.TryCreate(HasScheme(trimmed) ? trimmed : $"https://{trimmed}", UriKind.Absolute, out var address) ||
            string.IsNullOrEmpty(address.Host))
        {
            return false;
        }

        var host = address.Host.ToLowerInvariant();
        if (host.StartsWith("www.", StringComparison.Ordinal))
        {
            host = host[4..];
        }
        else if (host.StartsWith("m.", StringComparison.Ordinal))
        {
            host = host[2..];
        }

        var path = address.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var first = path.Length > 0 ? path[0] : null;
        if (host == "youtu.be")
        {
            return YouTube(first, out link);
        }

        if (YouTubeHosts.Contains(host, StringComparer.Ordinal))
        {
            if (first == "watch")
            {
                return YouTube(QueryValue(address.Query, "v"), out link);
            }

            return first is not null && YouTubeIdPaths.Contains(first, StringComparer.Ordinal)
                ? YouTube(path.Length > 1 ? path[1] : null, out link)
                : false;
        }

        if (host is "vimeo.com" or "player.vimeo.com")
        {
            var id = path.LastOrDefault(part => part.Length is >= 5 and <= 12 && part.All(char.IsAsciiDigit));
            link = id is null ? null : new ExternalVideoLink(ExternalMediaProvider.Vimeo, id);
            return link is not null;
        }

        return false;
    }

    private static bool YouTube(string? id, [NotNullWhen(true)] out ExternalVideoLink? link)
    {
        link = id is { Length: YouTubeIdLength } && id.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_')
            ? new ExternalVideoLink(ExternalMediaProvider.YouTube, id)
            : null;
        return link is not null;
    }

    /// <summary>A scheme and "://" at the start, as the web's <c>/^[a-z][a-z0-9+.-]*:\/\//i</c> finds one.</summary>
    private static bool HasScheme(string text)
    {
        if (text.Length == 0 || !char.IsAsciiLetter(text[0]))
        {
            return false;
        }

        var index = 1;
        while (index < text.Length && (char.IsAsciiLetterOrDigit(text[index]) || text[index] is '+' or '.' or '-'))
        {
            index++;
        }

        return text.AsSpan(index).StartsWith("://", StringComparison.Ordinal);
    }

    /// <summary>
    /// The first value of <paramref name="name"/> in a query, as the web's <c>URLSearchParams.get</c> reads it: pairs
    /// split on <c>&amp;</c>, each at its first <c>=</c>, a plus read as a space, then percent-decoded.
    /// </summary>
    private static string? QueryValue(string query, string name)
    {
        foreach (var pair in query.TrimStart('?').Split('&'))
        {
            if (pair.Length == 0)
            {
                continue;
            }

            var equals = pair.IndexOf('=', StringComparison.Ordinal);
            var key = Decode(equals < 0 ? pair : pair[..equals]);
            if (string.Equals(key, name, StringComparison.Ordinal))
            {
                return equals < 0 ? string.Empty : Decode(pair[(equals + 1)..]);
            }
        }

        return null;
    }

    private static string Decode(string part) => Uri.UnescapeDataString(part.Replace('+', ' '));
}
