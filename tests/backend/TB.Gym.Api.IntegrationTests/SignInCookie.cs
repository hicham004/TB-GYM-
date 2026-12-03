using System.Globalization;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The sign-in cookie an answer sets (CLI-019): a kept sign-in carries its own date, a browser session none. Moved out
/// of A2SessionTests by the trainee fix plan's CX08a, whose confirmations make both kinds too.
/// </summary>
internal static class SignInCookie
{
    public const string Name = "tb-gym.auth";

    /// <summary>The sign-in cookie the answer set, or null when it set none.</summary>
    public static string? Find(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var cookies)
            ? cookies.FirstOrDefault(cookie => cookie.StartsWith(Name + "=", StringComparison.Ordinal))
            : null;

    /// <summary>The sign-in cookie the answer set; fails when it set none.</summary>
    public static string Of(HttpResponseMessage response) =>
        Find(response) ?? throw new AssertFailedException("The answer did not set the sign-in cookie.");

    /// <summary>A kept sign-in: the cookie carries a date about <paramref name="expected"/>.</summary>
    public static void AssertExpiresAbout(HttpResponseMessage response, DateTimeOffset expected)
    {
        var expires = Of(response)
            .Split(';', StringSplitOptions.TrimEntries)
            .FirstOrDefault(part => part.StartsWith("expires=", StringComparison.OrdinalIgnoreCase))
            ?? throw new AssertFailedException("A kept sign-in must carry its own date.");
        var date = DateTimeOffset.Parse(expires["expires=".Length..], CultureInfo.InvariantCulture);
        Assert.IsTrue(
            (date - expected).Duration() < TimeSpan.FromMinutes(1),
            $"The cookie ends {date:u}; expected about {expected:u}.");
    }

    /// <summary>A browser session: the cookie is set with no date, so the browser drops it when it closes.</summary>
    public static void AssertBrowserSession(HttpResponseMessage response, string? message = null) =>
        Assert.IsFalse(
            Of(response).Contains("expires=", StringComparison.OrdinalIgnoreCase),
            message ?? "The sign-in must stay a browser session.");
}
