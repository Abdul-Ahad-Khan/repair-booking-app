using Microsoft.AspNetCore.SignalR;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Live;

public record BoardChange(string Kind, int BookingId, DateOnly Date, string Message);

/// <summary>
/// Tells open screens that something changed. It runs after the booking is
/// saved, so a problem here is logged and never undoes or fails the booking.
/// </summary>
public class LiveUpdates(IHubContext<ShopHub> hub, ILogger<LiveUpdates> log)
{
    public async Task BookingChanged(string kind, Booking booking, string message, DateOnly? oldDate = null)
    {
        try
        {
            await DayChanged(booking.Date);
            if (oldDate is { } old && old != booking.Date) await DayChanged(old);
            await hub.Clients.Group(ShopHub.BookingGroup(booking.Code)).SendAsync("bookingChanged");
            await hub.Clients.Group(ShopHub.StaffGroup)
                .SendAsync("boardChanged", new BoardChange(kind, booking.Id, booking.Date, message));
        }
        catch (Exception e)
        {
            log.LogWarning("Saved, but the live update was not sent: {Reason}", e.Message);
        }
    }

    private Task DayChanged(DateOnly date) =>
        hub.Clients.Group(ShopHub.DayGroup(date)).SendAsync("dayChanged", date);
}
