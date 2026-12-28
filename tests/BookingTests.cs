using System.Net;
using System.Net.Http.Json;
using static RepairBooking.Tests.TestShop;

namespace RepairBooking.Tests;

[Collection("shop")]
public class BookingTests(TestShop shop)
{
    private readonly HttpClient _customer = shop.App.CreateClient();

    [Fact]
    public async Task Forty_people_want_the_same_time_and_only_three_get_it()
    {
        var day = FreshDay();
        var answers = await Task.WhenAll(Enumerable.Range(0, 40).Select(_ => _customer.Book(day, "10:00")));

        // Three benches, so three bookings. Everyone else gets a clear "just taken".
        Assert.Equal(3, answers.Count(a => a.StatusCode == HttpStatusCode.Created));
        Assert.Equal(37, answers.Count(a => a.StatusCode == HttpStatusCode.Conflict));
        var refused = await answers.First(a => a.StatusCode == HttpStatusCode.Conflict).Read();
        Assert.Equal("slot-taken", refused.GetProperty("code").GetString());

        var board = await (await shop.App.Staff()).Board(day);
        Assert.Equal([1, 2, 3], board.Select(b => b.GetProperty("benchId").GetInt32()).Order());
    }

    [Fact]
    public async Task Jobs_of_different_lengths_never_overlap_on_a_bench()
    {
        var day = FreshDay();
        // 30, 60 and 90 minute jobs, all fighting over 11:00 to 13:00.
        var wanted = from start in new[] { "11:00", "11:30", "12:00", "12:30" }
                     from service in new[] { 1, 3, 6 }
                     from again in Enumerable.Range(0, 4)
                     select _customer.Book(day, start, service);
        var answers = await Task.WhenAll(wanted);
        Assert.All(answers, a => Assert.True(a.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict));

        var board = await (await shop.App.Staff()).Board(day);
        Assert.Equal(answers.Count(a => a.StatusCode == HttpStatusCode.Created), board.Length);
        foreach (var bench in board.GroupBy(b => b.GetProperty("benchId").GetInt32()))
        {
            var jobs = bench.Select(b => (Start: TimeOnly.Parse(b.GetProperty("start").GetString()!),
                Minutes: b.GetProperty("minutes").GetInt32())).OrderBy(j => j.Start).ToList();
            foreach (var (one, next) in jobs.Zip(jobs.Skip(1)))
                Assert.True(one.Start.AddMinutes(one.Minutes) <= next.Start);
        }
    }

    [Fact]
    public async Task A_booking_takes_every_half_hour_it_needs_and_cancelling_gives_them_back()
    {
        var day = FreshDay();
        Assert.Equal(3, (await _customer.Free(day, serviceId: 1))["10:30"]);

        var ticket = await (await _customer.Book(day, "10:00", serviceId: 6)).Read(); // 90 minutes
        var free = await _customer.Free(day, serviceId: 1);
        Assert.Equal([3, 2, 2, 2, 3], new[] { "09:30", "10:00", "10:30", "11:00", "11:30" }.Select(t => free[t]));

        var code = ticket.GetProperty("code").GetString();
        var cancelled = await (await _customer.PostAsync($"/api/bookings/{code}/cancel", null)).Read();
        Assert.Equal("Cancelled", cancelled.GetProperty("status").GetString());
        Assert.Equal(3, (await _customer.Free(day, serviceId: 1))["10:30"]);

        var again = await _customer.PostAsync($"/api/bookings/{code}/cancel", null);
        Assert.Equal(HttpStatusCode.BadRequest, again.StatusCode);
    }

    [Theory]
    [InlineData("16:30")] // a 60 minute job would end after closing
    [InlineData("08:30")] // before opening
    [InlineData("10:15")] // not on a half hour
    public async Task Times_that_do_not_fit_are_refused(string start) =>
        Assert.Equal(HttpStatusCode.BadRequest, (await _customer.Book(FreshDay(), start)).StatusCode);

    [Fact]
    public async Task Closed_past_and_far_away_days_are_refused()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var sunday = Enumerable.Range(7, 7).Select(today.AddDays).Single(d => d.DayOfWeek == DayOfWeek.Sunday);
        foreach (var day in new[] { sunday, today.AddDays(-3), today.AddDays(60) })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await _customer.Book(day, "10:00")).StatusCode);
            Assert.Empty(await _customer.Free(day));
        }
    }

    [Fact]
    public async Task Times_earlier_today_are_shown_as_gone_and_refused()
    {
        var day = FreshDay();
        try
        {
            // Pretend it is 12:10 in the shop on that day.
            var zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/London");
            shop.Clock.Ahead = TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(new TimeOnly(12, 10)), zone) - DateTime.UtcNow;
            var free = await _customer.Free(day);
            Assert.Equal(0, free["12:00"]);
            Assert.Equal(3, free["12:30"]);
            Assert.Equal(HttpStatusCode.BadRequest, (await _customer.Book(day, "12:00")).StatusCode);
            Assert.Equal(HttpStatusCode.Created, (await _customer.Book(day, "12:30")).StatusCode);
        }
        finally
        {
            shop.Clock.Ahead = TimeSpan.Zero;
        }
    }

    [Fact]
    public async Task Missing_or_odd_details_are_refused_with_the_field_named()
    {
        var answer = await _customer.PostAsJsonAsync("/api/bookings", new
        {
            serviceId = 1, date = FreshDay(), start = "10:00", customerName = "", phone = "call me", bike = "X9"
        });
        Assert.Equal(HttpStatusCode.BadRequest, answer.StatusCode);
        var errors = (await answer.Read()).GetProperty("errors");
        Assert.True(errors.TryGetProperty("CustomerName", out _));
        Assert.True(errors.TryGetProperty("Phone", out _));
        Assert.False(errors.TryGetProperty("Bike", out _));
    }

    [Fact]
    public async Task A_ticket_opens_with_its_code_and_shows_no_name_phone_or_notes()
    {
        var made = await (await _customer.Book(FreshDay(), "14:00")).Read();
        var code = made.GetProperty("code").GetString()!;

        // Typed in lower case without the dash still works.
        var answer = await _customer.GetAsync($"/api/bookings/{code.Replace("-", "").ToLowerInvariant()}");
        var text = await answer.Content.ReadAsStringAsync();
        Assert.Contains(code, text);
        Assert.DoesNotContain("Test Rider", text);
        Assert.DoesNotContain("900999", text);
        Assert.DoesNotContain("notes", text, StringComparison.OrdinalIgnoreCase);

        Assert.Equal(HttpStatusCode.NotFound, (await _customer.GetAsync("/api/bookings/AAAA-AAAA")).StatusCode);
    }
}
