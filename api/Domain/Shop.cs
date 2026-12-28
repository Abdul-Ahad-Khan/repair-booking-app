using Microsoft.Extensions.Options;

namespace RepairBooking.Api.Domain;

public class ShopOptions
{
    public string Name { get; set; } = "Repair shop";
    public string TimeZone { get; set; } = "Europe/London";
    public TimeOnly Opens { get; set; } = new(9, 0);
    public TimeOnly Closes { get; set; } = new(17, 0);
    public DayOfWeek[] ClosedOn { get; set; } = [];
    public int BookAheadDays { get; set; } = 30;
}

/// <summary>Opening hours and the shop's own clock, wherever the server runs.</summary>
public class Shop(IOptions<ShopOptions> options, TimeProvider clock)
{
    public const int SlotMinutes = 30;

    public ShopOptions Options => options.Value;

    private readonly TimeZoneInfo _zone = TimeZoneInfo.FindSystemTimeZoneById(options.Value.TimeZone);

    public DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    public DateTime Now => TimeZoneInfo.ConvertTimeFromUtc(UtcNow, _zone);
    public DateOnly Today => DateOnly.FromDateTime(Now);

    public bool IsOpen(DateOnly date) => !Options.ClosedOn.Contains(date.DayOfWeek);

    public bool HasStarted(DateOnly date, TimeOnly start) => date.ToDateTime(start) <= Now;

    public bool IsBookable(DateOnly date) =>
        date >= Today && date <= Today.AddDays(Options.BookAheadDays) && IsOpen(date);

    /// <summary>Every half hour the shop is open.</summary>
    public IEnumerable<TimeOnly> DaySlots()
    {
        for (var minute = MinuteOf(Options.Opens); minute < MinuteOf(Options.Closes); minute += SlotMinutes)
            yield return FromMinute(minute);
    }

    /// <summary>The half hours a job covers, or null when it doesn't fit in the day.</summary>
    public TimeOnly[]? SlotsFor(TimeOnly start, int minutes)
    {
        var from = MinuteOf(start);
        if (from < MinuteOf(Options.Opens) || from + minutes > MinuteOf(Options.Closes)) return null;
        if ((from - MinuteOf(Options.Opens)) % SlotMinutes != 0 || start.Second != 0) return null;
        return Enumerable.Range(0, minutes / SlotMinutes)
            .Select(i => FromMinute(from + i * SlotMinutes))
            .ToArray();
    }

    private static int MinuteOf(TimeOnly t) => t.Hour * 60 + t.Minute;
    private static TimeOnly FromMinute(int m) => new(m / 60, m % 60);
}
