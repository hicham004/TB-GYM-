using System.Text.Json;
using Microsoft.Extensions.Logging;
using TB.Gym.Modules.Media;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A YouTube or Vimeo video's own title and shape, from the provider's public oEmbed answer (critique B9, MED-015;
/// UI plan R8.1b). TB Gym's server asks it once, as a coach adds a link or as the one-time <c>video-titles</c>
/// command reaches a link missing either (B17), so nothing from the provider loads in anyone's browser before a
/// press (MED-016). The address is built from the checked id on the provider's own host, never from the link the
/// coach pasted; at most 64 KB of the answer is read and only its "title", "width" and "height" are kept. Any
/// failure is "no answer": the link goes without a title and is drawn wide.
/// </summary>
internal sealed class OEmbedVideoTitles(HttpClient httpClient, ILogger<OEmbedVideoTitles> logger) : IExternalVideoTitles
{
    /// <summary>A title is a line of text; an answer past this size is not oEmbed's.</summary>
    internal const int MaximumAnswerBytes = 64 * 1024;

    private static readonly Action<ILogger, ExternalMediaProvider, string, Exception?> LogNoTitle =
        LoggerMessage.Define<ExternalMediaProvider, string>(
            LogLevel.Information,
            new EventId(5520, "ExternalVideoTitleUnavailable"),
            "{Provider} gave no title or shape for a video link ({Reason}); it goes without them.");

    public async Task<ExternalVideoAnswer> FindAsync(
        ExternalMediaProvider provider,
        string externalMediaId,
        CancellationToken cancellationToken)
    {
        if (AnswerAddress(provider, externalMediaId) is not { } address)
        {
            return ExternalVideoAnswer.None;
        }

        try
        {
            using var response = await httpClient.GetAsync(
                address,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                // A private, removed or unlisted-for-embedding video answers 401, 403 or 404.
                LogNoTitle(logger, provider, $"HTTP {(int)response.StatusCode}", null);
                return ExternalVideoAnswer.None;
            }

            if (response.Content.Headers.ContentLength > MaximumAnswerBytes)
            {
                LogNoTitle(logger, provider, "answer too long", null);
                return ExternalVideoAnswer.None;
            }

            var answer = new byte[MaximumAnswerBytes + 1];
            var length = 0;
            await using (var stream = await response.Content.ReadAsStreamAsync(cancellationToken))
            {
                int read;
                while (length < answer.Length &&
                       (read = await stream.ReadAsync(answer.AsMemory(length), cancellationToken)) > 0)
                {
                    length += read;
                }
            }

            if (length > MaximumAnswerBytes)
            {
                LogNoTitle(logger, provider, "answer too long", null);
                return ExternalVideoAnswer.None;
            }

            using var document = JsonDocument.Parse(answer.AsMemory(0, length));
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return ExternalVideoAnswer.None;
            }

            var title = root.TryGetProperty("title", out var text) && text.ValueKind == JsonValueKind.String
                ? text.GetString()
                : null;
            return new ExternalVideoAnswer(
                title,
                ExternalVideoShapes.FromSize(WholeNumber(root, "width"), WholeNumber(root, "height")));
        }
        catch (HttpRequestException exception)
        {
            LogNoTitle(logger, provider, "unreachable", exception);
            return ExternalVideoAnswer.None;
        }
        catch (OperationCanceledException exception) when (!cancellationToken.IsCancellationRequested)
        {
            LogNoTitle(logger, provider, "timed out", exception);
            return ExternalVideoAnswer.None;
        }
        catch (JsonException exception)
        {
            LogNoTitle(logger, provider, "not JSON", exception);
            return ExternalVideoAnswer.None;
        }
    }

    /// <summary>A size the answer gives as a whole number, else null (a string, a fraction, nothing).</summary>
    private static int? WholeNumber(JsonElement answer, string name) =>
        answer.TryGetProperty(name, out var value) &&
        value.ValueKind == JsonValueKind.Number &&
        value.TryGetInt32(out var number)
            ? number
            : null;

    /// <summary>
    /// The provider's oEmbed address for the video. YouTube's is asked with the video's Shorts address: only then
    /// does it give a Short's own upright size (113 by 200; asked with <c>watch?v=</c> it says 200 by 113), while an
    /// ordinary video answers its wide size and the same title either way (measured 2026-11-24, R8.1b). Vimeo's
    /// gives the video's own size for its page MED-016 builds.
    /// </summary>
    internal static Uri? AnswerAddress(ExternalMediaProvider provider, string externalMediaId) => provider switch
    {
        ExternalMediaProvider.YouTube => new Uri(
            "https://www.youtube.com/oembed?format=json&url=" +
            Uri.EscapeDataString("https://www.youtube.com/shorts/" + externalMediaId)),
        ExternalMediaProvider.Vimeo => new Uri(
            "https://vimeo.com/api/oembed.json?url=" +
            Uri.EscapeDataString("https://vimeo.com/" + externalMediaId)),
        _ => null,
    };
}
