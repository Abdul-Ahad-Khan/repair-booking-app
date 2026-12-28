using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace RepairBooking.Api.Live;

/// <summary>
/// Live updates. Customers can watch a day or their own booking and only ever
/// hear "something changed". Names and details go to signed-in staff only.
/// </summary>
public class ShopHub : Hub
{
    public Task WatchDay(string date) => Join(DayGroup(ParseDate(date)));
    public Task StopWatchingDay(string date) => Leave(DayGroup(ParseDate(date)));

    public Task WatchBooking(string code)
    {
        if (code.Length > 12) throw new HubException("Unknown code.");
        return Join(BookingGroup(code));
    }

    [Authorize]
    public Task WatchBoard() => Join(StaffGroup);

    public const string StaffGroup = "staff";
    public static string DayGroup(DateOnly date) => $"day:{date:yyyy-MM-dd}";
    public static string BookingGroup(string code) => $"booking:{code.ToUpperInvariant()}";

    private static DateOnly ParseDate(string date) =>
        DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d
            : throw new HubException("Unknown date.");

    private Task Join(string group) => Groups.AddToGroupAsync(Context.ConnectionId, group);
    private Task Leave(string group) => Groups.RemoveFromGroupAsync(Context.ConnectionId, group);
}
