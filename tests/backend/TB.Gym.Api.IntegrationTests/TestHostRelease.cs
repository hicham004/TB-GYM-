using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// Lets each test's API leave memory once the test disposes it. ASP.NET Core's rate limiting middleware
/// starts a timer it never stops, and the timer holds the whole host. A deployment has one host, so
/// nothing is lost there; this suite starts one a test, and at about 20 MB each the run outgrew CI's
/// runner after a thousand of them. Every host built in this process is covered, however a test makes it.
/// </summary>
[TestClass]
public sealed class TestHostRelease
{
    private const string LimiterMiddleware = "Microsoft.AspNetCore.RateLimiting.RateLimitingMiddleware";
    private const string LimiterField = "_endpointLimiter";
    private const BindingFlags InstanceFields = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;

    [AssemblyInitialize]
    public static void WatchEveryHost(TestContext _) =>
        DiagnosticListener.AllListeners.Subscribe(new Observer<DiagnosticListener>(listener =>
        {
            if (listener.Name == "Microsoft.Extensions.Hosting")
            {
                listener.Subscribe(new Observer<KeyValuePair<string, object?>>(message =>
                {
                    if (message is { Key: "HostBuilding", Value: IHostBuilder builder })
                    {
                        builder.ConfigureServices(services => services.AddTransient<IStartupFilter, StopLimiterWithHost>());
                    }
                }));
            }
        }));

    [TestMethod]
    public async Task ADisposedApiLeavesMemory()
    {
        var host = await StartAndDisposeAsync();

        // The timer's last tick, and finalizers, may still hold it for a moment.
        for (var attempt = 0; attempt < 50 && host.IsAlive; attempt++)
        {
            await Task.Delay(100);
            GC.Collect();
            GC.WaitForPendingFinalizers();
        }

        Assert.IsFalse(host.IsAlive, "A disposed API is still in memory, so a full run will outgrow CI's runner.");
    }

    // Its own method, so no local of the test itself keeps the host alive.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static async Task<WeakReference> StartAndDisposeAsync()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("ConnectionStrings:Database", "Host=unused;Database=unused;Username=unused;Password=unused");
            builder.UseSetting("Database:ApplyMigrationsOnStartup", "false");
            builder.UseSetting("Seed:Enabled", "false");
            builder.UseSetting("Messaging:Realtime:Enabled", "false");
        });
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health/live");
        return new WeakReference(factory.Services);
    }

    private static object? FindLimiter(RequestDelegate pipeline)
    {
        var seen = new HashSet<object>(ReferenceEqualityComparer.Instance);
        var pending = new Stack<object?>([pipeline.Target]);
        while (pending.TryPop(out var step))
        {
            if (step is null || !seen.Add(step))
            {
                continue;
            }

            var type = step.GetType();
            if (type.FullName == LimiterMiddleware)
            {
                return type.GetField(LimiterField, InstanceFields)?.GetValue(step);
            }

            // Each middleware keeps the next one as a RequestDelegate, in a field of its own or of its closure.
            foreach (var field in type.GetFields(InstanceFields))
            {
                if (field.FieldType == typeof(RequestDelegate))
                {
                    pending.Push(((RequestDelegate?)field.GetValue(step))?.Target);
                }
                else if (field.FieldType.IsDefined(typeof(CompilerGeneratedAttribute), inherit: false))
                {
                    pending.Push(field.GetValue(step));
                }
            }
        }

        return null;
    }

    private sealed class StopLimiterWithHost(IHostApplicationLifetime lifetime) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use(pipeline =>
            {
                if (FindLimiter(pipeline) is IDisposable limiter)
                {
                    lifetime.ApplicationStopped.Register(limiter.Dispose);
                }

                return pipeline;
            });
            next(app);
        };
    }

    private sealed class Observer<T>(Action<T> onNext) : IObserver<T>
    {
        public void OnCompleted()
        {
        }

        public void OnError(Exception error)
        {
        }

        public void OnNext(T value) => onNext(value);
    }
}
