using System.ComponentModel.DataAnnotations;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Bookings;

public record ServiceView(int Id, string Name, string Description, int Minutes, decimal Price);

public record TimeView(TimeOnly Start, int FreeBenches);

public record DayView(DateOnly Date, bool Open, IReadOnlyList<TimeView> Times);

public class NewBooking
{
    public int ServiceId { get; set; }
    public DateOnly Date { get; set; }
    public TimeOnly Start { get; set; }

    [Required, StringLength(80, MinimumLength = 2)]
    public string CustomerName { get; set; } = "";

    [Required, RegularExpression(@"^[0-9+()\-\s]{6,30}$", ErrorMessage = "Enter a phone number we can call.")]
    public string Phone { get; set; } = "";

    [Required, StringLength(80, MinimumLength = 2)]
    public string Bike { get; set; } = "";

    [StringLength(500)]
    public string Problem { get; set; } = "";
}

public class NewStaffBooking : NewBooking
{
    /// <summary>Leave empty to take the first free bench.</summary>
    public int? BenchId { get; set; }
}

/// <summary>What a customer sees with their code. No name, phone number or staff notes.</summary>
public record TicketView(
    string Code, string Service, string Bike, decimal Price, int Minutes,
    DateOnly Date, TimeOnly Start, BookingStatus Status, bool CanCancel, IReadOnlyList<TicketStep> Steps);

public record TicketStep(DateTime At, string What);

public record BoardView(
    DateOnly Date, bool Open, TimeOnly Opens, TimeOnly Closes,
    IReadOnlyList<BenchView> Benches, IReadOnlyList<BookingView> Bookings);

public record BenchView(int Id, string Name, string Mechanic);

public record BookingView(
    int Id, string Code, uint Version, int BenchId, int ServiceId, string Service, decimal Price, int Minutes,
    DateOnly Date, TimeOnly Start, BookingStatus Status, string CustomerName, string Phone,
    string Bike, string Problem, string StaffNotes, IReadOnlyList<EventView> Events);

public record EventView(DateTime At, string What, string By);

public record StatusChange(BookingStatus Status, uint Version);

public record Move(DateOnly Date, TimeOnly Start, int? BenchId, uint Version);

public record NotesChange([StringLength(1000)] string Notes, uint Version);

public record ServiceChange([Range(0, 10000)] decimal Price, bool Active);

/// <summary>A rule said no. The code is for the app, the message is for people.</summary>
public class RuleException(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public static RuleException Taken() => new(409, "slot-taken", "That time was just taken. Please pick another one.");
    public static RuleException Changed() => new(409, "changed", "Someone else just changed this booking. Here is the latest version.");
    public static RuleException NotFound(string what) => new(404, "not-found", $"We couldn't find that {what}.");
    public static RuleException Invalid(string message) => new(400, "invalid", message);
}
