using System.Globalization;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Keeps a test that takes today's date from the real clock from running across midnight in Beirut, the zone its
/// workspaces keep. Such a test freezes the API's clock when it starts and asks for today again later; with midnight in
/// between, the program it sets up starts tomorrow for the API (CI, 26 Dec 2026, 22:00 UTC). So a test about to start
/// just before midnight waits for the new day first, at most once a day and never longer than the slowest test needs.
/// </summary>
[TestClass]
public sealed class WorkspaceMidnight
{
    // The slowest of these tests has taken 105 seconds on GitHub's runner.
    private static readonly TimeSpan LongestTest = TimeSpan.FromMinutes(3);

    [TestMethod]
    [DataRow("2026-12-26T21:56:59Z", 0, DisplayName = "in winter, with time for the longest test")]
    [DataRow("2026-12-26T21:57:00Z", 181, DisplayName = "in winter, without it")]
    [DataRow("2026-12-26T21:59:56Z", 5, DisplayName = "in winter, seconds before midnight")]
    [DataRow("2026-12-26T22:00:00Z", 0, DisplayName = "in winter, on the new day")]
    [DataRow("2026-07-26T20:59:56Z", 5, DisplayName = "in summer, seconds before midnight")]
    [DataRow("2026-07-26T21:59:56Z", 0, DisplayName = "in summer, an hour into the new day")]
    public void ATestWaitsOnlyWhenMidnightIsTooClose(string now, int seconds) =>
        Assert.AreEqual(TimeSpan.FromSeconds(seconds), WaitFrom(DateTimeOffset.Parse(now, CultureInfo.InvariantCulture)));

    internal static Task StayClearAsync() => Task.Delay(WaitFrom(DateTimeOffset.UtcNow));

    private static TimeSpan WaitFrom(DateTimeOffset now)
    {
        var local = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut")).DateTime;
        var left = local.Date.AddDays(1) - local;
        return left <= LongestTest ? left + TimeSpan.FromSeconds(1) : TimeSpan.Zero;
    }
}
