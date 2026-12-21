using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Infrastructure.Health;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Infrastructure.Security;
using TB.Gym.Modules.CheckIns;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Messaging;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.PlatformBilling;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Progress;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddTbGymInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var connectionString = configuration.GetConnectionString("Database");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("ConnectionStrings:Database must be configured.");
        }

        if (environment.IsProduction())
        {
            ProductionSettingsGuard.EnsureNoDevelopmentSettings(configuration);
        }

        services.AddHttpContextAccessor();
        services.AddSingleton<IClock, SystemClock>();
        services.AddScoped<ICurrentUser, HttpCurrentUser>();
        services.AddScoped<TenantContext>();
        services.AddScoped<ITenantContext>(provider => provider.GetRequiredService<TenantContext>());
        services.AddScoped<IMutableTenantContext>(provider => provider.GetRequiredService<TenantContext>());

        services.AddDbContext<GymDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
            {
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", "platform");
                npgsql.EnableRetryOnFailure(3);
            }));

        // The same options the Worker configures, from one place. A token provider's behaviour depends
        // on them, and two composition roots that disagreed would mint credentials one of them refused.
        services
            .AddIdentity<ApplicationUser, IdentityRole<Guid>>(
                WorkerDependencyInjection.ConfigureIdentityOptions)
            .AddEntityFrameworkStores<GymDbContext>()
            .AddDefaultTokenProviders()
            // The password rule beyond its length (T2a2), as the Worker composes it.
            .AddPasswordValidator<PasswordRuleValidator>()
            // Identity's refusals in the app's words (audit AUTH-6); the codes stay Identity's.
            .AddErrorDescriber<PersonIdentityErrorDescriber>();

        // The links the Worker mints are checked here when used: one day, as both roots say (T1a).
        services.Configure<DataProtectionTokenProviderOptions>(WorkerDependencyInjection.ConfigureActionLinkLifespan);

        services.Configure<SecurityStampValidatorOptions>(options =>
            options.ValidationInterval = TimeSpan.Zero);

        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = environment.IsDevelopment() ? "tb-gym.auth" : "__Host-tb-gym.auth";
            options.Cookie.HttpOnly = true;
            options.Cookie.IsEssential = true;
            options.Cookie.Path = "/";
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = true;
            // "Keep me signed in" lasts 30 days instead of the browser session's 8 hours (audit AUTH-3,
            // the owner's decision of 2026-10-19). Renewal keeps a ticket's span, and every request
            // renews it because the security stamp is checked on each one, so either sign-in ends
            // after its span without use. The same check still ends both at once after Sign out
            // everywhere, a password change or a reset.
            options.Events.OnSigningIn = context =>
            {
                if (context.Properties.IsPersistent && context.Properties.IssuedUtc is { } issuedUtc)
                {
                    context.Properties.ExpiresUtc = issuedUtc.AddDays(30);
                }

                return Task.CompletedTask;
            };
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });

        services.AddAntiforgery(options =>
        {
            options.Cookie.Name = "tb-gym-antiforgery";
            options.Cookie.HttpOnly = true;
            options.Cookie.Path = "/";
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;
            options.HeaderName = "X-XSRF-TOKEN";
        });

        services.AddAuthorization(options =>
        {
            // Both the cookie's role claim and the account as it is in the database now (ADR 0028).
            options.AddPolicy(AuthorizationPolicies.PlatformAdmin, policy => policy
                .RequireAuthenticatedUser()
                .RequireRole(SystemRoles.PlatformAdmin)
                .AddRequirements(new PlatformAdminRequirement()));
            options.AddPolicy(AuthorizationPolicies.TenantMember, policy =>
                policy.AddRequirements(new TenantRoleRequirement(
                    TenantRole.Owner,
                    TenantRole.Coach,
                    TenantRole.Client)));
            options.AddPolicy(AuthorizationPolicies.TenantOwner, policy =>
                policy.AddRequirements(new TenantRoleRequirement(TenantRole.Owner)));
            options.AddPolicy(AuthorizationPolicies.TenantCoach, policy =>
                policy.AddRequirements(new TenantRoleRequirement(
                    TenantRole.Owner,
                    TenantRole.Coach)));
            options.AddPolicy(AuthorizationPolicies.TenantClient, policy =>
                policy.AddRequirements(new TenantRoleRequirement(TenantRole.Client)));
        });

        services.AddScoped<IAuthorizationHandler, TenantRoleAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, PlatformAdminAuthorizationHandler>();
        services.AddScoped<WorkspaceBillingLock>();
        services.AddScoped<IWorkspaceBillingService, WorkspaceBillingService>();
        services.AddScoped<IPlatformBillingAdminService, PlatformBillingAdminService>();
        services.AddScoped<IFoundingAdminService, FoundingAdminService>();
        services.AddPlatformBilling(configuration);
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, TenantAuthorizationResultHandler>();
        services.AddExceptionHandler<ClientReleasedExceptionHandler>();
        services.AddExceptionHandler<AntiforgeryRejectedExceptionHandler>();
        // A request the API cannot read is answered alike in every environment (audit SEC-1): the
        // framework throws in each, and the handler names the field. Off, Production answered a bare 400.
        services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        services.AddExceptionHandler<UnreadableRequestExceptionHandler>();
        services.AddScoped<CoachClientScope>();
        services.AddScoped<ITenantMembershipStore, TenantMembershipStore>();
        services.AddScoped<IWorkspaceApplicationService, WorkspaceApplicationService>();
        // The house (ADR 0041): sign-up with no invitation, what an email's confirmation completes for it, and
        // the platform admin's settings. The sweep of sign-ups never confirmed is composed in both roots.
        services.AddSingleton<TraineeSignUpStamps>();
        services.AddScoped<TraineeSignUpService>();
        services.AddScoped<ITraineeSignUpService>(provider => provider.GetRequiredService<TraineeSignUpService>());
        services.AddScoped<IEmailConfirmationService, EmailConfirmationService>();
        // A confirmation link sent again, on its own or through password recovery (T1a), for coaches and trainees.
        services.AddScoped<IConfirmationLinkRequests, ConfirmationLinkService>();
        services.AddScoped<IHouseAdminService, HouseAdminService>();
        // TB Gym's coach card for the house's clients (CX19c): the house's settings and the caller's profile.
        services.AddScoped<IHouseCoachCardService, HouseCoachCardService>();
        services.AddTraineeSignUps(configuration);
        services.AddScoped<ITeamApplicationService, TeamApplicationService>();
        services.AddScoped<IInvitationApplicationService, InvitationApplicationService>();
        services.AddScoped<ClientProfileApplicationService>();
        services.AddScoped<IClientProfileApplicationService>(provider =>
            provider.GetRequiredService<ClientProfileApplicationService>());
        // Closing an account (CLI-027): composed here because it reaches every module that holds the person.
        services.AddScoped<IAccountClosureService, AccountClosureService>();
        services.AddScoped<ICoachOverviewService, CoachOverviewReader>();
        services.AddScoped<ICoachMonthService, CoachMonthReader>();
        // The house's first weeks, for its Owner (CLI-030, trainee plan CX23a).
        services.AddScoped<ITraineeFirstWeeksService, TraineeCohortReader>();
        // A trainee's answers and first run (CLI-032, trainee plan CX13a): Clients' answers with Training's StarterMatch.
        services.AddScoped<IFirstRunService, FirstRunService>();
        // A trainee's weekly calendar file (NOT-037, trainee plan CX29a): their days, the house's zone, nothing kept.
        services.AddScoped<ITrainingCalendarService, TrainingCalendarService>();
        services.AddScoped<ICoachingFeatureAccessService, CoachingFeatureAccessService>();
        // Which of the house's tiers a client is on today (SUB-019, notes plan N9b1).
        services.AddScoped<HouseTierReader>();
        // The plan notices, queued in the caller's own transaction (SUB-012, SUB-020, trainee plan CX02a).
        services.AddScoped<PlanNotices>();
        services.AddScoped<ICommercialApplicationService, CommercialApplicationService>();
        services.AddScoped<IClientRenewalService, ClientRenewalService>();
        services.AddScoped<IHousePlanAskService, HousePlanAskService>();
        services.AddScoped<LegalAcceptanceGate>();
        // A trainee's yes before their body data is kept (PRG-017, trainee plan CX43a), asked by Progress and set-up.
        services.AddScoped<BodyDataConsentGate>();
        services.AddScoped<ILegalConsentApplicationService, LegalConsentApplicationService>();
        services.AddScoped<ILegalDocumentAdminService, LegalDocumentAdminService>();
        services.AddScoped<ICoachCertificateAdminService, CoachCertificateAdminService>();
        services.AddScoped<ICoachCertificateOwnService, CoachCertificateOwnService>();
        services.AddCoachCertificates(configuration);
        services.AddScoped<IExerciseLibraryApplicationService, ExerciseLibraryApplicationService>();
        // The house's exercise pool, read by its trainees (LIB-006, notes plan N9b1).
        services.AddScoped<IExercisePoolService, ExercisePoolService>();
        services.AddScoped<IOwnExerciseService, OwnExerciseService>();
        services.AddScoped<IStrengthApplicationService, StrengthApplicationService>();
        services.AddScoped<TrainingApplicationService>();
        services.AddScoped<ITrainingApplicationService>(provider =>
            provider.GetRequiredService<TrainingApplicationService>());
        services.AddScoped<INutritionApplicationService, NutritionApplicationService>();
        services.AddScoped<IProgressApplicationService, ProgressApplicationService>();
        services.AddScoped<CheckInAccessResolver>();
        services.AddScoped<ICheckInApplicationService, CheckInApplicationService>();
        services.AddScoped<ICheckInResponseApplicationService, CheckInResponseApplicationService>();
        services.AddScoped<IMessageReplyTargets, MessageReplyTargets>();
        services.AddScoped<IMessagingApplicationService, MessagingApplicationService>();
        services.AddScoped<ISavedReplyService, SavedReplyService>();
        services.AddTbGymMessagingRealtime(configuration, environment);
        services.AddHttpClient<INutritionDataProvider, UsdaFoodDataCentralProvider>((provider, client) =>
        {
            var configured = provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<UsdaFoodDataCentralOptions>>().Value.BaseUrl;
            client.BaseAddress = new Uri(configured, UriKind.Absolute);
            client.Timeout = TimeSpan.FromSeconds(20);
        });
        services.AddTbGymAnthropicMealDrafts(configuration);
        // Which energy model new calculations use (critique B8a): version 1 until B8c switches version 2 on.
        services.AddOptions<NutritionEnergyModelOptions>()
            .Bind(configuration.GetSection(NutritionEnergyModelOptions.SectionName))
            .Validate(options => options.Version is 1 or 2, "Nutrition:EnergyModel:Version must be 1 or 2.")
            .ValidateOnStart();
        services.AddOptions<UsdaFoodDataCentralOptions>()
            .Bind(configuration.GetSection("Nutrition:UsdaFoodDataCentral"));
        services.AddScoped<IMediaApplicationService, MediaApplicationService>();
        // A video link's own title, asked of YouTube or Vimeo once as it is added (critique B9, MED-015). A slow
        // provider costs the coach's save at most these seconds; the link is then added without a title.
        services.AddHttpClient<IExternalVideoTitles, OEmbedVideoTitles>(client =>
        {
            client.Timeout = TimeSpan.FromSeconds(4);
            client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
            client.DefaultRequestHeaders.UserAgent.ParseAdd("TBGym/1.0");
        });
        services.AddSingleton<MediaUploadConcurrencyGate>();
        services.AddTbGymMediaProviders(configuration, environment);
        services.AddScoped<IMediaPurgeService, MediaPurgeService>();
        services.AddHostedService<MediaPurgeWorker>();
        // Two sweeps, deliberately separate. Deleting due bytes must finish in seconds and run every
        // few minutes; auditing a whole location walks everything and may need several passes.
        // Sharing one loop would make an inventory walk the reason a deletion was late.
        //
        // The reconciliation service is composed with three narrow ports and with no database
        // context, no storage port and no container. A context is a handle to every table in the
        // application and EF's delete is called Remove, so a sweep holding one could clear a
        // locator or drop an asset row whatever its own code says; a per-workspace scope is what
        // writing a tenant-owned finding needs, and a container is what would also let it resolve
        // something that deletes. Between them these three can write exactly two tables — the run
        // and its findings — and read three, and none of them hands back a media aggregate.
        services.AddScoped<IMediaInventoryRowReader, MediaInventoryRowReader>();
        services.AddScoped<IMediaInventoryRunStore, MediaInventoryRunStore>();
        services.AddScoped<IMediaInventoryFindingStore, MediaInventoryFindingStore>();
        services.AddScoped<IMediaInventoryReconciliationService, MediaInventoryReconciliationService>();
        services.AddHostedService<MediaInventoryReconciliationWorker>();
        services.AddScoped<INotificationApplicationService, NotificationApplicationService>();
        services.AddScoped<INotificationPreferenceService, NotificationPreferenceService>();
        // The API composes the dispatcher so that integration tests can drive one sweep
        // deterministically. It runs no notification sweep of its own: dispatch is the Worker
        // process's job, and the API deliberately hosts no timer for it.
        services.AddNotificationDispatch(configuration);
        services.AddNotificationEmail(configuration, environment.IsProduction());
        // Action mail: the validated public origin every confirmation, reset and invitation link is
        // built from, one transport over the same provider client, and the two queues. The API
        // enqueues and — outside Production only — materializes inline so a development caller gets
        // its captured link without a second process; the Worker is what drains them for real.
        services.AddActionMail(
            configuration,
            environment.IsProduction(),
            environment.IsDevelopment(),
            configuration.GetValue<bool>("TestCopy:ShowInvitationLinks"));
        // The public website (UI plan R6.2g): the Talk-to-us form and the settings the homepage reads.
        services.AddWebsite(configuration);
        services.AddOptions<MediaStorageOptions>()
            .Bind(configuration.GetSection(MediaStorageOptions.SectionName))
            .Validate(
                options => options.MaxWorkspaceStorageBytes is >= MediaUploadPolicy.MaximumImageBytes and <= 10L * 1024L * 1024L * 1024L * 1024L,
                "Media:MaxWorkspaceStorageBytes must be between 15 MB and 10 TB.")
            .Validate(
                // A client allowance below one image would reject every upload; above the workspace
                // ceiling it would never bind. Both are configuration mistakes worth failing on.
                options => options.MaxClientProgressPhotoBytes >= MediaUploadPolicy.MaximumImageBytes &&
                           options.MaxClientProgressPhotoBytes <= options.MaxWorkspaceStorageBytes,
                "Media:MaxClientProgressPhotoBytes must be between 15 MB and Media:MaxWorkspaceStorageBytes.")
            .Validate(
                options => options.PurgeIntervalSeconds is >= 30 and <= 86400,
                "Media:PurgeIntervalSeconds must be between 30 seconds and 24 hours.")
            .Validate(
                options => options.PurgeBatchSize is >= 1 and <= 1000,
                "Media:PurgeBatchSize must be between 1 and 1000.")
            .Validate(
                options => options.PurgeClaimLeaseSeconds is >= 30 and <= 3600,
                "Media:PurgeClaimLeaseSeconds must be between 30 seconds and 1 hour.")
            .Validate(
                options => options.MaxConcurrentProgressPhotoDecodes is >= 1 and <= 8,
                "Media:MaxConcurrentProgressPhotoDecodes must be between 1 and 8.")
            .Validate(
                options => options.IngestCleanupAttemptTimeoutSeconds is >= 1 and <= 120,
                "Media:IngestCleanupAttemptTimeoutSeconds must be between 1 and 120.")
            .Validate(
                // The lower bound is deliberately a minute: sub-minute grants expire inside normal
                // request latency and produce intermittent playback failures rather than security.
                options => options.AccessLifetimeSeconds is >= 60 and <= 14400,
                "Media:AccessLifetimeSeconds must be between 60 seconds and 4 hours.")
            .Validate(
                // An hour is already an aggressive audit cadence for standing conditions, and a
                // week is long enough that a leak could sit unseen through a whole billing period.
                options => options.Reconciliation.IntervalSeconds is >= 3600 and <= 604800,
                "Media:Reconciliation:IntervalSeconds must be between 1 hour and 7 days.")
            .Validate(
                options => options.Reconciliation.ObjectsPerRun is >= 1 and <= 100000,
                "Media:Reconciliation:ObjectsPerRun must be between 1 and 100000.")
            .Validate(
                options => options.Reconciliation.OwnerProbesPerRun is >= 0 and <= 100000,
                "Media:Reconciliation:OwnerProbesPerRun must be between 0 and 100000.")
            .Validate(
                // Zero probes is not "skip that half of the pass"; it is a run that can never finish
                // its owner pass, can therefore never be Completed, and is abandoned a day later so
                // the next one can repeat the same thing. A deployment that does not want the pass
                // turns it off, which is a statement about the pass rather than a budget that
                // quietly means never.
                options => !options.Reconciliation.Enabled || options.Reconciliation.OwnerProbesPerRun >= 1,
                "Media:Reconciliation:OwnerProbesPerRun must be at least 1 while reconciliation is enabled; set Media:Reconciliation:Enabled to false to switch the pass off.")
            .Validate(
                // Below a minute a lease can expire inside one page and cause needless takeovers;
                // above an hour a crashed replica hides a whole location for too long.
                options => options.Reconciliation.RunLeaseSeconds is >= 60 and <= 3600,
                "Media:Reconciliation:RunLeaseSeconds must be between 60 seconds and 1 hour.")
            .ValidateOnStart();
        // Shared with the Worker by construction. The Worker mints confirmation and reset tokens and
        // this process unprotects them, so an unshared key ring would make every link this system
        // sends fail on click for a reason that reads as an invalid token.
        services.AddTbGymDataProtection(configuration, environment.IsProduction());

        // Registered immediately before the limiters it decides the partitions of. Two of the four
        // policies below partition on the source address, and behind an unconfigured proxy every
        // caller shares one partition; this is what makes the address the client's rather than the
        // edge's. Validated on start so an enabled-but-unnamed edge refuses to boot instead of
        // serving with a limiter that only looks like one.
        var reverseProxy = new ReverseProxyOptions();
        configuration.GetSection(ReverseProxyOptions.SectionName).Bind(reverseProxy);
        services.AddOptions<ReverseProxyOptions>()
            .Bind(configuration.GetSection(ReverseProxyOptions.SectionName))
            // Validation and resolution are the same call, so a forwarder can never be composed from
            // a value that was not validated.
            .Validate(
                options => options.Validate() is null,
                reverseProxy.Validate()
                    ?? $"{ReverseProxyOptions.SectionName} is not a valid reverse proxy configuration.")
            .ValidateOnStart();

        // 60 sensitive writes per user per window, and the window is a minute unless configured longer.
        // It may only be lengthened, which makes the limit stricter: tests stretch it so a slow machine
        // cannot outrun the minute and hide the limiter, and no setting can loosen production.
        var sensitiveWriteWindowSeconds = WriteWindowSeconds(configuration, "RateLimiting:SensitiveWriteWindowSeconds");
        // 300 routine writes per user per window, in a bucket of their own and under the same window rule
        // (audit INV-10): the builders' autosave and the workout player stay far below it, and a script
        // hammering the database does not.
        var routineWriteWindowSeconds = WriteWindowSeconds(configuration, "RateLimiting:RoutineWriteWindowSeconds");

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // A refusal says what happened and when to try again (audit AUTH-15): a bare 429 read as a
            // wrong password on sign-in and as a failed registration. The person retrying is the one
            // refused on the public authentication routes; anywhere else it is their requests.
            options.OnRejected = async (context, cancellationToken) =>
            {
                var response = context.HttpContext.Response;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds))
                        .ToString(CultureInfo.InvariantCulture);
                }

                var policy = context.HttpContext.GetEndpoint()?.Metadata
                    .GetMetadata<EnableRateLimitingAttribute>()?.PolicyName;
                await response.WriteAsJsonAsync(
                    policy == RateLimitPolicies.PublicAuthentication
                        ? new { code = "too_many_attempts", message = "Too many attempts from this network. Try again in a minute." }
                        : new { code = "too_many_requests", message = "Too many requests. Try again later." },
                    cancellationToken);
            };
            options.AddPolicy(RateLimitPolicies.PublicAuthentication, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 30,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            options.AddPolicy(RateLimitPolicies.SensitiveWrite, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ActorPartitionKey(context, "write"),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 60,
                        Window = TimeSpan.FromSeconds(sensitiveWriteWindowSeconds),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            options.AddPolicy(RateLimitPolicies.RoutineWrite, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ActorPartitionKey(context, "routine"),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 300,
                        Window = TimeSpan.FromSeconds(routineWriteWindowSeconds),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            // The provider webhook has no signed-in user to partition by, so it partitions by source
            // address — which is meaningful here in a way it is not for authenticated writes, because
            // the legitimate caller is one provider's fixed egress addresses. The allowance is
            // generous enough for a real bounce storm and small enough that an unauthenticated caller
            // cannot make signature verification a denial-of-service lever.
            options.AddPolicy(RateLimitPolicies.ProviderWebhook, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 600,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            options.AddPolicy(RateLimitPolicies.MediaUpload, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ActorPartitionKey(context, "media"),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 10,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            // The Talk-to-us form (UI plan R6.2g) is the one route anybody on the internet may post to
            // without an account, so it partitions by source address like public authentication, with
            // an allowance sized for a person who tries twice rather than for a script. nginx limits
            // the same path first (nginx.conf); this is the API's own floor behind it.
            options.AddPolicy(RateLimitPolicies.PublicContact, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 5,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            // The house's sign-up (CLI-024) stores an account for anybody who passes its guards, so it has an
            // allowance of its own by source address: twenty an hour, far inside public authentication's
            // thirty a minute, which it therefore keeps as well. A gym's shared connection signs several
            // people up in an hour; a script gets no further than that.
            options.AddPolicy(RateLimitPolicies.TraineeSignUp, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 20,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
            // A confirmation link asked for again (T1a) sends an email, so it has an allowance of its own by source
            // address: ten an hour, far inside public authentication's thirty a minute, which it therefore keeps as
            // well. Each account is held besides to one link every two minutes and five a day.
            options.AddPolicy(RateLimitPolicies.ConfirmationLink, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 10,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }));
        });

        var supportedCultures = WorkspaceLanguages.Supported.Select(CultureInfo.GetCultureInfo).ToArray();
        services.Configure<RequestLocalizationOptions>(options =>
        {
            options.DefaultRequestCulture = new RequestCulture(WorkspaceLanguages.English);
            options.SupportedCultures = supportedCultures;
            options.SupportedUICultures = supportedCultures;
        });

        services.AddHealthChecks()
            .AddCheck("self", () => Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy(), tags: ["live"])
            .AddCheck<PostgresHealthCheck>("postgres", tags: ["ready"])
            .AddCheck<MediaStorageHealthCheck>("media-storage", tags: ["ready"])
            // Degraded, never unhealthy: an unscannable deployment refuses uploads but serves
            // everything else, so this makes the closed state visible without removing the
            // instance from rotation.
            .AddCheck<MediaScannerHealthCheck>("media-scanner", tags: ["ready"]);

        return services;
    }

    /// <summary>
    /// The bucket an authenticated-write policy counts against.
    /// </summary>
    /// <remarks>
    /// It is the signed-in user's own id, and nothing the caller supplies. The previous key mixed in
    /// the raw <c>X-Tenant-Id</c> request header, which is untrusted by design and is not verified
    /// until the tenant authorization handler runs well after this point — so a caller could reset
    /// their own allowance simply by varying that header, and an actor limit an attacker chooses the
    /// partition of is not a limit. The workspace dimension is gone rather than guessed at: one
    /// bucket per user is strictly tighter than one per user and workspace, and there is nothing
    /// verified here to split it by.
    /// <para>
    /// The source address remains the fallback for a request that is somehow unauthenticated on an
    /// authenticated route — the policies are only attached to routes behind a tenant policy, so it
    /// should not be reachable, but a limiter that fails open on a null claim would be worse than
    /// one that groups those requests by connection.
    /// </para>
    /// </remarks>
    private static string ActorPartitionKey(HttpContext context, string scope)
    {
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        return userId is { Length: > 0 }
            ? $"{scope}:user:{userId}"
            : $"{scope}:address:{context.Connection.RemoteIpAddress?.ToString() ?? "unknown"}";
    }

    /// <summary>A per-user write window: a minute unless configured longer, and never shorter.</summary>
    private static int WriteWindowSeconds(IConfiguration configuration, string key)
    {
        var seconds = configuration.GetValue(key, 60);
        return seconds is < 60 or > 86400
            ? throw new InvalidOperationException($"{key} must be between 60 seconds and 24 hours.")
            : seconds;
    }
}
