using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// A coach's sign-up through its two steps (T2c, D19), for every test class that opens a coaching space: the form,
/// which takes no password and no documents and answers 202 alike for every address, then the emailed link's page,
/// which chooses the password, accepts the documents in force for an owner and signs the person in.
/// </summary>
internal static class CoachSignUp
{
    /// <summary>Posts the coaches' form as the page does, with a fresh antiforgery token.</summary>
    public static async Task<HttpResponseMessage> PostFormAsync(
        HttpClient client,
        string email,
        string displayName,
        string workspaceName,
        string timeZoneId = "Asia/Beirut",
        string defaultCulture = "en-LB",
        string defaultCurrencyCode = "USD",
        string weekStartsOn = "Monday")
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/register/coach", new
        {
            displayName,
            email,
            workspaceName,
            timeZoneId,
            defaultCulture,
            defaultCurrencyCode,
            weekStartsOn,
        });
    }

    /// <summary>
    /// Registers a new address and returns its development confirmation link, which only a new address's answer
    /// carries, and only under the capture adapter.
    /// </summary>
    public static async Task<string> RegisterAsync(
        HttpClient client,
        string email,
        string displayName,
        string workspaceName,
        string timeZoneId = "Asia/Beirut")
    {
        var response = await PostFormAsync(client, email, displayName, workspaceName, timeZoneId);
        await ExpectAsync(response, HttpStatusCode.Accepted);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body.RootElement.GetProperty("developmentConfirmationUrl").GetString()
            ?? throw new AssertFailedException("A new address's registration carried no development confirmation link.");
    }

    /// <summary>
    /// Opens the link's page and confirms as the person does there: the account and code the link carries, the
    /// password chosen (null sends none) and the documents ticked. A confirmation with a password signs the client in.
    /// </summary>
    public static async Task<HttpResponseMessage> ConfirmAsync(
        HttpClient client,
        string confirmationUrl,
        string? password,
        IReadOnlyCollection<Guid>? legalDocumentIds = null)
    {
        await RefreshCsrfAsync(client);
        return await client.PostAsJsonAsync("/api/auth/confirm-email", new
        {
            userId = Guid.Parse(QueryValue(confirmationUrl, "userId")),
            code = QueryValue(confirmationUrl, "code"),
            password,
            legalDocumentIds,
        });
    }

    /// <summary>
    /// Registers a new address and confirms it with the password and documents given: the client ends signed in as
    /// the new owner, with a fresh antiforgery token. Returns the confirmation link it used.
    /// </summary>
    public static async Task<string> RegisterAndConfirmAsync(
        HttpClient client,
        string email,
        string displayName,
        string workspaceName,
        string password,
        IReadOnlyCollection<Guid>? legalDocumentIds = null,
        string timeZoneId = "Asia/Beirut")
    {
        var link = await RegisterAsync(client, email, displayName, workspaceName, timeZoneId);
        await ExpectAsync(await ConfirmAsync(client, link, password, legalDocumentIds), HttpStatusCode.NoContent);
        await RefreshCsrfAsync(client);
        return link;
    }

    /// <summary>A value of the confirmation link's query.</summary>
    public static string QueryValue(string url, string key) =>
        QueryHelpers.ParseQuery(new Uri(url).Query)[key].ToString();

    private static async Task RefreshCsrfAsync(HttpClient client)
    {
        using var csrf = JsonDocument.Parse(await client.GetStringAsync("/api/auth/csrf"));
        client.DefaultRequestHeaders.Remove("X-XSRF-TOKEN");
        client.DefaultRequestHeaders.Add("X-XSRF-TOKEN", csrf.RootElement.GetProperty("token").GetString());
    }

    private static async Task ExpectAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        if (response.StatusCode != expected)
        {
            Assert.Fail($"Expected {(int)expected} but got {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        }
    }
}
