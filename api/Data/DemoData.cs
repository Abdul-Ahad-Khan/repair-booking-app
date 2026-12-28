using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using RepairBooking.Api.Bookings;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Data;

/// <summary>
/// Made-up services, staff and bookings. Everyone here is invented, and the
/// phone numbers are in the UK range kept aside for drama and films.
/// Only runs when DemoData is true.
/// </summary>
public class DemoData(ShopDb db, Shop shop, IPasswordHasher<StaffUser> hasher)
{
    public const string Password = "demo-workshop";

    public async Task Fill()
    {
        if (!await db.Services.AnyAsync()) await AddShop();
        // A demo that was left running for a week still opens on a busy day.
        for (var (day, filled) = (shop.Today, 0); filled < 4; day = day.AddDays(1))
        {
            if (!shop.IsOpen(day)) continue;
            if (!await db.Bookings.AnyAsync(b => b.Date == day)) await AddDay(day, filled);
            filled++;
        }
    }

    private async Task AddShop()
    {
        db.Services.AddRange(
            Service(1, "Puncture repair", "New inner tube, tyre checked for glass and thorns.", 30, 16),
            Service(2, "Safety check", "Brakes, bolts, bearings and tyres, with a written list of what needs doing.", 30, 20),
            Service(3, "Brake service", "New pads or blocks, cables adjusted, discs cleaned.", 60, 42),
            Service(4, "Gear tune", "Shifting set up, hanger straightened, chain wear measured.", 60, 45),
            Service(5, "Wheel true", "Spokes tensioned and the rim brought back in line.", 60, 38),
            Service(6, "Full service", "Stripped, cleaned, greased and rebuilt, then test ridden.", 90, 95));
        db.Benches.AddRange(
            new Bench { Name = "Bench 1", Mechanic = "Mara" },
            new Bench { Name = "Bench 2", Mechanic = "Idris" },
            new Bench { Name = "Bench 3", Mechanic = "Tove" });
        db.Staff.AddRange(
            Person("owner@example.com", "Mara Quill", Roles.Owner),
            Person("mechanic@example.com", "Idris Vane", Roles.Mechanic));
        await db.SaveChangesAsync();
    }

    private async Task AddDay(DateOnly day, int offset)
    {
        var services = await db.Services.OrderBy(s => s.SortOrder).ToListAsync();
        var benches = await db.Benches.OrderBy(b => b.Id).ToListAsync();

        // Bench, start, service, customer, bike, problem
        (int, string, int, string, string, string)[] full =
        [
            (0, "09:00", 5, "Priya Lund", "Genesis Croix de Fer", "Once a year service before a long tour."),
            (0, "11:00", 2, "Tom Achebe", "Trek FX 3", "Front brake squeals in the wet."),
            (0, "12:30", 0, "Sofia Marsh", "Brompton C Line", "Rear tyre keeps going soft overnight."),
            (0, "14:00", 3, "Leo Hartwell", "Cannondale Topstone", "Skips in the two smallest cogs."),
            (1, "09:30", 0, "Grace Oduya", "Pashley Princess", ""),
            (1, "10:00", 4, "Ben Sorley", "Surly Midnight Special", "Hit a pothole, back wheel rubs."),
            (1, "11:30", 5, "Noor Castellan", "Specialized Sirrus", "Bought second hand, never been serviced."),
            (1, "14:30", 1, "Ada Finch", "Frog 55", "Kid's bike, check before the summer."),
            (2, "09:00", 2, "Marcus Wren", "Ribble CGR", "Lever comes back to the bar."),
            (2, "10:30", 1, "Elin Drake", "Dawes Galaxy", ""),
            (2, "12:00", 3, "Yusuf Pell", "Giant Escape", "Won't stay in top gear."),
            (2, "15:00", 5, "Hana Brook", "Kona Rove", "Leave the mudguards on, please.")
        ];

        foreach (var (row, i) in full.Select((r, i) => (r, i)))
        {
            if (offset > 0 && (i + offset) % (offset + 1) == 0) continue; // later days are quieter
            var (bench, startText, serviceIndex, customer, bike, problem) = row;
            var service = services[serviceIndex];
            var start = TimeOnly.Parse(startText);
            var slots = shop.SlotsFor(start, service.Minutes)!;
            var (status, steps) = Progress(day, start, service.Minutes);
            db.Bookings.Add(new Booking
            {
                Code = BookingDesk.NewCode(),
                Service = service,
                Price = service.Price,
                Minutes = service.Minutes,
                Bench = benches[bench],
                Date = day,
                Start = start,
                CustomerName = customer,
                Phone = $"07700 900{100 + i * 7 + offset}",
                Bike = bike,
                Problem = problem,
                StaffNotes = i == 1 ? "Pads are down to the metal. Called, happy with new discs." : "",
                Status = status,
                CreatedAt = shop.UtcNow.AddDays(-2),
                Slots = slots.Select(s => new BookedSlot { BenchId = benches[bench].Id, Date = day, Start = s }).ToList(),
                Events = steps
            });
        }
        await db.SaveChangesAsync();
    }

    /// <summary>Makes today's earlier jobs look worked on.</summary>
    private (BookingStatus, List<BookingEvent>) Progress(DateOnly day, TimeOnly start, int minutes)
    {
        var sinceStart = shop.Now - day.ToDateTime(start);
        DateTime At(double afterStart) => shop.UtcNow - sinceStart + TimeSpan.FromMinutes(afterStart);

        List<BookingEvent> events = [Event(shop.UtcNow.AddDays(-2), "Booked", "Customer")];
        if (sinceStart < TimeSpan.Zero) return (BookingStatus.Booked, events);

        events.Add(Event(At(0), "On the workbench", "Idris Vane"));
        if (sinceStart.TotalMinutes < minutes) return (BookingStatus.InWorkshop, events);

        events.Add(Event(At(minutes), "Ready to collect", "Idris Vane"));
        if (sinceStart.TotalMinutes < minutes + 90) return (BookingStatus.Ready, events);

        events.Add(Event(At(minutes + 80), "Collected", "Mara Quill"));
        return (BookingStatus.Collected, events);
    }

    private static BookingEvent Event(DateTime at, string what, string by) => new() { At = at, What = what, By = by };

    private static RepairService Service(int order, string name, string text, int minutes, decimal price) =>
        new() { SortOrder = order, Name = name, Description = text, Minutes = minutes, Price = price };

    private StaffUser Person(string email, string name, string role)
    {
        var user = new StaffUser { Email = email, Name = name, Role = role };
        user.PasswordHash = hasher.HashPassword(user, Password);
        return user;
    }
}
