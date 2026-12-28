using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using static RepairBooking.Tests.TestShop;

namespace RepairBooking.Tests;

[Collection("shop")]
public class LiveTests(TestShop shop)
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private static Task<JsonElement> Next(HubConnection live, string message, Func<JsonElement, bool>? when = null)
    {
        var heard = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        live.On<JsonElement>(message, x => { if (when is null || when(x)) heard.TrySetResult(x); });
        return heard.Task.WaitAsync(Patience);
    }

    [Fact]
    public async Task Staff_see_a_new_booking_and_customers_only_hear_that_the_day_changed()
    {
        var day = FreshDay();
        await using var staff = await shop.App.Live(await shop.App.Token("mechanic"));
        await using var customer = await shop.App.Live();
        await staff.InvokeAsync("WatchBoard");
        await customer.InvokeAsync("WatchDay", day.ToString("yyyy-MM-dd"));
        var onBoard = Next(staff, "boardChanged", x => x.GetProperty("date").GetString() == day.ToString("yyyy-MM-dd"));
        var onSite = Next(customer, "dayChanged");

        (await shop.App.CreateClient().Book(day, "10:00")).EnsureSuccessStatusCode();

        Assert.Equal("New booking: Brake service, 10:00", (await onBoard).GetProperty("message").GetString());
        Assert.Equal(JsonValueKind.String, (await onSite).ValueKind); // just the date
    }

    [Fact]
    public async Task Customers_cannot_listen_to_the_staff_board()
    {
        await using var customer = await shop.App.Live();
        await Assert.ThrowsAsync<HubException>(() => customer.InvokeAsync("WatchBoard"));
    }

    [Fact]
    public async Task Two_copies_of_the_app_share_live_updates_and_the_cache()
    {
        var day = FreshDay();
        var second = shop.Start();
        var visitor = second.CreateClient();
        Assert.Equal(3, (await visitor.Free(day))["10:00"]); // now in the cache
        await using var live = await second.Live();
        await live.InvokeAsync("WatchDay", day.ToString("yyyy-MM-dd"));
        var heard = Next(live, "dayChanged");

        (await shop.App.CreateClient().Book(day, "10:00")).EnsureSuccessStatusCode(); // on the first copy

        await heard;
        Assert.Equal(2, (await visitor.Free(day))["10:00"]);
    }

    [Fact]
    public async Task Booking_still_works_when_Redis_is_down()
    {
        var day = FreshDay();
        var visitor = shop.Start("localhost:1").CreateClient();
        Assert.Equal(3, (await visitor.Free(day))["10:00"]);
        (await visitor.Book(day, "10:00")).EnsureSuccessStatusCode();
        Assert.Equal(2, (await visitor.Free(day))["10:00"]);
    }
}
