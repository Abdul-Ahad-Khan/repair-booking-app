namespace RepairBooking.Api.Domain;

/// <summary>
/// Which status can follow which. Each step can be undone once, because
/// people press the wrong button. Cancelled is final: its time may already
/// belong to someone else.
/// </summary>
public static class StatusRules
{
    private static readonly Dictionary<BookingStatus, BookingStatus[]> Next = new()
    {
        [BookingStatus.Booked] = [BookingStatus.InWorkshop, BookingStatus.Cancelled],
        [BookingStatus.InWorkshop] = [BookingStatus.Ready, BookingStatus.Booked],
        [BookingStatus.Ready] = [BookingStatus.Collected, BookingStatus.InWorkshop],
        [BookingStatus.Collected] = [BookingStatus.Ready],
        [BookingStatus.Cancelled] = []
    };

    public static bool CanGo(BookingStatus from, BookingStatus to) => Next[from].Contains(to);
}
