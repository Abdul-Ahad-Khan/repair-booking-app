using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using static RepairBooking.Tests.TestShop;

namespace RepairBooking.Tests;

[Collection("shop")]
public class StaffTests(TestShop shop)
{
    private readonly HttpClient _customer = shop.App.CreateClient();

    private async Task<(HttpClient Staff, JsonElement Booking)> OneBooking(DateOnly day, string start = "10:00", int service = 3)
    {
        (await _customer.Book(day, start, service)).EnsureSuccessStatusCode();
        var staff = await shop.App.Staff();
        return (staff, (await staff.Board(day)).Single());
    }

    private static Task<HttpResponseMessage> SetStatus(HttpClient staff, JsonElement booking, string status) =>
        staff.PutAsJsonAsync($"/api/staff/bookings/{booking.GetProperty("id")}/status",
            new { status, version = booking.GetProperty("version").GetUInt32() });

    private static Task<HttpResponseMessage> Move(HttpClient staff, JsonElement booking, DateOnly date, string start, int? benchId = null) =>
        staff.PutAsJsonAsync($"/api/staff/bookings/{booking.GetProperty("id")}/time",
            new { date, start, benchId, version = booking.GetProperty("version").GetUInt32() });

    [Fact]
    public async Task The_board_needs_a_valid_sign_in()
    {
        var path = $"/api/staff/board?date={FreshDay():yyyy-MM-dd}";
        Assert.Equal(HttpStatusCode.Unauthorized, (await _customer.GetAsync(path)).StatusCode);

        var forged = shop.App.CreateClient();
        var parts = (await shop.App.Token("mechanic")).Split('.');
        // Same token, but the middle part now claims to be the owner.
        var claims = JsonSerializer.Deserialize<Dictionary<string, object>>(
            Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Decode(parts[1]))!;
        claims["role"] = "Owner";
        parts[1] = Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(JsonSerializer.Serialize(claims));
        forged.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", string.Join('.', parts));
        Assert.Equal(HttpStatusCode.Unauthorized, (await forged.GetAsync(path)).StatusCode);
    }

    [Theory]
    [InlineData("owner@example.com", "wrong-password")]
    [InlineData("nobody@example.com", "demo-workshop")]
    public async Task A_wrong_email_and_a_wrong_password_get_the_same_answer(string email, string password)
    {
        var answer = await _customer.PostAsJsonAsync("/api/auth/sign-in", new { email, password });
        Assert.Equal(HttpStatusCode.Unauthorized, answer.StatusCode);
        Assert.Equal("That email and password don't match.", (await answer.Read()).GetProperty("title").GetString());
    }

    [Fact]
    public async Task Sign_in_attempts_are_limited()
    {
        var strict = shop.Start(null, ("RateLimits:SignInPerMinute", "3")).CreateClient();
        var answers = new List<HttpStatusCode>();
        for (var i = 0; i < 4; i++)
            answers.Add((await strict.PostAsJsonAsync("/api/auth/sign-in", new { email = "owner@example.com", password = "guess" })).StatusCode);
        Assert.Equal([HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.TooManyRequests], answers);
    }

    [Fact]
    public async Task Only_the_owner_changes_prices_and_customers_see_the_new_one_at_once()
    {
        const string path = "/api/staff/services/5";
        var mechanic = await shop.App.Staff();
        Assert.Equal(HttpStatusCode.Forbidden, (await mechanic.PutAsJsonAsync(path, new { price = 1, active = true })).StatusCode);

        async Task<decimal> Price() => (await _customer.GetFromJsonAsync<JsonElement>("/api/services"))
            .EnumerateArray().Single(s => s.GetProperty("id").GetInt32() == 5).GetProperty("price").GetDecimal();

        var day = FreshDay();
        var before = await Price(); // now it is in the cache
        var ticket = await (await _customer.Book(day, "10:00", 5)).Read();

        var owner = await shop.App.Staff("owner");
        (await owner.PutAsJsonAsync(path, new { price = before + 7, active = true })).EnsureSuccessStatusCode();
        Assert.Equal(before + 7, await Price());

        // The customer who already booked keeps the old price.
        var old = await _customer.GetFromJsonAsync<JsonElement>($"/api/bookings/{ticket.GetProperty("code").GetString()}");
        Assert.Equal(before, old.GetProperty("price").GetDecimal());
        (await owner.PutAsJsonAsync(path, new { price = before, active = true })).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task A_job_goes_from_booked_to_collected_and_keeps_its_history()
    {
        var (staff, booking) = await OneBooking(FreshDay());
        Assert.Equal(HttpStatusCode.BadRequest, (await SetStatus(staff, booking, "Collected")).StatusCode);

        foreach (var status in new[] { "InWorkshop", "Ready", "Collected" })
        {
            var answer = await SetStatus(staff, booking, status);
            answer.EnsureSuccessStatusCode();
            booking = await answer.Read();
        }
        Assert.Equal(["Booked", "On the workbench", "Ready to collect", "Collected"],
            booking.GetProperty("events").EnumerateArray().Select(e => e.GetProperty("what").GetString()));
        Assert.Equal("Idris Vane", booking.GetProperty("events")[1].GetProperty("by").GetString());
    }

    [Fact]
    public async Task Two_people_changing_one_booking_do_not_overwrite_each_other()
    {
        var (staff, booking) = await OneBooking(FreshDay());
        (await SetStatus(staff, booking, "InWorkshop")).EnsureSuccessStatusCode();

        // The second person still has the old version on screen.
        var late = await staff.PutAsJsonAsync($"/api/staff/bookings/{booking.GetProperty("id")}/notes",
            new { notes = "Hello", version = booking.GetProperty("version").GetUInt32() });
        Assert.Equal(HttpStatusCode.Conflict, late.StatusCode);
        Assert.Equal("changed", (await late.Read()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Moving_a_booking_frees_the_old_time_and_takes_the_new_one()
    {
        var day = FreshDay();
        var other = FreshDay();
        var (staff, booking) = await OneBooking(day);

        // By half an hour on the same bench, so the old and new times overlap.
        var answer = await Move(staff, booking, day, "10:30", benchId: 1);
        answer.EnsureSuccessStatusCode();
        var free = await _customer.Free(day, serviceId: 1);
        Assert.Equal([3, 2, 2, 3], new[] { "10:00", "10:30", "11:00", "11:30" }.Select(t => free[t]));

        (await Move(staff, await answer.Read(), other, "15:00")).EnsureSuccessStatusCode();
        Assert.Equal(3, (await _customer.Free(day))["10:30"]);
        Assert.Equal(2, (await _customer.Free(other))["15:00"]);
    }

    [Fact]
    public async Task A_booking_cannot_move_onto_a_bench_that_is_taken()
    {
        var day = FreshDay();
        var (staff, booking) = await OneBooking(day);
        (await staff.PostAsJsonAsync("/api/staff/bookings", Requests.Booking(day, "13:00", benchId: 2))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Conflict, (await Move(staff, booking, day, "13:30", benchId: 2)).StatusCode);
        var still = (await staff.Board(day)).Single(b => b.GetProperty("id").GetInt32() == booking.GetProperty("id").GetInt32());
        Assert.Equal("10:00", still.GetProperty("start").GetString());
    }
}
