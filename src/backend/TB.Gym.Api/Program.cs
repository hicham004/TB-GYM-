using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using TB.Gym.Api;
using TB.Gym.Infrastructure;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.CheckIns;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Messaging;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.PlatformBilling;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.Modules.Website;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Progress;
using TB.Gym.SharedKernel;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(options =>
{
    options.TimestampFormat = "yyyy-MM-ddTHH:mm:ss.fffZ";
    options.UseUtcTimestamp = true;
});

builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.AddTbGymRealtimeMessaging();
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(
        new JsonStringEnumConverter(namingPolicy: null, allowIntegerValues: false)));
builder.Services.AddTbGymInfrastructure(builder.Configuration, builder.Environment);

// `demo-workspace` walks a clock through the past while it builds the demo, so that clock has to be
// in place before the host is built. Development only; the command refuses anywhere else.
if (DemoWorkspaceCommand.IsInvocation(args) && builder.Environment.IsDevelopment())
{
    builder.Services.AddDemoWorkspaceClock();
}

var app = builder.Build();

// `platform-admin grant|revoke|list` runs against this deployment's database and exits without
// serving anything: the only way the global platform-admin role is ever granted (ADR 0028), and with
// `platform-admin house` the only way a coaching space is marked as the house (ADR 0041).
if (PlatformAdminCommand.IsInvocation(args))
{
    return await PlatformAdminCommand.RunAsync(app.Services, args, Console.Out);
}

// `house-library <the house's slug> <sheet.csv> [--dry-run]` loads a library of clips into the house's exercise library
// alone, through the services the coach's screens use, then exits (LIB-007).
if (HouseLibraryCommand.IsInvocation(args))
{
    return await HouseLibraryCommand.RunAsync(app.Services, args, Console.Out);
}

// `send-test-email you@example.com` proves the configured provider accepts mail, then exits.
if (SendTestEmailCommand.IsInvocation(args))
{
    return await SendTestEmailCommand.RunAsync(app.Services, args, Console.Out);
}

// `video-titles` asks YouTube or Vimeo once for every video link missing its title or shape, then exits (B17, R8.1b).
if (VideoTitlesCommand.IsInvocation(args))
{
    return await VideoTitlesCommand.RunAsync(app.Services, args, Console.Out);
}

// `demo-workspace` fills a development database with the Atlas Performance demo, then exits.
if (DemoWorkspaceCommand.IsInvocation(args))
{
    return await DemoWorkspaceCommand.RunAsync(app.Services, args, Console.Out);
}

app.UseExceptionHandler();
// Forwarded headers from the configured edge and from nobody else, or — when no edge is configured —
// not at all. First in the pipeline, because everything after it that reads a client address or a
// scheme must read the corrected one: the per-address rate limiters, HTTPS redirection, and every
// log line that names a caller.
app.UseTbGymForwardedHeaders();
app.UseTbGymSecurityHeaders();
// Before authentication, so a hub handshake from a disallowed origin is refused before a cookie is
// decoded. A WebSocket upgrade is not protected by the same-origin policy, so this is the check that
// stops another site opening an authenticated socket as the signed-in user.
app.UseTbGymMessagingHubOrigin();
app.UseRequestLocalization();

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

// Before authorization: a plain link to the trainee's calendar file names its workspace in the address, since a link
// cannot send X-Tenant-Id; the tenant check verifies it as it verifies the header (NOT-037).
app.UseTbGymCalendarLinkTenant();
app.UseAuthentication();

// After authentication, deliberately. The per-actor policies partition on the signed-in user, and
// running the limiter first left `HttpContext.User` unauthenticated, so every authenticated write
// silently fell back to a source-address partition. Placed before platform access and
// authorization so a rejected request still costs nothing but the cookie decode.
app.UseRateLimiter();
app.UseTbGymPlatformAccess();
app.UseAuthorization();
// After authorization, so no body is read before the request is let in: text PostgreSQL cannot store
// (a NUL in a query value or a JSON string) is refused as a 400 naming the field (audit SEC-2).
app.UseTbGymStorableText();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
}

app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("live"),
    ResponseWriter = WriteHealthResponseAsync,
}).AllowAnonymous();

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("ready"),
    ResponseWriter = WriteHealthResponseAsync,
}).AllowAnonymous();

app.MapGet("/api/system/status", (
    IClock clock,
    IEmailDeliveryStatus email,
    IObjectStorage mediaStorage,
    IMediaScanner mediaScanner) => Results.Ok(new SystemStatusResponse(
    "TB Gym API",
    "Modular Monolith",
    ".NET 10",
    clock.UtcNow,
    email.IsAvailable,
    mediaStorage.IsAvailable && mediaScanner.IsAvailable)))
.AllowAnonymous()
.WithName("GetSystemStatus")
.WithTags("System")
.Produces<SystemStatusResponse>();

app.MapIdentityModule();
app.MapLegalConsentEndpoints();
app.MapCoachCertificateEndpoints();
app.MapAccountClosureEndpoints();
app.MapTenancyModule();
app.MapInvitationsModule();
app.MapClientsModule();
app.MapSubscriptionsModule();
// A person's authoring and logging: every write of these modules counts against the routine limit
// unless its route names a stricter policy (audit INV-10, ARCHITECTURE section 6). The routes of the
// other modules each name theirs.
var routineWrites = app.MapGroup(string.Empty).RequireRateLimitingOnWrites(RateLimitPolicies.RoutineWrite);
routineWrites.MapExerciseLibraryModule();
routineWrites.MapStrengthModule();
routineWrites.MapTrainingModule();
routineWrites.MapNutritionModule();
routineWrites.MapProgressModule();
app.MapCheckInsModule();
app.MapCheckInResponses();
app.MapMediaModule();
app.MapMessagingModule();
app.MapNotificationsModule();
app.MapPlatformBillingModule();
app.MapWebsiteModule();
app.MapTbGymChatHub();
app.LogRealtimeTopology();

await app.InitializeDatabaseAsync();
await app.RunAsync();
return 0;

static Task WriteHealthResponseAsync(HttpContext context, HealthReport report)
{
    context.Response.ContentType = "application/json";
    var response = new
    {
        status = report.Status.ToString(),
        checks = report.Entries.ToDictionary(
            entry => entry.Key,
            entry => new
            {
                status = entry.Value.Status.ToString(),
                description = entry.Value.Description,
            }),
    };

    return context.Response.WriteAsync(JsonSerializer.Serialize(response));
}

public partial class Program;
