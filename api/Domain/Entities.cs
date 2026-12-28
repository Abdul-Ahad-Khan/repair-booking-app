using System.ComponentModel.DataAnnotations;

namespace RepairBooking.Api.Domain;

public enum BookingStatus
{
    Booked,
    InWorkshop,
    Ready,
    Collected,
    Cancelled
}

public static class Roles
{
    public const string Mechanic = "Mechanic";
    public const string Owner = "Owner";
}

/// <summary>Something the shop does, such as a brake service.</summary>
public class RepairService
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Description { get; set; }
    /// <summary>Always a multiple of 30, because the day is split into half hours.</summary>
    public int Minutes { get; set; }
    public decimal Price { get; set; }
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
}

/// <summary>A workbench. One bench can hold one bike at a time.</summary>
public class Bench
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Mechanic { get; set; }
}

public class Booking
{
    public int Id { get; set; }

    /// <summary>The code on the customer's ticket. It is random, so nobody can guess someone else's.</summary>
    public required string Code { get; set; }

    public int ServiceId { get; set; }
    public RepairService Service { get; set; } = null!;

    /// <summary>The price on the day of booking. A later price change doesn't touch it.</summary>
    public decimal Price { get; set; }
    public int Minutes { get; set; }

    public int BenchId { get; set; }
    public Bench Bench { get; set; } = null!;

    /// <summary>Date and time on the shop's own clock.</summary>
    public DateOnly Date { get; set; }
    public TimeOnly Start { get; set; }

    public required string CustomerName { get; set; }
    public required string Phone { get; set; }
    public required string Bike { get; set; }
    public string Problem { get; set; } = "";
    public string StaffNotes { get; set; } = "";

    public BookingStatus Status { get; set; } = BookingStatus.Booked;
    public DateTime CreatedAt { get; set; }

    public List<BookedSlot> Slots { get; set; } = [];
    public List<BookingEvent> Events { get; set; } = [];

    /// <summary>Changes on every save. Stops one person silently overwriting another's change.</summary>
    [Timestamp]
    public uint Version { get; set; }
}

/// <summary>
/// One half hour on one bench. The table's key is (bench, date, time), so the
/// database itself refuses a second booking for the same half hour.
/// </summary>
public class BookedSlot
{
    public int BenchId { get; set; }
    public DateOnly Date { get; set; }
    public TimeOnly Start { get; set; }
    public int BookingId { get; set; }
}

/// <summary>One line in a booking's history.</summary>
public class BookingEvent
{
    public int Id { get; set; }
    public int BookingId { get; set; }
    public DateTime At { get; set; }
    public required string What { get; set; }
    public required string By { get; set; }
}

public class StaffUser
{
    public int Id { get; set; }
    public required string Email { get; set; }
    public required string Name { get; set; }
    public required string Role { get; set; }
    public string PasswordHash { get; set; } = "";
}
