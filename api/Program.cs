using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using RepairBooking.Api.Auth;
using RepairBooking.Api.Bookings;
using RepairBooking.Api.Controllers;
using RepairBooking.Api.Data;
using RepairBooking.Api.Domain;
using RepairBooking.Api.Live;
using StackExchange.Redis;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var services = builder.Services;
var demo = config.GetValue<bool>("DemoData");

services.AddSingleton(TimeProvider.System);
services.Configure<ShopOptions>(config.GetSection("Shop"));
services.AddSingleton<Shop>();

// Database
services.AddDbContext<ShopDb>(o => o.UseNpgsql(config.GetConnectionString("Database")));
services.AddScoped<BookingDesk>();
services.AddScoped<DemoData>();
services.AddSingleton<IPasswordHasher<StaffUser>, PasswordHasher<StaffUser>>();

// Redis is optional. With it, several copies of the app share one cache and
// one stream of live updates. Without it, a single copy works on its own.
var signalR = services.AddSignalR(o => o.EnableDetailedErrors = builder.Environment.IsDevelopment())
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
if (config.GetConnectionString("Redis") is { Length: > 0 } redis)
{
    var options = ConfigurationOptions.Parse(redis);
    options.AbortOnConnectFail = false;
    options.ConnectTimeout = options.SyncTimeout = options.AsyncTimeout = 1000;
    options.BacklogPolicy = BacklogPolicy.FailFast; // Redis down: move on, don't queue
    services.AddStackExchangeRedisCache(o =>
    {
        o.ConfigurationOptions = options;
        o.InstanceName = "repair-booking:";
    });
    signalR.AddStackExchangeRedis(o =>
    {
        o.Configuration = options.Clone();
        o.Configuration.ChannelPrefix = RedisChannel.Literal("repair-booking");
    });
}
else
{
    services.AddDistributedMemoryCache();
}
services.AddSingleton<VersionedCache>();
services.AddSingleton<LiveUpdates>();

// Sign-in
var key = Tokens.KeyOrDemo(config["Jwt:Key"], demo);
services.Configure<JwtOptions>(config.GetSection("Jwt"));
services.PostConfigure<JwtOptions>(o => o.Key = key);
services.AddSingleton<Tokens>();
services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = Tokens.Issuer,
        ValidAudience = Tokens.Issuer,
        IssuerSigningKey = Tokens.KeyFrom(key),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        ClockSkew = TimeSpan.FromSeconds(30),
        NameClaimType = "name",
        RoleClaimType = "role"
    };
    // A browser can't add a header to a web socket, so SignalR sends the token in the address.
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            if (context.Request.Path.StartsWithSegments("/live"))
                context.Token = context.Request.Query["access_token"];
            return Task.CompletedTask;
        }
    };
});
services.AddAuthorization();

// Limits per visitor, so nobody can guess passwords or ticket codes at speed.
services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    void PerVisitor(string name, string setting) => o.AddPolicy(name, http =>
        RateLimitPartition.GetFixedWindowLimiter(http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = config.GetValue<int>($"RateLimits:{setting}"),
                Window = TimeSpan.FromMinutes(1)
            }));
    PerVisitor(Limits.SignIn, "SignInPerMinute");
    PerVisitor(Limits.Book, "BookPerMinute");
    PerVisitor(Limits.LookUp, "LookUpPerMinute");
});

services.AddControllers().AddJsonOptions(o =>
{
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.JsonSerializerOptions.Converters.Add(new HourMinuteConverter());
});
services.AddProblemDetails();
services.AddExceptionHandler<RuleExceptionHandler>();
services.AddOpenApi();
services.AddHealthChecks().AddCheck<DatabaseCheck>("database");

var app = builder.Build();

app.UseExceptionHandler();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapControllers();
app.MapHub<ShopHub>("/live", o => o.CloseOnAuthenticationExpiration = true);
app.MapHealthChecks("/health");
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapFallback("/api/{**rest}", () => Results.Problem(statusCode: 404, title: "No such address."));
app.MapFallbackToFile("index.html");

await using (var scope = app.Services.CreateAsyncScope())
{
    await scope.ServiceProvider.GetRequiredService<ShopDb>().Database.MigrateAsync();
    if (demo) await scope.ServiceProvider.GetRequiredService<DemoData>().Fill();
}

app.Run();

/// <summary>Turns a broken rule into a clear answer: status, code and message.</summary>
public class RuleExceptionHandler(IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken cancel)
    {
        if (exception is not RuleException rule) return false;
        http.Response.StatusCode = rule.Status;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            ProblemDetails = new ProblemDetails
            {
                Status = rule.Status,
                Title = rule.Message,
                Extensions = { ["code"] = rule.Code }
            }
        });
    }
}

/// <summary>Times go out as "14:30", without seconds.</summary>
public class HourMinuteConverter : JsonConverter<TimeOnly>
{
    public override TimeOnly Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) =>
        TimeOnly.TryParseExact(reader.GetString(), "HH:mm", out var time)
            ? time
            : throw new JsonException("Times look like 14:30.");

    public override void Write(Utf8JsonWriter writer, TimeOnly value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.ToString("HH\\:mm"));
}

public class DatabaseCheck(ShopDb db) : Microsoft.Extensions.Diagnostics.HealthChecks.IHealthCheck
{
    public async Task<Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult> CheckHealthAsync(
        Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckContext context, CancellationToken cancel) =>
        await db.Database.CanConnectAsync(cancel)
            ? Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy()
            : Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Unhealthy("Database not reachable");
}

public partial class Program;
