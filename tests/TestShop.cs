using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using RepairBooking.Api.Data;

namespace RepairBooking.Tests;

[CollectionDefinition("shop")]
public class ShopCollection : ICollectionFixture<TestShop>;

/// <summary>
/// The real app against a real PostgreSQL database and a real Redis.
/// Each run gets a new database, which is removed at the end.
/// </summary>
public class TestShop : IAsyncLifetime
{
    private static readonly string Server =
        Environment.GetEnvironmentVariable("TEST_POSTGRES") ?? "Host=localhost;Username=postgres;Password=postgres";
    public static readonly string Redis =
        Environment.GetEnvironmentVariable("TEST_REDIS") ?? "localhost:6379,defaultDatabase=9";

    private const string JwtKey = "a key that only exists inside these tests";
    private readonly string _database = "repair_test_" + Guid.NewGuid().ToString("N");
    private readonly List<App> _apps = [];

    public App App { get; private set; } = null!;
    public TestClock Clock { get; } = new();

    public async Task InitializeAsync()
    {
        await Admin($"CREATE DATABASE {_database}");
        await using (var redis = await StackExchange.Redis.ConnectionMultiplexer.ConnectAsync(Redis))
            await redis.GetDatabase(9).ExecuteAsync("FLUSHDB");
        App = Start();
        _ = App.Server;
    }

    public async Task DisposeAsync()
    {
        foreach (var app in _apps) await app.DisposeAsync();
        NpgsqlConnection.ClearAllPools();
        await Admin($"DROP DATABASE {_database} WITH (FORCE)");
    }

    /// <summary>Another copy of the app on the same database, as on a site with two servers.</summary>
    public App Start(string? redis = null, params (string, string)[] settings)
    {
        var app = new App(new Dictionary<string, string>
        {
            ["ConnectionStrings:Database"] = $"{Server};Database={_database}",
            ["ConnectionStrings:Redis"] = redis ?? Redis,
            ["Jwt:Key"] = JwtKey,
            ["DemoData"] = "true",
            ["RateLimits:SignInPerMinute"] = "10000",
            ["RateLimits:BookPerMinute"] = "10000",
            ["RateLimits:LookUpPerMinute"] = "10000"
        }.Concat(settings.Select(s => KeyValuePair.Create(s.Item1, s.Item2))), Clock);
        _apps.Add(app);
        return app;
    }

    private static async Task Admin(string sql)
    {
        await using var connection = new NpgsqlConnection($"{Server};Database=postgres;Pooling=false");
        await connection.OpenAsync();
        await new NpgsqlCommand(sql, connection).ExecuteNonQueryAsync();
    }

    // Every test takes its own day, far from the demo bookings, so tests don't meet.
    private static int _day = 7;
    public static DateOnly FreshDay()
    {
        while (true)
        {
            var day = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(Interlocked.Increment(ref _day));
            if (day.DayOfWeek != DayOfWeek.Sunday) return day;
        }
    }
}

public class TestClock : TimeProvider
{
    public TimeSpan Ahead { get; set; }
    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Ahead;
}

public class App(IEnumerable<KeyValuePair<string, string>> settings, TimeProvider clock)
    : WebApplicationFactory<Program>
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Production");
        foreach (var (name, value) in settings) builder.UseSetting(name, value);
        builder.ConfigureTestServices(s => s.AddSingleton(clock));
    }

    public async Task<HttpClient> Staff(string who = "mechanic")
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await Token(who));
        return client;
    }

    public async Task<string> Token(string who)
    {
        var answer = await CreateClient().PostAsJsonAsync("/api/auth/sign-in",
            new { email = $"{who}@example.com", password = DemoData.Password });
        answer.EnsureSuccessStatusCode();
        return (await answer.Read()).GetProperty("token").GetString()!;
    }

    public async Task<HubConnection> Live(string? token = null)
    {
        var connection = new HubConnectionBuilder().WithUrl(new Uri(Server.BaseAddress, "live"), o =>
        {
            o.HttpMessageHandlerFactory = _ => Server.CreateHandler();
            o.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.LongPolling;
            if (token is not null) o.AccessTokenProvider = () => Task.FromResult<string?>(token);
        }).Build();
        await connection.StartAsync();
        return connection;
    }
}

public static class Requests
{
    public static async Task<JsonElement> Read(this HttpResponseMessage answer) =>
        JsonDocument.Parse(await answer.Content.ReadAsStringAsync()).RootElement;

    public static object Booking(DateOnly date, string start, int serviceId = 3, int? benchId = null) => new
    {
        serviceId, date, start, benchId,
        customerName = "Test Rider", phone = "07700 900999", bike = "Blue tourer", problem = "Rattles"
    };

    public static Task<HttpResponseMessage> Book(
        this HttpClient client, DateOnly date, string start, int serviceId = 3) =>
        client.PostAsJsonAsync("/api/bookings", Booking(date, start, serviceId));

    public static async Task<Dictionary<string, int>> Free(this HttpClient client, DateOnly date, int serviceId = 3)
    {
        var day = await client.GetFromJsonAsync<JsonElement>($"/api/availability?date={date:yyyy-MM-dd}&serviceId={serviceId}");
        return day.GetProperty("times").EnumerateArray()
            .ToDictionary(t => t.GetProperty("start").GetString()!, t => t.GetProperty("freeBenches").GetInt32());
    }

    public static async Task<JsonElement[]> Board(this HttpClient staff, DateOnly date) =>
        (await staff.GetFromJsonAsync<JsonElement>($"/api/staff/board?date={date:yyyy-MM-dd}"))
        .GetProperty("bookings").EnumerateArray().ToArray();
}
