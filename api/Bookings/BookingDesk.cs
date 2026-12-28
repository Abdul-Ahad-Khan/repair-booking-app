using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using RepairBooking.Api.Data;
using RepairBooking.Api.Domain;
using RepairBooking.Api.Live;

namespace RepairBooking.Api.Bookings;

/// <summary>Everything that can happen to a booking.</summary>
public class BookingDesk(ShopDb db, Shop shop, VersionedCache cache, LiveUpdates live)
{
    private const string ServicesTopic = "services";
    private static string DayTopic(DateOnly date) => $"day:{date:yyyy-MM-dd}";

    private record TakenSlot(int BenchId, TimeOnly Start);
    private record DayState(int BenchCount, List<TakenSlot> Taken);

    // ---------- Reading ----------

    public Task<List<ServiceView>> Services() => cache.GetOrLoad(ServicesTopic, () =>
        db.Services.AsNoTracking().Where(s => s.Active).OrderBy(s => s.SortOrder)
            .Select(s => new ServiceView(s.Id, s.Name, s.Description, s.Minutes, s.Price)).ToListAsync());

    /// <summary>
    /// Start times for one service on one day, with how many benches are free.
    /// This is only what the screen shows. The final say is in <see cref="Save"/>.
    /// </summary>
    public async Task<DayView> Day(DateOnly date, int serviceId)
    {
        var service = (await Services()).FirstOrDefault(s => s.Id == serviceId)
            ?? throw RuleException.NotFound("service");
        if (!shop.IsBookable(date)) return new DayView(date, shop.IsOpen(date), []);

        var state = await cache.GetOrLoad(DayTopic(date), async () => new DayState(
            await db.Benches.CountAsync(),
            await db.BookedSlots.AsNoTracking().Where(s => s.Date == date)
                .Select(s => new TakenSlot(s.BenchId, s.Start)).ToListAsync()));

        var times = new List<TimeView>();
        foreach (var start in shop.DaySlots())
        {
            if (shop.SlotsFor(start, service.Minutes) is not { } needed) continue;
            var busy = shop.HasStarted(date, start)
                ? state.BenchCount
                : state.Taken.Where(t => needed.Contains(t.Start)).Select(t => t.BenchId).Distinct().Count();
            times.Add(new TimeView(start, state.BenchCount - busy));
        }
        return new DayView(date, true, times);
    }

    public async Task<TicketView> Ticket(string code)
    {
        var booking = await db.Bookings.AsNoTracking().Include(b => b.Service).Include(b => b.Events)
            .FirstOrDefaultAsync(b => b.Code == Tidy(code)) ?? throw RuleException.NotFound("booking");
        return ToTicket(booking);
    }

    public async Task<BoardView> Board(DateOnly date)
    {
        var benches = await db.Benches.AsNoTracking().OrderBy(b => b.Id)
            .Select(b => new BenchView(b.Id, b.Name, b.Mechanic)).ToListAsync();
        var bookings = await db.Bookings.AsNoTracking().Include(b => b.Service).Include(b => b.Events)
            .Where(b => b.Date == date).OrderBy(b => b.Start).ThenBy(b => b.BenchId).ToListAsync();
        return new BoardView(date, shop.IsOpen(date), shop.Options.Opens, shop.Options.Closes,
            benches, bookings.Select(ToView).ToList());
    }

    // ---------- Changing ----------

    public async Task<Booking> Book(NewBooking request, int? benchId, string by)
    {
        var service = await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.ServiceId && s.Active)
            ?? throw RuleException.NotFound("service");
        var slots = CheckTime(request.Date, request.Start, service.Minutes);

        var booking = await Save(request.Date, slots, benchId, bench =>
        {
            var fresh = new Booking
            {
                Code = NewCode(),
                ServiceId = service.Id,
                Price = service.Price,
                Minutes = service.Minutes,
                BenchId = bench,
                Date = request.Date,
                Start = request.Start,
                CustomerName = request.CustomerName.Trim(),
                Phone = request.Phone.Trim(),
                Bike = request.Bike.Trim(),
                Problem = request.Problem.Trim(),
                CreatedAt = shop.UtcNow,
                Slots = ToSlots(bench, request.Date, slots),
                Events = [Event("Booked", by)]
            };
            db.Bookings.Add(fresh);
            return Task.FromResult(fresh);
        });

        booking.Service = service;
        await Announce("created", booking, $"New booking: {service.Name}, {booking.Start:HH\\:mm}");
        return booking;
    }

    public async Task<BookingView> Move(int id, Move move, string by)
    {
        var now = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id)
            ?? throw RuleException.NotFound("booking");
        if (now.Status != BookingStatus.Booked)
            throw RuleException.Invalid("Only a booking that hasn't started can be moved.");
        var slots = CheckTime(move.Date, move.Start, now.Minutes);

        var booking = await Save(move.Date, slots, move.BenchId, async bench =>
        {
            var b = await db.Bookings.Include(x => x.Slots).SingleAsync(x => x.Id == id);
            db.Entry(b).Property(x => x.Version).OriginalValue = move.Version;
            b.BenchId = bench;
            b.Date = move.Date;
            b.Start = move.Start;
            // Keep the half hours that stay the same, drop and add the rest.
            var wanted = ToSlots(bench, move.Date, slots);
            b.Slots.RemoveAll(s => !wanted.Any(w => Same(w, s)));
            b.Slots.AddRange(wanted.Where(w => !b.Slots.Any(s => Same(w, s))));
            b.Events.Add(Event($"Moved to {move.Date:ddd d MMM}, {move.Start:HH\\:mm}", by));
            return b;
        }, ignoreBooking: id);

        await cache.Changed(DayTopic(now.Date));
        var view = await View(id);
        await Announce("moved", booking, $"Moved: {view.Service} to {view.Start:HH\\:mm}", now.Date);
        return view;
    }

    public async Task<BookingView> SetStatus(int id, StatusChange change, string by)
    {
        var booking = await Load(id, change.Version);
        if (!StatusRules.CanGo(booking.Status, change.Status))
            throw RuleException.Invalid("That step can't follow the current one.");

        booking.Status = change.Status;
        if (change.Status == BookingStatus.Cancelled) booking.Slots.Clear();
        booking.Events.Add(Event(Describe(change.Status), by));
        await SaveOrConflict();
        await Announce("status", booking, $"{booking.Service.Name}, {booking.Start:HH\\:mm}: {Describe(change.Status).ToLowerInvariant()}");
        return await View(id);
    }

    public async Task<BookingView> SetNotes(int id, NotesChange change)
    {
        var booking = await Load(id, change.Version);
        booking.StaffNotes = change.Notes.Trim();
        await SaveOrConflict();
        await Announce("notes", booking, $"Notes updated: {booking.Service.Name}, {booking.Start:HH\\:mm}");
        return await View(id);
    }

    /// <summary>A customer cancels with their code, up to the start time.</summary>
    public async Task<TicketView> CancelByCustomer(string code)
    {
        var booking = await db.Bookings.Include(b => b.Service).Include(b => b.Slots).Include(b => b.Events)
            .FirstOrDefaultAsync(b => b.Code == Tidy(code)) ?? throw RuleException.NotFound("booking");
        if (!CanCancel(booking))
            throw RuleException.Invalid("This booking can't be cancelled online any more. Please call the shop.");

        booking.Status = BookingStatus.Cancelled;
        booking.Slots.Clear();
        booking.Events.Add(Event("Cancelled", "Customer"));
        await SaveOrConflict();
        await Announce("status", booking, $"Cancelled by the customer: {booking.Service.Name}, {booking.Start:HH\\:mm}");
        return ToTicket(booking);
    }

    public async Task<List<RepairService>> AllServices() =>
        await db.Services.AsNoTracking().OrderBy(s => s.SortOrder).ToListAsync();

    public async Task<RepairService> ChangeService(int id, ServiceChange change)
    {
        var service = await db.Services.FindAsync(id) ?? throw RuleException.NotFound("service");
        service.Price = change.Price;
        service.Active = change.Active;
        await db.SaveChangesAsync();
        await cache.Changed(ServicesTopic);
        return service;
    }

    // ---------- The part that keeps two people out of the same slot ----------

    /// <summary>
    /// Finds a free bench and saves. Two people can both see a bench as free, so
    /// looking first is not enough: the second save hits the key on BookedSlots,
    /// the database refuses it, and we look again. Either another bench is free,
    /// or the customer is told the time was just taken.
    /// </summary>
    private async Task<Booking> Save(
        DateOnly date, TimeOnly[] slots, int? wantedBench, Func<int, Task<Booking>> change, int ignoreBooking = 0)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            db.ChangeTracker.Clear();
            var free = await db.Benches.AsNoTracking()
                .Where(b => wantedBench == null || b.Id == wantedBench)
                .Where(b => !db.BookedSlots.Any(s =>
                    s.BenchId == b.Id && s.Date == date && slots.Contains(s.Start) && s.BookingId != ignoreBooking))
                .OrderBy(b => b.Id).Select(b => b.Id).ToListAsync();
            if (free.Count == 0) throw RuleException.Taken();

            var booking = await change(free[0]);
            try
            {
                await db.SaveChangesAsync();
                await cache.Changed(DayTopic(date));
                return booking;
            }
            catch (DbUpdateConcurrencyException)
            {
                throw RuleException.Changed();
            }
            catch (DbUpdateException e) when (LostTheRace(e))
            {
                // Someone saved between our look and our save. Look again.
            }
        }
        throw RuleException.Taken();
    }

    private static bool LostTheRace(DbUpdateException e) =>
        e.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.DeadlockDetected
        };

    // ---------- Helpers ----------

    private TimeOnly[] CheckTime(DateOnly date, TimeOnly start, int minutes)
    {
        if (!shop.IsBookable(date)) throw RuleException.Invalid("The shop doesn't take bookings on that day.");
        if (shop.HasStarted(date, start)) throw RuleException.Invalid("That time has already passed.");
        return shop.SlotsFor(start, minutes)
            ?? throw RuleException.Invalid("That job doesn't fit in the opening hours at that time.");
    }

    private async Task<Booking> Load(int id, uint version)
    {
        var booking = await db.Bookings.Include(b => b.Service).Include(b => b.Slots)
            .FirstOrDefaultAsync(b => b.Id == id) ?? throw RuleException.NotFound("booking");
        db.Entry(booking).Property(b => b.Version).OriginalValue = version;
        return booking;
    }

    private async Task SaveOrConflict()
    {
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            throw RuleException.Changed();
        }
    }

    private async Task Announce(string kind, Booking booking, string message, DateOnly? oldDate = null)
    {
        await cache.Changed(DayTopic(booking.Date));
        await live.BookingChanged(kind, booking, message, oldDate);
    }

    private async Task<BookingView> View(int id) => ToView(await db.Bookings.AsNoTracking()
        .Include(b => b.Service).Include(b => b.Events).SingleAsync(b => b.Id == id));

    private static BookingView ToView(Booking b) => new(
        b.Id, b.Code, b.Version, b.BenchId, b.ServiceId, b.Service.Name, b.Price, b.Minutes, b.Date, b.Start,
        b.Status, b.CustomerName, b.Phone, b.Bike, b.Problem, b.StaffNotes,
        b.Events.OrderBy(e => e.Id).Select(e => new EventView(e.At, e.What, e.By)).ToList());

    private TicketView ToTicket(Booking b) => new(
        b.Code, b.Service.Name, b.Bike, b.Price, b.Minutes, b.Date, b.Start, b.Status, CanCancel(b),
        b.Events.OrderBy(e => e.At).ThenBy(e => e.Id).Select(e => new TicketStep(e.At, e.What)).ToList());

    private bool CanCancel(Booking b) => b.Status == BookingStatus.Booked && !shop.HasStarted(b.Date, b.Start);

    private BookingEvent Event(string what, string by) => new() { At = shop.UtcNow, What = what, By = by };

    private static List<BookedSlot> ToSlots(int bench, DateOnly date, TimeOnly[] slots) =>
        slots.Select(s => new BookedSlot { BenchId = bench, Date = date, Start = s }).ToList();

    private static bool Same(BookedSlot a, BookedSlot b) =>
        a.BenchId == b.BenchId && a.Date == b.Date && a.Start == b.Start;

    private static string Describe(BookingStatus status) => status switch
    {
        BookingStatus.Booked => "Back to booked",
        BookingStatus.InWorkshop => "On the workbench",
        BookingStatus.Ready => "Ready to collect",
        BookingStatus.Collected => "Collected",
        _ => "Cancelled"
    };

    // No 0, O, 1, I or L, so a code can be read out over the phone.
    private const string CodeLetters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    public static string NewCode() =>
        RandomNumberGenerator.GetString(CodeLetters, 4) + "-" + RandomNumberGenerator.GetString(CodeLetters, 4);

    /// <summary>Accepts "k7m2 9qxt" and "K7M29QXT" as well as "K7M2-9QXT".</summary>
    private static string Tidy(string code)
    {
        var plain = new string(code.Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
        return plain.Length == 8 ? $"{plain[..4]}-{plain[4..]}" : plain;
    }
}
